#define NOMINMAX
#include "../src/windows_machine_start.hpp"
#include "agentflow/windows_service.hpp"
#include <array>
#include <atomic>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <random>
#include <string>
#include <thread>
#include <vector>

// Exclusive Windows integration fixture. The native host exposes only the
// discovery package. No application, store, HTTP listener or browser starts.
namespace {
using namespace agentflow;
namespace fs=std::filesystem;
using Handle=std::unique_ptr<void,decltype(&CloseHandle)>;
void require(bool ok,const char* message){if(!ok)throw std::runtime_error(message);}
std::wstring label(const std::string& tag,int event){
    return L"Local\\xMind.ColdRace."+std::wstring(tag.begin(),tag.end())+L"."+std::to_wstring(event);
}
Handle barrier(const std::string& tag,int event,bool create){
    const auto name=label(tag,event);
    Handle handle(create?CreateEventW(nullptr,TRUE,FALSE,name.c_str()):
                         OpenEventW(SYNCHRONIZE|EVENT_MODIFY_STATE,FALSE,name.c_str()),CloseHandle);
    require(handle&&(!create||GetLastError()!=ERROR_ALREADY_EXISTS),"Could not bind a fresh race barrier");
    return handle;
}
constexpr int start=4,finish=5;
constexpr DWORD winner=10;
int contender(const std::string& tag,int index){
    STARTUPINFOW info{};info.cb=sizeof(info);GetStartupInfoW(&info);
    require(!GetConsoleWindow()&&(info.dwFlags&STARTF_USESHOWWINDOW)&&info.wShowWindow==SW_HIDE,
            "Fixture process was not hidden at creation");
    auto ready=barrier(tag,index,false),go=barrier(tag,start,false),end=barrier(tag,finish,false);
    const auto first=wait_for_machine_server();
    require(!first,"Expected an offline machine at the barrier");
    require(SetEvent(ready.get())&&WaitForSingleObject(go.get(),15000)==WAIT_OBJECT_0,"Start barrier expired");
    if(WaitForSingleObject(end.get(),0)==WAIT_OBJECT_0)return 2;
    // Two default launch paths and two explicit workspace clients. Hold
    // the same guard around the pre-listener interval as the real launcher.
    const bool default_launch=index<2;
    std::optional<ServerObservation> owner;
    std::atomic<unsigned> peers=0;
    {
        MachineStart launch(first);
        owner=launch.owner();
        if(!owner){
            std::optional<MachineStart> nested;
            if(default_launch){
                nested.emplace();
                require(!nested->owner(),"Nested workspace startup changed owner");
            }
            // Make the pre-publication race reproducible even on a fast host.
            std::this_thread::sleep_for(std::chrono::milliseconds(200));
            require(acquire_machine_server(),"More than one candidate reached server preparation");
            set_machine_workspace_opener([&](const std::string& key,const std::string& ticket){
                if(ticket!=tag||key.size()!=64||key.front()<'0'||key.front()>'3'||
                   key!=std::string(64,key.front()))return false;
                const auto bit=1u<<(key.front()-'0');
                return !(peers.fetch_or(bit)&bit);
            },tag);
            publish_machine_ready();
        }
    }
    if(owner){
        require(owner->state=="ready"&&owner->generation&&machine_workspace_locator(*owner)==tag,
                "Contender observed a different host");
        if(default_launch)require(!acquire_machine_server(),"Duplicate serve acquired ownership");
        // The host receives a test-only observation receipt from each loser.
        require(request_machine_workspace(*owner,std::string(64,char('0'+index)),tag),
                "A participant lost its observed generation");
        return 0;
    }
    const bool released=WaitForSingleObject(end.get(),45000)==WAIT_OBJECT_0;
    publish_machine_stopping();
    set_machine_workspace_opener({});
    require(released&&peers.load()==(15u^(1u<<index)),"Missing or repeated contender");
    return winner;
}
struct Child {
    Handle process{nullptr,CloseHandle};
    DWORD pid=0;
    void launch(const std::wstring& image,const std::string& tag,int index,const fs::path& directory){
        std::wstring args=L"\""+image+L"\" --contender "+std::wstring(tag.begin(),tag.end())+
                          L" "+std::to_wstring(index);
        STARTUPINFOW si{};si.cb=sizeof(si);si.dwFlags=STARTF_USESHOWWINDOW;si.wShowWindow=SW_HIDE;
        PROCESS_INFORMATION pi{};
        require(CreateProcessW(image.c_str(),args.data(),nullptr,nullptr,FALSE,CREATE_NO_WINDOW,
                               nullptr,directory.c_str(),&si,&pi)!=FALSE,"Could not start fixture process");
        CloseHandle(pi.hThread);
        process.reset(pi.hProcess);
        pid=pi.dwProcessId;
    }
    DWORD result()const{
        DWORD code=0;
        require(GetExitCodeProcess(process.get(),&code)!=FALSE,"Could not read fixture exit");
        return code;
    }
};
struct Folder {
    fs::path path;
    explicit Folder(const std::string& name):path(fs::current_path()/name){
        require(fs::create_directory(path),"Expected a fresh test working directory");
    }
    ~Folder(){std::error_code ignored;fs::remove(path,ignored);}
};
int race(){
    require(!GetConsoleWindow(),"Fixture coordinator requires a hidden launcher");
    require(!require_installed_server()&&!wait_for_machine_server(),"Exclusive race needs an offline portable machine");
    std::wstring image(32768,L'\0');
    const auto size=GetModuleFileNameW(nullptr,image.data(),static_cast<DWORD>(image.size()));
    require(size&&size<image.size(),"Missing test image");
    image.resize(size);
    std::random_device rng;
    std::string tag;
    for(int i=0;i<64;++i)tag.push_back("0123456789abcdef"[rng()%16]);
    Folder a("start-a-"+tag.substr(0,12)),b("start-b-"+tag.substr(0,12));
    auto go=barrier(tag,start,true),end=barrier(tag,finish,true);
    std::array<Child,4> children;
    std::vector<Handle> events;
    std::array<HANDLE,4> ready{};
    const auto drain=[&]{
        SetEvent(end.get());SetEvent(go.get());
        for(auto& child:children)if(child.process)WaitForSingleObject(child.process.get(),INFINITE);
    };
    std::optional<ServerObservation> observed;
    try{
        for(int i=0;i<4;++i){
            events.push_back(barrier(tag,i,true));
            ready[i]=events.back().get();
            children[i].launch(image,tag,i,i%2?b.path:a.path);
        }
        require(WaitForMultipleObjects(4,ready.data(),TRUE,15000)==WAIT_OBJECT_0,"Missing cold contender");
        require(SetEvent(go.get())!=FALSE,"Could not release cold contenders");
        const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(40);
        for(;;){
            int attached=0;
            for(auto& child:children){
                const auto code=child.result();
                require(code==0||code==STILL_ACTIVE,"A contender failed before the host was released");
                if(!code)++attached;
            }
            if(attached==3)break;
            require(std::chrono::steady_clock::now()<deadline,"Three observers did not attach");
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
        }
        observed=observe_machine_server();
        require(observed&&observed->state=="ready"&&observed->generation&&machine_workspace_locator(*observed)==tag,
                "The winning generation was not ready");
        const auto tray=observe_desktop_server();
        require(tray&&tray->pid==observed->pid&&tray->generation==observed->generation&&
                !poll_installed_server()&&!locate_installed_server(),
                "Portable discovery was confused with installed service ownership");
    }catch(...){drain();throw;}
    drain();
    int winners=0;
    for(const auto& child:children){
        if(child.result()==winner){
            ++winners;
            require(child.pid==observed->pid,"Wrong winner PID");
        }else require(child.result()==0,"Observer failed");
    }
    require(winners==1&&!wait_for_machine_server()&&!observe_desktop_server(),"Expected one retired owner");
    std::cout<<"4 cold contenders, 2 working directories, 1 owner PID "<<observed->pid
             <<", generation "<<observed->generation<<", 3 verified observers, offline after exit\n";
    return 0;
}
}
int main(int argc,char** argv){
    try{
        if(argc==2&&std::string(argv[1])=="--exclusive")return race();
        if(argc==4&&std::string(argv[1])=="--contender"){
            const std::string tag=argv[2],index=argv[3];
            if(tag.size()==64&&tag.find_first_not_of("0123456789abcdef")==std::string::npos&&
               index.size()==1&&index[0]>='0'&&index[0]<='3')
                return contender(tag,index[0]-'0');
        }
        return 2;
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}

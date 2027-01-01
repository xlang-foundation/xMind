#include "agentflow/workspace_registry.hpp"
#include "agentflow/workspace_tools.hpp"
#include "agentflow/local_profile.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/context_records.hpp"
#define NOMINMAX
#include <windows.h>
#include <sddl.h>
#include <algorithm>
#include <chrono>
#include <memory>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <thread>

using namespace agentflow;
namespace fs=std::filesystem;
namespace {
void require(bool value,const char* message){if(!value)throw std::runtime_error(message);}
std::string utf8(const fs::path& value){const auto text=value.u8string();return {reinterpret_cast<const char*>(text.data()),text.size()};}
void create_owner_root(const fs::path& path){
    // Temp folders can inherit write access for other Windows principals.
    // Create a separate, protected fixture without changing any existing ACLs.
    HANDLE token=nullptr;
    require(OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&token)!=0,"Cannot open fixture owner");
    alignas(TOKEN_USER) BYTE user[sizeof(TOKEN_USER)+SECURITY_MAX_SID_SIZE]{};
    DWORD size=0;
    const auto read=GetTokenInformation(token,TokenUser,user,sizeof(user),&size);
    CloseHandle(token);
    require(read!=0,"Cannot identify fixture owner");
    LPWSTR sid=nullptr;
    require(ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER*>(user)->User.Sid,&sid)!=0,"Cannot format fixture owner");
    const auto permissions=L"O:"+std::wstring(sid)+L"D:P(A;;FA;;;SY)(A;;FA;;;"+std::wstring(sid)+L")";
    LocalFree(sid);
    PSECURITY_DESCRIPTOR descriptor=nullptr;
    require(ConvertStringSecurityDescriptorToSecurityDescriptorW(permissions.c_str(),SDDL_REVISION_1,&descriptor,nullptr)!=0,
            "Cannot prepare private fixture permissions");
    SECURITY_ATTRIBUTES attributes{sizeof(SECURITY_ATTRIBUTES),descriptor,FALSE};
    const auto created=CreateDirectoryW(path.c_str(),&attributes);
    LocalFree(descriptor);
    require(created!=0,"Cannot create private fixture");
}
struct Fixture {
    fs::path root=fs::temp_directory_path()/(L"xmind-workspace-registry-"+std::to_wstring(GetCurrentProcessId())+L"-"+std::to_wstring(GetTickCount64()));
    fs::path storage=root/L"profile",first=root/L"ProjectA",second=root/L"ProjectB",third=root/L"ProjectC",fourth=root/L"ProjectD",nested=first/L"nested",private_root=storage/L"private";
    std::string database;
    Fixture(){fs::create_directories(storage);fs::create_directories(first);fs::create_directories(second);fs::create_directories(third);fs::create_directories(fourth);fs::create_directories(nested);fs::create_directories(private_root);database=utf8(storage/L"workspaces.sqlite");}
    ~Fixture(){std::error_code ignored;fs::remove_all(root,ignored);}
};
using Handle=std::unique_ptr<void,decltype(&CloseHandle)>;
constexpr DWORD before_publication=71,after_publication=72;
// End only this isolated test process. No exception unwinding, SQLite close,
// application shutdown or acknowledgement to a client runs on this path.
[[noreturn]] void crash_here(DWORD stage){
    TerminateProcess(GetCurrentProcess(),stage);
    ExitProcess(3);
}
int move_child(const std::vector<std::string>& roots,bool before){
    STARTUPINFOW startup{};startup.cb=sizeof(startup);GetStartupInfoW(&startup);
    require(!GetConsoleWindow()&&(startup.dwFlags&STARTF_USESHOWWINDOW)&&startup.wShowWindow==SW_HIDE,
            "Move fixture was not hidden at launch");
    const auto root=fs::current_path(),owner=root/L"owner",dest=root/(before?L"staged":L"published");
    require(root.filename().native().starts_with(L"xmind-workspace-registry-")&&
            fs::is_regular_file(owner/L"storage.state"),"Missing isolated move fixture");
    const auto source=utf8(owner),target=utf8(dest);
    WorkspaceRegistry registry(utf8(owner/L"workspaces.sqlite"),roots,source);
    auto models=open_owner_models(utf8(owner/L"primary"/L"profile.state"),roots);
    const auto review=move_workspace_storage(source,source,target,registry,{});
    require(review.shared_models&&review.workspaces.size()==1,"Crash fixture needs two stores");
    if(!before){
        move_workspace_storage(source,source,target,registry,review.confirmation);
        crash_here(after_publication);
    }
    // A real deny-delete reader holds the atomic replacement in its retry
    // loop. Wait for both database copies and a closed, flushed new record.
    const auto file=CreateFileW((owner/L"storage.state").c_str(),GENERIC_READ,
        FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);
    require(file!=INVALID_HANDLE_VALUE,"Cannot hold the old storage record");
    Handle hold(file,CloseHandle);
    std::jthread watch([&](std::stop_token stop){
        while(!stop.stop_requested()){
            std::error_code ec;
            if(fs::is_directory(dest,ec)){
                unsigned copies=0;
                for(const auto& item:fs::directory_iterator(dest))
                    if(fs::is_regular_file(item.path()/L"state.sqlite",ec))++copies;
                if(copies==2)for(const auto& item:fs::directory_iterator(owner)){
                    const auto name=item.path().filename().native();
                    if(!name.starts_with(L"state-")||!name.ends_with(L".tmp"))continue;
                    const auto staged=CreateFileW(item.path().c_str(),GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_DELETE,
                                                  nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);
                    if(staged==INVALID_HANDLE_VALUE)continue;
                    LARGE_INTEGER size{};
                    const bool ready=GetFileSizeEx(staged,&size)&&size.QuadPart>0;
                    CloseHandle(staged);
                    if(ready)crash_here(before_publication);
                }
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        }
    });
    move_workspace_storage(source,source,target,registry,review.confirmation);
    return 4;
}
std::wstring test_image(){
    std::wstring image(32768,0);
    const auto count=GetModuleFileNameW(nullptr,image.data(),static_cast<DWORD>(image.size()));
    require(count&&count<image.size(),"Cannot find test executable");
    image.resize(count);
    return image;
}
void interrupt_move(const fs::path& root,const std::vector<std::string>& roots,bool before){
    const auto image=test_image();
    auto args=L"\""+image+L"\" \""+fs::u8path(roots.at(0)).native()+L"\" \""+
              fs::u8path(roots.at(1)).native()+L"\" "+(before?L"--before":L"--after");
    STARTUPINFOW startup{};startup.cb=sizeof(startup);startup.dwFlags=STARTF_USESHOWWINDOW;startup.wShowWindow=SW_HIDE;
    PROCESS_INFORMATION child{};
    require(CreateProcessW(image.c_str(),args.data(),nullptr,nullptr,FALSE,CREATE_NO_WINDOW,nullptr,root.c_str(),
                           &startup,&child)!=FALSE,"Cannot start interrupted move");
    Handle process(child.hProcess,CloseHandle);CloseHandle(child.hThread);
    require(WaitForSingleObject(process.get(),INFINITE)==WAIT_OBJECT_0,"Lost move fixture");
    DWORD result=0;
    require(GetExitCodeProcess(process.get(),&result)&&result==(before?before_publication:after_publication),
            "Fixture did not exit at the intended publication boundary");
}
void crash_recovery(const std::vector<std::string>& roots){
    Fixture fixture;
    const auto owner=fixture.root/L"owner",staged=fixture.root/L"staged",published=fixture.root/L"published";
    create_owner_root(owner);
    const auto source=utf8(owner),locator=utf8(owner/L"primary"/L"profile.state");
    WorkspaceRegistry registry(utf8(owner/L"workspaces.sqlite"),roots,source);
    const auto project=registry.create(utf8(fixture.first));
    const fs::path key=context_digest(project.workspace_id);
    create_owner_root(owner/key);
    const auto db=[&](const fs::path& path){return utf8(path/key/L"state.sqlite");};
    {
        auto models=open_owner_models(locator,roots);
        models->put_information("fixture","record","1").get();
        PersistenceService project_store(db(owner),roots);
        auto binding=bind_workspace_store(utf8(owner/key/L"profile.state"),db(owner),project_store);
        project_store.put_information("fixture","record","1").get();
    }
    interrupt_move(fixture.root,roots,true);
    require(workspace_storage(source)==source,"Unpublished copies replaced the active databases");
    const auto check=[&](const fs::path& active,const std::string& value,const std::string& update){
        auto models=open_owner_models(locator,roots);
        PersistenceService reopened(db(active),roots);
        auto binding=bind_workspace_store(utf8(owner/key/L"profile.state"),db(active),reopened);
        for(auto store:{models.get(),&reopened}){
            require(store->information("fixture","record").get()==value,"Storage crash lost an acknowledged write");
            store->put_information("fixture","record",update).get();
        }
    };
    check(owner,"1","2");
    const auto protected_copy=[&](const fs::path& path){
        try{check_workspace_storage(source,utf8(path));}catch(const std::runtime_error&){return true;}
        return false;
    };
    require(protected_copy(staged),"A crash left staged private databases eligible for project access");
    bool refused=false;
    try{registry.create(utf8(staged));}catch(const std::runtime_error&){refused=true;}
    require(refused&&registry.list().size()==1,"An interrupted copy was registered as a project");
    interrupt_move(fixture.root,roots,false);
    require(workspace_storage(source)==utf8(published),"Lost acknowledgement reverted a published move");
    check(published,"2","3");
    // Losing the decision record after publication must not reselect the
    // original database just because its recovery copy is still available.
    fs::rename(owner/L"storage.state",owner/L"unavailable.state");
    bool missing=false;
    try{(void)open_owner_models(locator,roots);}catch(const StorageMoveError&){missing=true;}
    require(missing&&!fs::exists(owner/L"storage.state"),"Missing location record silently reopened obsolete data");
    fs::rename(owner/L"unavailable.state",owner/L"storage.state");
    check(published,"3","4");
    require(protected_copy(staged)&&protected_copy(owner)&&protected_copy(published),"Recovery lost a storage boundary");
    refused=false;
    try{registry.add_folder(project.workspace_id,utf8(staged/key));}catch(const std::runtime_error&){refused=true;}
    require(refused&&registry.get(project.workspace_id).folders.size()==1,"Project gained access to an abandoned database");
    PersistenceService old(db(owner),roots),abandoned(db(staged),roots);
    require(old.information("fixture","record").get()=="2"&&abandoned.information("fixture","record").get()=="1",
            "Restart redirected a write to a recovery copy");
    std::cout<<"Storage recovery verified before publication and before acknowledgement\n";

    // The build and temporary roots can reside on different local volumes.
    // Use only those two test locations. Keep single-volume builds supported.
    const auto build=fs::path(test_image()).parent_path();
    const auto scratch=build/fixture.root.filename();
    const auto remote=scratch/L"moved",back=fixture.root/L"returned";
    wchar_t volume1[MAX_PATH]{},volume2[MAX_PATH]{};
    if(GetDriveTypeW(build.root_path().c_str())!=DRIVE_FIXED||remote.native().size()>155||
       !GetVolumeNameForVolumeMountPointW(fixture.root.root_path().c_str(),volume1,MAX_PATH)||
       !GetVolumeNameForVolumeMountPointW(build.root_path().c_str(),volume2,MAX_PATH)||
       std::wstring_view(volume1)==volume2){
        std::cout<<"Two distinct local fixture volumes unavailable, cross-volume check omitted\n";
        return;
    }
    create_owner_root(scratch);
    struct Cleanup{
        const fs::path& directory;
        ~Cleanup(){std::error_code ignored;fs::remove_all(directory,ignored);}
    } cleanup{scratch};
    const auto move=[&](const fs::path& from,const fs::path& to){
        auto models=open_owner_models(locator,roots);
        const auto review=move_workspace_storage(source,utf8(from),utf8(to),registry,{});
        move_workspace_storage(source,utf8(from),utf8(to),registry,review.confirmation);
        require(workspace_storage(source)==utf8(to),"Cross-volume move did not publish the new folder");
    };
    move(published,remote);
    check(remote,"4","5");
    fs::rename(remote,scratch/L"unavailable");
    missing=false;
    try{(void)open_owner_models(locator,roots);}catch(const std::runtime_error&){missing=true;}
    require(missing&&!fs::exists(remote),"Unavailable secondary volume selected stale databases");
    fs::rename(scratch/L"unavailable",remote);
    check(remote,"5","6");
    move(remote,back);
    check(back,"6","7");
    require(protected_copy(remote)&&protected_copy(staged),"A later move exposed a recovery folder");
    std::cout<<"Cross-volume storage round trip verified "<<utf8(fixture.root.root_name())
             <<" to "<<utf8(build.root_name())<<" and back\n";
}
}
int main(int argc,char** argv){
    if(argc!=3&&argc!=4){std::cerr<<"Expected xlang3 module and pure-library directories\n";return 2;}
    try{
        const std::vector<std::string> roots{argv[1],argv[2]};
        if(argc==4){
            require(std::string(argv[3])=="--before"||std::string(argv[3])=="--after","Invalid fixture mode");
            return move_child(roots,std::string(argv[3])=="--before");
        }
        crash_recovery(roots);
        Fixture fixture;
        const auto primary_path=utf8(fixture.first),second_path=utf8(fixture.second),nested_path=utf8(fixture.nested),private_path=utf8(fixture.private_root);
        const auto storage_path=utf8(fixture.storage);
        WorkspaceRegistry registry(fixture.database,roots,storage_path);
        {
            const auto owner=fixture.root/L"owner";
            create_owner_root(owner);
            const auto locator=utf8(owner/L"first"/L"profile.state");
            auto models=open_owner_models(locator,roots);
            models->put_information("fixture","owner",R"({"revision":1})").get();
            require(list_local_workspace_profiles(utf8(owner)).empty(),"Model storage appeared as a workspace");
            models.reset();
            fs::path model_dir;
            for(const auto& entry:fs::directory_iterator(owner))
                if(fs::is_regular_file(entry.path()/L"state.sqlite"))model_dir=entry.path();
            require(!model_dir.empty(),"Model database is missing");
            const auto unavailable=[&](const fs::path& expected){
                fs::rename(expected,fixture.root/L"unavailable");
                bool rejected=false;
                try{(void)open_owner_models(locator,roots);}catch(const std::runtime_error&){rejected=true;}
                require(rejected&&!fs::exists(expected),"Startup silently recreated missing owner data");
                fs::rename(fixture.root/L"unavailable",expected);
            };
            unavailable(model_dir/L"state.sqlite");
            models=open_owner_models(utf8(owner/L"second"/L"profile.state"),roots);
            require(models->information("fixture","owner").get()==R"({"revision":1})","The primary folder changed model storage");
            const std::uint8_t secret[]{11,32,54,76,98};
            models->put_credential("owner-models","model","fixture","Example",SecretBytes(secret),0).get();
            WorkspaceRegistry managed(utf8(owner/L"workspaces.sqlite"),roots,utf8(owner));
            const auto first_group=managed.create(primary_path);
            const auto moved=fixture.root/L"moved",again=fixture.root/L"again";
            const auto initial=move_workspace_storage(utf8(owner),utf8(owner),utf8(moved),managed,{});
            require(initial.shared_models&&initial.workspaces.empty()&&!fs::exists(moved),"Preview created a folder or included an unused registry entry");
            move_workspace_storage(utf8(owner),utf8(owner),utf8(moved),managed,initial.confirmation);
            require(workspace_storage(utf8(owner))==utf8(moved),"The first move was not published");
            models->put_information("fixture","owner",R"({"revision":2})").get();
            models.reset();
            unavailable(moved/model_dir.filename());
            models=open_owner_models(locator,roots);
            require(models->information("fixture","owner").get()==R"({"revision":2})","Post-move writes went to the old store");

            // Add an independent database after the first move and take it
            // offline. Missing data must prevent publishing a partial move.
            const auto outdated=move_workspace_storage(utf8(owner),utf8(moved),utf8(again),managed,{});
            const fs::path key=context_digest(first_group.workspace_id);
            create_owner_root(owner/key);
            create_owner_root(moved/key);
            {
                const auto file=utf8(moved/key/L"state.sqlite");
                PersistenceService added(file,roots);
                auto bound=bind_workspace_store(utf8(owner/key/L"profile.state"),file,added);
                added.put_information("fixture","added",R"({"revision":3})").get();
            }
            bool stale=false;
            try{move_workspace_storage(utf8(owner),utf8(moved),utf8(again),managed,outdated.confirmation);}
            catch(const StorageMoveError&){stale=true;}
            require(stale&&!fs::exists(again),"A confirmed move added a workspace the owner did not review");
            const auto review=move_workspace_storage(utf8(owner),utf8(moved),utf8(again),managed,{});
            require(review.workspaces.size()==1&&review.workspaces.front().root==primary_path&&
                    review.workspaces.front().name==first_group.name&&review.shared_models,"Review omitted a workspace or shared models");
            fs::rename(moved/key,fixture.root/L"offline");
            bool refused=false;
            try{move_workspace_storage(utf8(owner),utf8(moved),utf8(again),managed,review.confirmation);}
            catch(const StorageMoveError&){refused=true;}
            require(refused&&!fs::exists(again)&&workspace_storage(utf8(owner))==utf8(moved),
                    "A move omitted a newer offline database");
            fs::rename(fixture.root/L"offline",moved/key);
            models->put_information("fixture","owner",R"({"revision":4})").get();
            move_workspace_storage(utf8(owner),utf8(moved),utf8(again),managed,review.confirmation);
            models.reset();
            models=open_owner_models(locator,roots);
            require(models->information("fixture","owner").get()==R"({"revision":4})","Second move lost owner data");
            const auto resolved=models->resolve_credential("owner-models","model","fixture").get();
            require(std::ranges::equal(resolved.view(),secret),"Second move lost the encrypted credential");
            PersistenceService copied(utf8(again/key/L"state.sqlite"),roots);
            require(copied.information("fixture","added").get()==R"({"revision":3})","Second move lost offline data");
            for(const auto& path:{moved,again}){
                bool denied=false;
                try{managed.add_folder(WorkspaceTools(primary_path).identity(),utf8(path));}
                catch(const std::runtime_error&){denied=true;}
                require(denied,"Workspace could include current or recovery data");
            }
        }
        const auto created=registry.create(primary_path);
        require(created.workspace_id==WorkspaceTools(primary_path).identity(),"Workspace id must be anchored to its primary native folder identity");
        require(created.name=="ProjectA"&&created.revision==1,"A new workspace must start with one primary folder at revision one");
        require(created.folders.size()==1&&created.primary_folder_id==created.folders[0].folder_id&&created.folders[0].ordinal==0,"Primary folder must be first and explicit");
        require(created.folders[0].identity==WorkspaceTools(primary_path).identity(),"Folder identity must come from the verified native directory handle");

        const auto attached=registry.add_folder(created.workspace_id,second_path);
        require(attached.workspace_id==created.workspace_id,"Attaching a folder must not create a new workspace");
        require(attached.revision==2&&attached.folders.size()==2,"Folder attachment must advance one membership revision");
        require(attached.folders[0].folder_id==created.primary_folder_id&&attached.folders[1].ordinal==1,"Primary ordering must remain stable");
        require(attached.folders[0].identity!=attached.folders[1].identity,"Two native directories must keep distinct folder identities");
        require(registry.matching(nested_path).at(0).workspace_id==created.workspace_id,"Nested working directory must resolve to the primary workspace");
        require(registry.matching(second_path).at(0).workspace_id==created.workspace_id,"Attached directory must resolve to its registered workspace");
        require(registry.matching(utf8(fixture.third)).empty(),"An unrelated directory must not select a workspace");

        const auto repeated_create=registry.create(primary_path,"Ignored duplicate name");
        require(repeated_create.workspace_id==created.workspace_id&&repeated_create.revision==2&&repeated_create.name==created.name,"Reopening the same primary folder must preserve the registered workspace");
        bool duplicate_rejected=false;try{(void)registry.add_folder(created.workspace_id,second_path);}catch(const std::invalid_argument&){duplicate_rejected=true;}
        require(duplicate_rejected&&registry.get(created.workspace_id).revision==2,"Duplicate folder attachment must have no membership effect");
        bool overlap_rejected=false;try{(void)registry.add_folder(created.workspace_id,nested_path);}catch(const std::invalid_argument&){overlap_rejected=true;}
        require(overlap_rejected&&registry.get(created.workspace_id).revision==2,"Nested roots must be rejected before membership changes");
        bool private_rejected=false;try{(void)registry.add_folder(created.workspace_id,private_path);}catch(const std::invalid_argument&){private_rejected=true;}
        require(private_rejected&&registry.get(created.workspace_id).revision==2,"Private xMind storage must not become a workspace member");

        // Private roots can arrive from TEMP, profile configuration or a DOS
        // short path. Compare their resolved directory, not their spelling.
        for(const auto& storage_alias:{storage_path+"\\.",storage_path+"\\private\\.."}){
            WorkspaceRegistry aliased(fixture.database,roots,storage_alias);
            for(const auto& forbidden:{storage_path,private_path,utf8(fixture.root)}){
                bool add_rejected=false;try{(void)aliased.add_folder(created.workspace_id,forbidden);}catch(const std::invalid_argument&){add_rejected=true;}
                require(add_rejected,"An aliased private root, child or ancestor must not become a workspace member");
                bool create_rejected=false;try{(void)aliased.create(forbidden);}catch(const std::invalid_argument&){create_rejected=true;}
                require(create_rejected,"An aliased private root, child or ancestor must not become a workspace primary");
                require(aliased.get(created.workspace_id).revision==2&&aliased.list().size()==1,"Rejected private aliases must not mutate membership or create workspaces");
            }
        }
        const auto private_config=fixture.root/L".xMind";
        fs::create_directories(private_config);
        WorkspaceRegistry configured(fixture.database,roots,utf8(private_config/L"."));
        require(configured.create(primary_path).workspace_id==created.workspace_id,"A backend-private profile root must resolve without granting it workspace authority");
        WorkspaceRegistry drive_private(fixture.database,roots,utf8(fixture.root.root_path()));
        bool drive_rejected=false;try{(void)drive_private.create(primary_path);}catch(const std::invalid_argument&){drive_rejected=true;}
        require(drive_rejected,"A volume-root private boundary must reject its descendants");
        const auto private_file=fixture.root/L"not-a-directory";
        {std::ofstream file(private_file);file<<"fixture";}
        for(const auto& invalid:{utf8(fixture.root/L"absent"),utf8(private_file),storage_path+std::string(1,'\0')+"suffix"}){
            bool invalid_rejected=false;try{WorkspaceRegistry bad(fixture.database,roots,invalid);}catch(const std::invalid_argument&){invalid_rejected=true;}
            require(invalid_rejected,"Missing, file and NUL private storage paths must fail before registry access");
        }

        WorkspaceRegistry reopened(fixture.database,roots,storage_path);
        const auto groups=reopened.list();
        require(groups.size()==1&&groups.front().workspace_id==created.workspace_id&&groups.front().revision==2&&groups.front().folders.size()==2,"Workspace membership must reopen from xlang3 SQLite");
        std::exception_ptr first_failure,second_failure;
        std::thread first_attach([&]{try{(void)reopened.add_folder(created.workspace_id,utf8(fixture.third));}catch(...){first_failure=std::current_exception();}});
        std::thread second_attach([&]{try{(void)reopened.add_folder(created.workspace_id,utf8(fixture.fourth));}catch(...){second_failure=std::current_exception();}});
        first_attach.join();second_attach.join();
        if(first_failure)std::rethrow_exception(first_failure);if(second_failure)std::rethrow_exception(second_failure);
        const auto concurrent=reopened.get(created.workspace_id);
        require(concurrent.revision==4&&concurrent.folders.size()==4,"Concurrent attachments must serialize membership revisions without losing folders");
        for(std::size_t i=0;i<concurrent.folders.size();++i)require(concurrent.folders[i].ordinal==static_cast<std::int64_t>(i),"Concurrent folder ordering must remain gap-free");
        bool missing_rejected=false;try{(void)reopened.add_folder("windows-local-file-v1:missing",second_path);}catch(const std::out_of_range&){missing_rejected=true;}
        require(missing_rejected&&reopened.get(created.workspace_id).revision==4,"Unknown workspace IDs must not acquire folders");
        {
            Fixture unicode_fixture;
            const auto unicode_storage=unicode_fixture.root/L"\u5bc6\u94a5",unicode_private=unicode_storage/L"private";
            fs::create_directories(unicode_private);
            WorkspaceRegistry unicode_registry(utf8(unicode_storage/L"workspaces.sqlite"),roots,utf8(unicode_storage/L"."));
            const auto unicode_group=unicode_registry.create(utf8(unicode_fixture.first));
            bool unicode_rejected=false;try{(void)unicode_registry.add_folder(unicode_group.workspace_id,utf8(unicode_private));}catch(const std::invalid_argument&){unicode_rejected=true;}
            require(unicode_rejected&&unicode_registry.get(unicode_group.workspace_id).revision==1,"Unicode private roots must reject children without membership changes");
            require(unicode_registry.add_folder(unicode_group.workspace_id,utf8(unicode_fixture.second)).revision==2,"Unicode private boundaries must still allow unrelated public folders");
        }
        {
            Fixture names;WorkspaceRegistry named(names.database,roots,utf8(names.storage));
            const auto initial=named.create(utf8(names.first),"Design studio");
            require(initial.name=="Design studio"&&initial.folders.front().name=="ProjectA","A custom workspace name must be independent of its first folder name");
            const auto renamed=named.rename(initial.workspace_id,"Client projects","Design studio");
            require(renamed.name=="Client projects"&&renamed.workspace_id==initial.workspace_id&&renamed.revision==initial.revision&&renamed.primary_folder_id==initial.primary_folder_id&&renamed.folders.front().root==initial.folders.front().root,"Renaming must preserve identity, membership and admitted-work revision");
            bool stale=false;try{named.rename(initial.workspace_id,"Stale overwrite","Design studio");}catch(const agentflow::WorkspaceNameConflict&){stale=true;}require(stale,"Stale names cannot overwrite a concurrent rename");
            for(const auto& bad:{std::string{},std::string("   "),std::string("bad\nname"),std::string(1025,'x')}){bool refused=false;try{named.rename(initial.workspace_id,bad,"Client projects");}catch(const std::invalid_argument&){refused=true;}require(refused,"Invalid workspace names must be rejected");}
            WorkspaceRegistry restored(names.database,roots,utf8(names.storage));require(restored.create(utf8(names.first)).name=="Client projects","A saved workspace name must survive reopening without default-folder overwrite");
            named.set_session_archived(initial.workspace_id,"session-a",true);named.set_session_archived(initial.workspace_id,"session-a",true);
            require(restored.archived_sessions(initial.workspace_id)==std::vector<std::string>{"session-a"},"Archived session visibility must persist without duplicates");
            const auto other=named.create(utf8(names.second));require(named.archived_sessions(other.workspace_id).empty(),"Archives must remain scoped to their workspace");
            restored.set_session_archived(initial.workspace_id,"session-a",false);require(named.archived_sessions(initial.workspace_id).empty(),"Restore must remove archived visibility metadata");
            require(named.get(initial.workspace_id).revision==initial.revision,"Archive presentation must not change folder membership revision");
            require(restored.add_folder(initial.workspace_id,utf8(names.second)).name=="Client projects","Attaching a folder must retain the chosen workspace name");
            require(named.matching(utf8(names.second)).size()==2,"Shared members must remain ambiguous until the caller selects a primary folder");
        }
        std::cout<<"Native xlang3 workspace registry contracts passed\n";return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}

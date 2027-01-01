// Synthetic model on loopback. The graph still uses production HTTP transport,
// workspace tools, permission checks and embedded xlang3 persistence.
#include "httplib.h"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <atomic>
#include <sstream>
#include <vector>
#include <chrono>
#include <condition_variable>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <mutex>
#include <set>
#include <stdexcept>
#include <thread>

int run_graph_contract(int argc,char** argv);
namespace {
using Json=nlohmann::json;
namespace fs=std::filesystem;
using namespace std::chrono_literals;

void check(bool ok,const char* reason){if(!ok)throw std::runtime_error(reason);}

struct GraphPeer {
    std::mutex mutex;
    std::condition_variable arrived;
    std::set<std::string> parallel;
    std::atomic<int> calls{0};
    std::string error;

    Json respond(const Json& request){
        ++calls;
        std::string system,user,tool;
        int users=0;
        for(const auto& message:request.at("messages")){
            const auto& role=message.at("role");
            if(role=="user"){user=message.at("content").get<std::string>();++users;}
            if(role=="system")system+=message.at("content").get<std::string>()+'\n';
            if(role=="tool")tool=message.at("content").get<std::string>();
        }
        check(users==1,"Expected one graph task");
        if(user.find("Nested agent fixture")!=std::string::npos){
            check(user.find("Return a bounded nested result")!=std::string::npos,"Missing nested prompt");
            return {{"content","Synthetic nested agent response"}};
        }
        std::vector<std::string> tools;
        if(request.contains("tools"))for(const auto& item:request.at("tools"))
            tools.push_back(item.at("function").at("name").get<std::string>());
        std::istringstream lines(system);
        for(std::string line;std::getline(lines,line);){
            const auto begin=line.find("folder_id=");
            if(begin==std::string::npos||line.find("(attached)")==std::string::npos)continue;
            const auto start=begin+10;
            const auto folder=line.substr(start,line.find_first_of(" \r\t",start)-start);
            check(!folder.empty()&&user.find("root actual graph task")!=std::string::npos&&
                  std::find(tools.begin(),tools.end(),"read_file")!=tools.end(),"Missing attached folder or file tool");
            if(!tool.empty()){
                const auto result=Json::parse(tool);
                check(result.at("content")=="Actual graph secondary folder\n"&&result.at("folder_id")==folder&&
                      result.at("workspace_revision")==2,"Incorrect attached read");
                return {{"content","Agent read the captured secondary folder"}};
            }
            const auto args=Json{{"path","secondary.txt"},{"folder_id",folder}}.dump();
            const Json call={{"index",0},{"id","secondary-read"},{"type","function"},
                             {"function",{{"name","read_file"},{"arguments",args}}}};
            return {{"tool_calls",Json::array({call})}};
        }
        const bool left=user.find("parallel-left")!=std::string::npos;
        const std::string side=left?"left":"right",other=left?"right":"left";
        check(user.find("Actual left file")!=std::string::npos&&user.find("parallel-"+side)!=std::string::npos&&
              user.find("parallel-"+other)==std::string::npos,"Incorrect dependency or sibling task");
        const auto instructions=[](const std::string& name){
            return "Work as the "+name+"-side reviewer. Report only findings from your assigned branch.";
        };
        check(system.find(instructions(side))!=std::string::npos&&system.find(instructions(other))==std::string::npos&&
              tools==std::vector<std::string>{left?"read_file":"search_files"},"Incorrect role or sibling tools");
        std::unique_lock lock(mutex);
        check(parallel.insert(side).second,"Duplicate parallel request");
        arrived.notify_all();
        check(arrived.wait_for(lock,10s,[&]{return parallel.size()==2;}),"Graph branches did not overlap");
        return {{"content","Synthetic "+side+" response after actual dependency read"}};
    }

    void handle(const httplib::Request& req,httplib::Response& res){
        try{
            auto delta=respond(Json::parse(req.body));
            const Json choice={{"index",0},{"delta",delta},{"finish_reason",delta.contains("tool_calls")?"tool_calls":"stop"}};
            const Json event={{"choices",Json::array({choice})}};
            res.set_content("data: "+event.dump()+"\n\ndata: [DONE]\n\n","text/event-stream");
        }catch(const std::exception& ex){
            std::lock_guard lock(mutex);
            if(error.empty())error=ex.what();
            res.status=500;
        }
    }
};
}

int main(int argc,char** argv){
    if(argc==5)return run_graph_contract(argc,argv);
    if(argc!=4)return 2;
    const auto root=fs::u8path(argv[1])/("graph-runner-"+std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));
    try{
        check(fs::create_directory(root),"Graph runner fixture already exists");
        std::ofstream(root/"left.txt",std::ios::binary)<<"Actual left file\n";
        std::ofstream(root/"right.txt",std::ios::binary)<<"Actual right file\n";
        GraphPeer peer;
        httplib::Server server;
        server.new_task_queue=[](){return new httplib::ThreadPool(4);};
        server.Post("/chat",[&](const auto& request,auto& response){peer.handle(request,response);});
        const auto port=server.bind_to_any_port("127.0.0.1");
        check(port>0,"Cannot bind graph peer");
        auto endpoint="http://127.0.0.1:"+std::to_string(port)+"/chat";
        const auto utf8=root.u8string();
        std::string workspace(utf8.begin(),utf8.end());
        char* args[]={argv[0],workspace.data(),argv[2],argv[3],endpoint.data(),nullptr};
        std::jthread listener([&]{server.listen_after_bind();});
        server.wait_until_ready();
        const auto result=run_graph_contract(5,args);
        server.stop();
        listener.join();
        if(!peer.error.empty())throw std::runtime_error(peer.error);
        check(result==0&&peer.calls==5&&peer.parallel.size()==2,"Graph runner or model request count failed");
        fs::remove_all(root);
        return 0;
    }catch(const std::exception& error){
        std::cerr<<error.what()<<"\nGraph fixture retained at "<<root<<'\n';
        return 1;
    }
}

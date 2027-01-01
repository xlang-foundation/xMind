// Loopback-only scripted responses for the packaged process-code crash test.
// Never read or log credentials, workspace contents or message text.
#include "httplib.h"
#include "nlohmann/json.hpp"
#include <atomic>
#include <chrono>
#include <iostream>
#include <thread>

int main(){
    using namespace std::chrono_literals;
    using Json=nlohmann::json;
    httplib::Server server;
    server.new_task_queue=[] {return new httplib::ThreadPool(1);};
    server.set_payload_max_length(2*1024*1024);
    server.set_read_timeout(3,0);
    server.set_write_timeout(3,0);
    std::atomic<unsigned> requests{};
    std::atomic<bool> rejected{};
    server.Post("/v1/chat/completions",[&](const httplib::Request& request,httplib::Response& response){
        const auto index=++requests;
        const auto body=Json::parse(request.body,nullptr,false);
        bool command=false;
        if(body.is_object()&&body.contains("tools")&&body.at("tools").is_array()){
            for(const auto& tool:body.at("tools")){
                if(tool.contains("function")&&tool.at("function").contains("name")&&
                   tool.at("function").at("name")=="run_process")command=true;
            }
        }
        std::cout<<"request "<<index<<" command "<<command<<std::endl;
        if(index>2||!command||!body.contains("model")||body.at("model")!="worker-recovery"||
           !body.contains("stream")||body.at("stream")!=true){
            rejected=true;response.status=400;return;
        }
        Json delta={{"role","assistant"}};
        if(index==1){
            const Json call={{"index",0},{"id","invoke_once"},{"type","function"},
                {"function",{{"name","run_process"},{"arguments",
                    R"({"profile":"record","arguments":[],"workdir":".","timeout_ms":75000})"}}}};
            delta["tool_calls"]=Json::array({call});
        }else delta["content"]="Independent worker finished.";
        const Json choice={{"index",0},{"delta",delta},{"finish_reason",index==1?"tool_calls":"stop"}};
        const Json packet={{"id","reply_"+std::to_string(index)},{"model","worker-recovery"},
            {"choices",Json::array({choice})},{"usage",{{"prompt_tokens",7},{"completion_tokens",3},{"total_tokens",10}}}};
        response.set_content("data: "+packet.dump()+"\n\ndata: [DONE]\n\n","text/event-stream");
    });
    const auto port=server.bind_to_any_port("127.0.0.1");
    if(port<=0)return 2;
    std::cout<<"listening "<<port<<std::endl;
    std::jthread timer([&](std::stop_token stop){
        const auto end=std::chrono::steady_clock::now()+180s;
        while(!stop.stop_requested()&&requests<2&&!rejected&&std::chrono::steady_clock::now()<end)
            std::this_thread::sleep_for(100ms);
        if(!stop.stop_requested()){
            std::this_thread::sleep_for(2s);
            server.stop();
        }
    });
    const bool ok=server.listen_after_bind();
    return ok&&!rejected&&requests==2?0:1;
}

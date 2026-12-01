#include "agentflow/model_provider.hpp"
#include <chrono>
#include <iostream>
#include <optional>
#include <string>
#include <vector>
#include "nlohmann/json.hpp"

using namespace agentflow;
using namespace std::chrono_literals;
namespace {
void require(bool value,const char* message) {if(!value) throw std::runtime_error(message);}
struct Observation {
    std::vector<std::string> events;
    std::optional<int> status;
    std::size_t first_body=0;
    bool done=false;

    void record(const ModelEvent& event) {
        events.push_back(event.kind);
        if(event.kind=="model.http_response") {
            const auto value=nlohmann::json::parse(event.json);
            require(!status&&value.size()==2&&value.at("status").is_number_integer()&&
                value.at("request_id")=="0123456789abcdef0123456789abcdef",
                "Model diagnostics must contain only actual HTTP status and the validated request ID, once");
            status=value.at("status").get<int>();
        }
        if(event.kind=="model.http_first_body") {
            require(event.json=="{}","The first-body marker must omit response bytes and all metadata");
            ++first_body;
        }
        if(event.kind=="model.done") done=true;
    }
};
}
int main(int argc,char** argv) {
    if(argc!=2) return 2;
    try {
        const std::string base=argv[1],token="provider-protocol-test-not-a-real-key";
        SecretBytes secret({reinterpret_cast<const std::uint8_t*>(token.data()),token.size()});
        ChatProviderConfig config{base+"/chat","fixture-deployment",Capability::supported,Capability::supported,Capability::supported};
        ModelRequest request{{{MessageRole::user,"Protocol fixture"}},{{"read_file","Read a file",R"({"type":"object","properties":{"path":{"type":"string"}},"required":["path"]})"}},true,64};
        Observation observed;
        const auto observe=[&](const ModelEvent& event){observed.record(event);};
        const auto result=complete_chat(config,request,&secret,observe);
        require(observed.status==200,"Actual provider response status and request ID must reach the model event sink");
        require(observed.first_body==1&&observed.events.size()>=3&&observed.events[0]=="model.http_response"&&
            observed.events[1]=="model.http_first_body","The first-body marker must appear once before model data across multiple reads");
        require(observed.done && result.tool_calls.size()==1 && result.tool_calls[0].name=="read_file","Native adapter must deliver validated tool response");
        require(result.tool_calls[0].arguments_json==R"({"path":"README"})","Tool arguments must remain intact");
        for(const auto* route:{"/unknown","/incomplete"}) {
            config.endpoint=base+route;observed={};bool rejected=false;
            try {complete_chat(config,request,&secret,observe);}
            catch(const ModelProtocolError&) {rejected=true;}
            require(rejected&&!observed.done,"Invalid or unoffered tool response must not publish completion");
            require(!observed.status&&observed.first_body==1&&observed.events.front()=="model.http_first_body",
                "First-body diagnostics must work without a request ID and must precede parsed content");
        }
        config.endpoint=base+"/http-error";observed={};bool http_error=false;
        try{complete_chat(config,request,&secret,observe);}catch(const ProviderHttpError& error){http_error=error.status==429;}
        require(http_error&&observed.status==429&&observed.events==std::vector<std::string>{"model.http_response"},
            "HTTP failure must retain request correlation without a model first-body or completion event");

        config.deadline=3s;
        config.idle_timeout=300ms;
        for(const std::string route:{"/header-stall","/partial-body-stall"}) {
            config.endpoint=base+route;observed={};bool timed_out=false;
            try {complete_chat(config,request,&secret,observe);}
            catch(const TransportTimeout&) {timed_out=true;}
            require(timed_out&&observed.status==200,"Stalled streams must retain observed response headers and time out");
            const std::vector<std::string> expected=route=="/header-stall"?
                std::vector<std::string>{"model.http_response"}:
                std::vector<std::string>{"model.http_response","model.http_first_body"};
            require(observed.events==expected,"Only bytes delivered from the body may emit the marker, even without a complete SSE frame");
        }
        config.endpoint=base+"/bad-feature";config.tools=Capability::unknown;
        bool rejected=false;
        try {complete_chat(config,request,&secret,[](const ModelEvent&){});}
        catch(const std::invalid_argument&) {rejected=true;}
        require(rejected,"Unknown requested capability must fail before network request");
        std::cout<<"Native chat adapter wire contracts passed against a synthetic peer; no live model was called\n";return 0;
    } catch(const std::exception& error) {std::cerr<<error.what()<<'\n';return 1;}
}

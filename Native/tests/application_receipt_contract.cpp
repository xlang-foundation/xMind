#include "../apps/application_submission.hpp"
#include "agentflow/http_server.hpp"
#include "agentflow/local_profile.hpp"
#include <filesystem>

using namespace agentflow;
using Json=nlohmann::json;
namespace {
void require(bool ok,const char* why){if(!ok)throw std::runtime_error(why);}
struct RecordingOwner final:RunExecutor{
    PersistenceService& store;
    WorkspaceTools workspace;
    std::int64_t revision=3;
    int submissions=0;
    bool full=false;
    RecordingOwner(PersistenceService& store,const std::string& root):store(store),workspace(root){}
    bool healthy()const override{return true;}
    bool admission_full()const override{return full;}
    void cancel(const std::string&)override{throw std::logic_error("Unexpected cancel");}
    Run submit(std::string,std::string,std::string)override{throw std::logic_error("Unexpected unbound submit");}
    ExecutionWorkspaceMetadata execution_workspace()const override{
        return {true,workspace.root_path(),workspace.identity(),std::string(32,'b')};
    }
    WorkspaceMembershipSnapshot workspace_membership_snapshot()const override{
        return {workspace.identity(),revision,{{workspace.identity(),workspace.root_path()}}};
    }
    Run submit_workspace(std::string id,std::string session,std::string prompt,std::string,
                         WorkspaceAdmission target,std::optional<ProviderProfileAdmission>)override{
        validate_workspace_admission(target,execution_workspace());
        ++submissions;
        store.start_prompt_run(id,session,Json{{"content",prompt}}.dump()).get();
        store.transition(id,RunState::queued,RunState::running).get();
        return store.complete_run(id,R"({"content":"Recorded"})").get();
    }
};
}

void application_receipt_contract(const std::string& file,const std::vector<std::string>& paths){
    const auto path=std::filesystem::canonical(std::filesystem::current_path()).u8string();
    const std::string root(reinterpret_cast<const char*>(path.data()),path.size());
    const std::string token="native-request-recovery-test-only-32-bytes";
    const httplib::Headers headers={{"Authorization","Bearer "+token}};
    const Json input={{"protocol",1},{"request_id","stable-request"},{"prompt","Inspect the tree"},
                      {"expected_workspace_revision",3}};
    std::string session,id;
    for(bool reopened:{false,true}){
        PersistenceService store(file,paths);
        RecordingOwner owner(store,root);
        HttpServer server(store,token,&owner);
        auto local=std::make_shared<LocalProfileConnection>(LocalProfileConnection{
            root,"",51307,GetCurrentProcessId(),false,
            SecretBytes({reinterpret_cast<const std::uint8_t*>(token.data()),token.size()}),true,"thread","fixture",{}});
        const auto dispatch=server.embedded_requests(local->port);
        int writes=0,reads=0;
        bool drop=true;
        local->bound_requests=[&](httplib::Request& req,httplib::Response& res){
            if(req.method=="POST"){
                ++writes;
                // On reopen simulate losing the connection before another
                // submission could reach the backend. Never replay a root.
                if(reopened)throw std::runtime_error("Connection lost before dispatch");
                dispatch(req,res);
                if(drop&&res.status==202)throw std::runtime_error("Committed response lost");
                return;
            }
            if(req.path.starts_with("/v1/application-runs/receipts/"))++reads;
            dispatch(req,res);
        };
        ConsoleTransport client(local->port,root,local);
        auto result=submit_application_once(client,headers,input);
        require(result.reconciled&&writes==1&&reads==1&&owner.submissions==(reopened?0:1),
                "Expected one admission followed by one receipt lookup");
        const auto receipt=Json::parse(result.response->body);
        require(receipt.size()==7&&!receipt.contains("prompt")&&
                result.response->get_header_value("Cache-Control")=="no-store","Private receipt shape changed");
        if(!reopened){
            session=receipt.at("session_id");id=receipt.at("run_id");
            const auto page=client.Observe("/v1/runs/"+id+"/event-page?after=0",headers);
            require(page&&page->status==200,"Cannot attach to recovered run");
            const auto events=Json::parse(page->body);
            require(events.at("run_id")==id&&events.at("session_id")==session&&
                    events.at("request_id")==input.at("request_id")&&events.at("state")=="completed"&&
                    events.at("events").back().at("kind")=="run.completed","Watch lost the original receipt");
            auto view=headers;view.emplace("X-XMind-View-Origin","http://127.0.0.1:51308");
            require(client.Get("/v1/application-runs/receipts/stable-request",view)->status==403,
                    "A view request read the private admission binding");
            const auto before=reads;
            drop=false;
            store.create_session("existing","Explicit target").get();
            auto explicit_input=input;explicit_input["request_id"]="direct";explicit_input["session_id"]="existing";
            const auto direct=submit_application_once(client,headers,explicit_input);
            require(!direct.reconciled&&direct.response->status==202&&reads==before&&
                    Json::parse(direct.response->body).at("session_id")=="existing","Confirmed submit was retried");
            explicit_input["prompt"]="Changed";
            const auto conflict=submit_application_once(client,headers,explicit_input);
            require(!conflict.reconciled&&conflict.response->status==409&&reads==before&&owner.submissions==2,
                    "Conflicting request IDs must fail without recovery");
            auto busy=input;busy["request_id"]="no-capacity";owner.full=true;
            const auto rejected=submit_application_once(client,headers,busy);
            require(!rejected.reconciled&&rejected.response->status==503&&reads==before,"Capacity response was retried");
            require(client.Get("/v1/application-runs/receipts/no-capacity",headers)->status==404,
                    "An unused binding was treated as admission");
        }else{
            require(receipt.at("session_id")==session&&receipt.at("run_id")==id,"Restart changed identity");
            auto explicit_input=input;explicit_input["request_id"]="direct";explicit_input["session_id"]="existing";
            const auto direct=submit_application_once(client,headers,explicit_input);
            require(direct.reconciled&&Json::parse(direct.response->body).at("session_id")=="existing"&&
                    store.runs("existing").get().size()==1,"Explicit session binding failed after restart");
            const auto reject=[&](Json changed){
                const auto before=reads;
                bool refused=false;
                try{(void)submit_application_once(client,headers,changed);}catch(const std::runtime_error&){refused=true;}
                require(refused&&reads==before+1&&owner.submissions==0,"Wrong receipt accepted or replayed");
            };
            auto changed=input;changed["prompt"]="Different prompt";reject(changed);
            changed=input;changed["session_id"]=session;reject(changed);
            changed=input;changed["request_id"]="unknown";reject(changed);
            ++owner.revision;reject(input);
        }
        require(store.runs(session).get().size()==1&&store.run(id).get().state==RunState::completed&&
                store.run_history(id).get().size()==2,"Receipt recovery changed settled work");
    }
}

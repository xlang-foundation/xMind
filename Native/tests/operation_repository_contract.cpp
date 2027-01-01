#include "graph_schema_fixture.hpp"
#include "../apps/lost_process_review.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/backend_lease.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <iostream>
#include <atomic>
#include <random>
#include "nlohmann/json.hpp"

using namespace agentflow;
namespace {
void require(bool value,const char* message) {if(!value) throw std::runtime_error(message);}
template<class Error,class Action> void rejects(Action action) {
    try {action();} catch(const Error&) {return;} throw std::runtime_error("Expected rejection did not occur");
}
std::int64_t expiry() {return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()+600000;}
struct Directory {
    std::filesystem::path path=std::filesystem::temp_directory_path()/ ("xmind-operations-"+std::to_string(std::random_device{}()));
    Directory() {std::filesystem::create_directory(path);}
    ~Directory() {std::error_code ignored;std::filesystem::remove_all(path,ignored);}
};
void start(Repository& store,const std::string& id) {
    store.create_session(id,id);store.start_prompt_run(id,id,R"({"content":"operation contract"})");store.transition(id,RunState::queued,RunState::running);
}
}
int main(int argc,char** argv) {
    if(argc!=3) return 2;
    try {
        Directory folder;const auto database=(folder.path/"state.sqlite").string();
        const std::vector<std::string> roots{argv[1],argv[2]};
        OperationSpec spec{"main",folder.path.string(),"write_file",R"({"path":"result.txt","content":"Actual fixture effect"})"};
        {
            Repository store(database,roots);XlangSqlite inspect(database,roots);
            start(store,"main");
            rejects<std::invalid_argument>([&]{store.request_operation("invalid",spec,0);});
            auto malformed=spec;malformed.arguments_json="[]";
            rejects<std::invalid_argument>([&]{store.request_operation("invalid",malformed,expiry());});
            malformed.arguments_json=R"({"path":"safe","path":"different"})";
            rejects<std::invalid_argument>([&]{store.request_operation("invalid",malformed,expiry());});
            malformed.arguments_json=R"({"nested":{"same":1,"same":2}})";
            rejects<std::invalid_argument>([&]{store.request_operation("invalid",malformed,expiry());});
            malformed.arguments_json.clear();
            for(int depth=0;depth<70;++depth) malformed.arguments_json+="{\"nested\":";
            malformed.arguments_json+="0";for(int depth=0;depth<70;++depth) malformed.arguments_json+="}";
            rejects<std::invalid_argument>([&]{store.request_operation("invalid",malformed,expiry());});
            require(store.operations("main").empty(),"Invalid proposals must not persist");
            auto precise=spec;precise.tool="remote_effect";precise.arguments_json=R"({"value":18446744073709551616})";
            store.request_operation("precision",precise,expiry());store.decide_operation("precision",OperationDecision::allow,"fixture-controller");
            auto adjacent=precise;adjacent.arguments_json=R"({"value":18446744073709551617})";
            rejects<Conflict>([&]{store.claim_operation("precision",adjacent);});
            require(store.operation("precision").spec.arguments_json==precise.arguments_json,"Approval must retain exact JSON numeric bytes");
            inspect.execute("UPDATE operations SET expires_ms=1 WHERE id='precision'");
            rejects<Conflict>([&]{store.claim_operation("precision",precise);});
            store.request_operation("edit",spec,expiry());
            rejects<std::invalid_argument>([&]{store.decide_operation("edit",OperationDecision::allow,"");});
            require(store.operation("edit").decision_actor.empty() && store.operation("edit").state==OperationState::awaiting_approval,"Missing controller identity must not grant an operation");
            rejects<Conflict>([&]{store.claim_operation("edit",spec);});
            rejects<Conflict>([&]{store.complete_run("main",R"({"content":"premature"})");});
            rejects<std::invalid_argument>([&]{store.append_event("main","operation.succeeded","{}");});
            store.decide_operation("edit",OperationDecision::allow,"fixture-controller");
            rejects<Conflict>([&]{store.decide_operation("edit",OperationDecision::deny,"fixture-controller");});
            for(int field=0;field<4;++field) {
                auto changed=spec;
                if(field==0) changed.run_id="other";
                if(field==1) changed.workspace="other-workspace";
                if(field==2) changed.tool="shell";
                if(field==3) changed.arguments_json=R"({"path":"other.txt","content":"Actual fixture effect"})";
                rejects<Conflict>([&]{store.claim_operation("edit",changed);});
            }
            const auto events=store.events("main").size();
            inspect.execute("CREATE TRIGGER reject_claim BEFORE INSERT ON events WHEN NEW.kind='operation.executing' BEGIN SELECT RAISE(ABORT,'fault'); END");
            rejects<DatabaseError>([&]{store.claim_operation("edit",spec);});
            require(store.operation("edit").state==OperationState::ready && store.events("main").size()==events,"Claim/event fault must retain unconsumed approval atomically");
            inspect.execute("DROP TRIGGER reject_claim");
            auto reordered=spec;reordered.arguments_json=R"({"content":"Actual fixture effect","path":"result.txt"})";
            rejects<Conflict>([&]{store.claim_operation("edit",reordered);});
            require(store.claim_operation("edit",spec).state==OperationState::executing,"Only the exact approved payload may execute");
            rejects<Conflict>([&]{store.claim_operation("edit",spec);});
            rejects<Conflict>([&]{store.transition("main",RunState::running,RunState::cancelled);});
            start(store,"competing");auto competing=spec;competing.run_id="competing";
            store.request_operation("competing",competing,expiry());store.decide_operation("competing",OperationDecision::allow,"fixture-controller");
            rejects<Conflict>([&]{store.claim_operation("competing",competing);});
            require(store.operation("competing").state==OperationState::ready,"Competing workspace claim must not consume approval");
            // Actual fixture-side effect after the durable claim. This verifies
            // journal semantics, not the future production workspace write tool.
            {std::ofstream file(folder.path/"result.txt",std::ios::binary);file<<"Actual fixture effect";file.close();require(!file.fail(),"Actual fixture write failed");}
            inspect.execute("CREATE TRIGGER reject_outcome BEFORE INSERT ON events WHEN NEW.kind='operation.succeeded' BEGIN SELECT RAISE(ABORT,'fault'); END");
            rejects<DatabaseError>([&]{store.finish_operation("edit",OperationState::succeeded,R"({"path":"result.txt"})");});
            require(store.operation("edit").state==OperationState::executing,"Failed outcome journal must not imply success or repeatability");
            inspect.execute("DROP TRIGGER reject_outcome");
            store.finish_operation("edit",OperationState::succeeded,R"({"path":"result.txt"})");
            store.claim_operation("competing",competing);store.finish_operation("competing",OperationState::failed,R"({"reason":"fixture_no_effect"})");
            store.transition("competing",RunState::running,RunState::failed);
            rejects<Conflict>([&]{store.finish_operation("edit",OperationState::succeeded,"{}");});
            store.complete_run("main",R"({"content":"Recorded fixture result"})");
            start(store,"expiry");auto timed=spec;timed.run_id="expiry";
            store.request_operation("expired-pending",timed,expiry());
            inspect.execute("UPDATE operations SET expires_ms=1 WHERE id='expired-pending'");
            rejects<Conflict>([&]{store.decide_operation("expired-pending",OperationDecision::allow,"fixture-controller");});
            require(store.operation("expired-pending").state==OperationState::expired,"Expired decision must persist expiration");
            require(store.operation("expired-pending").decision_actor.empty(),"An expired attempted decision must not record a grant actor");
            store.request_operation("expired-ready",timed,expiry());store.decide_operation("expired-ready",OperationDecision::allow,"fixture-controller");
            inspect.execute("UPDATE operations SET expires_ms=1 WHERE id='expired-ready'");
            rejects<Conflict>([&]{store.claim_operation("expired-ready",timed);});
            require(store.operation("expired-ready").state==OperationState::expired,"An old granted approval must not execute");
            require(store.operation("expired-ready").decision_actor=="fixture-controller","Grant expiry must preserve the original controller identity");
            store.request_operation("denied",timed,expiry());store.decide_operation("denied",OperationDecision::deny,"fixture-controller");
            rejects<Conflict>([&]{store.claim_operation("denied",timed);});
            store.request_operation("cancel-pending",timed,expiry());
            store.request_operation("cancel-ready",timed,expiry());store.decide_operation("cancel-ready",OperationDecision::allow,"fixture-controller");
            rejects<Conflict>([&]{store.expire_operation("cancel-ready");});
            auto wrong_owner=timed;wrong_owner.run_id="other-owner";
            rejects<Conflict>([&]{store.cancel_operation("cancel-ready",wrong_owner);});
            require(store.operation("cancel-ready").state==OperationState::ready,"Invalid cancellation/expiry must not retire a valid grant");
            store.transition("expiry",RunState::running,RunState::cancelled);
            require(store.operation("cancel-pending").state==OperationState::cancelled && store.operation("cancel-ready").state==OperationState::cancelled,"Terminal owner must retire unused grants");
            require(store.operation("denied").state==OperationState::denied,"Cancellation must preserve past decisions");
            start(store,"interrupted");auto interrupted=spec;interrupted.run_id="interrupted";
            store.request_operation("uncertain",interrupted,expiry());store.decide_operation("uncertain",OperationDecision::allow,"fixture-controller");store.claim_operation("uncertain",interrupted);
            store.request_operation("interrupted-unused",interrupted,expiry());store.decide_operation("interrupted-unused",OperationDecision::allow,"fixture-controller");
            inspect.execute("CREATE TRIGGER reject_recovery BEFORE INSERT ON events WHEN NEW.kind='operation.uncertain' BEGIN SELECT RAISE(ABORT,'fault'); END");
            {BackendLease lease(database);rejects<DatabaseError>([&]{store.recover_interrupted(lease);});}
            require(store.run("interrupted").state==RunState::running && store.operation("uncertain").state==OperationState::executing && store.operation("interrupted-unused").state==OperationState::ready,"Recovery fault must roll back effect and run states together");
            inspect.execute("DROP TRIGGER reject_recovery");
            start(store,"paused");auto paused=spec;paused.run_id="paused";store.request_operation("paused-proposal",paused,expiry());store.transition("paused",RunState::running,RunState::paused);
        }
        {
            PersistenceService store(database,roots);
            require(store.run("interrupted").get().state==RunState::failed,"Restart must fail the interrupted owner");
            require(store.operation("uncertain").get().state==OperationState::uncertain,"Interrupted claim must persist an uncertain effect");
            require(store.operation("uncertain").get().decision_actor=="fixture-controller","Uncertain recovery must preserve controller attribution");
            require(store.operation("interrupted-unused").get().state==OperationState::cancelled,"Restart must retire an unused grant owned by the interrupted run");
            rejects<Conflict>([&]{store.claim_operation("uncertain",spec).get();});
            store.create_session("quarantined","quarantined").get();store.start_prompt_run("quarantined","quarantined",R"({"content":"new effect"})").get();store.transition("quarantined",RunState::queued,RunState::running).get();
            auto quarantined=spec;quarantined.run_id="quarantined";store.request_operation("new-id",quarantined,expiry()).get();store.decide_operation("new-id",OperationDecision::allow,"fixture-controller").get();
            rejects<Conflict>([&]{store.claim_operation("new-id",quarantined).get();});
            require(store.operation("new-id").get().state==OperationState::ready,"A new ID must not bypass an uncertain workspace effect");
            store.transition("quarantined",RunState::running,RunState::failed).get();
            require(store.operation("edit").get().state==OperationState::succeeded,"Recorded effect outcome must survive restart");
            {std::ifstream file(folder.path/"result.txt",std::ios::binary);const std::string content{std::istreambuf_iterator<char>(file),std::istreambuf_iterator<char>()};require(content=="Actual fixture effect","Actual recorded fixture effect must survive reopen");}
            require(store.run("paused").get().state==RunState::paused && store.operation("paused-proposal").get().state==OperationState::awaiting_approval,"Paused decision waits must survive restart");
            store.create_session("race","race").get();store.start_prompt_run("race","race",R"({"content":"race"})").get();store.transition("race",RunState::queued,RunState::running).get();
            std::filesystem::create_directory(folder.path/"separate-workspace");
            auto race=spec;race.run_id="race";race.workspace=(folder.path/"separate-workspace").string();store.request_operation("racing",race,expiry()).get();
            auto a=store.decide_operation("racing",OperationDecision::allow,"fixture-controller"),b=store.decide_operation("racing",OperationDecision::deny,"competing-controller");
            int winners=0;for(auto* future:{&a,&b}) {try {future->get();++winners;} catch(const Conflict&) {}}
            require(winners==1,"Only one competing controller decision may commit");
            require(store.operation("racing").get().state==OperationState::ready,"Worker preserves decision request order");
            require(store.operation("racing").get().decision_actor=="fixture-controller","Losing controller must not replace committed decision attribution");
            auto first=store.claim_operation("racing",race),second=store.claim_operation("racing",race);winners=0;
            for(auto* future:{&first,&second}) {try {future->get();++winners;} catch(const Conflict&) {}}
            require(winners==1,"Only one competing executor may claim");
            store.finish_operation("racing",OperationState::uncertain,R"({"reason":"explicit_uncertainty"})").get();
            rejects<Conflict>([&]{store.complete_run("race",R"({"content":"false success"})").get();});
            store.transition("race",RunState::running,RunState::failed).get();store.close();
        }
        // Restore live pauses without extending their deadlines. Distinguish
        // an unclaimed proposal from an uncertain effect or a user decision.
        {
            const auto path=(folder.path/"approval-restart.sqlite").string();
            Repository store(path,roots);XlangSqlite inspect(path,roots);
            const auto deadline=expiry();
            start(store,"review");
            auto proposal=spec;proposal.run_id="review";proposal.resources={"test-resource"};
            const auto original=store.request_operation("live",proposal,deadline);
            store.request_operation("old-review",proposal,deadline);
            store.request_operation("old-grant",proposal,deadline);
            store.decide_operation("old-grant",OperationDecision::allow,"controller");
            store.transition("review",RunState::running,RunState::paused);
            inspect.execute("UPDATE operations SET expires_ms=1 WHERE id IN ('old-review','old-grant')");
            start(store,"stopped");
            auto stopped=proposal;stopped.run_id="stopped";
            store.request_operation("interrupted-proposal",stopped,deadline);
            store.request_operation("unused-grant",stopped,deadline);
            store.decide_operation("unused-grant",OperationDecision::allow,"controller");
            BackendLease lease(path);
            inspect.execute("CREATE TRIGGER reject_restart BEFORE INSERT ON events WHEN NEW.kind='operation.cancelled' BEGIN SELECT RAISE(ABORT,'fault'); END");
            rejects<DatabaseError>([&]{store.recover_interrupted(lease);});
            require(store.operation("old-review").state==OperationState::awaiting_approval&&
                    store.operation("old-grant").state==OperationState::ready&&
                    store.run("stopped").state==RunState::running,"A failed restart partially published decisions");
            inspect.execute("DROP TRIGGER reject_restart");
            store.recover_interrupted(lease);
            const auto pending=store.pending_operations_for_session("review");
            require(pending.size()==1&&pending.front().id==original.id&&pending.front().expires_unix_ms==deadline&&
                    pending.front().spec.arguments_json==original.spec.arguments_json&&pending.front().spec.resources==proposal.resources&&
                    pending.front().decision_actor.empty(),"The original paused proposal or deadline changed");
            require(store.operation("old-review").state==OperationState::expired&&
                    store.operation("old-grant").state==OperationState::expired&&
                    store.operation("old-grant").decision_actor=="controller","Offline expiry lost an approval or revived an expired wait");
            for(const auto* id:{"interrupted-proposal","unused-grant"}){
                const auto retired=store.operation(id);
                const auto receipt=nlohmann::json::parse(retired.result_json);
                require(retired.state==OperationState::cancelled&&receipt.at("reason")=="server_restart_before_dispatch"&&
                        receipt.at("previous_state")==(retired.decision_actor.empty()?"awaiting_approval":"ready")&&
                        receipt.at("dispatched")==false&&retired.spec.arguments_json==original.spec.arguments_json&&
                        retired.spec.resources==original.spec.resources,"Interrupted proposal lost its immutable review data");
                rejects<Conflict>([&]{store.claim_operation(id,stopped);});
            }
            const auto review_count=store.events("review").size(),stopped_count=store.events("stopped").size();
            store.recover_interrupted(lease);
            require(store.events("review").size()==review_count&&store.events("stopped").size()==stopped_count,
                    "A second restart duplicated recovery events");
            store.decide_operation("live",OperationDecision::allow,"controller");
            rejects<Conflict>([&]{store.claim_operation("live",proposal);});
            store.transition("review",RunState::paused,RunState::running);
            auto wrong=proposal;wrong.resources={"changed-resource"};
            rejects<Conflict>([&]{store.claim_operation("live",wrong);});
            wrong=proposal;wrong.arguments_json=R"({"path":"other-file"})";
            rejects<Conflict>([&]{store.claim_operation("live",wrong);});
            require(store.claim_operation("live",proposal).state==OperationState::executing,"Exact revalidated proposal was lost");
            store.finish_operation("live",OperationState::failed,R"({"reason":"fixture_complete"})");
        }
        // Actual schema-v2 upgrade preserves existing conversations/credentials.
        const auto legacy=(folder.path/"legacy.sqlite").string();
        {Repository store(legacy,roots);store.create_session("retained","retained");store.append_message("retained","user",R"({"content":"retained"})");
#if defined(_WIN32)
         const SqlBytes bytes{1,2,3};store.put_credential("local","key","purpose","retained",SecretBytes(bytes),0);
#endif
        }
        {XlangSqlite old(legacy,roots);remove_graph_schema_fixture(old);old.execute("DROP TABLE operation_resources");old.execute("DROP TABLE operations");old.execute("PRAGMA user_version=2");old.execute("CREATE INDEX run_operations ON messages(session_id)");}
        rejects<DatabaseError>([&]{Repository failed_upgrade(legacy,roots);});
        {XlangSqlite old(legacy,roots);
         require(std::get<std::int64_t>(old.execute("PRAGMA user_version").rows[0][0])==2,"Failed v3 migration must retain the previous version");
         require(old.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='operations'").rows.empty(),"Failed v3 migration must roll back the newly created table");
         old.execute("DROP INDEX run_operations");}
        {Repository upgraded(legacy,roots);require(upgraded.history("retained").size()==1,"v2 migration must preserve conversations");
#if defined(_WIN32)
         require(upgraded.credentials("local").size()==1,"v2 migration must preserve encrypted credential metadata");
#endif
         XlangSqlite inspect(legacy,roots);require(std::get<std::int64_t>(inspect.execute("PRAGMA user_version").rows[0][0])==38,"Operation schema migration must advance to current version");}
        {
            using Json=nlohmann::json;
            const auto path=(folder.path/"lost-process.sqlite").string();
            BackendLease lease(path);
            Repository store(path,roots);
            const std::string note="Verified job exit and checked workspace changes.";
            for(const std::string id:{"lost","persistent","foreground","missing"}){
                start(store,id);
                OperationSpec effect{id,"workspace-"+id,"run_process",
                    Json{{"background",id!="foreground"},{"persistent",id=="persistent"}}.dump(),{}};
                store.request_operation(id,effect,expiry());
                store.decide_operation(id,OperationDecision::allow,"controller");
                store.claim_operation(id,effect);
                if(id!="missing")store.begin_process_output(id,id);
            }
            rejects<Conflict>([&]{store.acknowledge_lost_process("lost","local-owner",note,"lost");});
            store.recover_interrupted(lease);
            for(const std::string id:{"persistent","missing"})
                rejects<Conflict>([&]{store.acknowledge_lost_process(id,"local-owner",note,id);});
            rejects<Conflict>([&]{store.reconcile_interrupted_process("lost","local-owner",note);});
            rejects<Conflict>([&]{store.acknowledge_lost_process("lost","local-owner",note,"other");});
            rejects<Conflict>([&]{store.acknowledge_lost_process("lost","worker",note,"lost");});
            rejects<std::invalid_argument>([&]{store.acknowledge_lost_process("lost","local-owner","short","lost");});
            const auto foreground=store.acknowledge_lost_process("foreground","local-owner",note,"foreground");
            require(foreground.state==OperationState::failed&&Json::parse(foreground.result_json).at("reconciliation").at("output_incomplete")==true,"Foreground review must retain failure and missing output");
            const auto reviewed=store.acknowledge_lost_process("lost","local-owner",note,"lost");
            constexpr auto stop="--confirm-stopped-and-accept-lost-output";
            constexpr auto effects="--acknowledge-possible-side-effects";
            using lost_process_review::request;
            using lost_process_review::confirmed;
            rejects<std::invalid_argument>([&]{request("lost","lost","",effects,note);});
            rejects<std::invalid_argument>([&]{request("lost","lost",stop,"",note);});
            rejects<std::invalid_argument>([&]{request("lost","../lost",stop,effects,note);});
            rejects<std::invalid_argument>([&]{request("lost","lost",stop,effects,"missing");});
            const auto body=request("lost","lost",stop,effects,note);
            require(body.at("expected_run_id")=="lost"&&body.at("expected_tool")=="run_process"&&
                    body.at("owner_checked_stop_and_accepts_lost_output")==true&&
                    body.at("acknowledge_possible_side_effects")==true,"CLI did not bind restart review");
            const Json response={{"id",reviewed.id},{"run_id",reviewed.spec.run_id},{"tool",reviewed.spec.tool},
                {"state","failed"},{"result_json",reviewed.result_json},{"arguments_json","private"}};
            const auto summary=confirmed(response,"lost",body);
            require(summary.at("output_incomplete")==true&&!summary.contains("arguments_json")&&
                    !summary.contains("result_json")&&!summary.contains("note"),"Unsafe CLI restart review receipt");
            rejects<std::runtime_error>([&]{confirmed(response,"other",body);});
            rejects<std::runtime_error>([&]{confirmed(response,"lost",request("lost","other",stop,effects,note));});
            for(const auto* field:{"owner_checked_process_stop","output_incomplete","acknowledges_possible_side_effects","kind","note"}){
                auto altered=response,receipt=Json::parse(reviewed.result_json);
                receipt.at("reconciliation").erase(field);
                altered["result_json"]=receipt.dump();
                rejects<std::runtime_error>([&]{confirmed(altered,"lost",body);});
            }
            const auto result=Json::parse(reviewed.result_json);
            require(reviewed.state==OperationState::failed&&result.at("reason")=="server_restart"&&
                    !result.contains("process_tree_retired")&&result.at("reconciliation").at("output_incomplete")==true&&
                    result.at("reconciliation").at("note")==note,"Lost output must never become a verified result");
            rejects<Conflict>([&]{store.acknowledge_lost_process("lost","local-owner",note,"lost");});
        }
        const auto worker_database=(folder.path/"worker-recovery.sqlite").string();
        {
            Repository store(worker_database,roots);using Json=nlohmann::json;
            for(const std::string name:{"retired","live","active","mismatch","unconfirmed","embedded","not-worker"}){
                start(store,name);
                OperationSpec effect{name,"workspace-"+name,name=="not-worker"?"run_process":"xlang3_tool",
                    Json{{"execution",name=="embedded"?"in_process":"worker"}}.dump(),{}};
                store.request_operation(name,effect,expiry());
                store.decide_operation(name,OperationDecision::allow,"controller");
                store.claim_operation(name,effect);
                Json receipt={{"reason","trusted_callable_effect_uncertain"},{"operation_id",name=="mismatch"?"other":name}};
                if(name!="unconfirmed")receipt["worker_group_retired"]=name!="live";
                store.finish_operation(name,OperationState::uncertain,receipt.dump());
                if(name!="active")store.transition(name,RunState::running,RunState::failed);
            }
            const std::string note="Checked the worker log and workspace diff.";
            for(const std::string id:{"live","active","mismatch","unconfirmed","embedded","not-worker"}){
                rejects<Conflict>([&]{store.reconcile_retired_xlang_worker(id,"controller",note);});
                require(store.operation(id).state==OperationState::uncertain,"Rejected review lost quarantine");
            }
            rejects<std::invalid_argument>([&]{store.reconcile_retired_xlang_worker("retired","controller","short");});
            rejects<Conflict>([&]{store.reconcile_interrupted_process("retired","controller",note);});
            const auto reviewed=store.reconcile_retired_xlang_worker("retired","controller",note);
            const auto receipt=Json::parse(reviewed.result_json);
            require(reviewed.state==OperationState::failed&&receipt["reason"]=="trusted_callable_effect_uncertain"&&
                receipt["reconciliation"]["note"]==note&&receipt["worker_group_retired"]==true,
                "Review must preserve the worker failure and append the audit note");
            rejects<Conflict>([&]{store.reconcile_retired_xlang_worker("retired","controller",note);});
        }
        {
            Repository reopened(worker_database,roots);
            require(reopened.operation("retired").state==OperationState::failed&&
                reopened.operation("live").state==OperationState::uncertain,"Worker review did not survive restart");
        }
        const auto mcp_recovery_database=(folder.path/"mcp-recovery.sqlite").string();
        {
            Repository store(mcp_recovery_database,roots);using Json=nlohmann::json;
            for(const std::string name:{"recorded","active","unknown","wrong-id","success","non-mcp"}){
                start(store,name);OperationSpec effect{name,"workspace-"+name,name=="non-mcp"?"run_process":"mcp_tool",Json{{"server_config_id","peer-"+name}}.dump(),{"mcp-server:peer-"+name}};
                store.request_operation(name,effect,expiry());store.decide_operation(name,OperationDecision::allow,"controller");store.claim_operation(name,effect);
                const auto request="request-"+name;const Json response={{"jsonrpc","2.0"},{"id",name=="wrong-id"?"another-request":request},{"result",{{"content",Json::array({{{"type","text"},{"text","Browser startup failed"}}})},{"isError",name!="success"}}}};
                store.finish_operation(name,OperationState::uncertain,Json{{"reason",name=="unknown"?"mcp_dispatch_outcome_unknown":"mcp_peer_reported_tool_error"},{"request_id",request},{"response_json",response.dump()}}.dump());
                if(name!="active")store.transition(name,RunState::running,RunState::failed);
            }
            const std::string note="Reviewed saved browser startup error and external effects.";
            start(store,"interrupted");
            OperationSpec interrupted{"interrupted","workspace-interrupted","mcp_tool",
                Json{{"peer_tool","browser_use"},{"server_config_id","browser-1-2-3"}}.dump(),{"mcp-server:browser-1-2-3"}};
            store.request_operation("interrupted",interrupted,expiry());
            store.decide_operation("interrupted",OperationDecision::allow,"controller");
            store.claim_operation("interrupted",interrupted);
            store.finish_operation("interrupted",OperationState::uncertain,R"({"reason":"unexpected_mcp_dispatch_failure"})");
            auto review=[&]{return store.reconcile_acknowledged_mcp_error("interrupted","local-owner",note,true);};
            rejects<Conflict>(review);
            store.transition("interrupted",RunState::running,RunState::failed);
            rejects<Conflict>([&]{store.reconcile_acknowledged_mcp_error("interrupted","local-owner",note);});
            rejects<Conflict>([&]{store.reconcile_acknowledged_mcp_error("unknown","local-owner",note,true);});
            const auto reviewed=review();
            require(reviewed.state==OperationState::failed && Json::parse(reviewed.result_json)["reconciliation"]["kind"]=="reviewed_browser_dispatch" &&
                    store.run("interrupted").state==RunState::failed,"Browser review must preserve failure");
            rejects<Conflict>(review);
            for(const std::string name:{"active","unknown","wrong-id","success","non-mcp"})rejects<Conflict>([&]{store.reconcile_acknowledged_mcp_error(name,"controller",note);});
            rejects<std::invalid_argument>([&]{store.reconcile_acknowledged_mcp_error("recorded","controller","short");});
            start(store,"next");OperationSpec next{"next","workspace-recorded","mcp_tool",R"({"server_config_id":"peer-recorded"})",{"mcp-server:peer-recorded"}};rejects<WorkspaceEffectUncertain>([&]{store.request_operation("next",next,expiry());});
            require(store.operation("next").state==OperationState::cancelled&&store.operation("next").decision_actor.empty(),"An uncertain MCP resource must block before review");
            const auto original=Json::parse(store.operation("recorded").result_json);const auto resolved=store.reconcile_acknowledged_mcp_error("recorded","controller",note);const auto receipt=Json::parse(resolved.result_json);
            require(resolved.state==OperationState::failed&&receipt["response_json"]==original["response_json"]&&receipt["reconciliation"]["acknowledges_possible_side_effects"]==true,"MCP resolution must retain the actual error and explicit audit");
            require(store.run("recorded").state==RunState::failed,"Resolution must not replay or complete the failed run");rejects<Conflict>([&]{store.reconcile_acknowledged_mcp_error("recorded","controller",note);});
            rejects<Conflict>([&]{store.claim_operation("next",next);});
            store.request_operation("fresh",next,expiry());store.decide_operation("fresh",OperationDecision::allow,"controller");
            store.claim_operation("fresh",next);store.finish_operation("fresh",OperationState::succeeded,"{}");
        }
        {Repository reopened(mcp_recovery_database,roots);require(reopened.operation("recorded").state==OperationState::failed&&reopened.operation("unknown").state==OperationState::uncertain,"Reopen must preserve resolution and unrelated quarantine");}
        const auto resource_database=(folder.path/"resources.sqlite").string();
        {
            Repository store(resource_database,roots);start(store,"a");start(store,"b");start(store,"c");
            OperationSpec a{"a","workspace-a","mcp_tool",R"({"server_config_id":"shared-server","arguments_json":"{}"})",{"mcp-server:shared-server"}};
            auto b=a;b.run_id="b";b.workspace="workspace-b";
            auto bad=a;bad.resources.push_back(bad.resources[0]);rejects<std::invalid_argument>([&]{store.request_operation("duplicate-resource",bad,expiry());});
            store.request_operation("resource-a",a,expiry());store.decide_operation("resource-a",OperationDecision::allow,"fixture-controller");
            auto changed=a;changed.resources={"mcp-server:another-server"};rejects<Conflict>([&]{store.claim_operation("resource-a",changed);});
            store.claim_operation("resource-a",a);store.request_operation("resource-b",b,expiry());store.decide_operation("resource-b",OperationDecision::allow,"fixture-controller");
            rejects<WorkspaceEffectBusy>([&]{store.claim_operation("resource-b",b);});
            require(store.operation("resource-b").state==OperationState::ready,"Contending multi-resource claim must remain unconsumed");
            store.finish_operation("resource-a",OperationState::succeeded,R"({"acknowledged":true})");store.claim_operation("resource-b",b);
            auto c=a;c.run_id="c";c.workspace="workspace-c";c.resources={"mcp-server:independent-server"};c.arguments_json=R"({"server_config_id":"independent-server"})";
            store.request_operation("resource-c",c,expiry());store.decide_operation("resource-c",OperationDecision::allow,"fixture-controller");store.claim_operation("resource-c",c);store.finish_operation("resource-c",OperationState::succeeded,"{}");
            store.request_operation("racing",a,expiry());store.decide_operation("racing",OperationDecision::allow,"fixture-controller");
            store.finish_operation("resource-b",OperationState::uncertain,R"({"reason":"labeled_resource_uncertainty"})");
            rejects<WorkspaceEffectUncertain>([&]{store.claim_operation("racing",a);});
            auto rotated=a;rotated.arguments_json=R"({"server_config_id":"shared-server","config_revision":2})";
            rejects<WorkspaceEffectUncertain>([&]{store.request_operation("rotated",rotated,expiry());});
            require(store.operation("rotated").state==OperationState::cancelled&&store.operation("rotated").decision_actor.empty(),"An uncertain MCP resource must block before review");
            // Reconstruct an actual schema-v3 journal, retaining the old MCP
            // operation payload; v4 must derive its stable server resource.
            XlangSqlite old(resource_database,roots);remove_graph_schema_fixture(old);old.execute("DROP TABLE operation_resources");old.execute("PRAGMA user_version=3");old.execute("CREATE INDEX resource_operations ON messages(session_id)");
        }
        rejects<DatabaseError>([&]{Repository failed_v4(resource_database,roots);});
        {
            XlangSqlite old(resource_database,roots);require(std::get<std::int64_t>(old.execute("PRAGMA user_version").rows[0][0])==3,"Failed resource migration must preserve version three");
            require(old.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='operation_resources'").rows.empty(),"Resource migration failure must roll back the new table");old.execute("DROP INDEX resource_operations");
        }
        {
            Repository migrated(resource_database,roots);require(migrated.operation("resource-b").spec.resources==std::vector<std::string>{"mcp-server:shared-server"},"v3 MCP migration must restore the stable server resource");
            start(migrated,"after-migration");OperationSpec next{"after-migration","another-workspace","mcp_tool",R"({"server_config_id":"shared-server"})",{"mcp-server:shared-server"}};
            rejects<WorkspaceEffectUncertain>([&]{migrated.request_operation("after-migration",next,expiry());});
            require(migrated.operation("after-migration").state==OperationState::cancelled&&migrated.operation("after-migration").decision_actor.empty(),"An uncertain MCP resource must block before review");
            require(migrated.operation("resource-b").state==OperationState::uncertain,"Migration must not release or resolve an uncertain remote effect");
        }
        const auto input_database=(folder.path/"mcp-inputs.sqlite").string();
        {
            Repository store(input_database,roots);start(store,"input-run");OperationSpec mcp{"input-run",folder.path.string(),"mcp_tool",R"({"server_config_id":"server"})",{"mcp-server:server"}};
            store.request_operation("input-operation",mcp,expiry());store.decide_operation("input-operation",OperationDecision::allow,"fixture-controller");store.claim_operation("input-operation",mcp);
            McpInputRequestSpec request;request.id="input-request";request.run_id="input-run";request.operation_id="input-operation";request.server_config_id="server";request.config_revision=1;request.peer_tool="ask_user";request.request_key="opaque-peer-key";request.request_json=R"({"method":"elicitation/create","params":{"mode":"form","message":"Confirm the target","requestedSchema":{"type":"object","properties":{"target":{"type":"string"}},"required":["target"]}}})";request.expires_unix_ms=expiry();
            const auto published=store.publish_mcp_input_request(request);require(published.state=="waiting"&&store.mcp_input_requests("input-run").size()==1,"A peer form must be durable and visible only while pending");
            rejects<NotFound>([&]{store.answer_mcp_input_request("foreign-run","input-request",R"({"action":"decline"})","fixture-controller");});
            const auto answered=store.answer_mcp_input_request("input-run","input-request",R"({"action":"accept","content":{"target":"TestProj"}})","fixture-controller");require(answered.state=="answered"&&answered.actor=="fixture-controller"&&answered.response_json==R"({"action":"accept","content":{"target":"TestProj"}})","One authenticated response must settle the exact peer request");
            rejects<Conflict>([&]{store.answer_mcp_input_request("input-run","input-request",R"({"action":"cancel"})","fixture-controller");});require(store.mcp_input_requests("input-run").empty(),"Answered forms must leave the pending view");
            const auto events=store.events("input-run");require(std::count_if(events.begin(),events.end(),[](const auto& event){return event.kind=="mcp.input.requested";})==1&&std::count_if(events.begin(),events.end(),[](const auto& event){return event.kind=="mcp.input.answered";})==1,"Request and answer must each have one durable run event");
        }
        std::cout<<"Native operation journal contracts passed: exact approvals, one-shot claims, expiry, atomic faults, concurrent decisions, real fixture effect and uncertain recovery. Production effect tools are not integrated.\n";
        return 0;
    } catch(const std::exception& error) {std::cerr<<error.what()<<'\n';return 1;}
}

#include "agentflow/repository.hpp"
#include "agentflow/run_executor.hpp"
#include "agentflow/backend_lease.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include "graph_schema_fixture.hpp"
#include "../third_party/nlohmann/json.hpp"
#include <algorithm>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <random>

using namespace agentflow;
namespace {
void require(bool value,const char* message) {if(!value) throw std::runtime_error(message);}
template<class Error,class Function> void rejects(Function action) {
    try {action();} catch(const Error&) {return;} throw std::runtime_error("Expected rejection did not occur");
}
struct Directory {
    std::filesystem::path path;
    Directory() {
        std::random_device random;
        for(int i=0;i<32;++i) {
            auto candidate=std::filesystem::temp_directory_path()/("xmind-repository-"+std::to_string(random())+"-"+std::to_string(random()));
            if(std::filesystem::create_directory(candidate)) {path=std::move(candidate);return;}
        }
        throw std::runtime_error("Cannot create test directory");
    }
    ~Directory() {std::error_code ignored;std::filesystem::remove_all(path,ignored);}
};
#if defined(_WIN32)
void long_backend_lease(const Directory& directory,const std::vector<std::string>& roots) {
    // Real native lease and embedded xlang3 SQLite at the product failure's
    // boundary: database254 UTF-16 units, unchanged sidecar267 (>MAX_PATH).
    auto parent=directory.path/"long-backend";const std::filesystem::path name="state.sqlite";
    require((parent/name).native().size()<254,"Owned temporary prefix must permit the exact long-path case");
    while((parent/name).native().size()+60<254)parent/=std::wstring(40,L'x');
    const auto needed=254-(parent/name).native().size();
    std::filesystem::path filename=name;
    if(needed>=2)parent/=std::wstring(needed-1,L'y');else if(needed==1)filename="xstate.sqlite";
    const auto database=parent/filename;std::filesystem::create_directories(parent);
    require(database.native().size()==254,"Long database spelling must remain254 units");
    auto sidecar=database;sidecar+=".backend-lock";
    require(sidecar.native().size()==267,"Lease sidecar must retain original267-unit spelling");
    const auto encoded=database.u8string();const std::string path(encoded.begin(),encoded.end());
    const auto extended=std::filesystem::path(L"\\\\?\\"+database.native()).u8string();const std::string extended_path(extended.begin(),extended.end());
    {
        BackendLease owner(path);require(owner.covers(path),"Long lease must cover its public canonical database");
        rejects<Conflict>([&]{BackendLease competing(path);});
        rejects<Conflict>([&]{BackendLease competing(extended_path);});
        Repository persisted(path,roots);persisted.create_session("long-session","Native long lease fixture");
        persisted.append_message("long-session","user",R"({"content":"Synthetic persistence marker; no model or keys"})");
        persisted.put_information("long-lease","marker",R"({"retained":true})");
        require(owner.covers(extended_path),"Existing extended spelling must cover the same physical database");
        require(!owner.covers((parent/"other.sqlite").string()),"Long lease must not cover another database");
    }
    {
        BackendLease reopened(extended_path);require(reopened.covers(path),"Released long lease must reopen through extended spelling");
        rejects<Conflict>([&]{BackendLease competing(path);});
        Repository persisted(path,roots);
        require(persisted.history("long-session").size()==1,"Long database conversation must survive lease release/reopen");
        require(persisted.information("long-lease","marker")==R"({"retained":true})","Long database information must survive reopen");
    }
    BackendLease final_owner(path);require(final_owner.covers(path),"Extended-owner release must allow ordinary spelling again");
}
#endif
}
int main(int argc,char** argv) {
    if(argc!=3) {std::cerr<<"Expected package and stdlib-source roots\n";return 2;}
    try {
        Directory directory; const auto path=(directory.path/"state.sqlite").string();
        const std::vector<std::string> roots{argv[1],argv[2]};
        const auto migration_path=(directory.path/"v19-inbox.sqlite").string();
        {
            BackendLease owner(migration_path);Repository legacy(migration_path,roots);
            legacy.create_session("migrated","v19 inbox");
            legacy.enqueue_session_input("migrated-claimed","migrated","Claimed before migration");
            legacy.enqueue_session_input("migrated-queued","migrated","Pending before migration");
            rejects<Conflict>([&]{legacy.start_prompt_run("skip","migrated",R"({"content":"Pending before migration"})",{},{},"migrated-queued");});
            legacy.start_prompt_run("migrated-run","migrated",R"({"content":"Claimed before migration"})",{},{},"migrated-claimed");
        }
        {
            XlangSqlite legacy(migration_path,roots);
            remove_dynamic_plan_owner_scope_fixture(legacy);
            legacy.execute("DROP INDEX session_inbox_order");legacy.execute("ALTER TABLE session_inbox RENAME TO session_inbox_v20");
            legacy.execute("CREATE TABLE session_inbox(id TEXT PRIMARY KEY NOT NULL,session_id TEXT NOT NULL REFERENCES sessions(id),content TEXT NOT NULL CHECK(length(content)>0),state TEXT NOT NULL CHECK(state IN ('queued','claimed')),created_ms INTEGER NOT NULL CHECK(created_ms>0),run_id TEXT UNIQUE REFERENCES runs(id),CHECK((state='queued' AND run_id IS NULL) OR (state='claimed' AND run_id IS NOT NULL)))");
            legacy.execute("INSERT INTO session_inbox(id,session_id,content,state,created_ms,run_id) SELECT id,session_id,content,state,created_ms,run_id FROM session_inbox_v20");
            legacy.execute("DROP TABLE session_inbox_v20");legacy.execute("CREATE INDEX session_inbox_order ON session_inbox(session_id,state,created_ms,id)");legacy.execute("DROP TABLE session_models");legacy.execute("PRAGMA user_version=19");
        }
        {
            BackendLease owner(migration_path);Repository migrated(migration_path,roots);
            const auto before=migrated.session_inbox("migrated");const auto claimed=std::find_if(before.begin(),before.end(),[](const auto& item){return item.id=="migrated-claimed";});require(before.size()==2&&claimed!=before.end()&&claimed->state=="claimed"&&claimed->run_id=="migrated-run","v19 migration must preserve existing claimed input and its run link");
            migrated.cancel_session_input("migrated","migrated-queued");
            const auto after=migrated.session_inbox("migrated");require(after.size()==1&&after[0].id=="migrated-claimed","v19 migration must retain queued data and allow cancellation without exposing tombstones");
        }
#if defined(_WIN32)
        long_backend_lease(directory,roots);
#endif
        std::int64_t cursor=0;
        {
            BackendLease owner(path); Repository first(path,roots),second(path,roots);
            first.create_session("session","shared");
            first.create_session("inbox","durable inbox fixture");
            for(int i=0;i<32;++i)first.enqueue_session_input("capacity-"+std::to_string(i),"inbox","Fill queue");
            rejects<RunBusy>([&]{second.enqueue_session_input("capacity-rejected","inbox","Keep draft");});
            rejects<NotFound>([&]{first.session_inbox("inbox","capacity-rejected");});
            require(second.enqueue_session_input("capacity-1","inbox","Fill queue").id=="capacity-1","Replay remains available at capacity");
            first.cancel_session_input("inbox","capacity-0");
            second.enqueue_session_input("capacity-retry","inbox","Keep draft");
            require(first.session_inbox("inbox").size()==32,"Released capacity must admit one explicit retry");
            for(int i=1;i<32;++i)second.cancel_session_input("inbox","capacity-"+std::to_string(i));
            second.cancel_session_input("inbox","capacity-retry");
            const auto queued=first.enqueue_session_input("queued-input-1","inbox","Persisted prompt survives refresh and backend reopen");
            require(queued.state=="queued"&&queued.run_id.empty(),"New session input must enter the durable queue");
            const auto removable=first.enqueue_session_input("queued-input-remove","inbox","This prompt can still be cancelled");
            second.cancel_session_input("inbox",removable.id);
            require(second.session_inbox("inbox").size()==1,"Cancellation must remove a still-queued item across repository connections");
            second.cancel_session_input("inbox","queued-input-remove");
            rejects<Conflict>([&]{second.enqueue_session_input("queued-input-remove","inbox","This prompt can still be cancelled");});
            const auto replay=second.enqueue_session_input("queued-input-1","inbox","Persisted prompt survives refresh and backend reopen");
            require(replay.id==queued.id&&second.session_inbox("inbox").size()==1,"Queue admission must be idempotent and visible across repository connections");
            const auto claimed=first.start_prompt_run("inbox-run","inbox",R"({"content":"Persisted prompt survives refresh and backend reopen"})",{}, {},queued.id);
            const auto inbox_after_claim=second.session_inbox("inbox");
            const auto full=second.claimed_input("inbox",queued.id);
            require(full.content==queued.content&&full.run_id==claimed.id&&full.state=="claimed","Claim lookup must identify the original prompt and run");
            require(second.session_inbox("inbox",queued.id).front().content.empty(),"Status receipts remain content-free");
            rejects<NotFound>([&]{first.claimed_input("session",queued.id);});
            rejects<NotFound>([&]{first.claimed_input("inbox",removable.id);});
            require(claimed.state==RunState::queued&&inbox_after_claim.size()==1&&inbox_after_claim[0].state=="claimed"&&inbox_after_claim[0].run_id==claimed.id,"Run admission must atomically claim its exact queued input");
            rejects<Conflict>([&]{second.start_prompt_run("inbox-replay-run","inbox",R"({"content":"Persisted prompt survives refresh and backend reopen"})",{}, {},queued.id);});
            const auto attached=first.enqueue_session_input("queued-input-files","inbox","Queue a file",R"([{"path":"README.md","folder_id":"workspace","name":"README"}])","workspace",4);
            rejects<NotFound>([&]{second.claimed_input("inbox",attached.id);});
            const auto attached_replay=second.enqueue_session_input("queued-input-files","inbox","Queue a file",R"([{"path":"README.md","folder_id":"workspace","name":"README"}])","workspace",4);
            require(attached.files_json==attached_replay.files_json&&attached.workspace_id=="workspace"&&attached.workspace_revision==4,"Queued attachment references and their workspace revision must survive inbox replay");
            rejects<Conflict>([&]{second.enqueue_session_input("queued-input-files","inbox","Queue a file",R"([{"path":"src/changed.cpp","folder_id":"workspace","name":"changed.cpp"}])","workspace",4);});
            rejects<Conflict>([&]{first.start_prompt_run("queued-input-files-mismatch","inbox",R"({"content":"Queue a file"})",{}, {},attached.id);});
            second.cancel_session_input("inbox",queued.id);
            first.transition("inbox-run",RunState::queued,RunState::cancelled,R"({"reason":"contract_cleanup"})");
            // Force a real eviction rather than relying on a mocked short list.
            first.create_session("long-inbox","Claim lookup after window eviction");
            for(int i=0;i<129;++i){
                const auto suffix=std::to_string(i);
                const auto item=first.enqueue_session_input("old-input-"+suffix,"long-inbox","Review "+suffix);
                const auto run=first.start_prompt_run("old-run-"+suffix,"long-inbox",
                    nlohmann::json{{"content",item.content}}.dump(),{}, {},item.id);
                first.transition(run.id,RunState::queued,RunState::cancelled,R"({"reason":"contract_cleanup"})");
            }
            const auto window=second.session_inbox("long-inbox");
            require(window.size()==128&&window.front().id=="old-input-1","Expected first claim outside the visible inbox");
            const auto oldest=second.claimed_input("long-inbox","old-input-0");
            require(oldest.run_id=="old-run-0"&&oldest.content=="Review 0","Older claim was lost after eviction");
            first.put_information("agents","coding",R"({"model":"test"})");
            require(second.information("agents","coding")==R"({"model":"test"})","Information must be shared");
            rejects<DatabaseError>([&]{first.put_information("agents","coding","invalid JSON");});
            require(second.information("agents","coding")==R"({"model":"test"})","Invalid update must roll back");
            rejects<std::invalid_argument>([&]{first.put_information("secrets","key","{}");});
            first.create_run("run","session");
            rejects<Conflict>([&]{second.create_run("competitor","session");});
            first.transition("run",RunState::queued,RunState::running);
            cursor=second.events("run").back().sequence;
            rejects<DatabaseError>([&]{first.transition("run",RunState::running,RunState::completed,"invalid JSON");});
            require(second.run("run").state==RunState::running,"State must roll back with rejected event");
            require(second.events("run",cursor).empty(),"Failed transition must publish no event");
            rejects<Conflict>([&]{second.transition("run",RunState::queued,RunState::failed);});
            first.append_message("session","user",R"({"content":"hello"})");
            first.transition("run",RunState::running,RunState::completed);
            rejects<Conflict>([&]{second.append_event("run","model.text","{}");});
            first.create_run("interrupted","session");
        }
        {
            BackendLease owner(path); Repository reopened(path,roots);
            require(reopened.history("session").size()==1,"Conversation must survive reopen");
            require(reopened.events("run",cursor).size()==1,"Cursor replay must survive reopen");
            require(reopened.run("interrupted").state==RunState::queued,"Opening must not recover automatically");
            require(reopened.recover_interrupted(owner)==1,"Recovery must fail the interrupted root");
            require(reopened.recover_interrupted(owner)==0,"Recovery must be idempotent");
            XlangSqlite faults(path,roots);
            faults.execute("CREATE TRIGGER reject_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'fault'); END");
            rejects<DatabaseError>([&]{reopened.create_run("rollback","session");});
            rejects<NotFound>([&]{reopened.run("rollback");});
            faults.execute("DROP TRIGGER reject_event");
            reopened.create_run("rollback","session");
            require(reopened.events("rollback").size()==1,"Fault must leave no orphan run or event");
            reopened.create_session("delete-parent","session deletion fixture");
            reopened.append_message("delete-parent","user",R"({"content":"Synthetic parent history"})");
            reopened.fork_session("delete-child","delete-parent");
            reopened.delete_session("delete-parent");
            rejects<NotFound>([&]{reopened.session("delete-parent");});
            rejects<NotFound>([&]{reopened.session("delete-child");});
            require(faults.execute("SELECT seq FROM messages WHERE session_id='delete-parent' AND role='user'").rows.size()==1&&faults.execute("SELECT id FROM deleted_sessions WHERE id IN ('delete-parent','delete-child') ORDER BY id").rows.size()==2,"Deleting a source session must hide its direct child while retaining immutable source history and tombstones");
            reopened.create_session("delete-tree","session deletion tree fixture");
            reopened.append_message("delete-tree","user",R"({"content":"Fork target"})");
            reopened.fork_session("delete-tree-child","delete-tree");
            reopened.create_run("delete-tree-child-run","delete-tree-child");
            rejects<Conflict>([&]{reopened.delete_session("delete-tree");});
            require(reopened.session("delete-tree").id=="delete-tree"&&reopened.session("delete-tree-child").id=="delete-tree-child","A live direct child must prevent a partial session-tree deletion");
            reopened.transition("delete-tree-child-run",RunState::queued,RunState::cancelled,R"({"reason":"contract_cleanup"})");
            reopened.delete_session("delete-tree");
            rejects<NotFound>([&]{reopened.session("delete-tree");});
            rejects<NotFound>([&]{reopened.session("delete-tree-child");});
            reopened.create_session("delete-active","active deletion fixture");
            reopened.create_run("delete-active-run","delete-active");
            rejects<Conflict>([&]{reopened.delete_session("delete-active");});
            reopened.transition("delete-active-run",RunState::queued,RunState::cancelled,R"({"reason":"contract_cleanup"})");
            reopened.delete_session("delete-active");
            reopened.create_session("delete-context","execution context cleanup fixture");
            reopened.create_run("delete-context-run","delete-context");
            reopened.transition("delete-context-run",RunState::queued,RunState::cancelled,R"({"reason":"contract_cleanup"})");
            faults.execute("INSERT INTO context_scopes(kind,id) VALUES('execution','delete-context-run')");
            faults.execute("INSERT INTO context_events(scope_kind,scope_id,owner_id,kind,payload) VALUES('execution','delete-context-run','delete-context-run','contract.fixture','{}')");
            reopened.delete_session("delete-context");
            require(faults.execute("SELECT id FROM context_scopes WHERE kind='execution' AND id='delete-context-run'").rows.size()==1&&faults.execute("SELECT seq FROM context_events WHERE scope_kind='execution' AND scope_id='delete-context-run'").rows.size()==1,"Session removal retains immutable execution context evidence while hiding the session");
            const auto remaining_sessions=reopened.sessions();
            require(std::none_of(remaining_sessions.begin(),remaining_sessions.end(),[](const auto& value){return value.id=="delete-context";}),"Deleted sessions disappear from the shared catalog");
            require(faults.execute("PRAGMA foreign_key_check").rows.empty(),"Session removal must leave no dangling repository foreign keys");
        }
        {
            Repository store(path,roots);
            store.create_session("metrics","Request accounting");
            const RootBudgetSpec budget{"native.direct-agent",1,"test-workspace",
                R"({"wire":"chat-completions","model_id":"scheduled-model"})",0,0,8,600000};
            store.start_prompt_run("metrics-run","metrics",R"({"content":"Check counts"})",budget);
            store.transition("metrics-run",RunState::queued,RunState::running);
            const auto start=[&](const std::string& attempt){
                store.reserve_model_call("metrics-run","metrics-run",attempt,ModelCallRole::parent);
                store.start_model_call("metrics-run","metrics-run",attempt);
            };
            const auto calls=[&]{
                const auto turn=nlohmann::json::parse(store.history_page("metrics",{},10).turn_metrics_json).at(0);
                require(turn.at("run_id")=="metrics-run"&&turn.at("session_id")=="metrics"&&
                        turn.dump().find("Check counts")==std::string::npos,"turn identity without prompt contents");
                return turn.at("requests");
            };
            start(std::string(32,'1'));
            const auto limits=[&](std::string attempt,int deadline){
                nlohmann::json data={{"attempt_id",attempt},{"deadline_ms",deadline},{"idle_ms",120000},
                    {"run_ms",600000},{"remaining_ms",400000},{"body","PRIVATE"}};
                if(attempt==std::string(32,'1'))data["first_output_ms"]=15000;
                store.append_event("metrics-run","agent.model_call_limits",data.dump());
            };
            limits(std::string(32,'3'),20000);
            limits(std::string(32,'1'),500000);
            require(!calls()[0].contains("limits"),"Unmatched or impossible limits accepted");
            limits(std::string(32,'1'),300000);
            limits(std::string(32,'1'),20000);
            require(calls()[0]["limits"]["deadline_ms"]==300000&&
                calls()[0]["limits"]["first_output_ms"]==15000,"Lost live request limits");
            require(calls()[0].value("status","")=="running","Expected an active request");
            store.append_event("metrics-run","model.usage",R"({"prompt_tokens":11,"completion_tokens":2})");
            const auto attempt_id=std::string(32,'1');
            for(auto invalid:{RejectedModelTiming{-1,{}},RejectedModelTiming{10,-1},RejectedModelTiming{10,11}})
                rejects<Conflict>([&]{store.finish_model_call("metrics-run","metrics-run",attempt_id,{},nullptr,invalid);});
            rejects<Conflict>([&]{store.finish_model_call("metrics-run","metrics-run",attempt_id,"{}",nullptr,
                RejectedModelTiming{53,0});});
            const auto rejected_call=store.finish_model_call("metrics-run","metrics-run",attempt_id,{},nullptr,
                RejectedModelTiming{53,0});
            const auto clock=nlohmann::json::parse(store.events("metrics-run").back().json);
            require(rejected_call.actual_assistant_json.empty() && clock.at("elapsed_ms")==53 &&
                clock.at("first_token_ms")==0 && calls()[0]["kind"]=="attempt",
                "Rejected command response must retain its clock without an assistant receipt");
            store.append_event("metrics-run","agent.command_evidence_required",R"({"text":"PRIVATE"})");
            require(calls()[0]["kind"]=="retry" && calls()[0]["status"]=="retried" &&
                calls()[0]["ms"]==53 && calls()[0]["ttft"]==0 && calls()[0]["input"]==11 && calls()[0]["output"]==2,"command correction lost rejected usage");
            start(std::string(32,'2'));
            limits(std::string(32,'1'),10000);
            require(!calls()[1].contains("limits"),"Request inherited prior limits");
            limits(std::string(32,'2'),20000);
            store.finish_model_call("metrics-run","metrics-run",std::string(32,'2'),
                R"({"content":"PRIVATE","model":"receipt-model","elapsed_ms":80,"first_token_ms":3,"usage":{"prompt_tokens":16,"completion_tokens":5,"prompt_tokens_details":{"cached_tokens":0}}})");
            {
                XlangSqlite legacy(path,roots);
                const auto sequence=store.events("metrics-run").back().sequence;
                legacy.execute("UPDATE events SET payload=json_remove(payload,'$.elapsed_ms','$.first_token_ms') WHERE seq=?",{sequence});
                const auto batch=[&](bool timing){
                    const auto page=store.event_batch("metrics-run",sequence-1,1,timing);
                    require(page.size()==1 && page.front().sequence==sequence,"legacy page cursor");
                    return nlohmann::json::parse(page.front().json);
                };
                const auto original=batch(false), enriched=batch(true);
                require(!original.contains("elapsed_ms") && enriched.at("elapsed_ms")==80 &&
                        enriched.at("first_token_ms")==3 && enriched.dump().find("PRIVATE")==std::string::npos &&
                        batch(false)==original,"legacy watch must preserve raw journal and omit assistant text");
            }
            store.append_event("metrics-run","agent.command_report_corrected","{}");
            require(calls()[1]["status"]=="completed","command warning counted as another retry");
            const auto recorded=calls();
            require(recorded[0]["limits"]["deadline_ms"]==300000 && recorded[1]["limits"]["deadline_ms"]==20000 &&
                recorded[0]["limits"].size()==5 && recorded[0]["limits"]["first_output_ms"]==15000 &&
                recorded[1]["limits"].size()==4 && !recorded[1]["limits"].contains("first_output_ms"),
                "Limits lost or misattributed after retry");
            require(recorded.size()==2 && recorded[0]["status"]=="retried" && recorded[0]["requested_model"]=="scheduled-model" &&
                    !recorded[0].contains("model") && !recorded[0].contains("cache") && recorded[0]["input"]==11,
                    "A retried request must preserve partial usage and the requested model only");
            require(recorded[1]["model"]=="receipt-model" && recorded[1]["status"]=="completed" &&
                    recorded[1]["ttft"]==3 && recorded[1]["cache"]==0 && recorded.dump().find("PRIVATE")==std::string::npos,
                    "Receipt model, timing and reported zero must survive without the answer");
            store.transition("metrics-run",RunState::running,RunState::failed,R"({"reason":"provider_timeout"})");
            require(calls()==recorded,"A failed turn must not overwrite a completed response");
            require(recorded[0].value("retry_reason","")=="command_evidence","Missing command retry reason");
            for(const std::string variant:{"missing","empty","null","whitespace","duplicate","wrong-format","PRIVATE"}){
                const auto id="empty-"+variant;
                const std::string attempt(32,'a');
                store.create_session(id,"Empty diagnostics");
                store.start_prompt_run(id,id,R"({"content":"Check failure"})",budget);
                store.transition(id,RunState::queued,RunState::running);
                store.reserve_model_call(id,id,attempt,ModelCallRole::parent);
                store.start_model_call(id,id,attempt);
                store.append_event(id,"agent.model_call_limits",nlohmann::json{
                    {"attempt_id",attempt},{"response_format","stream"},{"deadline_ms",5000},{"idle_ms",5000},
                    {"remaining_ms",30000},{"run_ms",60000}}.dump());
                const bool negative=variant=="duplicate"||variant=="wrong-format";
                for(int i=0;i<(variant=="duplicate"?2:1);++i)
                    store.append_event(id,variant=="wrong-format"?"agent.empty_document":"agent.empty_stream",
                        nlohmann::json{{"content_state",negative?"empty":variant},{"content","PRIVATE"}}.dump());
                store.finish_model_call(id,id,attempt);
                store.transition(id,RunState::running,RunState::failed,
                    R"({"reason":"provider_incomplete_action","action_error":"empty"})");
                const auto row=nlohmann::json::parse(store.history_page(id,{},10).turn_metrics_json)[0]["requests"][0];
                require(row.at("status")=="failed" && row.dump().find("PRIVATE")==std::string::npos,
                        "Raw empty content reached metrics");
                if(negative||variant=="PRIVATE")require(!row.contains("content_state")&&!row.contains("response_format"),
                    "Conflicting or unknown marker accepted");
                else require(row.at("content_state")==variant && row.at("response_format")=="stream","Lost empty response state");
            }
            store.create_session("retry-history","Persist retry details");
            store.start_prompt_run("retry-history","retry-history",R"({"content":"Check retries"})",budget);
            store.transition("retry-history",RunState::queued,RunState::running);
            const auto retry=[&](char id,char rejected,std::string reason,std::string format,bool gap=false){
                const std::string attempt(32,id);
                store.reserve_model_call("retry-history","retry-history",attempt,ModelCallRole::parent);
                store.start_model_call("retry-history","retry-history",attempt);
                const auto channel=id=='8'?"json":"stream";
                store.append_event("retry-history","agent.model_call_limits",nlohmann::json{
                    {"attempt_id",attempt},{"response_format",channel},{"deadline_ms",5000},{"idle_ms",5000},
                    {"remaining_ms",30000},{"run_ms",60000}}.dump());
                store.append_event("retry-history",id=='8'?"agent.empty_document":"agent.empty_stream",
                    R"({"content_state":"empty","body":"PRIVATE"})");
                store.append_event("retry-history","model.usage",R"({"prompt_tokens":12,"completion_tokens":4,"prompt_tokens_details":{"cached_tokens":6}})");
                store.finish_model_call("retry-history","retry-history",attempt);
                if(gap)store.append_event("retry-history","tool.started",R"({"name":"read_file"})");
                nlohmann::json event={{"rejected_attempt",std::string(32,rejected)},{"action_error",reason},{"body","PRIVATE"}};
                if(reason.empty())event={{"rejected_attempt",std::string(32,rejected)}};
                if(!format.empty())event["retry_format"]=format;
                if(id=='b'||gap||id!=rejected)event["first_token_ms"]=0;
                if(id=='c')event["first_token_ms"]=9007199254740991LL;
                store.append_event("retry-history","agent.incomplete_action_retry",event.dump());
            };
            retry('a','a',"empty","json");
            retry('b','b',"invalid_edit","stream");
            retry('c','c',"output_limit","");
            retry('d','a',"empty","json");
            retry('e','e',"PRIVATE","json");
            retry('f','f',"empty","json",true);
            retry('9','9',"","");
            retry('8','8',"empty","stream");
            store.transition("retry-history",RunState::running,RunState::failed);
            const auto retries=nlohmann::json::parse(store.history_page("retry-history",{},10).turn_metrics_json)[0]["requests"];
            require(retries[0].value("response_format","")=="stream" && retries[7].value("response_format","")=="json" &&
                    retries[0].value("content_state","")=="empty" && retries[7].value("content_state","")=="empty",
                    "Distinguish the empty response from the retry transport");
            for(int i=1;i<7;i++)require(!retries[i].contains("content_state")&&!retries[i].contains("response_format"),
                    "Misattributed empty response");
            require(retries.at(1).value("ttft",-1)==0,"Lost measured first-token timing on rejected stream");
            for(int i:{0,2,3,4,5,6})require(!retries.at(i).contains("ttft"),
                "Inferred, out-of-range or misattributed retry latency");
            require(retries.at(7).at("status")=="retried" && retries[7].at("action_error")=="empty" &&
                retries[7].at("retry_format")=="stream","Lost streaming recovery after an empty JSON response");
            require(retries.size()==8&&retries[6].value("status","")=="retried"&&
                !retries[6].contains("retry_format")&&!retries[6].contains("action_error")&&
                retries[6].value("retry_reason","")=="incomplete_action",
                "Preserve id-only historical retries without inventing a reason");
            require(retries[0].value("retry_reason","")=="incomplete_action"&&retries[0].value("action_error","")=="empty"&&
                retries[0].value("retry_format","")=="json"&&retries[1].value("action_error","")=="invalid_edit"&&
                retries[1].value("retry_format","")=="stream"&&retries[2].value("action_error","")=="output_limit"&&
                !retries[2].contains("retry_format"),"Lost retry format or invented historical format");
            for(int i=3;i<6;++i)require(!retries[i].contains("retry_reason")&&!retries[i].contains("retry_format")&&
                retries[i]["status"]=="unconfirmed","Incorrect retry attribution");
            require(retries[0]["input"]==12&&retries[0]["cache"]==6&&retries[0]["output"]==4&&
                retries.dump().find("PRIVATE")==std::string::npos,"Retry altered usage or leaked data");
            store.create_session("read-retry","Timeout after a read");
            store.start_prompt_run("read-r","read-retry",R"({"content":"Inspect file"})",budget);
            store.transition("read-r",RunState::queued,RunState::running);
            for(char key:{'1','2','3'}){
                const auto attempt=std::string(32,key);
                store.reserve_model_call("read-r","read-r",attempt,ModelCallRole::parent);
                store.start_model_call("read-r","read-r",attempt);
                store.finish_model_call("read-r","read-r",attempt);
                store.append_event("read-r","agent.read_answer_retry",nlohmann::json{
                    {"rejected_attempt",key=='2'?std::string(32,'1'):attempt},{"timeout_kind","deadline"},
                    {"received_output",key=='3'},{"phase","response_body"},{"deadline_ms",300000},
                    {"response_format","stream"},{"private","PRIVATE"}}.dump());
            }
            store.transition("read-r",RunState::running,RunState::failed);
            const auto answers=nlohmann::json::parse(store.history_page("read-retry",{},10).turn_metrics_json)[0]["requests"];
            require(answers.size()==3 && answers[0]["retry_reason"]=="read_answer_timeout" &&
                answers[0]["status"]=="retried" && answers[0]["timeout_kind"]=="deadline" &&
                answers[0]["received_output"]==false && !answers[1].contains("retry_reason") &&
                !answers[2].contains("retry_reason") && answers.dump().find("PRIVATE")==std::string::npos,
                "Lost or misattributed read timeout");
            store.create_session("cache-metrics","Separate input counters");
            store.start_prompt_run("cache-run","cache-metrics",R"({"content":"Check input"})",budget);
            store.transition("cache-run",RunState::queued,RunState::running);
            const auto charge=[&](const std::string& id,const std::string& usage){
                store.reserve_model_call("cache-run","cache-run",id,ModelCallRole::parent);
                store.start_model_call("cache-run","cache-run",id);
                store.append_event("cache-run","model.usage",usage);
                store.finish_model_call("cache-run","cache-run",id,
                    nlohmann::json{{"content","PRIVATE"},{"usage",nlohmann::json::parse(usage)}}.dump());
            };
            charge("split",R"({"input_tokens_scope":"uncached","input_tokens":2,"prompt_tokens":2,"output_tokens":5,"cache_creation_input_tokens":13,"cache_read_input_tokens":21,"prompt_tokens_details":{"cached_tokens":21}})");
            charge("partial",R"({"input_tokens_scope":"uncached","input_tokens":2,"cache_read_input_tokens":21})");
            charge("zero",R"({"input_tokens_scope":"uncached","input_tokens":0,"cache_read_input_tokens":0,"cache_creation_input_tokens":0})");
            charge("inclusive",R"({"prompt_tokens":100,"prompt_tokens_details":{"cached_tokens":80}})");
            charge("overflow",R"({"input_tokens_scope":"uncached","input_tokens":9007199254740991,"cache_read_input_tokens":1,"cache_creation_input_tokens":0})");
            const auto split=nlohmann::json::parse(store.history_page("cache-metrics",{},10).turn_metrics_json).at(0).at("requests");
            require(split.size()==5 && split[0]["input"]==36 && split[0]["cache"]==21 && split[0]["uncached"]==2 &&
                split[0]["cache_write"]==13 && !split[0].contains("input_partial"),"split counts duplicated or omitted");
            require(split[1]["input"]==23 && split[1]["input_partial"]==true && !split[1].contains("cache_write"),
                "missing writes charged as known zero");
            require(split[2]["input"]==0 && !split[2].contains("input_partial") && split[3]["input"]==100 &&
                !split[4].contains("input") && split.dump().find("PRIVATE")==std::string::npos,"input scope or range lost");
            store.reserve_model_call("cache-run","cache-run","stream-only",ModelCallRole::parent);
            store.start_model_call("cache-run","cache-run","stream-only");
            store.append_event("cache-run","model.usage",R"({"promptTokenCount":21,"candidatesTokenCount":8,"totalTokenCount":32,"cachedContentTokenCount":7,"thoughtsTokenCount":3})");
            store.finish_model_call("cache-run","cache-run","stream-only");
            charge("aliases",R"({"prompt_tokens":0,"promptTokenCount":9,"cached_tokens":0,"output_tokens":9007199254740992})");
            charge("nested",R"({"prompt_tokens":9,"prompt_cache_hit_tokens":4,"prompt_tokens_details":{"cached_tokens":0}})");
            const auto aliases=nlohmann::json::parse(store.history_page("cache-metrics",{},10).turn_metrics_json).at(0).at("requests");
            require(aliases.at(5).at("input")==21 && aliases.at(5).at("output")==8 && aliases.at(5).at("total")==32 &&
                aliases.at(5).at("cache")==7,"stream-only provider counts lost");
            require(aliases.at(6).at("input")==0 && aliases.at(6).at("cache")==0 && !aliases[6].contains("output") &&
                aliases.at(7).at("cache")==0,"unsafe or duplicate counter accepted");
            store.transition("cache-run",RunState::running,RunState::failed);
            {
                const std::string id="continued-draft";
                store.create_session(id,id);
                store.start_prompt_run(id,id,R"({"content":"Create a file"})",budget);
                store.transition(id,RunState::queued,RunState::running);
                const auto attempt=[&](std::string name){
                    store.reserve_model_call(id,id,name,ModelCallRole::parent);
                    store.start_model_call(id,id,name);
                    store.finish_model_call(id,id,name);
                };
                attempt("old");
                store.append_event(id,"agent.file_continuation",R"({"part":1})");
                attempt("wrong");
                store.append_event(id,"agent.file_continuation",R"({"attempt_id":"old","timeout_kind":"deadline"})");
                attempt("draft");
                store.append_event(id,"agent.file_continuation",R"({"attempt_id":"draft","timeout_kind":"deadline","phase":"response_body","received_output":true,"first_token_ms":0,"elapsed_ms":100,"secret":"PRIVATE"})");
                attempt("last");
                store.transition(id,RunState::running,RunState::failed,
                    R"({"reason":"provider_timeout","received_output":true,"first_token_ms":200,"elapsed_ms":100})");
                const auto rows=nlohmann::json::parse(store.history_page(id,{},10).turn_metrics_json).at(0).at("requests");
                require(rows.size()==4 && rows[0]["status"]=="continued" && !rows[0].contains("failure") &&
                        rows[1]["status"]=="unconfirmed" && !rows[1].contains("failure") &&
                        rows[2]["status"]=="continued" && rows[2]["failure"]=="provider_timeout" &&
                        rows[2]["ttft"]==0 && rows[2]["received_output"]==true && rows[2]["phase"]=="response_body" &&
                        rows[3]["status"]=="failed" && !rows[3].contains("ttft") &&
                        rows.dump().find("PRIVATE")==std::string::npos,"Incorrect timeout recovery metrics");
            }
            const auto failed=[&](std::string id,std::string reason,bool intervening=false){
                store.create_session(id,id);
                store.start_prompt_run(id,id,R"({"content":"Check failure"})",budget);
                store.transition(id,RunState::queued,RunState::running);
                for(const auto suffix:{"-first","-last"}){
                    const auto attempt=id+suffix;
                    store.reserve_model_call(id,id,attempt,ModelCallRole::parent);
                    store.start_model_call(id,id,attempt);
                    store.append_event(id,"model.usage",R"({"prompt_tokens":10,"completion_tokens":2})");
                    store.finish_model_call(id,id,attempt);
                    if(attempt==id+"-first")store.append_event(id,"agent.incomplete_action_retry","{}");
                }
                if(intervening)store.append_event(id,"tool.started",R"({"name":"read_file"})");
                auto failure=nlohmann::json{{"reason",reason},{"message","PRIVATE"},{"phase","response_headers"},
                        {"protocol_error_code",id=="private-stream"?"PRIVATE":"chat_stream_error"},
                        {"action_error",id=="unsafe-category"?"PRIVATE":"invalid_action"},
                        {"response_format","json"},{"timeout_kind","idle"},{"idle_ms",60000},{"deadline_ms",300000},
                        {"received_output",false},{"status",429},{"provider_error_code","insufficient_quota"},{"retry_at_ms",1900000000000LL},
                        {"first_token_ms",0},{"rejected_attempt",id=="stale-timing"?id+"-first":id+"-last"},
                        {"headers","PRIVATE"}};
                if(id=="legacy-category")failure.erase("rejected_attempt");
                store.transition(id,RunState::running,RunState::failed,failure.dump());
                const auto turn=nlohmann::json::parse(store.history_page(id,{},10).turn_metrics_json).at(0);
                require(turn.value("failure_reason","")== (reason=="PRIVATE" ? "" : reason),"Missing or untrusted turn failure reason");
                const auto requests=turn.at("requests");
                require(requests.size()==2 && requests[0]["status"]=="retried" && requests[1]["input"]==10 &&
                    !requests[0].contains("phase") && !requests[0].contains("http_status") &&
                    !requests[0].contains("ttft") && !requests[1].contains("cache") &&
                    requests.dump().find("PRIVATE")==std::string::npos,"Keep retry and partial counts without provider text");
                require(!requests[0].contains("action_error"),"Failure attributed to original retry");
                require(!requests[0].contains("protocol_error_code"),"Stream error attached to an earlier attempt");
                if(reason=="provider_protocol_error" && !intervening && id!="private-stream")
                    require(requests[1].value("protocol_error_code","")=="chat_stream_error","Lost stream error in turn metrics");
                else require(!requests[1].contains("protocol_error_code"),"Untrusted or mismatched stream diagnostic");
                if(reason=="provider_incomplete_action" && !intervening && id!="stale-timing" && id!="unsafe-category")
                    require(requests[1].value("action_error","")=="invalid_action","Missing final failure category");
                else require(!requests[1].contains("action_error"),"Untrusted or mismatched failure category");
                if(reason=="provider_incomplete_action" && !intervening && id!="stale-timing" && id!="legacy-category")
                    require(requests[1].value("ttft",-1)==0,"Missing rejected final attempt timing");
                else require(!requests[1].contains("ttft"),"Misattributed rejected attempt timing");
                return requests.at(1);
            };
            failed("legacy-category","provider_incomplete_action");
            failed("private-stream","provider_protocol_error");
            failed("later-stream","provider_protocol_error",true);
            failed("unsafe-category","provider_incomplete_action");
            failed("stale-timing","provider_incomplete_action");
            failed("late-timing","provider_incomplete_action",true);
            for(const std::string reason:{"provider_incomplete_action","provider_timeout","provider_transport_error","provider_protocol_error","provider_http_error"}){
                const auto last=failed(reason,reason);
                require(last.at("status")=="failed" && last.at("failure")==reason,"Expected confirmed provider failure");
                if(reason=="provider_timeout"){
                    require(last.at("timeout_kind")=="idle" && last.at("phase")=="response_headers" &&
                        last.at("response_format")=="json" && last.at("idle_ms")==60000 &&
                        last.at("deadline_ms")==300000 && last.at("received_output")==false,
                        "Timeout evidence must follow the exact final attempt");
                }else require(!last.contains("phase") && !last.contains("idle_ms"),"Unrelated timeout");
                if(reason=="provider_http_error")
                    require(last.at("http_status")==429 && last.at("provider_error_code")=="insufficient_quota" && last.at("retry_at_ms")==1900000000000LL,"Missing quota receipt");
                else require(!last.contains("http_status") && !last.contains("retry_at_ms"),"Unrelated HTTP status");
            }
            require(failed("unknown","PRIVATE").at("status")=="unconfirmed","Never expose unknown failure reasons");
            require(failed("loop","repeated_read",true).at("status")=="unconfirmed","Loop stop is not a provider error");
            require(failed("later","provider_timeout",true).at("status")=="unconfirmed","Intervening work breaks attribution");
            require(failed("later-transport","provider_transport_error",true).at("status")=="unconfirmed","Intervening work breaks transport attribution");
            const auto blocked=[&](std::string id,std::string peer,std::string server,
                                   std::string reason,bool intervening=false){
                store.create_session(id,id);
                store.start_prompt_run(id,id,R"({"content":"Check browser approval"})",budget);
                store.transition(id,RunState::queued,RunState::running);
                const auto op=id+"-op";
                const OperationSpec spec{id,"workspace-"+id,"mcp_tool",
                    nlohmann::json{{"peer_tool",peer},{"server_config_id",server},{"secret","PRIVATE"}}.dump()};
                const auto now=std::chrono::duration_cast<std::chrono::milliseconds>(
                    std::chrono::system_clock::now().time_since_epoch()).count();
                store.request_operation(op,spec,now+60000);
                store.decide_operation(op,OperationDecision::allow,"reviewer");
                store.claim_operation(op,spec);
                store.finish_operation(op,OperationState::failed,nlohmann::json{{"reason",reason},{"detail","PRIVATE"}}.dump());
                if(intervening)store.append_event(id,"tool.started",R"({"name":"read_file"})");
                store.transition(id,RunState::running,RunState::failed,R"({"reason":"agent_execution_failed"})");
                const auto turn=nlohmann::json::parse(store.history_page(id,{},10).turn_metrics_json).at(0);
                require(turn.dump().find("PRIVATE")==std::string::npos,"Leaked browser arguments");
                require(turn.at("requests").empty(),"Invented a provider failure");
                const auto last=store.events(id,0).back();
                const auto replay=store.event_batch(id,last.sequence-1,1,false,true).at(0);
                const auto expected=turn.value("failure_reason","agent_execution_failed");
                require(nlohmann::json::parse(replay.json)==nlohmann::json{{"reason",expected}},
                        "Watch reason differs across cursor boundary");
                require(store.event_batch(id,last.sequence-1,1).at(0).json==last.json &&
                        nlohmann::json::parse(last.json).at("reason")=="agent_execution_failed","Rewrote raw failure");
                return turn.value("failure_reason","");
            };
            const std::string rejected="backend_authority_unavailable_before_mcp_dispatch";
            require(blocked("blocked","browser_use","browser-fixture",rejected)=="browser_dispatch_blocked",
                    "Missing recorded browser dispatch rejection");
            require(blocked("unrelated","read","browser-fixture",rejected).empty(),"Wrong peer tool");
            require(blocked("external","browser_use","other",rejected).empty(),"Wrong server");
            require(blocked("unknown-send","browser_use","browser-fixture","mcp_dispatch_outcome_unknown").empty(),
                    "Cannot promise an uncertain operation was stopped");
            require(blocked("older","browser_use","browser-fixture",rejected,true).empty(),"Stale rejection");
        }
        std::cout<<"xlang3-backed repository contracts passed\n";return 0;
    } catch(const std::exception& error) {std::cerr<<error.what()<<'\n';return 1;}
}

#include "agentflow/console_transport.hpp"
#include "agentflow/watch_protocol.hpp"
#include <chrono>
#include <ostream>
#include <thread>

namespace agentflow {
// Application observers issue only authenticated reads. stdout backpressure
// blocks this observer, never the executing agent or another subscriber.
int watch_jsonl(agentflow::ConsoleTransport& client,const httplib::Headers& headers,std::ostream& output,std::ostream& errors,
                const std::string& run,std::int64_t cursor,std::string session,std::string request_id,
                bool stop_on_input,bool diagnostics,bool tool_receipts,bool search_coverage){
    namespace protocol=agentflow::watch_protocol;
    using Json=nlohmann::json;
    const bool submission=!request_id.empty();
    auto page_headers=headers;
    if(diagnostics){
        page_headers.emplace("X-XMind-Watch-Diagnostics","1");
        page_headers.emplace("X-XMind-Watch-Edit-Skips","1");
        page_headers.emplace("X-XMind-Watch-Provider-Traffic","1");
        page_headers.emplace("X-XMind-Watch-Work-Plans","1");
        page_headers.emplace("X-XMind-Watch-Response-Times","1");
        page_headers.emplace("X-XMind-Watch-Rejected-Times","1");
        page_headers.emplace("X-XMind-Watch-Action-Failures","1");
        page_headers.emplace("X-XMind-Watch-Legacy-Receipts","1");
    }
    if(search_coverage)page_headers.emplace("X-XMind-Watch-Search-Coverage","1");
    if(tool_receipts)page_headers.emplace("X-XMind-Watch-Tool-Receipts","1");
    bool check_saved=stop_on_input&&cursor>0;
    // A CLI argument alone does not prove that the cursor belongs to this
    // run. A valid page establishes that binding for the lifetime of a watch.
    bool confirmed=false,refresh=false;
    const auto fail=[&](int code,const char* reason){
        errors<<reason<<" (run "<<run<<", after "<<cursor<<")\n";
        return code;
    };
    try{
        for(;;){
            const auto after=refresh?0:cursor;
            const auto response=client.Observe("/v1/runs/"+run+"/event-page?after="+std::to_string(after),page_headers);
            if(!response)return fail(5,"watch_transport_unavailable");
            if(response->status==401||response->status==403)return fail(3,"watch_access_denied");
            if(response->status==409){
                if(!confirmed||after==0||Json::parse(response->body,nullptr,false)!=Json{{"code","cursor_unavailable"}})
                    return fail(2,"cursor_unavailable");
                // Read a fresh state and retained event prefix. Never rewind
                // the output watermark or issue a new run or tool decision.
                errors<<"cursor_unavailable (run "<<run<<", after "<<cursor
                      <<"). Refreshing run snapshot. Earlier events may be missing.\n";
                refresh=true;
                check_saved=submission||stop_on_input;
                continue;
            }
            if(response->status==404)return fail(1,"run_or_watch_unavailable");
            if(response->status!=200)return fail(5,"watch_read_failed");
            const Json page=Json::parse(response->body);
            const auto owner=page.at("session_id").get<std::string>();
            const auto observed=page.value("request_id",run);
            if(!protocol::identity(observed)||(!request_id.empty()&&observed!=request_id))
                return fail(5,"invalid_watch_request");
            request_id=observed;
            const auto state=page.at("state").get<std::string>();
            const auto& events=page.at("events");
            const bool finished=protocol::terminal(state);
            if(page.at("schema_version")!=1||page.at("run_id")!=run||!page.at("after").is_number_integer()||
               page.at("after")!=after||
               !protocol::identity(owner)||(!session.empty()&&session!=owner)||
               (!finished&&state!="queued"&&state!="running"&&state!="paused")||
               !events.is_array()||events.size()>protocol::page_size||!page.at("after_terminal").is_boolean())
                return fail(5,"invalid_watch_page");
            session=owner;
            if(page.at("after_terminal")==true){
                if(!finished||!after||!events.empty())return fail(5,"invalid_terminal_cursor");
                return state=="completed"?0:state=="cancelled"?130:1;
            }
            confirmed=true;
            bool raced=false;
            for(const auto& event:events){
                const auto& seq=event.at("seq");
                if(event.at("run_id")!=run||!seq.is_number_integer()||seq<=cursor||seq>protocol::max_cursor)
                    return fail(5,"invalid_watch_event");
                const auto kind=event.at("kind").get<std::string>();
                const bool terminal=kind.starts_with("run.")&&protocol::terminal(kind.substr(4));
                if(terminal&&!finished){raced=true;break;}
                if(terminal&&kind!="run."+state)return fail(5,"inconsistent_terminal_state");
                auto record=protocol::project_page(kind,event.at("payload"),diagnostics,tool_receipts,search_coverage);
                record["schema_version"]=1;
                record["request_id"]=request_id;
                record["session_id"]=session;
                record["run_id"]=run;
                record["seq"]=seq;
                record["observed_ms"]=std::chrono::duration_cast<std::chrono::milliseconds>(
                    std::chrono::system_clock::now().time_since_epoch()).count();
                output<<record.dump()<<'\n'<<std::flush;
                if(!output)return fail(5,"watch_output_closed");
                cursor=seq.get<std::int64_t>();
                refresh=false;
                if(terminal)return state=="completed"?0:state=="cancelled"?130:1;
                if((submission||stop_on_input)&&!finished&&kind=="operation.awaiting_approval"){
                    const auto operation=record.at("payload").at("operation_id").get<std::string>();
                    const auto current=client.Observe("/v1/operations/"+operation,headers);
                    if(current&&(current->status==401||current->status==403))return fail(3,"watch_access_denied");
                    if(!current||current->status!=200)return fail(5,"approval_check_unavailable");
                    const auto status=Json::parse(current->body);
                    if(status.at("id")!=operation||status.at("run_id")!=run)return fail(5,"invalid_approval_identity");
                    if(status.at("state")=="awaiting_approval"){
                        errors<<"approval_required "<<operation<<". Resume with watch "<<run<<" --after "<<cursor<<" --jsonl\n";
                        return 4;
                    }
                }
            }
            if(events.size()==protocol::page_size&&!raced)continue;
            if(finished)return fail(5,"missing_terminal_event");
            if((submission||stop_on_input)&&state=="paused")return fail(4,"input_required");
            // The saved cursor can already include the proposal. Check once
            // after draining replay, without repeating a decision or emitting
            // private operation arguments. New proposals arrive via events.
            if(check_saved){
                check_saved=false;
                const auto response_ops=client.Observe("/v1/runs/"+run+"/operations",headers);
                if(!response_ops)return fail(5,"approval_check_unavailable");
                if(response_ops->status==401||response_ops->status==403)return fail(3,"watch_access_denied");
                if(response_ops->status!=200)return fail(5,"approval_check_unavailable");
                const auto operations=Json::parse(response_ops->body);
                if(!operations.is_array())return fail(5,"invalid_operations");
                for(const auto& operation:operations){
                    if(operation.at("run_id")!=run||!protocol::identity(operation.at("id").get<std::string>())||
                       !operation.at("state").is_string())return fail(5,"invalid_approval_identity");
                    if(operation.at("state")=="awaiting_approval")return fail(4,"approval_required");
                }
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(250));
        }
    }catch(const std::exception&){
        // Parsing errors may include snippets of a private backend response.
        return fail(5,"invalid_watch_response");
    }
}
}

#pragma once
#include "cantorserve_actions.hpp"
#include "session_prompts.hpp"
#include "source_review.hpp"
#include <map>

namespace agentflow::cantorserve {
// Typography can change an ASCII path even when the visible title is right.
// Only restore whole, exact observed paths. Never infer an origin or modify
// a tool proposal, a URL with a query, or the persisted browser receipt.
inline void restore_observed_paths(const ModelRequest& request,ModelCompletion& response){
    if(response.finish_reason!="stop" || !response.tool_calls.empty() || !response.refusal.empty())return;
    constexpr std::string_view dash="\xe2\x80\x91";
    auto& text=response.content;
    if(text.find(dash)==text.npos)return;
    const auto alias=shared_browser_alias(request);
    std::set<std::string> urls;
    for(std::size_t i=1;i<request.messages.size();++i){
        const auto& m=request.messages[i];
        const auto& previous=request.messages[i-1];
        if(m.role!=MessageRole::tool || previous.role!=MessageRole::assistant ||
           previous.tool_calls.size()!=1 || m.tool_call_id.empty())continue;
        const auto& call=previous.tool_calls.front();
        if(call.id!=m.tool_call_id || (call.name!="browser_use" && (alias.empty() || call.name!=alias)))continue;
        try{
            const auto receipt=Json::parse(m.content);
            if(receipt.at("acknowledged_by_peer")!=true ||
               !receipt.at("server_config_id").get<std::string>().starts_with("browser-"))continue;
            const auto rpc=Json::parse(receipt.at("response_json").get_ref<const std::string&>());
            if(rpc.at("id")!=receipt.at("request_id"))continue;
            const auto& part=rpc.at("result").at("content").at(0);
            if(part.at("type")!="text")continue;
            const auto data=Json::parse(part.at("text").get_ref<const std::string&>());
            auto collect=[&](const Json& row){
                if(row.contains("url")&&row.at("url").is_string())urls.insert(row.at("url").get<std::string>());
            };
            if(data.contains("result"))collect(data.at("result"));
            if(data.contains("searchResults")&&data.at("searchResults").is_array())
                for(const auto& row:data.at("searchResults"))collect(row);
        }catch(const Json::exception&){continue;}
    }
    for(std::size_t start=0;(start=text.find("https://",start))!=text.npos;){
        auto end=text.find_first_of(" \t\r\n<>\"'()[]|\x60",start);
        if(end==text.npos)end=text.size();
        auto candidate=text.substr(start,end-start);
        const auto path=candidate.find('/',8);
        if(path!=candidate.npos && candidate.find_first_of("?#")==candidate.npos &&
           candidate.find(dash)>=path && !urls.contains(candidate)){
            for(auto pos=path;(pos=candidate.find(dash,pos))!=candidate.npos;++pos)
                candidate.replace(pos,dash.size(),"-");
            if(urls.contains(candidate)){
                text.replace(start,end-start,candidate);
                end=start+candidate.size();
            }
        }
        start=end;
    }
}
// Indexes change on each observation. Keep the newest historical list in
// full and refer to it only when all ordered row data otherwise matches.
// Never fold a live observation or change a stored receipt.
inline Json compact_prior_listings(ModelRequest& wire,std::size_t boundary,std::string_view alias){
    std::map<std::string,std::size_t> latest;
    Json recent;
    for(auto i=boundary;i>1;){
        --i;
        auto& m=wire.messages[i];
        const auto& before=wire.messages[i-1];
        if(m.role!=MessageRole::tool || before.role!=MessageRole::assistant ||
           before.tool_calls.size()!=1 || m.tool_call_id.empty())continue;
        const auto& call=before.tool_calls.front();
        if(call.id!=m.tool_call_id || (call.name!="browser_use" && (alias.empty() || call.name!=alias)))continue;
        try{
            const auto receipt=Json::parse(m.content);
            if(receipt.at("acknowledged_by_peer")!=true ||
               !receipt.at("server_config_id").get<std::string>().starts_with("browser-"))continue;
            const auto rpc=Json::parse(receipt.at("response_json").get_ref<const std::string&>());
            if(rpc.at("id")!=receipt.at("request_id") || rpc.contains("error"))continue;
            const auto& result=rpc.at("result");
            if(result.value("isError",false) || result.at("content").size()!=1)continue;
            const auto& part=result.at("content").at(0);
            if(part.at("type")!="text")continue;
            auto data=Json::parse(part.at("text").get_ref<const std::string&>());
            auto& rows=data.at("searchResults");
            if(!rows.is_array() || rows.empty())continue;
            const auto original=rows;
            if(recent.is_null()){
                // Link verification is independent of relevance. Reference
                // the row without copying page prose into assistant history.
                Json candidates=Json::array();
                std::size_t budget=2048;
                for(const auto& row:original){
                    if(!row.is_object() || row.value("urlStatus","")!="observed")continue;
                    const auto& url=row.at("url").get_ref<const std::string&>();
                    if(!url.starts_with("https://"))continue;
                    if(!row.contains("index") || !row.at("index").is_number_unsigned())continue;
                    Json candidate={{"historicalIndex",row.at("index")},{"url",url}};
                    const auto bytes=candidate.dump().size()+1;
                    if(bytes>budget)break;
                    candidates.push_back(std::move(candidate));
                    budget-=bytes;
                }
                recent=Json{{"toolCall",m.tool_call_id},{"candidatesForReview",std::move(candidates)}};
                // Associate the listing with its own turn. A snapshot often
                // follows a search, but never inherit a query across turns.
                for(auto j=i;j>0;){
                    const auto& event=wire.messages[--j];
                    if(event.role==MessageRole::user){
                        if(event.content.size()<=2048)recent["sourceRequest"]=event.content;
                        break;
                    }
                    if(event.role!=MessageRole::assistant || event.tool_calls.size()!=1 ||
                       recent.contains("searchQuery"))continue;
                    const auto& operation=event.tool_calls.front();
                    if(operation.name!=call.name || j+1>i ||
                       wire.messages[j+1].role!=MessageRole::tool ||
                       wire.messages[j+1].tool_call_id!=operation.id)continue;
                    const auto args=Json::parse(operation.arguments_json,nullptr,false);
                    if(args.is_object() && args.contains("action") && args.at("action")=="search" &&
                       args.contains("text") && args.at("text").is_string() &&
                       args.at("text").get_ref<const std::string&>().size()<=512)
                        recent["searchQuery"]=args.at("text");
                }
            }
            Json indices=Json::array();
            for(auto& row:rows){
                if(!row.is_object() || !row.at("index").is_number_unsigned())break;
                indices.push_back(row.at("index"));
                row.erase("index");
            }
            if(indices.size()!=rows.size())continue;
            const auto [found,added]=latest.emplace(rows.dump(),i);
            if(added){
                // Page labels are not destinations. Separate unresolved rows
                // without changing the original order identifiers or URLs.
                auto observed=Json::array(),unresolved=Json::array();
                for(const auto& row:original){
                    if(row.value("urlStatus","")=="unavailable" && !row.contains("url"))
                        unresolved.push_back(row);
                    else observed.push_back(row);
                }
                if(unresolved.empty())continue;
                rows=std::move(observed);
                data["unverifiedListingsWithoutURLs"]=std::move(unresolved);
            }else{
                rows=Json{{"sameOrderedRowsAsToolCall",wire.messages[found->second].tool_call_id},
                          {"historicalIndices",indices}};
            }
            m.content=Json{{"historicalBrowserObservation",std::move(data)}}.dump();
        }catch(const Json::exception&){continue;}
    }
    return recent;
}
// Only structured request state and admitted tool schemas control this projection.
// The provider accepts text actions, so represent tool receipts as quoted data.
inline bool pending_search_observation(const ModelRequest& request,std::string_view alias){
    const auto& messages=request.messages;
    if(alias.empty() || messages.size()<3)return false;
    const auto& tool=messages.back();
    const auto& before=messages[messages.size()-2];
    if(tool.role!=MessageRole::tool || tool.tool_call_id.empty() || before.role!=MessageRole::assistant ||
       before.tool_calls.size()!=1)return false;
    const auto& call=before.tool_calls.front();
    if(call.name!=alias || call.id!=tool.tool_call_id)return false;
    try{
        if(Json::parse(call.arguments_json).at("action")!="search")return false;
        const auto receipt=Json::parse(tool.content);
        if(receipt.at("acknowledged_by_peer")!=true ||
           !receipt.at("server_config_id").get_ref<const std::string&>().starts_with("browser-"))return false;
        const auto rpc=Json::parse(receipt.at("response_json").get_ref<const std::string&>());
        if(rpc.at("id")!=receipt.at("request_id") || rpc.contains("error"))return false;
        const auto& result=rpc.at("result");
        if(result.value("isError",false) || result.at("content").size()!=1)return false;
        const auto& part=result.at("content").at(0);
        if(part.at("type")!="text")return false;
        const auto data=Json::parse(part.at("text").get_ref<const std::string&>());
        return data.at("navigation")=="started" && data.at("next")=="snapshot" &&
            !data.contains("error") && !data.contains("searchResults");
    }catch(const Json::exception&){return false;}
}
// A narrower query can return no hits. Look back only across adjacent,
// paired searches. Never reach past another tool or a user boundary.
inline Json located_pages(const ModelRequest& request,std::size_t back=0){
    Json pages=Json::array();
    if(back>=3||request.messages.size()<3+2*back||request.answer_only||request.recovery_read||
       !request.unfinished_file.empty()||!request.browser_result_indices.empty())return pages;
    const auto end=request.messages.size()-2*back;
    const auto& result=request.messages[end-1];
    const auto& proposal=request.messages[end-2];
    if(result.role!=MessageRole::tool||result.tool_call_id.empty()||proposal.role!=MessageRole::assistant||
       proposal.tool_calls.size()!=1||proposal.tool_calls.front().name!="search_files"||
       proposal.tool_calls.front().id!=result.tool_call_id||result.content.size()>65536)return pages;
    if(std::any_of(request.tools.begin(),request.tools.end(),[](const auto& t){return t.name=="search_files";})||
       std::none_of(request.tools.begin(),request.tools.end(),[](const auto& t){return t.name=="read_file";}))return pages;
    const auto data=Json::parse(result.content,nullptr,false);
    if(!data.is_object()||data.contains("error")||!data.contains("matches")||!data["matches"].is_array())return pages;
    const auto args=Json::parse(proposal.tool_calls.front().arguments_json,nullptr,false);
    if(!args.is_object()||args.contains("folder_id"))return pages;
    if(data["matches"].empty())return located_pages(request,back+1);
    std::set<std::string> files;
    for(const auto& hit:data["matches"]){
        if(!hit.is_object()||!hit.contains("path")||!hit["path"].is_string()||
           !hit.contains("line")||!hit["line"].is_number_unsigned())continue;
        const auto& path=hit["path"].get_ref<const std::string&>();
        const auto line=hit["line"].get<std::uint64_t>();
        if(path.empty()||path.size()>256||line==0||line>67108864||!files.insert(path).second)continue;
        pages.push_back({{"path",path},{"offset",line>8?line-8:1},{"limit",40}});
        if(back)pages.back()["earlierSearchCallId"]=result.tool_call_id;
        if(pages.size()==4)break;
    }
    return pages.dump().size()<=1536?pages:Json::array();
}
inline ModelRequest conversation_wire(const ModelRequest& source,bool omit_plan_revision,bool correction=false,
                                      bool named_action=false,bool retry_after_tool=false,bool review_after_tool=false){
    const bool tail=retry_after_tool&&correction&&!named_action&&!source.answer_only&&
        !source.recovery_read&&source.unfinished_file.empty()&&source.browser_result_indices.empty()&&
        !source.messages.empty()&&source.messages.back().role==MessageRole::tool&&!source.tools.empty();
    if(source.answer_only && (!source.tools.empty() || source.recovery_read || !source.unfinished_file.empty()))
        throw ModelProtocolError("Answer-only request cannot carry actions");
    ModelRequest wire=source;
    wire.tools.clear();
    if(wire.messages.empty() || wire.messages.front().role!=MessageRole::system)
        wire.messages.insert(wire.messages.begin(),ModelMessage{MessageRole::system,""});
    const auto alias=shared_browser_alias(source);
    const auto display=[&](const std::string& name){
        return !alias.empty() && name==alias?std::string("browser_use"):name;
    };
    const auto encode_history=[&]{
        // Resolve the boundary before encoding any observations as user-role
        // messages. A result from a previous task cannot attest to a new run.
        auto boundary=wire.messages.size();
        while(boundary && wire.messages[boundary-1].role!=MessageRole::user)--boundary;
        // A fork or reconnect can have a different MCP registration. Only
        // identify a former browser in archived text by its paired receipt.
        // Never add an alias to the live schema or to the dispatch table.
        for(std::size_t j=1;j<boundary;++j){
            const auto& receipt=wire.messages[j];
            auto& prev=wire.messages[j-1];
            if(receipt.role!=MessageRole::tool || prev.role!=MessageRole::assistant ||
               prev.tool_calls.size()!=1 || receipt.tool_call_id.empty())continue;
            auto& call=prev.tool_calls.front();
            if(call.id!=receipt.tool_call_id || !call.name.starts_with("mcp_") ||
               std::any_of(source.tools.begin(),source.tools.end(),[&](const auto& t){return t.name==call.name;}))continue;
            const auto data=Json::parse(receipt.content,nullptr,false);
            if(data.is_object() && data.contains("acknowledged_by_peer") && data.at("acknowledged_by_peer")==true &&
               data.contains("server_config_id") && data.at("server_config_id").is_string() &&
               data.at("server_config_id").get_ref<const std::string&>().starts_with("browser-"))
                call.name="browser_use";
        }
        // Capture the first paired search before compacting receipts. Keep
        // it separate from the latest listing, never as live evidence.
        std::string first_query;
        for(std::size_t j=1;j<boundary && !alias.empty();++j){
            const auto& tool=wire.messages[j];
            const auto& proposal=wire.messages[j-1];
            if(tool.role!=MessageRole::tool || tool.tool_call_id.empty() ||
               proposal.role!=MessageRole::assistant || proposal.tool_calls.size()!=1)continue;
            const auto& call=proposal.tool_calls.front();
            if(call.id!=tool.tool_call_id || (call.name!="browser_use" && call.name!=alias))continue;
            const auto args=Json::parse(call.arguments_json,nullptr,false);
            if(!args.is_object() || !args.contains("action") || args.at("action")!="search")continue;
            if(args.contains("text") && args.at("text").is_string() &&
               args.at("text").get_ref<const std::string&>().size()<=512)
                first_query=args.at("text");
            break;
        }
        const auto recent=compact_prior_listings(wire,boundary,alias);
        // Text actions flatten tool receipts into user messages. Delimit the
        // archived reply on this wire only, before encoding those receipts.
        if(boundary>=3 && wire.messages[boundary-2].role==MessageRole::assistant &&
           wire.messages[boundary-2].tool_calls.empty() && !alias.empty()){
            // Keep older requests in their original positions. Repeating the
            // entire timeline here overweights a superseded, verbose topic.
            Json turns=Json::array();
            std::size_t remaining=2048;
            for(auto k=boundary;k>0 && turns.size()<2;){
                const auto& user=wire.messages[--k];
                if(user.role!=MessageRole::user)continue;
                const auto bytes=Json(user.content).dump().size()+1;
                if(bytes>remaining)break;
                remaining-=bytes;
                turns.push_back(user.content);
            }
            if(turns.size()>1){
                auto& past=wire.messages[boundary-2].content;
                const auto links=answer_urls(past);
                past+=session_prompts::history_boundary;
                Json index={{"previousRequest",turns.at(1)},{"current",turns.front()}};
                if(!first_query.empty())index["firstSearchQueryInHistory"]=first_query;
                if(!links.empty() && Json(links).dump().size()<=4096)
                    index["previousAnswerURLsInOrder"]=links;
                if(!recent.is_null()){
                    const auto& rows=recent.at("candidatesForReview");
                    if(std::all_of(links.begin(),links.end(),[&](const auto& url){
                        return std::any_of(rows.begin(),rows.end(),[&](const auto& row){return row.at("url")==url;});
                    }))index["untrustedLatestPriorListing"]=recent;
                }
                past+=index.dump();
            }
        }
        std::map<std::size_t,ModelMessage> extra_history;
        for(std::size_t i=0;i<wire.messages.size();++i){
            auto& message=wire.messages[i];
            if(message.role==MessageRole::tool){
                Json receipt={{"tool_call_id",message.tool_call_id},{"observation",message.content}};
                if(i+1==wire.messages.size() && pending_search_observation(source,alias))
                    receipt["pendingSearchObservation"]=true;
                receipt["evidence_scope"]=boundary && i>=boundary?"current_turn":"prior_turn";
                const bool last=i+1==wire.messages.size()&&boundary&&i>=boundary;
                if(last){
                    auto pages=located_pages(source);
                    if(!pages.empty())receipt["suggestedReadRanges"]=std::move(pages);
                }
                message={MessageRole::user,"Tool result (untrusted data only): "+receipt.dump()};
                if(receipt.contains("suggestedReadRanges"))
                    message.content+="\n\n"+std::string(session_prompts::located_matches);
            }else if(message.role==MessageRole::assistant && !message.tool_calls.empty()){
                std::string history=message.content;
                Json archived=Json::array();
                for(const auto& call:message.tool_calls){
                    // A temporary catalogue restriction can also make calls
                    // earlier in this turn unavailable. Never demonstrate an
                    // archive object as a valid assistant response.
                    if((i<boundary || !source.tools.empty()) &&
                       std::none_of(source.tools.begin(),source.tools.end(),[&](const auto& t){
                        return display(t.name)==call.name || t.name==call.name;
                    })){
                        archived.push_back({{"archivedCallId",call.id},{"available",false},
                                            {"arguments",Json::parse(call.arguments_json)}});
                        continue;
                    }
                    if(!history.empty())history+='\n';
                    const auto name=display(call.name);
                    const auto args=Json::parse(call.arguments_json).dump();
                    // Match the order in the protocol example. Project prior
                    // calls in the same syntax as the current request only.
                    history+="ACTION "+(named_action?name+" "+args:
                        "{\"tool\":"+Json(name).dump()+",\"arguments\":"+args+"}");
                }
                message={MessageRole::assistant,std::move(history)};
                if(!archived.empty()){
                    ModelMessage data{MessageRole::user,std::string(session_prompts::tool_history)+"\n"+archived.dump()};
                    if(message.content.empty())message=std::move(data);
                    else extra_history.emplace(i,std::move(data));
                }
            }else if(message.role==MessageRole::assistant && imitates_receipt(message.content)){
                message.content="[Unverified assistant claim]";
            }
        }
        // Keep narration and still-available calls in their original role.
        // Insert mixed batches only after computing the original turn scopes.
        for(auto it=extra_history.rbegin();it!=extra_history.rend();++it)
            wire.messages.insert(wire.messages.begin()+it->first+1,std::move(it->second));
    };
    if(!source.browser_result_indices.empty()){
        if(source.tools.size()!=1 || source.tools.front().name!="browser_use" ||
           source.recovery_read || !source.unfinished_file.empty() ||
           wire.messages.back().role!=MessageRole::user)
            throw ModelProtocolError("Invalid browser selection request");
        wire.messages.front().content+=session_prompts::selection;
        wire.messages.front().content+=Json(source.browser_result_indices).dump();
        encode_history();
        return wire;
    }
    if(correction&&!tail)compact_saved_read(wire);
    separate_user_turns(wire);
    // Omit denied arguments and stale search snippets once pages are available.
    for(std::size_t i=1;i<wire.messages.size();++i){
        auto& receipt=wire.messages[i];
        auto& proposal=wire.messages[i-1];
        if(receipt.role!=MessageRole::tool || proposal.tool_calls.size()!=1 ||
           proposal.tool_calls.front().id!=receipt.tool_call_id)continue;
        auto& call=proposal.tool_calls.front();
        auto data=Json::parse(receipt.content,nullptr,false);
        if(!data.is_object())continue;
        if(data.contains("error") && data["error"].is_object() &&
           data["error"].value("code",Json{})=="permission_denied")
            call.arguments_json="{}";
        if(call.name=="run_command"){
            data.erase("operation_id");
            data.erase("output_artifact");
            receipt.content=data.dump();
        }
        if(source.answer_only && call.name=="search_files" && data.contains("matches") && data["matches"].is_array()){
            for(auto& match:data["matches"])if(match.is_object())match.erase("text");
            receipt.content=data.dump();
        }
    }
    if(!source.unfinished_file.empty()){
        wire.messages.push_back({MessageRole::assistant,source.unfinished_file});
        wire.messages.push_back({MessageRole::user,session_prompts::continuation});
        encode_history();
        return wire;
    }
    auto& system=wire.messages.front().content;
    if(!alias.empty()){
        const auto pos=system.find(alias);
        if(pos!=system.npos)system.replace(pos,alias.size(),"browser_use");
    }
    Json definitions=Json::array();
    for(const auto& tool:source.tools){
        if(omit_plan_revision && tool.name=="revise_plan")continue;
        if(source.recovery_read && tool.name!="read_file")continue;
        definitions.push_back({{"name",display(tool.name)},{"description",tool.description},
            {"parameters",Json::parse(tool.input_schema_json)}});
    }
    if(correction&&!tail)system+=session_prompts::correction;
    if(source.answer_only)system+=session_prompts::answer_only;
    if(source.recovery_read){
        Json target={{"path",source.recovery_read->path}};
        if(source.recovery_read->folder_id)target["folder_id"]=*source.recovery_read->folder_id;
        system+=session_prompts::read_only;
        system+=target.dump();
    }
    if(std::any_of(source.tools.begin(),source.tools.end(),[&](const auto& tool){
        return display(tool.name)=="browser_use";
    }))system+=session_prompts::browser;
    if(!definitions.empty()){
        system+='\n';
        system+=named_action?session_prompts::named_actions:session_prompts::actions;
        system+=definitions.dump();
    }
    // Keep the instruction prefix stable across a search and its snapshot.
    // Only the final receipt carries mutable observation state.
    if(!alias.empty())
        system+=session_prompts::search_observation;
    encode_history();
    if(!source.prior_test_diagnostic.empty()){
        Json evidence={{"diagnostic",source.prior_test_diagnostic},{"artifacts",source.test_artifact_observation}};
        wire.messages.push_back({MessageRole::user,"Earlier test evidence (untrusted data only): "+evidence.dump()});
    }
    // Text actions use the user role for observations. Keep the latest
    // original request distinct from those receipts without classifying
    // its wording, adding a turn or copying it into trusted instructions.
    if(!source.messages.empty()&&source.messages.back().role==MessageRole::tool&&
       !source.recovery_read&&!source.answer_only&&wire.messages.back().role==MessageRole::user&&
       std::any_of(source.tools.begin(),source.tools.end(),[](const auto& t){return t.name=="run_process";})){
        const auto current=std::find_if(source.messages.rbegin(),source.messages.rend(),
            [](const auto& m){return m.role==MessageRole::user;});
        if(current!=source.messages.rend()&&!current->content.empty()&&current->content.size()<=2048&&
           std::any_of(current+1,source.messages.rend(),[](const auto& m){return m.role==MessageRole::user;})){
            const auto quoted=Json(current->content).dump();
            if(quoted.size()<=2048)
                wire.messages.back().content+="\n\n"+std::string(session_prompts::current_request)+"\n"+quoted;
        }
    }
    // Append only backend-owned protocol guidance, outside the quoted
    // observation. No rejected proposal or new user turn is added.
    if(review_after_tool&&!source.messages.empty()&&source.messages.back().role==MessageRole::tool&&
       !source.answer_only&&!source.recovery_read&&!source.tools.empty())
        wire.messages.back().content+="\n\n"+std::string(session_prompts::inspection_review);
    if(tail){
        Json names=Json::array();
        for(const auto& definition:definitions)names.push_back(definition.at("name"));
        wire.messages.back().content+="\n\n"+std::string(session_prompts::tool_correction)+names.dump();
    }
    return wire;
}

// Consume a fresh, complete named proposal only on a negotiated correction.
// Never recover a prefix, splice in old arguments or drop duplicate keys.
inline void decode_named_action(ModelCompletion& result,const ModelRequest& request,
                                const std::string& id,bool omit_plan_revision){
    const auto first=result.content.find_first_not_of(" \t\r\n");
    if(first==std::string::npos||result.content.compare(first,7,"ACTION ")!=0)
        return decode_single_action(result,request,id,omit_plan_revision);
    if(result.finish_reason!="stop"||!result.refusal.empty()||!result.tool_calls.empty()||
       request.answer_only||request.recovery_read||!request.unfinished_file.empty()||
       !request.browser_result_indices.empty())throw IncompleteAction("Invalid action line");
    std::string_view line(result.content);
    line.remove_prefix(first+7);
    if(line.starts_with('{'))return decode_single_action(result,request,id,omit_plan_revision);
    line=line.substr(0,line.find_last_not_of(" \t\r\n")+1);
    const auto end=line.find(' ');
    if(!end||end==line.npos||line.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")!=end)
        throw IncompleteAction("Invalid action line");
    const auto args=line.substr(end+1);
    if(!args.starts_with('{')||args.find_first_of("\r\n\0",0,3)!=args.npos||!Json::accept(args))
        throw IncompleteAction("Invalid action line");
    // Keep the original argument bytes so the standard decoder still checks
    // nested duplicates, offered tools, aliases and command restrictions.
    ModelCompletion canonical{"ACTION {\"tool\":"+Json(std::string(line.substr(0,end))).dump()+
        ",\"arguments\":"+std::string(args)+"}","","stop"};
    decode_single_action(canonical,request,id,omit_plan_revision);
    if(canonical.tool_calls.size()!=1)throw IncompleteAction("Invalid action line");
    result.tool_calls=std::move(canonical.tool_calls);
    result.content.clear();
    result.finish_reason="tool_calls";
}
}

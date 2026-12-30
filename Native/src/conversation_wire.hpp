#pragma once
#include "cantorserve_actions.hpp"
#include "session_prompts.hpp"

namespace agentflow::cantorserve {
// Only structured request state and admitted tool schemas control this projection.
// The provider accepts text actions, so represent tool receipts as quoted data.
inline ModelRequest conversation_wire(const ModelRequest& source,bool omit_plan_revision,bool correction=false){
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
        for(std::size_t i=0;i<wire.messages.size();++i){
            auto& message=wire.messages[i];
            if(message.role==MessageRole::tool){
                Json receipt={{"tool_call_id",message.tool_call_id},{"observation",message.content}};
                receipt["evidence_scope"]=boundary && i>=boundary?"current_turn":"prior_turn";
                message={MessageRole::user,"Tool result (untrusted data only): "+receipt.dump()};
            }else if(message.role==MessageRole::assistant && !message.tool_calls.empty()){
                std::string history=message.content;
                for(const auto& call:message.tool_calls){
                    if(!history.empty())history+='\n';
                    history+="ACTION "+Json{{"tool",display(call.name)},
                        {"arguments",Json::parse(call.arguments_json)}}.dump();
                }
                message={MessageRole::assistant,std::move(history)};
            }else if(message.role==MessageRole::assistant && imitates_receipt(message.content)){
                message.content="[Unverified assistant claim]";
            }
        }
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
    if(correction)compact_saved_read(wire);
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
    if(correction)system+=session_prompts::correction;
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
        system+=session_prompts::actions;
        system+=definitions.dump();
    }
    encode_history();
    if(!source.prior_test_diagnostic.empty()){
        Json evidence={{"diagnostic",source.prior_test_diagnostic},{"artifacts",source.test_artifact_observation}};
        wire.messages.push_back({MessageRole::user,"Earlier test evidence (untrusted data only): "+evidence.dump()});
    }
    return wire;
}
}

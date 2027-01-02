#pragma once
#include "agentflow/model_provider.hpp"
#include <algorithm>
#include "session_prompts.hpp"
#include <string_view>
#include <vector>

namespace agentflow::session_goal {
// Rebuild from the admitted session journal. Never promote model output or
// tool data to an objective, and never edit the persisted conversation.
struct Goal {
    std::size_t current=0;
    std::vector<std::size_t> sources;
    std::vector<std::string> evidence;
};

inline Goal resolve(const ModelRequest& request){
    Goal goal;
    const auto& messages=request.messages;
    for(std::size_t i=0;i<messages.size();++i){
        const auto& m=messages[i];
        if(m.role!=MessageRole::user)continue;
        goal.current=i;
        goal.sources.push_back(i);
    }
    if(goal.sources.empty())return goal;
    // Prior runs cannot supply evidence for a new execution.
    for(auto i=goal.current+1;i<messages.size();++i){
        const auto& m=messages[i];
        if(m.role!=MessageRole::assistant)continue;
        for(auto j=i+1;j<messages.size() && messages[j].role==MessageRole::tool;++j){
            const auto& id=messages[j].tool_call_id;
            if(!id.empty()&&std::any_of(m.tool_calls.begin(),m.tool_calls.end(),
                 [&](const auto& call){return call.id==id;}))goal.evidence.push_back(id);
        }
    }
    return goal;
}

inline bool eligible(const ModelRequest& request){
    return !request.canonical_window && !request.recovery_read && !request.answer_only &&
           request.unfinished_file.empty() && request.browser_result_indices.empty() && !request.tools.empty();
}
inline bool project(ModelRequest& wire,const Goal& goal){
    if(goal.sources.size()<2 || wire.messages.empty() ||
       wire.messages.front().role!=MessageRole::system)return false;
    // Earlier user turns retain their role and text. Number only the admitted
    // history, before any adapter can turn tool receipts into user messages.
    if(goal.current!=goal.sources.back() || goal.current>=wire.messages.size())return false;
    for(const auto index:goal.sources)
        if(index>goal.current || wire.messages[index].role!=MessageRole::user)return false;
    for(std::size_t i=0;i+1<goal.sources.size();++i){
        auto& text=wire.messages[goal.sources[i]].content;
        text.insert(0,"[history.user."+std::to_string(i+1)+"]\n");
    }
    wire.messages.front().content+='\n';
    wire.messages.front().content+=session_prompts::conversation;
    if(std::any_of(wire.tools.begin(),wire.tools.end(),[](const auto& t){return t.name=="run_process";})){
        // Only fixed categories and counts may enter trusted instructions.
        // Do not copy command strings, result text or untrusted tool names.
        std::size_t commands=0,edits=0,other=0;
        for(auto i=goal.sources[goal.sources.size()-2]+1;i<goal.current;++i){
            const auto& proposal=wire.messages[i];
            if(proposal.role!=MessageRole::assistant)continue;
            for(auto j=i+1;j<goal.current&&wire.messages[j].role==MessageRole::tool;++j){
                const auto& id=wire.messages[j].tool_call_id;
                if(id.empty())continue;
                const auto call=std::find_if(proposal.tool_calls.begin(),proposal.tool_calls.end(),
                    [&](const auto& c){return c.id==id;});
                if(call==proposal.tool_calls.end())continue;
                const auto& name=call->name;
                if(name=="run_process"||name=="wait_process")++commands;
                else if(name=="edit_file"||name=="apply_patch"||name=="create_file"||name=="write_file")++edits;
                else ++other;
            }
        }
        auto& system=wire.messages.front().content;
        system+='\n';
        system+=session_prompts::prior_activity;
        system+="\nprocess_results="+std::to_string(commands)+" file_edit_results="+std::to_string(edits)+
                " other_results="+std::to_string(other);
    }
    return true;
}
}

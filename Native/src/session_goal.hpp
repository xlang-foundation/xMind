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
// A direct answer following a tool-backed turn may be an edit of the
// answer, a new question, or an unfulfilled request for fresh work. Ask the
// model once. No user phrasing, action name or answer formatting decides it.
inline bool review_candidate(const ModelRequest& request,const ModelCompletion& reply){
    if(!eligible(request)||request.messages.empty()||request.messages.back().role!=MessageRole::user||
       reply.finish_reason!="stop"||!reply.refusal.empty()||!reply.tool_calls.empty()||
       reply.provider_items_json!="[]"||reply.content.empty())return false;
    const auto goal=resolve(request);
    if(goal.sources.size()<2)return false;
    const auto previous=goal.sources[goal.sources.size()-2];
    for(auto i=previous+1;i<goal.current;++i){
        const auto& m=request.messages[i];
        if(m.role!=MessageRole::assistant||m.tool_calls.empty())continue;
        for(auto j=i+1;j<goal.current && request.messages[j].role==MessageRole::tool;++j){
            const auto& id=request.messages[j].tool_call_id;
            if(!id.empty()&&std::any_of(m.tool_calls.begin(),m.tool_calls.end(),
                [&](const auto& call){return call.id==id;}))return true;
        }
    }
    return false;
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
    return true;
}
}

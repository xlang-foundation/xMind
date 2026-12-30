#pragma once
#include "agentflow/model_provider.hpp"
#include <algorithm>
#include <set>
#include <string_view>
#include <vector>

namespace agentflow::session_goal {
// Rebuild from the admitted session journal. Never promote model output or
// tool data to an objective, and never edit the persisted conversation.
enum class Intent { task, repeat, resume, amend, inquiry };
inline std::string_view name(Intent intent) {
    switch(intent){
    case Intent::repeat:return "repeat";
    case Intent::resume:return "resume";
    case Intent::amend:return "amend";
    case Intent::inquiry:return "inquiry";
    default:return "task";
    }
}
inline Intent intent_of(std::string_view input){
    // Only unqualified directives can unconditionally inherit a task.
    // Leave qualified or ambiguous requests to the model in context.
    if(input.size()>1024)return Intent::task;
    std::string text;
    bool space=false;
    for(unsigned char c:input){
        if(c==' '||c=='\r'||c=='\n'||c=='\t'){space=!text.empty();continue;}
        if(space)text+=' ';
        space=false;
        text+=static_cast<char>(c>='A'&&c<='Z'?c+32:c);
    }
    while(!text.empty()&&std::string_view(".!? ").find(text.back())!=std::string_view::npos)text.pop_back();
    std::string_view v=text;
    for(std::string_view prefix:{"please ","can you ","could you ","would you ","please "})
        if(v.starts_with(prefix))v.remove_prefix(prefix.size());
    if(v.ends_with(" please"))v.remove_suffix(7);
    if(v=="again"||v=="repeat"||v=="repeat that"||v=="repeat it"||v=="try again"||
       v=="rerun"||v=="rerun it"||v=="same again"||v=="one more time"||v=="repeat the previous task")
        return Intent::repeat;
    for(std::string_view verb:{"do ","run ","perform ","execute "})
        if(v.starts_with(verb)){
            const auto rest=v.substr(verb.size());
            if(rest=="again"||rest=="it again"||rest=="that again"||rest=="this again"||
               rest=="the same again"||rest=="it once more"||rest=="the same thing again")
                return Intent::repeat;
        }
    if(v=="continue"||v=="keep going"||v=="resume"||v=="go on"||v=="carry on"||
       v=="continue working"||v=="finish it")return Intent::resume;
    if(v=="status"||v=="how is it going"||v=="how is it going now"||v=="what is the status"||
       v=="why did it fail"||v=="what happened"||v=="are you still working")return Intent::inquiry;
    if(v.starts_with("also ")||v.starts_with("in addition ")||v.starts_with("instead ")||
       v.ends_with(" instead")||v.starts_with("same thing for "))return Intent::amend;
    return Intent::task;
}

struct Goal {
    Intent intent=Intent::task;
    std::size_t current=0;
    std::vector<std::size_t> sources;
    std::vector<std::string> evidence;
    std::size_t previous_links=0;
    bool inherited()const{return !sources.empty() && sources.front()!=current;}
};
inline std::size_t links(std::string_view s){
    std::set<std::string_view> distinct;
    for(std::size_t p=0;p<s.size() && distinct.size()<100;){
        auto start=s.find("http",p);
        if(start==s.npos)break;
        p=start+4;
        if(!s.substr(start).starts_with("https://")&&!s.substr(start).starts_with("http://"))continue;
        const auto end=s.find_first_of(" \t\r\n<>\")]",start);
        auto url=s.substr(start,end-start);
        while(!url.empty()&&std::string_view(".,;").find(url.back())!=url.npos)url.remove_suffix(1);
        if(url.size()>8)distinct.insert(url);
        p=end;
    }
    return distinct.size();
}
inline Goal resolve(const ModelRequest& request){
    Goal goal;
    const auto& messages=request.messages;
    for(std::size_t i=0;i<messages.size();++i){
        const auto& m=messages[i];
        if(m.role!=MessageRole::user)continue;
        const auto next=intent_of(m.content);
        goal.current=i;
        goal.intent=next;
        if(next==Intent::task){
            goal.sources={i};
            goal.previous_links=0;
        }else if(next==Intent::amend && !goal.sources.empty()){
            goal.sources.push_back(i);
            goal.previous_links=0;
        }
    }
    if(goal.sources.empty())return goal;
    if(goal.intent==Intent::repeat){
        for(auto i=goal.current;i>goal.sources.back();){
            const auto& m=messages[--i];
            if(m.role==MessageRole::assistant && m.tool_calls.empty() && m.refusal.empty()){
                goal.previous_links=links(m.content);
                break;
            }
        }
    }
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
inline bool project(ModelRequest& wire,const Goal& goal,bool correction){
    if(!goal.inherited()||goal.intent==Intent::inquiry)return false;
    std::string objective;
    for(auto index:goal.sources){
        if(index==goal.current)continue;
        const auto& part=wire.messages[index].content;
        if(part.size()+objective.size()>3072)return false;
        if(!objective.empty())objective+="\nUser revision: ";
        objective+=part;
    }
    if(objective.empty())return false;
    auto& user=wire.messages[goal.current].content;
    const auto directive=goal.intent==Intent::repeat?
        "Repeat the full preceding task with fresh observations. Preserve its scope, counts, restrictions and output format. Prior results are historical only.":
        goal.intent==Intent::resume?
        "Continue the existing task from verified progress. Check live state before resuming.":
        "Apply the latest change to the existing task. Keep requirements that were not superseded.";
    user="Previous user objective:\n"+objective+"\nLatest user message:\n"+user+"\n"+directive+
         " Never repeat an uncertain effect or assume previous approvals carry over. Verify each requested deliverable before answering.";
    if(correction)user+="\nThe draft appears incomplete. Check the full requested scope against this run's evidence. "
        "Include all requested links or explain which are unavailable. Do not invent or reuse stale results.";
    return true;
}

// A discrepancy warrants one review, not a hard assertion about the new
// result count. A changed web page may legitimately have fewer results.
inline bool needs_review(const Goal& goal,const ModelCompletion& response){
    if(goal.intent!=Intent::repeat||!goal.inherited()||goal.previous_links<2||
       response.finish_reason!="stop"||!response.refusal.empty()||!response.tool_calls.empty()||
       response.provider_items_json!="[]"||response.content.empty())return false;
    return links(response.content)<goal.previous_links;
}
}

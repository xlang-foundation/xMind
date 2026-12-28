#pragma once
#include "agentflow/model_stream.hpp"
#include <algorithm>
#include <deque>
#include <string>

namespace agentflow {
// Bounded, worker-local recurrence detection. Never cache file contents or
// suppress a dispatched tool. A new execution or effect invalidates the trail.
class DiscoveryHistory {
    std::deque<std::string> recent_;
    unsigned repeated_=0, pause_=0;
public:
    static bool broad(const std::string& name){
        return name=="read_repository_instructions"||name=="search_files"||name=="list_files"||name=="glob_files"||name=="find_files";
    }
    bool paused()const{return pause_!=0;}
    void observe(const ModelCompletion& response){
        if(response.finish_reason!="tool_calls"||response.tool_calls.empty())return;
        if(pause_)--pause_;
        bool repeat=false;
        const auto before=recent_;
        for(const auto& call:response.tool_calls){
            if(call.name=="read_file")continue;
            if(!broad(call.name)){*this=DiscoveryHistory{};return;}
            if(call.arguments_json.size()>2048)continue;
            auto key=call.name+" "+call.arguments_json;
            if(std::find(before.begin(),before.end(),key)!=before.end())repeat=true;
            recent_.push_back(std::move(key));
            if(recent_.size()>12)recent_.pop_front();
        }
        if(repeat&&++repeated_>=2){pause_=2;repeated_=0;}
        if(!repeat&&recent_!=before&&recent_.size()==12)repeated_=0;
    }
};
}

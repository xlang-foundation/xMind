#pragma once
#include "agentflow/model_stream.hpp"
#include <algorithm>
#include <deque>
#include "nlohmann/json.hpp"
#include <string>

namespace agentflow {
// Bounded, worker-local recurrence detection. Never cache file contents or
// suppress a dispatched tool. A new execution or effect invalidates the trail.
class DiscoveryHistory {
    std::deque<std::string> recent_;
    // Track requested ranges only. A request does not prove the file was
    // read successfully or that the result contained the entire page.
    struct Page {std::string source;unsigned start,end;};
    std::deque<Page> pages_;
    unsigned overlaps_=0;
    bool pivot_=false;
    void observe_page(const std::string& arguments,std::size_t earlier,bool& overlap){
        if(arguments.size()>2048)return;
        auto args=nlohmann::json::parse(arguments,nullptr,false);
        if(!args.is_object()||!args.contains("path")||!args["path"].is_string())return;
        for(auto field:{"limit","offset"})if(args.contains(field)&&
            (!args[field].is_number_unsigned()||args[field]==0||args[field]>67108864))return;
        const auto start=args.value("offset",1u),size=args.value("limit",200u);
        if(size>2000)return;
        args.erase("offset");args.erase("limit");
        Page next{args.dump(),start,start+size};
        for(std::size_t i=0;i<earlier;++i){
            const auto& old=pages_[i];
            if(old.source!=next.source)continue;
            const auto low=std::max(old.start,start),high=std::min(old.end,next.end);
            if(high>low&&(high-low)*4>=size*3){overlap=true;break;}
        }
        if(pages_.size()<32)pages_.push_back(std::move(next));
    }
    unsigned repeated_=0, pause_=0;
public:
    static bool broad(const std::string& name){
        return name=="read_repository_instructions"||name=="search_files"||name=="list_files"||name=="glob_files"||name=="find_files";
    }
    bool pivot()const{return pivot_;}
    bool paused()const{return pause_!=0;}
    void observe(const ModelCompletion& response){
        if(response.finish_reason!="tool_calls"||response.tool_calls.empty())return;
        if(pause_)--pause_;
        pivot_=false;
        bool repeat=false,overlap=false;
        const auto earlier=pages_.size();
        const auto before=recent_;
        for(const auto& call:response.tool_calls){
            if(call.name=="read_file"){observe_page(call.arguments_json,earlier,overlap);continue;}
            if(!broad(call.name)){*this=DiscoveryHistory{};return;}
            if(call.arguments_json.size()>2048)continue;
            auto key=call.name+" "+call.arguments_json;
            if(std::find(before.begin(),before.end(),key)!=before.end())repeat=true;
            recent_.push_back(std::move(key));
            if(recent_.size()>12)recent_.pop_front();
        }
        while(pages_.size()>16)pages_.pop_front();
        if(overlap&&++overlaps_>=2){pivot_=true;overlaps_=0;}
        if(repeat&&++repeated_>=2){pause_=2;repeated_=0;}
        if(!repeat&&recent_!=before&&recent_.size()==12)repeated_=0;
    }
};
}

#pragma once
#include "agentflow/model_stream.hpp"
#include <algorithm>
#include <deque>
#include <iterator>
#include "nlohmann/json.hpp"
#include <string>

namespace agentflow {
// Bounded, worker-local recurrence detection. Never cache file contents or
// suppress a dispatched tool. A new execution or effect invalidates the trail.
class DiscoveryHistory {
    std::deque<std::string> recent_;
    // A projected page may contain fewer lines than the requested range.
    struct Page {std::string source,id;unsigned start,end;bool fresh=true;};
    std::deque<Page> pages_;
    unsigned overlaps_=0;
    bool pivot_=false;
    void observe_page(const ModelToolCall& call,std::size_t earlier,bool& overlap){
        const auto& arguments=call.arguments_json;
        if(arguments.size()>2048)return;
        auto args=nlohmann::json::parse(arguments,nullptr,false);
        if(!args.is_object()||!args.contains("path")||!args["path"].is_string())return;
        for(auto field:{"limit","offset"})if(args.contains(field)&&
            (!args[field].is_number_unsigned()||args[field]==0||args[field]>67108864))return;
        const auto start=args.value("offset",1u),size=args.value("limit",200u);
        if(size>2000)return;
        args.erase("offset");args.erase("limit");
        Page next{args.dump(),call.id,start,start+size};
        for(std::size_t i=0;i<earlier;++i){
            const auto& old=pages_[i];
            if(old.source!=next.source)continue;
            const auto low=std::max(old.start,start),high=std::min(old.end,next.end);
            if(high>low)next.fresh=false;
            if(high>low&&(high-low)*4>=size*3){overlap=true;break;}
        }
        if(pages_.size()<32)pages_.push_back(std::move(next));
    }
    unsigned repeated_=0, pause_=0;
public:
    void delivered_page(const std::string& id,const std::string& content){
        if(id.empty())return;
        const auto page=std::find_if(pages_.rbegin(),pages_.rend(),[&](const auto& p){return p.id==id;});
        if(page==pages_.rend())return;
        const auto value=nlohmann::json::parse(content,nullptr,false);
        // A read rejected before dispatch delivered no lines. A later
        // successful read of that range is not a repeated inspection.
        if(value.is_object()&&value.contains("error")&&!value.contains("content")){
            pages_.erase(std::prev(page.base()));
            return;
        }
        if(!value.is_object()||value.contains("error")||
           !value.contains("path")||value["path"]!=nlohmann::json::parse(page->source).at("path")||
           !value.contains("offset")||value["offset"]!=page->start||
           !value.contains("next_offset")||!value["next_offset"].is_number_unsigned())return;
        const auto next=value["next_offset"].get<std::uint64_t>();
        if(next<=page->start||next>page->end||!value.contains("lines_read")||
           value["lines_read"]!=next-page->start)return;
        const bool content_present=value.contains("content")&&value["content"].is_string()&&
            !value["content"].get_ref<const std::string&>().empty();
        if(!content_present&&(!value.contains("model_read_page")||value["model_read_page"]!=true))return;
        page->end=static_cast<unsigned>(next);
        // A confirmed, previously unseen range fulfills the request to
        // inspect evidence. An attempted or overlapping read does not.
        if(content_present&&page->fresh)pause_=0;
        page->fresh=false;
    }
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
            if(call.name=="read_file"){observe_page(call,earlier,overlap);continue;}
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

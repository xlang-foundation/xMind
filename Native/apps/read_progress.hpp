#pragma once
#include "agentflow/model_provider.hpp"
#include "requested_source.hpp"
#include "nlohmann/json.hpp"
#include <charconv>
#include <deque>
#include <string>
#include <string_view>
#include <vector>

namespace agentflow {
// Check explicitly ordered, single-file inspections against actual tool
// observations. This never dispatches a read or adds a tool to the offer.
class OrderedReadEvidence {
    std::string path_;
    std::vector<int> offsets_;
    std::size_t verified_=0;
    int limit_=0;
    bool mismatch_=false;
    unsigned rejected_=0;

    static int number(std::string_view& input){
        int value=0;
        const auto [end,error]=std::from_chars(input.data(),input.data()+input.size(),value);
        if(error!=std::errc{} || value<=0)return 0;
        input.remove_prefix(end-input.data());
        return value;
    }
public:
    static OrderedReadEvidence parse(std::string_view prompt){
        if(prompt.size()>4096)return {};
        std::string lower(prompt);
        for(auto& c:lower)if(c>='A' && c<='Z')c+='a'-'A';
        if(source_read_vetoed(lower))return {};
        std::string_view verb="use read_file on ";
        if(lower.starts_with("read "))verb="read ";
        const auto start=lower.find(verb);
        if(start==lower.npos || (start && !std::string_view(lower).substr(0,start).ends_with(". ")) ||
           lower.find(verb,start+1)!=lower.npos)return {};
        const auto first=start+verb.size();
        if(first>=prompt.size() || (prompt[first]!='`' && prompt[first]!='"'))return {};
        const auto end=prompt.find(prompt[first],first+1);
        if(end==prompt.npos || end==first+1)return {};
        OrderedReadEvidence result;
        result.path_=prompt.substr(first+1,end-first-1);
        auto tail=std::string_view(lower).substr(end+1);
        if(const auto pos=tail.find("limit of ");tail.starts_with(" with a limit of ")){
            auto digits=tail.substr(pos+9);
            result.limit_=number(digits);
            if(!result.limit_ || result.limit_>200 || !digits.starts_with(" lines. "))return {};
        }
        constexpr std::string_view order="in this exact order: ";
        const auto marker=tail.find(order);
        if(marker!=tail.npos && tail.find("offsets ")<marker)tail.remove_prefix(marker+order.size());
        else if(tail.starts_with(" at offsets "))tail.remove_prefix(std::string_view(" at offsets ").size());
        else return {};
        while(true){
            const auto offset=number(tail);
            if(!offset || result.offsets_.size()>=32)return {};
            result.offsets_.push_back(offset);
            if(tail.empty() || tail=="." || tail.starts_with(". "))break;
            if(!tail.starts_with(','))return {};
            tail.remove_prefix(1);
            while(tail.starts_with(' '))tail.remove_prefix(1);
        }
        if(result.offsets_.size()<2)return {};
        return result;
    }
    bool missing() const {return mismatch_ || verified_<offsets_.size();}
    // Reject proposals before dispatch. Never silently expand a read, or
    // count a rejected proposal as an observation. Bound retries per turn.
    bool exhausted() const {return rejected_>=3;}
    bool reject_page(std::string_view name,std::string_view arguments){
        if(name!="read_file" || mismatch_ || verified_>=offsets_.size())return false;
        auto args=nlohmann::json::parse(arguments,nullptr,false);
        if(!args.contains("path") || args["path"]!=path_)return false;
        const auto expected=offsets_[verified_];
        if((args.contains("offset") ? args["offset"]==expected : expected==1) &&
           (!limit_ || (args.contains("limit") && args["limit"]==limit_)))return false;
        ++rejected_;
        return true;
    }
    // Preserve prior calls, metadata and user instructions. Do not let
    // stale file text stand in for requested observations in this turn.
    void omit_prior_pages(ModelRequest& request) const {
        if(offsets_.empty())return;
        auto& messages=request.messages;
        auto end=messages.size();
        while(end && messages[end-1].role!=MessageRole::user)--end;
        if(!end)return;
        for(std::size_t i=1;i<end-1;++i){
            auto& receipt=messages[i];
            const auto& prior=messages[i-1];
            if(receipt.role!=MessageRole::tool || receipt.tool_call_id.empty() ||
               prior.role!=MessageRole::assistant || prior.tool_calls.size()!=1)continue;
            const auto& call=prior.tool_calls.front();
            if(call.name!="read_file" || call.id!=receipt.tool_call_id)continue;
            const auto args=nlohmann::json::parse(call.arguments_json,nullptr,false);
            auto page=nlohmann::json::parse(receipt.content,nullptr,false);
            if(args.contains("folder_id") || !args.contains("path") || args["path"]!=path_ ||
               page.contains("error") || !page.contains("path") || page["path"]!=path_ ||
               !page.contains("content") || !page["content"].is_string())continue;
            page.erase("content");
            page.erase("read_guidance");
            page["historical_read"]=true;
            receipt.content=page.dump();
        }
    }
    void observe(std::string_view name,const nlohmann::json& result){
        if(offsets_.empty() || mismatch_ || name!="read_file" || result.contains("error"))return;
        if(verified_>=offsets_.size() || !result.contains("content") || !result["content"].is_string() ||
           !result.contains("path") || result["path"]!=path_ ||
           !result.contains("offset") || result["offset"]!=offsets_[verified_] ||
           (limit_ && (!result.contains("lines_read") || !result["lines_read"].is_number_integer() ||
                       result["lines_read"]<0 || result["lines_read"]>limit_ ||
                       (result["lines_read"]<limit_ && (!result.contains("has_more") || result["has_more"]!=false))))){
            mismatch_=true;
            return;
        }
        ++verified_;
    }
    std::string guidance() const {
        if(offsets_.empty())return {};
        if(mismatch_)return " The observed reads differ from the requested sequence. Do not claim completion.";
        if(!missing())return " All requested page offsets were observed. Do not repeat them.";
        return " Verified "+std::to_string(verified_)+" of "+std::to_string(offsets_.size())+
            " ordered reads in this turn. The next requested offset is "+std::to_string(offsets_[verified_])+
            (limit_?" and the read_file argument \"limit\" must be "+std::to_string(limit_)+", even if the answer quotes fewer lines":std::string{})+
            ". Previous turns do not count. Respect all restrictions. Never claim unobserved reads. Only actual read_file results count.";
    }
};

// A read between identical failed replacements doesn't make the edit new.
// Compare parsed arguments so JSON field order and the default count agree.
class RejectedEditProgress {
    using Json=nlohmann::json;
    Json previous_;
    unsigned attempts_=0;
public:
    bool stopped() const { return attempts_>=3; }
    void observe(std::string_view tool,std::string_view arguments,const Json& result){
        if(stopped() || tool=="read_file" || tool=="list_files" || tool=="search_files")return;
        if(tool!="edit_file" || !result.contains("error") || !result["error"].contains("code") ||
           result["error"]["code"]!="content_conflict"){
            previous_=nullptr;
            attempts_=0;
            return;
        }
        auto args=Json::parse(arguments,nullptr,false);
        if(!args.is_object())return;
        if(!args.contains("expected_occurrences"))args["expected_occurrences"]=1;
        if(args!=previous_){
            previous_.swap(args);
            attempts_=0;
        }
        ++attempts_;
    }
};

// Per run. Always read fresh data. Compare what the model actually saw,
// independent of call IDs, declaration hints and requested page limits.
class ReadProgress {
    using Json = nlohmann::json;
    // Bound memory to four passes over up to four pages. Do not use
    // requested limits or hints as evidence that the observed data changed.
    static constexpr std::size_t max_period=4;
    struct Page {
        Json location, data;
        bool operator==(const Page&) const = default;
    };
    std::deque<Page> recent_;
    bool stopped_=false;
public:
    bool stopped() const { return stopped_; }

    void observe(std::string_view tool, Json& result) {
        if (stopped()) return;
        if (tool != "read_file" || result.contains("error") || !result.contains("content")) {
            recent_.clear();
            return;
        }
        Page page{Json{{"path",result.at("path")},{"offset",result.at("offset")}},
                  Json::array({result.at("content"),result.at("has_more")})};
        for(auto field:{"workspace_id","folder_id","workspace_revision"})
            if(result.contains(field))page.location[field]=result.at(field);
        // A changing file is progress even if it alternates between two versions.
        for(const auto& prior:recent_){
            if(prior.location==page.location && prior.data!=page.data){
                recent_.clear();
                break;
            }
        }
        if(recent_.size()==4*max_period)recent_.pop_back();
        recent_.push_front(std::move(page));
        bool warn=false;
        for(std::size_t period=1;period<=max_period && period*2<=recent_.size();++period){
            std::size_t matched=period;
            while(matched<recent_.size() && recent_[matched]==recent_[matched-period])++matched;
            if(matched>=4*period){
                stopped_=true;
                result["read_guidance"]="Stopped after four consecutive passes over the same unchanged page or sequence of pages.";
                return;
            }
            if(matched>=2*period)warn=true;
        }
        if(warn)result["read_guidance"]="These pages are unchanged. Use the contents, follow next_offset if present, or take a different step. Four consecutive passes over the same pages stop this run.";
    }
};
} // namespace agentflow

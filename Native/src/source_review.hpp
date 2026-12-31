#pragma once
#include "agentflow/model_provider.hpp"
#include "nlohmann/json.hpp"
#include <map>
#include <algorithm>

namespace agentflow {
// Extract complete citation tokens in presentation order, with a conservative
// bound. An ambiguous or oversized set cannot justify a partial projection.
inline std::vector<std::string> answer_urls(const std::string& text){
    std::vector<std::string> urls;
    for(std::size_t start=0;(start=text.find("https://",start))!=text.npos;){
        auto end=text.find_first_of(" \t\r\n<>\"|\x60[]",start);
        if(end==text.npos)end=text.size();
        auto url=text.substr(start,end-start);
        auto excess=std::count(url.begin(),url.end(),')')-std::count(url.begin(),url.end(),'(');
        while(url.ends_with('*') || (url.ends_with(')') && excess>0)){
            if(url.back()==')')--excess;
            url.pop_back();
        }
        if(std::find(urls.begin(),urls.end(),url)==urls.end())urls.push_back(std::move(url));
        if(urls.size()>64)return {};
        start=end;
    }
    return urls;
}

// Detect a change in citation membership, never infer the topic from prose.
// Both the runner and its model owner use the same admitted request.
inline std::string expanded_source_review(const ModelRequest& r,const ModelCompletion& reply){
    using Json=nlohmann::json;
    if(reply.finish_reason!="stop" || !reply.refusal.empty() || !reply.tool_calls.empty() ||
       reply.provider_items_json!="[]" || r.canonical_window || r.answer_only || r.recovery_read ||
       r.tools.empty() || !r.browser_result_indices.empty() || !r.unfinished_file.empty() ||
       reply.content.empty() || reply.content.size()>16384)return {};
    const auto& m=r.messages;
    auto current=m.size();
    while(current && m[current-1].role!=MessageRole::user)--current;
    if(current<4 || m[current-2].role!=MessageRole::assistant || !m[current-2].tool_calls.empty())return {};
    const auto& previous=m[current-2].content;
    if(previous.size()>16384)return {};
    const auto prior=answer_urls(previous),draft=answer_urls(reply.content);
    if(prior.empty() || draft.size()<=prior.size() ||
       !std::all_of(prior.begin(),prior.end(),[&](const auto& url){
           return std::find(draft.begin(),draft.end(),url)!=draft.end();
       }))return {};
    auto origin=current-2;
    while(origin && m[origin-1].role!=MessageRole::user)--origin;
    if(!origin)return {};
    const auto cites=[](const std::string& text,const std::string& url){
        for(auto pos=text.find(url);pos!=text.npos;pos=text.find(url,pos+1)){
            auto end=pos+url.size();
            if(end==text.size() || std::string_view(" \t\r\n)]>|\"*").find(text[end])!=std::string_view::npos)return true;
        }
        return false;
    };
    for(auto i=current-2;i>1;){
        const auto& tool=m[--i];
        if(tool.role!=MessageRole::tool || tool.tool_call_id.empty() || !i)continue;
        const auto& proposal=m[i-1];
        if(proposal.role!=MessageRole::assistant || proposal.tool_calls.size()!=1 ||
           proposal.tool_calls.front().id!=tool.tool_call_id)continue;
        const auto& name=proposal.tool_calls.front().name;
        if(name!="browser_use" && !name.starts_with("mcp_"))continue;
        try{
            const auto receipt=Json::parse(tool.content);
            if(receipt.at("acknowledged_by_peer")!=true ||
               !receipt.at("server_config_id").get_ref<const std::string&>().starts_with("browser-"))continue;
            const auto rpc=Json::parse(receipt.at("response_json").get_ref<const std::string&>());
            if(rpc.at("id")!=receipt.at("request_id") || rpc.contains("error"))continue;
            const auto& result=rpc.at("result");
            if(result.value("isError",false) || result.at("content").size()!=1)continue;
            const auto& part=result.at("content").at(0);
            if(part.at("type")!="text")continue;
            const auto data=Json::parse(part.at("text").get_ref<const std::string&>());
            const auto& rows=data.at("searchResults");
            if(!rows.is_array() || rows.empty())continue;
            bool retained=false,expanded=false;
            auto candidates=Json::array();
            std::map<std::size_t,std::string> prior_order;
            for(const auto& row:rows){
                if(row.value("urlStatus","")!="observed")continue;
                const auto& url=row.at("url").get_ref<const std::string&>();
                if(!url.starts_with("https://"))continue;
                const bool included=cites(reply.content,url);
                // Assess old and new rows together using the same evidence.
                candidates.push_back(row);
                if(cites(previous,url)){
                    // A substitution needs the full conversation and original
                    // ordering. Only a strict superset is an expansion.
                    if(!included)return {};
                    retained=true;
                    prior_order.emplace(previous.find(url),url);
                }else{
                    // A mistaken draft can omit a better choice from the
                    // same observation. Let the reviewer see alternatives.
                    if(!included)continue;
                    // Restoring a previously presented item is not discovery.
                    bool known=false;
                    for(auto j=i+1;j<current-2 && !known;++j)
                        if(m[j].role==MessageRole::assistant && m[j].tool_calls.empty())
                            known=cites(m[j].content,url);
                    if(!known)expanded=true;
                }
            }
            // A single common row does not establish that a later page
            // supplied the whole answer. Never drop out-of-page citations.
            if(prior_order.size()!=prior.size())continue;
            if(!retained || !expanded || !std::all_of(draft.begin(),draft.end(),[&](const auto& url){
                return std::any_of(candidates.begin(),candidates.end(),[&](const auto& row){
                    return row.at("url")==url;
                });
            }))return {};
            auto source=i;
            while(source && m[source-1].role!=MessageRole::user)--source;
            if(!source)return {};
            // Do not bias the reviewer with the draft's rankings or caveats.
            // The added rows carry original labels, snippets and addresses.
            auto ordered=Json::array();
            for(const auto& entry:prior_order)ordered.push_back(entry.second);
            auto payload=Json{{"sourceRequest",m[source-1].content},{"previousRequest",m[origin-1].content},{"previousURLs",ordered},
                {"currentRequest",m[current-1].content},{"availableCandidates",candidates}}.dump();
            return payload.size()<=24576?payload:std::string{};
        }catch(const Json::exception&){continue;}
    }
    return {};
}
}

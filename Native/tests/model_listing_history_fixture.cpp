#include "agentflow/agent_model_values.hpp"
#include "agentflow/context_records.hpp"
#include "nlohmann/json.hpp"
#include <iostream>
#include <stdexcept>

namespace model_listing_history_fixture {
void contract(){
    using namespace agentflow;using Json=nlohmann::json;
    const auto require=[](bool ok,const char* why){if(!ok)throw std::runtime_error(why);};
    const auto append=[](ModelRequest& request,const std::string& name,const std::string& id,const Json& result){
        request.messages.push_back({MessageRole::assistant,"",{{id,name,"{}"}}});
        request.messages.push_back({MessageRole::tool,result.dump(),{},id});
        return request.messages.size()-1;
    };
    Json rows=Json::array();
    for(int index=0;index<400;++index)rows.push_back({{"name","source-"+std::to_string(index)+std::string(100,'x')+"-\xe9\x9b\xaa.ts"},{"kind","file"}});
    const Json listing={{"entries",rows},{"truncated",false},{"folder_id","owned-folder"},{"workspace_id","owned-workspace"},{"workspace_revision",7}};
    ModelRequest request;request.messages.push_back({MessageRole::user,"Implement the requested feature."});
    const auto position=append(request,"list_files","large-list",listing);const auto source=request;const auto original=encode_agent_model_request(source);
    require(bound_historical_file_reads(request),"Large native directory listings must be bounded before the REST model request");
    const auto output=Json::parse(request.messages[position].content);const auto kept=output.at("entries").size();
    require(kept>0&&kept<rows.size()&&output.at("entries")==Json(rows.begin(),rows.begin()+kept),"Listing excerpts must retain whole original rows in source order");
    require(output.at("historical_listing_excerpt")==true&&output.at("truncated")==true&&output.at("original_truncated")==false&&output.at("original_result_count")==400&&output.at("omitted_result_count")==400-kept,"Listing excerpts must distinguish model omissions from original source coverage");
    require(output.at("folder_id")=="owned-folder"&&output.at("workspace_revision")==7&&output.at("original_observation_sha256")==context_digest(listing.dump()),"Listing excerpts must retain workspace ownership and original provenance");
    require(encode_agent_model_request(source)==original&&!bound_historical_file_reads(request),"Listing projection must preserve original records and be idempotent");
    ChatProviderConfig config{"https://fixture.example.invalid/v1/chat/completions","cantorserve-contract"};config.tools=Capability::supported;
    const auto raw=serialize_chat_request(config,source),wire=serialize_chat_request(config,request);const auto body=Json::parse(wire);
    require(wire.size()<raw.size()/3&&body.at("messages").at(position).at("tool_call_id")=="large-list"&&Json::parse(body.at("messages").at(position).at("content").get<std::string>())==output,"Actual Chat Completions serialization must preserve correlation and send the bounded observation");
    const auto array_bytes=[](const Json& value){return Json(value.dump()).dump().size()-4;}; // Exclude the two array brackets and outer string quotes.
    ModelRequest crowded;crowded.messages.push_back({MessageRole::user,"Earlier inspection."});
    Json earlier=listing;earlier["entries"]=Json(rows.begin(),rows.begin()+100);const auto prior=append(crowded,"list_files","prior-list",earlier);
    crowded.messages.push_back({MessageRole::user,"Current task."});
    Json matches=Json::array();for(int index=0;index<200;++index)matches.push_back({{"path","src/\xe9\x9b\xaa.ts"},{"line",index+1},{"text",std::string(250,'\t')+" actual match"},{"text_truncated",false}});
    const Json search={{"matches",matches},{"scanned_files",19},{"ignored_entries",3},{"limits",Json::array({"source_limit"})},{"truncated",true}};
    const auto search_position=append(crowded,"search_files","current-search",search);
    append(crowded,"find_files","current-find",listing);
    Json paths=Json::array();for(int index=0;index<300;++index)paths.push_back("src/"+std::to_string(index)+std::string(150,'x')+".ts");
    append(crowded,"glob_files","current-glob",Json{{"paths",paths},{"scanned_entries",900},{"truncated",false}});
    const auto newest=append(crowded,"list_files","newest-small",Json{{"entries",Json::array({rows.front()})},{"truncated",false}});
    const auto latest_exact=crowded.messages[newest].content;const auto crowded_source=crowded;require(bound_historical_file_reads(crowded),"Listings and searches must share separate current and prior allowances");
    std::size_t old_bytes=0,current_bytes=0;
    for(std::size_t index=0;index<crowded.messages.size();++index)if(crowded.messages[index].role==MessageRole::tool){
        const auto value=Json::parse(crowded.messages[index].content);const auto field=value.contains("entries")?"entries":value.contains("matches")?"matches":"paths";
        const auto used=array_bytes(value.at(field));require(used<=8192,"One listing must not exceed its escaped-byte allowance");if(index==prior)old_bytes+=used;else current_bytes+=used;
    }
    require(old_bytes<=4096&&current_bytes<=16384&&crowded.messages[newest].content==latest_exact,"Newest useful observations must be retained before older listings");
    const auto search_excerpt=Json::parse(crowded.messages[search_position].content);require(search_excerpt.at("scanned_files")==19&&search_excerpt.at("ignored_entries")==3&&search_excerpt.at("limits")==search.at("limits")&&search_excerpt.at("original_truncated")==true,"Search coverage and existing limits must remain actual backend observations");
    const auto first_hash=Json::parse(crowded.messages[newest-2].content).at("original_observation_sha256");crowded.messages.push_back({MessageRole::user,"Next request."});
    require(bound_historical_file_reads(crowded)&&Json::parse(crowded.messages[newest-2].content).at("original_observation_sha256")==first_hash&&!bound_historical_file_reads(crowded),"Rebounding an earlier listing must retain its original provenance and remain idempotent");
    for(const auto* name:{"list_files","search_files","find_files","glob_files"}){
        ModelRequest protected_data;protected_data.messages.push_back({MessageRole::user,"Preserve foreign and failed data."});
        const auto foreign=append(protected_data,"mcp_"+std::string(name),"foreign",listing);
        auto failure=listing;failure["error"]={{"code","access_denied"}};const auto failed=append(protected_data,name,"failed",failure);
        const auto opaque=append(protected_data,name,"opaque",listing);protected_data.messages[opaque].provider_items_json=R"([{"opaque":"exact"}])";
        const auto malformed=append(protected_data,name,"malformed",Json{{"entries","not-an-array"}});
        const auto exact=encode_agent_model_request(protected_data);require(!bound_historical_file_reads(protected_data)&&encode_agent_model_request(protected_data)==exact,"Foreign, failed, opaque and malformed observations must remain unchanged");
        (void)foreign;(void)failed;(void)malformed;
    }
    std::cout<<"Native listing-history REST payload: "<<raw.size()<<" -> "<<wire.size()<<" bytes; originals preserved.\n";
}
}

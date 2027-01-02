#include "agentflow/agent_discovery_history.hpp"
#include "agentflow/agent_length_recovery.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/responses_context.hpp"
#include "agentflow/workspace_tools.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <array>
#include <iostream>
#include <stdexcept>
#include <string_view>
#include <utility>

namespace model_listing_history_fixture {
namespace {
void repeated_file_read_projection_contract(){
    using namespace agentflow;using Json=nlohmann::json;
    const auto require=[](bool ok,const char* why){if(!ok)throw std::runtime_error(why);};
    const std::string path="all-your-base/all_your_base_test.cpp";
    const std::string folder="windows-local-file-v1:fixture:00000000000000006c692e0000000000";
    const std::string other_folder="windows-local-file-v1:fixture:000000000000000009f02a0000000000";
    // Match the six archived full-read shapes and byte size with synthetic source.
    const auto content="/* "+std::string(3988,'x')+" */\n";
    const Json observation={{"path",path},{"content",content},{"workspace_id",folder},{"folder_id",folder},{"workspace_revision",1}};
    const Json arguments={{"path",path},{"folder_id",folder}};
    const auto append_read=[&](ModelRequest& request,const std::string& call){
        request.messages.push_back({MessageRole::assistant,"",{{call,"read_file",arguments.dump()}}});
        request.messages.push_back({MessageRole::tool,observation.dump(),{},call});
    };

    ModelRequest source;
    source.include_usage=true;
    source.max_output_tokens=123;
    source.messages={{MessageRole::system,"Original system instructions."},{MessageRole::user,"Implement all-your-base."}};
    for(int index=0;index<6;++index)append_read(source,"repeat-read-"+std::to_string(index));
    const auto last_pair=source.messages.size()-2;
    const auto trailing=source.messages.size();
    source.messages.push_back({MessageRole::assistant,"A later message remains in context."});
    const auto source_bytes=encode_agent_model_request(source);

    {
        auto commands=source;commands.messages.resize(2);
        const auto add_command=[&](std::string id,std::string output){
            const auto capture=[](const std::string& text){return Json{{"encoding","utf-8"},{"data",text},
                {"byte_count",text.size()},{"retained_bytes",text.size()}};};
            Json receipt={{"profile_id","inspect"},{"operation_id",id},{"job_id",id},{"process_tree_retired",true},
                {"exit_code",0},{"termination","exited"},{"truncated",false},{"elapsed_ms",5},{"pid",1},
                {"independently_verified",true},{"stdout",capture(output)},{"stderr",capture("")},
                {"output_artifact",{{"operation_id",id},{"state","complete"},{"stdout_bytes",output.size()},{"stderr_bytes",0}}}};
            commands.messages.push_back({MessageRole::assistant,"",{{id,"run_process",R"({"profile":"inspect"})"}}});
            commands.messages.push_back({MessageRole::tool,receipt.dump(),{},id});
        };
        add_command("a","first");add_command("b","second");add_command("c","second");
        auto pinned_commands=commands;
        std::vector<std::size_t> keep_command{4};
        bound_historical_file_reads(pinned_commands,&keep_command,nullptr,false,nullptr,true);
        require(pinned_commands.messages.size()==8,"Keep protected commands");
        require(bound_historical_file_reads(commands,nullptr,nullptr,false,nullptr,true)&&commands.messages.size()==6&&
                commands.messages[3].tool_call_id=="a"&&commands.messages[5].tool_call_id=="c"&&
                commands.messages.front().content.find("identical successful")!=std::string::npos,
                "Collapse only adjacent identical successful exchanges");
        commands=source;commands.messages.resize(2);
        for(int i=0;i<12;++i)add_command("run"+std::to_string(i),std::to_string(i));
        std::vector<std::size_t> anchors4{3};
        require(bound_historical_file_reads(commands,&anchors4,nullptr,false,nullptr,true)&&
                commands.messages.size()==10&&commands.messages[3].tool_call_id=="run0"&&
                commands.messages[5].tool_call_id=="run9"&&commands.messages.back().tool_call_id=="run11"&&
                commands.messages.front().content.find("[0,0,0,0,0,0,0,0]")!=std::string::npos,
                "Preserve protected and newest foreground pairs and archive only closed work");
        commands=source;commands.messages.resize(2);
        add_command("suite",std::string(3500,'a')+"\ncase_alpha ***Failed\nexpected value missing\n"+std::string(3500,'b'));
        commands.messages[2].tool_calls.front().arguments_json=R"({"profile":"inspect","arguments":["all"]})";
        auto failed=Json::parse(commands.messages.back().content);failed["exit_code"]=8;
        commands.messages.back().content=failed.dump();
        for(int i=0;i<7;++i)add_command("probe"+std::to_string(i),std::to_string(i)+std::string(3000,'x'));
        auto resolved=commands;
        resolved.messages[4].tool_calls.front().arguments_json=resolved.messages[2].tool_calls.front().arguments_json;
        require(bound_historical_file_reads(resolved,nullptr,nullptr,false,nullptr,true)&&
                resolved.messages[3].tool_call_id!="suite","A later success for the same invocation supersedes the older failure");
        require(bound_historical_file_reads(commands,nullptr,nullptr,false,nullptr,true)&&
                commands.messages[3].tool_call_id=="suite"&&
                commands.messages[3].content.find("expected value missing")!=std::string::npos&&
                commands.messages.front().content.find("case_alpha")==std::string::npos&&
                commands.messages.back().tool_call_id=="probe6","Keep failed test diagnostics after later commands");
        auto spread=source;spread.messages.resize(2);
        Json hits5=Json::array();
        for(int i=0;i<60;++i)hits5.push_back({{"path","file-a"},{"line",i+1},{"text",std::string(i?200:7000,'a')}});
        hits5.push_back({{"path","file-b"},{"line",8},{"text","later match"}});
        spread.messages.push_back({MessageRole::assistant,"",{{"search","search_files","{}"}}});
        spread.messages.push_back({MessageRole::tool,Json{{"matches",hits5}}.dump(),{},"search"});
        require(bound_historical_file_reads(spread,nullptr,nullptr,false,nullptr,true),"Bound long search");
        const auto sample5=Json::parse(spread.messages.back().content);
        require(sample5.at("matches").at(0)==hits5.back()&&sample5.at("matches").at(1)==hits5.at(1)&&
                sample5.at("truncated")==true&&sample5.at("original_result_count")==61,
                "A large first match cannot starve other paths");
        auto guidance=source;guidance.messages.resize(2);
        const auto append=[&](std::string id,std::string value){
            guidance.messages.push_back({MessageRole::assistant,"",{{id,"read_repository_instructions","{}"}}});
            guidance.messages.push_back({MessageRole::tool,Json{{"instructions",value}}.dump(),{},id});
        };
        append("v1","old");append("v2","current");append("v3","current");
        auto protected_copy=guidance;
        std::vector<std::size_t> pinned{5};
        bound_historical_file_reads(protected_copy,&pinned,nullptr,false,nullptr,true);
        require(protected_copy.messages.size()==8,"Protected guidance must survive");
        require(bound_historical_file_reads(guidance,nullptr,nullptr,false,nullptr,true)&&
                guidance.messages.size()==6&&guidance.messages[3].tool_call_id=="v1"&&
                guidance.messages.back().tool_call_id=="v3","Keep changed and latest repository guidance");
    }
    auto projected=source;
    std::vector<std::size_t> pins{0,1,trailing};
    RepeatedFileReadProjection repeats;
    require(bound_historical_file_reads(projected,&pins,&repeats)&&repeats.omitted_pairs==5&&repeats.feedback_observations==0,
            "Six identical active native read pairs must project to one and report five omissions");
    require(projected.messages.size()==6&&pins==std::vector<std::size_t>{0,2,5},
            "The first instructions must stay pinned and the current prompt and trailing message must remap around the note and dropped pairs");
    constexpr std::string_view note_prefix="Native model-history reference: ";
    constexpr std::string_view policy="native.repeated-file-reads.v1";
    const auto& note=projected.messages[1];
    require(note.role==MessageRole::system&&note.content.starts_with(note_prefix)&&note.content.size()<=1024&&
            std::count_if(projected.messages.begin(),projected.messages.end(),[&](const auto& message){
                return message.content.find(policy)!=std::string::npos;
            })==1,"The projection must add one compact model-only system note");
    const auto receipt=Json::parse(note.content.substr(note_prefix.size()));
    require(receipt.size()==3&&receipt.at("policy").get<std::string>()==policy&&receipt.at("current_omitted_pairs")==5&&
            receipt.at("guidance").is_string()&&note.content.find(path)==std::string::npos&&note.content.find(folder)==std::string::npos&&
            note.content.find("repeat-read-")==std::string::npos,"The note must report omitted pairs without copying source, IDs or paths");

    auto retained=projected;
    retained.messages.erase(retained.messages.begin()+1);
    auto expected=source;
    expected.messages={source.messages[0],source.messages[1],source.messages[last_pair],source.messages[last_pair+1],source.messages[trailing]};
    require(encode_agent_model_request(retained)==encode_agent_model_request(expected),
            "The latest assistant and result must retain exact content, arguments, matching IDs and request controls");
    const auto projected_bytes=encode_agent_model_request(projected);
    const auto projected_pins=pins;
    require(encode_agent_model_request(source)==source_bytes&&!bound_historical_file_reads(projected,&pins,&repeats)&&
            repeats.omitted_pairs==0&&repeats.feedback_observations==0&&encode_agent_model_request(projected)==projected_bytes&&pins==projected_pins,
            "The second projection must preserve exact bytes and remapped indices and report zero further omissions");

    ModelRequest two;
    two.messages.push_back({MessageRole::user,"Read the current source."});
    append_read(two,"first-read");
    append_read(two,"last-read");
    auto before_feedback=two;
    require(bound_historical_file_reads(before_feedback,nullptr,&repeats)&&repeats.omitted_pairs==1&&
            repeats.feedback_observations==0&&before_feedback.messages.back().content==observation.dump(),
            "A single duplicate must keep the existing projection without feedback");

    auto three=two;
    append_read(three,"third-read");
    auto feedback=three;
    require(bound_historical_file_reads(feedback,nullptr,&repeats)&&repeats.omitted_pairs==2&&repeats.feedback_observations==3,
            "Three consecutive identical reads must attach feedback to the next model request");
    auto feedback_result=Json::parse(feedback.messages.back().content);
    require(feedback_result.at("native_read_feedback").at("identical_observations")==3&&
            feedback_result.at("native_read_feedback").at("guidance").get<std::string>().starts_with("Use this file observation")&&
            feedback.messages.back().tool_call_id=="third-read"&&feedback.messages[feedback.messages.size()-2].tool_calls.front().id=="third-read",
            "Feedback must accompany the latest correlated tool result");
    ChatProviderConfig config{"https://fixture.example.invalid/v1/chat/completions","cantorserve-contract"};
    config.tools=Capability::supported;
    const auto wire=Json::parse(serialize_chat_request(config,feedback));
    const auto& wire_result=wire.at("messages").back();
    require(wire_result.at("role")=="tool"&&wire_result.at("tool_call_id")=="third-read"&&
            Json::parse(wire_result.at("content").get<std::string>())==feedback_result,
            "The Chat Completions body must carry the exact model-only feedback under the original call ID");
    feedback_result.erase("native_read_feedback");
    require(feedback_result==observation&&three.messages.back().content==observation.dump(),
            "The latest file data, native scope, and original tool result must stay exact");
    const auto feedback_bytes=encode_agent_model_request(feedback);
    require(!bound_historical_file_reads(feedback,nullptr,&repeats)&&repeats.feedback_observations==0&&
            encode_agent_model_request(feedback)==feedback_bytes,"A repeat projection must not add more feedback");

    auto excerpted=three;
    auto long_observation=observation;
    long_observation["content"]=std::string(20000,'x');
    for(auto& message:excerpted.messages)if(message.role==MessageRole::tool)message.content=long_observation.dump();
    require(bound_historical_file_reads(excerpted,nullptr,&repeats)&&repeats.feedback_observations==3,
            "Feedback must survive normal model-only bounds on the qualifying read");
    const auto excerpt=Json::parse(excerpted.messages.back().content);
    require(excerpt.at("historical_excerpt")==true&&excerpt.at("original_content_bytes")==20000&&
            excerpt.at("original_observation_sha256")==context_digest(long_observation.dump())&&
            excerpt.at("native_read_feedback").at("identical_observations")==3,
            "Feedback must leave excerpt provenance and the original observation digest intact");

    const auto unchanged=[&require](ModelRequest request,const char* message,std::vector<std::size_t> protected_indices={}){
        const auto original=encode_agent_model_request(request);
        const auto original_pins=protected_indices;
        RepeatedFileReadProjection projection{5,6};
        require(!bound_historical_file_reads(request,&protected_indices,&projection)&&projection.omitted_pairs==0&&
                projection.feedback_observations==0&&encode_agent_model_request(request)==original&&
                protected_indices==original_pins,message);
    };
    unchanged(two,"A protected read assistant must keep its full pair",{1});
    unchanged(two,"A protected read result must keep its full pair",{4});

    auto ranged=two;
    auto range_arguments=arguments;
    range_arguments["offset"]=1;
    range_arguments["limit"]=40;
    ranged.messages[1].tool_calls.front().arguments_json=ranged.messages[3].tool_calls.front().arguments_json=range_arguments.dump();
    unchanged(ranged,"A read with explicit range arguments must not be folded into a full read");
    auto paginated=two;
    auto page=observation;
    page.update(Json{{"offset",1},{"lines_read",40},{"next_offset",41},{"has_more",true},{"truncated",true}});
    paginated.messages[2].content=paginated.messages[4].content=page.dump();
    unchanged(paginated,"Offset and pagination metadata must preserve both read results");

    auto changed_args=two;
    changed_args.messages[3].tool_calls.front().arguments_json+=' ';
    unchanged(changed_args,"Differently encoded arguments cannot be merged");
    auto changed_result=two;
    changed_result.messages[4].content+=' ';
    unchanged(changed_result,"Differently encoded result bytes cannot be merged");
    for(const auto& [field,value]:std::array<std::pair<const char*,Json>,3>{{
        {"workspace_id",other_folder},{"folder_id",other_folder},{"workspace_revision",2}}}){
        auto scoped=two;
        auto different=observation;
        different[field]=value;
        scoped.messages[4].content=different.dump();
        if(std::string_view(field)=="folder_id"){
            auto other_arguments=arguments;
            other_arguments["folder_id"]=value;
            scoped.messages[3].tool_calls.front().arguments_json=other_arguments.dump();
        }
        unchanged(scoped,"Changing native workspace, folder or revision must preserve both exact observations");
    }

    auto other_read=two;
    other_read.messages[3].tool_calls.front().name="mcp_read_file";
    unchanged(other_read,"An unrelated remote read must not merge with the native read");
    auto separator=two;
    separator.messages.insert(separator.messages.begin()+3,{MessageRole::assistant,"An independent message breaks adjacency."});
    unchanged(separator,"An unrelated message must break the repeated read group");
    auto opaque=two;
    opaque.messages[1].provider_items_json=R"([{"opaque":"provider continuation"}])";
    unchanged(opaque,"Provider-specific assistant data must keep its exact pair");
    opaque=two;
    opaque.messages[4].provider_items_json=R"([{"opaque":"provider result"}])";
    unchanged(opaque,"Provider-specific result data must keep its exact pair");
    auto unmatched=two;
    unmatched.messages[4].tool_call_id="another-call";
    unchanged(unmatched,"Unmatched read results cannot be merged");

    auto historical=two;
    historical.messages.push_back({MessageRole::user,"Start a new turn."});
    unchanged(historical,"Reads before the latest user prompt must keep the existing historical projection behavior");
    auto separate_turns=two;
    separate_turns.messages.insert(separate_turns.messages.begin()+3,{MessageRole::user,"Continue in a separate user turn."});
    unchanged(separate_turns,"Identical read pairs cannot merge across user turns");
    auto canonical=two;
    canonical.canonical_window=parse_responses_canonical_window(R"([{"id":"cmp_read_fixture","type":"compaction","encrypted_content":"fixture"}])");
    unchanged(canonical,"A canonical provider window must bypass repeated read projection",{0});
}

void missing_path_feedback_contract(){
    using namespace agentflow;
    using Json=nlohmann::json;
    const auto require=[](bool ok,const char* why){if(!ok)throw std::runtime_error(why);};
    constexpr std::string_view workspace="vue-workspace";
    constexpr std::string_view folder="vue-source-folder";
    constexpr std::int64_t revision=3;
    constexpr std::string_view feedback="native_missing_path_feedback";
    const Json listing_arguments={{"path","packages/reactivity/src"},{"folder_id",folder}};
    const Json read_arguments={{"path","packages/reactivity/src/toValue.ts"},{"folder_id",folder}};
    const Json listing={{"entries",Json::array({Json{{"name","ref.ts"},{"kind","file"}},
                                                Json{{"name","toValueOr.ts"},{"kind","file"}}})},
                        {"truncated",false},{"workspace_id",workspace},{"folder_id",folder},{"workspace_revision",revision}};
    const Json failure={{"error",{{"code","file_error"},{"message","The workspace read could not be completed."}}}};
    const auto append=[](ModelRequest& request,const std::string& name,const std::string& id,const Json& args,const Json& result){
        request.messages.push_back({MessageRole::assistant,"",{{id,name,args.dump()}}});
        request.messages.push_back({MessageRole::tool,result.dump(),{},id});
    };
    auto source=ModelRequest{};
    source.messages.push_back({MessageRole::user,"Find the reactivity primitive before editing."});
    append(source,"list_files","complete-list",listing_arguments,listing);
    append(source,"read_file","failed-read",read_arguments,failure);

    auto projected=source;
    const auto source_bytes=encode_agent_model_request(source);
    require(add_native_missing_path_feedback(projected,workspace,revision),"A complete same-folder listing can guide the first failed read");
    auto result=Json::parse(projected.messages.back().content);
    const auto guidance=result.at(feedback).at("guidance").get<std::string>();
    require(guidance.find("did not include the requested name")!=std::string::npos&&guidance.find("does not exist")==std::string::npos,
            "Feedback must describe the prior observation without claiming current absence");
    result.erase(feedback);
    require(result==failure&&projected.messages.back().tool_call_id=="failed-read"&&projected.messages.size()==source.messages.size(),
            "Feedback must keep the error, correlation and message grouping exact");
    ChatProviderConfig config{"https://fixture.example.invalid/v1/chat/completions","cantorserve-contract"};
    config.tools=Capability::supported;
    const auto raw=serialize_chat_request(config,source),wire=serialize_chat_request(config,projected);
    require(wire.size()>raw.size()&&wire.size()-raw.size()<=400,"Feedback must have a bounded escaped cost");
    auto restored=projected;
    restored.messages.back().content=result.dump();
    require(encode_agent_model_request(restored)==source_bytes&&encode_agent_model_request(source)==source_bytes,
            "Only the projected tool result may change");
    const auto projected_bytes=encode_agent_model_request(projected);
    require(!add_native_missing_path_feedback(projected,workspace,revision)&&encode_agent_model_request(projected)==projected_bytes,
            "The same projected result must not receive duplicate feedback");

    const auto unchanged=[&](ModelRequest candidate,const char* reason,const std::vector<std::size_t>& protected_indices={}){
        const auto before=encode_agent_model_request(candidate);
        require(!add_native_missing_path_feedback(candidate,workspace,revision,protected_indices)&&encode_agent_model_request(candidate)==before,reason);
    };
    unchanged(source,"Protected listing results cannot justify feedback",{2});
    unchanged(source,"Protected read calls must keep their paired receipt exact",{3});
    auto old_turn=source;
    old_turn.messages.insert(old_turn.messages.begin()+3,{MessageRole::user,"Begin a new turn."});
    unchanged(old_turn,"Feedback must not use a listing from an earlier turn");
    auto routed_elsewhere=source;
    auto other_read=read_arguments;
    other_read["folder_id"]="elsewhere";
    routed_elsewhere.messages[3].tool_calls.front().arguments_json=other_read.dump();
    unchanged(routed_elsewhere,"A listing from another registered folder cannot establish an omission");
    auto stale_listing=source;
    auto stale_result=listing;
    stale_result["workspace_revision"]=revision-1;
    stale_listing.messages[2].content=stale_result.dump();
    unchanged(stale_listing,"A listing from an earlier membership revision is not current evidence");
    auto other_workspace=source;
    auto other_listing=listing;
    other_listing["workspace_id"]="elsewhere";
    other_workspace.messages[2].content=other_listing.dump();
    unchanged(other_workspace,"A listing from another workspace cannot justify read feedback");
    for(const auto truncated:{false,true}){
        auto newer=source;
        auto changed=listing;
        changed["truncated"]=truncated;
        if(!truncated)changed["entries"].push_back({{"name","toValue.ts"},{"kind","file"}});
        newer.messages.resize(3);
        append(newer,"list_files","newer-list",listing_arguments,changed);
        append(newer,"read_file","failed-read",read_arguments,failure);
        unchanged(newer,"A newer positive or incomplete same-parent listing supersedes the earlier omission");
    }
    auto opaque=source;
    opaque.messages[2].provider_items_json=R"([{"opaque":"provider result"}])";
    unchanged(opaque,"Provider-specific listing data must remain opaque");
    auto after_effect=source;
    after_effect.messages.resize(3);
    append(after_effect,"run_process","intervening-effect",Json::object(),Json{{"exit_code",0}});
    append(after_effect,"read_file","failed-read",read_arguments,failure);
    unchanged(after_effect,"An intervening process invalidates a listing as omission evidence");
}

void attached_folder_feedback_contract(){
    using namespace agentflow;
    using Json=nlohmann::json;
    const auto require=[](bool ok,const char* why){if(!ok)throw std::runtime_error(why);};
    const std::vector<WorkspaceToolFolder> folders{{"primary",""},{"attachment",""}};
    const auto arguments=[](std::string_view folder){return Json{{"path","src/file.ts"},{"folder_id",folder}}.dump();};
    const Json failure={{"error",{{"code","file_error"},{"message","The workspace read could not be completed."}}}};
    ModelRequest source;
    source.tools={{"read_file","Read a native file.","{}"},{"list_files","List a native directory.","{}"}};
    source.messages={{MessageRole::user,"Inspect the source."},
        {MessageRole::assistant,"",{{"read","read_file",arguments("attachment")},{"list","list_files",arguments("attachment")}}},
        {MessageRole::tool,failure.dump(),{},"read"},{MessageRole::tool,failure.dump(),{},"list"}};
    auto projected=source;
    require(add_native_attached_folder_feedback(projected,folders),"An attached read batch must receive one bounded recovery hint");
    auto result=Json::parse(projected.messages.back().content);
    require(result.at("native_attached_folder_feedback").at("guidance").get<std::string>().find("omit folder_id")!=std::string::npos&&
            projected.messages[2].content==failure.dump()&&projected.messages.back().tool_call_id=="list",
            "Keep the earlier batch result exact and attach feedback to the latest explicit attachment failure");
    const auto projected_bytes=encode_agent_model_request(projected);
    require(!add_native_attached_folder_feedback(projected,folders)&&encode_agent_model_request(projected)==projected_bytes,
            "A projection of the same batch must not add a second hint");
    result.erase("native_attached_folder_feedback");
    projected.messages.back().content=result.dump();
    require(encode_agent_model_request(projected)==encode_agent_model_request(source),"The projected note must be the only request change");

    const auto unchanged=[&](ModelRequest request,const char* why,const std::vector<std::size_t>& pins={}){
        const auto before=encode_agent_model_request(request);
        require(!add_native_attached_folder_feedback(request,folders,pins)&&encode_agent_model_request(request)==before,why);
    };
    unchanged(source,"Protected provider results cannot receive attached-folder guidance",{2,3});
    auto hidden=source;
    hidden.tools.clear();
    unchanged(hidden,"Only the owner-resolved native read catalogue can receive attached-folder feedback");
    for(const auto* selector:{"primary","foreign"}){
        auto unbound=source;
        for(auto& call:unbound.messages[1].tool_calls)call.arguments_json=arguments(selector);
        unchanged(unbound,"Only an explicit admitted attachment can receive attached-folder feedback");
    }
    auto denied=source;
    auto denial=failure;
    denial["error"]["code"]="access_denied";
    denied.messages[2].content=denied.messages[3].content=denial.dump();
    unchanged(denied,"Access denial must not prompt the model to try another folder");
}
}

void contract(){
    repeated_file_read_projection_contract();
    missing_path_feedback_contract();
    attached_folder_feedback_contract();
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
    {
        ModelRequest wait;
        wait.messages.push_back({MessageRole::user,"Check the job."});
        wait.messages.push_back({MessageRole::assistant,"",{{"wait","wait_process",R"({"job_id":"job"})"}}});
        Json result={{"operation_id","job"},{"exit_code",1},{"stdout",{{"encoding","utf-8"},{"data",std::string(43078,'x')}}}};
        Json envelope={{"job_id","job"},{"operation_id","job"},{"state","succeeded"},{"result",result}};
        wait.messages.push_back({MessageRole::tool,envelope.dump(),{},"wait"});
        auto other=wait;
        other.messages.back().content=Json{{"job_id","other"},{"operation_id","other"},{"result",result}}.dump();
        require(!bound_historical_file_reads(other),"Foreign job must not be projected");
        require(bound_historical_file_reads(wait),"Bound nested background command output");
        auto clipped=Json::parse(wait.messages.back().content);
        require(clipped["job_id"]=="job"&&clipped["state"]=="succeeded"&&
                clipped["result"]["exit_code"]==1&&clipped["result"]["historical_process_excerpt"]==true&&
                wait.messages.back().content.size()<12000,"Wait projection must preserve the envelope and exit code");
    }
    {
        ModelRequest history;
        history.messages.push_back({MessageRole::system,"Instructions"});
        history.messages.push_back({MessageRole::user,"Investigate"});
        auto pair=[&](std::string id,std::string name,std::string result){
            history.messages.push_back({MessageRole::assistant,"",{{id,name,"{}"}}});
            history.messages.push_back({MessageRole::tool,result,{},id});
        };
        pair("protected","list_files",R"({"entries":[]})");
        pair("failure","read_file",R"({"error":"missing"})");
        pair("effect","run_process",R"({"exit_code":1})");
        for(int i=0;i<30;++i)pair("scan"+std::to_string(i),"search_files",R"({"matches":[]})");
        history.messages[66].tool_calls[0].arguments_json=R"({"path":"src","query":"sample","unexpected":"omit_me"})";
        auto narrated=history;
        narrated.messages[8].content="Inspecting the source.";
        std::vector<std::size_t> anchors{2,3};
        require(bound_historical_file_reads(narrated,&anchors,nullptr,false,nullptr,true)&&
                narrated.messages.size()==19&&narrated.messages[8].content=="Inspecting the source."&&
                narrated.messages[8].tool_calls.empty()&&narrated.messages[10].tool_call_id=="scan25"&&
                history.messages[8].tool_calls.size()==1,"Preserve narrated progress while retiring closed inspection pairs");
        auto verbose=history;
        for(int i=0;i<25;++i)verbose.messages[8+2*i].content="note"+std::to_string(i)+" "+std::string(850,'x');
        const auto original_verbose=verbose;
        require(bound_historical_file_reads(verbose,nullptr,nullptr,false,nullptr,true),"Compact verbose progress");
        std::size_t notes=0;
        for(const auto& item:verbose.messages)if(item.content.starts_with("note")){
            ++notes;
            require(item.tool_calls.empty()&&item.content.size()>850,"Retain only whole progress notes");
        }
        require(notes==4&&original_verbose.messages[8].content.starts_with("note0 ")&&
                verbose.messages[verbose.messages.size()-11].content.starts_with("note24 "),
                "Bound older free-form narration without losing the newest observation");
        auto evidence=history;
        for(int i=0;i<24;++i)
            evidence.messages[9+i*2].content=Json{{"matches",Json::array({Json{{"path","src/a"},{"line",i+1},{"text","untrusted match"},{"extra","private"}}})}}.dump();
        auto edited=evidence;
        edited.messages[56].tool_calls.front().name="edit_file";
        require(bound_historical_file_reads(edited,nullptr,nullptr,false,nullptr,true)&&
                edited.messages.back().content.find("untrusted match")==std::string::npos,
                "Do not carry stale search excerpts across a change");
        require(bound_historical_file_reads(evidence,nullptr,nullptr,false,nullptr,true),"Project historical matches");
        const auto hits=Json::parse(evidence.messages.back().content).at("native_progress_feedback").at("earlier_search_hits");
        require(hits.size()==6&&hits.at(0).at("line")==24&&!hits.at(0).contains("extra")&&
                evidence.messages.front().content.find("untrusted match")==std::string::npos,
                "Keep bounded untrusted match references outside instructions");
        auto scanning=history;
        scanning.tools={{"read_file","read","{}"},{"search_files","search","{}"},{"run_process","execute","{}"}};
        {
            ModelRequest exploring;
            exploring.tools=scanning.tools;
            exploring.tools.push_back({"list_files","list","{}"});
            exploring.messages={{MessageRole::user,"inspect"}};
            const auto scan=[&](std::string id,std::string name,std::string args,std::string result){
                exploring.messages.push_back({MessageRole::assistant,"",{{id,name,args}}});
                exploring.messages.push_back({MessageRole::tool,result,{},id});
            };
            scan("first","search_files",R"({"query":"alpha"})",R"({"matches":[]})");
            scan("second","search_files",R"({"query":"beta"})",R"({"matches":[]})");
            scan("third","list_files",R"({"path":"lib"})",R"({"entries":[{"name":"sub"}]})");
            require(!pause_repeated_discovery(exploring)&&exploring.tools.size()==4,
                    "Two search misses and a directory listing must allow further navigation");
            scan("fourth","list_files",R"({"path":"lib/sub"})",R"({"entries":[]})");
            scan("fifth","search_files",R"({"query":"alpha"})",R"({"matches":[{"path":"src","line":1}]})");
            require(!pause_repeated_discovery(exploring),"Changed results are progress across a longer chain");
            scan("sixth","search_files",R"({"query":"beta"})",R"({"matches":[]})");
            require(pause_repeated_discovery(exploring)&&exploring.tools.size()==2,
                    "An identical action and result still break an interleaved scan loop");
        }
        {
            ModelRequest duplicate;
            duplicate.tools=scanning.tools;
            duplicate.messages={{MessageRole::user,"inspect"}};
            for(const auto id:{"one","two"}){
                duplicate.messages.push_back({MessageRole::assistant,"",{{id,"search_files",R"({"query":"abc"})"}}});
                duplicate.messages.push_back({MessageRole::tool,R"({"matches":[{"path":"source","line":42}]})",{},id});
            }
            auto changed=duplicate;
            changed.messages.back().content=R"({"matches":[{"path":"source","line":43}]})";
            require(!pause_repeated_discovery(changed),"A changed result is not an identical search");
            changed=duplicate;
            changed.messages.back().content=changed.messages[2].content=R"({"error":"failed"})";
            require(!pause_repeated_discovery(changed),"Errors are not positive matches");
            require(pause_repeated_discovery(duplicate)&&duplicate.tools.size()==2&&
                    duplicate.tools.front().name=="read_file","Pause after the same search returns identical matches twice");
        }
        auto annotated=scanning;
        annotated.tools.front().input_schema_json=R"({"properties":{"path":{"type":"string"}},"required":["path"]})";
        annotated.tools[1].input_schema_json=R"({"properties":{}})";
        require(offer_inspection_findings(annotated)&&annotated.tools.back().input_schema_json=="{}"&&
                Json::parse(annotated.tools.front().input_schema_json).at("required")==Json::array({"path"})&&
                Json::parse(annotated.tools.front().input_schema_json).at("properties").contains("previous_finding"),
                "Observations are optional and only available on inspections");
        ModelCompletion ordinary;ordinary.finish_reason="tool_calls";
        ordinary.tool_calls={{"normal","read_file",R"({"path":"plain"})"}};
        collect_inspection_findings(ordinary);
        require(ordinary.content.empty()&&ordinary.tool_calls.front().arguments_json==R"({"path":"plain"})",
                "Unannotated reads remain unchanged");
        ModelCompletion observation;
        observation.finish_reason="tool_calls";
        observation.tool_calls={{"r","read_file",R"({"path":"src/a","previous_finding":"Found the entry point."})"},
                                {"e","edit_file",R"({"previous_finding":"not adapter metadata"})"}};
        collect_inspection_findings(observation);
        require(observation.content=="Observation: Found the entry point."&&
                observation.tool_calls.front().arguments_json==R"({"path":"src/a"})"&&
                observation.tool_calls.back().arguments_json==R"({"previous_finding":"not adapter metadata"})",
                "Keep model observations separate from executable arguments");
        auto mixed=scanning;
        for(int i=0;i<10;++i){
            auto& call=mixed.messages[48+2*i].tool_calls.front();
            if(i%2){
                call.name="read_file";
                call.arguments_json=R"({"path":"source","offset":1})";
                mixed.messages[49+2*i].content=R"({"path":"source","content":"text"})";
            }else call.arguments_json=Json{{"query",std::to_string(i)}}.dump();
        }
        auto interleaved=mixed;
        for(int i=0;i<10;i+=2){
            interleaved.messages[48+2*i].tool_calls.front().name="run_process";
            interleaved.messages[49+2*i].content=R"({"exit_code":0})";
        }
        auto boundary=interleaved;
        auto refreshed=interleaved;
        refreshed.messages.erase(refreshed.messages.begin()+48,refreshed.messages.end());
        for(int i=0;i<7;++i){
            const auto id="refresh"+std::to_string(i);
            const bool command=i==4||i==5;
            refreshed.messages.push_back({MessageRole::assistant,"",{{id,command?"run_process":"search_files",
                command?R"({"profile":"build"})":R"({"query":"x"})"}}});
            refreshed.messages.push_back({MessageRole::tool,command?R"({"exit_code":0})":R"({"matches":[]})",{},id});
        }
        require(!pause_repeated_discovery(refreshed),"A single post-command search is not an alternating loop");
        boundary.messages[60].tool_calls.front().name="edit_file";
        require(!pause_repeated_discovery(boundary),"Never count inspections across edits");
        require(pause_repeated_discovery(interleaved)&&interleaved.tools.size()==1&&
                interleaved.messages[65].content==R"({"exit_code":0})","Preserve commands while breaking interleaved rereads");
        auto clipped=mixed;
        clipped.messages.resize(2);
        clipped.tools.push_back({"read_repository_instructions","guidance","{}"});
        clipped.tools.push_back({"inspect_plan","plan","{}"});
        clipped.tools.push_back({"edit_file","edit","{}"});
        auto with_creation=clipped;
        with_creation.tools.push_back({"create_file","create","{}"});
        require(pause_repeated_discovery(with_creation,12)&&with_creation.tools.size()==3&&
                with_creation.tools.back().name=="create_file",
                "A discovery pause keeps an admitted single-file creation tool");
        ModelCompletion inspection;
        inspection.tool_calls={{"a","read_file","{}"},{"b","search_files","{}"}};
        require(inspection_only_round(inspection)&&!pause_repeated_discovery(clipped,11)&&
                pause_repeated_discovery(clipped,12)&&clipped.tools.size()==2&&clipped.tools.front().name=="run_process"&&clipped.tools.back().name=="edit_file",
                "Worker inspection checkpoint survives history pruning");
        inspection.tool_calls.push_back({"c","run_process","{}"});
        require(!inspection_only_round(inspection)&&!inspection_only_round(ModelCompletion{}),
                "A command or final response resets the inspection counter");
        auto pages=mixed;
        for(int i=1;i<10;i+=2)
            pages.messages[48+2*i].tool_calls.front().arguments_json=Json{{"path","source"},{"offset",i}}.dump();
        require(bound_historical_file_reads(pages,nullptr,nullptr,false,nullptr,true)&&!pause_repeated_discovery(pages),
                "Paging forward through a file is progress");
        require(bound_historical_file_reads(mixed,nullptr,nullptr,false,nullptr,true)&&pause_repeated_discovery(mixed)&&
                mixed.tools.size()==1&&mixed.tools.front().name=="run_process",
                "Alternating search and duplicate reads are recognized after history compaction");
        auto incomplete=scanning;incomplete.messages.pop_back();
        require(!pause_repeated_discovery(incomplete),"Do not alter an incomplete batch");
        auto focused=scanning;focused.messages[66].tool_calls.front().name="read_file";
        require(!pause_repeated_discovery(focused),"Targeted reads restore normal search");
        require(pause_repeated_discovery(scanning)&&scanning.tools.size()==2&&scanning.tools.front().name=="read_file"&&
                scanning.tools.back().name=="run_process","Break a scan-only loop for one response");
        const auto before=history;
        std::vector<std::size_t> pinned{2,3};
        require(bound_historical_file_reads(history,&pinned,nullptr,false,nullptr,true)&&
                history.messages.size()==18&&history.messages[3].tool_call_id=="protected"&&
                history.messages[5].tool_call_id=="failure"&&history.messages[7].tool_call_id=="effect"&&
                history.messages[9].tool_call_id=="scan25"&&history.messages.back().tool_call_id=="scan29"&&
                Json::parse(history.messages.back().content).at("native_progress_feedback").at("consecutive_inspection_turns")==30&&
                history.messages.front().content.find("archived")!=std::string::npos&&before.messages.size()==68,
                "Bound active inspections without losing protected, failed or effectful calls");
        const auto trail=Json::parse(history.messages.back().content).at("native_progress_feedback").at("recent_inspection_requests_newest_first");
        require(trail.size()==1&&trail[0].at("query")=="sample"&&!trail[0].contains("unexpected")&&
                history.messages[0].content.find("sample")==std::string::npos,"Inspection trail stays bounded and outside trusted instructions");
        require(!bound_historical_file_reads(history,&pinned,nullptr,false,nullptr,true),
                "An already bounded inspection window must remain stable");
    }
    {
        ModelCompletion blank;
        blank.finish_reason="stop";blank.content=" \n";
        require(blank_model_stop(blank),"Whitespace cannot complete a coding task");
        ModelRequest coding;
        coding.tools={{"read_file","read","{}"},{"run_process","execute","{}"}};
        auto inspected=blank;inspected.finish_reason="tool_calls";
        inspected.tool_calls={{"r","read_file","{}"}};
        for(auto text:{"Let me inspect the parser implementation.","I will check if you approve.",
                       "All tests passed.","\xe6\xb5\x8b\xe8\xaf\x95\xe9\x80\x9a\xe8\xbf\x87","The file contains two definitions."}){
            auto draft=blank;draft.content=text;
            InspectionReview review;
            for(unsigned n=0;n<11;++n)
                require(!review.observe(coding,inspected),"No inspection may be replayed");
            require(!review.observe(coding,draft),"Keep short inspections within their original request budget");
            require(!review.observe(coding,inspected)&&review.observe(coding,draft)&&!review.observe(coding,draft),
                    "Use only observed actions to request one check, regardless of language or wording");
            InspectionReview executed;
            auto command=inspected;command.tool_calls[0].name="run_process";
            require(!executed.observe(coding,command),"Do not replay commands");
            for(unsigned n=0;n<12;++n)executed.observe(coding,inspected);
            require(!executed.observe(coding,draft),"Never infer inspection-only work after a command");
            InspectionReview readonly;
            auto limited=coding;limited.tools.pop_back();
            for(unsigned n=0;n<12;++n)readonly.observe(limited,inspected);
            require(!readonly.observe(limited,draft),
                    "Do not add a review to a read-only tool catalogue");
            auto refusal=draft;refusal.refusal="declined";
            require(!readonly.observe(coding,refusal)&&!readonly.observe(coding,blank),
                    "A refusal or blank reply is not a draft for review");
        }
        unsigned failures=0;
        require(recover_incomplete_reply(blank,failures)&&recover_incomplete_reply(blank,failures)&&
                !recover_incomplete_reply(blank,failures)&&failures==2,"Bound empty reply retries");
        auto valid=blank;valid.finish_reason="tool_calls";valid.tool_calls={{"r","read_file","{}"}};
        require(!recover_incomplete_reply(valid,failures)&&failures==0,"Never repeat a proposed action");
        auto cut=blank;cut.finish_reason="length";
        require(recover_incomplete_reply(cut,failures)&&!recover_incomplete_reply(cut,failures)&&
                recover_incomplete_reply(blank,failures)&&!recover_incomplete_reply(blank,failures),
                "Truncation and blank stops share a bounded sequence");
        blank.refusal="no";require(!blank_model_stop(blank),"Preserve refusal");
        blank.refusal.clear();blank.provider_items_json="[{}]";
        require(!blank_model_stop(blank),"Preserve opaque continuation");
        blank.provider_items_json="[]";blank.tool_calls={{"x","search_files","{}"}};
        require(!blank_model_stop(blank),"Never retry an action");
        blank.finish_reason="tool_calls";
        DiscoveryHistory history;
        history.observe(blank);history.observe(blank);
        require(!history.paused(),"Allow a second search");
        blank.tool_calls.front().name="read_file";history.observe(blank);
        blank.tool_calls.front().name="search_files";history.observe(blank);
        require(history.paused(),"Detect recurrence across focused reads");
        auto two=history,waiting=history;
        blank.tool_calls.front().name="run_process";history.observe(blank);
        require(!history.paused(),"Execution invalidates the trail");
        blank.tool_calls.front().name="read_file";two.observe(blank);
        require(two.paused(),"Do not immediately return to discovery");
        auto focused=blank;
        focused.tool_calls.front()={"focus","read_file",R"({"path":"src/file","offset":50,"limit":10})"};
        waiting.observe(focused);
        require(waiting.paused(),"A proposed read alone does not prove progress");
        const auto result=R"({"path":"src/file","offset":50,"lines_read":2,"next_offset":52,"content":"a\nb"})";
        waiting.delivered_page("unrelated",result);
        require(waiting.paused(),"Ignore unpaired page data");
        auto fresh=waiting;
        waiting.delivered_page("focus",R"({"error":{"code":"file_error"}})");
        require(waiting.paused(),"An unsuccessful read cannot restore discovery early");
        fresh.delivered_page("focus",result);
        require(!fresh.paused(),"An actual fresh page restores discovery before the next model request");
        two.observe(blank);require(!two.paused(),"Restore broad search");
        DiscoveryHistory pages;
        auto page=[&](unsigned offset){
            blank.tool_calls.front().arguments_json=Json{{"path","src/file"},{"offset",offset},{"limit",100}}.dump();
            pages.observe(blank);
        };
        page(1);page(101);page(201);
        require(!pages.pivot(),"Do not interrupt sequential paging");
        page(10);
        require(!pages.pivot(),"Allow one overlapping read");
        page(110);
        require(pages.pivot(),"Recognize shifted reads of earlier ranges");
        page(301);
        require(!pages.pivot(),"Restore direct reads after one response");
        page(301);blank.tool_calls.front().name="run_process";pages.observe(blank);
        blank.tool_calls.front().name="read_file";page(301);page(301);
        require(!pages.pivot(),"Do not count reads across execution");
        pages=DiscoveryHistory{};
        for(unsigned start:{1u,11u,21u}){
            auto& call=blank.tool_calls.front();
            call.id="page-"+std::to_string(start);
            page(start);
            pages.delivered_page(call.id,Json{{"model_read_page",true},{"path","src/file"},
                {"offset",start},{"lines_read",10},{"next_offset",start+10}}.dump());
        }
        require(!pages.pivot(),"Following delivered offsets must retain read_file even for short pages");
        pages=DiscoveryHistory{};
        for(unsigned start:{1u,301u}){
            auto& call=blank.tool_calls.front();
            call.id="blocked-"+std::to_string(start);
            page(start);
            pages.delivered_page(call.id,Json{{"error",{{"code","repository_instructions_required"}}}}.dump());
            call.id="actual-"+std::to_string(start);
            page(start+5);
        }
        require(!pages.pivot(),"Blocked reads must not force a pivot when the file becomes readable");
        page(6);page(306);
        require(pages.pivot(),"Successful overlapping reads must still count after a blocked read");
        ModelCompletion truncated;
        truncated.finish_reason="length";
        require(retry_truncated_turn(truncated,false)&&!retry_truncated_turn(truncated,true),
                "Truncation recovery must be bounded");
        truncated.tool_calls.push_back({"partial","edit_file","{"});
        require(!retry_truncated_turn(truncated,false),"A partial action cannot be retried");
        bool spent=true;
        rearm_after_complete_turn(truncated,spent);
        require(spent,"A partial tool proposal cannot reset the retry allowance");
        ModelCompletion complete;
        complete.finish_reason="tool_calls";
        complete.tool_calls.push_back({"call","read_file","{}"});
        rearm_after_complete_turn(complete,spent);
        truncated.tool_calls.clear();
        require(retry_truncated_turn(truncated,spent),"A later independent truncation has its own retry");
        truncated.refusal="declined";
        require(!retry_truncated_turn(truncated,false),"Never retry refusal");
        truncated.refusal.clear();truncated.provider_items_json="[{}]";
        require(!retry_truncated_turn(truncated,false),"Keep opaque provider continuations intact");
    }
    auto limited=source;
    require(bound_historical_file_reads(limited,nullptr,nullptr,false,nullptr,true)&&
            limited.messages[position].content.size()<request.messages[position].content.size()&&
            Json::parse(limited.messages[position].content).at("entries").size()>0&&
            Json::parse(limited.messages[position].content).at("guidance").get<std::string>().size()<80&&
            encode_agent_model_request(source)==original,
            "Limited coding history must show a smaller nonempty excerpt without mutating the journal");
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

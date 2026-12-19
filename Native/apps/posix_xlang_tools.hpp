#pragma once
#include "../src/posix_workspace_files.hpp"
#include "agentflow/agent_callable_tool_host.hpp"
#include "agentflow/agent_worker.hpp"
#include "agentflow/json_schema.hpp"
#include "agentflow/mcp_wire.hpp"
#include "agentflow/permission_waiter.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/xlang_python.hpp"
#include "agentflow/xlang_python_config.hpp"
#include <nlohmann/json.hpp>
#include <algorithm>
#include <condition_variable>
#include <filesystem>
#include <map>
#include <thread>

namespace agentflow {
// Only a launcher-supplied catalogue grants authority. A prompt, saved
// transcript or imported database cannot register a module.
struct XlangSourceChanged:std::runtime_error {using std::runtime_error::runtime_error;};
class PosixXlangTools {
    using Json=nlohmann::json;
    using Clock=std::chrono::steady_clock;
    using Files=PosixWorkspaceFiles;
    std::unique_ptr<Files> root_;
    struct Entry {
        XlangPythonToolDefinition tool;
        WorkspaceSnapshot source;
        XlangPythonCallable callable;
    };
    std::map<std::string,Entry> tools_;
    void verify(const Entry& entry,std::stop_token cancel)const{
        WorkspaceSnapshot actual;
        try{actual=root_->snapshot_file(entry.source.path,cancel);}
        catch(...){
            if(cancel.stop_requested())throw;
            throw XlangSourceChanged("Trusted xlang3 source unavailable");
        }
        if(actual.workspace_id!=entry.source.workspace_id||actual.file_id!=entry.source.file_id||
           actual.content_sha256!=entry.source.content_sha256)
            throw XlangSourceChanged("Trusted xlang3 source changed since startup");
    }
public:
    explicit PosixXlangTools(const std::map<std::string,std::string>& options){
        if(!options.contains("--python-tools-config"))return;
        namespace fs=std::filesystem;
        const auto workspace=fs::canonical(options.at("--workspace"));
        const auto outside=[&](const fs::path& path){
            const auto relative=path.lexically_relative(workspace);
            if(relative.empty()||*relative.begin()!="..")
                throw std::invalid_argument("Trusted xlang3 files must be outside the editable workspace");
        };
        const auto config=fs::canonical(options.at("--python-tools-config"));
        outside(config);
        Files parent(config.parent_path().string());
        const auto catalog=parse_xlang_python_tool_config(parent.snapshot_file(config.filename().string()).content);
        const auto code=fs::canonical(catalog.code_root);
        outside(code);
        root_=std::make_unique<Files>(code.string());
        const auto modules=fs::canonical(options.at("--modules"));
        const auto library=fs::canonical(options.at("--stdlib"));
        outside(modules);outside(library);
        for(const auto& tool:catalog.tools){
            if(tool.execution!="worker"||tool.name.size()>58||tool.name.find('.')!=std::string::npos||
               tool.input_schema_json.size()>65536)
                throw std::invalid_argument("Expected a worker tool with a provider-safe name and schema");
            auto path=tool.module;
            std::replace(path.begin(),path.end(),'.','/');
            const auto first=path.substr(0,path.find('/'));
            for(const auto& runtime:{modules,library})
                if(fs::exists(runtime/first)||fs::exists(runtime/(first+".py")))
                    throw std::invalid_argument("Tool module collides with a runtime import");
            auto source=root_->snapshot_file(path+".py");
            source.content.clear();
            tools_.emplace(tool.name,Entry{tool,std::move(source),
                XlangPythonCallable(modules.string(),library.string(),code.string(),tool.module,tool.function)});
        }
    }
    std::string select(std::string_view prompt,bool allowed)const{
        if(!prompt.starts_with("@xlang:"))return {};
        prompt.remove_prefix(7);
        const auto end=prompt.find_first_of(" \t\r\n");
        const std::string key(prompt.substr(0,end));
        if(!allowed||!tools_.contains(key)||end==prompt.npos||
           prompt.find_first_not_of(" \t\r\n",end)==prompt.npos)
            throw std::invalid_argument("Select a configured xlang3 worker and enter a permitted task");
        return key;
    }
    ModelToolDefinition definition(const std::string& key)const{
        const auto& tool=tools_.at(key).tool;
        return {"xlang_"+key,tool.description,tool.input_schema_json};
    }
    Json invoke(PersistenceService& store,const std::string& workspace,const std::string& operation,
                const std::string& run,const ModelToolCall& call,std::int64_t expiry,
                Clock::time_point deadline,std::stop_token cancel,const InstructionPrecondition& guidance)const{
        if(!call.name.starts_with("xlang_")||!tools_.contains(call.name.substr(6)))
            throw std::invalid_argument("Unregistered xlang3 worker");
        const auto& entry=tools_.at(call.name.substr(6));
        const auto& tool=entry.tool;
        if(call.arguments_json.size()>65536)throw std::invalid_argument("Worker input exceeds limits");
        const auto text=mcp_compact_object(call.arguments_json);
        JsonSchema(tool.input_schema_json).validate_object(text);
        guidance.validate();
        verify(entry,cancel);
        Json proposal{{"alias",call.name},{"module",tool.module},{"function",tool.function},
            {"execution","worker"},{"source_sha256",entry.source.content_sha256},
            {"code_root",root_->root_path()},{"arguments",Json::parse(text)}};
        if(!guidance.metadata_json.empty())proposal["repository_guidance"]=Json::parse(guidance.metadata_json);
        PermissionWaiter(store).acquire(operation,{run,workspace,"xlang3_tool",proposal.dump(),{}},expiry,cancel);
        WorkerEffect effect;
        Json result;
        const auto finish=[&](OperationState state,const Json& outcome){
            try{store.finish_operation(operation,state,outcome.dump()).get();}
            catch(...){throw AgentCallableOutcomeUnrecorded("Worker outcome could not be recorded");}
        };
        try{
            if(guidance.verify)guidance.verify(cancel);
            verify(entry,cancel);
            if(guidance.before_effect)guidance.before_effect(operation,cancel);
            std::stop_source stop;
            std::stop_callback relay(cancel,[&]{stop.request_stop();});
            std::mutex mutex;
            std::condition_variable_any wake;
            std::jthread timer([&](std::stop_token done){
                std::unique_lock lock(mutex);
                wake.wait_until(lock,done,deadline,[]{return false;});
                if(!done.stop_requested())stop.request_stop();
            });
            if(stop.stop_requested()||Clock::now()>=deadline)throw PermissionCancelled("Worker stopped before dispatch");
            const auto output=entry.callable.invoke_json_worker(text,stop.get_token(),&effect);
            result={{"operation_id",operation},{"independently_verified",false}};
            if(output.size()<=16384)result["untrusted_result"]=Json::parse(output);
            else result["result_omitted"]="exceeds_model_limit";
        }catch(...){
            finish(effect.dispatched?OperationState::uncertain:OperationState::failed,
                {{"reason",effect.dispatched?"trusted_callable_effect_uncertain":"trusted_callable_not_dispatched"},
                 {"operation_id",operation},{"worker_group_retired",effect.group_retired}});
            if(effect.dispatched)throw AgentCallableEffectUncertain("Worker may have produced an effect");
            throw;
        }
        finish(OperationState::succeeded,result);
        return result;
    }
};
}

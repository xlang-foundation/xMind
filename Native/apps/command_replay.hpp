#pragma once
#include "agentflow/model_provider.hpp"
#include "nlohmann/json.hpp"

namespace agentflow {
// One run only. Compare literal argv or validation profiles, never shell
// strings or output. A failed command stays failed across inspection tools.
class CommandReplay {
    using Json=nlohmann::json;
    Json prior_;
    std::string operation_, tool_;
    int exit_=0;
    bool warned_=false;
public:
    bool repeated() const {return warned_;}
    int previous_exit_code() const {return exit_;}
    template<class Dispatch,class Notice>
    Json invoke(const ModelToolCall& call,bool single,Dispatch dispatch,Notice notice){
        const bool command=call.name=="run_command", validation=call.name=="run_validation";
        if(exit_!=0 && (call.name=="read_command_output" || call.name=="read_file" ||
                        call.name=="list_files" || call.name=="search_files"))
            return dispatch();
        auto args=command || validation ? Json::parse(call.arguments_json,nullptr,false) : Json{};
        if(!operation_.empty() && (single || exit_!=0) && call.name==tool_ && args==prior_){
            notice(operation_,warned_);
            warned_=true;
            return {{"skipped","duplicate_command"},{"executed",false},
                    {"previous_operation_id",operation_},{"previous_exit_code",exit_},
                    {"message",exit_==0 ?
                        "The identical command already succeeded. Use its previous output. Report the result or continue with a different step." :
                        "The identical command failed. Inspect its earlier output and fix the cause before retrying, or report the failure."}};
        }
        operation_.clear();warned_=false;exit_=0;
        Json result=dispatch();
        const bool valid=args.is_object() && (
            (command && args.size()==2 && args.contains("arguments") && args["arguments"].is_array() &&
             args.contains("executable") && args["executable"].is_string()) ||
            (validation && args.size()==1 && args.contains("profile_id") && args["profile_id"].is_string()));
        if(valid && result.is_object() && !result.contains("error") && result.contains("exit_code") &&
           result.at("exit_code").is_number_integer() && result.at("exit_code")>=0 && result.at("exit_code")<=255 &&
           result.contains("termination") && result.at("termination")=="exited" &&
           result.contains("process_tree_retired") && result.at("process_tree_retired")==true &&
           result.contains("operation_id") && result.at("operation_id").is_string() && !result.at("operation_id").get_ref<const std::string&>().empty() &&
           (result.at("exit_code")!=0 || (single && command))){
            prior_=std::move(args);
            tool_=call.name;
            exit_=result.at("exit_code").get<int>();
            operation_=result.at("operation_id").get<std::string>();
        }
        return result;
    }
};
}

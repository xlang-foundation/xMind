#pragma once
#include "agentflow/model_provider.hpp"
#include "nlohmann/json.hpp"

namespace agentflow {
// Scope this guard to one run. Compare decoded literal argv, never shell
// strings or output. A deliberate multi-step batch keeps its normal policy.
class CommandReplay {
    using Json=nlohmann::json;
    Json prior_;
    std::string operation_;
    bool warned_=false;
public:
    bool repeated() const {return warned_;}
    template<class Dispatch,class Notice>
    Json invoke(const ModelToolCall& call,bool single,Dispatch dispatch,Notice notice){
        auto args=single && call.name=="run_command" ?
            Json::parse(call.arguments_json,nullptr,false) : Json{};
        if(!operation_.empty() && args==prior_){
            notice(operation_,warned_);
            warned_=true;
            return {{"skipped","duplicate_command"},{"executed",false},
                    {"previous_operation_id",operation_},{"previous_exit_code",0},
                    {"message","The identical command already succeeded. Use its previous output. Report the result or continue with a different step."}};
        }
        operation_.clear();warned_=false;
        Json result=dispatch();
        if(args.is_object() && args.size()==2 && args.contains("arguments") && args["arguments"].is_array() &&
           args.contains("executable") && args["executable"].is_string() &&
           result.is_object() && !result.contains("error") && result.contains("exit_code") &&
           result.at("exit_code").is_number_integer() && result.at("exit_code")==0 &&
           result.contains("termination") && result.at("termination")=="exited" &&
           result.contains("process_tree_retired") && result.at("process_tree_retired")==true &&
           result.contains("operation_id") && result.at("operation_id").is_string()){
            prior_=std::move(args);
            operation_=result.at("operation_id").get<std::string>();
        }
        return result;
    }
};
}

#pragma once
#include "agentflow/model_provider.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <string_view>

namespace agentflow {
// A public progress note for one run. It grants no authority and never
// schedules actions. Keep arbitrary model text out of events and instructions.
class WorkPlan {
    using Json=nlohmann::json;
    Json current_;
    bool can_update_=true;
    unsigned revision_=0;
    bool correcting_=false;
    static const Json& phases(){
        static const Json names=Json::array({"inspect","design","edit","build","test","debug","run","browser","review","report"});
        return names;
    }
public:
    static bool valid_steps(const Json& data){
        if(!data.is_object()||!data.contains("steps")||!data.contains("current")||
           !data["steps"].is_array()||!data["current"].is_number_unsigned())return false;
        const auto& steps=data["steps"];
        const auto index=data["current"].get<std::uint64_t>();
        if(steps.size()<2||steps.size()>8||!index||index>steps.size())return false;
        return std::ranges::all_of(steps,[](const auto& step){
            return step.is_string()&&std::find(phases().begin(),phases().end(),step)!=phases().end();
        });
    }
    static std::string summary(const Json& data,unsigned& seen){
        if(!valid_steps(data)||!data.contains("revision")||!data["revision"].is_number_unsigned())return {};
        const auto revision=data["revision"].get<std::uint64_t>();
        if(revision<=seen||revision>8)return {};
        seen=static_cast<unsigned>(revision);
        const auto& steps=data["steps"];
        std::string line="Work plan · intent only · "+data["current"].dump()+" of "+std::to_string(steps.size());
        for(std::size_t i=0;i<steps.size();++i){
            const auto& step=steps[i].get_ref<const std::string&>();
            line+=" · "+(i+1==data["current"]?"["+step+"]":step);
        }
        return line;
    }
    bool pending(bool required)const{return required&&!revision_;}
    void offer(ModelRequest& request,bool required=false)const{
        const bool first=pending(required);
        const auto available=[&](std::string_view name){
            return std::ranges::any_of(request.tools,[&](const auto& tool){return tool.name==name;});
        };
        if(request.messages.empty()||request.messages.front().role!=MessageRole::system||
           request.answer_only||request.recovery_read||!request.unfinished_file.empty()||
           (!first&&(!available("run_command")||!available("read_file")||!available("edit_file")))){
            if(first)throw ModelProtocolError("Work plan unavailable in this context");
            return;
        }
        if(first){
            request.tools.clear();
            if(!can_update_)throw ModelProtocolError("Invalid work plan");
        }
        if(revision_)request.messages.front().content+=" Current work plan (intent only, not evidence): "+current_.dump()+".";
        // Require another tool observation before a revision. Do not let
        // progress notes consume every remaining model call.
        if(!can_update_||revision_>=8)return;
        static const ModelToolDefinition tool{"update_plan",
            "Publish the ordered phases of a multi-step coding task in Activity. Use before work when asked for a plan. "
            "Set current to the 1-based phase to work on next. Revise after observations. This does not execute anything.",
            Json{{"type","object"},{"additionalProperties",false},{"required",{"steps","current"}},
                {"properties",{{"steps",{{"type","array"},{"minItems",2},{"maxItems",8},
                    {"items",{{"type","string"},{"enum",phases()}}}}},
                    {"current",{{"type","integer"},{"minimum",1},{"maximum",8}}}}}}.dump()};
        request.tools.push_back(tool);
        if(first){
            request.messages.front().content+=" Publish a short work plan before doing any task work. Only update_plan is available now. "
                "Choose only the relevant phases, usually two or three, and set current to 1. Never copy the entire list of choices. "
                "Omit changes, builds or tests unless the task needs them. Wait for the result before continuing.";
            if(correcting_)request.messages.front().content+=" Repair the rejected plan with two or three permitted phases.";
        }
    }
    void observed(){can_update_=true;correcting_=false;}
private:
    Json update(const ModelToolCall& call){
        const auto invalid=[](){return Json{{"error",{{"code","invalid_plan"},
            {"message","Provide 2 to 8 allowed phases and a 1-based current position. No action ran."}}}};};
        if(!can_update_||revision_>=8||call.name!="update_plan"||call.arguments_json.size()>1024)return invalid();
        unsigned keys=0;
        const auto args=Json::parse(call.arguments_json,[&](int,Json::parse_event_t event,Json&){
            if(event==Json::parse_event_t::key)++keys;
            return true;
        },false);
        if(keys!=2||args.size()!=2||!valid_steps(args))return invalid();
        if(revision_ && args["steps"]==current_["steps"] && args["current"]==current_["current"])
            return Json{{"skipped","unchanged_plan"}};
        current_=args;
        current_["revision"]=++revision_;
        return current_;
    }
public:
    Json publish(const ModelToolCall& call,bool required=false){
        auto result=update(call);
        can_update_=pending(required)&&result.contains("error")&&!correcting_;
        correcting_=can_update_;
        return result;
    }
};
} // namespace agentflow

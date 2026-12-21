#pragma once
#include "agentflow/model_provider.hpp"
#include "agentflow/public_work_plan.hpp"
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
    bool inspection_only_=false;
    bool review_observed_=false;
    static const Json& inspection_phases(){
        static const Json names=Json::array({"inspect","review","report"});
        return names;
    }
public:
    explicit WorkPlan(bool inspection_only=false):inspection_only_(inspection_only){}
    static std::string summary(const Json& data,unsigned& seen){
        if(!public_work_plan::valid(data))return {};
        const auto revision=data["revision"].get<std::uint64_t>();
        if(revision<=seen)return {};
        seen=static_cast<unsigned>(revision);
        const auto& steps=data["steps"];
        std::string line="Work plan · intent only · "+data["current"].dump()+" of "+std::to_string(steps.size());
        for(std::size_t i=0;i<steps.size();++i){
            const auto& step=steps[i].get_ref<const std::string&>();
            line+=" · "+(i+1==data["current"]?"["+step+"]":step);
        }
        return line;
    }
    // With named source pages and inspection-only authority the runtime
    // already knows the whole sequence. Publish intent before the first read.
    Json begin_inspection(bool required,bool has_pages){
        if(!required||!has_pages||!inspection_only_||revision_||!can_update_||correcting_)return nullptr;
        current_={{"steps",inspection_phases()},{"current",1},{"revision",++revision_}};
        can_update_=false;
        return current_;
    }
    bool pending(bool required)const{return required&&!revision_;}
    bool missing_action(bool required,const ModelCompletion& reply)const{
        return pending(required)&&reply.tool_calls.empty()&&reply.refusal.empty()&&reply.finish_reason=="stop";
    }
    void offer(ModelRequest& request,bool required=false)const{
        const bool first=pending(required);
        const auto available=[&](std::string_view name){
            return std::ranges::any_of(request.tools,[&](const auto& tool){return tool.name==name;});
        };
        if(request.messages.empty()||request.messages.front().role!=MessageRole::system||
           request.answer_only||request.recovery_read||!request.unfinished_file.empty()){
            if(first)throw ModelProtocolError("Work plan unavailable in this context");
            return;
        }
        if(revision_)request.messages.front().content+=" Latest work plan (intent only, not evidence): "+current_.dump()+
            ". This supersedes earlier positions. Confirm outcomes from tool receipts.";
        if(!first&&(!available("run_command")||!available("read_file")||!available("edit_file")))return;
        if(first){
            request.tools.clear();
            if(!can_update_)throw ModelProtocolError("Invalid work plan");
        }
        // Require another tool observation before a revision. Do not let
        // progress notes consume every remaining model call.
        if(!can_update_||revision_>=8)return;
        const ModelToolDefinition tool{"update_plan",
            "Publish the ordered phases of a multi-step coding task in Activity. Use before work when asked for a plan. "
            "Set current to the 1-based phase to work on next. Revise after observations. This does not execute anything.",
            Json{{"type","object"},{"additionalProperties",false},{"required",{"steps","current"}},
                {"properties",{{"steps",{{"type","array"},{"minItems",2},{"maxItems",8},
                    {"items",{{"type","string"},{"enum",inspection_only_?inspection_phases():public_work_plan::phases()}}}}},
                    {"current",{{"type","integer"},{"minimum",1},{"maximum",8}}}}}}.dump()};
        request.tools.push_back(tool);
        if(first){
            request.messages.front().content+=" Publish a short work plan before doing any task work. Only update_plan is available now. "
                "Choose only the relevant phases, usually two or three, and set current to 1. Never copy the entire list of choices. "
                "Omit changes, builds or tests unless the task needs them. Wait for the result before continuing.";
            if(inspection_only_)request.messages.front().content+=" For read-only tasks choose inspect, optionally review, then report.";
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
        if(keys!=2||args.size()!=2||!public_work_plan::valid_steps(args))return invalid();
        if(inspection_only_){
            for(const auto& step:args.at("steps"))
                if(std::find(inspection_phases().begin(),inspection_phases().end(),step)==inspection_phases().end())return invalid();
        }
        if(revision_ && args["steps"]==current_["steps"] && args["current"]==current_["current"])
            return Json{{"skipped","unchanged_plan"}};
        review_observed_=false;
        current_=args;
        current_["revision"]=++revision_;
        return current_;
    }
public:
    // Only a homogeneous batch of bound, successful receipts can move
    // the cursor. Never guess what an arbitrary zero-exit process tested.
    class Batch {
        std::string_view phase_;
        bool eligible_=true;
        static std::string_view match(const ModelToolCall& call,const Json& receipt){
            if(!receipt.is_object()||receipt.contains("error")||receipt.contains("skipped")||
               receipt.contains("read_guidance")||(receipt.contains("executed")&&receipt["executed"]!=true))return {};
            if(call.name=="browser_check")return receipt.contains("passed")&&receipt["passed"]==true?"browser":"";
            const auto operation=receipt.find("operation_id");
            const bool recorded=operation!=receipt.end()&&operation->is_string()&&!operation->get_ref<const std::string&>().empty();
            if(call.name=="run_command"||call.name=="run_validation"){
                if(!recorded||!receipt.contains("exit_code")||!receipt["exit_code"].is_number_integer()||receipt["exit_code"]!=0||
                   !receipt.contains("termination")||receipt["termination"]!="exited"||
                   !receipt.contains("reported_tests"))return {};
                const auto& tests=receipt["reported_tests"];
                if(!tests.is_object())return {};
                if(tests.contains("cancelled")&&(!tests["cancelled"].is_number_integer()||tests["cancelled"]!=0))return {};
                for(auto key:{"total","passed","failed","skipped","todo"})
                    if(!tests.contains(key)||!tests[key].is_number_integer()||tests[key]<0||tests[key]>99999999)return {};
                return tests["passed"]>0&&tests["passed"]==tests["total"]&&tests["failed"]==0&&
                    tests["skipped"]==0&&tests["todo"]==0?"test":"";
            }
            if(call.name!="read_file"&&call.name!="edit_file"&&call.name!="create_file")return {};
            const auto args=Json::parse(call.arguments_json,nullptr,false);
            if(!args.contains("path")||!args["path"].is_string()||!receipt.contains("path")||
               args["path"]!=receipt["path"])return {};
            if(call.name!="read_file"){
                const auto hash=receipt.find("content_sha256");
                if(!recorded||hash==receipt.end()||!hash->is_string())return {};
                const auto& digest=hash->get_ref<const std::string&>();
                return digest.size()==64&&digest.find_first_not_of("0123456789abcdef")==digest.npos?"edit":"";
            }
            if(!receipt.contains("content")||!receipt["content"].is_string()||
               !receipt.contains("lines_read")||!receipt["lines_read"].is_number_integer()||receipt["lines_read"]<=0||
               !receipt.contains("offset")||!receipt["offset"].is_number_integer()||receipt["offset"]<=0||
               (args.contains("offset")&&receipt["offset"]!=args["offset"])||
               (args.contains("limit")&&receipt["lines_read"]!=args["limit"]))return {};
            const auto& text=receipt["content"].get_ref<const std::string&>();
            if(text.empty()||receipt["lines_read"]>200||
               receipt["lines_read"]!=std::count(text.begin(),text.end(),'\n')+(text.back()!='\n'))return {};
            return "inspect";
        }
    public:
        void add(const ModelToolCall& call,const Json& receipt){
            const auto phase=match(call,receipt);
            if(phase.empty()||(!phase_.empty()&&phase_!=phase))eligible_=false;
            phase_=phase;
        }
        std::string_view phase()const{return eligible_?phase_:std::string_view{};}
    };
    Json advance(const Batch& batch){
        if(!revision_||revision_>=8)return nullptr;
        review_observed_=false;
        auto index=current_.at("current").get<std::size_t>();
        const auto& steps=current_.at("steps");
        // Design has no tool receipt. When the very next planned edit has
        // already been saved, align the cursor without skipping any checks.
        if(index<steps.size()&&steps[index-1]=="design"&&steps[index]=="edit"&&batch.phase()=="edit")
            ++index;
        if(index>=steps.size()||batch.phase().empty()||steps[index-1]!=std::string(batch.phase()))return nullptr;
        review_observed_=steps[index]=="review"&&index+1<steps.size()&&steps[index+1]=="report";
        current_["current"]=index+1;
        current_["revision"]=++revision_;
        return current_;
    }
    Json report(){
        if(!review_observed_||revision_>=8)return nullptr;
        review_observed_=false;
        current_["current"]=current_.at("current").get<std::size_t>()+1;
        current_["revision"]=++revision_;
        return current_;
    }
    bool active()const{return revision_!=0;}
    Json publish(const ModelToolCall& call,bool required=false){
        auto result=update(call);
        can_update_=pending(required)&&result.contains("error")&&!correcting_;
        correcting_=can_update_;
        return result;
    }
};
} // namespace agentflow

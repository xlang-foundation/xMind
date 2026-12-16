#pragma once
#include "nlohmann/json.hpp"
#include <algorithm>
#include <cstdint>

namespace agentflow::public_work_plan {
using Json=nlohmann::json;
inline const Json& phases(){
    static const Json names=Json::array({"inspect","design","edit","build","test","debug","run","browser","review","report"});
    return names;
}
inline bool valid_steps(const Json& data){
    if(!data.is_object()||!data.contains("steps")||!data.contains("current")||
       !data["steps"].is_array()||!data["current"].is_number_unsigned())return false;
    const auto& steps=data["steps"];
    const auto index=data["current"].get<std::uint64_t>();
    if(steps.size()<2||steps.size()>8||!index||index>steps.size())return false;
    return std::ranges::all_of(steps,[](const auto& step){
        return step.is_string()&&std::find(phases().begin(),phases().end(),step)!=phases().end();
    });
}
inline bool valid(const Json& data){
    if(!valid_steps(data)||!data.contains("revision")||!data["revision"].is_number_unsigned())return false;
    const auto revision=data["revision"].get<std::uint64_t>();
    return revision>=1&&revision<=8;
}
}

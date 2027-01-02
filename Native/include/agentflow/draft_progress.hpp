#pragma once
#include <string_view>

namespace agentflow::draft_progress {
// Only fixed public markers can cross the boundary before validation.
inline constexpr std::string_view generic=R"({"text":"","pending":true})";
struct Marker { std::string_view prefix, payload; };
inline constexpr Marker markers[]={
    {"*** Begin Patch",R"({"text":"","pending":true,"draft":"edit"})"},
    {"CREATE ",R"({"text":"","pending":true,"draft":"create"})"},
    {"EDIT ",R"({"text":"","pending":true,"draft":"edit"})"},
    {"BEGIN_TEST\n",R"({"text":"","pending":true,"draft":"edit"})"},
    {"RUN ",R"({"text":"","pending":true,"draft":"command"})"},
    {"ACTION ",R"({"text":"","pending":true,"draft":"tool"})"}
};
inline constexpr std::string_view classify(std::string_view text){
    for(const auto& marker:markers)if(text.starts_with(marker.prefix))return marker.payload;
    return generic;
}
inline constexpr bool known(std::string_view json){
    if(json==generic)return true;
    for(const auto& marker:markers)if(json==marker.payload)return true;
    return false;
}
}

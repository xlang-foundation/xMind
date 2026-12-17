#pragma once
#include "nlohmann/json.hpp"
#include <charconv>
#include <optional>
#include <string_view>
#include <array>
#include <cstdint>

namespace agentflow::reported_tests {
using Json=nlohmann::json;
using View=std::string_view;

// Parse a single complete footer, never individual test lines. Runner output
// is untrusted and cannot change the process status or a permission decision.
inline View trim(View s){
    const auto begin=s.find_first_not_of(" \t\r");
    return begin==s.npos?View{}:s.substr(begin,s.find_last_not_of(" \t\r")-begin+1);
}
inline int number(View text){
    int value=0;
    if(text.empty()||text.size()>8||text.front()<'0'||text.front()>'9')return -1;
    const auto end=text.data()+text.size();
    auto parsed=std::from_chars(text.data(),end,value);
    return parsed.ec==std::errc{}&&parsed.ptr==end?value:-1;
}
struct Counts {
    int total=-1,passed=0,failed=0,skipped=0,todo=0;
    Json summary(const char* runner) const {
        if(total<0||passed<0||failed<0||skipped<0||todo<0||passed+failed+skipped+todo!=total)return nullptr;
        return {{"runner",runner},{"total",total},{"passed",passed},{"failed",failed},{"skipped",skipped},{"todo",todo}};
    }
};
inline Json vitest(View text){
    const auto open=text.rfind(" (");
    if(open==text.npos||!text.ends_with(')'))return nullptr;
    Counts counts;
    counts.total=number(text.substr(open+2,text.size()-open-3));
    text=trim(text.substr(0,open));
    int seen=0;
    while(!text.empty()){
        const auto sep=text.find('|');
        auto field=trim(text.substr(0,sep));
        const auto space=field.find(' ');
        if(space==field.npos)return nullptr;
        const auto n=number(field.substr(0,space));
        const auto label=trim(field.substr(space+1));
        int bit=0;
        if(label=="passed"){counts.passed=n;bit=1;}
        else if(label=="failed"){counts.failed=n;bit=2;}
        else if(label=="skipped"){counts.skipped=n;bit=4;}
        else if(label=="todo"){counts.todo=n;bit=8;}
        else return nullptr;
        if(seen&bit)return nullptr;
        seen|=bit;
        if(sep==text.npos)break;
        text=trim(text.substr(sep+1));
        if(text.empty())return nullptr;
    }
    return seen?counts.summary("Vitest"):Json(nullptr);
}
inline Json footer(View output){
    // Retain only the last nonempty lines. Reject multiple suite summaries.
    std::array<View,8> tail{};
    int summaries=0;
    enum class Diagnostics { none, location, title, body };
    auto diagnostic=Diagnostics::none;
    while(!output.empty()){
        const auto end=output.find('\n');
        const auto line=trim(output.substr(0,end));
        if(!line.empty()){
            if(line.starts_with("Tests ")||line.starts_with("# tests ")||line.starts_with("ℹ tests "))++summaries;
            // Node's spec reporter repeats failures after the counts.
            // Freeze the footer, but keep scanning for conflicting summaries.
            if(line=="✖ failing tests:"){
                if(diagnostic!=Diagnostics::none||!tail[0].starts_with("ℹ tests ")||
                   !tail.back().starts_with("ℹ duration_ms "))return nullptr;
                diagnostic=Diagnostics::location;
            }else if(diagnostic==Diagnostics::location){
                if(!line.starts_with("test at "))return nullptr;
                diagnostic=Diagnostics::title;
            }else if(diagnostic==Diagnostics::title){
                if(!line.starts_with("✖ "))return nullptr;
                diagnostic=Diagnostics::body;
            }else if(diagnostic==Diagnostics::none){
                for(std::size_t i=1;i<tail.size();++i)tail[i-1]=tail[i];
                tail.back()=line;
            }
        }
        if(end==output.npos)break;
        output.remove_prefix(end+1);
    }
    if(summaries!=1)return nullptr;
    if(tail[4].starts_with("Test Files ")&&tail[5].starts_with("Tests ")&&
       tail[6].starts_with("Start at ")&&tail[7].starts_with("Duration "))
        return vitest(trim(tail[5].substr(6)));
    const bool node=tail[0].starts_with("ℹ tests ");
    const View prefix=node?"ℹ ":"# ";
    constexpr std::array<View,8> tags={"tests ","suites ","pass ","fail ","cancelled ","skipped ","todo ","duration_ms "};
    for(std::size_t i=0;i<tags.size();++i){
        if(!tail[i].starts_with(prefix))return nullptr;
        tail[i].remove_prefix(prefix.size());
        if(!tail[i].starts_with(tags[i]))return nullptr;
        tail[i].remove_prefix(tags[i].size());
    }
    const auto duration=tail[7];
    const auto dot=duration.find('.');
    if(duration.empty()||duration.find_first_not_of("0123456789.")!=View::npos||
       dot==0||dot==duration.size()-1||dot!=duration.rfind('.'))return nullptr;
    if(diagnostic!=Diagnostics::none&&(diagnostic!=Diagnostics::body||number(tail[3])<=0))return nullptr;
    if(number(tail[1])<0||number(tail[4])!=0)return nullptr;
    return Counts{number(tail[0]),number(tail[2]),number(tail[3]),number(tail[5]),number(tail[6])}.summary(node?"Node":"TAP");
}
inline Json from_result(const Json& receipt,const std::string& id){
    if(!receipt.is_object()||!receipt.contains("operation_id")||receipt["operation_id"]!=id||
       !receipt.contains("process_tree_retired")||receipt["process_tree_retired"]!=true||
       !receipt.contains("termination")||receipt["termination"]!="exited"||
       !receipt.contains("truncated")||receipt["truncated"]!=false||!receipt.contains("stdout"))return nullptr;
    const auto& channel=receipt["stdout"];
    if(!channel.is_object()||!channel.contains("encoding")||channel["encoding"]!="utf-8"||
       !channel.contains("data")||!channel["data"].is_string())return nullptr;
    const auto& text=channel["data"].get_ref<const std::string&>();
    if(text.size()>524288||!channel.contains("byte_count")||!channel.contains("retained_bytes")||
       channel["byte_count"]!=text.size()||channel["retained_bytes"]!=text.size())return nullptr;
    return footer(text);
}
}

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
    int total=-1,passed=0,failed=0,skipped=0,todo=0,cancelled=0;
    Json summary(const char* runner) const {
        if(total<0||passed<0||failed<0||skipped<0||todo<0||cancelled<0||
           passed+failed+skipped+todo+cancelled!=total)return nullptr;
        Json result={{"runner",runner},{"total",total},{"passed",passed},{"failed",failed},{"skipped",skipped},{"todo",todo}};
        if(cancelled)result["cancelled"]=cancelled;
        return result;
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
// CTest includes skips in its percentage and excludes disabled cases from
// its denominator. Reconcile the numbered rows before reporting either.
inline Json ctest(View output,Json* failures=nullptr){
    // Optional, bounded list of simple identifiers. Cross-check every
    // failure against its numbered row before publishing any names.
    if(failures)*failures=nullptr;
    bool collect=failures!=nullptr;
    std::array<std::pair<int,View>,64> failed_rows;
    std::size_t name_bytes=0;
    Counts counts;
    int rows=0,disabled=0,listedSkipped=0,listedFailed=0;
    enum class Stage { project, results, timing, done, skips, failures };
    auto stage=Stage::project;
    auto seconds=[](View s){
        if(!s.ends_with(" sec"))return false;
        s=trim(s.substr(0,s.size()-4));
        auto dot=s.find('.');
        return dot!=s.npos&&number(s.substr(0,dot))>=0&&number(s.substr(dot+1))>=0;
    };
    while(!output.empty()){
        auto end=output.find('\n');
        auto line=trim(output.substr(0,end));
        output=end==output.npos?View{}:output.substr(end+1);
        if(line.empty())continue;
        if(line.starts_with("Test project ")){
            if(stage!=Stage::project)return nullptr;
            stage=Stage::results;
            continue;
        }
        if(stage==Stage::project)continue;
        if(stage==Stage::results){
            const auto pct=line.find("% tests passed");
            if(pct!=line.npos){
                const int percent=number(line.substr(0,pct));
                line.remove_prefix(pct+View("% tests passed").size());
                int failed=0;
                if(line.starts_with(", ")){
                    line.remove_prefix(2);
                    const auto marker=line.find(" tests failed");
                    if(marker==line.npos)return nullptr;
                    failed=number(line.substr(0,marker));
                    line.remove_prefix(marker+View(" tests failed").size());
                }
                const int ran=rows-disabled;
                if(!line.starts_with(" out of ")||number(line.substr(8))!=ran||ran<=0||
                   rows!=counts.total||failed!=counts.failed||percent<0||percent>100||
                   (failed==0&&percent!=100)||(failed>0&&percent==100))return nullptr;
                // CTest rounds to a whole percentage, capped at 99 on failure.
                const auto delta=100LL*(ran-failed)-1LL*percent*ran;
                if(delta*2 < -ran || (delta*2>ran && percent!=99))return nullptr;
                stage=Stage::timing;
                continue;
            }
            const auto marker=line.find(" Test "),slash=line.find('/');
            if(marker==line.npos||slash>=marker)continue;
            const int index=number(trim(line.substr(0,slash)));
            const int total=number(trim(line.substr(slash+1,marker-slash-1)));
            if(index!=++rows||total<rows||(rows>1&&counts.total!=total))return nullptr;
            counts.total=total;
            line=trim(line.substr(marker+6));
            if(!line.starts_with('#'))return nullptr;
            line.remove_prefix(1);
            const auto colon=line.find(':');
            if(colon==line.npos||number(trim(line.substr(0,colon)))<1||!line.ends_with(" sec"))return nullptr;
            const auto split=line.find_last_of(" \t",line.size()-5);
            if(split==line.npos||!seconds(line.substr(split+1)))return nullptr;
            const auto status=trim(line.substr(0,split));
            if(status.ends_with(" Passed"))++counts.passed;
            else if(status.ends_with("***Skipped"))++counts.skipped;
            else if(status.ends_with("***Not Run (Disabled)")){++counts.skipped;++disabled;}
            else if(status.ends_with("***Failed")||status.ends_with("***Timeout")||
                    status.ends_with("***Not Run")||status.ends_with("***Exception:")){
                if(collect){
                    const auto description=trim(status.substr(colon+1));
                    const auto name=description.substr(0,description.find_first_of(" \t"));
                    const auto id=number(trim(line.substr(0,colon)));
                    if(counts.failed>=64||name.empty()||name.size()>160||
                       name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:+-")!=View::npos||
                       (name_bytes+=name.size())>3072)collect=false;
                    for(int j=0;collect&&j<counts.failed;++j)
                        if(failed_rows[j].first==id||failed_rows[j].second==name)collect=false;
                    if(collect)failed_rows[counts.failed]={id,name};
                }
                ++counts.failed;
            }
            else return nullptr;
        }else if(stage==Stage::timing){
            constexpr View label="Total Test time (real) =";
            if(!line.starts_with(label)||!seconds(line.substr(label.size())))return nullptr;
            stage=Stage::done;
        }else if(stage==Stage::done&&line=="The following tests did not run:"){
            stage=Stage::skips;
        }else if((stage==Stage::done||stage==Stage::skips)&&line=="The following tests FAILED:"){
            stage=Stage::failures;
        }else{
            const auto dash=line.find(" - ");
            if(dash==line.npos||number(line.substr(0,dash))<1||!line.ends_with(')'))return nullptr;
            if(stage==Stage::skips&&(line.ends_with(" (Skipped)")||line.ends_with(" (Disabled)")))++listedSkipped;
            else if(stage==Stage::failures){
                if(collect){
                    const auto suffix=line.rfind(" (");
                    if(listedFailed>=counts.failed||suffix==line.npos||suffix<=dash+3||
                       failed_rows[listedFailed].first!=number(line.substr(0,dash))||
                       failed_rows[listedFailed].second!=line.substr(dash+3,suffix-dash-3))collect=false;
                }
                ++listedFailed;
            }
            else return nullptr;
        }
    }
    if(stage!=Stage::done&&stage!=Stage::skips&&stage!=Stage::failures)return nullptr;
    if(listedSkipped!=counts.skipped||listedFailed!=counts.failed)return nullptr;
    auto summary=counts.summary("CTest");
    if(collect&&listedFailed>0&&!summary.is_null()){
        *failures=Json::array();
        for(int j=0;j<listedFailed;++j)
            failures->push_back({{"id",failed_rows[j].first},{"name",std::string(failed_rows[j].second)}});
    }
    return summary;
}
// Rust's default libtest format. Keep ignored cases as skipped. Filtered
// cases were never selected, and measurements are not test verdicts.
inline Json rust(View output){
    Counts counts;
    bool failures=false,finished=false;
    while(!output.empty()){
        const auto end=output.find('\n');
        auto line=trim(output.substr(0,end));
        output=end==output.npos?View{}:output.substr(end+1);
        if(line.empty())continue;
        if(finished)return nullptr;
        if(counts.total<0){
            if(!line.starts_with("running "))return nullptr;
            line.remove_prefix(8);
            const auto space=line.find(' ');
            counts.total=number(line.substr(0,space));
            if(counts.total<0||space==line.npos||line.substr(space)!=(counts.total==1?" test":" tests"))return nullptr;
        }else if(line.starts_with("test result: ")){
            const View prefix=counts.failed?"test result: FAILED. ":"test result: ok. ";
            if(!line.starts_with(prefix)||failures!=(counts.failed>0))return nullptr;
            line.remove_prefix(prefix.size());
            const auto field=[&](View suffix){
                const auto pos=line.find(suffix);
                if(pos==line.npos)return -1;
                const int value=number(line.substr(0,pos));
                line.remove_prefix(pos+suffix.size());
                return value;
            };
            if(field(" passed; ")!=counts.passed||field(" failed; ")!=counts.failed||
               field(" ignored; ")!=counts.skipped||field(" measured; ")!=0||
               field(" filtered out; finished in ")<0||!line.ends_with('s'))return nullptr;
            line.remove_suffix(1);
            const auto dot=line.find('.');
            if(dot==line.npos||number(line.substr(0,dot))<0||number(line.substr(dot+1))<0)return nullptr;
            finished=true;
        }else if(line=="failures:"){
            if(!counts.failed)return nullptr;
            failures=true;
        }else if(!failures){
            const auto split=line.rfind(" ... ");
            if(!line.starts_with("test ")||split==line.npos||split<=5)return nullptr;
            const auto verdict=line.substr(split+5);
            if(verdict=="ok")++counts.passed;
            else if(verdict=="FAILED")++counts.failed;
            else if(verdict=="ignored"||verdict.starts_with("ignored, "))++counts.skipped;
            else return nullptr;
        }else if(line.starts_with("running "))return nullptr;
    }
    return finished?counts.summary("Rust"):Json(nullptr);
}
inline Json footer(View output){
    const auto original=output;
    bool isCTest=false,isRust=false;
    // Retain only the last nonempty lines. Reject multiple suite summaries.
    std::array<View,8> tail{};
    int summaries=0;
    enum class Diagnostics { none, location, title, body };
    auto diagnostic=Diagnostics::none;
    while(!output.empty()){
        const auto end=output.find('\n');
        const auto line=trim(output.substr(0,end));
        if(!line.empty()){
            if(line.find("% tests passed")!=line.npos){++summaries;isCTest=true;}
            if(line.starts_with("test result: ")){++summaries;isRust=true;}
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
    if(isRust)return rust(original);
    if(isCTest)return ctest(original);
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
    Counts counts{number(tail[0]),number(tail[2]),number(tail[3]),number(tail[5]),number(tail[6]),number(tail[4])};
    if(diagnostic!=Diagnostics::none&&(diagnostic!=Diagnostics::body||(!counts.failed&&!counts.cancelled)))return nullptr;
    if(number(tail[1])<0)return nullptr;
    return counts.summary(node?"Node":"TAP");
}
inline std::optional<View> complete_channel(const Json& channel){
    if(!channel.is_object()||!channel.contains("encoding")||channel["encoding"]!="utf-8"||
       !channel.contains("data")||!channel["data"].is_string())return {};
    const auto& text=channel["data"].get_ref<const std::string&>();
    if(text.size()>524288||!channel.contains("byte_count")||!channel.contains("retained_bytes")||
       channel["byte_count"]!=text.size()||channel["retained_bytes"]!=text.size())return {};
    return text;
}
inline Json from_result(const Json& receipt,const std::string& id){
    if(!receipt.is_object()||!receipt.contains("operation_id")||receipt["operation_id"]!=id||
       !receipt.contains("process_tree_retired")||receipt["process_tree_retired"]!=true||
       !receipt.contains("termination")||receipt["termination"]!="exited"||
       !receipt.contains("truncated")||receipt["truncated"]!=false||!receipt.contains("stdout"))return nullptr;
    const auto output=complete_channel(receipt["stdout"]);
    if(!output)return nullptr;
    // CTest can exit 0 without a footer when no tests match. Require the
    // complete project header and its separate stderr diagnostic together.
    constexpr View header="Test project ";
    if(output->starts_with(header)&&output->ends_with('\n')&&receipt.contains("stderr")){
        auto project=output->substr(header.size());
        project.remove_suffix(project.ends_with("\r\n")?2:1);
        const auto error=complete_channel(receipt["stderr"]);
        if(!trim(project).empty()&&project.find_first_of("\r\n\0",0,3)==View::npos&&error&&
           (*error=="No tests were found!!!\n"||*error=="No tests were found!!!\r\n"))
            return Counts{0}.summary("CTest");
    }
    return footer(*output);
}
}

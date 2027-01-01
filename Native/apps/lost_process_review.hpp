#pragma once
#include "nlohmann/json.hpp"
#include <stdexcept>
#include <string>
#include <string_view>

namespace lost_process_review {
using Json=nlohmann::json;
inline constexpr auto usage="review-lost-process OPERATION_ID RUN_ID --confirm-stopped-and-accept-lost-output --acknowledge-possible-side-effects NOTE";

// An ordinary process reconciliation has an exit receipt. A restart with
// missing output requires separate attestations bound to the observed run.
inline Json request(const std::string& operation,const std::string& run,
                    std::string_view stopped,std::string_view effects,const std::string& note){
    const auto valid=[](const std::string& id){
        return !id.empty()&&id.size()<=128&&
            id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")==std::string::npos;
    };
    if(!valid(operation)||!valid(run)||stopped!="--confirm-stopped-and-accept-lost-output"||
       effects!="--acknowledge-possible-side-effects")throw std::invalid_argument(usage);
    if(note.size()<16||note.size()>1024||note.find_first_of("\r\n")!=std::string::npos||
       note.find('\0')!=std::string::npos||note.find_first_not_of(" \t")==std::string::npos)
        throw std::invalid_argument("Record a single-line review of 16 to 1024 bytes");
    return {{"expected_tool","run_process"},{"expected_run_id",run},{"note",note},
            {"owner_checked_stop_and_accepts_lost_output",true},{"acknowledge_possible_side_effects",true}};
}

inline Json confirmed(const Json& response,const std::string& operation,const Json& body){
    const auto invalid=[](){throw std::runtime_error("Unconfirmed process review. Inspect the operation before retrying.");};
    if(!response.is_object()||response.value("id","")!=operation||
       response.value("run_id","")!=body.at("expected_run_id").get_ref<const std::string&>()||
       response.value("state","")!="failed"||response.value("tool","")!="run_process")invalid();
    const auto receipt=Json::parse(response.value("result_json",""),nullptr,false);
    if(!receipt.is_object()||receipt.value("reason","")!="server_restart"||
       !receipt.contains("reconciliation"))invalid();
    const auto& audit=receipt.at("reconciliation");
    if(!audit.is_object()||audit.value("actor","")!="local-owner"||
       audit.value("kind","")!="owner_reviewed_lost_output"||audit.value("note","")!=body.at("note").get_ref<const std::string&>()||
       !audit.value("owner_checked_process_stop",false)||!audit.value("output_incomplete",false)||
       !audit.value("acknowledges_possible_side_effects",false)||
       !audit.contains("reconciled_unix_ms")||!audit.at("reconciled_unix_ms").is_number_integer()||
       audit.at("reconciled_unix_ms")<=0)invalid();
    return {{"id",operation},{"run_id",body.at("expected_run_id")},{"state","failed"},
            {"kind","owner_reviewed_lost_output"},{"output_incomplete",true},
            {"reconciled_unix_ms",audit.at("reconciled_unix_ms")}};
}
}

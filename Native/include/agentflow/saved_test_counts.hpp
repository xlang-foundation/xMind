#pragma once
#include "agentflow/reported_tests.hpp"
#include "agentflow/records.hpp"

namespace agentflow::reported_tests {
// A truncated preview cannot establish test counts. Read one complete,
// bounded stdout artifact and bind it to the original preview and run.
// The caller budgets aggregate IO across the entire operation list.
template<class Read>
Json from_saved(const Json& result,const std::string& run,const std::string& id,
                std::size_t& budget,Read read){
    try{
        if(run.empty()||id.empty()||result.at("operation_id")!=id||
           result.at("termination")!="exited"||result.at("process_tree_retired")!=true||
           result.at("truncated")!=true)return nullptr;
        const auto& info=result.at("output_artifact");
        const auto& out=result.at("stdout");
        const auto& prefix=out.at("data").get_ref<const std::string&>();
        const auto& size=out.at("byte_count");
        if(info.at("operation_id")!=id||info.at("state")!="complete"||
           info.at("stdout_bytes")!=size||info.at("stderr_bytes")!=result.at("stderr").at("byte_count")||
           !size.is_number_integer()||size<=0||size>262144||size>budget||
           out.at("encoding")!="utf-8"||out.at("retained_bytes")!=prefix.size()||size<prefix.size())return nullptr;
        const auto bytes=size.get<std::size_t>();
        budget-=bytes;
        const auto page=read(id,bytes);
        const auto& artifact=page.artifact;
        if(artifact.operation_id!=id||artifact.run_id!=run||artifact.state!="complete"||
           artifact.stdout_bytes!=bytes||artifact.stderr_bytes!=info.at("stderr_bytes")||
           page.channel!="stdout"||page.offset!=0||page.total_bytes!=bytes||
           page.bytes.size()!=bytes||!page.bytes.starts_with(prefix)||
           page.bytes.find('\0')!=std::string::npos)return nullptr;
        return footer(page.bytes);
    }catch(const std::exception&){
        // Optional reporting must not hide the original operation or exit.
        return nullptr;
    }
}
}

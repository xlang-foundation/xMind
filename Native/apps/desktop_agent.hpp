#pragma once
#ifdef XMIND_MAC_DESKTOP
#include "agentflow/context_records.hpp"
#include "agentflow/mcp_client.hpp"
#include "agentflow/mcp_tool_registry.hpp"
#include "../src/desktop_control.hpp"
#include "../src/posix_workspace_files.hpp"
#include "desktop_digest.hpp"
#include <mach-o/dyld.h>
#include <filesystem>
#include <fstream>
#include <cstdlib>
#include <sys/stat.h>
#include <unistd.h>

namespace agentflow::desktop {
namespace fs=std::filesystem;
inline fs::path sibling(){
    uint32_t size=0;
    _NSGetExecutablePath(nullptr,&size);
    if(!size||size>65536)return {};
    std::string path(size,'\0');
    if(_NSGetExecutablePath(path.data(),&size))return {};
    std::error_code ec;
    const auto image=fs::canonical(path.c_str(),ec);
    if(ec)return {};
    return image.parent_path()/"xmind_desktop_mcp";
}
inline bool trusted(const fs::path& file){
    struct stat st{};
    if(file.empty()||lstat(file.c_str(),&st)!=0||!S_ISREG(st.st_mode)||
       (st.st_uid!=geteuid()&&st.st_uid!=0)||(st.st_mode&0022)||st.st_size<=0||
       st.st_size>32*1024*1024||access(file.c_str(),X_OK)!=0)return false;
    std::ifstream input(file,std::ios::binary);
    std::string bytes(static_cast<size_t>(st.st_size),'\0');
    return input.read(bytes.data(),st.st_size)&&input.peek()==EOF&&context_digest(bytes)==peer_digest;
}
inline std::string binding(const std::string& root){
    const auto* configured=std::getenv("XMIND_DESKTOP_DOCUMENT");
    if(!configured)return {};
    fs::path path(configured);
    const auto name=path.filename().string();
    return path.is_absolute()&&document_name(name)&&path.parent_path()==fs::path(root)?name:std::string{};
}
inline std::optional<ModelToolDefinition> definition(const PosixWorkspaceFiles& files){
    static const bool installed=trusted(sibling());
    if(!installed)return {};
    const auto name=binding(files.root_path());
    std::string help="Check this Mac's desktop MCP status with action status. Report Accessibility permission, document binding and input availability. Read only.";
    if(!name.empty())help+=" To inspect the focused TextEdit target use action inspect and document "+Json(name).dump()+".";
    return ModelToolDefinition{"desktop_use",help,agent_schema(!name.empty()).dump()};
}
inline Json observe(PersistenceService& store,PosixWorkspaceFiles& files,const std::string& operation,
                    const std::string& run,const std::string& input,std::int64_t expiry,
                    McpToolClient::Deadline deadline,std::stop_token cancel,InstructionPrecondition guidance){
    const auto name=binding(files.root_path());
    const auto args=Json::parse(mcp_compact_object(input));
    if(!agent_arguments(args,name))throw std::invalid_argument("Invalid desktop action");
    const auto image=sibling();
    if(!trusted(image))throw McpProtocolError("Unverified desktop peer");
    McpStdioConfiguration config;
    config.executable=image.string();
    config.working_directory=files.root_path();
    config.arguments={"--agent-readonly"};
    if(!name.empty())config.arguments.push_back(name);
    const auto connect_by=std::min(deadline,Clock::now()+std::chrono::seconds(5));
    McpStdioClient client(config);
    client.connect(connect_by,cancel);
    if(client.server().protocol_version!="2025-11-25"||
       Json::parse(client.server().server_info_json)!=Json{{"name","xmind-desktop"},{"version","0.1.0"}})
        throw McpProtocolError("Unexpected desktop identity");
    McpToolRegistry registry(client,store,files,"xmind-desktop",1,connect_by,cancel);
    const auto entries=Json::parse(registry.approval_bindings_json());
    if(entries.size()!=1||entries.at(0).at("peer_tool")!="desktop_use"||
       Json::parse(entries.at(0).at("input_schema_json").get<std::string>())!=agent_schema(!name.empty()))
        throw McpProtocolError("Unexpected desktop catalogue");
    const auto prior=guidance.before_effect;
    guidance.before_effect=[&](const std::string& id,std::stop_token stop){
        if(prior)prior(id,stop);
        if(stop.stop_requested()||Clock::now()>=deadline||!trusted(image)||binding(files.root_path())!=name||
           PosixWorkspaceFiles(files.root_path()).identity()!=files.identity())
            throw McpEffectNotDispatched("Desktop binding changed");
    };
    const auto receipt=Json::parse(registry.invoke(operation,run,entries.at(0).at("alias").get<std::string>(),
        input,expiry,deadline,cancel,guidance));
    const auto reply=Json::parse(receipt.at("response_json").get<std::string>());
    const auto& content=reply.at("result").at("content");
    if(content.size()!=1||content.at(0).at("type")!="text")throw McpProtocolError("Invalid desktop observation");
    const auto result=Json::parse(content.at(0).at("text").get<std::string>());
    if(!agent_result(args,result,name))throw McpProtocolError("Invalid desktop observation");
    return result;
}
} // namespace agentflow::desktop
#endif

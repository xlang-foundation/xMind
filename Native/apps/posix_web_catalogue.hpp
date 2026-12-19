#pragma once
#include "posix_agent.hpp"
#include "posix_mcp_servers.hpp"
#include "posix_provider_setup.hpp"
#include "posix_xlang_tools.hpp"
#include "posix_web.hpp"
#include "agentflow/http_server.hpp"
#include "agentflow/persistence_service.hpp"
#include <filesystem>
#include <fstream>

namespace agentflow {
// Each registered root owns its own queue, session model choices and approvals.
// The browser can select an entry but cannot supply database paths or tools.
struct PosixWebEntry {
    ExecutionWorkspaceMetadata metadata;
    std::unique_ptr<PersistenceService> storage;
    std::unique_ptr<PosixProviderSetup> provider;
    std::unique_ptr<RunExecutor> executor;
    std::unique_ptr<HttpServer> backend;
    PersistenceService* store;
    std::function<void(httplib::Request&,httplib::Response&)> dispatch;

    PosixWebEntry(ExecutionWorkspaceMetadata identity, PersistenceService& primary, HttpServer& server)
        :metadata(std::move(identity)),store(&primary),dispatch(server.bound_requests()){}
    explicit PosixWebEntry(ExecutionWorkspaceMetadata identity):metadata(std::move(identity)),store(nullptr){}
    void start(const std::map<std::string,std::string>& options,const std::string& token,int port,PosixProviderSetup* profiles){
        const auto path=options.at("--db")+"."+metadata.workspace_id+".sqlite";
        if(std::filesystem::is_symlink(std::filesystem::symlink_status(path)))
            throw std::invalid_argument("Workspace database cannot be a symbolic link");
        storage=std::make_unique<PersistenceService>(path,std::vector<std::string>{options.at("--modules"),options.at("--stdlib")});
        store=storage.get();
        if(profiles){
            provider=profiles->for_workspace(*store);
            // A grant to a launcher tool for the primary root does not
            // extend to another project.
            executor=open_posix_agent(*store,*provider,metadata.root,metadata,options.contains("--workspace-edits"),
                PosixMcpServers(nullptr),PosixXlangTools({}),{},options.contains("--web-commands"),options.at("--stdlib"));
        }else executor=open_web_workspace(metadata.root);
        const auto opened=executor->execution_workspace();
        if(opened.workspace_id!=metadata.workspace_id)throw std::runtime_error("Workspace changed during startup");
        metadata=opened;
        backend=std::make_unique<HttpServer>(*store,token,executor.get(),nullptr,std::vector<McpServerMetadata>{},
            std::vector<ProcessProfileMetadata>{},AgentInstructionMetadata{},nullptr,nullptr,provider.get());
        dispatch=backend->embedded_requests(port);
    }
    nlohmann::json describe()const{
        auto name=std::filesystem::path(metadata.root).filename().string();
        return {{"workspace_id",metadata.workspace_id},{"name",name.empty()?metadata.root:name},{"root",metadata.root}};
    }
};
using PosixWebEntries=std::map<std::string,PosixWebEntry>;
inline void register_posix_workspaces(PosixWebEntries& entries,const std::map<std::string,std::string>& options,
                                      const std::string& token,int port,PosixProviderSetup* profiles){
    if(!options.contains("--web-workspaces"))return;
    namespace fs=std::filesystem;
    const auto config=fs::canonical(options.at("--web-workspaces"));
    if(!fs::is_regular_file(config)||fs::file_size(config)>65536)
        throw std::invalid_argument("Invalid workspace catalogue file");
    std::ifstream input(config);
    const auto roots=nlohmann::json::parse(input);
    if(!roots.is_array()||roots.empty()||roots.size()>7)
        throw std::invalid_argument("Specify one to seven additional workspace paths");
    for(const auto& root:roots){
        if(!root.is_string()||root.get_ref<const std::string&>().find('\0')!=std::string::npos||
           !fs::path(root.get<std::string>()).is_absolute())throw std::invalid_argument("Expected absolute workspace path");
        const auto metadata=open_web_workspace(root.get<std::string>())->execution_workspace();
        if(!entries.try_emplace(metadata.workspace_id,metadata).second)
            throw std::invalid_argument("Duplicate workspace identity");
    }
    for(const auto& [id,entry]:entries){
        for(const auto& path:{config,fs::canonical(options.at("--db"))}){
            const auto relative=path.lexically_relative(entry.metadata.root);
            if(relative.empty()||*relative.begin()!="..")
                throw std::invalid_argument("Keep the workspace catalogue and databases outside all registered roots");
        }
    }
    for(auto& [id,entry]:entries)if(!entry.store)entry.start(options,token,port,profiles);
}
}

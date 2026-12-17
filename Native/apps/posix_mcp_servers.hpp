#pragma once
#include "agentflow/mcp_client.hpp"
#include "agentflow/mcp_tool_registry.hpp"
#include "agentflow/mcp_wire.hpp"
#include "nlohmann/json.hpp"
#include <map>
#include <set>

namespace agentflow {
// Launcher-owned snapshot. Never resolve a command from workspace or prompt text.
class PosixMcpServers {
    using Json=nlohmann::json;
    struct Server {McpStdioConfiguration command;std::int64_t revision;bool enabled;};
    std::map<std::string,Server> servers_;
public:
    explicit PosixMcpServers(const char* source){
        if(!source||!*source)return;
        try{
            if(std::string_view(source).size()>65536)throw std::invalid_argument("size");
            const auto root=Json::parse(mcp_compact_object(source));
            const auto& servers=root.at("servers");
            if(root.size()!=1||!servers.is_array()||servers.size()>16)throw std::invalid_argument("servers");
            for(const auto& item:servers){
                static const std::set<std::string> keys={"transport","enabled","id","revision","executable","arguments","working_directory"};
                for(const auto& [name,value]:item.items())if(!keys.contains(name))throw std::invalid_argument("field");
                const auto id=item.at("id").get<std::string>();
                if(id.empty()||id.size()>64||id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-")!=std::string::npos||
                    item.at("transport")!="stdio"||!item.at("revision").is_number_unsigned())
                    throw std::invalid_argument("identity");
                Server server{{},item.at("revision").get<std::int64_t>(),item.at("enabled").get<bool>()};
                auto& cmd=server.command;
                cmd.executable=item.at("executable").get<std::string>();
                cmd.working_directory=item.at("working_directory").get<std::string>();
                if(server.revision<=0||!cmd.executable.starts_with('/')||!cmd.working_directory.starts_with('/')||
                   cmd.executable.find('\0')!=std::string::npos||cmd.working_directory.find('\0')!=std::string::npos)throw std::invalid_argument("path");
                if(item.contains("arguments")){
                    const auto& args=item.at("arguments");
                    if(!args.is_array()||args.size()>64)throw std::invalid_argument("arguments");
                    for(const auto& arg:args){
                        auto text=arg.get<std::string>();
                        if(text.size()>8192||text.find('\0')!=std::string::npos)throw std::invalid_argument("argument");
                        cmd.arguments.push_back(std::move(text));
                    }
                }
                if(!servers_.emplace(id,std::move(server)).second)throw std::invalid_argument("duplicate");
            }
        }catch(...){throw std::invalid_argument("Invalid XMIND_MCP_CONFIG stdio configuration");}
    }
    template<class Visit>
    void visit_metadata(Visit visit)const{
        for(const auto& [id,server]:servers_)visit(id,server.revision,server.enabled);
    }
    std::string select(std::string_view prompt,bool allowed)const{
        if(!prompt.starts_with("@mcp:"))return {};
        prompt.remove_prefix(5);
        const auto end=prompt.find_first_of(" \t\r\n");
        const std::string id(prompt.substr(0,end));
        const auto found=servers_.find(id);
        if(!allowed||found==servers_.end()||!found->second.enabled||end==prompt.npos||
           prompt.find_first_not_of(" \t\r\n",end)==prompt.npos)
            throw std::invalid_argument("Select an enabled MCP server and enter a permitted task");
        return id;
    }
    struct Connection {
        McpStdioClient client;
        std::unique_ptr<McpToolRegistry> registry;
        std::vector<ModelToolDefinition> tools;
        Connection(const Server& server,const std::string& id,PersistenceService& store,McpWorkspace& files,
                   McpToolClient::Deadline deadline,std::stop_token cancel):client(server.command){
            client.connect(deadline,cancel);
            registry=std::make_unique<McpToolRegistry>(client,store,files,"external-"+id,server.revision,deadline,cancel);
            tools=registry->definitions();
            std::size_t bytes=0;
            for(const auto& tool:tools)bytes+=tool.name.size()+tool.description.size()+tool.input_schema_json.size();
            if(tools.empty()||tools.size()>32||bytes>32768)throw McpProtocolError("MCP catalogue unavailable or too large");
        }
    };
    std::string inspect(const std::string& id,std::int64_t revision,PersistenceService& store,McpWorkspace& files,
                        McpToolClient::Deadline deadline)const{
        const auto entry=servers_.find(id);
        if(entry==servers_.end()||!entry->second.enabled||entry->second.revision!=revision)
            throw Conflict("Refresh MCP settings before checking this server");
        Json report={{"server_id",id},{"revision",revision}};
        try{
            const auto connection=open(id,store,files,deadline,{});
            const auto& peer=connection->client.server();
            const auto capabilities=Json::parse(peer.capabilities_json);
            auto supported=Json::array();
            for(const auto* key:{"tools","resources","prompts"})
                if(capabilities.contains(key))supported.push_back(key);
            report["state"]="available";
            report["protocol"]=peer.protocol_version;
            report["capabilities"]=std::move(supported);
            report["entries"]=Json::parse(connection->registry->display_catalogue_json());
        }catch(...){
            // Never copy transport diagnostics, paths or peer responses into the view.
            return Json{{"server_id",id},{"revision",revision},{"state","unavailable"}}.dump();
        }
        return report.dump();
    }
    std::unique_ptr<Connection> open(const std::string& id,PersistenceService& store,McpWorkspace& files,
        McpToolClient::Deadline deadline,std::stop_token cancel)const{
        const auto& server=servers_.at(id);
        if(!server.enabled)throw McpProtocolError("Disabled MCP server");
        return std::make_unique<Connection>(server,id,store,files,deadline,cancel);
    }
};
}

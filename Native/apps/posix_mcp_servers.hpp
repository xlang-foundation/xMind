#pragma once
#include "agentflow/mcp_client.hpp"
#include "agentflow/mcp_http_client.hpp"
#include "agentflow/mcp_http_transport.hpp"
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#include <array>
#include "agentflow/mcp_tool_registry.hpp"
#include "agentflow/mcp_wire.hpp"
#include "nlohmann/json.hpp"
#include <map>
#include <set>
#include <mutex>

namespace agentflow {
// Launcher-owned snapshot. Never resolve a command from workspace or prompt text.
class PosixMcpServers {
    using Json=nlohmann::json;
    using Flag=std::shared_ptr<std::atomic<bool>>;
    static constexpr auto category="local-mcp-access-v1";
    struct Access {
        std::mutex mutex;
        std::optional<std::string> saved;
        std::int64_t revision=1;
        Flag revoked=std::make_shared<std::atomic<bool>>(false);
    };
    // Pin the launcher-selected directory, but allow the owner to rotate
    // the file atomically. Each connection keeps one credential generation.
    struct BearerFile {
        int directory;
        std::string name;
        explicit BearerFile(const std::string& path):directory(-1){
            if(!path.starts_with('/')||path.find('\0')!=path.npos)throw std::invalid_argument("path");
            const auto split=path.rfind('/')+1;
            name=path.substr(split);
            directory=::open(path.substr(0,split).c_str(),O_DIRECTORY|O_RDONLY|O_CLOEXEC);
            if(directory<0)throw std::invalid_argument("credential directory");
        }
        BearerFile(const BearerFile&)=delete;
        BearerFile& operator=(const BearerFile&)=delete;
        ~BearerFile(){::close(directory);}
        bool current(const struct stat& saved) const noexcept {
            struct stat now{};
            if(fstatat(directory,name.c_str(),&now,AT_SYMLINK_NOFOLLOW)||
               now.st_dev!=saved.st_dev||now.st_ino!=saved.st_ino||now.st_size!=saved.st_size||
               now.st_mode!=saved.st_mode||now.st_uid!=saved.st_uid||now.st_nlink!=1)return false;
#ifdef __APPLE__
            const auto before=saved.st_ctimespec,after=now.st_ctimespec;
#else
            const auto before=saved.st_ctim,after=now.st_ctim;
#endif
            return before.tv_sec==after.tv_sec&&before.tv_nsec==after.tv_nsec;
        }
    };
    struct Server {
        McpStdioConfiguration command;
        std::int64_t revision;
        bool enabled;
        std::string endpoint;
        std::shared_ptr<const BearerFile> credential;
        std::shared_ptr<Access> access=std::make_shared<Access>();
    };
    static SecretBytes load_bearer(const BearerFile& source,struct stat& info){
        const int fd=::openat(source.directory,source.name.c_str(),O_RDONLY|O_NOFOLLOW|O_CLOEXEC|O_NONBLOCK);
        if(fd<0)throw std::invalid_argument("credential");
        struct Buffer {
            int fd;
            std::array<std::uint8_t,32770> bytes;
            ~Buffer(){
                ::close(fd);
                volatile auto* p=bytes.data();
                for(std::size_t i=0;i<bytes.size();++i)p[i]=0;
            }
        } buffer{fd,{}};
        if(fstat(fd,&info)||!S_ISREG(info.st_mode)||info.st_uid!=geteuid()||
           (info.st_mode&0077)||info.st_nlink!=1||info.st_size<1||info.st_size>32769)
            throw std::invalid_argument("credential");
        std::size_t size=0;
        while(size<buffer.bytes.size()){
            const auto n=::read(fd,buffer.bytes.data()+size,buffer.bytes.size()-size);
            if(n<0)throw std::invalid_argument("credential");
            if(n==0)break;
            size+=n;
        }
        if(size!=static_cast<std::size_t>(info.st_size)||!source.current(info))throw std::invalid_argument("credential");
        if(buffer.bytes[size-1]=='\n')--size;
        if(size==0||size>32768)throw std::invalid_argument("credential");
        for(std::size_t i=0;i<size;++i)
            if(buffer.bytes[i]<33||buffer.bytes[i]>126)throw std::invalid_argument("credential");
        return SecretBytes({buffer.bytes.data(),size});
    }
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
                static const std::set<std::string> web={"transport","enabled","id","revision","url","bearer_file"};
                const bool http=item.at("transport")=="http";
                static const std::set<std::string> local={"transport","enabled","id","revision","executable","arguments","working_directory"};
                for(const auto& [name,value]:item.items())if(!(http?web:local).contains(name))throw std::invalid_argument("field");
                const auto id=item.at("id").get<std::string>();
                if(id.empty()||id.size()>64||id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-")!=std::string::npos||
                    (!http&&item.at("transport")!="stdio")||!item.at("revision").is_number_unsigned())
                    throw std::invalid_argument("identity");
                Server server{{},item.at("revision").get<std::int64_t>(),item.at("enabled").get<bool>()};
                if(server.revision<=0||server.revision>9007199254740991LL)throw std::invalid_argument("revision");
                if(http){
                    server.endpoint=item.at("url").get<std::string>();
                    if(server.endpoint.find('?')!=std::string::npos)throw std::invalid_argument("query");
                    validate_mcp_http_endpoint(server.endpoint);
                    if(item.contains("bearer_file")){
                        server.credential=std::make_shared<BearerFile>(item.at("bearer_file").get<std::string>());
                        struct stat info{};
                        (void)load_bearer(*server.credential,info);
                    }
                    if(!servers_.emplace(id,std::move(server)).second)throw std::invalid_argument("duplicate");
                    continue;
                }
                auto& cmd=server.command;
                cmd.executable=item.at("executable").get<std::string>();
                cmd.working_directory=item.at("working_directory").get<std::string>();
                if(!cmd.executable.starts_with('/')||!cmd.working_directory.starts_with('/')||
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
        }catch(...){throw std::invalid_argument("Invalid XMIND_MCP_CONFIG configuration");}
    }
    // Called once before publishing the startup snapshot. A disabled ID stays
    // disabled across launcher revisions. Only the launcher can admit a program.
    void restore(PersistenceService& store){
        for(auto& [id,server]:servers_){
            auto& access=*server.access;
            try{access.saved=store.information(category,id).get();}
            catch(const NotFound&){continue;}
            const auto value=Json::parse(*access.saved);
            if(!value.is_object()||value.size()!=2||!value.at("revision").is_number_unsigned()||
                value.at("revision")<2||value.at("revision")>9007199254740991LL||!value.at("enabled").is_boolean())
                throw Conflict("Invalid saved MCP access state");
            access.revision=value.at("revision").get<std::int64_t>();
            access.revoked->store(!value.at("enabled").get<bool>());
        }
    }
    std::pair<bool,std::int64_t> access_state(const std::string& id)const{
        const auto& server=servers_.at(id);
        auto& access=*server.access;
        std::lock_guard lock(access.mutex);
        return {server.enabled&&!access.revoked->load(),access.revision};
    }
    void set_enabled(PersistenceService& store,const std::string& id,std::int64_t revision,std::int64_t expected,bool enabled)const{
        const auto found=servers_.find(id);
        if(found==servers_.end()||!found->second.enabled||found->second.revision!=revision)
            throw Conflict("MCP configuration changed or is disabled");
        auto& access=*found->second.access;
        std::lock_guard lock(access.mutex);
        const bool currently_enabled=!access.revoked->load();
        if(access.revision!=expected||expected>=9007199254740991LL||currently_enabled==enabled)
            throw Conflict("Refresh the MCP server list before changing access");
        auto next=Json{{"enabled",enabled},{"revision",expected+1}}.dump();
        auto replacement=std::make_shared<std::atomic<bool>>(!enabled);
        store.compare_information(category,id,next,access.saved).get();
        access.revoked->store(true);
        access.revoked=std::move(replacement);
        access.saved=std::move(next);
        ++access.revision;
    }
    Flag capture(const std::string& id)const{
        if(id.empty())return {};
        const auto& server=servers_.at(id);
        std::lock_guard lock(server.access->mutex);
        if(!server.enabled||server.access->revoked->load())throw Conflict("MCP server disabled");
        return server.access->revoked;
    }
    template<class Visit>
    void visit_metadata(Visit visit)const{
        for(const auto& [id,server]:servers_)visit(id,server.revision,server.enabled,server.endpoint.empty()?"stdio":"http");
    }
    std::string select(std::string_view prompt,bool allowed)const{
        if(!prompt.starts_with("@mcp:"))return {};
        prompt.remove_prefix(5);
        const auto end=prompt.find_first_of(" \t\r\n");
        const std::string id(prompt.substr(0,end));
        const auto found=servers_.find(id);
        if(!allowed||found==servers_.end()||!access_state(id).first||end==prompt.npos||
           prompt.find_first_not_of(" \t\r\n",end)==prompt.npos)
            throw std::invalid_argument("Select an enabled MCP server and enter a permitted task");
        return id;
    }
    struct Connection {
        Flag revoked;
        std::shared_ptr<const BearerFile> credential;
        struct stat generation{};
        bool current() const noexcept {
            return !revoked->load()&&(!credential||credential->current(generation));
        }
        Connection(const Connection&)=delete;
        Connection& operator=(const Connection&)=delete;
        std::vector<SecretBytes> secrets;
        std::unique_ptr<McpToolClient> client;
        std::unique_ptr<McpToolRegistry> registry;
        std::vector<ModelToolDefinition> tools;
        Connection(const Server& server,const std::string& id,PersistenceService& store,McpWorkspace& files,
                   McpToolClient::Deadline deadline,std::stop_token cancel,Flag flag):revoked(std::move(flag)),credential(server.credential){
            if(server.endpoint.empty()){
                auto local=std::make_unique<McpStdioClient>(server.command);
                local->connect(deadline,cancel);
                client=std::move(local);
            }else{
                std::optional<SecretBytes> bearer;
                if(credential){
                    try{secrets.push_back(load_bearer(*credential,generation));}
                    catch(const std::invalid_argument&){throw PermissionRevoked("MCP credential unavailable");}
                    bearer.emplace(secrets.front().view());
                }
                auto web=std::make_unique<McpHttpClient>(server.endpoint,std::move(bearer),std::nullopt,
                    [this]{return current();});
                web->connect(deadline,cancel);
                client=std::move(web);
            }
            registry=std::make_unique<McpToolRegistry>(*client,store,files,"external-"+id,server.revision,deadline,cancel,&secrets,revoked);
            if(!current())throw PermissionRevoked("MCP access changed during discovery");
            tools=registry->definitions();
            std::size_t bytes=0;
            for(const auto& tool:tools)bytes+=tool.name.size()+tool.description.size()+tool.input_schema_json.size();
            if(tools.empty()||tools.size()>32||bytes>32768)throw McpProtocolError("MCP catalogue unavailable or too large");
        }
        std::string invoke(const std::string& operation,const std::string& run,const ModelToolCall& call,
                           std::int64_t expiry,McpToolClient::Deadline deadline,std::stop_token cancel,
                           InstructionPrecondition guard={}){
            const auto bound=[this]{return current();};
            guard.before_effect=[bound,verify=guard.before_effect](const std::string& op,std::stop_token token){
                if(verify)verify(op,token);
                if(!bound())throw PermissionRevoked("MCP server disabled");
            };
            return registry->invoke(operation,run,call.name,call.arguments_json,expiry,deadline,cancel,guard,bound);
        }
    };
    std::string inspect(const std::string& id,std::int64_t revision,PersistenceService& store,McpWorkspace& files,
                        McpToolClient::Deadline deadline)const{
        const auto entry=servers_.find(id);
        if(entry==servers_.end()||!access_state(id).first||entry->second.revision!=revision)
            throw Conflict("Refresh MCP settings before checking this server");
        Json report={{"server_id",id},{"revision",revision}};
        try{
            const auto connection=open(id,store,files,deadline,{});
            if(!connection->current())throw Conflict("MCP access changed");
            const auto& peer=connection->client->server();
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
        McpToolClient::Deadline deadline,std::stop_token cancel,Flag admitted={})const{
        auto current=capture(id);
        if(admitted&&admitted!=current)throw Conflict("MCP access changed");
        const auto& server=servers_.at(id);
        if(!server.enabled)throw McpProtocolError("Disabled MCP server");
        return std::make_unique<Connection>(server,id,store,files,deadline,cancel,std::move(current));
    }
};
}

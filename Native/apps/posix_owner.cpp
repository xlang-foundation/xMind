#include "posix_owner.hpp"
#include "agentflow/local_auth.hpp"
#include "agentflow/machine_server.hpp"
#include "../src/native_request_channel.hpp"
#include "../src/posix_key_file.hpp"
#include <array>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <pwd.h>

namespace agentflow {
namespace {
namespace fs=std::filesystem;
fs::path data_folder(){
    const auto home=std::getenv("HOME");
    if(!home||!fs::path(home).is_absolute())throw std::runtime_error("Expected an absolute home directory");
#if defined(__APPLE__)
    return fs::path(home)/"Library/Application Support/XLangFoundation/xMind";
#else
    const auto xdg=std::getenv("XDG_DATA_HOME");
    const auto base=xdg&&fs::path(xdg).is_absolute()?fs::path(xdg):fs::path(home)/".local/share";
    return base/"xlang-foundation/xmind";
#endif
}
void private_folder(const fs::path& path,bool create){
    if(create&&mkdir(path.c_str(),0700)<0&&errno!=EEXIST)
        throw std::system_error(errno,std::generic_category(),"Cannot create private xMind folder");
    struct stat info{};
    if(lstat(path.c_str(),&info)||!S_ISDIR(info.st_mode)||info.st_uid!=geteuid()||(info.st_mode&0077))
        throw std::runtime_error("xMind needs a private owner directory with mode 0700");
}
SecretBytes owner_key(const fs::path& path,bool create){
    struct stat info{};
    if(!lstat(path.c_str(),&info)){
        if(info.st_nlink!=1)throw std::runtime_error("Unexpected hard link to xMind credentials");
        return read_key_file(path.c_str());
    }
    if(errno!=ENOENT||!create)
        throw std::system_error(errno,std::generic_category(),"Cannot locate private xMind credentials");
    {
        std::array<unsigned char,32> entropy{};
#if defined(__APPLE__)
        arc4random_buf(entropy.data(),entropy.size());
#else
        if(getentropy(entropy.data(),entropy.size()))throw std::runtime_error("Cannot generate local credentials");
#endif
        std::array<char,64> encoded{};
        constexpr char hex[]="0123456789abcdef";
        for(std::size_t i=0;i<entropy.size();++i){
            encoded[2*i]=hex[entropy[i]>>4];
            encoded[2*i+1]=hex[entropy[i]&15];
        }
        // The machine lock serializes creation. Publish only a complete key.
        auto temporary=path.string()+".XXXXXX";
        const auto fd=mkstemp(temporary.data());
        if(fd<0)throw std::system_error(errno,std::generic_category(),"Cannot stage local credentials");
        bool ok=fcntl(fd,F_SETFD,FD_CLOEXEC)==0&&fchmod(fd,0600)==0&&
            write(fd,encoded.data(),encoded.size())==static_cast<ssize_t>(encoded.size())&&fsync(fd)==0;
        if(close(fd))ok=false;
        if(ok&&link(temporary.c_str(),path.c_str())!=0)ok=false;
        if(unlink(temporary.c_str())!=0||!ok)throw std::runtime_error("Cannot publish local credentials");
    }
    return read_key_file(path.c_str());
}
std::string owner_token(bool create){
    if(const auto supplied=std::getenv("XMIND_AUTH_TOKEN")){
        validate_local_auth_token(supplied);
        return supplied;
    }
    const auto root=data_folder();
    private_folder(root,false);
    auto bytes=owner_key(root/"owner.key",create);
    std::string value(bytes.view().begin(),bytes.view().end());
    validate_local_auth_token(value);
    return value;
}
}

bool posix_service_installed(){
#if defined(__APPLE__)
    constexpr const char* registrations[]={"/Library/LaunchDaemons/org.xlangfoundation.xmind.plist"};
#else
    constexpr const char* registrations[]={"/etc/systemd/system/xmind.service","/run/systemd/system/xmind.service",
                                          "/usr/local/lib/systemd/system/xmind.service","/usr/lib/systemd/system/xmind.service",
                                          "/lib/systemd/system/xmind.service"};
#endif
    for(const auto* path:registrations){
        struct stat info{};
        if(!lstat(path,&info))return true; // Includes a masked systemd unit.
        if(errno!=ENOENT)throw std::system_error(errno,std::generic_category(),"Cannot check installed service");
    }
    return false;
}
void verify_posix_service_launch(){
    if(getppid()!=1||geteuid()==0||getuid()!=geteuid()||!posix_service_installed())
        throw std::runtime_error("xmind service must run as the registered non-root account under the OS service manager");
#if defined(__linux__)
    std::ifstream cgroup("/proc/self/cgroup");
    std::string line;
    bool managed=false;
    while(std::getline(cgroup,line))if(line.ends_with(":/system.slice/xmind.service"))managed=true;
    if(!managed)throw std::runtime_error("Expected the system xmind.service unit");
#else
    const char* label=std::getenv("XPC_SERVICE_NAME");
    if(!label||std::string_view(label)!="org.xlangfoundation.xmind")
        throw std::runtime_error("Expected the xMind system LaunchDaemon");
#endif
    // A LaunchDaemon need not inherit the interactive user's HOME.
    const auto* account=getpwuid(geteuid());
    if(!account||!account->pw_dir||account->pw_dir[0]!='/'||setenv("HOME",account->pw_dir,1))
        throw std::runtime_error("Cannot determine the service owner's home directory");
}

std::string prepare_posix_owner(std::map<std::string,std::string>& options){
    const auto root=data_folder();
    fs::create_directories(root.parent_path());
    private_folder(root,true);
    private_folder(root/"default",true);
#if defined(__linux__)
    if(!std::getenv("XMIND_CREDENTIAL_KEY_FILE")){
        const auto path=root/"credentials.key";
        (void)owner_key(path,true);
        if(setenv("XMIND_CREDENTIAL_KEY_FILE",path.c_str(),0)!=0)
            throw std::runtime_error("Cannot configure credential storage");
    }
#endif
    // A launcher's working directory is never an implicit grant of access.
    options.emplace("--workspace",(root/"default").string());
    options.emplace("--db",(root/"sessions.sqlite").string());
    options.emplace("--port","0");
    options.emplace("--web-port","0");
    return owner_token(true);
}

LocalProfileConnection connect_posix_owner(const std::string& workspace){
    const auto owner=wait_for_machine_server();
    if(!owner)throw std::runtime_error("No xMind server is ready. Start xmind serve first.");
    const auto token=owner_token(false);
    LocalProfileConnection connection;
    connection.process_id=owner->pid;
    connection.ipc_generation=owner->generation;
    connection.auth=SecretBytes({reinterpret_cast<const std::uint8_t*>(token.data()),token.size()});
    connection.ipc_endpoint="lrpc:"+std::to_string(machine_server_port);
    connection.approved_edits=false;
    X::LrpcDeadline deadline(5000);
    auto session=std::make_shared<NativeRequestSession>(connection);
    const auto port=session->call(session->service["BackendPort"]);
    if(!port.IsInt64()||port.ToInt64()<1||port.ToInt64()>65535||session->protocol!=3||
       session->probe()!=owner->generation)throw std::runtime_error("Incompatible native xMind server");
    session->port=connection.port=static_cast<std::uint16_t>(port.ToInt64());
    connection.request_session->session=std::move(session);
    if(!workspace.empty())connection.workspace=fs::canonical(workspace).string();
    else{
        const auto primary=nlohmann::json::parse(workspace_command(connection,"Info"));
        connection.workspace=primary.at("folders").at(0).at("root").get<std::string>();
    }
    return connection;
}

WorkspaceCommands posix_workspace_commands(const std::vector<ExecutionWorkspaceMetadata>& roots){
    std::vector<WorkspaceGroupRecord> entries;
    for(const auto& root:roots){
        if(!root.configured||root.workspace_id.empty()||root.root.empty())
            throw std::invalid_argument("Invalid workspace binding");
        auto name=fs::path(root.root).filename().string();
        if(name.empty())name=root.root;
        entries.push_back({root.workspace_id,name,root.workspace_id,1,
            {{root.workspace_id,root.workspace_id,root.root,name,0}}});
    }
    if(entries.empty())throw std::invalid_argument("Missing primary workspace");
    return {
        [entries]{return entries;},
        [primary=entries.front()]{return primary;},
        [](const std::string&)->WorkspaceGroupRecord{
            throw std::invalid_argument("This server uses a fixed workspace catalogue");
        },
        [entries](const std::string& folder){
            if(!fs::path(folder).is_absolute()||folder.find('\0')!=std::string::npos)
                throw std::invalid_argument("Expected an absolute working directory");
            const auto path=fs::canonical(folder);
            std::vector<WorkspaceGroupRecord> matches;
            for(const auto& entry:entries){
                const auto relative=path.lexically_relative(entry.folders.front().root);
                if(!relative.empty()&&*relative.begin()!="..")matches.push_back(entry);
            }
            return matches;
        }};
}
}

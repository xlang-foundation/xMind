#include "application_grants.hpp"
#include "agentflow/context_records.hpp"
#include <algorithm>
#include <array>
#include <stdexcept>
#if defined(_WIN32)
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#elif defined(__APPLE__)
#include <stdlib.h>
#else
#include <unistd.h>
#endif

namespace agentflow {
namespace {
using Clock=std::chrono::steady_clock;
std::string random_hex(){
    std::array<unsigned char,32> bytes{};
#if defined(_WIN32)
    if(BCryptGenRandom(nullptr,bytes.data(),static_cast<ULONG>(bytes.size()),BCRYPT_USE_SYSTEM_PREFERRED_RNG)!=0)
        throw RunUnavailable("Application credentials unavailable");
#elif defined(__APPLE__)
    arc4random_buf(bytes.data(),bytes.size());
#else
    if(getentropy(bytes.data(),bytes.size())!=0)throw RunUnavailable("Application credentials unavailable");
#endif
    constexpr char hex[]="0123456789abcdef";
    std::string result;
    result.reserve(64);
    for(auto byte:bytes){result+=hex[byte>>4];result+=hex[byte&15];}
    return result;
}
bool valid_id(std::string_view id){
    return !id.empty()&&id.size()<=128&&
        id.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")==std::string_view::npos;
}
}

bool ApplicationGrant::permits(std::string_view method,std::string_view path,
                               const std::function<bool(const std::string&)>& owns_run)const{
    const bool submit=scope=="submit"||scope=="submit-cancel";
    const bool cancel=scope=="cancel"||scope=="submit-cancel";
    const auto base="/v1/sessions/"+session;
    if(path.starts_with(base)){
        const auto suffix=path.substr(base.size());
        if(suffix=="/inbox")return method=="GET"||(submit&&method=="POST");
        if(suffix.starts_with("/inbox/")&&valid_id(suffix.substr(7)))
            return method=="GET"||(cancel&&method=="DELETE");
        return method=="GET"&&(suffix.empty()||suffix=="/goal"||suffix=="/goal/summary");
    }
    constexpr std::string_view runs="/v1/runs/";
    if(!path.starts_with(runs))return false;
    path.remove_prefix(runs.size());
    const auto end=path.find('/');
    const auto id=path.substr(0,end);
    const auto suffix=path.substr(id.size());
    if(!valid_id(id))return false;
    if(method=="GET"&&(suffix.empty()||suffix=="/events"||suffix=="/events/stream"))
        return owns_run(std::string(id));
    return cancel&&method=="POST"&&suffix=="/cancel"&&owns_run(std::string(id));
}

WorkspaceAdmission ApplicationGrants::binding(RunExecutor* executor){
    if(!executor)throw RunUnavailable("Application access requires an active workspace");
    const auto workspace=executor->execution_workspace();
    const auto membership=executor->workspace_membership_snapshot();
    if(!workspace.configured||workspace.workspace_id.empty()||workspace.authority_id.empty()||
       membership.workspace_id!=workspace.workspace_id||membership.revision<1)
        throw RunUnavailable("Application workspace binding unavailable");
    return {workspace.workspace_id,workspace.authority_id,membership.revision};
}
bool ApplicationGrant::matches(const WorkspaceAdmission& other)const{
    return workspace.workspace_id==other.workspace_id&&workspace.authority_id==other.authority_id&&
           workspace.revision==other.revision&&Clock::now()<deadline;
}
std::pair<ApplicationGrant,std::string> ApplicationGrants::issue(WorkspaceAdmission workspace,
    std::string session,std::string scope,std::int64_t seconds){
    if(!valid_id(session)||session=="active"||seconds<1||seconds>3600||
       (scope!="observe"&&scope!="submit"&&scope!="cancel"&&scope!="submit-cancel"))
        throw std::invalid_argument("Invalid application grant");
    const auto lifetime=std::chrono::seconds(seconds);
    ApplicationGrant grant{random_hex().substr(0,32),std::move(session),std::move(scope),
        std::move(workspace),Clock::now()+lifetime,std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()+lifetime).count()};
    const auto token="xma_"+random_hex();
    const auto digest=context_digest(token);
    std::lock_guard lock(mutex_);
    std::erase_if(grants_,[](const auto& pair){return Clock::now()>=pair.second.deadline;});
    if(grants_.size()>=128)throw RunBusy("Application grant limit reached");
    if(std::any_of(grants_.begin(),grants_.end(),[&](const auto& pair){return pair.second.id==grant.id;})||
       !grants_.emplace(digest,grant).second)throw RunUnavailable("Cannot issue application grant");
    return {grant,token};
}
std::optional<ApplicationGrant> ApplicationGrants::lookup(std::string_view authorization){
    if(!authorization.starts_with("Bearer xma_")||authorization.size()!=75)return {};
    const auto digest=context_digest(authorization.substr(7));
    std::lock_guard lock(mutex_);
    const auto found=grants_.find(digest);
    if(found==grants_.end())return {};
    if(Clock::now()>=found->second.deadline){grants_.erase(found);return {};}
    return found->second;
}
bool ApplicationGrants::revoke(const std::string& id){
    std::lock_guard lock(mutex_);
    return std::erase_if(grants_,[&](const auto& pair){return pair.second.id==id;})!=0;
}
void ApplicationGrants::forget_session(const std::string& session){
    std::lock_guard lock(mutex_);
    std::erase_if(grants_,[&](const auto& pair){return pair.second.session==session;});
}
}

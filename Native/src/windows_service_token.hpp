#pragma once

#include <windows.h>
#include <stdexcept>
#include <vector>

namespace agentflow::windows_service {

inline std::vector<BYTE> token_information(HANDLE token,TOKEN_INFORMATION_CLASS kind){
    DWORD bytes=0;
    if(GetTokenInformation(token,kind,nullptr,0,&bytes)||GetLastError()!=ERROR_INSUFFICIENT_BUFFER||
       !bytes||bytes>1024*1024)
        throw std::runtime_error("Cannot size xMind service token information");
    std::vector<BYTE> data(bytes);
    if(!GetTokenInformation(token,kind,data.data(),bytes,&bytes))
        throw std::runtime_error("Cannot inspect the xMind service token");
    return data;
}

inline bool permitted_owner(PSID user,const TOKEN_GROUPS& groups){
    if(!IsValidSid(user)||IsWellKnownSid(user,WinLocalSystemSid)||
       IsWellKnownSid(user,WinLocalServiceSid)||IsWellKnownSid(user,WinNetworkServiceSid))return false;
    for(DWORD i=0;i<groups.GroupCount;++i){
        const auto& group=groups.Groups[i];
        // A disabled group can be re-enabled. A deny-only SID cannot.
        if(!(group.Attributes&SE_GROUP_USE_FOR_DENY_ONLY)&&
           IsWellKnownSid(group.Sid,WinBuiltinAdministratorsSid))return false;
    }
    return true;
}

inline bool permitted_owner(HANDLE token){
    const auto user=token_information(token,TokenUser);
    const auto groups=token_information(token,TokenGroups);
    return permitted_owner(reinterpret_cast<const TOKEN_USER*>(user.data())->User.Sid,
                           *reinterpret_cast<const TOKEN_GROUPS*>(groups.data()));
}

// SCM can add privileges even for the same account that owns the store.
// Remove surplus privileges before opening that store or starting workers.
// Merely disabling privileges would allow child processes to re-enable them.
inline void restrict_privileges(HANDLE token){
    LUID traverse{};
    if(!LookupPrivilegeValueW(nullptr,L"SeChangeNotifyPrivilege",&traverse))
        throw std::runtime_error("Cannot resolve the Windows traversal privilege");
    const auto is_traverse=[&](const LUID& id){
        return id.LowPart==traverse.LowPart&&id.HighPart==traverse.HighPart;
    };
    auto data=token_information(token,TokenPrivileges);
    auto& privileges=*reinterpret_cast<TOKEN_PRIVILEGES*>(data.data());
    DWORD remove=0;
    for(DWORD i=0;i<privileges.PrivilegeCount;++i){
        const auto id=privileges.Privileges[i].Luid;
        if(!is_traverse(id))privileges.Privileges[remove++]={id,SE_PRIVILEGE_REMOVED};
    }
    if(!remove)return;
    privileges.PrivilegeCount=remove;
    if(!AdjustTokenPrivileges(token,FALSE,&privileges,0,nullptr,nullptr)||GetLastError()!=ERROR_SUCCESS)
        throw std::runtime_error("Cannot restrict xMind service privileges");
    const auto check=token_information(token,TokenPrivileges);
    const auto& remaining=*reinterpret_cast<const TOKEN_PRIVILEGES*>(check.data());
    for(DWORD i=0;i<remaining.PrivilegeCount;++i)
        if(!is_traverse(remaining.Privileges[i].Luid))
            throw std::runtime_error("Unexpected privilege in xMind service token");
}

inline void restrict_service_process(){
    struct Token {
        HANDLE handle=nullptr;
        ~Token(){if(handle)CloseHandle(handle);}
    } token;
    if(!OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY|TOKEN_ADJUST_PRIVILEGES,&token.handle)||
       !permitted_owner(token.handle))
        throw std::runtime_error("xMind service requires a non-administrative data owner");
    restrict_privileges(token.handle);
}

}

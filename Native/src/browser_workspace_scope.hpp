#pragma once
#include "httplib.h"
#include <string_view>

namespace agentflow {
// Browser cookies are shared across tabs. The tab's selection is an assertion,
// never routing authority. Resolve the credential first and reject disagreement.
inline bool browser_workspace_matches(const httplib::Request& request,
                                      std::string_view bound,bool embedded){
    constexpr auto header="X-XMind-Workspace";
    const auto count=request.get_header_value_count(header);
    if(count)return count==1&&!bound.empty()&&request.get_header_value(header)==bound;
    if(!embedded)return true; // Older direct view adapters do not share browser cookies.

    // A tab must be able to establish its initial identity, change its own
    // selection or disconnect before it has a workspace-bound API client.
    const auto& path=request.path;
    if(request.method=="GET")
        return path=="/v1/health"||path=="/v1/workspace"||path=="/v1/workspaces"||
               path=="/v1/workspaces/sessions";
    if(request.method!="POST")return false;
    return path=="/v1/view-sessions/current"||path=="/v1/view-sessions/revoke"||
           path=="/v1/workspaces/select"||path=="/v1/workspaces/create"||
           path=="/v1/workspaces/rename"||path=="/v1/workspaces/add"||
           path=="/v1/workspaces/pick"||path=="/v1/workspaces/storage";
}
}

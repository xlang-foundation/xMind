#pragma once
#include "agentflow/run_executor.hpp"
#include <map>
#include <functional>
#include <memory>
#include <string>

namespace agentflow {
class HttpServer;
class PosixProviderSetup;
class PersistenceService;
std::unique_ptr<RunExecutor> open_web_workspace(const std::string& root);
bool run_posix_web(HttpServer& server, PersistenceService& persistence, RunExecutor& workspace,
                   PosixProviderSetup* profiles, int backend_port, const std::string& token,
                   const std::map<std::string,std::string>& options,const std::function<void(int)>& ready);
}

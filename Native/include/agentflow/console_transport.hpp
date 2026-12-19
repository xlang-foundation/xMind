#pragma once
#include "httplib.h"
#include <memory>
#include <string>
#include <stdexcept>
#if defined(_WIN32)
#include "agentflow/workspace_tools.hpp"
#endif
namespace agentflow {
struct ConsoleScopeDenied:std::runtime_error{using std::runtime_error::runtime_error;};
// Client-side connection pinning. The backend still owns admission and effects.
// No persistence or agent execution occurs in this transport.
class ConsoleTransport {
public:
    ConsoleTransport(int port,const std::string& workspace);
    const std::string& workspace_id()const{return workspace_id_;}
    const std::string& workspace_root()const{return root_;}
    bool matches_authority(const std::string& value)const{return !authority_.empty()&&authority_==value;}
    httplib::Result Get(const std::string& route,const httplib::Headers& headers);
    httplib::Result Post(const std::string& route,const httplib::Headers& headers,
        const std::string& body,const std::string& content_type);
    httplib::Result Delete(const std::string& route,const httplib::Headers& headers);
    void set_connection_timeout(int seconds,int micros){client_.set_connection_timeout(seconds,micros);}
    void set_read_timeout(int seconds,int micros){client_.set_read_timeout(seconds,micros);}
    void set_write_timeout(int seconds,int micros){client_.set_write_timeout(seconds,micros);}
    void set_follow_location(bool value){client_.set_follow_location(value);}
private:
    void verify(const httplib::Headers& headers);
    httplib::Client client_;
#if defined(_WIN32)
    std::unique_ptr<WorkspaceTools> workspace_;
#endif
    std::string workspace_id_,root_,authority_,prefix_;
};
}

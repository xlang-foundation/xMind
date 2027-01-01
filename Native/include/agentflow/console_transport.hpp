#pragma once
#include "httplib.h"
#include <functional>
#include <cstdint>
#include <iosfwd>
#include <memory>
#include <string>
#include <stdexcept>
#if defined(_WIN32)
#include "agentflow/workspace_tools.hpp"
#endif
namespace agentflow {
struct LocalProfileConnection;
struct ConsoleScopeDenied:std::runtime_error{using std::runtime_error::runtime_error;};
// Client-side connection pinning. The backend still owns admission and effects.
// No persistence or agent execution occurs in this transport.
class ConsoleTransport {
public:
    ConsoleTransport(int port,const std::string& workspace,
                     std::shared_ptr<const LocalProfileConnection> owner={});
    // Terminal input and observation share the authenticated generation.
    ConsoleTransport sibling()const;
    const std::string& workspace_id()const{return workspace_id_;}
    const std::string& workspace_root()const{return root_;}
    bool matches_authority(const std::string& value)const{return !authority_.empty()&&authority_==value;}
    httplib::Result Get(const std::string& route,const httplib::Headers& headers);
    // Only a watch may repeat its current read after a proven owner exit.
    using Reconnect=std::function<std::shared_ptr<const LocalProfileConnection>(const LocalProfileConnection&)>;
    void set_observer_reconnect(Reconnect reconnect){reconnect_=std::move(reconnect);}
    httplib::Result Observe(const std::string& route,const httplib::Headers& headers);
    httplib::Result Post(const std::string& route,const httplib::Headers& headers,
        const std::string& body,const std::string& content_type);
    httplib::Result Delete(const std::string& route,const httplib::Headers& headers);
    void set_connection_timeout(int seconds,int micros){client_.set_connection_timeout(seconds,micros);}
    void set_read_timeout(int seconds,int micros){
        timeout_=std::chrono::seconds(seconds)+std::chrono::microseconds(micros);
        client_.set_read_timeout(seconds,micros);
    }
    void set_write_timeout(int seconds,int micros){client_.set_write_timeout(seconds,micros);}
    void set_follow_location(bool value){client_.set_follow_location(value);}
private:
    httplib::Result request(const std::string& method,const std::string& target,
        const httplib::Headers& headers,const std::string& body={},const std::string& type={});
    int port_;
    std::shared_ptr<const LocalProfileConnection> owner_;
    Reconnect reconnect_;
    std::chrono::microseconds timeout_=std::chrono::seconds(60);
    void verify(const httplib::Headers& headers);
    httplib::Client client_;
#if defined(_WIN32)
    std::unique_ptr<WorkspaceTools> workspace_;
#endif
    std::string workspace_id_,root_,authority_,prefix_;
};
int watch_jsonl(ConsoleTransport& client,const httplib::Headers& headers,std::ostream& output,std::ostream& errors,
                const std::string& run,std::int64_t cursor,std::string session={},std::string request_id={},
                bool stop_on_input=false,bool diagnostics=false,bool tool_receipts=false,bool search_coverage=false);
}

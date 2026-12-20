#pragma once
#include "desktop_agent_contract.hpp"
#include <chrono>
#include <memory>
#include <string>
#include <utility>

namespace agentflow::desktop {
using Clock=std::chrono::steady_clock;

// Native references stay in the peer. No titles, screen captures, clipboard
// contents, document text or OS handles are returned to the caller.
enum class Insertion {stopped, attempted, uncertain};
struct Target {
    virtual ~Target()=default;
    virtual bool current() const=0;
    virtual bool empty() const=0;
    virtual Insertion insert(std::string_view text,Clock::time_point deadline)=0;
    virtual bool matches(std::string_view text) const=0;
};
struct Adapter {
    virtual ~Adapter()=default;
    virtual std::string application() const=0;
    virtual bool session_active() const=0;
    virtual bool permitted() const=0;
    virtual std::unique_ptr<Target> focused() const=0;
    virtual std::string nonce() const=0;
};
inline bool document_name(std::string_view name){
    return name.size()>4 && name.size()<=120 && name.front()!='.' && name.ends_with(".txt") &&
        name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_ .")==name.npos;
}
inline Json error(const char* reason){return {{"error",reason}};}

class Session {
    Adapter& adapter;
    const std::string document;
    const bool writable;
    const bool agent;
    bool released=false;
    std::unique_ptr<Target> selection;
    Clock::time_point expires{};
    std::string ticket;
public:
    Session(Adapter& native,std::string name,bool allow,bool agent_mode=false):
        adapter(native),document(std::move(name)),writable(allow&&!agent_mode),agent(agent_mode){
        if(!document.empty()&&!document_name(document))throw std::invalid_argument("Invalid desktop document");
    }
    void release(){released=true;selection.reset();ticket.clear();}
    Json tool() const {
        if(agent)return {{"name","desktop_use"},{"description","Read-only desktop permission and target checks."},
                         {"inputSchema",agent_schema(!document.empty())}};
        Json actions={"status","release"};
        Json properties=Json::object();
        if(!document.empty()&&!released){
            actions.push_back("inspect");
            if(writable){
                actions.push_back("insert");
                properties["ticket"]={{"type","string"},{"minLength",32},{"maxLength",32}};
                properties["text"]={{"type","string"},{"minLength",1},{"maxLength",4096}};
            }
        }
        properties["action"]={{"type","string"},{"enum",actions}};
        return {{"name","desktop_use"},
                {"description","Check desktop access with status. Target: "+
                    (document.empty()?std::string("none"):adapter.application()+" / "+document)+
                    (writable&&!released?" Inspect the focused empty document before inserting non-sensitive fixture text once. Use its fresh ticket. Insertion does not confirm a disk save.":" Read only.")+
                    " Release stops access until restart."},
                {"inputSchema",{{"type","object"},{"required",Json::array({"action"})},
                                {"properties",properties},{"additionalProperties",false}}}};
    }
    Json invoke(const Json& args,Clock::time_point now=Clock::now()){
        if(!agent)return perform(args,now);
        if(!agent_arguments(args,document))return error("invalid_arguments");
        auto result=perform({{"action",args.at("action")}},now);
        // A read-only observation of unavailable access is a completed check.
        if(result.contains("error")&&(result["error"]=="accessibility_denied"||result["error"]=="target_unavailable"||
                                     result["error"]=="session_unavailable"))
            return {{"available",false},{"reason",result.at("error")}};
        return result;
    }
private:
    // Called only after checking the session. Recheck after native reads,
    // since the user can take over while the application is responding.
    bool still_blank_and_focused(const Target& target) const {
        return adapter.permitted()&&target.current()&&target.empty()&&
               adapter.session_active()&&adapter.permitted()&&target.current()&&Clock::now()<expires;
    }
    Json perform(const Json& args,Clock::time_point now){
        if(released)return error("released");
        if(!args.is_object()||!args.contains("action")||!args["action"].is_string())return error("invalid_arguments");
        const auto& action=args.at("action");
        if(action=="release"&&args.size()==1){release();return {{"released",true}};}
        if(action=="status"&&args.size()==1){
            const bool permitted=adapter.permitted();
            bool enabled=!document.empty()&&writable&&permitted&&adapter.session_active();
            if(enabled&&selection&&(now>=expires||!still_blank_and_focused(*selection))){
                release();
                enabled=false;
            }
            if(!enabled){selection.reset();ticket.clear();}
            return {{"accessibility",permitted},{"bound",!document.empty()},{"input_enabled",enabled}};
        }
        if(document.empty())return error("no_document");
        if(action=="inspect"&&args.size()==1){
            selection.reset();ticket.clear();
            if(!adapter.session_active())return error("session_unavailable");
            if(!adapter.permitted())return error("accessibility_denied");
            auto target=adapter.focused();
            if(!target||!target->current())return error("target_unavailable");
            const bool blank=target->empty();
            if(!adapter.session_active())return error("session_unavailable");
            if(!adapter.permitted())return error("accessibility_denied");
            if(!target->current())return error("target_unavailable");
            Json result={{"application",adapter.application()},{"document",document},{"empty",blank}};
            if(blank&&writable){
                ticket=adapter.nonce();
                expires=now+std::chrono::seconds(30);
                selection=std::move(target);
                result["ticket"]=ticket;
            }
            return result;
        }
        if(action!="insert"||!writable)return error("action_unavailable");
        auto target=std::move(selection);
        const auto expected=std::exchange(ticket,{});
        if(args.size()!=3||!args.contains("ticket")||!args.contains("text")||!args["text"].is_string())
            return error("invalid_arguments");
        const auto& text=args["text"].get_ref<const std::string&>();
        if(text.empty()||text.size()>4096||text.find('\0')!=text.npos)return error("invalid_arguments");
        if(!target||expected.empty()||args["ticket"]!=expected||now>=expires)return error("inspect_again");
        if(!adapter.session_active()){release();return error("session_unavailable");}
        if(!still_blank_and_focused(*target)){
            release();return error("target_changed");
        }
        // One effect per connection. Never retry after a missing acknowledgement.
        release();
        const auto outcome=target->insert(text,expires);
        if(outcome==Insertion::stopped)return error("stopped_before_input");
        if(outcome!=Insertion::attempted||!adapter.session_active()||!adapter.permitted()||!target->current()||!target->matches(text)||
           !adapter.session_active()||!adapter.permitted()||!target->current())
            return error("input_outcome_uncertain");
        return {{"editor_verified",true},{"save_verified",false}};
    }
};
} // namespace agentflow::desktop

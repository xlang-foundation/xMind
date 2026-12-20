#include "../src/desktop_control.hpp"
#include <iostream>

using namespace agentflow::desktop;
static void check(bool ok){if(!ok)throw std::runtime_error("desktop contract failed");}

namespace {
struct State {
    bool active=true,permitted=true,focused=true,blank=true,confirmed=true,ack=true,stopped=false;
    int active_checks=0,inactive_at=0,focus_checks=0,lose_focus_at=0,inserts=0,inspections=0;
    enum class Change {none,focus,permission,session};
    Change on_empty=Change::none,on_match=Change::none;
    void change(Change event){
        if(event==Change::focus)focused=false;
        if(event==Change::permission)permitted=false;
        if(event==Change::session)active=false;
    }
    std::string value;
};
struct Control final: Target {
    State& s;
    explicit Control(State& state):s(state){}
    bool current() const override {return s.focused&&++s.focus_checks!=s.lose_focus_at;}
    bool empty() const override {s.change(s.on_empty);return s.blank;}
    Insertion insert(std::string_view text,Clock::time_point) override {
        if(s.stopped)return Insertion::stopped;
        ++s.inserts;s.value=text;
        return s.ack?Insertion::attempted:Insertion::uncertain;
    }
    bool matches(std::string_view text) const override {s.change(s.on_match);return s.confirmed&&text==s.value;}
};
struct Fake final: Adapter {
    mutable State s;
    std::string application() const override {
#ifdef __linux__
        return "Mousepad";
#else
        return "TextEdit";
#endif
    }
    bool session_active() const override {return s.active&&++s.active_checks!=s.inactive_at;}
    bool permitted() const override {return s.permitted;}
    std::unique_ptr<Target> focused() const override {
        s.inspections++;
        return std::make_unique<Control>(s);
    }
    std::string nonce() const override {return std::string(32,'a'+s.inspections);}
};
}
int main(){
    for(auto name:{"","../fixture.txt","/temp.txt","name.js","foo.txt/../file.txt","file.txt\n","a\\x.txt",".hidden.txt"})
        check(!document_name(name));
    const Json inspect={{"action","inspect"}},release={{"action","release"}};
    Json write={{"action","insert"},{"text","fixture 雪\n"},{"ticket",std::string(32,'b')}};
    {
        Fake native;
        Session read(native,"A fixture.txt",false);
        check(!read.invoke(inspect).contains("ticket"));
        check(read.invoke(write)==error("action_unavailable"));
        check(read.tool().at("inputSchema").dump().find("insert")==std::string::npos);
        native.s.permitted=false;
        check(read.invoke(inspect)==error("accessibility_denied")&&native.s.inspections==1);
        check(read.invoke(release).at("released")==true&&read.invoke(inspect)==error("released"));
    }
    {
        Fake native;
        Session unbound(native,"",false,true);
        const Json status={{"action","status"}};
        check(agent_result(status,unbound.invoke(status),""));
#ifdef __linux__
        check(status_summary({{"accessibility",false},{"bound",false},{"input_enabled",false}})==
            "Linux AT-SPI is unavailable. No document is selected. Typing is disabled for this read-only connection.");
        check(status_summary({{"accessibility",true},{"bound",true},{"input_enabled",false}})==
            "Linux AT-SPI is available. A document is selected. Typing is disabled for this read-only connection.");
#else
        check(status_summary({{"accessibility",false},{"bound",false},{"input_enabled",false}})==
            "macOS Accessibility is not granted. No document is selected. Typing is disabled for this read-only connection.");
        check(status_summary({{"accessibility",true},{"bound",true},{"input_enabled",false}})==
            "macOS Accessibility is granted. A document is selected. Typing is disabled for this read-only connection.");
#endif
        check(status_summary({{"error","failed"}}).empty());
        check(status_summary({{"accessibility",true},{"bound",true},{"input_enabled",true}}).empty());
        check(unbound.tool().at("inputSchema")==agent_schema(false));
        check(unbound.invoke(inspect)==error("invalid_arguments"));
        Session bound(native,"Test.txt",true,true);
        const Json query={{"action","inspect"},{"document","Test.txt"}};
        check(bound.tool().at("inputSchema")==agent_schema(true));
        check(bound.invoke(write)==error("invalid_arguments"));
        check(bound.invoke({{"action","inspect"},{"document","Other.txt"}})==error("invalid_arguments"));
        check(bound.invoke({{"action","status"},{"text","PRIVATE"}})==error("invalid_arguments"));
        check(native.s.inspections==0);
        auto result=bound.invoke(query);
        check(agent_result(query,result,"Test.txt")&&!result.contains("ticket"));
        result["text"]="PRIVATE";
        check(!agent_result(query,result,"Test.txt"));
        native.s.permitted=false;
        check(agent_result(query,bound.invoke(query),"Test.txt"));
        check(!agent_result(status,{{"accessibility",true},{"input_enabled",true},{"bound",true}},"Test.txt"));
        check(native.s.inserts==0);
    }
    {
        Fake native;
        native.s.active=false;
        Session agent(native,"fixture.txt",false,true);
        const Json query={{"action","inspect"},{"document","fixture.txt"}};
        const auto result=agent.invoke(query);
        check(agent_result(query,result,"fixture.txt")&&result.at("reason")=="session_unavailable");
        check(native.s.inspections==0);
    }
    for(int mode=0;mode<5;++mode){
        Fake native;
        Session session(native,"fixture.txt",true);
        auto& s=native.s;
        if(mode==0){
            s.inactive_at=2; // session changed during observation
            check(session.invoke(inspect)==error("session_unavailable"));
        }else{
            check(session.invoke(inspect).contains("ticket"));
            if(mode==1)s.active=false;
            if(mode==2||mode==3){
                if(mode==2)s.active=false;
                else s.permitted=false;
                check(session.invoke({{"action","status"}}).at("input_enabled")==false);
                s.active=s.permitted=true;
            }
            if(mode==4)s.inactive_at=s.active_checks+3; // lost after dispatch
        }
        const auto result=session.invoke(write);
        check(result==error(mode==4?"input_outcome_uncertain":mode==1?"session_unavailable":"inspect_again"));
        s.active=true;
        check(session.invoke(write).contains("error")&&s.inserts==(mode==4?1:0));
    }
    // Returning to the same blank editor must not restore a ticket after
    // a status poll observed another window or a user edit.
    for(int mode=0;mode<3;++mode){
        Fake native;
        Session session(native,"fixture.txt",true);
        check(session.invoke(inspect).contains("ticket"));
        auto& s=native.s;
        if(mode==0)s.focused=false;
        if(mode==1)s.blank=false;
        if(mode==2)s.on_empty=State::Change::focus;
        const auto status=session.invoke({{"action","status"}});
        s.focused=s.blank=true;
        s.on_empty=State::Change::none;
        check(session.invoke(write)==error("released")&&s.inserts==0);
        check(status.at("input_enabled")==false);
    }
    // A native control read can block while the user switches windows,
    // revokes permission or locks the screen.
    for(auto change:{State::Change::focus,State::Change::permission,State::Change::session}){
        for(int phase=0;phase<3;++phase){
            Fake native;
            auto& s=native.s;
            Session session(native,"fixture.txt",true);
            if(phase==0)s.on_empty=change;
            auto observed=session.invoke(inspect);
            if(phase==0){
                check(observed.contains("error")&&!observed.contains("ticket"));
                s.focused=s.permitted=s.active=true;
                check(session.invoke(write)==error("inspect_again")&&s.inserts==0);
                continue;
            }
            check(observed.at("ticket")==write["ticket"]);
            if(phase==1)s.on_empty=change;
            else s.on_match=change;
            const auto result=session.invoke(write);
            if(phase==1)check(result.contains("error")&&s.inserts==0);
            else check(result==error("input_outcome_uncertain")&&s.inserts==1);
            check(session.invoke(write)==error("released"));
        }
    }
    for(int mode=0;mode<14;mode++){
        Fake native;
        auto& s=native.s;
        Session session(native,"fixture.txt",true);
        const auto now=Clock::now();
        auto request=write;
        check(session.invoke(inspect,now).at("ticket")==request["ticket"]);
        switch(mode){
            case 0:s.focused=false;break;
            case 1:s.permitted=false;break;
            case 2:s.blank=false;break;
            case 3:s.lose_focus_at=4;break;
            case 4:request["app"]="other";break;
            case 5:request["text"]=std::string(4097,'x');break;
            case 6:session.invoke(inspect,now);break;
            case 7:session.release();break;
            case 8:break; // expiry
            case 9:s.confirmed=false;break;
            case 10:s.ack=false;break;
            case 11:break; // verified insertion
            case 12:s.stopped=true;break;
            case 13:s.lose_focus_at=5;break;
        }
        auto result=session.invoke(request,now+std::chrono::seconds(mode==8?30:1));
        if(mode<=8)check(result.contains("error")&&s.inserts==0);
        else if(mode==12)check(result==error("stopped_before_input")&&s.inserts==0);
        else if(mode<11||mode==13)check(result==error("input_outcome_uncertain")&&s.inserts==1);
        else check(result.at("editor_verified")==true&&result.at("save_verified")==false&&s.value==request["text"].get<std::string>());
        check(result.dump().find("fixture")==std::string::npos);
        check(session.invoke(write).contains("error"));
        check(s.inserts==(mode>8&&mode!=12?1:0));
    }
    std::cout<<"desktop target, lease, takeover, verification and replay checks passed\n";
}

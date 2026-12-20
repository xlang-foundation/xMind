#pragma once
#include "desktop_control.hpp"
#include <atspi/atspi.h>
#include <cstring>
#include <filesystem>
#include <fcntl.h>
#include <poll.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

// Linux X11 / Mousepad. The caller owns the session and permission checks.
// Address a single editable AT-SPI object. Never synthesize desktop keystrokes.
namespace agentflow::desktop::atspi {
struct Unref {void operator()(void* p)const{g_object_unref(p);}};
template<class T> using Ref=std::unique_ptr<T,Unref>;
using Node=Ref<AtspiAccessible>;
struct Free {void operator()(void* p)const{g_free(p);}};
struct Fd {
    int value;
    explicit Fd(int fd):value(fd){}
    Fd(const Fd&)=delete;
    ~Fd(){if(value>=0)close(value);}
    bool live() const {
        pollfd p{value,POLLIN,0};
        return value>=0&&poll(&p,1,0)==0;
    }
};
inline bool state(AtspiAccessible* a,AtspiStateType flag){
    Ref<AtspiStateSet> states(atspi_accessible_get_state_set(a));
    return states&&atspi_state_set_contains(states.get(),flag);
}
inline Node child(AtspiAccessible* parent,AtspiRole role,unsigned pid){
    if(!parent)return {};
    atspi_accessible_clear_cache(parent);
    const int count=atspi_accessible_get_child_count(parent,nullptr);
    if(count<1||count>128)return {};
    Node result;
    for(int i=0;i<count;i++){
        Node n(atspi_accessible_get_child_at_index(parent,i,nullptr));
        if(!n)return {};
        atspi_accessible_clear_cache(n.get());
        if(atspi_accessible_get_role(n.get(),nullptr)!=role||
           atspi_accessible_get_process_id(n.get(),nullptr)!=pid)continue;
        if(result)return {};
        result=std::move(n);
    }
    return result;
}
inline int count(AtspiText* text){
    GError* error=nullptr;
    int n=atspi_text_get_character_count(text,&error);
    if(!error)return n;
    g_error_free(error);
    return -1;
}
class Mousepad final:public Target {
    const unsigned pid;
    const Fd process,file;
    const std::string path,title;
    Node window,area;
    AtspiRect bounds{};
    // Restrict binding to an explicitly launched, single-file instance.
    // A matching caption alone does not establish which file was opened.
    bool launched_for(const std::string& proc) const {
        Fd args(open((proc+"/cmdline").c_str(),O_RDONLY|O_CLOEXEC));
        char buffer[8192];
        auto size=read(args.value,buffer,sizeof(buffer));
        if(size<=0||size==sizeof(buffer))return false;
        std::string_view command(buffer,static_cast<size_t>(size));
        const auto end=command.find('\0');
        if(end==command.npos)return false;
        auto executable=command.substr(0,end);
        std::string expected="--disable-server";
        expected+='\0';
        expected+=path;
        expected+='\0';
        return (executable=="mousepad"||executable=="/usr/bin/mousepad")&&command.substr(end+1)==expected;
    }
    bool valid() const {
        struct stat held{},named{},exe{},installed{},owner{};
        const auto proc="/proc/"+std::to_string(pid);
        return process.live()&&launched_for(proc)&&stat(proc.c_str(),&owner)==0&&owner.st_uid==geteuid()&&
            stat((proc+"/exe").c_str(),&exe)==0&&stat("/usr/bin/mousepad",&installed)==0&&
            installed.st_uid==0&&!(installed.st_mode&0022)&&
            exe.st_dev==installed.st_dev&&exe.st_ino==installed.st_ino&&
            fstat(file.value,&held)==0&&lstat(path.c_str(),&named)==0&&
            S_ISREG(held.st_mode)&&held.st_uid==geteuid()&&held.st_nlink==1&&
            held.st_dev==named.st_dev&&held.st_ino==named.st_ino;
    }
    bool locate(Node& frame,Node& control,AtspiRect& rect,bool edited) const {
        if(!valid())return false;
        Node root(atspi_get_desktop(0));
        auto app=child(root.get(),ATSPI_ROLE_APPLICATION,pid);
        frame=child(app.get(),ATSPI_ROLE_FRAME,pid);
        if(!frame||!state(frame.get(),ATSPI_STATE_ACTIVE))return false;
        std::unique_ptr<char,Free> caption(atspi_accessible_get_name(frame.get(),nullptr));
        if(!caption||!(title==caption.get()||(edited&&"*"+title==caption.get())))return false;
        Ref<AtspiComponent> component(atspi_accessible_get_component_iface(frame.get()));
        if(!component)return false;
        std::unique_ptr<AtspiRect,Free> r(atspi_component_get_extents(component.get(),ATSPI_COORD_TYPE_SCREEN,nullptr));
        if(!r||r->width<=0||r->height<=0)return false;
        rect=*r;
        auto item=child(frame.get(),ATSPI_ROLE_FILLER,pid);
        for(auto role:{ATSPI_ROLE_PAGE_TAB_LIST,ATSPI_ROLE_PAGE_TAB,ATSPI_ROLE_SCROLL_PANE,ATSPI_ROLE_TEXT})
            item=child(item.get(),role,pid);
        if(!item||!state(item.get(),ATSPI_STATE_FOCUSED)||!state(item.get(),ATSPI_STATE_EDITABLE)||
           !state(item.get(),ATSPI_STATE_SHOWING)||!state(item.get(),ATSPI_STATE_ENABLED))return false;
        control=std::move(item);
        return valid();
    }
    bool attempted=false;
    const Adapter& session;
public:
    Mousepad(const Adapter& owner,unsigned id,const std::string& name):
        pid(id),process(syscall(SYS_pidfd_open,id,0)),
        file(document_name(name)?open(name.c_str(),O_RDONLY|O_NONBLOCK|O_NOFOLLOW|O_CLOEXEC):-1),
        path((std::filesystem::current_path()/name).string()),
        title((path.starts_with(std::string(g_get_home_dir())+"/")?"~"+path.substr(strlen(g_get_home_dir())):path)+" - Mousepad"),
        session(owner){
        if(!locate(window,area,bounds,false))area.reset();
    }
    bool current() const override {
        Node frame,control;
        AtspiRect r{};
        return area&&locate(frame,control,r,attempted)&&frame==window&&control==area&&
            r.x==bounds.x&&r.y==bounds.y&&r.width==bounds.width&&r.height==bounds.height;
    }
    bool empty() const override {
        struct stat st{};
        if(!area||!valid()||fstat(file.value,&st)||st.st_size)return false;
        Ref<AtspiText> text(atspi_accessible_get_text_iface(area.get()));
        return text&&count(text.get())==0;
    }
    Insertion insert(std::string_view value,Clock::time_point deadline) override {
        if(attempted||!current()||!empty()||!g_utf8_validate(value.data(),value.size(),nullptr))return Insertion::stopped;
        Ref<AtspiEditableText> edit(atspi_accessible_get_editable_text_iface(area.get()));
        const std::string bytes(value);
        pollfd control{STDIN_FILENO,POLLIN,0};
        if(!edit||!session.session_active()||!session.permitted()||!current()||!empty()||
           !session.session_active()||!state(area.get(),ATSPI_STATE_FOCUSED)||
           poll(&control,1,0)!=0||Clock::now()>=deadline)return Insertion::stopped;
        attempted=true;
        return atspi_editable_text_insert_text(edit.get(),0,bytes.c_str(),bytes.size(),nullptr)
            ?Insertion::attempted:Insertion::uncertain;
    }
    bool matches(std::string_view value) const override {
        if(!attempted||!current())return false;
        Ref<AtspiText> text(atspi_accessible_get_text_iface(area.get()));
        auto length=g_utf8_strlen(value.data(),value.size());
        if(!text||count(text.get())!=length)return false;
        std::unique_ptr<char,Free> actual(atspi_text_get_text(text.get(),0,length,nullptr));
        return actual&&value==actual.get();
    }
};
} // namespace agentflow::desktop::atspi

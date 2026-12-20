#include "desktop_linux.hpp"
#include "desktop_stdio.hpp"
#include <charconv>
#include <gio/gio.h>

namespace agentflow::desktop {
namespace {
using Variant=std::unique_ptr<GVariant,decltype(&g_variant_unref)>;
Variant call(GDBusConnection* bus,const char* path,const char* interface,const char* method,
             GVariant* args,const GVariantType* type){
    return Variant(g_dbus_connection_call_sync(bus,"org.freedesktop.login1",path,interface,
        method,args,type,G_DBUS_CALL_FLAGS_NO_AUTO_START,350,nullptr,nullptr),g_variant_unref);
}
struct Local final:LinuxAdapter {
    using LinuxAdapter::LinuxAdapter;
    bool session_active() const override {
        const char* display=getenv("DISPLAY");
        if(!display||display[0]!=':'||geteuid()==0||getenv("WAYLAND_DISPLAY")||getenv("DBUS_SYSTEM_BUS_ADDRESS"))return false;
        atspi::Ref<GDBusConnection> bus(g_bus_get_sync(G_BUS_TYPE_SYSTEM,nullptr,nullptr));
        if(!bus)return false;
        auto session=call(bus.get(),"/org/freedesktop/login1","org.freedesktop.login1.Manager",
                          "GetSessionByPID",g_variant_new("(u)",guint32(getpid())),G_VARIANT_TYPE("(o)"));
        if(!session)return false;
        auto editor=call(bus.get(),"/org/freedesktop/login1","org.freedesktop.login1.Manager",
                         "GetSessionByPID",g_variant_new("(u)",guint32(pid)),G_VARIANT_TYPE("(o)"));
        if(!editor||!g_variant_equal(session.get(),editor.get()))return false;
        const char* path=nullptr;
        g_variant_get(session.get(),"(&o)",&path);
        auto properties=call(bus.get(),path,"org.freedesktop.DBus.Properties","GetAll",
                             g_variant_new("(s)","org.freedesktop.login1.Session"),G_VARIANT_TYPE("(a{sv})"));
        if(!properties)return false;
        Variant p(g_variant_get_child_value(properties.get(),0),g_variant_unref);
        gboolean active=false,remote=true,locked=true;
        guint32 uid=0;
        const char *user_path=nullptr,*type=nullptr,*screen=nullptr;
        return g_variant_lookup(p.get(),"User","(u&o)",&uid,&user_path)&&uid==geteuid()&&
            g_variant_lookup(p.get(),"Active","b",&active)&&active&&
            g_variant_lookup(p.get(),"Remote","b",&remote)&&!remote&&
            g_variant_lookup(p.get(),"LockedHint","b",&locked)&&!locked&&
            g_variant_lookup(p.get(),"Type","&s",&type)&&std::string_view(type)=="x11"&&
            g_variant_lookup(p.get(),"Display","&s",&screen)&&std::string_view(screen)==display;
    }
};
}
}
int main(int argc,char** argv){
    using namespace agentflow::desktop;
    try {
        unsigned pid=0;
        std::string document;
        const bool agent=argc>=2&&std::string_view(argv[1])=="--agent-readonly";
        const bool insert=!agent&&argc==5&&std::string_view(argv[4])=="--allow-insert";
        if(argc!=(agent?2:1)){
            if(argc!=4&&!insert)return 2;
            if((!agent&&std::string_view(argv[1])!="--mousepad")||!document_name(argv[3]))return 2;
            std::string_view id(argv[2]);
            auto parsed=std::from_chars(id.begin(),id.end(),pid);
            if(parsed.ec!=std::errc{}||parsed.ptr!=id.end()||pid<=1||pid>INT_MAX)return 2;
            document=argv[3];
        }
        Local adapter(pid,document);
        Session session(adapter,document,insert,agent);
        serve(session);
        return 0;
    }catch(...){return 1;}
}

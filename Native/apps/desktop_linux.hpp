#pragma once
#include "../src/desktop_atspi.hpp"
#include <sys/random.h>

namespace agentflow::desktop {
class LinuxAdapter:public Adapter {
protected:
    const unsigned pid;
private:
    const std::string document;
    mutable bool ready=false;
public:
    LinuxAdapter(unsigned id,std::string name):pid(id),document(std::move(name)){}
    std::string application() const override{return "Mousepad";}
    bool permitted() const override {
        // Discovery precedes approval. Only an admitted action may activate AT-SPI.
        if(!ready){
            if(geteuid()==0||!getenv("DISPLAY")||!getenv("DBUS_SESSION_BUS_ADDRESS"))return false;
            atspi_set_timeout(350,500);
            if(atspi_init()!=0)return false;
            ready=true;
        }
        atspi::Node root(atspi_get_desktop(0));
        return root&&atspi_accessible_get_role(root.get(),nullptr)==ATSPI_ROLE_DESKTOP_FRAME;
    }
    std::unique_ptr<Target> focused() const override{
        if(!pid||!document_name(document)||!session_active()||!permitted())return {};
        return std::make_unique<atspi::Mousepad>(*this,pid,document);
    }
    std::string nonce() const override{
        unsigned char bytes[16];
        if(getrandom(bytes,sizeof(bytes),0)!=sizeof(bytes))throw std::runtime_error("nonce");
        std::string token;
        constexpr char hex[]="0123456789abcdef";
        for(auto b:bytes){token+=hex[b>>4];token+=hex[b&15];}
        return token;
    }
};
} // namespace agentflow::desktop

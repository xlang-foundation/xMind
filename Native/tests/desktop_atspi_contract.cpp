// Guest-only entry point. Xvfb has no system login manager. The production
// entry point requires logind and cannot select this session check.
#include "../apps/desktop_linux.hpp"
#include "../apps/desktop_stdio.hpp"
using namespace agentflow::desktop;
struct Guest final:LinuxAdapter {
    using LinuxAdapter::LinuxAdapter;
    bool session_active() const override{return getuid()==1000&&getppid()>1;}
};
int main(int argc,char** argv){
    if(argc!=2||std::filesystem::current_path()!="/tmp/home")return 2;
    Guest guest(std::stoul(argv[1]),"fixture.txt");
    Session session(guest,"fixture.txt",true);
    serve(session);
}

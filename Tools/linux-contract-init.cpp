// PID 1 for a diskless Linux test guest. Only run the named binaries
// embedded in its initramfs. No host mounts, shell or network are needed.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <fcntl.h>
#include <net/if.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <unistd.h>
#include <termios.h>

static void poweroff(bool passed) {
    std::puts(passed ? "XMIND GUEST PASS" : "XMIND GUEST FAIL");
    std::fflush(nullptr);
    sync();
    reboot(RB_POWER_OFF);
    _exit(1);
}

static bool start_loopback() {
    int fd=socket(AF_INET,SOCK_DGRAM,0);
    if(fd<0)return false;
    ifreq request{};
    std::strcpy(request.ifr_name,"lo");
    bool ok=ioctl(fd,SIOCGIFFLAGS,&request)==0;
    request.ifr_flags|=IFF_UP;
    ok=ok&&ioctl(fd,SIOCSIFFLAGS,&request)==0;
    close(fd);
    return ok;
}

int main(int argc,char** argv) {
    if(getpid()!=1) return 2;
    mkdir("/dev",0755);
    mkdir("/proc",0755);
    mkdir("/tmp",01777);
    if(mount("devtmpfs","/dev","devtmpfs",0,nullptr) ||
       mount("proc","/proc","proc",0,nullptr)) poweroff(false);
    for(int i=0;i<100;++i){
        const int fd=open("/dev/hvc0",O_RDWR|O_NOCTTY);
        if(fd>=0){
            for(int n=0;n<=2;++n)if(dup2(fd,n)<0)poweroff(false);
            if(fd>2)close(fd);
            break;
        }
        usleep(20000);
    }
    setbuf(stdout,nullptr);
    utsname kernel{};
    if(uname(&kernel)||std::strcmp(kernel.sysname,"Linux")||argc<2)poweroff(false);
    std::printf("XMIND KERNEL %s %s %s\n",kernel.sysname,kernel.release,kernel.machine);
    for(int i=1;i<argc;++i){
        std::printf("XMIND START %s\n",argv[i]);
        auto pid=fork();
        if(pid==0){
#ifdef XMIND_TEST_QEMU_X64
            execl("/qemu","/qemu",argv[i],static_cast<char*>(nullptr));
            perror("exec qemu");
            _exit(127);
#endif
            const bool vue_live=!std::strcmp(argv[i],"/vue_live");
            if(vue_live || !std::strcmp(argv[i],"/vue_build")){
                if(chmod("/",0755)||chmod("/tmp",01777)||mkdir("/vue-home",0700))_exit(126);
                setenv("HOME","/vue-home",1);
                if(!vue_live){
                    execl("/node","/node","/linux-vue-guest.mjs",static_cast<char*>(nullptr));
                    perror("Vue build");_exit(127);
                }
            }
            if(!std::strcmp(argv[i],"/mcp_recovery")){
                if(!start_loopback() || chdir("/tmp") ||
                   link("/mcp_dispatch","xmind_posix_mcp_dispatch_contract"))_exit(126);
                setenv("HOME","/tmp",1);
                execl("/node","/node","/Native/tests/mcp_recovery_cli_contract.mjs","/tmp","/",
                      "/xmind","/","/stdlib",static_cast<char*>(nullptr));
                perror("MCP recovery");_exit(127);
            }
            // Dedicated diskless boot. Remove the system copy of the SDK so
            // only the relocated package can satisfy the runtime dependency.
            const bool bundle_ui=!std::strcmp(argv[i],"/bundle_ui");
            if(bundle_ui || !std::strcmp(argv[i],"/application_bundle")){
                if(argc!=2 || chdir("/tmp") || mkdir("stage",0755) ||
                   mkdir("stage/bin",0755) || mkdir("stage/lib",0755) || mkdir("stage/modules",0755) ||
                   rename("/xmind","stage/bin/xmind") ||
                   rename("/lib/libxlang3_runtime.so","stage/lib/libxlang3_runtime.so") ||
                   rename("/ui","stage/assets") || rename("/packages","stage/packages") ||
                   rename("/stdlib","stage/stdlib") || rename("/web","stage/web")){
                    perror("bundle staging");_exit(126);
                }
                setenv("HOME","/tmp",1);
                unsetenv("LD_LIBRARY_PATH");
                if(!bundle_ui){
                    if(!start_loopback() || mkdir("vue-benchmark",0700) ||
                       link("/package.json","vue-benchmark/package.json"))_exit(126);
                    execl("/node","/node","/Tools/linux-bundle-guest.mjs",static_cast<char*>(nullptr));
                    perror("bundle contract");_exit(127);
                }
            }
            if(!std::strcmp(argv[i],"/edit_skip") || !std::strcmp(argv[i],"/session_model") ||
               !std::strcmp(argv[i],"/application_cli")){
                if(!start_loopback() || mkdir("/tmp/vue-benchmark",0700) ||
                   link("/package.json","/tmp/vue-benchmark/package.json") || chdir("/tmp"))_exit(126);
                setenv("HOME","/tmp",1);
                if(!std::strcmp(argv[i],"/edit_skip"))
                    execl("/node","/node","/Native/tests/edit_skip_replay.mjs","/xmind","/commands",
                        "/tmp/vue-benchmark","/","/stdlib",static_cast<char*>(nullptr));
                else if(!std::strcmp(argv[i],"/session_model"))
                    execl("/node","/node","/Native/tests/posix_session_model.mjs","/xmind","/","/stdlib",
                        "/ui","/tmp/vue-benchmark","/packages","/web",static_cast<char*>(nullptr));
                else
                    execl("/node","/node","/Native/tests/application_cli_contract.mjs","/xmind","/","/stdlib",
                        "/ui","/tmp/vue-benchmark","/packages","","/web",static_cast<char*>(nullptr));
                perror("node contract");_exit(127);
            }
            const char* option=nullptr;
            if(std::strcmp(argv[i],"/owner_loss")==0)option="--owner-loss";
            else if(std::strcmp(argv[i],"/server_owner_loss")==0)option="--server-owner-loss";
            else if(std::strcmp(argv[i],"/removal_before")==0)option="--removal-before";
            else if(std::strcmp(argv[i],"/removal_rollback")==0)option="--removal-rollback";
            else if(std::strcmp(argv[i],"/removal_collision")==0)option="--removal-collision";
            else if(std::strcmp(argv[i],"/removal_modified")==0)option="--removal-modified";
            else if(std::strcmp(argv[i],"/removal_missing")==0)option="--removal-missing";
            if(option||std::strcmp(argv[i],"/commands")==0){
                if(!start_loopback()){perror("loopback");_exit(126);}
                // The contract exercises both absolute and workspace-relative execution.
                const char* program="/tmp/xmind_posix_commands_contract";
                if(link("/commands",program)&&errno!=EEXIST){perror("fixture link");_exit(126);}
                execl(program,program,"/tmp","/","/tmp",option,static_cast<char*>(nullptr));
                perror("commands");_exit(127);
            }
            const bool live=vue_live || std::strcmp(argv[i],"/build_live")==0;
            const bool web_ui=bundle_ui || !std::strcmp(argv[i],"/web_ui");
            if((live || std::strcmp(argv[i],"/browser_session")==0 || web_ui || std::strcmp(argv[i],"/mcp_dispatch")==0 || std::strcmp(argv[i],"/http_cli")==0) &&
               !start_loopback()){perror("loopback");_exit(126);}
            if(live || web_ui){
                int channel=open("/dev/hvc1",O_RDWR|O_NOCTTY);
                termios raw{};
                if(channel<0||tcgetattr(channel,&raw)){perror("guest channel");_exit(126);}
                cfmakeraw(&raw);
                if(tcsetattr(channel,TCSANOW,&raw)||dup2(channel,0)<0||dup2(channel,1)<0)_exit(126);
                close(channel);
                if(vue_live)execl("/node","/node","/linux-vue-guest.mjs","--live-vue",static_cast<char*>(nullptr));
                if(vue_live)_exit(127);
                if(bundle_ui){
                    execl("/node","/node","/Tools/linux-bundle-guest.mjs","--bundle-web",static_cast<char*>(nullptr));
                    perror("bundle web");_exit(127);
                }
                execl("/node","/node","/linux-web-guest.mjs",live?"--live-build":nullptr,static_cast<char*>(nullptr));
            } else if(std::strcmp(argv[i],"/mcp_client")==0)
                execl(argv[i],argv[i],"/node","/peer.mjs","/tmp",static_cast<char*>(nullptr));
            else if(std::strcmp(argv[i],"/mcp_dispatch")==0)
                execl(argv[i],argv[i],"/tmp","/","/tmp","/node","/dispatch.mjs",static_cast<char*>(nullptr));
            else if(std::strcmp(argv[i],"/usage_ledger")==0)
                execl("/node","/node","/check-edge-usage.test.mjs",static_cast<char*>(nullptr));
            else if(std::strcmp(argv[i],"/http_cli")==0){
                execl("/node","/node","/http_cli_contract.mjs","/xmind_server","/xmind_cli","/","/tmp",static_cast<char*>(nullptr));
            }
            else if(std::strcmp(argv[i],"/sqlite")==0 ||
                    std::strcmp(argv[i],"/repository")==0 ||
                    std::strcmp(argv[i],"/session_inbox")==0 ||
                    std::strcmp(argv[i],"/permission_waiter")==0 ||
                    std::strcmp(argv[i],"/persistence_service")==0)
                execl(argv[i],argv[i],"/","/tmp",static_cast<char*>(nullptr));
            else
                execl(argv[i],argv[i],static_cast<char*>(nullptr));
            perror("exec");
            _exit(127);
        }
        if(pid<0)poweroff(false);
        int status=0;
        // PID 1 also adopts orphaned descendants of interrupted commands.
        for(;;){
            const auto reaped=waitpid(-1,&status,0);
            if(reaped==pid)break;
            if(reaped<0&&errno!=EINTR)poweroff(false);
        }
        std::printf("XMIND WAIT %s status=%d\n",argv[i],status);
        if(!WIFEXITED(status)||WEXITSTATUS(status)!=0)poweroff(false);
    }
    poweroff(true);
}

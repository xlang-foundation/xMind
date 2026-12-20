// PID 1 for a diskless Linux test guest. Only run the named binaries
// embedded in its initramfs. No host mounts, shell or network are needed.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <fcntl.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <unistd.h>

static void poweroff(bool passed) {
    std::puts(passed ? "XMIND GUEST PASS" : "XMIND GUEST FAIL");
    std::fflush(nullptr);
    sync();
    reboot(RB_POWER_OFF);
    _exit(1);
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
            if(std::strcmp(argv[i],"/mcp_client")==0)
                execl(argv[i],argv[i],"/node","/peer.mjs","/tmp",static_cast<char*>(nullptr));
            else
                execl(argv[i],argv[i],static_cast<char*>(nullptr));
            perror("exec");
            _exit(127);
        }
        if(pid<0)poweroff(false);
        int status=0;
        while(waitpid(pid,&status,0)<0)if(errno!=EINTR)poweroff(false);
        std::printf("XMIND WAIT %s status=%d\n",argv[i],status);
        if(!WIFEXITED(status)||WEXITSTATUS(status)!=0)poweroff(false);
    }
    poweroff(true);
}

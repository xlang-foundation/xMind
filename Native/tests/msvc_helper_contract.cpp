#include "agentflow/process.hpp"
#define NOMINMAX
#include <windows.h>
#include <filesystem>
#include <iostream>

namespace fs=std::filesystem;
using namespace agentflow;
using namespace std::chrono_literals;

int wmain(int argc,wchar_t** argv){
    if(argc==2){
        if(!wcscmp(argv[1],L"linger")){Sleep(15000);return 1;}
        STARTUPINFOW si{sizeof(si)};
        si.dwFlags=STARTF_USESHOWWINDOW;
        si.wShowWindow=SW_HIDE;
        PROCESS_INFORMATION pi{};
        wchar_t cmd[]=L"helper linger";
        if(!CreateProcessW(argv[1],cmd,nullptr,nullptr,FALSE,CREATE_NO_WINDOW,nullptr,nullptr,&si,&pi))return 2;
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 0;
    }
    try{
        const auto dir=fs::current_path()/("msvc-child-"+std::to_string(GetCurrentProcessId()));
        if(!fs::create_directory(dir))return 3;
        auto cmake=dir/"cmake.exe";
        fs::copy_file(argv[0],cmake);
        auto check=[&](const fs::path& helper,ProcessTermination expected){
            fs::create_directories(helper.parent_path());
            fs::copy_file(argv[0],helper);
            ProcessConfiguration config;
            config.executable=cmake.string();
            config.working_directory=dir.string();
            config.working_directory_id=ForegroundProcess::directory_identity(config.working_directory);
            config.arguments={helper.string()};
            config.timeout=4s;
            bool observed_exit=false;
            const auto result=ForegroundProcess::run(config,{},{},[&](bool exited){observed_exit|=exited;});
            if(expected==ProcessTermination::timed_out&&!observed_exit)
                throw std::runtime_error("Exited root reported as live during descendant wait");
            if(result.termination!=expected||result.exit_code!=0)
                throw std::runtime_error("Unexpected helper retirement for "+helper.string());
            // The OS can release the image mapping shortly after job exit.
            for(int i=0;i<100;++i){
                std::error_code ec;
                fs::remove(helper,ec);
                if(!ec)break;
                Sleep(10);
            }
            if(fs::exists(helper))throw std::runtime_error("Helper image still locked");
        };
        auto bin=dir/"VC/Tools/MSVC/1/bin/Hostx64/x64";
        check(bin/"vctip.exe",ProcessTermination::exited);
        check(bin/"mspdbsrv.exe",ProcessTermination::exited);
        check(dir/"vctip.exe",ProcessTermination::timed_out);
        check(bin/"compiler.exe",ProcessTermination::timed_out);
        fs::remove(cmake);
        for(auto path=bin;path!=dir;path=path.parent_path())fs::remove(path);
        fs::remove(dir);
        std::cout<<"MSVC helper retirement and both negative controls passed\n";
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what();return 4;}
}

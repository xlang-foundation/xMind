#include "agentflow/machine_server.hpp"
#include "xlang3/xlang3.h"
#include <chrono>
#include <iostream>
#include <stdexcept>
#include <thread>
#define NOMINMAX
#include <windows.h>

// Exclusive integration fixture for packaged Windows startup. This executable
// serves no workspace, accepts no credentials and never opens a database.
namespace {
using namespace std::chrono_literals;
using Clock=std::chrono::steady_clock;
struct Peer {
    std::string scenario;
    Clock::time_point begin=Clock::now();
    std::int64_t ApiVersion()const{
        if(scenario=="silent")std::this_thread::sleep_for(9s);
        return agentflow::machine_service_version+(scenario=="incompatible");
    }
    std::string Status()const{
        if(scenario=="crash"||(scenario=="slow"&&Clock::now()-begin<2500ms))return "starting";
        return "ready";
    }
    std::int64_t WebPort()const{return 0;}
    BEGIN_PACKAGE(Peer)
        APISET().AddFunc<0>("ApiVersion",&Peer::ApiVersion);
        APISET().AddFunc<0>("Status",&Peer::Status);
        APISET().AddFunc<0>("WebPort",&Peer::WebPort);
    END_PACKAGE
};
struct Owner {
    HANDLE handle=CreateMutexW(nullptr,TRUE,L"Global\\xMind.Server");
    Owner(){
        if(!handle||GetLastError()==ERROR_ALREADY_EXISTS)
            throw std::runtime_error("Exclusive test requires a free owner lock");
    }
    void release(){
        if(handle){ReleaseMutex(handle);CloseHandle(handle);handle=nullptr;}
    }
    ~Owner(){release();}
};
}
int main(int argc,char** argv){
    try{
        if(argc!=3||std::string(argv[1])!="--exclusive")return 2;
        const std::string scenario=argv[2];
        if(scenario!="slow"&&scenario!="crash"&&scenario!="silent"&&
           scenario!="incompatible"&&scenario!="unowned"&&scenario!="occupied")return 2;
        Owner owner;
        Peer service{scenario};
        X::Runtime runtime;
        const auto name=scenario=="occupied"?"foreign_fixture":"xmind_host";
        auto object=runtime.RegisterPackage(name,service);
        runtime.RegisterRemoteObject(name,object);
        runtime.LrpcListen(agentflow::machine_server_port);
        if(scenario=="unowned"||scenario=="occupied")owner.release();
        std::cout<<"Listening "<<scenario<<std::endl;
        if(scenario=="crash"){
            std::this_thread::sleep_for(2000ms);
            // Simulate sudden death without running CRT or DLL teardown on
            // live runtime threads. Only the fixture process is affected.
            if(!TerminateProcess(GetCurrentProcess(),73))return 1;
            return 73;
        }
        std::this_thread::sleep_for(scenario=="silent"?11s:scenario=="slow"?5s:3s);
        return 0;
    }catch(const std::exception& error){
        std::cerr<<error.what()<<'\n';return 1;
    }
}

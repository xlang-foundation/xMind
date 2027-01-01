#pragma once
#include "windows_service_policy.hpp"
#include <condition_variable>
#include <functional>
#include <mutex>
#include <stdexcept>
#include <stop_token>
#include <thread>

namespace agentflow::windows_service {
// The SCM control thread only acknowledges a stop and wakes the worker.
// request_stop invokes registered callbacks synchronously, including the
// inbox shutdown and listener teardown, so it must run outside the handler.
class Lifecycle {
public:
    explicit Lifecycle(std::function<bool(SERVICE_STATUS&)> publish):publish_(std::move(publish)){}
    DWORD control(DWORD command){
        if(command==SERVICE_CONTROL_INTERROGATE)return NO_ERROR;
        if(command!=SERVICE_CONTROL_STOP&&command!=SERVICE_CONTROL_SHUTDOWN)
            return ERROR_CALL_NOT_IMPLEMENTED;
        std::lock_guard guard(mutex_);
        if(stopping_)return NO_ERROR;
        if(finished_||status_.dwCurrentState!=SERVICE_RUNNING)return ERROR_SERVICE_CANNOT_ACCEPT_CTRL;
        stopping_=true;
        report_locked(SERVICE_STOP_PENDING);
        wake_.notify_one();
        return NO_ERROR;
    }
    template<class Owner,class Record>
    void run(Owner owner,Record record){
        int code=1;
        try{
            {
                std::lock_guard guard(mutex_);
                if(status_.dwCurrentState||finished_)return;
                if(!report_locked(SERVICE_START_PENDING))throw std::runtime_error("Cannot report xMind startup");
            }
            std::stop_source shutdown;
            std::thread cancel([&]{
                std::unique_lock lock(mutex_);
                wake_.wait(lock,[&]{return stopping_||finished_;});
                const bool stop=stopping_;
                lock.unlock();
                if(stop)shutdown.request_stop();
            });
            try{
                code=owner(shutdown.get_token(),[this]{
                    std::lock_guard guard(mutex_);
                    if(status_.dwCurrentState!=SERVICE_START_PENDING||!report_locked(SERVICE_RUNNING)){
                        finished_=true;
                        throw std::runtime_error("Cannot publish xMind service readiness");
                    }
                },[this]{
                    // Only real initialization and shutdown milestones advance
                    // the checkpoint. A stalled owner must remain detectable.
                    std::lock_guard guard(mutex_);
                    const auto phase=status_.dwCurrentState;
                    if(phase==SERVICE_START_PENDING||phase==SERVICE_STOP_PENDING)
                        report_locked(phase);
                });
            }catch(...){code=1;}
            {
                std::lock_guard guard(mutex_);
                finished_=true;
                wake_.notify_one();
            }
            cancel.join();
        }catch(...){code=1;}
        std::lock_guard guard(mutex_);
        finished_=true;
        // Preserve a cleanup error in the process result, but never schedule
        // failure actions for a stop explicitly accepted from Windows.
        record(stopping_,code);
        report_locked(SERVICE_STOPPED,service_exit_code(stopping_));
    }
private:
    bool report_locked(DWORD state,DWORD error=NO_ERROR){
        const bool pending=state==SERVICE_START_PENDING||state==SERVICE_STOP_PENDING;
        const auto checkpoint=state==status_.dwCurrentState?status_.dwCheckPoint+1:1;
        status_={};
        status_.dwServiceType=SERVICE_WIN32_OWN_PROCESS;
        status_.dwCurrentState=state;
        status_.dwControlsAccepted=state==SERVICE_RUNNING?SERVICE_ACCEPT_STOP|SERVICE_ACCEPT_SHUTDOWN:0;
        status_.dwWin32ExitCode=error;
        status_.dwWaitHint=pending?60000:0;
        status_.dwCheckPoint=pending?checkpoint:0;
        return publish_(status_);
    }
    std::function<bool(SERVICE_STATUS&)> publish_;
    std::mutex mutex_;
    std::condition_variable wake_;
    SERVICE_STATUS status_{};
    bool finished_=false,stopping_=false;
};
}

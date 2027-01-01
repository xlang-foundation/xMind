#pragma once
#include <chrono>
#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <stdexcept>
#include <stop_token>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace agentflow {
struct ProcessBeforeDispatchError : std::runtime_error {using std::runtime_error::runtime_error;};
struct ProcessCancelledBeforeDispatch : ProcessBeforeDispatchError {using ProcessBeforeDispatchError::ProcessBeforeDispatchError;};
struct ProcessEffectUncertain : std::runtime_error {using std::runtime_error::runtime_error;};
enum class ProcessTermination {exited,cancelled,timed_out};
struct ProcessConfiguration {
    // Resolved trusted backend configuration, never a model-selected executable.
    std::string executable,working_directory,working_directory_id;
    std::vector<std::string> arguments;
    std::vector<std::pair<std::string,std::string>> environment;
    std::chrono::milliseconds timeout{120000};
    std::size_t output_limit=1024*1024;
    // Optional enclosing workspace capability, supplied by its owning executor.
    // Held throughout launch/execution in addition to the selected directory.
    std::string workspace_root,workspace_root_id;
    std::string executable_id;
    // Trusted child-only additions. The existing PATH keeps precedence.
    std::vector<std::string> path_extensions;
};
struct ProcessResult {
    std::uint32_t pid,exit_code;
    ProcessTermination termination;
    // Raw bytes. The caller must explicitly encode invalid text for transport.
    std::string stdout_bytes,stderr_bytes;
    std::uint64_t stdout_count,stderr_count;
    bool truncated;
    std::int64_t elapsed_ms;
};
// Native Windows foreground adapter. The owning executor must have an exact
// durable effect claim before run(). No approval/journal/model logic lives here.
// Job ownership bounds lifetime, not filesystem/network authority. A result
// proves observed process lifecycle only, never arbitrary side-effect validity.
class BoundProcessExecutable {
public:
    virtual ~BoundProcessExecutable()=default;
    virtual const std::string& path()const noexcept=0;
    virtual const std::string& identity()const noexcept=0;
};
class ForegroundProcess {
public:
    using OutputObserver=std::function<void(bool stderr_channel,std::string_view bytes)>;
    static std::string directory_identity(const std::string& absolute_directory);
    static std::string executable_identity(const std::string& absolute_executable);
    // Retains the verified image and directory chain against write/rename for
    // an owner that launches and supervises a long-lived native worker.
    static std::shared_ptr<const BoundProcessExecutable> bind_executable(const std::string& absolute_executable);
    // Observer receives every raw output byte. ProcessResult separately retains
    // at most output_limit bytes total. Observer failure after dispatch retires
    // the job and reports effect uncertainty.
    static ProcessResult run(const ProcessConfiguration& configuration,
        std::stop_token cancel={},OutputObserver observer={},
        std::function<void(bool root_exited)> on_running={});
};
}

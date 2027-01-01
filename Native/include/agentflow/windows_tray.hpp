#pragma once
#if defined(_WIN32)
#include <cstdint>
#include <functional>
#include <memory>
#include <string>

namespace agentflow {
// The portable server and the service's desktop companion share one icon slot.
bool interactive_tray_session() noexcept;
int run_tray_client();
class WindowsTray final {
public:
    WindowsTray(std::string web_url,std::function<void()> quit);
    WindowsTray();
    ~WindowsTray();
    WindowsTray(const WindowsTray&)=delete;
    WindowsTray& operator=(const WindowsTray&)=delete;
    bool visible() const noexcept;
    std::uintptr_t native_window() const noexcept;
private:
    friend int run_tray_client();
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}
#endif

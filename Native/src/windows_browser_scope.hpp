#pragma once
#if defined(_WIN32)
#include <cstdint>
#include <stdexcept>

namespace agentflow::windows_browser {
inline constexpr char paused[] =
    "Browser paused. Run xMind and the browser in the same active Windows desktop session, "
    "then reconnect in the Browser panel. A Windows service cannot share a desktop tab directly.";
struct Desktop {
  std::uint32_t session;
  bool visible, active;
  bool usable() const noexcept { return session != 0 && visible && active; }
};
struct Peer {
  std::uint32_t pid;
  std::uint64_t birth;
  bool operator==(const Peer &) const = default;
};
struct ScopeError : std::runtime_error {
  ScopeError() : std::runtime_error(paused) {}
};
Desktop desktop() noexcept;
inline void require_desktop(Desktop current) {
  if (!current.usable()) throw ScopeError{};
}
inline bool same_login(Desktop current, std::uint32_t session,
                       std::uint64_t login, std::uint64_t peer_login) noexcept {
  return current.usable() && session == current.session && login != 0 && login == peer_login;
}
// Inspect the TCP owner, independently of the DevTools endpoint's own reply.
Peer listener(int port);
inline void verify_listener(int port, Peer expected) {
  if (listener(port) != expected) throw ScopeError{};
}
void verify_connection(std::uintptr_t socket, Peer expected);
}
#endif

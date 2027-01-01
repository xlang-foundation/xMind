#include "windows_browser_scope.hpp"
#define NOMINMAX
#include <winsock2.h>
#include <windows.h>
#include <iphlpapi.h>
#include <wtsapi32.h>
#include <cstddef>
#include <memory>
#include <vector>

namespace agentflow::windows_browser {
Desktop desktop() noexcept {
  DWORD session = 0, size = 0;
  USEROBJECTFLAGS flags{};
  if (!ProcessIdToSessionId(GetCurrentProcessId(), &session) || !session ||
      !GetUserObjectInformationW(GetProcessWindowStation(), UOI_FLAGS, &flags, sizeof flags, &size) ||
      !(flags.dwFlags & WSF_VISIBLE)) return {};
  LPWSTR value = nullptr;
  if (!WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, session, WTSConnectState, &value, &size))
    return {};
  const bool active = value && size >= sizeof(WTS_CONNECTSTATE_CLASS) &&
      *reinterpret_cast<WTS_CONNECTSTATE_CLASS *>(value) == WTSActive;
  WTSFreeMemory(value);
  return {session, true, active};
}

namespace {
using Handle = std::unique_ptr<void, decltype(&CloseHandle)>;
std::uint64_t login(HANDLE process) {
  HANDLE raw = nullptr;
  if (!OpenProcessToken(process, TOKEN_QUERY, &raw)) throw ScopeError{};
  Handle token(raw, CloseHandle);
  TOKEN_STATISTICS info{};
  DWORD size = 0;
  if (!GetTokenInformation(token.get(), TokenStatistics, &info, sizeof info, &size)) throw ScopeError{};
  return (std::uint64_t(static_cast<DWORD>(info.AuthenticationId.HighPart)) << 32) |
         info.AuthenticationId.LowPart;
}
Peer identify(DWORD pid) {
  Handle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, FALSE, pid), CloseHandle);
  DWORD session = 0;
  FILETIME created{}, exit{}, kernel{}, user{};
  if (!process || !ProcessIdToSessionId(pid, &session) ||
      !same_login(desktop(), session, login(GetCurrentProcess()), login(process.get())) ||
      !GetProcessTimes(process.get(), &created, &exit, &kernel, &user) ||
      WaitForSingleObject(process.get(), 0) != WAIT_TIMEOUT) throw ScopeError{};
  return {pid, (std::uint64_t(created.dwHighDateTime) << 32) | created.dwLowDateTime};
}

// Local and remote ports in the owner table and sockaddr_in are in network
// order. Match the server side of the exact loopback connection after upgrade.
Peer owner(USHORT local, USHORT remote) {
  const auto kind = remote ? TCP_TABLE_OWNER_PID_CONNECTIONS : TCP_TABLE_OWNER_PID_LISTENER;
  std::vector<BYTE> buffer(16384);
  for (int attempt = 0; attempt < 4; ++attempt) {
    DWORD bytes = static_cast<DWORD>(buffer.size());
    const auto result = GetExtendedTcpTable(buffer.data(), &bytes, FALSE, AF_INET, kind, 0);
    if (result == ERROR_INSUFFICIENT_BUFFER && bytes <= 16 * 1024 * 1024) {
      buffer.resize(bytes);
      continue;
    }
    if (result != NO_ERROR) throw ScopeError{};
    const auto &table = *reinterpret_cast<const MIB_TCPTABLE_OWNER_PID *>(buffer.data());
    if (table.dwNumEntries > (buffer.size() - offsetof(MIB_TCPTABLE_OWNER_PID, table)) /
                             sizeof(MIB_TCPROW_OWNER_PID)) throw ScopeError{};
    DWORD pid = 0;
    for (DWORD i = 0; i < table.dwNumEntries; ++i) {
      const auto &row = table.table[i];
      if (row.dwLocalAddr != htonl(INADDR_LOOPBACK) || static_cast<USHORT>(row.dwLocalPort) != local)
        continue;
      if (remote && (row.dwState != MIB_TCP_STATE_ESTAB ||
                     row.dwRemoteAddr != htonl(INADDR_LOOPBACK) ||
                     static_cast<USHORT>(row.dwRemotePort) != remote)) continue;
      if (!row.dwOwningPid || (pid && pid != row.dwOwningPid)) throw ScopeError{};
      pid = row.dwOwningPid;
    }
    if (!pid) throw std::runtime_error("No local browser connection. Check the debugging port and reconnect.");
    return identify(pid);
  }
  throw ScopeError{};
}
}

Peer listener(int port) {
  require_desktop(desktop());
  if (port < 1024 || port > 65535) throw ScopeError{};
  return owner(htons(static_cast<USHORT>(port)), 0);
}
void verify_connection(std::uintptr_t socket, Peer expected) {
  sockaddr_in local{}, peer{};
  int size = sizeof local, peer_size = sizeof peer;
  if (getsockname(socket, reinterpret_cast<sockaddr *>(&local), &size) ||
      getpeername(socket, reinterpret_cast<sockaddr *>(&peer), &peer_size) ||
      local.sin_family != AF_INET || peer.sin_family != AF_INET ||
      local.sin_addr.s_addr != htonl(INADDR_LOOPBACK) || peer.sin_addr.s_addr != htonl(INADDR_LOOPBACK) ||
      !local.sin_port || !peer.sin_port || owner(peer.sin_port, local.sin_port) != expected)
    throw ScopeError{};
}
}

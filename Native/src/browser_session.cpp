#include "browser_session.hpp"
#include "browser_prompts.hpp"
#include "browser_dom.hpp"
#include "httplib.h"
#include <filesystem>
#include <fstream>
#include <map>
#include <memory>
#include <mutex>
#include <random>
#include <regex>
#include <set>
#include <sstream>
#include <thread>
#ifdef _WIN32
#include "windows_browser_scope.hpp"
#include <windows.h>
#include <shlobj.h>
#else
#include <spawn.h>
#include <sys/wait.h>
#include <unistd.h>
#endif
namespace agentflow {
const char* const browser_help=session_prompts::browser_help;
namespace {
using Json = nlohmann::json;
namespace fs = std::filesystem;
using namespace std::chrono_literals;
using Socket = httplib::ws::WebSocketClient;
std::mutex gate;
struct Cdp;
bool web(const std::string &);
struct BrowserEndpoint {
  std::string url;
#ifdef _WIN32
  windows_browser::Peer peer{};
  int port = 0;
#endif
};
struct Connection {
  std::string owner, id, target;
  BrowserEndpoint endpoint;
  std::string navigation_origin, citation_candidate, requested_url;
  std::string engine = "google";
  int next = 0;
  bool vision = false;
  Json upload = nullptr;
  fs::path download_path;
  std::string image, ticket;
  std::shared_ptr<Cdp> live;
  // Keep the user-approved socket for this binding only. Opening a fresh
  // connection for every probe would require repeated browser prompts.
  std::shared_ptr<Cdp> approved;
  int port = 0;
  bool managed = false, headless = false;
};
std::map<std::string, Connection> connections;
std::string nonce() {
  std::random_device rng;
  return std::to_string(rng()) + "-" + std::to_string(rng()) + "-" +
         std::to_string(rng());
}
void require(bool ok, const char *msg) {
  if (!ok)
    throw std::runtime_error(msg);
}
BrowserEndpoint endpoint(int port, bool *permission_mode = nullptr) {
  require(port >= 1024 && port <= 65535,
          "Enter a local debugging port between 1024 and 65535.");
  BrowserEndpoint result;
#ifdef _WIN32
  result.peer = windows_browser::listener(port);
  result.port = port;
#endif
  httplib::Client client("127.0.0.1", port);
  client.set_connection_timeout(1);
  client.set_read_timeout(3);
  client.set_payload_max_length(65536);
  auto res = client.Get("/json/version");
#ifdef _WIN32
  windows_browser::verify_listener(port, result.peer);
  // The inspect page can publish only a browser WebSocket. Consult the
  // browser's rendezvous file solely on explicit Existing browser discovery.
  if (permission_mode && (!res || res->status == 404 || res->status == 403)) {
    wchar_t root[MAX_PATH]{};
    if (SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, SHGFP_TYPE_CURRENT, root) == S_OK) {
      for (auto product : {L"Microsoft/Edge", L"Google/Chrome"}) {
        auto file = fs::path(root) / product / L"User Data/DevToolsActivePort";
        std::error_code ec;
        if (!fs::is_regular_file(fs::symlink_status(file, ec)) ||
            fs::file_size(file, ec) > 256 || ec) continue;
        std::ifstream input(file);
        std::string number, route, extra;
        if (!(input >> number >> route) || number != std::to_string(port) ||
            (input >> extra) ||
            !std::regex_match(route, std::regex("/devtools/browser/[a-zA-Z0-9-]{1,80}"))) continue;
        *permission_mode = true;
        result.url = "ws://127.0.0.1:" + number + route;
        return result;
      }
    }
  }
#endif
  require(
      res && res->status == 200,
      "No debugging endpoint. Check the local port and browser permissions.");
  auto url =
      Json::parse(res->body).at("webSocketDebuggerUrl").get<std::string>();
  auto base = "ws://127.0.0.1:" + std::to_string(port) + "/devtools/browser/";
  require(url.starts_with(base) &&
              std::regex_match(url.substr(base.size()),
                               std::regex("[a-zA-Z0-9-]{1,80}")),
          "Invalid local browser endpoint.");
  result.url = std::move(url);
  return result;
}
#include "browser_cdp.inc"
void launch(Connection &c, bool edge, bool headless, bool remember) {
#ifdef _WIN32
  auto home = _wgetenv(L"LOCALAPPDATA");
  require(home, "Missing local app data.");
  fs::path base = fs::path(home) / "xMind";
  fs::path exe;
  // Managed backends may have a minimal environment. Resolve installation
  // directories through Windows even when ProgramFiles variables are absent.
  for (const int folder : {CSIDL_PROGRAM_FILES, CSIDL_PROGRAM_FILESX86}) {
    wchar_t root[MAX_PATH]{};
    if (SHGetFolderPathW(nullptr, folder, nullptr, SHGFP_TYPE_CURRENT, root) != S_OK)
      continue;
    auto candidate = fs::path(root) / (edge ? L"Microsoft/Edge/Application/msedge.exe"
                                           : L"Google/Chrome/Application/chrome.exe");
    if (fs::is_regular_file(candidate)) {
      exe = candidate.make_preferred();
      break;
    }
  }
#else
  auto home = getenv("HOME");
  require(home, "Missing home directory.");
#ifdef __APPLE__
  fs::path base = fs::path(home) / "Library/Application Support/xMind";
  fs::path exe =
      edge ? "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
           : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
#else
  fs::path base = fs::path(home) / ".local/share/xMind";
  fs::path exe = edge ? "/usr/bin/microsoft-edge" : "/usr/bin/google-chrome";
  if (!edge && !fs::exists(exe))
    exe = "/usr/bin/chromium";
#endif
#endif
  require(!exe.empty() && fs::is_regular_file(exe),
          "Browser not installed. Try another browser.");
  auto dir = base / (edge ? "edge" : "chrome") / (remember ? "saved" : c.id);
  fs::create_directories(dir);
#ifndef _WIN32
  fs::permissions(dir, fs::perms::owner_all);
#endif
  c.download_path = base / "Downloads" / c.id;
  auto file = dir / "DevToolsActivePort";
  if (fs::exists(file)) {
    std::ifstream previous(file);
    int port = 0;
    previous >> port;
    previous.close();
    bool live = false;
    try {
      endpoint(port);
      live = true;
#ifdef _WIN32
    } catch (const windows_browser::ScopeError &) {
      throw; // Never remove the rendezvous file of another login.
#endif
    } catch (...) {
    }
    if (live)
      throw std::runtime_error(
          "Saved browser already running. Use Existing browser on port " +
          std::to_string(port) + " or close it first.");
    fs::remove(file);
  }
  const std::string flags =
      "--remote-debugging-address=127.0.0.1 --remote-debugging-port=0 "
      "--no-first-run --no-default-browser-check";
#ifdef _WIN32
  auto cmd = L"\"" + exe.wstring() + L"\" --user-data-dir=\"" + dir.wstring() +
             L"\" " + std::wstring(flags.begin(), flags.end()) +
             (headless ? L" --headless=new" : L"") + L" about:blank";
  STARTUPINFOW si{};
  si.cb = sizeof(si);
  if (headless) {
    si.dwFlags |= STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
  }
  PROCESS_INFORMATION pi{};
  std::wstring env;
  for (auto key :
       {L"LOCALAPPDATA", L"SystemRoot", L"TEMP", L"TMP", L"USERPROFILE"})
    if (auto value = _wgetenv(key)) {
      env += std::wstring(key) + L"=" + value;
      env.push_back(0);
    }
  env.push_back(0);
  require(CreateProcessW(exe.c_str(), cmd.data(), nullptr, nullptr, FALSE,
                         CREATE_UNICODE_ENVIRONMENT | (headless ? CREATE_NO_WINDOW : 0), env.data(),
                         exe.parent_path().c_str(), &si, &pi),
          "Browser launch failed.");
  CloseHandle(pi.hThread);
  std::thread([handle = pi.hProcess, remember, dir] {
    WaitForSingleObject(handle, INFINITE);
    CloseHandle(handle);
#else
  std::vector<std::string> args = {exe.string(),
                                   "--user-data-dir=" + dir.string()};
  std::istringstream words(flags);
  for (std::string arg; words >> arg;)
    args.push_back(arg);
  if (headless)
    args.push_back("--headless=new");
  args.push_back("about:blank");
  std::vector<std::string> env = {"PATH=/usr/local/bin:/usr/bin:/bin"};
  for (auto name :
       {"HOME", "TMPDIR", "LANG", "USER", "DISPLAY", "WAYLAND_DISPLAY",
        "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "XAUTHORITY"})
    if (auto val = getenv(name))
      env.push_back(std::string(name) + "=" + val);
  std::vector<char *> argv, envp;
  for (auto &arg : args)
    argv.push_back(arg.data());
  for (auto &item : env)
    envp.push_back(item.data());
  argv.push_back(nullptr);
  envp.push_back(nullptr);
  posix_spawnattr_t attr;
  posix_spawnattr_init(&attr);
#ifdef __APPLE__
  posix_spawnattr_setflags(&attr, POSIX_SPAWN_CLOEXEC_DEFAULT);
#endif
  pid_t pid;
  auto error =
      posix_spawn(&pid, exe.c_str(), nullptr, &attr, argv.data(), envp.data());
  posix_spawnattr_destroy(&attr);
  require(!error, "Browser launch failed.");
  std::thread([pid, remember, dir] {
    int status;
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {
    }
#endif
    if (!remember) {
      std::error_code ec;
      fs::remove_all(dir, ec);
    }
  }).detach();
  for (int i = 0; i < 150; ++i) {
    std::this_thread::sleep_for(100ms);
    std::ifstream stream(file);
    std::string path;
    if (stream >> c.port >> path) {
      c.endpoint = endpoint(c.port);
      require(c.endpoint.url.ends_with(path), "Browser identity changed.");
      return;
    }
  }
  throw std::runtime_error(
      "Browser startup timed out. Check for a profile already in use.");
}

bool web(const std::string &url) {
  return (url.starts_with("http://") || url.starts_with("https://")) &&
         url.find_first_of("\r\n\t\\") == std::string::npos &&
         url.find('@') == std::string::npos;
}
Json tabs(Cdp &browser) {
  Json pages = Json::array();
  auto list = browser.call("Target.getTargets");
  for (auto &tab : list.at("targetInfos")) {
    auto url = tab.value("url", "");
    auto title = tab.value("title", "");
    if (title.size() > 160) {
      size_t end = 160;
      while (end && (static_cast<unsigned char>(title[end]) & 0xc0) == 0x80)
        --end;
      title.resize(end);
    }
    if (tab.value("type", "") == "page" && (web(url) || url == "about:blank"))
      pages.push_back({{"id", tab.at("targetId")}, {"title", title}});
  }
  return pages;
}
void check_target(Cdp &browser, const std::string &target, bool probe = false) {
  for (;;) {
    auto info = browser.call("Target.getTargetInfo", {{"targetId", target}})
                    .at("targetInfo");
    require(info.value("targetId", "") == target && info.value("type", "") == "page",
            "Choose a regular web page.");
    const auto url = info.at("url").get<std::string>();
    if (web(url) || url == "about:blank") return;
    // Edge can briefly report an empty URL while committing a navigation.
    // Only a read-only liveness probe may repeat, on the same socket and ID.
    require(probe && url.empty(), "Choose a regular web page.");
    probe = false;
    std::this_thread::sleep_for(50ms);
  }
}
void revoke_target(Connection &c) {
  // Keep the browser for explicit reselection or disconnect in Settings.
  // Selection rotates the binding again, so old actions cannot be revived.
  c.target.clear();
  c.navigation_origin.clear(); c.citation_candidate.clear(); c.requested_url.clear();
  c.live.reset();
  c.upload = nullptr;
  c.image.clear();
  c.ticket.clear();
  c.next = 0;
}
void attach(Cdp &browser, const Connection &c) {
  check_target(browser, c.target);
  browser.session = browser
                        .call("Target.attachToTarget",
                              {{"targetId", c.target}, {"flatten", true}})
                        .at("sessionId")
                        .get<std::string>();
  require(browser.evaluate("!document.getElementById('provider-settings')") ==
              true,
          "Choose a page outside xMind.");
}
Json describe(const Connection &c) {
  return {{"connected", !c.target.empty()},
          {"managed", c.managed},
          {"engine", c.engine},
          {"vision", c.vision},
          {"downloads", c.download_path.string()},
          {"headless", c.headless},
          {"port", c.port},
          {"target", c.target},
          {"binding", c.id}};
}
} // namespace
void release_browser_session(const std::string &session) {
  std::lock_guard lock(gate);
  auto found = connections.find(session);
  if (found == connections.end())
    return;
  auto connection = std::move(found->second);
  connections.erase(found);
#ifdef _WIN32
  if (!windows_browser::desktop().usable()) return;
#endif
  if (connection.managed) {
    try {
      Cdp browser(connection.endpoint);
      browser.call("Browser.close");
    } catch (...) {
      // A manually closed browser must not keep a deleted session authorized.
    }
  }
}
Json browser_settings(const Json &args) {
  std::lock_guard lock(gate);
  auto op = args.at("action").get<std::string>();
  auto owner = args.at("session").get<std::string>();
  require(!owner.empty(), "Select an xMind session first.");
  auto found = connections.find(owner);
#ifdef _WIN32
  if (!windows_browser::desktop().usable()) {
    // Revoke the target and staged data without contacting a desktop from
    // Session 0 or a disconnected login. A fresh selection is required.
    if (found != connections.end()) revoke_target(found->second);
    throw windows_browser::ScopeError{};
  }
#endif
  if (op == "status") {
    if (found == connections.end())
      return {{"connected", false}};
    auto &active = found->second;
    auto result = describe(active);
    try {
      if (!active.id.empty()) {
        auto link = active.approved ? active.approved : std::make_shared<Cdp>(active.endpoint);
        result["tabs"] = tabs(*link);
        const auto &pages = result.at("tabs");
        if (!active.target.empty() &&
            std::none_of(pages.begin(), pages.end(), [&](const Json &tab) {
              return tab.at("id") == active.target;
            }))
          revoke_target(active);
      }
    } catch (...) {
      revoke_target(active);
      result["offline"] = true;
    }
    result["target"] = active.target;
    result["connected"] = !active.target.empty();
    return result;
  }
  if (op == "launch" || op == "discover") {
    require(found == connections.end() && connections.size() < 8,
            "Disconnect the current browser first.");
    Connection c;
    c.engine = args.value("engine", "google");
    require(c.engine == "google" || c.engine == "bing",
            "Unknown search engine.");
    c.id = nonce();
    c.owner = owner;
    c.vision = args.value("vision", false);
    bool permission_mode = false;
    c.managed = op == "launch";
    c.headless = c.managed && args.value("headless", false);
    if (c.managed)
      launch(c, args.value("browser", "edge") == "edge", c.headless,
             args.value("remember", false));
    else {
      c.port = args.at("port").get<int>();
      c.endpoint = endpoint(c.port, &permission_mode);
    }
    for (auto &[session, other] : connections)
      require(c.endpoint.url != other.endpoint.url,
              "This browser is already shared with another session.");
    auto link = std::make_shared<Cdp>(c.endpoint, permission_mode);
    if (permission_mode) c.approved = link;
    auto &browser = *link;
    auto initial = c.managed ? tabs(browser) : Json::array();
    if (c.managed && initial.size() == 1 &&
        initial[0]["title"] == "about:blank")
      c.target = initial[0].at("id").get<std::string>();
    else if (c.managed)
      c.target = browser.call("Target.createTarget", {{"url", "about:blank"}})
                     .at("targetId")
                     .get<std::string>();
    auto result = describe(c);
    result["tabs"] = tabs(browser);
    connections.emplace(owner, std::move(c));
    return result;
  }
  require(found != connections.end(), "No browser connected.");
  auto &active = found->second;
  require(active.owner == owner &&
              active.id == args.at("binding").get<std::string>(),
          "Browser connection changed. Refresh Settings.");
  if (op == "stage") {
    auto name = args.at("name").get<std::string>(),
         data = args.at("data").get<std::string>();
    constexpr size_t limit = 512 * 1024;
    const size_t padding = data.ends_with("==") ? 2 : data.ends_with("=") ? 1 : 0;
    const auto alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/";
    require(std::regex_match(name, std::regex("[a-zA-Z0-9 _.-]{1,120}")) &&
                name != "." && name != ".." && data.size() % 4 == 0 &&
                data.size() / 4 * 3 - padding <= limit &&
                data.find_first_not_of(alphabet) ==
                    (padding ? data.size() - padding : std::string::npos),
            "Choose a valid file no larger than 512 KiB with a simple filename.");
    active.upload = {{"name", name}, {"data", data}};
    active.id =
        nonce(); // Never reuse a pending approval for a replacement file.
    return {{"staged", name}, {"binding", active.id}};
  }
  if (op == "disconnect") {
    if (active.managed && (active.headless || !args.value("keep", false))) {
      try {
        Cdp browser(active.endpoint);
        browser.call("Browser.close");
      } catch (...) {
        connections.erase(found);
        return {{"connected", false}, {"checkWindow", true}};
      }
    }
    connections.erase(found);
    return {{"connected", false}};
  }
  auto link = active.approved ? active.approved : std::make_shared<Cdp>(active.endpoint);
  auto &browser = *link;
  if (op == "select") {
    if (active.approved && !browser.session.empty()) {
      revoke_target(active);
      browser.call("Target.detachFromTarget", {{"sessionId", browser.session}});
      browser.session.clear();
      browser.enabled = false;
      browser.console = browser.network = browser.downloads = Json::array();
      browser.dialog = nullptr;
    }
    auto c = active;
    c.target = args.at("target").get<std::string>();
    c.navigation_origin.clear(); c.citation_candidate.clear(); c.requested_url.clear();
    c.live.reset();
    c.upload = nullptr;
    c.image.clear();
    attach(browser, c);
    c.id = nonce();
    auto result = describe(c);
    result["tabs"] = tabs(browser);
    active = c;
    return result;
  }
  require((op == "preview" || op == "preview_text") && !active.target.empty(), "Select a tab first.");
  if (!active.approved) attach(browser, active);
  else check_target(browser, active.target);
  if (op == "preview_text") {
    // Local preview uses an independent isolated world, so it cannot replace
    // the agent's control references or approve a pending action.
    auto frame = browser.call("Page.getFrameTree").at("frameTree").at("frame").at("id");
    auto context = browser.call("Page.createIsolatedWorld",
        {{"frameId", frame}, {"worldName", "xmind-local-preview"}}).at("executionContextId").get<int>();
    auto page = browser.evaluate(std::string(browser_dom) +
        R"(({"action":"snapshot","start":0,"controlScope":"preview"}))", context);
    Json selected = Json::array();
    for (const auto &control : page.value("controls", Json::array()))
      if (control.contains("selected"))
        selected.push_back({{"label",control.at("label")},{"selected",control.at("selected")}});
    return {{"preview_text",page.value("text","")},{"selected",selected}};
  }
  auto image =
      browser
          .call("Page.captureScreenshot", {{"format", "jpeg"}, {"quality", 55}})
          .at("data")
          .get<std::string>();
  require(image.size() < 900000, "Screenshot is too large. Resize the window.");
  return {{"image", image},
          {"title", browser.evaluate("document.title.slice(0,200)")}};
}
std::string browser_binding(const std::string &session) {
  std::lock_guard lock(gate);
  auto it = connections.find(session);
#ifdef _WIN32
  if (it != connections.end() && !windows_browser::desktop().usable()) revoke_target(it->second);
#endif
  return it != connections.end() && !it->second.target.empty() ? it->second.id
                                                               : "";
}
std::string live_browser_binding(const std::string &session) {
  std::unique_lock lock(gate);
  auto it = connections.find(session);
  if (it == connections.end() || it->second.target.empty())
    return {};
#ifdef _WIN32
  if (!windows_browser::desktop().usable()) {
    revoke_target(it->second);
    return {};
  }
#endif
  const auto id = it->second.id, target = it->second.target;
  const auto address = it->second.endpoint;
  if (it->second.approved) {
    // Serialize access to this existing socket just like a tool operation.
    try {
      check_target(*it->second.approved, target, true);
      return id;
    } catch (...) {
      revoke_target(it->second);
      return {};
    }
  }
  // Never hold the shared session lock while opening a new socket. A late
  // response must not invalidate a new selection or authorize its use.
  lock.unlock();
  bool alive = false;
  try {
    Cdp probe(address);
    check_target(probe, target, true);
    alive = true;
  } catch (...) {
    // A missing or unresponsive target requires explicit reselection.
  }
  lock.lock();
  it = connections.find(session);
  if (it == connections.end() || it->second.id != id || it->second.target != target)
    return {};
  if (!alive) {
    revoke_target(it->second);
    return {};
  }
  return id;
}
#include "browser_actions.inc"
} // namespace agentflow

// One CDP connection per shared tab. The session gate serializes requests.
// Only bounded diagnostics are retained, never bodies, cookies or headers.
// A frame or its isolated world may disappear between a history read and
// evaluation. Only callers doing read-only observations may retry this.
struct BrowserDocumentChanged : std::runtime_error {
  BrowserDocumentChanged() : std::runtime_error("Browser document changed.") {}
};
struct Cdp {
  Socket socket;
  int seq = 0;
  std::string session;
  // Edge can retain an isolated world's globals after CDP detaches. Give
  // each new connection its own control namespace, separate from approval IDs.
  const std::string control_scope = nonce();
  Json console = Json::array(), network = Json::array(),
       downloads = Json::array(), dialog = nullptr;
  bool enabled = false;
  explicit Cdp(const BrowserEndpoint &address, bool approval = false) : socket(address.url) {
#ifdef _WIN32
    // Check before disclosing the browser path, then check the connected peer
    // before any protocol command, including a managed Browser.close.
    windows_browser::verify_listener(address.port, address.peer);
    SOCKET connected = INVALID_SOCKET;
    socket.set_socket_options([&connected](SOCKET value) { connected = value; });
#endif
    socket.set_connection_timeout(approval ? 18 : 2);
    socket.set_read_timeout(approval ? 18 : 5);
    socket.set_write_timeout(3);
    require(bool(socket.connect()),
            approval ? "Approve the connection in the browser, then try again." :
                       "Browser disconnected. Reconnect in Settings.");
#ifdef _WIN32
    socket.set_socket_options({});
    windows_browser::verify_connection(connected, address.peer);
#endif
    if (approval) socket.set_read_timeout(5);
  }
  static void push(Json &list, Json value) {
    if (list.size() >= 40)
      list.erase(list.begin());
    list.push_back(std::move(value));
  }
  void event(const Json &frame) {
    if (session.empty() || frame.value("sessionId", "") != session ||
        !frame.contains("params"))
      return;
    const auto &p = frame.at("params");
    auto method = frame.value("method", "");
    if (method == "Page.javascriptDialogOpening")
      dialog = {{"type", p.value("type", "")},
                {"message", p.value("message", "").substr(0, 300)}};
    if (method == "Page.javascriptDialogClosed")
      dialog = nullptr;
    if (method == "Page.downloadWillBegin")
      push(downloads, {{"name", p.value("suggestedFilename", "")},
                       {"id", p.value("guid", "")},
                       {"state", "started"}});
    if (method == "Page.downloadProgress")
      for (auto &item : downloads)
        if (item["id"] == p.at("guid"))
          item["state"] = p.at("state");
    if (method == "Network.responseReceived") {
      const auto &r = p.at("response");
      // Paths, queries, stack traces and console arguments can contain secrets.
      if (web(r.value("url", "")) && r.at("status").is_number())
        push(network, {{"status", r.at("status")}, {"type", p.value("type", "")}});
    }
    if (method == "Network.loadingFailed")
      push(network, {{"failed", true}, {"type", p.value("type", "")}});
    if (method == "Runtime.exceptionThrown") {
      const auto &d = p.at("exceptionDetails");
      push(console, {{"level", "exception"}, {"line", d.value("lineNumber", -1)},
                     {"column", d.value("columnNumber", -1)}});
    }
    if (method == "Runtime.consoleAPICalled")
      push(console, {{"level", p.value("type", "")},
                     {"arguments", p.at("args").size()}});
  }
  Json call(std::string method, Json params = Json::object()) {
#ifdef _WIN32
    windows_browser::require_desktop(windows_browser::desktop());
#endif
    Json request = {{"id", ++seq}, {"method", method}, {"params", params}};
    if (!session.empty() && !method.starts_with("Target.") &&
        !method.starts_with("Browser."))
      request["sessionId"] = session;
    require(socket.send(request.dump()), "Browser connection lost.");
    auto end = std::chrono::steady_clock::now() + 8s;
    std::string frame;
    while (std::chrono::steady_clock::now() < end &&
           socket.read(frame) == httplib::ws::Text) {
      auto reply = Json::parse(frame);
      if (!reply.contains("id")) {
        event(reply);
        continue;
      }
      if (reply.value("id", -1) != seq ||
          reply.value("sessionId", "") != request.value("sessionId", ""))
        continue;
      if (reply.contains("error") &&
          (method=="Page.createIsolatedWorld" || method=="Runtime.evaluate") &&
          reply.at("error").value("code",0)==-32000)
        throw BrowserDocumentChanged{};
      require(!reply.contains("error"),
              "Browser rejected the action or the tab was closed.");
      return reply.at("result");
    }
    throw std::runtime_error("Browser response timed out.");
  }
  Json evaluate(const std::string &code, int context = 0) {
    Json args = {{"expression", code}, {"returnByValue", true}};
    if (context)
      args["contextId"] = context;
    auto response = call("Runtime.evaluate", args);
    if (response.contains("exceptionDetails") ||
        (context && !response.at("result").contains("value")))
      throw BrowserDocumentChanged{};
    return response.at("result").at("value");
  }
  Json dom(const Json &input) {
    auto frame = call("Page.getFrameTree").at("frameTree").at("frame").at("id");
    auto context = call("Page.createIsolatedWorld",
                        {{"frameId", frame}, {"worldName", "xmind-controls"}})
                       .at("executionContextId")
                       .get<int>();
    auto scoped = input;
    scoped["controlScope"] = control_scope;
    auto result = evaluate(std::string(browser_dom) + "(" +
                               scoped.dump(-1, ' ', true) + ")",
                           context);
    if (result.contains("error")) {
      Json error={{"code","control_unavailable"},{"message",result.at("error")}};
      // Only a pre-input identity check can request another observation.
      if (!input.value("verify",false) && !input.value("check",false) &&
          result.value("stale",false))
        error["stale"]=true;
      return {{"error",std::move(error)}};
    }
    return result;
  }
  void enable() {
    if (enabled)
      return;
    call("Page.enable");
    call("Runtime.enable");
    call("Network.enable", {{"maxTotalBufferSize", 1024 * 1024}});
    enabled = true;
  }
  void mouse(const std::string &type, double x, double y, int buttons) {
    Json p = {{"type", type},
              {"x", x},
              {"y", y},
              {"buttons", buttons},
              {"button", buttons || type == "mouseReleased" ? "left" : "none"}};
    if (type != "mouseMoved")
      p["clickCount"] = 1;
    call("Input.dispatchMouseEvent", p);
  }
  void key(const std::string &key) {
    static const std::map<std::string, int> keys = {
        {"Enter", 13},     {"Tab", 9},       {"Escape", 27},
        {"ArrowLeft", 37}, {"ArrowUp", 38},  {"ArrowRight", 39},
        {"ArrowDown", 40}, {"Backspace", 8}, {"Delete", 46},
        {"Home", 36},      {"End", 35},      {"Space", 32},
        {"PageUp", 33},    {"PageDown", 34}};
    auto it = keys.find(key);
    require(it != keys.end(), "Unsupported key.");
    Json p = {{"type", "keyDown"},
              {"key", key == "Space" ? " " : key},
              {"code", key},
              {"windowsVirtualKeyCode", it->second}};
    if (key == "Enter" || key == "Space")
      p["text"] = key == "Enter" ? "\r" : " ";
    call("Input.dispatchKeyEvent", p);
    p["type"] = "keyUp";
    p.erase("text");
    call("Input.dispatchKeyEvent", p);
  }
};

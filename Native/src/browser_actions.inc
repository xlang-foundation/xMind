bool valid_browser_action(const Json &a) {
  if (!a.is_object() || !a.contains("action") || !a["action"].is_string())
    return false;
  auto op = a.at("action").get<std::string>();
  // An explicitly disabled optional flag has the same semantics as omission.
  // Keep all other fields for strict per-action validation. In particular
  // read_result still requires affirmative citation mode.
  if (a.contains("cite") && a.at("cite").is_boolean() && !a.at("cite").get<bool>()) {
    auto minimal=a;
    minimal.erase("cite");
    return valid_browser_action(minimal);
  }
  auto str = [&](const char *k, size_t n) {
    return a.contains(k) && a[k].is_string() &&
           !a[k].get_ref<const std::string &>().empty() &&
           a[k].get_ref<const std::string &>().size() <= n;
  };
  auto number = [&](const char *k, int low, int high) {
    return a.contains(k) && a[k].is_number_integer() && a[k] >= low &&
           a[k] <= high;
  };
  if (op == "snapshot" && a.contains("cite"))
    return a.size()==2 && a.at("cite")==true;
  if (op == "search" && a.contains("cite"))
    return a.size()==3 && a.at("cite")==true && str("text",512);
  if (op == "navigate")
    return a.size() == 2 && str("url", 2048) &&
           web(a.at("url").get<std::string>());
  if (op == "search" || op == "wait")
    return a.size() == 2 && str("text", 512);
  if (op == "switch_tab")
    return a.size() == 2 && str("tab", 80);
  if (op == "scroll")
    return a.size() == 2 && number("delta", -5000, 5000);
  if (op == "mobile")
    return a.size() == 3 && number("width", 240, 2000) &&
           number("height", 240, 3000);
  if (number("index", 0, 999999)) {
    if (op == "read_result")
      return a.size()==3 && a.contains("cite") && a.at("cite")==true;
    if (op == "key") {
      static const std::set<std::string> keys = {
          "Enter",   "Tab",       "Escape",    "ArrowLeft", "ArrowRight",
          "ArrowUp", "ArrowDown", "Backspace", "Delete",    "Home",
          "End",     "Space",     "PageUp",    "PageDown"};
      return a.size() == 3 && str("text", 32) &&
             keys.contains(a.at("text").get<std::string>());
    }
    if (op == "type" || op == "select")
      return a.size() == 3 && str("text", 512);
    if (op == "drag")
      return a.size() == 3 && number("to", 0, 999999);
    return a.size() == 2 && (op == "click" || op == "hover" || op == "enter" ||
                             op == "upload" || op == "download");
  }
  static const std::set<std::string> simple = {
      "snapshot", "accessibility", "back",      "forward", "reload",
      "tabs",     "new_tab",       "close_tab", "console", "network",
      "desktop",  "dialog",        "accept",    "dismiss", "downloads",
      "pdf",      "screenshot"};
  return a.size() == 1 && simple.contains(op);
}
static Json problem(const std::string &message) {
  return {{"error",
           {{"code", "browser_action_unavailable"}, {"message", message}}}};
}
static Json tab_action(Connection &c, const Json &args) {
  if (!c.managed)
    return problem("Only Settings can change a tab in an existing browser.");
  Cdp control(c.endpoint);
  auto op = args.at("action");
  auto pages = tabs(control);
  if (op == "tabs")
    return {{"tabs", pages}, {"current", c.target}};
  auto next = args.value("tab", "");
  if (op == "new_tab")
    next = control.call("Target.createTarget", {{"url", "about:blank"}})
               .at("targetId")
               .get<std::string>();
  else {
    if (op == "close_tab")
      for (auto &page : pages)
        if (page.at("id") != c.target) {
          next = page.at("id").get<std::string>();
          break;
        }
    if (next.empty() ||
        std::none_of(pages.begin(), pages.end(),
                     [&](const auto &page) { return page.at("id") == next; }))
      return problem(
          "Choose an available tab. Close the last tab from Settings.");
  }
  control.call("Target.activateTarget", {{"targetId", next}});
  if (op == "close_tab")
    control.call("Target.closeTarget", {{"targetId", c.target}});
  c.target = next;
  c.navigation_origin.clear();
  c.live.reset();
  c.id = nonce();
  c.upload = nullptr;
  c.image.clear();
  return {{"current", next}, {"next", "snapshot"}};
}
#ifdef __APPLE__
std::string browser_pdf_text(const std::string &);
static std::string read_pdf(Cdp &b) {
  // Read only the current PDF, in the tab's own origin. Never follow redirects
  // or pass cookies, response bodies or browser URLs to the model.
  auto frame = b.call("Page.getFrameTree").at("frameTree").at("frame");
  auto world =
      b.call("Page.createIsolatedWorld",
             {{"frameId", frame.at("id")}, {"worldName", "xmind-controls"}});
  auto read =
      b.call("Runtime.evaluate", {{"contextId", world.at("executionContextId")},
                                  {"awaitPromise", true},
                                  {"returnByValue", true},
                                  {"expression", R"JS(
    (async()=>{
      if(document.contentType!=='application/pdf')return '';
      const r=await fetch(location.href,{mode:'same-origin',redirect:'error',cache:'force-cache',signal:AbortSignal.timeout(3500)});
      if(!r.ok||!r.headers.get('content-type')?.startsWith('application/pdf'))return '';
      const reader=r.body.getReader();let size=0;const chunks=[];
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        if((size+=value.length)>8388608){await reader.cancel();return ''}
        chunks.push(value);
      }
      const f=new FileReader();
      return new Promise(resolve=>{f.onloadend=()=>resolve(f.result?.split(',')[1]||'');f.readAsDataURL(new Blob(chunks))});
    })()
  )JS"}});
  return browser_pdf_text(read.at("result").value("value", ""));
}
#endif
static bool ax_control(std::string_view role) {
  // Empty names are meaningful on interactive nodes. Keep anonymous layout
  // nodes out of the limited observation and never fall back to field values.
  for (auto candidate : {"button", "checkbox", "combobox", "link", "listbox",
                         "menuitem", "menuitemcheckbox", "menuitemradio",
                         "option", "radio", "searchbox", "slider", "spinbutton",
                         "switch", "tab", "textbox", "togglebutton", "treeitem"})
    if (role == candidate)
      return true;
  return false;
}
// Chromium can expose typed text as StaticText below an editable control,
// including contenteditable containers with a generic role.
static bool ax_field(const Json &node, std::string_view role) {
  if (node.contains("properties"))
    for (const auto &property : node.at("properties"))
      if (property.value("name", "") == "editable")
        return true;
  return role == "textbox" || role == "searchbox" || role == "spinbutton";
}
static Json accessibility(Cdp &b, bool pdf) {
  b.call("Accessibility.enable");
  auto tree = b.call("Accessibility.getFullAXTree");
  // CDP lists shallow siblings before nested fields. Traverse in reading
  // order so a long list below a form cannot crowd it out of the report.
  std::map<std::string, const Json *> remaining;
  std::vector<std::string> pending;
  for (const auto &node : tree.at("nodes")) {
    auto id = node.at("nodeId").get<std::string>();
    remaining.emplace(id, &node);
    if (!node.contains("parentId"))
      pending.push_back(id);
  }
  Json nodes = Json::array();
  std::string text;
  while (!pending.empty()) {
    auto item = remaining.extract(pending.back());
    pending.pop_back();
    if (item.empty())
      continue;
    const auto &node = *item.mapped();
    auto role = node.value("role", Json::object()).value("value", "");
    if (!ax_field(node, role) && node.contains("childIds")) {
      const auto &ids = node.at("childIds");
      for (auto it = ids.rbegin(); it != ids.rend(); ++it)
        pending.push_back(it->get<std::string>());
    }
    if (node.value("ignored", false))
      continue;
    auto name = node.value("name", Json::object()).value("value", "");
    if (role == "InlineTextBox" || (name.empty() && (pdf || !ax_control(role))))
      continue;
    if (pdf) {
      if (role == "StaticText" || role == "paragraph")
        text += name + "\n";
      if (text.size() > 12000)
        break;
    } else {
      if (nodes.size() == 100)
        return {{"nodes", nodes}, {"truncated", true}};
      nodes.push_back({{"role", role}, {"name", name.substr(0, 180)}});
    }
  }
  if (!pdf)
    return {{"nodes", nodes}};
  if (text.empty())
    return problem(
        "This viewer exposes no PDF text. Scanned documents need OCR.");
  return {{"text", text}};
}
static void ensure_browser_link(Connection &c) {
  if (!c.live) {
    auto link = c.approved ? c.approved : std::make_shared<Cdp>(c.endpoint);
    if (!c.approved) attach(*link, c);
    else check_target(*link, c.target);
    link->enable();
    if (c.managed)
      link->call("Emulation.setFocusEmulationEnabled", {{"enabled", true}});
    c.live = link;
  }
}
struct OriginChanged {};
struct BrowserChallenge {};
static void check_challenge_url(std::string_view url) {
  for (auto prefix : {"https://www.google.com/sorry/", "https://google.com/sorry/",
                      "https://www.bing.com/turing/captcha"})
    if (url.starts_with(prefix)) throw BrowserChallenge{};
}
static void check_challenge(Connection &c) {
  if (!c.live || !c.live->dialog.is_null() || c.target.empty()) return;
  auto &b=*c.live;
  const auto frame=b.call("Page.getFrameTree").at("frameTree").at("frame");
  const auto url=frame.value("url","");
  if (!web(url)) return;
  check_challenge_url(url);
  const auto world=b.call("Page.createIsolatedWorld",
      {{"frameId",frame.at("id")},{"worldName","xmind-controls"}})
      .at("executionContextId").get<int>();
  if (b.evaluate("Array.from(document.querySelectorAll('form#captcha-form,#b_captcha')).some(e=>e.getClientRects().length>0 && getComputedStyle(e).visibility==='visible')",world)==true)
    throw BrowserChallenge{};
}
static void check_navigation(Connection &c) {
  if (c.navigation_origin.empty())return;
  ensure_browser_link(c);
  const auto frame=c.live->call("Page.getFrameTree").at("frameTree").at("frame");
  // Compare the browser's canonical serialization, including the slash.
  // A hostname prefix or a different port must never count as a match.
  if (!frame.value("url","").starts_with(c.navigation_origin))
    throw OriginChanged{};
}
static Json operate(Connection &c, const Json &args, bool &observing) {
  const auto op = args.at("action").get<std::string>();
  // Only the very next approved snapshot can cite a clicked search link.
  const auto candidate=std::exchange(c.citation_candidate,{});
  // Only confirm a URL already supplied by the caller. A redirect target
  // can carry credentials and is never returned as part of this check.
  const auto requested=std::exchange(c.requested_url,{});
  if (op == "tabs" || op == "new_tab" || op == "switch_tab" ||
      op == "close_tab")
    return tab_action(c, args);
  ensure_browser_link(c);
  auto &b = *c.live;
  auto info =
      b.call("Target.getTargetInfo", {{"targetId", c.target}}).at("targetInfo");
  auto url = info.value("url", "");
  for (int retry = 0; url.empty() && retry < 20; ++retry) {
    std::this_thread::sleep_for(50ms);
    url = b.call("Target.getTargetInfo", {{"targetId", c.target}})
              .at("targetInfo")
              .value("url", "");
  }
  if (!web(url) && url != "about:blank")
    return problem("Select a regular web page.");
  if (op == "dialog")
    return {{"dialog", b.dialog}};
  if (op == "accept" || op == "dismiss") {
    if (b.dialog.is_null())
      return problem("No open dialog.");
    b.call("Page.handleJavaScriptDialog", {{"accept", op == "accept"}});
    return {{"handled", b.dialog.is_null()}};
  }
  if (!b.dialog.is_null())
    return {{"dialog", b.dialog}, {"next", "accept or dismiss"}};
  check_challenge(c);
  if (b.evaluate("!!document.getElementById('provider-settings')") == true)
    return problem("Choose a page outside xMind.");
  if (op == "console")
    return {{"messages", b.console}};
  if (op == "network")
    return {{"responses", b.network}};
  if (op == "downloads")
    return {{"downloads", b.downloads}};
  if (op == "screenshot") {
    if (!c.vision)
      return problem("Enable screenshot sharing with a compatible model in "
                     "Browser use first.");
    auto image =
        b.call("Page.captureScreenshot", {{"format", "jpeg"}, {"quality", 60}})
            .at("data")
            .get<std::string>();
    if (image.size() > 900000)
      return problem("Resize the window for a smaller screenshot.");
    c.image = std::move(image);
    c.ticket = nonce();
    return {
        {"image_ticket", c.ticket},
        {"note", "Image supplied only to the next compatible vision request."}};
  }
  if (op == "accessibility" || op == "pdf") {
    if (op == "pdf" && b.evaluate("document.contentType==='application/"
                                  "pdf'||!!document.querySelector('embed[type="
                                  "\"application/pdf\"]')") != true)
      return problem("Open a PDF in the selected tab first.");
#ifdef __APPLE__
    if (op == "pdf") {
      auto text = read_pdf(b);
      if (!text.empty())
        return {{"text", text}, {"source", "PDFKit"}};
    }
#endif
    return accessibility(b, op == "pdf");
  }
  if (op == "navigate" || op == "search") {
    auto target = op == "search" ? (c.engine == "google"
                                        ? "https://www.google.com/search?q="
                                        : "https://www.bing.com/search?q=") +
                                       httplib::encode_uri_component(
                                           args.at("text").get<std::string>())
                                 : args.at("url").get<std::string>();
    // Resolve default ports, IDNs and host aliases using the browser's URL
    // parser in a world where page scripts cannot replace the constructor.
    const auto initial=b.call("Page.getFrameTree").at("frameTree").at("frame");
    // A navigate request is idempotent on the exact live document. Do
    // not drop a fragment, query, or redirect, or reuse a failed load.
    // Explicit reload remains a separate action.
    if (op=="navigate" && url==target && initial.value("url","")==target &&
        initial.value("urlFragment","").empty() && !initial.contains("unreachableUrl")) {
      c.requested_url=target;
      return {{"navigation","already_here"},{"next","snapshot"},
              {"hint","The requested page is already open. Read it here. Use reload only for a requested refresh."}};
    }
    const auto root=initial.at("id");
    auto world=b.call("Page.createIsolatedWorld",
                      {{"frameId",root},{"worldName","xmind-controls"}})
                    .at("executionContextId").get<int>();
    auto origin=b.evaluate("new URL("+Json(target).dump(-1,' ',true)+").origin",world).get<std::string>();
    if (!web(origin))return problem("Choose a regular web address.");
    c.navigation_origin=origin+"/";
    auto response = b.call("Page.navigate", {{"url", target}});
    if (response.contains("errorText"))
      return problem("Navigation failed.");
    if (response.contains("loaderId")) {
      bool committed=false;
      for (int attempt = 0; attempt < 50; ++attempt) {
        std::this_thread::sleep_for(60ms);
        auto frame = b.call("Page.getFrameTree").at("frameTree").at("frame");
        // Verification redirects may supersede the original loader before
        // we see its commit. Do not return a generic timeout or a page body.
        check_challenge_url(frame.value("url",""));
        // A search can replace its own document before the first poll.
        // Accept only a fresh root loader at the exact search endpoint,
        // with one matching query. Never reuse a previous results page.
        const auto loader=frame.value("loaderId","");
        if (op=="search" && !loader.empty() && frame.at("id")==root &&
            !initial.value("loaderId","").empty() && loader!=initial.value("loaderId","")) {
          const auto url=frame.value("url","");
          const auto prefix=origin+"/search?";
          if (url.starts_with(prefix) && url.size()<=8192) {
            httplib::Params params;
            httplib::detail::parse_query_text(url.substr(prefix.size(),url.find('#')-prefix.size()),params);
            if (params.count("q")==1 && params.find("q")->second==args.at("text").get<std::string>()) {
              committed=true;
              break;
            }
          }
        }
        if (!loader.empty() && loader==response.at("loaderId").get<std::string>()) {
          committed=true;
          break;
        }
      }
      if (!committed)return problem("Navigation could not be confirmed.");
    }
    // Navigation does not attest to any links. Keep the cited observation
    // as a separate, independently authorized action.
    if(op=="navigate") c.requested_url=target;
    if(op=="search" && args.value("cite",false))
      return {{"navigation","started"},{"next","snapshot"},{"nextArguments",{{"action","snapshot"},{"cite",true}}}};
    return {{"navigation", "started"}, {"next", "snapshot"}};
  }
  if (op == "reload" || op == "back" || op == "forward") {
    if (op == "reload")
      b.call("Page.reload");
    else {
      auto history = b.call("Page.getNavigationHistory");
      int index =
          history.at("currentIndex").get<int>() + (op == "forward" ? 1 : -1);
      auto &entries = history.at("entries");
      if (index < 0 || size_t(index) >= entries.size() ||
          !web(entries[index].value("url", "")))
        return problem("No web page in that direction.");
      b.call("Page.navigateToHistoryEntry",
             {{"entryId", entries[index].at("id")}});
      c.navigation_origin.clear();
    }
    return {{"navigation", "started"}, {"next", "snapshot"}};
  }
  if (op == "desktop" || op == "mobile") {
    bool mobile = op == "mobile";
    if (mobile)
      b.call("Emulation.setDeviceMetricsOverride",
             {{"width", args.at("width")},
              {"height", args.at("height")},
              {"deviceScaleFactor", 1},
              {"mobile", true}});
    else
      b.call("Emulation.clearDeviceMetricsOverride");
    b.call("Emulation.setTouchEmulationEnabled", {{"enabled", mobile}});
    return b.evaluate("({width:innerWidth,height:innerHeight,touch:navigator."
                      "maxTouchPoints})");
  }
  if (op == "scroll") {
    if (c.approved) return b.dom(args);
    auto before = b.evaluate("scrollY");
    b.call("Input.dispatchMouseEvent", {{"type", "mouseWheel"},
                                        {"x", 30},
                                        {"y", 100},
                                        {"deltaX", 0},
                                        {"deltaY", args.at("delta")}});
    std::this_thread::sleep_for(160ms);
    return {{"from", before}, {"to", b.evaluate("scrollY")}};
  }
  if (op == "snapshot" || op == "wait") {
    for (int attempt = 0; attempt < 35; ++attempt) {
      try {
        if (b.evaluate("document.readyState!=='loading'&&!!document.body") ==
            true) {
          Json input = args;
          input["start"] = c.next;
          if (args.value("cite",false) && !candidate.empty())
            input["citationCandidate"]=candidate;
          if (op=="snapshot" && !requested.empty())
            input["requestedUrl"]=requested;
          auto result = b.dom(input);
          if (op == "snapshot") {
            // Make negative evidence explicit even when a long list of
            // controls separates the address comparison from the page text.
            if (!requested.empty() && result.contains("matchesRequestedUrl") &&
                result.at("matchesRequestedUrl")==false)
              result["addressStatus"]=session_prompts::address_mismatch;
            c.next = result.value("next", c.next);
            result.erase("next");
            return result;
          }
          if (result.value("found", false))
            return result;
        }
      } catch (const std::runtime_error &) {
        if (attempt == 34)
          throw;
      }
      std::this_thread::sleep_for(120ms);
    }
    return problem("Page or requested text did not become ready.");
  }
  auto input = args;
  if (op == "upload") {
    if (c.upload.is_null())
      return problem("Choose a file in Settings before approving upload.");
    input["file"] = std::exchange(c.upload, Json(nullptr));
  }
  if (op == "click" && c.approved)
    input["activateButton"] = true;
  Json listing;
  if (op == "read_result") {
    check_challenge(c);
    auto history=b.call("Page.getNavigationHistory");
    listing=history.at("entries").at(history.at("currentIndex").get<size_t>());
    if (listing.at("url")!=url) return problem("Search page changed. Read a new snapshot.");
  }
  Json point;
  // A live control may scroll or focus the page. Fail closed from here
  // unless the isolated world explicitly reports a pre-input rejection.
  observing=false;
  try {
    point=b.dom(input);
  } catch (const BrowserDocumentChanged &) {
    if (op!="read_result") throw;
    point={{"error",{{"code","control_unavailable"},{"stale",true}}}};
  }
  if (point.contains("error") && point.at("error").value("stale",false)) {
    point["next"]="snapshot";
    if (op!="read_result") return point;
    observing=true;
    // A stale index proves no result was opened. Observe the same listing
    // once, without dispatching input or mapping an old index to a new link.
    check_challenge(c);
    auto fresh=b.dom({{"action","snapshot"},{"cite",true},{"start",c.next},
                      {"expectedListing",url},{"renewControls",true}});
    if (!fresh.contains("searchResults")) return point;
    c.next=fresh.at("next").get<int>();
    return {{"source","listing"},{"visited",false},{"stale",true},
            {"refreshed",true},{"searchResults",std::move(fresh.at("searchResults"))}};
  }
  if (op=="read_result" && point.contains("listingResult"))
    return {{"source","listing"},{"visited",false},{"result",point.at("listingResult")}};
  if (point.contains("dispatched")) return point;
  if (point.contains("error") || op == "upload" || op == "select")
    return point;
  // Focus and pointer movement can run page handlers. Reobserve without
  // scrolling or refocusing before sending any input to the selected tab.
  if (op == "type" || op == "key" || op == "enter") {
    auto focus = b.dom({{"action",op},{"index",args.at("index")},{"verify",true}});
    if (focus.contains("error"))
      return focus;
    if (!focus.value("focused",false))
      return problem("Focus changed. Read a new snapshot.");
  }
  if (op == "type") {
    b.call("Input.insertText", {{"text", args.at("text")}});
    input["check"] = true;
    return b.dom(input);
  }
  if (op == "key" || op == "enter") {
    b.key(op == "enter" ? "Enter" : args.at("text").get<std::string>());
    if (op=="enter" || args.at("text")=="Enter")c.navigation_origin.clear();
    return {{"dispatched", op}, {"next", "snapshot"}};
  }
  if (op == "download") {
    if (!c.managed)
      return problem("Use a managed browser for downloads.");
    if (c.download_path.empty())
      return problem("Missing managed download folder.");
    fs::create_directories(c.download_path);
    b.call("Page.setDownloadBehavior",
           {{"behavior", "allow"}, {"downloadPath", c.download_path.string()}});
  }
  double x = point.at("x"), y = point.at("y");
  auto dest = point;
  if (op == "drag") {
    dest = b.dom({{"action", "drag"}, {"index", args.at("to")}});
    if (dest.contains("error"))
      return dest;
  }
  b.mouse("mouseMoved", x, y, 0);
  if (op == "hover")
    return {{"dispatched", "hover"}, {"next", "snapshot"}};
  Json verify={{"action",op},{"index",args.at("index")},{"verify",true}};
  if (op=="click" && c.approved && point.value("search",false))
    verify["activateResult"]={{"x",x},{"y",y}};
  const auto current = b.dom(verify);
  if (current.contains("error"))
    return current;
  if (current.at("x") != x || current.at("y") != y)
    return problem("Control moved. Read a new snapshot.");
  if (op == "drag") {
    const auto target = b.dom({{"action","drag"},{"index",args.at("to")},{"verify",true}});
    if (target.contains("error"))
      return target;
    if (target.at("x") != dest.at("x") || target.at("y") != dest.at("y"))
      return problem("Drop target moved. Read a new snapshot.");
  }
  const bool activated = op=="click" && current.value("activated",false);
  if (!activated) b.mouse("mousePressed", x, y, 1);
  if (op == "drag") {
    double dx = dest.at("x").get<double>() - x,
           dy = dest.at("y").get<double>() - y;
    for (int i = 1; i <= 12; ++i)
      b.mouse("mouseMoved", x + dx * i / 12, y + dy * i / 12, 1);
  }
  if (!activated) b.mouse("mouseReleased", dest.at("x"), dest.at("y"), 0);
  if (op=="click" || op=="read_result")c.navigation_origin.clear();
  if (op=="read_result") {
    // Never replay a dispatched click. Only return to the exact saved history entry.
    for (int i=0;i<40;++i) {
      std::this_thread::sleep_for(200ms);
      auto history=b.call("Page.getNavigationHistory");
      const auto index=history.at("currentIndex").get<size_t>();
      const auto& entries=history.at("entries");
      if (index==0 || entries.at(index-1).at("id")!=listing.at("id") ||
          entries.at(index-1).at("url")!=url) continue;
      const auto landed=entries.at(index).value("url","");
      check_challenge_url(landed);
      if (!web(landed) || landed==url ||
          std::regex_search(landed,std::regex(R"(^https?://([a-zA-Z0-9-]+\.)*(bing|google)\.com[:/])"))) continue;
      Json page;
      try {
        check_challenge(c);
        page=b.dom({{"action","result_page"},{"expected",landed}});
      } catch (const BrowserDocumentChanged &) {
        // Recheck history and the challenge guard, never repeat the click.
        continue;
      }
      if (page.value("pending",false)) continue;
      Json result={{"opened",point.at("label")},{"result",page},{"returned",false}};
      auto now=b.call("Page.getNavigationHistory");
      const auto& active=now.at("entries").at(now.at("currentIndex").get<size_t>());
      if (active.at("id")!=entries.at(index).at("id") || active.at("url")!=landed)
        return problem("Destination changed after opening. Inspect the selected tab.");
      b.call("Page.navigateToHistoryEntry",{{"entryId",listing.at("id")}});
      for (int wait=0;wait<30;++wait) {
        std::this_thread::sleep_for(100ms);
        auto back=b.call("Page.getNavigationHistory");
        const auto& entry=back.at("entries").at(back.at("currentIndex").get<size_t>());
        if (entry.at("id")!=listing.at("id") || entry.at("url")!=url) continue;
        Json refreshed;
        try {
          check_challenge(c);
          refreshed=b.dom({{"action","snapshot"},{"start",c.next},{"cite",true},{"expectedListing",url}});
        } catch (const BrowserDocumentChanged &) {
          // Preserve the verified destination if the listing is still loading.
          continue;
        }
        if (!refreshed.contains("searchResults")) continue;
        c.next=refreshed.at("next").get<int>();
        result["returned"]=true;
        result["searchResults"]=refreshed.at("searchResults");
        return result;
      }
      result["next"]="snapshot";
      return result;
    }
    return problem("Result click sent, destination unconfirmed. Inspect the tab before continuing.");
  }
  if (op == "download")
    return {{"requested", point["label"]}, {"next", "downloads"}};
  if (op == "click" && point.value("search", false)) {
    for (int i = 0; i < 40; ++i) {
      std::this_thread::sleep_for(200ms);
      auto current = b.call("Target.getTargetInfo", {{"targetId", c.target}})
                         .at("targetInfo")
                         .value("url", "");
      if (web(current) &&
          !std::regex_search(
              current,
              std::regex(
                  R"(^https?://([a-zA-Z0-9-]+\.)*(bing|google)\.com(:[0-9]+)?/(search|url|ck/|sorry/))"))) {
        if (current==point.value("citationCandidate",""))c.citation_candidate=current;
        return {{"clicked", point.at("label")},
                {"destination",
                 current.substr(
                     0, current.find_first_of("/?#", current.find("://") + 3))},
                {"next", "snapshot"}};
      }
    }
    return problem("The selected tab did not reach a result page.");
  }
  return {{"dispatched", op}, {"next", "snapshot"}};
}
Json browser_action(const std::string &binding, const Json &args,
                    std::string *successor) {
  if (successor) successor->clear();
  std::lock_guard lock(gate);
  if (!binding.empty() && valid_browser_action(args))
    for (auto &[owner, c] : connections) {
      if (c.id == binding && !c.target.empty()) {
#ifdef _WIN32
        if (!windows_browser::desktop().usable()) {
          revoke_target(c);
          throw BrowserNotDispatched(windows_browser::paused);
        }
#endif
        bool observing=args.at("action")=="read_result" || args.at("action")=="snapshot";
        try {
          check_navigation(c);
          auto result = operate(c, args, observing);
          check_navigation(c);
          if (args.at("action")=="snapshot" || args.at("action")=="search")
            check_challenge(c);
          // Expose evidence availability explicitly. Never derive a destination
          // from a title, breadcrumb, query or the hostname of a different row.
          if (args.value("cite",false) && result.contains("searchResults") &&
              result.at("searchResults").is_array()) {
            std::set<std::string> seen;
            for (auto& row:result.at("searchResults")) {
              if (!row.is_object()) continue;
              const auto link=row.find("url");
              if (link==row.end() || !link->is_string() || link->get_ref<const std::string&>().empty())
                row["urlStatus"]="unavailable";
              else if (!seen.insert(link->get_ref<const std::string&>()).second)
                row["urlStatus"]="duplicate";
              else row["urlStatus"]="observed";
            }
            result["distinctUrlCount"]=seen.size();
          }
          // Capture the new binding under the same lock as the approved tab
          // operation. A concurrent Settings selection must never qualify.
          if (successor && c.managed && c.id != binding && result.contains("current") &&
              !result.contains("error") && result.at("current") == c.target)
            *successor = c.id;
          // Repair only truncated UTF-8 at bounded diagnostic string
          // boundaries.
          return Json::parse(
              result.dump(-1, ' ', false, Json::error_handler_t::replace));
        } catch (const BrowserChallenge &) {
          revoke_target(c);
          return {{"error",{{"code","browser_challenge"},
                   {"message","Human verification required. Review the tab in your browser."}}}};
        } catch (const OriginChanged &) {
          revoke_target(c);
          return {{"error",{{"code","browser_origin_changed"},
                   {"message","The page changed site. Review and select the tab again in Settings."}}}};
        } catch (...) {
          c.live.reset();
          if (observing)
            return {{"error",{{"code","browser_observation_failed"}}},
                    {"visited",false},{"next","snapshot"}};
          throw;
        }
      }
    }
  throw BrowserNotDispatched("Check the selected browser and parameters.");
}
std::string take_browser_image(const std::string &binding,
                               const std::string &ticket) {
  std::lock_guard lock(gate);
  for (auto &[owner, c] : connections)
    if (c.id == binding && !ticket.empty() && c.ticket == ticket) {
#ifdef _WIN32
      if (!windows_browser::desktop().usable()) {
        revoke_target(c);
        return {};
      }
#endif
      c.ticket.clear();
      return std::exchange(c.image, {});
    }
  return {};
}

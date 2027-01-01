#include "browser_session.hpp"
#include "view_delete_routes.hpp"
#include "httplib.h"
#ifdef _WIN32
#include "windows_browser_scope.hpp"
#endif
#include <atomic>
#include <future>
#include <iostream>
#include <thread>
using namespace agentflow;
using Json = nlohmann::json;
static void check(bool ok) {
  if (!ok)
    throw std::runtime_error("Browser contract failed");
}
#ifdef _WIN32
static void check_desktop_scope(int port) {
  using namespace agentflow::windows_browser;
  const auto denied = [](auto action) {
    try { action(); } catch (const ScopeError &error) {
      check(std::string_view(error.what()) == paused);
      return;
    }
    throw std::runtime_error("Browser scope violation accepted");
  };
  for (auto current : {Desktop{0,true,true},Desktop{9,false,true},Desktop{9,true,false}}) {
    denied([&]{require_desktop(current);});
    check(!same_login(current,current.session,42,42));
  }
  const Desktop active{9,true,true};
  check(same_login(active,9,42,42));
  check(!same_login(active,8,42,42) && !same_login(active,9,43,42));
  check(!same_login(active,9,0,0));
  const auto identity = listener(port);
  check(identity.pid == GetCurrentProcessId() && identity.birth != 0);
  verify_listener(port,identity);
  denied([&]{verify_listener(port,{identity.pid + 1,identity.birth});});
  denied([&]{verify_listener(port,{identity.pid,identity.birth + 1});});
  SOCKET handle = INVALID_SOCKET;
  httplib::ws::WebSocketClient socket("ws://127.0.0.1:" + std::to_string(port) + "/devtools/browser/test");
  socket.set_socket_options([&](SOCKET connected) { handle = connected; });
  check(bool(socket.connect()));
  verify_connection(handle,identity);
  denied([&]{verify_connection(handle,{identity.pid,identity.birth + 1});});
  denied([&]{verify_connection(handle,{identity.pid + 1,identity.birth});});
  denied([&]{verify_connection(INVALID_SOCKET,identity);});
}
#endif
int main() {
  const std::string binding="/v1/connection-bindings/"+std::string(32,'c');
  check(allowed_view_delete_route(binding));
  check(allowed_view_delete_route("/v1/sessions/abc_123"));
  check(!allowed_view_delete_route(binding+"/sessions/abc_123"));
  for (const auto& prefix : {std::string("/v1"),binding}) {
    check(allowed_view_delete_route(prefix+"/sessions/s-1/inbox/req_1"));
    check(allowed_view_delete_route(prefix+"/sessions/s-1/permission-grants/g"));
    for(const auto suffix:{"/sessions//inbox/id","/sessions/s/inbox/","/sessions/s/inbox",
                           "/sessions/s/inbox/req/sub","/sessions/s/inbox/%2F","/sessions/s/inbox/1?x",
                           "/sessions/s/goal","/provider/configuration","/sessions/s/permission-grants/"})
      check(!allowed_view_delete_route(prefix+suffix));
  }
  for(const auto id:{std::string(31,'a'),std::string(33,'b'),std::string(32,'G')})
    check(!allowed_view_delete_route("/v1/connection-bindings/"+id+"/sessions/s/inbox/req"));
  check(!allowed_view_delete_route("/v1/sessions/active"));
  check(!allowed_view_delete_route("/v1/sessions/import"));
  check(!allowed_view_delete_route("/v1/sessions/s/inbox/"+std::string(129,'x')));
  httplib::Server server;
  const int port = server.bind_to_any_port("127.0.0.1");
  check(port >= 1024);
  std::atomic_int closed = 0, navigated = 0;
  std::atomic_bool reading=false;
  std::atomic_bool stale=false, reject_refresh=false;
  std::atomic_int refreshes=0;
  std::atomic_int clicks=0, backs=0, transient=0;
  std::atomic_bool search_test=false;
  std::atomic_bool remote = true;
  std::atomic_bool replaced = false;
  std::atomic_int empty_urls = 0, probes = 0;
  std::atomic_bool delay_next = false, resume = false;
  std::promise<void> delayed;
  server.Get("/json/version", [&](const auto &, auto &response) {
    auto endpoint = std::string("ws://") +
                    (remote ? "example.org" : "127.0.0.1") + ":" +
                    std::to_string(port) + "/devtools/browser/test";
    response.set_content(Json{{"webSocketDebuggerUrl", endpoint}}.dump(),
                         "application/json");
  });
  server.WebSocket(
      "/devtools/browser/test",
      [&](const auto &, httplib::ws::WebSocket &socket) {
        std::string frame;
        while (socket.read(frame) == httplib::ws::Text) {
          auto request = Json::parse(frame);
          auto method = request.at("method");
          if (method == "Target.getTargetInfo" && delay_next.exchange(false)) {
            delayed.set_value();
            for (int i = 0; i < 200 && !resume; ++i)
              std::this_thread::sleep_for(std::chrono::milliseconds(10));
            socket.send(Json{{"id", request.at("id")}, {"error", Json::object()}}.dump());
            continue;
          }
          Json info = {{"type", "page"},
                       {"targetId", replaced ? "page2" : "page1"},
                       {"title", "Test"},
                       {"url", "https://example.org/"}};
          Json reply = Json::object();
          if (method == "Target.getTargets")
            reply["targetInfos"] = Json::array(
                {info, Json{{"type", "page"}, {"url", "file:///private"}}});
          if (method == "Target.getTargetInfo") {
            ++probes;
            if (empty_urls > 0) {
              --empty_urls;
              info["url"] = "";
            }
            reply["targetInfo"] = info;
          }
          if (method == "Target.attachToTarget")
            reply["sessionId"] = "test-session";
          if (method == "Runtime.evaluate")
            reply["result"] = {{"value", !request.at("params")
                                              .value("expression", "")
                                              .starts_with("!!")}};
          if (method == "Runtime.evaluate" &&
              request.at("params").value("expression", "").find("form#captcha-form") != std::string::npos) {
            reply["result"]["value"] = false;
          }
          if (method == "Page.getFrameTree")
            reply["frameTree"]["frame"] = {{"id", "root"}, {"url", info.at("url")}};
          if (method == "Page.createIsolatedWorld")
            reply["executionContextId"] = 7;
          if (method == "Runtime.evaluate" &&
              request.at("params").value("expression", "").starts_with("new URL("))
            reply["result"]["value"] = search_test ? "https://www.google.com" : "https://example.org";
          if (search_test && method=="Page.navigate") reply["loaderId"]="initial";
          if (search_test && method=="Page.getFrameTree") {
            auto& current=reply["frameTree"]["frame"];
            current["loaderId"]=navigated==1?"old":navigated==2?"replacement":"third";
            if(navigated>1)current["url"]="https://www.google.com/search?q=example%20query&sei=test";
            if(navigated==4)current["url"]="https://www.google.com/sorry/index?q=PRIVATE";
          }
          if (reading) {
            if (method=="Input.dispatchMouseEvent" && request.at("params").at("type")=="mouseReleased") {
              ++clicks;
              transient=1;
            }
            if (method=="Page.navigateToHistoryEntry") {
              ++backs;
              transient=2;
            }
            if (method=="Page.getNavigationHistory")
              reply={{"currentIndex",clicks>backs?1:0},{"entries",Json::array({
                Json{{"id",20},{"url","https://example.org/"}},
                Json{{"id",21},{"url","https://docs.example.org/guide/"}}})}};
            if (method=="Page.createIsolatedWorld" && transient.exchange(0)) {
              socket.send(Json{{"id",request.at("id")},{"sessionId","test-session"},
                  {"error",{{"code",-32000},{"message","No frame with given id found"}}}}.dump());
              continue;
            }
            if (method=="Runtime.evaluate") {
              const auto expr=request.at("params").value("expression","");
              if (expr.find("form#captcha-form")==std::string::npos && expr.find("controlScope")!=std::string::npos) {
                auto &value=reply["result"]["value"];
                if (expr.find(R"("renewControls":true)")!=std::string::npos) {
                  ++refreshes;
                  if (reject_refresh) reply["exceptionDetails"]=Json::object();
                  else if (expr.find(R"("expectedListing":"https://example.org/")")!=std::string::npos &&
                           expr.find(R"("cite":true)")!=std::string::npos)
                    value={{"next",11},{"searchResults",Json::array({Json{{"index",8}},
                      Json{{"index",9},{"url","https://example.org/item"}},
                      Json{{"index",10},{"url","https://example.org/item"}}})}};
                }
                else if (stale && expr.find(R"("action":"read_result")")!=std::string::npos)
                  value={{"error","Control changed"},{"stale",true}};
                else if (expr.find(R"("action":"result_page")")!=std::string::npos)
                  value={{"url","https://docs.example.org/guide/"}};
                else if (expr.find(R"("action":"snapshot")")!=std::string::npos) {
                  value={{"next",4},{"searchResults",Json::array({Json{{"index",3}}})}};
                  if(expr.find(R"("requestedUrl":")")!=std::string::npos)
                    value["matchesRequestedUrl"]=expr.find(R"("requestedUrl":"https://example.org/")")!=std::string::npos;
                }
                else value={{"x",25},{"y",40},{"label","Documentation"}};
              }
            }
          }
          if (method == "Browser.close")
            ++closed;
          if (method == "Page.navigate" &&
              request.value("sessionId", "") == "test-session")
            ++navigated;
          if (method == "Runtime.enable") {
            Json event = {{"method", "Runtime.consoleAPICalled"},
                          {"params", {{"type", "error"},
                                      {"args", Json::array({Json{{"value", "secret"}}})}}}};
            socket.send(event.dump());
            for (auto id : {"other-tab", "test-session"}) {
              event["sessionId"] = id;
              socket.send(event.dump());
            }
          }
          Json response = {{"id", request.at("id")}, {"result", reply}};
          if (request.contains("sessionId")) {
            response["sessionId"] = "other-tab";
            response["error"] = Json::object();
            socket.send(response.dump());
            response.erase("error");
            response["sessionId"] = request.at("sessionId");
          }
          socket.send(response.dump());
        }
      });
  std::jthread listener([&] { server.listen_after_bind(); });
  server.wait_until_ready();
  try {
#ifdef _WIN32
    check_desktop_scope(port);
#endif
    auto discover =
        Json{{"action", "discover"}, {"session", "one"}, {"port", port}};
    bool refused = false;
    try {
      browser_settings(discover);
    } catch (const std::runtime_error &) {
      refused = true;
    }
    check(refused);
    remote = false;
    auto found = browser_settings(discover);
    check(found.at("tabs").size() == 1 && browser_binding("one").empty());
    Json select = {{"action", "select"},
                   {"session", "one"},
                   {"binding", found.at("binding")},
                   {"target", "page1"}};
    auto connected = browser_settings(select);
    auto binding = browser_binding("one");
    check(!binding.empty() && browser_binding("two").empty());
    check(browser_settings({{"action", "status"}, {"session", "two"}})
              .at("connected") == false);
    check(!valid_browser_action(
        {{"action", "navigate"}, {"url", "file:///tmp/test"}}));
    check(!valid_browser_action({{"action", "type"}, {"index", 0}}));
    check(
        !valid_browser_action({{"action", "snapshot"}, {"script", "alert()"}}));
    check(valid_browser_action({{"action", "click"}, {"index", 0}}));
    check(valid_browser_action(
        {{"action", "type"}, {"index", 1}, {"text", "test"}}));
    check(valid_browser_action({{"action","snapshot"},{"cite",true}}));
    for (auto args : {Json{{"action","search"},{"text","sample query"}},
                      Json{{"action","navigate"},{"url","https://example.org/"}},
                      Json{{"action","snapshot"}},Json{{"action","new_tab"}},
                      Json{{"action","click"},{"index",0}}}) {
      args["cite"]=false;
      check(valid_browser_action(args));
      args["unknown"]=false;
      check(!valid_browser_action(args));
      args.erase("unknown");
      args["cite"]="false";
      check(!valid_browser_action(args));
    }
    check(valid_browser_action({{"action","read_result"},{"index",2},{"cite",true}}));
    check(!valid_browser_action({{"action","read_result"},{"index",2}}));
    check(!valid_browser_action({{"action","read_result"},{"index",2},{"cite",false}}));
    check(!valid_browser_action({{"action","read_result"},{"index",2},{"cite",true},{"url","https://example.org"}}));
    check(!valid_browser_action({{"action","snapshot"},{"citationCandidate","https://evil.example/"}}));
    check(!valid_browser_action({{"action","snapshot"},{"requestedUrl","https://example.org/"}}));
    check(!valid_browser_action({{"action","snapshot"},{"cite","true"}}));
    check(!valid_browser_action({{"action","click"},{"index",0},{"cite",true}}));
    auto nav = Json{{"action", "navigate"}, {"url", "https://example.org/"},{"cite",false}};
    auto messages = browser_action(binding, {{"action", "console"}}).at("messages");
    check(messages == Json::array({Json{{"level", "error"}, {"arguments", 1}}}));
    reading=true;
    stale=true;
    const Json read={{"action","read_result"},{"index",2},{"cite",true}};
    const auto recovered=browser_action(binding,read);
    check(recovered.at("stale")==true && recovered.at("refreshed")==true &&
          recovered.at("visited")==false && recovered.at("searchResults").at(0).at("index")==8 &&
          refreshes==1 && clicks==0 && backs==0);
    const auto& rows=recovered.at("searchResults");
    check(recovered.at("distinctUrlCount")==1 && rows.at(0).at("urlStatus")=="unavailable" &&
          !rows.at(0).contains("url") && rows.at(1).at("urlStatus")=="observed" &&
          rows.at(2).at("urlStatus")=="duplicate");
    reject_refresh=true;
    const auto failed_refresh=browser_action(binding,read);
    check(failed_refresh.at("error").at("code")=="browser_observation_failed" &&
          failed_refresh.at("next")=="snapshot" && refreshes==2 && clicks==0 && backs==0);
    stale=false;
    reject_refresh=false;
    const auto observed=browser_action(binding,{{"action","read_result"},{"index",2},{"cite",true}});
    check(clicks==1 && backs==1 && observed.at("returned")==true &&
          observed.at("result").at("url")=="https://docs.example.org/guide/" &&
          observed.at("searchResults").at(0).at("index")==3);
    check(browser_action(binding, nav).at("navigation")=="already_here" && navigated==0);
    const Json snapshot={{"action","snapshot"}};
    const auto exact=browser_action(binding,snapshot);
    check(exact.at("matchesRequestedUrl")==true && !exact.contains("addressStatus"));
    const auto unpaired=browser_action(binding,snapshot);
    check(!unpaired.contains("matchesRequestedUrl") && !unpaired.contains("addressStatus"));
    nav["url"]="https://example.org/?view=other";
    check(browser_action(binding, nav).at("navigation") == "started" && navigated==1);
    const auto changed=browser_action(binding,snapshot);
    check(changed.at("matchesRequestedUrl")==false && changed.dump().find("view=other")==std::string::npos &&
          changed.at("addressStatus").get<std::string>().find("unavailable")!=std::string::npos);
    check(!browser_action(binding,snapshot).contains("addressStatus"));
    reading=false;
    select["binding"] = binding;
    auto next = browser_settings(select);
    refused = false;
    try {
      browser_action(binding, nav);
    } catch (const BrowserNotDispatched &) {
      refused = true;
    }
    check(refused && navigated == 1);
    Json stage = {{"action", "stage"}, {"session", "one"},
                  {"binding", next.at("binding")}, {"name", "test.bin"}};
    // Identical encoded lengths can represent either 512 KiB or one byte more.
    std::string encoded(699052, 'A');
    for (auto value : {std::string("A=AA"), std::string("A==="), encoded}) {
      stage["data"] = value;
      refused = false;
      try {
        browser_settings(stage);
      } catch (const std::runtime_error &) {
        refused = true;
      }
      check(refused && browser_binding("one") == next.at("binding").get<std::string>());
    }
    encoded.back() = '=';
    stage["data"] = encoded;
    auto staged = browser_settings(stage);
    check(staged.at("binding") != next.at("binding"));
    browser_settings({{"action", "disconnect"},
                      {"session", "one"},
                      {"binding", staged.at("binding")}});
    check(closed == 0 && browser_binding("one").empty());
    select["binding"] = browser_settings(discover).at("binding");
    auto prior = browser_settings(select).at("binding").get<std::string>();
    release_browser_session("one");
    check(closed == 0 && browser_binding("one").empty());
    refused = false;
    try {
      browser_action(prior, nav);
    } catch (const BrowserNotDispatched &) {
      refused = true;
    }
    check(refused && navigated == 1);
    select["binding"] = browser_settings(discover).at("binding");
    auto active = browser_settings(select).at("binding").get<std::string>();
    check(live_browser_binding("one") == active);
    probes = 0;
    empty_urls = 1;
    check(live_browser_binding("one") == active && probes == 2 && navigated == 1);
    probes = 0;
    empty_urls = 2;
    check(live_browser_binding("one").empty() && probes == 2 && browser_binding("one").empty());
    select["binding"] = browser_settings({{"action","status"},{"session","one"}}).at("binding");
    active = browser_settings(select).at("binding").get<std::string>();
    probes = 0;
    empty_urls = 1;
    replaced = true;
    check(live_browser_binding("one").empty() && browser_binding("one").empty());
    check(probes == 1 && navigated == 1);
    auto status = browser_settings({{"action", "status"}, {"session", "one"}});
    check(status.at("connected") == false && status.at("target") == "" &&
          status.at("tabs").at(0).at("id") == "page2");
    replaced = false;
    check(live_browser_binding("one").empty());
    select["binding"] = status.at("binding");
    auto restored = browser_settings(select).at("binding").get<std::string>();
    check(restored != active && live_browser_binding("one") == restored);
    replaced = true;
    status = browser_settings({{"action", "status"}, {"session", "one"}});
    check(status.at("connected") == false && browser_binding("one").empty());
    replaced = false;
    select["binding"] = status.at("binding");
    select["binding"] = browser_settings(select).at("binding");
    delay_next = true;
    auto late = std::async(std::launch::async, [] { return live_browser_binding("one"); });
    check(delayed.get_future().wait_for(std::chrono::seconds(2)) == std::future_status::ready);
    const auto renewed = browser_settings(select).at("binding").get<std::string>();
    resume = true;
    check(late.get().empty() && live_browser_binding("one") == renewed);
    // Search providers can replace the initial loader before CDP polls it.
    search_test=true;
    const Json cited={{"action","search"},{"text","example query"},{"cite",true}};
    check(valid_browser_action(cited));
    check(!valid_browser_action({{"action","search"},{"text","example query"},{"cite","true"}}));
    check(!valid_browser_action({{"action","search"},{"text","example query"},{"cite",true},{"index",1}}));
    const auto search=browser_action(renewed,cited);
    check(search.at("nextArguments")==Json{{"action","snapshot"},{"cite",true}} && !search.contains("searchResults"));
    const auto mismatch=browser_action(renewed,{{"action","search"},{"text","other query"}});
    const auto challenge=browser_action(renewed,{{"action","search"},{"text","example query"}});
    const bool released=browser_binding("one").empty();
    select["binding"]=renewed;
    browser_settings(select);
    check(search.value("navigation","")=="started" && mismatch.contains("error") && navigated==4);
    check(released && challenge.contains("error") && challenge.at("error").value("code","")=="browser_challenge" &&
          challenge.dump().find("PRIVATE")==std::string::npos);
    // An endpoint disappearing without Settings must withdraw authority too.
    server.stop();
    listener.join();
    check(live_browser_binding("one").empty() && browser_binding("one").empty());
    status = browser_settings({{"action", "status"}, {"session", "one"}});
    check(status.at("connected") == false && status.at("offline") == true);
    release_browser_session("one");
    check(closed == 0 && navigated == 4);
  } catch (const std::exception &e) {
    server.stop();
    std::cerr << e.what() << '\n';
    return 1;
  }
  server.stop();
}

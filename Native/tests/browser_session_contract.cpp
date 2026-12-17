#include "browser_session.hpp"
#include "httplib.h"
#include <atomic>
#include <iostream>
#include <thread>
using namespace agentflow;
using Json = nlohmann::json;
static void check(bool ok) {
  if (!ok)
    throw std::runtime_error("Browser contract failed");
}
int main() {
  httplib::Server server;
  const int port = server.bind_to_any_port("127.0.0.1");
  check(port >= 1024);
  std::atomic_int closed = 0, navigated = 0;
  std::atomic_bool remote = true;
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
          Json info = {{"type", "page"},
                       {"targetId", "page1"},
                       {"title", "Test"},
                       {"url", "https://example.org/"}};
          Json reply = Json::object();
          if (method == "Target.getTargets")
            reply["targetInfos"] = Json::array(
                {info, Json{{"type", "page"}, {"url", "file:///private"}}});
          if (method == "Target.getTargetInfo")
            reply["targetInfo"] = info;
          if (method == "Target.attachToTarget")
            reply["sessionId"] = "test-session";
          if (method == "Runtime.evaluate")
            reply["result"] = {{"value", !request.at("params")
                                              .value("expression", "")
                                              .starts_with("!!")}};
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
    auto nav = Json{{"action", "navigate"}, {"url", "https://example.org/"}};
    auto messages = browser_action(binding, {{"action", "console"}}).at("messages");
    check(messages == Json::array({Json{{"level", "error"}, {"arguments", 1}}}));
    browser_action(binding, nav);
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
  } catch (const std::exception &e) {
    server.stop();
    std::cerr << e.what() << '\n';
    return 1;
  }
  server.stop();
}

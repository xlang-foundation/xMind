#pragma once
#include "agentflow/mcp_tool_client.hpp"
#include "browser_session.hpp"
namespace agentflow {
class BrowserPeer final : public McpToolClient {
  using Json = nlohmann::json;
  std::string binding_;
  std::string successor_;
  unsigned sequence_ = 0;
  McpServerDescription description_{
      McpWireEra::legacy, "2025-11-25", R"({"tools":{}})",
      R"({"name":"xmind-browser","version":"1"})", ""};

public:
  explicit BrowserPeer(std::string binding) : binding_(std::move(binding)) {}
  const std::string &successor() const { return successor_; }
  bool ready() const override { return !binding_.empty(); }
  const McpServerDescription &server() const override { return description_; }
  void shutdown() noexcept override { binding_.clear(); }
  McpToolPage list_tools(std::optional<std::string>, Deadline,
                         std::stop_token) override {
    return {{{"browser_use", browser_help, browser_schema().dump(), "{}",
              std::nullopt}},
            std::nullopt};
  }

private:
  McpToolReply call_tool(const std::string &name, std::string_view input,
                         Deadline deadline, std::stop_token cancel,
                         const McpInputFulfillment &) override {
    auto id = "browser-" + std::to_string(++sequence_);
    if (name != "browser_use" || cancel.stop_requested() ||
        std::chrono::steady_clock::now() >= deadline)
      throw McpDispatchFailure(false, id, "");
    auto args = Json::parse(input);
    if (!valid_browser_action(args))
      throw McpDispatchFailure(false, id, "");
    Json observation;
    try {
      observation = browser_action(binding_, args, &successor_);
    } catch (const BrowserNotDispatched &) {
      throw McpDispatchFailure(false, id, "");
    }
    Json result = {
        {"content",
         Json::array({Json{{"type", "text"}, {"text", observation.dump()}}})}};
    Json response = {{"id", id}, {"jsonrpc", "2.0"}, {"result", result}};
    return {id, response.dump(), result.dump(), false, std::nullopt};
  }
};

} // namespace agentflow

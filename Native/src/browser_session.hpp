#pragma once
#include "nlohmann/json.hpp"
#include <stdexcept>
namespace agentflow {
nlohmann::json browser_settings(const nlohmann::json &);
std::string browser_binding(const std::string &session);
// Verify the selected CDP target, without attaching or choosing another tab.
std::string live_browser_binding(const std::string &session);
void release_browser_session(const std::string &session);
std::string take_browser_image(const std::string &binding,
                               const std::string &ticket);
nlohmann::json browser_action(const std::string &binding,
                              const nlohmann::json &args,
                              std::string *successor = nullptr);
struct BrowserNotDispatched : std::runtime_error {
  using std::runtime_error::runtime_error;
};
bool valid_browser_action(const nlohmann::json &);
extern const char* const browser_help;
inline nlohmann::json browser_schema() {
  return nlohmann::json::parse(R"({
"type":"object","properties":{
"action":{"type":"string","enum":["navigate","search","read_result","snapshot","accessibility","click","hover","type","select","enter","key","drag","scroll","wait","back","forward","reload","tabs","new_tab","switch_tab","close_tab","console","network","mobile","desktop","dialog","accept","dismiss","upload","download","downloads","pdf","screenshot"]},
"cite":{"type":"boolean"},"url":{"type":"string","maxLength":2048},"text":{"type":"string","maxLength":512},
"index":{"type":"integer","minimum":0,"maximum":999999},"to":{"type":"integer","minimum":0,"maximum":999999},
"tab":{"type":"string","maxLength":80},"delta":{"type":"integer","minimum":-5000,"maximum":5000},
"width":{"type":"integer","minimum":240,"maximum":2000},"height":{"type":"integer","minimum":240,"maximum":3000}
},"required":["action"],"additionalProperties":false})");
}
} // namespace agentflow

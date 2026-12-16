#pragma once
#include "nlohmann/json.hpp"
#include <string_view>

namespace agentflow {
// Per run. Always read fresh data. Compare what the model actually saw,
// independent of call IDs, declaration hints and requested page limits.
class ReadProgress {
    using Json = nlohmann::json;
    Json previous_;
    unsigned consecutive_ = 0;
public:
    bool stopped() const { return consecutive_ >= 4; }

    void observe(std::string_view tool, Json& result) {
        if (stopped()) return;
        if (tool != "read_file" || result.contains("error") || !result.contains("content")) {
            previous_ = nullptr;
            consecutive_ = 0;
            return;
        }
        Json page = Json::array({result.at("path"), result.at("offset"),
                                 result.at("content"), result.at("has_more")});
        if (page != previous_) {
            previous_.swap(page);
            consecutive_ = 0;
        }
        if (++consecutive_ >= 2)
            result["read_guidance"] = stopped()
                ? "Stopped after four consecutive reads of the same unchanged page."
                : "This page is unchanged. Use its contents, follow next_offset if present, or take a different step. Four consecutive identical pages stop this run.";
    }
};
} // namespace agentflow

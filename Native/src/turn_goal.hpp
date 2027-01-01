#pragma once
#include <cstddef>
#include <string>

namespace agentflow {
struct Message;
struct ModelRequest;

// Track the latest user message across groups, including trailing tool replies.
// Apply before provider replay digests and token counting.
class TurnGoalProjection {
public:
    void capture(const Message&,std::size_t index);
    void apply(ModelRequest&) const;
private:
    std::string payload_;
    std::size_t index_=0;
};
}

#pragma once

namespace agentflow::detail {
inline constexpr char edit_literal_mismatch_json[]=
    R"({"error":{"code":"edit_literal_mismatch","message":"The supplied old_text did not match the expected number of exact occurrences. No edit was proposed or applied. Use a short, unique substring copied verbatim from the current file, including whitespace."}})";
}

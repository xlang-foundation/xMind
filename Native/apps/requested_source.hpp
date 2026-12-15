#pragma once
#include <optional>
#include <string>
#include <string_view>

namespace agentflow {
// Recognize only an initial, explicit source read. Never scan conversation
// history, tool output, arbitrary mentions, URLs or filesystem candidates.
inline std::optional<std::string> requested_source(std::string_view prompt) {
    using namespace std::literals;
    if (!prompt.starts_with("Read ") && !prompt.starts_with("read ")) return {};
    prompt.remove_prefix(5);
    if (prompt.empty()) return {};
    const char quote=prompt.front();
    const bool quoted=quote=='`'||quote=='"'||quote=='\'';
    if (quoted) prompt.remove_prefix(1);
    const auto end=quoted ? prompt.find(quote) : prompt.find_first_of("\n\r,;:?");
    const auto candidate=prompt.substr(0,end);
    if (quoted && end==prompt.npos) return {};
    for (std::size_t i=0;i<candidate.size()&&i<4096;++i) {
        const char c=candidate[i];
        if (static_cast<unsigned char>(c)<32 || c=='\\' || c==':' || c=='#' || c=='?' ||
            c=='*' || c=='|' || c=='<' || c=='>' || c=='"' || c=='`') return {};
        if ((i==0 || candidate[i-1]=='/') && (c=='.'||c=='/'||c==' ')) return {};
        if (c!='.') continue;
        for (auto suffix : {".cpp"sv,".hpp"sv,".cc"sv,".c"sv,".h"sv,".js"sv,".mjs"sv,".cjs"sv,
                            ".ts"sv,".tsx"sv,".jsx"sv,".vue"sv,".html"sv,".css"sv,".py"sv,
                            ".go"sv,".rs"sv,".java"sv,".cs"sv,".swift"sv,".kt"sv,".x"sv}) {
            if (!candidate.substr(i).starts_with(suffix)) continue;
            const auto n=i+suffix.size();
            if (n>4096) return {};
            if (quoted && n!=candidate.size()) continue;
            if (!quoted && n<candidate.size() && candidate[n]!=' ' &&
                !(candidate[n]=='.' && (n+1==candidate.size()||candidate[n+1]==' '))) continue;
            const auto path=candidate.substr(0,n);
            // Bare names containing spaces need a directory prefix. Quote
            // root filenames with spaces to distinguish them from prose.
            if (!quoted && path.find(' ')<path.find('/')) return {};
            return std::string(path);
        }
    }
    return {};
}
}

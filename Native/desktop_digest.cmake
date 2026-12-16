file(SHA256 "${PEER}" desktop_sha)
file(WRITE "${HEADER}" "#pragma once\nnamespace agentflow::desktop { inline constexpr char peer_digest[] = \"${desktop_sha}\"; }\n")

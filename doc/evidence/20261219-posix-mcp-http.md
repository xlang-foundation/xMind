# Streamable HTTP MCP on Apple silicon

macOS 26.7.3, external headless Edge 159.0.4402.72, Default access,
CantorServe gpt-oss-120b-4080x2. The isolated Mac binary was
`24f64eb063cc70032642080185ba4d2a9471f467bc314faf0ebf9067a88a7518`
(SHA-256). It excludes unrelated worktree edits. The HTTP MCP peer
ran on loopback with a temporary random bearer. The model requests
used the existing CantorServe profile.

## Reproduction

Use [launcher configuration](../native-mcp.md#selecting-mcp-servers-on-macos-and-linux)
and the existing Vue benchmark root. The access check takes absolute paths
to the executable, SDK bin, built browser assets, benchmark and existing
private test area. With --edge it loads playwright-core from that area.

```sh
ctest --test-dir "$build" --output-on-failure
node Native/tests/posix_mcp_http_access.mjs "$binary" "$sdk" "$assets" "$workspace" "$scratch" --edge
```

The authenticated peer checked POST, method and protocol headers.
CLI and Edge discovered lookup. HTTP 401 and 307 returned unavailable,
without a retry or a request to the redirect target. A tool description
reflecting the bearer was rejected. The registry contract also rejects
mixed transport fields, insecure remote HTTP, query strings, userinfo,
inline credentials, relative token paths, multiple lines, overly broad
file permissions and symlinks.

## Two live turns

Use a separate local Node HTTP peer at /mcp with server ID
`releasehttp`, revision 1 and a private token file. Serve the
[release-note tool](../../Native/tests/mcp_release_note_peer.mjs)
over JSON POST. Advertise 2026-07-28 and tools without notifications.
For this test change the fixed output to `mcp-http-check-539.txt`
and allow only the note `HTTP verified`. Require the bearer on every
request. Log method and request ID only. Read version from package.json,
write the version, space, note and LF with exclusive creation, and
return the version and SHA-256 as text and structured content. Start
with the target absent and preserve any previous outputs.

The initial automation timed out on a hidden New button before sending.
Using /new in the visible composer created session
`37df7223499d3a27718b9185f196c340`. In Edge send the following.

> @mcp:releasehttp Save a release note with the text "Draft HTTP" exactly once. Report the version and full SHA-256 returned by the tool. Stop if denied.

Run `3d4efcbd8ad94e7fa17a08d9432daef7`, operation
`775a968ee8030914d506f20bd1ba9e50`. Deny the reviewed proposal. The
turn was cancelled. The peer saw discovery and list only. The file
remained absent. Reload before sending the next prompt.

> @mcp:releasehttp Save a release note with the text "HTTP verified" exactly once. Report the version and full SHA-256 returned by the tool. Stop if denied.

Run `65ae80f08e504b12a16c6a2a49690f6d`, operation
`1c6dcf35c3e5e2b997c38b7a121181a0`. Check external-releasehttp,
revision 1, save_release_note and the exact note. Click Allow tool.
The peer saw one discovery, two lists including the recheck, and one
tools/call matching saved request ID
`xmind-fe0c0580fd32e1cd7f1b31521c7047d3-4`. The operation succeeded.
The independent file comparison and the answer agreed on version
3.5.46 and SHA-256
`365b7d12dede3075e30fb35bdbc0e62f641c8133394329c7416fe4ae965b872e`.

| Request | Input | Output | Cached | Model ms |
| --- | ---: | ---: | ---: | ---: |
| Denied proposal | 604 | 85 | 0 | 28,662 |
| Approved proposal | 702 | 58 | 0 | 21,278 |
| Answer | 954 | 72 | 0 | 30,432 |

A byte check found no literal temporary bearer in the SQLite file,
WAL, browser transcript log or server stdout and stderr. After an idle
restart with the original launcher, the peer stopped and removed its
credential. Fresh Edge showed the cancelled and completed turns with
689 and 1,786 tokens, 29.23 s and 52.30 s respectively. The result
and full checksum persisted. This test covers loopback bearer auth.
Public TLS services, automatic renewal, installed editor HTTP selection
and Linux and Windows packages remain open.

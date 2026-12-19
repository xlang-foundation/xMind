# Rotating an MCP bearer during review

Apple silicon macOS 26.7.3, Edge 159.0.4402.72 in headless mode,
Default access, CantorServe gpt-oss-120b-4080x2. Isolated build SHA-256
`5b1f8256e7bae0493bd8e107e05c991e39e8c4069d5ab2fd94bef199268c4262`
excludes unrelated worktree edits.

## Discovery regression

Run the [HTTP access check](../../Native/tests/posix_mcp_http_access.mjs)
with the [same paths and --edge option](20261219-posix-mcp-http.md#reproduction).
On the previous build the first fresh discovery following a token
replacement returned CLI exit 5. The backend still sent its startup
credential. The new build passed the same test. Replacing the credential
during server/discover stopped the next list request. Replacing it
during tools/list suppressed the stale catalogue. A fresh discovery
after each rotation worked. A missing or group-readable file produced
no request. Replacing it with a private file restored access. The
external Edge settings panel showed the authenticated tool.

## Pending approval in Edge

Use the [previous live HTTP fixture](20261219-posix-mcp-http.md#two-live-turns)
with a new create-only target `mcp-http-check-544.txt` and the sole
allowed note `Rotated bearer`. Keep the token outside the workspace.
The peer generates a random bearer, checks every Authorization header
and logs each method and request ID. Open /new in the same benchmark
workspace and send the following.

> @mcp:releasehttp Save a release note with the text "Old bearer" exactly once. Report the version and full SHA-256 returned by the tool. Stop if denied.

Session `d363a2099c011fad00a5027b1141e841`, run
`34a36ab463a8419681042cf6fb01c631`. Wait for the reviewed proposal to
show save_release_note and the exact note. Leave both decision buttons
untouched. Have the peer generate a new token, write it to a mode 0600
sibling file, rename that file over the original and switch to requiring
the replacement header. The journal recorded awaiting approval followed
by cancellation of operation `8d92f81c3b145dd48f7c2d11112b9442`.
The run failed with `mcp_access_revoked`. No call reached the peer and
the target stayed absent. Reload and send a new request without
restarting either process.

> @mcp:releasehttp Save a release note with the text "Rotated bearer" exactly once. Report the version and full SHA-256 returned by the tool. Stop if denied.

Run `5d5a1b06ee474aae85ab9ee14d5cd093` discovered the tool under
the new credential. Inspect external-releasehttp, revision 1,
save_release_note and the new note. Click Allow tool only for
`eb74269210e02034bc4790a1e6abdd0b`. The peer log showed a second list
and exactly one tools/call. Its request ID
`xmind-44db90f1418cc22fd5436b681d81403f-4` matched the saved result.
The file contained `3.5.46 Rotated bearer` and one LF. Independent
SHA-256 and the answer both gave
`2f1b9c24b6c6aba791d80c4b5efc05d4b9938596400fc82e85e2f47a7014f380`.

| Request | Input | Output | Cached | Model ms |
| --- | ---: | ---: | ---: | ---: |
| Revoked proposal | 605 | 74 | 0 | 26,117 |
| New proposal | 693 | 73 | 0 | 23,294 |
| Answer | 956 | 73 | 0 | 28,987 |

The peer and temporary bearer were retired after restoring the normal
launcher. Fresh Edge after restart showed a failed turn with 679 tokens
in 26.77 s and a completed turn with 1,795 tokens in 52.84 s. All 60
isolated native tests passed in 96.25 s.

The credential provider still issues the replacement. xMind checks the
pinned directory entry and file metadata while reviewing and before HTTP
sends. A local file check cannot recall a request already sent or make
the interval between that check and remote execution atomic. This test
does not cover OAuth refresh, public endpoints or other platforms.

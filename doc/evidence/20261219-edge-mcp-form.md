# MCP form submission on macOS and Linux

## Regression

On December 19, 2026, an external headless Microsoft Edge session used the Mac
xMind backend on port 56384, Default access, CantorServe and
`gpt-oss-120b-4080x2`. The local stdio peer only reviewed the existing Vue
benchmark. The model chose a tool through an explicit MCP mention. Each
tool invocation needed separate approval before it could display a form.

In session `1f2d9f2486d3936aaf2915ee319cc7d3`, declining the first form
(run `a57fa296e7404b108be85e415efdfadb`) produced no file. On the second
run (`660562f3dc554fb99644cbe1053e1ef8`), Submit left the request waiting.
Reopening Activity and submitting again reproduced HTTP 503 “Agent executor
is unavailable”. Decline then returned 200 and closed that same request.
No file was created. The terminal run status alone missed this failure.

The HTTP handler rejected all accepted input outside Windows before
persistence. macOS and Linux now apply the same bounded structural schema
rules as the POSIX MCP dispatcher. Windows retains its worker. Native
tests check both boolean values, missing and additional fields, a string
in place of a boolean, unsupported regex and oversized schemas.

## Repeat the web check

Use an isolated Vue 3.5.46 benchmark where `mcp-version-review.json`
is absent. Preserve any existing output. Configure one temporary stdio
server in the launch environment with this shape, substituting absolute
paths. The peer refuses any other version or an existing output file.

```json
{"servers":[{"id":"review","enabled":true,"revision":1,"transport":"stdio",
"working_directory":"/absolute/vue-benchmark","executable":"/absolute/node",
"arguments":["/absolute/xMind/Tools/vue-mcp-review-peer.mjs"]}]}
```

1. In Edge ask “@mcp:review Ask me again whether to save the Vue package version. Use review_package_version once. Report the version and whether the file was written.”
2. Review the proposed tool, server, revision and empty arguments. Allow only that operation. Reload while the form is waiting. Select Review input. Confirm there is no preselected answer and no file.
3. Choose No, wait through a poll, and submit. Expect one HTTP 200 and a persisted false value. Verify the file remains absent.
4. In the same session ask “@mcp:review Review the Vue package version again. Ask through the tool form, then use its result to summarize what happened. Use review_package_version once. Report the version and whether the file was written.” Repeat with Yes. Compare the output byte for byte with the version in package.json.
5. Remove the temporary peer from the launch environment after all runs settle. Reconnect and compare session metrics with the local journal using `Tools/check-edge-usage.mjs`.

## Linux ARM64

Use the [Linux guest procedure](20261219-linux-arm64-guest.md) with
`--mcp`. The runner now includes the JSON Schema contract. The larger
image produced “Initramfs unpacking failed: write error” in the 512 MiB
guest and wait status 11 for the final executable. The failure reproduced
even when running that executable alone. With 768 MiB the identical image
passed all seven checks on three consecutive cold boots. A fresh build
also passed all seven with source and image hash checks. The runner now
checks the kernel log for unpacking errors.

The guest tested the shared form validator and an independent subprocess.
The live Edge, HTTP, journal and model workflow ran on macOS only. Linux
desktop, Linux x86-64 and Windows release qualification remain open.

## Mac observations after the fix

Both web submissions returned HTTP 200 after a reload and a 6.1 second
pause with the choice selected. Each of the four runs had one operation,
one answered input event and a final peer reply matching its request ID.

| Run | Saved answer | Independent result |
| --- | --- | --- |
| `45b0486fed2c47c8aa9396c5a391ae92` | false | No file. The model repeated the question in its final reply despite the recorded answer. |
| `b1c0e3a52ecd42869f503a5cbf13a84a` | true | Exactly one newline-terminated JSON object containing version 3.5.46. The model reported the version and write correctly. |

After removing the test peer and restarting, Edge restored the completed
session. The view matched SQLite across four turns and eight model
requests with 7,632 input, 440 output and zero cached tokens. Reconnecting
created no new run. The view's failed-turn count of zero does not account
for the recovered HTTP 503 above.

Mac tests passed 60/60 native, 359/359 browser and 848/848 editor.
The editor suite does not establish a live VS Code run. The Mac build
used the clean incremental source mirror with these native changes and
excluded unrelated workspace edits.

| Input or result | SHA-256 |
| --- | --- |
| Mac xmind | `a8bb018acc2f721c711d268575f89af52a1c05607884bed81984979bdae0a640` |
| Shared chat.js | `d88d386bfbc9fdff1b7dd4e12e6246cf4a93cba0fe310c130ae9d69770aeb9bb` |
| Vue package.json before and after | `00627823a4c679803a367d83171820b061492dd380c604a5e7a40a2cb9faed42` |
| mcp-version-review.json | `4772f5713534b71de28b94b365afb69315bc17fc9ff7dd45a23c9772f7d079b2` |
| Fresh Linux guest archive | `3625e0609b997bf3dfe6fd97dc26dea28882ad31643baa8919ba88e3b011c88e` |

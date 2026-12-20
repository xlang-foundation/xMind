# Linux ARM64 recovery after a file read

External Edge on macOS used a diskless Linux guest with the existing Vue
benchmark, Default permissions and CantorServe gpt-oss-120b-4080x2.
The [same test peer as macOS](../../Native/tests/posix_read_timeout_peer.hpp)
throws a response-body deadline exception immediately after the file read.
That attempt never reaches the network. The model request for the read
and the final answer both used live CantorServe. This checks recovery
logic and UI reporting. It does not test the underlying network timer.

## Reproduction

Use the [live Vue setup](20261219-linux-vue-live.md#reproduction).
Include Native/tests/posix_read_timeout_peer.hpp in the validated source
snapshot. Regenerate the Linux Ninja graph using the same SDK, object
prefix and LLVM path used for the normal guest.

```sh
cd "$d"
node "$root/Tools/linux-journal-build.mjs" "$xlang" "$zig" "$src"
zsh "$root/Tools/check-linux-vue-live.zsh" "$d" "$base" "$zig" "$image" "$ca" --timeout
```

Only this mode selects linux-xmind-timeout-peer. Never package this
binary. The regular linux-xmind retained SHA-256
`77811633500e8d0549ab3538fd4c4c2b1e009f7f3450a86e4ea0a4585e21e5cb`.
The test executable SHA-256 is in each guest receipt.

In Edge select the benchmark model and send once.

> Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.

Expand the request list, check the retry explanation and reload after
completion. Revoke the disposable key, confirm Revoked, close the guest
tab and signal the host as directed by the launcher. Require the guest
audit and input verification to pass.

## Observations

The [first guest](20261219-linux-timeout-first.receipts) answered correctly
in 39.56 s but failed grading. The audit assumed a direct read and
expected two attempts. The trace showed a separate model request for the
read, so it recorded three. The corrected checker requires the exact
event order for either path including the usage of the optional initial
request. Both runs here exercised the model-requested path.

The [fresh replay](20261219-linux-timeout-replay.receipts) passed. At
36 seconds Edge showed the saved read and disabled tools while waiting
for the third request. The first and third attempts had usage. The
injected timeout displayed dashes for tokens and first output.

| Request | Input | Output | Cached | First output | Model time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Read request | 652 | 43 | 0 | 16.26 s | 20.60 s |
| Injected deadline | — | — | — | — | 0.00 s |
| Answer | 760 | 58 | 0 | 19.18 s | 24.35 s |

The 44.95 s turn showed ≥1412 input, ≥101 output, ≥0 cached and ≥1513
total. Reload retained both the partial totals and the correct settings
`"target": "es2016"` and `"module": "esnext"`. The journal recorded
one user prompt, one read of tsconfig.json, one retry, one final answer
and zero operations. The read digest matched the Mac source file and
the Vue input digest stayed unchanged. Both temporary keys were revoked.

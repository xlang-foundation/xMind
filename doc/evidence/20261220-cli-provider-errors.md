# Saved provider errors in the Mac and Linux CLI

The backend returned a specific locked-key code, but the CLI discarded
it. The original Mac one-shot check failed at the missing code
(mac981.before). The CLI now recognizes the exact 409 key error and uses
a fixed public explanation. A test peer included dummy credentials in
the error fields. Neither field appeared in the CLI output.

## Real native owner and disposable credentials

Run from the existing benchmark harness directory with the native
binary, SDK, staged assets and Vue root. The test creates temporary
files under the harness directory. It uses its own key and journal.

```sh
node "$root/Native/tests/posix_session_model.mjs" "$build/Native/xmind" \
  "$sdk/modules" "$sdk/lib/python3.14" "$d/ui" "$w" \
  "$sdk/lib/worldsense-site-packages" "$root/views/browser"
```

The test reopened the saved session, removed the fixture's encryption
key and checked both provider-models and profile-models. Interactive
/provider-models and ordinary chat admission returned the same typed
error. The session kept its chosen model and no run appeared. A local
/server command still completed. The queued provider request stayed
on hold until cancelled. Restoring the key let discovery reach the
deliberately unreachable loopback endpoint. The failure changed to 502
without creating a run. This check verifies credential recovery only.

Mac ARM64 and Linux ARM64 passed (mac984.log and cli984.serial).
Linux used journal-20261220T051251Z-82022 and the verified ui976 web
image with the new executable and test overlaid. The application CLI
contract also passed on both (app982.log and app982.serial), including
lost receipts, parent process contention, approval identity, offline
replay and JSONL validation. These were incremental CLI builds using
the previously compiled runtime objects. The Mac HTTP source passed
a separate syntax check with the shared diagnostic header.

## Linux provider recovery

Tools/check-linux-web.zsh --contracts now also runs the CLI in the
catalogue guest. In the targeted discovery983 trial Edge completed
its refusal and manual refresh first. The same owner then handled
provider-models twice and two explicit /provider-models commands in
one interactive client. Both interfaces preserved upstream 429 through
native HTTP 502 and recovered the two model IDs on the next request.
Four CLI reads reached the isolated TLS peer. Profiles and sessions
matched before and after. No inference request reached the peer.
The native binaries had the following SHA-256 digests.

| Target | SHA-256 |
| --- | --- |
| Mac ARM64 | f9aadc59c6cb3223b3aceb9bcc09541a30a6447afef90eb7f370056c0d8b6ddb |
| Linux ARM64 | 19270b3dc079ed74bd97a58014f4185b9c82d4c7d4e4acf68ee94cafdbccb3c0 |

After updating the local Mac development executables, the idle owner
restarted with identical tracked tables in both journals (state984.before
and state984.after). Edge 159.0.4402.72 opened the workspace, composer,
Activity and Metrics. The session contract passed again (mac984-final.log)
and the 12 MCP recovery checks passed (mcp984.log). No public package
was released and the live CantorServe inference outage was not retested.

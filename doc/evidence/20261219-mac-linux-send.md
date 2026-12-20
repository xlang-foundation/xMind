# Local Send in external Edge on macOS and Linux ARM64

External Microsoft Edge on the Mac drove both current xMind builds
from the [restart exercise](20261219-mac-linux-idle-restart.md).
Both used Default permissions and the CantorServe GPT-OSS profile.
The measured local server commands made zero model calls. This
measures local Send acknowledgement, excluding provider generation.
The Linux guest used the loopback bridge from the Mac.

| Backend | Clicks | Median, nearest rank | p95 | Max | Completed status turns |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mac | 30 | 390 ms | 454 ms | 599 ms | 30 |
| Linux | 30 | 301 ms | 309 ms | 311 ms | 30 |

Both samples met the one-second threshold. The Mac database held
existing conversations, while Linux started with a new database.
These figures do not establish a platform speed difference.

## Procedure

For Linux follow the [live Vue setup](20261219-linux-vue-live.md#reproduction)
and append `--send` to the launcher. Use a fresh conversation on each
backend in the existing Vue benchmark. The guest uses the verified
Vue image with the installed serve package. Confirm the port is free.
Submit the following start command once and check the direct Node
executable, loopback binding and argument list before allowing it.

```text
/server start 5179 /package.json node node_modules/serve/build/main.js --no-clipboard --no-port-switching -l tcp://127.0.0.1:5179 packages/shared
```

Wait for HTTP 200 for http://127.0.0.1:5179/package.json. Fill
`/server status 5179` into an empty composer and record wall time
from immediately before clicking Send until the visible input clears.
Include computer-use overhead. Before each next click require an
additional rendered link to that address in a successful HTTP 200
answer and an enabled Send button. Retain all 30 successive timings.
The p95 is the 29th sorted measurement. Submit `/server stop 5179`
once. Reload and check the stop answer and 19 links on the newest
page. Load older messages and require all 31 links including startup.

## Consecutive measurements in milliseconds

Mac session `ca231ff5f9c185328b12f5b84b8b7eee` ran status turns from
`b8f275c52a1549afb369333fc3eb01d2` to `80826437e64a44daa16c226331ef09ec`.

```text
599 341 367 320 358 362 374 366 374 364
405 398 362 398 391 379 398 415 343 355
406 422 429 398 438 390 417 400 335 454
```

Linux session `83d323c845db58059c01651ea001078e` ran status turns from
`4aac50c9eda54b8a99e317479cb3b804` to `256977b541594b56a8f655e2df84db4f`.

```text
293 306 307 298 305 304 296 305 303 298
296 290 300 306 287 307 298 301 303 309
300 295 308 304 297 302 302 296 298 311
```

## Independent verification

Run `node Tools/check-vue-send.mjs "$db" "$session"` against the Mac
database. On Linux revoke the temporary key, close the guest UI and
send TERM to the test host PID. The guest runs the same checker and
compares the original Vue source digest. The first checker incorrectly
expected the background process to finish when the start turn ended.
The journal showed its successful retirement during Stop. The updated
checker requires that ordering and the original operation ID.

Both sessions recorded exactly 32 completed runs and 32 distinct tool
actions. One approved process started, all status turns succeeded,
and Stop retired that process. There was no queued submission. The
Mac port was released. The Linux source digest was unchanged and the
guest passed under stem `vue-live-20261220T031840Z-56399`. CantorServe
confirmed revocation of the temporary key.

## Reconnect regression tests

The first invocation omitted the UI asset path (send819.log). The
rerun with the local UI assets passed 441/441 with zero skips in
24.24 s (send820.log). The fixtures exercise lost acknowledgements,
lookup using the original submission, retaining a draft while
switching workspaces and restoring a receipt without reposting.
No disconnect was injected into the live 30-click samples.

```sh
XMIND_BROWSER_TEST_ASSETS="$out/ui" node --test --test-concurrency=1 \
  views/browser/tests/controller.test.cjs views/browser/tests/connection.test.cjs \
  extensions/vscode/tests/extension-host.test.js
```

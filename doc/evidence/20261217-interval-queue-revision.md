# Queued edit, denial and revision in Edge

Local Mac arm64, macOS 26.7.3, external Edge, Default permissions, CantorServe
`gpt-oss-120b-4080x2`, existing vue-benchmark. Tested after 6a214c04.
Native SHA-256 `400a82efefa474149a5e3aaad93799402844ccbf0a76e3ca2ea99c349ea8b6af`.
All prompts and approval decisions went through xMind's UI.

1. Start a fresh session and send “Run make -f intervals.mk check once. Report the interval check count and exit status from this run. Do not edit any source files.”
2. During the first model call queue “In intervals.mk, add a regression test that requires ./intervals_demo to exit 2 for the input "1 3.5". Keep all existing tests and change only intervals.mk. Then run make -f intervals.mk check.” Reload Edge. The queue survived. Approve the reviewed baseline command. It exited 0 in 1215 ms. The runtime claimed the queued item once.
3. Deny the proposed decimal test. Event 101213 recorded denial and event 101216 recorded cancellation. A byte comparison against the saved 1234-byte original passed. No command ran in this turn.
4. Choose Draft revision. Keep the restored request and denial notice. Add review feedback “Use the scientific notation input "1e2 4" instead of the decimal example. Add only that one case and require exit code 2. Run make -f intervals.mk check after the edit and report the result.”
5. Review and approve the new proposal and then the make command separately. Only two lines changed, the comment and scientific notation check. Before approval, substituting a simulated program for the demo in the isolated recipe accepted only status 2 among 0, 1, 2, 3 and 127. The actual build exited 0 in 1243 ms. Both builds printed `PASS 1006 interval checks`. The added shell check is separate from that C++ count.

## Independent checks

The original makefile SHA-256 was `1bbe809df600e5c33d1fbd1146da90a55fd9a1b9bd7650b21165bba185405a99`.
The revised file matched the approved bytes at `c0ed55a7ad1b0f30f8bb9d174f1699d6d3d2ab3d4335b569b1a86b174978b485`.
The C++ inputs and both binary hashes stayed unchanged. Running the reviewed
test binary directly reproduced 1006 passes. The independent input checker
passed 10 valid and 18 invalid cases, including the new example.

From the repository root with the preserved local artifacts and Node 26.12.0,
audit the journal read-only and check the reviewed demo.

```sh
d=.agentflow/macos-web-capability
w="$d/vue-benchmark"
node Tools/check-interval-recovery.mjs "$d/vue-benchmark.sqlite" 93a64ee14c92b046ddc233100fdadabe "$w/intervals.mk"
node Tools/check-interval-input.mjs "$w/intervals_demo" 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab
```

## Metrics and limits

All six expanded Edge rows matched the read-only audit at display precision.
Each request below lists input/output tokens and model milliseconds.
CantorServe explicitly reported zero cached input for each request.

| Turn | Requests | Input | Output | Model time |
|---|---|---:|---:|---:|
| Baseline | 1637/37 28247 ms, 2237/62 43191 ms | 3874 | 99 | 71.438 s |
| Denied | 2972/254 94861 ms | 2972 | 254 | 94.861 s |
| Revised | 3246/268 97768 ms, 3658/30 60215 ms, 2684/195 79969 ms | 9588 | 493 | 237.952 s |

Edge showed 17,280 tokens (16,434 input and 846 output), 6m 44.3s model
time and 8m 44.7s total turn time including approval waits. One intentional
cancellation, zero failures and zero retries. Reload restored the final
answer and its totals.

The final model reply correctly reported success but quoted `$?` in its
Makefile snippet. The stored assistant message also has one dollar sign.
The approved file correctly uses `$$?` so make passes `$?` to the shell.
Use the actual diff for copying. This is a reporting discrepancy. The run
only qualifies this Mac recovery path.

## Copying recorded changes

The shared renderer now offers **Copy lines 19–20** on this saved operation
and **Copy After snapshot** below the complete file. The first takes a
contiguous range directly from the stored replacement. Nonadjacent changes
only offer the complete snapshot. Copies use historical contents and may
differ from a later working tree. No approval or execution occurs.

Reloaded the existing Edge session, opened Activity → Tools and changes,
and verified the successful operation `8d4c4c8b18744efc3eb12692138a9b6d`,
the two-dollar recipe and both controls. Served chat.js SHA-256
`fcc521a8d010b5e2abc3b85f7adab76ae787498e9ba9b5e654b3f7ad3cbf9c80`
matched the shared source. Renderer tests clicked the controls and verified
the exact copy messages, including CRLF, tabs, literal dollar signs, Unicode
and missing final newline. No system clipboard or installed editor test
is claimed here.

The first suite run had 981 passes and 93 failures. The default assets
were missing for 72 tests, 20 lacked the xlang3 runtime configuration,
and the completed creation test expected no buttons. The revised assertion
requires exactly the snapshot copy button and still forbids all controls
in the uncertain state. The configured run passed 1074/1074 in 20.66 s
with no skips or cancellations. Both logs remain in the build directory
as copy-renderer.log and copy-renderer-configured.log.

With the matching UI assets installed and the existing embedded fixture,
run from the repository root on this Mac.

```sh
d="$PWD/.agentflow/macos-web-capability"
bin="$PWD/../out/artifacts/cantorai-macos-arm64-fixed-20261125/bin"
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
export XMIND_BROWSER_TEST_HOST="$d/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_MODULES="$bin/modules"
export XMIND_BROWSER_TEST_STDLIB="$bin/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$bin/lib/worldsense-site-packages"
node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

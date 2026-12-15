# Application inbox on macOS arm64

The [queue commands](../native-interactive-cli.md#queue-a-follow-up-from-an-application)
use the existing SQLite-backed inbox. The parent application can reconnect
by session and request ID after the server rotates its workspace authority.

## Verification on 2026-12-15

Run the commands from the [workspace check](20261215-queue-workspace.md#reproduce)
on the current sources. Use the existing Vue benchmark root, an explicit AJV
installation and the portable package. The test owns its temporary database.

- Three CTest contracts passed. After 129 claims the native test recovered
  the first run by submission ID and retrieved a cancelled receipt separately.
- The Node test launched the real executable and reopened the database in a
  second headless process. Separate CLI processes discovered the commands,
  submitted Unicode text through stdin, listed two prompts in order, retrieved
  the same submission after restart and confirmed cancellation twice. The
  server rejected reuse after cancellation. No run started. The test also
  checked denied access, stale workspace, changed revision, duplicate input
  fields, conflicting text and omission of prompt content from output.
- A loopback test peer controlled failures. A dropped POST reply produced
  exit 7. Read-only recovery returned the supplied claim without an additional
  write. Only the recognized capacity response returned exit 8. A duplicate
  receipt field and a foreign session failed closed. A claim racing DELETE
  returned the run ID instead of a false cancellation.
- Default provider checks, JSONL schema validation and the existing CLI
  application suite passed. No inference, live browser, Windows or Linux
  result is implied. Live queue dispatch across clients remains open.

Trial 182 linked the candidate and verified its signature. SHA-256 was
`e165f67edc2e0281f3d8fed8c015b55a2bcfb74f1fe20d89d7882c257013a5a2`.
The build inventory stayed at
`a08345d847855521a2d4b44cd960f65546fa66b08813cac4d6e340d5154c008d`.
Trial 183 included the additional peer cases. The suite inventory stayed at
`a517618e03cc3dc8c0bffbeaf1273cfc58d0ff68ed85a804f225d09532613648`.

## Live CLI and Edge queue in the Vue benchmark

In external Edge on macOS, open a Default access session on CantorServe. With port 5174 unused, propose `/server start 5174 / node node_modules/serve/build/main.js cinema -l tcp://127.0.0.1:5174 --no-clipboard` and leave the review pending. Use the [application inbox commands](../native-interactive-cli.md#queue-a-follow-up-from-an-application) with the selected session and workspace receipt to queue two distinct prompts. Keep Edge open on the same run. Cancel only the second prompt, then stop the proposal. Inspect the first prompt by its original request ID and watch the returned run ID with diagnostics enabled.

Session `8bea448fc495ddee450605b6a24e4ff7` exposed two independent problems.

- Before the UI fix, the CLI confirmed both queued prompts while Edge showed neither until reload. After reloading, Edge cancelled `app284_cancel`. Stopping proposal `3a5c4761fe61485d90b829b49560c111` released `app284_read` as run `48caaf33c8103bd1f36ff1b46ce742d9`.
- That run received an empty stream and an empty JSON fallback. HTTP 200 request IDs were `5465e370f2f343e3a1c2d55465cd5897` and `bf17f891f5ac4b47be760db9751809d6`. Each reported 1191 input, 40 output and 0 cached. Watch sequence 38259 identified the first attempt and JSON retry. Sequence 38266 ended the run with provider_incomplete_action. Edge restored 2382 input, 80 output and 0 cached. No tool ran. This confirms live fallback dispatch and failure handling. It does not establish why the provider returned empty content.

The browser and editor now consult the inbox during the existing five-second session refresh while busy. Unchanged snapshots skip rendering. A newer inbox read invalidates an outstanding background observation. The six Node test files covering the client, renderer, extension host, browser layout, controller and classic scripts passed 611 tests. Trial 285 input digest was `3e9661da4804dfa843bdbb9380f3a42a698a9f35333afebeea218e5ad88130f3`. This includes the editor harness. A live VS Code queue test remains open.

The running service cached the older script until restart. After restart, the served browser script matched the integrated source at `91f35d2b615e516fd3cc70bbe119f72946d41000ee908eb2fa3bf6b173c363e5`. The existing Cinema preview on 5173 was restored. In the updated Edge page, both CLI submissions appeared in order while proposal `87e7aa94f4624b8f90a2d488b17e3f03` awaited review. Cancelling `app286_cancel` from the CLI removed just that row. Neither change required reloading. Stopping the proposal released `app286_read` as run `b52ce0c24d3d09abc688b65a0b1ba5ef`. Its first tool read intervals.cpp.

The revised question asked for the error message and exit code on an odd integer count. CLI watch exited 0 at sequence 38310. Edge showed the same answer, `invalid input` and exit status 2, with one request, 2579 input, 83 output and 0 cached. Independently running the existing intervals_demo with `3 8 10` and `1 2 3` produced that stderr line, empty stdout and status 2. The valid control `3 8` printed 5 with empty stderr and status 0. The binary and source hashes stayed unchanged. The live inventory remained `3013a60631fe8a0958ecfe1f2f73c8fb6e2f3c12b4c5cff870e21e16b0789933`.

Both stopped operations were cancelled. No listener was present on 5174 at the final check. Each claimed prompt occurred once in user history. Both cancelled prompts had no run ID and zero user messages. The successful turn used a fresh question and one streamed response. It did not exercise JSON recovery.

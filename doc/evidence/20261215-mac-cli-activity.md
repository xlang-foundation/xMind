# Mac CLI and Activity qualification notes · 2026-12-15

Partial R2, R7 and R11 evidence for macOS 26.7.3 arm64. The tested build includes local changes beyond CLI checkpoint fffa69d0. Use the artifact hashes below to distinguish it from a clean checkout. No Windows or Linux run is claimed.

## Application caller

The application CLI contract launches a local server on an ephemeral port with embedded xlang3 SQLite. A separate Node caller invokes the unified executable through pipes. It verifies the discovery envelope, invalid invocation, denied credentials, a Unicode session, JSON session listing, missing run handling and no unintended run creation. Actual status retrieval for a successful run, installation on PATH and the proposed exec protocol remain open.

In the existing Mac build directory, CTest passed native_application_cli_contract and native_chat_provider_contract. Node passed 164 cases across views/browser/tests/layout.test.cjs, views/browser/tests/classic-script.test.cjs and extensions/vscode/tests/renderer.test.js with existing JSDOM dependencies. These focused results do not cover all suites.

## Live Edge observations

The existing vue-benchmark workspace used CantorServe gpt-oss-120b-4080x2 with Full access. No approval-mode qualification is inferred.

- Before the last runtime refresh, run 64ad8c473aae2405bb4bba1f10700024 asked xMind to read cinema/collect.mjs and explain the four categories and duplicate handling without edits. An empty response triggered one incomplete-action retry. One read completed and the Activity history showed collect.mjs and cinema/collect.mjs. The final answer matched the source. Three requests took 207.9 seconds, with 12,448 input, 265 output and zero cached tokens. A repeated status update replaced the waiting label. That defect was corrected in the final refresh.
- After the refresh, run 91348bbd80ecea8cb11319327526e742 restored the managed cinema server on port 5173. The Edge page showed 1,593 records.
- Run 913d296732cbabf8c6f633a3771dd537 asked for the deduplication field alone. Activity showed Waiting for model, request 1 and elapsed observation time, then Completed. The answer was pageid in 9.93 seconds. Provider usage was 4,879 input including 4,520 cached, 18 output and 4,897 total. Stop reason was stop.
- Earlier timeout a569dffebd7d84047e882617db20bfe8 remains a failure. New diagnostic wording was exercised in renderer tests only. A live controlled timeout, duplicate-effect recovery, concurrent live animations and reduced-motion verification are outstanding.

## SHA-256 after refresh

| Artifact | Digest |
| --- | --- |
| Native/xmind | 1ac425f9a87239792a19aa36d535975a09f737d48cd28b5e248a975d3a9cfb29 |
| views/browser/layout.js | 9fdfcf5a6258cbd289f716515700d342146995d4083429adc0f3860f847b7a3b |
| views/browser/layout.css | 30b2faddb0fd1b59f0e50c2067358863939c430bb33b3a038c831fd0465eb989 |
| extensions/vscode/media/chat.js | 0fe856a325a9cb4091ea92b39b97d032258f0e51908fed7a518a05f591a59d84 |

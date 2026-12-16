# Live Activity and source review on macOS, December 16, 2026

## Installed client

Use the existing Vue benchmark with the [isolated external client procedure](20261216-installed-handoff.md), selecting the 0.1.102 archive and the same session. The local unsigned packages were built from the integrated checkout, including earlier uncommitted changes. From the repository root run `node extensions/vscode/scripts/package-external.mjs TARGET OUTPUT.vsix 0.1.102` for each target below. Keep the prior 0.1.101 archive. The four packages have the same client digest `41f53272b92081b437a1e263c17491794e750cd78b499e93775088a0b9527db4`.

| Target | Archive SHA-256 |
| --- | --- |
| darwin-arm64 | `ee7c6c10be6a67661996fafcf45bff9d5913eb328cecbe790d853448d86e81b2` |
| darwin-x64 | `bf5596c88dbb27de8afcb5c9df2981fb181aabcdcce31bd69d24b02be171884b` |
| linux-arm64 | `d0e1b4e94d1494410a48e8bac37b350538ef7240a2ef00506e21f3d19e295c98` |
| linux-x64 | `49c79c0db58451552f14933d6bd57994f6fd31a042efb1994ef11cba9235a9c6` |

VS Code listed only agentflow-local.agentflow@0.1.102 in the isolated profile. All 25 installed entries matched the Apple Silicon archive after excluding installer metadata. The test bootstrap verified the external backend and workspace. Only this host used the development manifest, disabled trust and one-use pipe. After manual Quit the launcher returned 1, the main log recorded extension host exit 0 and the temporary manifest and pipe were absent. This does not qualify unattended shutdown, other platforms or a bundled installation.

Inspect [the original mixed-exit run](20261216-command-recovery.md) in the installed client and Edge. Review action 1 in the editor focused the failed command. Both clients showed exit 1, exit 0, the earlier command warning and “Tools and changes · 2 · 1 nonzero exit”.

## Live progress and queue

Use Default permissions, CantorServe and gpt-oss-120b-4080x2. Submit in Edge while the editor is inspecting history.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. In two sentences explain what regression this test covers and what it leaves untested. No edits or commands.

The editor kept the selected historical run. Select the running review there and reload Edge while waiting for the first token. Both clients showed 32 seconds elapsed, 31 seconds without a reply update and provider data received 11 seconds ago. The Activity tab now distinguishes a reply delay from transport silence. Traffic alone cannot reset reply time or advance the phase. Queue this follow-up in Edge.

> Does the test prove the effect runs exactly once per mutation? Explain why in one sentence using the file you just read. No commands or edits.

Both clients showed one queued prompt. Item `inbox_d1c8079883514c6ca592de95a4c2781c` was claimed once. The installed client's status observer saw both runs transition from running to completed. Both clients agreed on the usage and answer. CLI watch detached on provider traffic and resumed, then matched full replay excluding observation timestamps. Outcomes returned zero operations. The parent read the test once and the follow-up used the conversation.

| Turn | Run | Events | Input / output / cached | Time |
| --- | --- | --- | --- | --- |
| Review | `785e0a7043204a10a89d17e451551e34` | 73855–73971 (117) | 3330 / 186 / 0 | 75.3 s |
| Follow-up | `d21e0bf5b9c46fd30a5296c70fa109d3` | 73972–74030 (59) | 4520 / 122 / 0 | 83.4 s |

The original answer incorrectly claimed the test did not check whether subsequent effects receive updates. The loop at line 12 creates a fresh effect at lines 15–17, changes the count at 19, verifies the observed value at 21 and stops the effect at 24. Line 29 checks the dependency count. The follow-up correctly explained that a final value cannot prove exactly one callback invocation.

## Validation and repeat

Local logs are in .agentflow/macos-web-capability. Both timing tests failed in 1028 and passed in 1029. Trial 1030 passed all 995 browser and extension tests with the [embedded runtime setup](20261216-command-recovery.md). Native trial 1036 reproduced missing line references using an unrelated loop fixture. Trial 1037 passed all 11 selected native checks and the session persistence, isolation, conflicts, reset and redaction checks. Input manifests matched. The procedure preserved the prior executable and verified the restored managed preview against its HTML.

Repeat the first prompt unchanged in the same Edge session with executable SHA-256 `7f4cfa7a150bfc273c751763d26092dc47fc7e734de68777d3cd51d4ffc55232`. Read-only coverage questions now include verified line numbers where available and ask the model to trace each assertion and identify a concrete counterexample. The original source receipt stays unchanged. This is a conversational repeat and earlier turns remain in session history.

Run `5b079bb7adb043f78324658dc43c995d` read the same file once. The answer cited lines 26–29 for the count check and correctly identified the absence of per-mutation invocation counts. It did not repeat the earlier claim about missing updates. The answer also speculated about stale links. The count alone cannot establish link identity. A single improved answer does not establish general review accuracy or isolate the effect of the prompt change.

Edge reported 3,611 input, 170 output, zero cached, 3,781 total and 76.8 seconds. CLI replay matched 112 events from 74047 through 74158 with zero operations. The selected Vue inputs and native and view inventories still matched after the repeat.

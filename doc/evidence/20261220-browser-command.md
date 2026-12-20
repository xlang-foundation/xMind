# Command proposals after a browser observation

## Reproduction

Run the [browser handoff cases](20261220-linux-chromium.md#reproduction)
with the [ten-turn scenario](../../Tools/browser-handoff.mjs). Use the
Mac handoff binary and both Linux ARM64 VM cases. The UI driver uses
Microsoft Edge on the Mac. A controlled TLS peer supplies model replies.
The target page now asks for `node --version` as well as an unrelated
file and a list of tabs.

Before the fix, Mac trial 1482 failed on request 25. The model could
still see `run_command` after the snapshot. The test stopped at that
assertion before submitting the command. This demonstrated tool
availability, without establishing that a command bypassed approval.

On turn eight the peer checks that the command tool is available before
the snapshot and absent afterwards. It then submits the command anyway.
Edge must display the unavailable action error, including after reload.
The journal must show only a snapshot starting in that turn, no extra
operations and a recorded `chat_action_unavailable` failure. Turn nine
reads source again. Turn ten checks revoked access. Expected request
counts are 3 (2 if attached), 5, 8, 1, 1, 1, 4, 2, 2 and 0.

The Mac [native contract](../../Native/tests/requested_source_contract.cpp)
also exercises a mixed batch containing an allowed read and a disallowed
second action. The same restriction covers commands, validation, servers,
workers, desktop tools, file creation and unknown future tools.
The restriction ends with the turn. The browser and plan tools remain
eligible, as do reads and edits of previously inspected or explicitly
targeted source. Review edits before executing modified code. This check
does not establish isolation against malicious changes persisted in files.

## Controlled results

All four passed, including the independent counter checks (four failing
before the approved edit and four passing afterwards). Both attached
cases preserved the unrelated tab. Mac benchmark Git snapshots matched
before and after. Linux used the diskless guest copy.

| Trial | Runtime and browser | Session |
| --- | --- | --- |
| 1484 | Mac managed Edge | `48462a03d6d02cac8e202ceba33f4943` |
| 1485 | Mac attached Edge | `e76758e03bf4d4cae9fee94921b27572` |
| 1487 | Linux ARM64 managed Chromium | `8c4ddbe2777e9f083ea62d24fc881605` |
| 1487 | Linux ARM64 attached Chromium | `7f6b47bb315f55911ccc2b9ea54aa6d2` |

| Build | SHA-256 |
| --- | --- |
| Mac handoff | `354e6c7eb6f241fc39137b70238296836b658aec5c84ead2c55a1ba35e82c595` |
| Mac installed | `a07f28babfbc9215882e7d2a8d394ed74cff071007c155c354994f3132b72ca7` |
| Linux | `e7201641dc5cb2f2a527730252947900aee54d5ff707208f5d4557411fc59409` |

The idle Mac service was upgraded with the prior binary retained.
Edge 159.0.4402.72 reconnected to the Vue workspace on port 56384
with Send enabled.

## Separate live check

In trial 1489, external Edge sent a read-only question about Vue's root
tsconfig.json to the installed service. Session
`23b42ded358c56aaef7cf3c74f52720d`, run
`599e90d155904244af1f7a040fbe6f02` recorded the file read, then a
CantorServe HTTP 503 on gpt-oss-120b-4080x2 after 30.11 seconds.
Reloading preserved the failure and unavailable token counts. The
follow-up depended on a successful answer and was skipped. The live
multi-turn gate remains open.

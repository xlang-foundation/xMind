# Installed editor attachment to the secondary xlang3 project

## Setup

Use the [multi-workspace Mac server](20261219-console-workspaces.md)
with the Vue benchmark as the primary project and its xlang3 checkout
registered separately. The installed extension uses the API port. It
keeps the token keyed to the loopback origin and derives a secondary route
from the real directory's device and inode only when supported by the
server. Writes and deletes recheck the folder and authority. The saved
selection includes the secondary workspace ID. Reads and event streams
use the same selected route. The extension never switches browser views.

Run the extension test suite and use the
[isolated VS Code installation procedure](20261215-installed-external-vsix.md).
Pass version 0.1.145 to package-external.mjs for the test only. The
darwin-arm64 VSIX SHA-256 was
`eb4c69673a8ba35221452ca91ee6270662de5af00cc7a5b1901e5489a87ba417`.
All 25 installed files matched. All 846 extension tests passed, including
simulated macOS and Linux directory changes, stream routing, authority
changes, conflicting metadata and a server without registration support.

Open the installed sidebar twice with Tools/open-vscode-ui.cjs, a separate
inert test extension, private one-use FIFOs, in-memory secret storage and
the same isolated profile. Open the actual xlang3 folder on both starts.
Inspect the sidebar frame using the isolated editor's loopback debugging
port. Both runs selected session `7dc7455be8a9659eeed4fce14d94a429`
and completed run `83ef22e162a04b99ba571d037e847855` with Default access
and the final ten-failure verification visible. The initial automation
mistakenly used a page method on a frame, then tried browser-only control
IDs. The editor uses #access-mode and #editor-metrics. With the corrected
selectors, checkEditorUsage in Tools/check-edge-usage.mjs compared the
installed webview with the independent session ledger, expanding all
67 turns and 176 requests. Counts and durations matched the earlier
CLI and Edge check. The isolated VS Code host logged a marketplace MCP
inventory policy warning. This check does not establish MCP readiness.

## Live workflow

External headless Edge sent one prompt through the UI on Default with
CantorServe gpt-oss-120b-4080x2.

> What was the result of the most recent CTest run? Give just its exit code and pass and fail counts. Use conversation history only. Do not run commands or edit files.

The installed editor automatically selected
`05b523e3cec645d9bedefa1e1f610ec8`. The Stop target matched the run ID
during generation. Both clients showed exit 8, 52 passed and 10 failed.
The editor's expanded metrics matched the ledger for 68 turns and 177
requests. The next prompt was sent once from the installed sidebar.

> Which compatibility import test did we repair before that suite, and did it pass? Answer from this conversation in one sentence. No commands or edits.

The installed sidebar showed `f187c2fec5414ce8aea190bcf77dbc05`
queued. Edge saw the same ID running. The isolated editor exited normally
at 23:41:54 UTC while the backend continued.

Edge received “We repaired the xlang3_xlang1_compat_import compatibility
import test, and it passed.” This matches the independently checked
[build and rerun](20261219-verification-record.md#visible-build-evidence).
The xlang3 database gained exactly two runs. Both had one model request,
one terminal completion and zero operations. Only the earlier approved
CMakeLists.txt differed from the original tracked benchmark inventory.

## Read-only recovery

After both turns completed, restart the idle validation host and obtain
the new API port. Use the new child credential and the xlang3 workspace
with the scoped CLI. Discover watch support via capabilities, validate
each JSONL record against doc/watch-v1.schema.json, then replay after the
midpoint sequence and compare the suffix excluding observed_ms.

| Source | Sequences | Records | Terminal state |
| --- | --- | ---: | --- |
| Edge | 15074–15106 | 33 | completed |
| Installed VS Code | 15107–15148 | 42 | completed |

Both suffixes matched. Tools/check-session-usage.mjs with --outcomes
verified all 69 turns and 27 operations. The reloaded Edge metrics and
CLI agreed on 178 requests, 23 retries, 20 failed turns, three cancelled
turns, 13,885,095 ms of model time and 15,530,353 ms of turn time.
Only 175 requests reported totals. Lower bounds were 623,327 input,
25,460 output, 648,787 total and zero cached tokens.

This did not exercise a project edit through VS Code, a CLI-originated
submission, or an editor on Linux or Windows. The installation used only
the isolated profile. The extension README was updated after packaging.

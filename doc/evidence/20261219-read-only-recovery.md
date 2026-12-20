# Inspect a saved file after a failed turn

Use the [Mac benchmark](20261219-cli-secondary-edit.md) with external
headless Edge, Default access and CantorServe gpt-oss-120b-4080x2.
After an idle restart the served chat.js and extension source matched
SHA-256 `efd8ce88dc1913d3936ea105f29da72774fa34a7323aaf4b8c695543c5ca35f5`.

The first browser driver attempt timed out on the collapsed run picker.
No draft or submission occurred. Open Activity → Run details and select
`app_71619fcf3447a20db22242652d12593a2d925e54afea45035b75296b46fb825a`.
Its two replace_file receipts refer to the same file. Both Review links
remain. There is one Draft read-only review button. Clicking it produced
the following editable draft and left the database at 94 runs.

> Review `tests/cpp/native_path_tests.cpp`. Summarize the current implementation and flag any unfinished work. Read only, no commands or edits.

After clearing the test draft and reopening Edge, repeat the selection,
draft the same review and explicitly click Send once. The 95th run was
`7e4e7bd2a89d423692ebb384fb6643b7`. Event 15714 confirmed a fresh read
of all 92 lines including the later marker change. The read SHA-256
`9ca1f472c633a751240c1a57290d17cc70c59597fc22b584268e203cfcaced2b`
matched the independent source hash.

The extension source suite passed 847 tests with
`node --test --test-concurrency=1 extensions/vscode/tests/*.test.js`.
The [embedded browser suite](20261219-activity-command-result.md)
passed 359 tests. This run did not reinstall the VS Code extension.
The draft shortcut accepts confirmed same-root create and replace
operations with simple relative paths. It excludes patches, paths with
spaces or non-ASCII characters, hidden files and other workspace roots.
It does not make later user edits to the draft read-only.

The turn completed at event 16557. Events 15711 through 16557 contained
one tool start and completion, no process events and no database operations
for this run. The C++ file still matched the saved preview byte for byte.
After reload the answer described both missing keys, the subsequent
callable check and Windows-specific directory handling. Its assessment
of completeness is a source review only. No platform test was requested.
The response recorded 68,279 ms to first token and 184,655 ms elapsed,
4,151 input tokens, 866 output tokens and 0 cached input tokens.

## Installed VS Code recovery and return to Edge

Use the [isolated installed sidebar procedure](20261219-editor-secondary.md)
and the same session. Version 0.1.146 passed all 315 renderer tests against
the installed files. In the actual sidebar, selecting the failed run showed
two successful edits but no review draft button. The host did not send
workspace_id with sessions. The new extension-host test reproduced an
undefined ID before the fix. The session signature and message now include
the attached workspace ID. The host does not include the root path or the
authority ID in that message.

Run from extensions/vscode with the locked dependencies, an existing
output directory and the isolated installation as the renderer root.

```sh
node --test --test-concurrency=1 tests/*.test.js
for target in darwin-arm64 darwin-x64 linux-x64 linux-arm64; do
  node scripts/package-external.mjs "$target" "$out/xmind-0.1.147-$target.vsix" 0.1.147
done
# After installing the arm64 Mac package in the isolated editor
XMIND_TEST_RENDERER_ROOT="$installed" node --test tests/renderer.test.js
```

All 847 source tests and 315 installed renderer tests passed. The tracked
extension inventory matched before and after packaging and live use.
Each archive had the intended target and 25 payload files. The common
client SHA-256 was `d2ee3b6f53b65d83820fc7485fe81c4a82b3f9064edf5aea9fd045b684bf325a`.
The Apple Silicon Mac archive SHA-256 was
`f1057303ce5be7b751b552c056c666bdbc0f4d23dd2794cd9c6b10878dc79606`.
Only this archive was installed for the corrected workflow. The version
is a test override. The editor logged a marketplace SDK receipt lookup
warning. This exercise does not qualify MCP or other platform runtimes.

On 0.1.147, select the failed run from Run details. Verify two Review
links and one Draft read-only review. Type a disposable draft and click
the review button. The text should remain unchanged. Clear it and click
again. The exact review text above appeared. Clear it and select the
successful review. The shortcut disappeared. These steps kept the run
count at 95. Send once from VS Code on Default using the same model.

> In the file you just reviewed, which two dictionary keys were missing, and what should the lambda return afterward? Answer in one sentence from the conversation only. Do not use tools.

The sidebar showed `9e9c057866274a17999211f3c45e49f4` queued and external
headless Edge showed this ID running. Both returned missing, missing2
and 0, matching lines 30–36 of the source. The database contained 96
runs, with no tool or process events and zero operations for this turn.
Usage was 3483 input, 63 output and 0 cached. The file still matched
the approved preview.

## Restart and replay

On the idle benchmark backend, restart and use the scoped CLI with the
new private connection. For each turn, run watch with --jsonl and --after
0, validate every record against doc/watch-v1.schema.json and repeat
from the midpoint sequence. Compare the remaining records excluding
observed_ms. Check both the final event and the process exit status.

| Turn | Sequences | Records | Terminal | Exit |
| --- | --- | ---: | --- | ---: |
| Earlier failed edit | 15153–15257 | 105 | run.failed | 1 |
| Edge review | 15711–16557 | 847 | run.completed | 0 |
| VS Code follow-up | 16558–16606 | 49 | run.completed | 0 |

The first checker required exit 0 even on a failed turn. A revision
had a duplicate JavaScript identifier and failed before replay. After
correcting both checker errors, all three suffixes matched. Scoped
outcomes for the failed run confirmed both successful writes to the
same file. The primary workspace could not read the secondary CTest
receipt. No turn was submitted during replay.

Tools/check-session-usage.mjs with --outcomes verified 78 turns,
33 operations and 193 requests, with 190 reported totals. The installed
editor, Edge and a fresh Edge reload after restart agreed on 25 retries,
22 failed turns, three cancelled turns, 15,176,887 ms model time and
16,928,262 ms wall time. Token lower bounds were 683,285 input, 28,545
output, 711,830 overall and 0 cached.

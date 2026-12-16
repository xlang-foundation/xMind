# Cancelling a prompt after dispatch has started

The queue can hand work to a run while a cancellation is travelling to the
server. The DELETE response alone cannot establish that the prompt was
cancelled. The original client recognized the claim but lost the target
run ID. Editor preflight could also report only that the item was gone.
Four regression cases failed before the change.

The shared renderer now retains the cancellation ticket across removal
of a queue row. A matching claim from a queue snapshot or cancellation
receipt identifies the run. The notice survives status refreshes and
offers Inspect run or Dismiss. Inspection selects that run through the
ordinary session checks. Neither button sends Stop. Changing the session
or workspace clears notices. A delayed response for an older ticket cannot
update a new request.

## Reproduce on macOS

Use the [isolated installed extension procedure](20261215-installed-queue-cancel.md)
with the existing Vue benchmark and package version 0.1.98. Supply
[the delayed cancellation bootstrap](../../Tools/vscode-queue-claim.cjs)
as extensionTestsPath. The isolated profile used in-memory secrets, a
one-use private pipe and disabled workspace trust. All 24 installed
payloads matched after excluding installer metadata. Regular profiles
were untouched. Use external Edge and the same native API in the editor.

1. Start a new conversation in VS Code. Under Default access and
   CantorServe gpt-oss-120b-4080x2, send “Without using tools, explain in
   four bullets how to test a bit-count function for zero, powers of two,
   all ones, and invalid input.”
2. Queue “Without using tools, tell me how many bits are set in 4095 and why. Answer in one sentence.”
   Click Cancel queued prompt once in VS Code during the first turn.
   Follow the same conversation in Edge.
3. The test host delays the original cancellation method only for that
   exact second prompt. It polls the real inbox until claim or a 150s
   bound. It does not fabricate a backend reply. Observe the disabled
   Cancelling button during the delay and the notice after handoff.
4. Click Inspect run. Verify the matching active run and the separate
   Stop control. Wait for completion. Dismiss the notice and check that
   the selected run and answer remain unchanged.

## Results

Session `e22b7b8279243ab420798282c94922e4` ran on macOS 26.7.3 arm64,
VS Code 1.151.0 and external Edge. The delayed request was released
37,736 ms after the click handler reached the test wrapper. The client
confirmed the same claim 10 ms later. CLI inbox lookup for
`inbox_790a9205a89ebc8953b4aa4996ef990a` returned claimed with the
second run ID. The installed sidebar showed the matching notice while
the turn was active and after completion. Both clients showed 12 set
bits for 4095. The editor host exited 0. Edge stayed connected.

| Run | Input | Output | Cached | Turn |
|---|---:|---:|---:|---:|
| `ebf6ce39f2c54164a7e6104ea04daf92` | 1419 | 176 | 0 | 50.34 s |
| `31862490d3ca38e111931fb81857bd2a` | 1606 | 76 | 0 | 40.35 s |

CLI outcomes reported both completed with zero operations. SQLite
showed two user messages, two answers, one copy of the queued input,
one model call per run and no run cancellation. Both model.usage
records matched the displayed counts. The live delay was introduced
in VS Code only. The browser controller race was exercised in a fixture.
The [ordinary cancellation check](20261215-queue-cancel.md) covers
the alternative ordering where cancellation takes effect first.

| SHA-256 | Digest |
|---|---|
| Local Apple Silicon VSIX | `c76aaf5cbded1e1de60bd7e7f9321d7d3abd5e451fbedb45b4d6a2d90c648d16` |
| Runtime | `231c0c752f9a8587d2a254729e676f67da419e01cd0e3cfcf51931cb4539c880` |
| Integrated deployment inputs | `acad20a8bee1b09f5bfd89acd4ea87e244c920c13c9f40bb47b0a91e4c8306d8` |

Using the [configured embedded fixture](20261215-mac-asgi-fixture.md),
the combined browser and editor suites passed 980/980 before deployment
and again with deployed assets. Neither run skipped or cancelled tests.
The integrated tree included pre-existing work. This check does not cover
Windows, Linux or a packaged native backend.

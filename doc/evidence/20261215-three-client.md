# A parent app, VS Code and Edge share a conversation

On macOS ARM64, the [CLI parent](../../Tools/check-application-reconnect.mjs) used the existing vue-benchmark folder, session `4359707cf1123cf6be73a58f3239e8af`, Default permissions in the UI and CantorServe Chat with gpt-oss-120b-4080x2. The native process and the editor used the same local backend. Only the isolated VS Code 1.151.0 development host disabled Workspace Trust. It used volatile secrets and a private pipe.

## Reproduction

Run the [start and resume steps](20261215-live-reconnect.md#reproduction) in separate processes. Select the running CLI turn in both open clients. Both had kept the previous completed selection while showing a running badge. In the editor send this follow-up in the same conversation.

> Using the same matchesName function, what are the results for ("Ada", "Zhu"), ("Rebecca Zhu", "  ZHU  "), ("Ada", null), in that order? Return just a JSON array of three booleans. Leave all files unchanged.

After completion, pass the editor's run ID to a new parent process using the original journal.

```sh
node Tools/check-application-reconnect.mjs editor "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$AJV" "$JOURNAL" "$EDITOR_RUN"
```

The editor check uses status and two read-only passes through watch. It checks session, run and request identity, schema, ordered event digests, completion, an unchanged source digest and the expected answer. Status must already be completed. Compare the printed usage with both clients.

## Observations

| Turn | Requests | Input | Output | Cached | Total | UI duration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CLI | 1 | 5,011 | 178 | 0 | 5,189 | 98.5 s |
| Editor | 3 | 14,932 | 345 | 0 | 15,277 | 252.3 s |

- CLI run `app_8a8472e6673848efd42ab5694bbdaac1b8d5004c5e72aa8cef62b32ede88388a` detached at sequence 27860 while running. The second process recovered through 27874. All 20 records matched the full replay. The answer was `[true,false,true,false]`.
- Clicking Queue during the CLI run left the prompt in the editor. The backend contained no matching inbox item. After completion, pressing Enter submitted one run, `6e1e9e5fc301486faa5b1125a5786cb9`. The cause of the missed click remains open.
- The first reply was empty. Edge showed the skipped attempt, then a completed read of `cinema/名字 filter.mjs`. The three totals in VS Code were 5,025, 5,177 and 5,075. The app replayed all 55 records twice with the same digest `4e37d983fee8bd3a8a84ffb7734f6dadf363c9747d4b34fcb6873fa9951964d5`. It saw one tool start. Both UIs showed `[false,true,false]`. Running the module directly in Node independently confirmed both arrays.
- The initial editor clock showed observation time after selection and Send. Edge recovered the backend start. The editor reset the selected timer before consuming replayed events. The fixes reorder selection and bind the timer on accepted user input. Live observations above precede these fixes.
- Extension and browser inputs, caller, schema, binary, module and dependency hashes matched before and after the live run, excluding two test additions made during observation. Closing the interactive host ended the waiting launcher with status 1 and the extension host logged exit 0. The restored cinema page showed 1,593 rows in Edge.

## Focused automation

The two new regressions failed before the fix. The first integrated run reached 600 passing assertions but left the renderer process alive. Two earlier fixtures sent optimistic rows without closing their windows. The newly started intervals had no selected run. The renderer child was stopped and the suite reported failure. Both fixtures now close their windows and a prompt without a run ID starts no timer.

The [same eight suites](20261215-vscode-mac.md#focused-regression-checks) then finished normally with 600 passes, zero failures and zero skips. Source and dependency inventories matched before and after. Logs in the local validation area include three-clock-both-red.log, three-clock-green1.log (interrupted) and three-clock-green2.log. This checks the working tree, including changes outside the checkpoint. Live retesting of the timer changes, Queue admission and machine-readable permissions parity remain open.

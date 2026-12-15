# Reconnecting a live CantorServe turn from another process

On this Mac, two separate Node processes used the [v1 application caller](../../Tools/application-client-v1.mjs) with the xMind CLI and the existing Vue benchmark. External Microsoft Edge used the same backend. Session `4359707cf1123cf6be73a58f3239e8af` used Default permissions and CantorServe Chat with `gpt-oss-120b-4080x2`.

## Reproduction

Use the [live parent](../../Tools/check-application-reconnect.mjs) with absolute paths, a private unused journal file outside the project, the running backend's owner environment and the API port. The start phase makes a billable request. Run the resume phase only after start exits successfully. Use the original checkpoint for recovery.

```sh
node Tools/check-application-reconnect.mjs start "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$AJV" "$JOURNAL"
node Tools/check-application-reconnect.mjs resume "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$AJV" "$JOURNAL"
```

Start saves the envelope and flushes each event digest and checkpoint to disk. It disconnects its CLI observer at the first model request and verifies that the run remains running. Resume reads the journal in a new process, follows from the saved sequence, checks status and compares every sequence, kind and payload digest with a full read-only replay. It validates records against the published schema. It does not retry the POST. This tests a client restart while the backend stays running.

## Results and failures

The first launcher lost the shell PID during string replacement. It never reached admission. On the second launch run `app_e7724369690af33d5f1fa1b3857392e2d5814790af1828da2c37a80f476e1374` resumed from 27542 through 27556. All 18 records matched. The answer check exited 1. Edge showed [true,true,true,false] and the journal contained no file read. Running the actual function returned [true,false,true,false]. The module digest was `80f2b930f58b312c93c06616676d75ec3694924905bdf8a2cb686709969528cb`.

The POSIX agent now recognizes an initial Read or read followed by a supported source path, including quoted filenames and nested Unicode names with spaces. It uses the existing bounded workspace read tool and marks its result as untrusted. This covers explicit reads of the first source path. General prose, other languages and later files still depend on model tool selection.

On launch three the same prompt produced run `app_32b9c3a8cfe61aa59b99ce6367e5f672da871e7e119f9672473bd76212a1485b`. Tool start and completion were events 27575–27576. The parent detached at 27578 while running. Resume exited 0 at 27592. All 20 digests matched, with one model request and one terminal result. Edge showed the file path under Finished in Activity and the correct answer [true,false,true,false]. Edge and the CLI agreed on 4,643 input, 159 output, zero cached and 4,802 total tokens. Edge showed 1m 25.4s.

To verify independently, inspect the module before running this from the trusted benchmark workspace.

```js
import {matchesName} from './cinema/名字 filter.mjs';
console.log([['Jackie Chan','  CHAN  '],['Rebecca Zhu','chan'],['Ada','   '],[null,'Ada']].map(args=>matchesName(...args)));
```

While the first live request owned the workspace, the server start command from another session left an unconfirmed ID without a corresponding run. The original service was restored with reordered arguments after confirming the workspace had become idle. The client now recognizes the native queue-full 503 before admission. Other 503 responses retain the uncertain receipt. During the corrected live run Edge displayed the busy warning and preserved all 104 characters. After completion the unchanged command produced exactly one run `fbc04a60f0874847b69b9572663c7252` in events 27593–27601. The site returned HTTP 200 and 1,593 entries. Legacy unconfirmed receipts have no automatic expiry.

A subsequent Edge request for missing cinema/missing-reconnect-test.ts produced run `1f40dd0257c2467d9efd74522d7ca0e0`. Events 27602–27606 were queued, running, tool started, tool failed and run failed. No model call occurred. Edge showed the filename, failure and corrective message.

Local evidence under .agentflow/macos-web-capability includes reconnect-1 through reconnect-3 logs, source-read-1.log, port-receipt-busy-red.log and port-receipt-source-green.log. The working tree passed native_requested_source_contract and 543 focused JS tests. The build emitted compiler and duplicate-library warnings. The deployed native binary SHA-256 was `5ca05f67770fc94233c45b73078b319acf0d9e3ce540edf7ee33d781a518b3e4`. The benchmark, caller and deployed inputs matched across the measured replay. These results cover the current Mac working tree, including earlier in-progress changes.

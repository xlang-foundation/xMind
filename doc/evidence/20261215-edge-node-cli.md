# Edge and a parent application share a coding session on macOS

On the ARM64 Mac, the primary local xMind runtime at revision c8cd723b with existing working tree changes served the vue-benchmark workspace. The session was `4359707cf1123cf6be73a58f3239e8af`, with Default access and CantorServe gpt-oss-120b-4080x2. All 18 sessions were idle before the runtime update. Edge stopped the owned cinema service first. After the update Edge restored the session and an approved service launch on 127.0.0.1:5173 showed 1,593 entries. Both index.html and stars.json matched disk byte for byte.

## Edge submits, CLI observes

In Edge send “Build and run the C++ interval benchmark in this workspace using make -f intervals.mk check. Report the demo output, test count and exit status from the actual command. Do not edit any source files.”

For run `d221db8f03a445aa88d53367c71ee7d1`, use `watch RUN_ID --after 0 --jsonl --stop-on-input` against the authenticated local API. The observer returned 4 after 36 records at sequence 29365. Edge showed the same operation `65cca71b23a43f471693aafaa08ad535`. Review intervals.mk and the sources, then approve only the displayed make invocation. Resume watch after the saved sequence. It returned 59 strictly increasing events from 29366 through 29424 with matching run and session IDs, ending in run.completed and exit 0.

The make process 78017, both compiler invocations, demo and test process shared guard group 78013. The group was absent after completion. Edge recorded exit 0, 277 bytes stdout and empty stderr in 1.15 seconds. The demo printed 8 and the UBSan build reported `PASS 1005 interval checks`. Running the test directly independently reproduced the result.

For an independent demo oracle, test [-2147483648,-1) plus [0,2147483647) for 4294967294. Then run 64 separate cases indexed from zero, each containing index modulo 17 endpoint pairs. Starting at seed 808, update the seed before each endpoint with (1664525 × seed + 1013904223) modulo 2³² and take seed modulo 101 minus 50. Compare the demo's decimal line to the number of distinct integers in the half-open ranges, ignoring reversed ranges. All 65 passed.

## Application submits, Edge approves

Use the [Node caller](../native-interactive-cli.md#node-application-example) with Ajv, stopOnInput enabled and a fresh request ID. Continue the same session with “Please run ./intervals_test once more directly in this workspace and quote its exact output. Do not edit files or rebuild.”

The caller discovered exec and watch, submitted once and returned code 4 after 33 validated records from 29425 to 29457. Edge showed the prompt without a reload while retaining the previous selection. Show active turn and Review exposed operation `e523f5eee986db0f7397665cb07934f0` on run `app_160f40662d406c47e98cccb4057bc38dd96a2a351c980bf5e6f675d6bb5ebb14`. The executable was the benchmark's intervals_test with no arguments. Approve once in Edge. Start a fresh Node process with only the saved checkpoint as the turn identity. Observation resumed at 29458.

The new process validated 24 records through 29481 and returned code 0 with run.completed. Edge displayed exit 0 in 0.08 seconds, 26 stdout bytes, empty stderr and the expected PASS line. The final reply took 70.8 seconds to first token. Both runs had one operation.executing event each and one successful operation each. The session grew from 86 runs including the build to 87 including the follow-up.

## Usage and limits

CLI model.usage events summed to the Edge totals. Cached tokens are part of input.

| Turn | Input | Output | Cached | Total | Edge elapsed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Build | 9,266 | 92 | 4,254 | 9,358 | 117.9 s |
| Direct test | 9,581 | 58 | 4,516 | 9,639 | 98.0 s |

Expanding turn 87 in Edge showed 4,753 input, 45 output and 4,516 cached on the tool request. The reply had 4,828 input, 13 output and zero cached. Both rows matched the CLI.

The SHA-256 of the native executable was `2c8374e4e770c4e4d93f5cca1685258d8967b167de9d81616cf2716eafc99743`. The combined inventory below was `88e60e069a147a7cec5ba237212ecbf36cb8c69af6e8a1da46db7af9f2f0ec49` before build approval and after both turns. Run from the repository with d set to the absolute .agentflow/macos-web-capability directory, p to its Native/xmind and w to its vue-benchmark. The hash includes absolute paths.

```sh
(git ls-files -z -- Native extensions/vscode views/browser CMakeLists.txt | xargs -0 shasum -a 256; shasum -a 256 "$p" "$d"/ui/*js /usr/bin/{make,clang++} "$(xcrun -f clang++)";cd "$w"; shasum -a 256 intervals.{cpp,hpp,mk} intervals_test.cpp cinema/{index.html,stars.json})|shasum -a 256
```

This focused test used a captured checkpoint transferred between Node processes. It leaves durable host database transactions, loss before admission, CLI-side approval of an Edge turn, VS Code interaction, Linux and Windows for separate verification. The inventory covers the listed files only. No clean release build is implied.

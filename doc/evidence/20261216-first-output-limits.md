# First-output deadlines in Edge and the CLI

Mac integration runtime SHA-256 `a24a346961d4248ed3badd9629556b9e0f137585e46e75e6bc7f689879476d4a`. The live profile was CantorServe gpt-oss-120b-4080x2 with Default access in vue-benchmark.

## Reproduce

1. Open the [last failed CRC-32 request](20261216-crc-timeouts.md) in Edge. Select Edit prompt, verify the original text, send once and reload while waiting for output.
2. In Activity check the first-output, full call and idle limits. After output begins, check that the first-output limit clears. In Metrics expand the current turn to inspect the original dispatch limits.
3. Replay with `watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics`. Compare the attempt with older run `807fbe2ba59a43798d7340d6e3146e67`, which predates this field. Use the updated watch schema for diagnostic records.
4. Reload after completion and check the expanded row again.

## Observations

Run `7066d5a81e0f4ac0bc2e70037387f97f` retained its ID on reload. Activity showed first output 300s, call 480s and idle 60s. At 65 seconds output had started and the first-output cutoff was gone. At 310 seconds the same call was still receiving output. The live CLI observer was stopped after its initial sample. Terminal replay exited 1 with run.failed and retained first_output_ms 300000 on attempt `eb55dc02d45303b31c85341410c82c0e`. The older record had no first_output_ms. Edge Metrics retained the new value after a second reload, along with 599.9 seconds remaining at dispatch.

The benchmark **failed** after 480,009 ms while reading the response. There were 200 pending model text markers, zero tool starts, zero operations and no usage event. The recorded time to first token remained unavailable. No source or binary was created. The 32,882-entry inventory and runtime and UI hashes matched. The test verifies timing visibility and deadline enforcement only.

Grouped-1294 failed a repository test that expected exactly four fields. The revised test checks one five-field request and one four-field retry for isolation. Grouped-1295 passed 22 selected native tests, including the CLI, host storage and persistence contracts. Session-views-1296 passed 1,016 browser and extension tests. Deployment 1297 passed the profile fixture and restarted the preview. Interactive VS Code, Windows and Linux remain unverified for this change.

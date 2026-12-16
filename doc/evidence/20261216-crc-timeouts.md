# CantorServe generation limits and progress sampling

On the Mac use Edge, Default access and the existing vue-benchmark checkout of vuejs/core at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 (detached). Preserve all earlier benchmark files. The preflight fingerprint covered 32,882 entries including the independent Node and clang++ executables, excluding .git and the two target paths, which were absent.

> Create a small C++17 command-line utility in crc32check.cpp that prints the standard CRC-32 of a single text argument as eight lowercase hex digits. Support empty text and a --self-test option with known test vectors. Compile it as crc32check, run the tests and show me the result. Leave the rest of this workspace unchanged.

Queue this follow-up and reload during the first request.

> Once that is done, run the compiled utility on the text "The quick brown fox jumps over the lazy dog" and tell me the actual output and exit code. Do not change any files.

## Preserved failures

- GPT-OSS run `2708e92b1eae4dbbb9907f66c5b3e1d7` on build 1284 reconnected under the same ID with one queued item. Its first stream had empty content and recorded 1,708 input, 630 output and zero cached tokens. The JSON retry timed out waiting for headers after 180,049 ms. The queue claimed `inbox_e08b79ac37db486db9333d0ec44ed642` once as `88614f98f855ff8eb3550fdf73fadbda`. That stream reached the 300-second deadline without model output. The follow-up ran despite the failed prerequisite.
- In another conversation on build 1288, qwen3.8-27b-chat-32k (`2065419d6c2041f589be32e0cd2e1820`) and qwen3.5-2b-code-32k (`d20853b7567a42f9a6c0be096a7e59a9`) returned HTTP 503 model_unavailable. Edit prompt restored the exact text. Restoring gpt-oss-120b-4080x2 produced `b61712a831804cea9b48d19fd45443c7`. It timed out during delivery after 300,044 ms. All 968 model.text markers contained no public text and indicated pending output. The workspace fingerprint was unchanged and neither requested file existed.

## Native timing contract

The POSIX CantorServe streaming call allows 300 seconds for first output, up to 480 seconds overall, 60 seconds of network inactivity and the existing 600-second run ceiling. The first-output timer stays active during keepalives. A non-streaming fallback may wait for the entire clipped call budget. The journal keeps the first withheld marker and samples subsequent withheld markers at most once every two seconds. The sampler leaves public answer text and usage intact.

Grouped-1290 passed 22 selected tests. The synthetic HTTP peer sent comments without output or delivered text before the short first-output limit and finished after it. Only the productive case completed. In the synthetic 9.68-second burst, 968 pending markers produced five publications. Session-views-1291 passed 1,016 browser and extension tests. The isolated profile and queue checks passed. Deployment 1292 installed Mac executable SHA-256 `e93ee307136aa063c27280a0fe28c71850aea3e695dec9e1e85f48d8f4f5a77f` and restored the preview through the CLI.

## Live rerun with the revised limits

Start a new conversation and submit the original task with GPT-OSS. Run `a8544cd8391749febd94ecd08d1a9ff1` again reported 1,708 input, 630 output and no usable text (HTTP request `0e8285b4a6f64731b4d14ad696004934`). Its JSON retry hit the 300-second deadline waiting for headers. Edit prompt restored the exact text. Send created one new run `807fbe2ba59a43798d7340d6e3146e67`. HTTP request `6e0849e2f6124292b266c32fa4e8841f` returned 200 and comment traffic. It stopped at 300,112 ms with received_output false, despite the 480,000 ms maximum. The live call limits show the maximum and network idle limit. The separate first-output cutoff currently appears only in the timeout result.

All seven runs have zero tool starts and zero operation records. The final benchmark inventory matched the original SHA-256 `46ed45b742f712b635942757b4300a4296b0adcd5d468a5627e6b7d54790f70f`. The preview matched cinema/index.html. Neither C++ source nor executable exists. The live coding task failed. Productive streaming beyond 300 seconds remains verified only by the scaled fixture. Windows and Linux are untested.

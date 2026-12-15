# Verifying edits through external Edge on Apple Silicon

This assisted benchmark continues the [interval repair](20261215-interval-repair.md) in the same Vue workspace at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. CantorServe Chat used gpt-oss-120b-4080x2, Default access, 16 model calls and 600 seconds per turn. The operator reviewed each proposed edit and command individually. Only xMind wrote the benchmark. All builds used /usr/bin/make -f intervals.mk check in that workspace. Count a command by its process exit, since operation.succeeded only records dispatch.

## Reproduction

Start with intervals.mk SHA-256 `51e6260bdcfac5fb0b5ab3d199e2d53a58a7579d82614eaf89b315edb919ec6f`. In a fresh session send the following once.

> Edit intervals.mk to add one more regression check that a negative overflow endpoint, -2147483649 0, exits with exactly 2. Keep all existing tests. Then run make -f intervals.mk check and report the actual exit code and test results.

Builds used a1bc1c4c plus local changes. Both passed the requested source, synthetic chat provider and application CLI contracts. Each build emitted 65 warnings including existing override and linker warnings. The table gives SHA-256 values for the native executable and the unchanged pre/post build input inventory.

| Candidate | Binary | Inputs |
| --- | --- | --- |
| After-write guidance | c069ff5a03e9dc0ffe477c2c15ad2c176dc5249ce6e1734530496a7b56c5420a | 3837b244515782644cc49f99a91741eb9cad7a698c87fdc38c6b26339234072f |
| Plus literal read results | c796a63fe08fb0bdacf200cf7d09a4cdaf0cd271938c389d747701515b0df187 | bb3814832ed66475adf11636cfcdb944cb7cac27fc93e3ad8295a53280ba7d65 |

## Attempts

1. Session `9560b6ffc509d0f2e7d20414673540f6`, run `c75f5a6600194df69d7b76642c2cb19d`. The old text copied JSON escaping into a literal edit. Exact matching rejected it with content_conflict. Two empty replies ended in provider_incomplete_action at 34572. No operation ran. Edge reported 109.9 seconds.
2. Session `f84b85946b719d3ff77b4cf2f167dbd6`, run `069c306609f94ba2bfb7efee3250ef8e`. After adding literal read results, the same prompt led to edit 598ebba8ea2db31c21c53768f0444a72 and command 9b7fee90382c4a79d912120ed221c979. The shell interpreted the leading minus in the printf format as an option. Make exited 2 at tool.failed 34729. Without another prompt xMind proposed edit 27cdcae293eab6a258759c7768d99339 and rerun dfd9ed3065219042ca99f0a7580b2d58. Make exited 0 with demo 8 and 1,005 passing checks. Two empty responses recovered within the turn. Edge reported 412.6 seconds and run.completed at 35119.

The second edit used `printf '%s' '-2147483649 0\n'`. This emitted a literal backslash and n. Substituting the valid minimum still produced invalid input and exit 2. The operator allowed the reversible edit to exercise the rerun, then supplied the following correction in the same session.

> Fix intervals.mk. The new printf '%s' passes a literal backslash-n in the second number. Use printf '%s\n' with plain data for -2147483649 0, still requiring exit 2. Add a matching valid control that -2147483648 0 prints 2147483648. Keep the previous checks. Run make -f intervals.mk check and report the result.

3. Run `d05f5aad324346dfb430b268f1ead2dd`. Edit 13119e65553fec7d06b3f49cf182f4b3 corrected the invalid input but repeated the leading-minus format mistake in the control. Command 37fba93df4e3978ee001e2a1b237659e failed at 35269 with the same printf diagnostic. The operator denied cbe4e40f01f96ebda754b751fb0f0529 because it changed only the working underflow recipe. Edge showed cancelled after 294.9 seconds. The saved file still hashed to ba67fe190ab3149c127f4b1968956f5378e51b4acca7509c962342b79886c004.

> Fix intervals.mk only on the valid control line. Replace printf '-2147483648 0\n' with printf '%s\n' '-2147483648 0' and keep the grep. Leave the -2147483649 line unchanged. Then run make -f intervals.mk check and report its exit and output.

4. Run `e8f7fe487eae4b8ea377d1794560f640`. Edit c240305fc996bab796045a17a6f50525 corrected the valid control. Command a845f558436d126defaa92d076bbf32a exited 0 in 1.24 seconds with demo 8, PASS 1005 interval checks and four expected invalid input diagnostics. Edge retained 684 stdout and 56 stderr bytes.

## Independent verification

- Final intervals.mk SHA-256 was `981de1bbd24737b6f4129117798b623eab15f4983e4ccb001f5b48f55a8f3fb0`. Removing only the two new recipes and their comment in memory restored the baseline hash. Source and tool inventory before and after Make was fdc7668470d56b3089ef74c74af5a3556b8640c769f0acd61e9252034e5f5077.
- Run `node Tools/check-interval-input.mjs "$WORKSPACE/intervals_demo" 4c84d757a52eca8b73f56097f17fa362e2465c283b089bee1241a7998dacb71b` from xMind. All 10 valid and 18 invalid inputs passed. Direct intervals_test execution also passed 1,005 checks.
- Capture each new printf with /bin/sh. Both inputs had exactly one trailing LF. Underflow produced only “invalid input” on stderr and exit 2. The minimum produced only 2147483648 on stdout and exit 0. Feed each recipe separately to Make on stdin and swap the two endpoints. Both original recipes passed and each swapped version failed.
- For each of the four invalid recipes replace the demo in memory with a subshell exiting 0, 1, 2, 3 or 127. Make returned 2, 2, 0, 2, 2 for each. The first checker attempt stopped before evaluation because its JS string replacement collapsed the doubled dollar sign. The corrected checker preserved it.
- This checks one assisted Mac workflow. Intermittent empty responses, incorrect test generation and other platform gates remain open.

## Request usage

Each pair gives input/output tokens in order. All requests reported zero cached tokens.

1. 1763/131, 1898/42, 1963/49
2. 1746/68, 1811/236, 2049/38, 2394/212, 2459/243, 2713/35, 3074/275
3. 3519/476, 3835/30, 4224/355
4. 4537/97, 4823/30, 5217/285

Edge showed 14,577 input, 412 output and 14,989 total over 274.6 seconds, matching the CLI events. The final response reproduced stdout and exit 0. The expected stderr diagnostics appeared in Activity. The run completed at 35778.

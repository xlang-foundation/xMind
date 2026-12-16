# Distinguishing model output from tool receipts

## Failed experiment on macOS, 2026-12-16

Three successful Vue test requests (ec24f466, 0e0e80e4 and 20c0552f) began with empty streaming content. Their empty-stream events had content_state empty, content_field true, message_field false and auxiliary_output false. That identifies what xMind received. It does not isolate the server or model as the cause.

A temporary local build requested JSON first for direct commands on the default CantorServe GPT-OSS profile. It passed 11 native checks (grouped-914) but failed the live acceptance check. Through external Edge in the existing Vue session, submit the following with default permissions.

> Run node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache again and compare the counts with the previous run. Do not edit files.

Run 188bed81 ended at 68551 after one 155.082-second call. The model supplied a purported tool result including an invented operation ID. The operations table had **zero rows** for that run. Treat this as a failed benchmark attempt even though the saved run has state completed. No performance benefit was established. The experimental source change was removed and the normal streaming path restored.

## Correction and checks

- Reject assistant replies starting with a reserved result prefix or a top-level process result object with operation ID, termination and an exit or output field. The text adapter withholds candidate prefixes during streaming and uses the existing bounded invalid-action repair path. Projected history excludes these assistant imitations without rewriting saved messages. This check covers the recognized formats. It does not verify arbitrary natural language claims.
- For older assistant imitations the shared chat renderer shows a warning and the original as collapsed plain text. Recorded actions still come from the runtime.
- A byte-at-a-time provider test failed before the fix (grouped-917), passed after it (918), and all 11 selected native checks passed (919). The warning test failed before the UI change (counts-views-920) and passed afterward (921). All 992 client tests passed serially (922). The two inventory tests passed. The native and client input manifests matched before and after the respective suites, using the existing working tree including pre-existing edits.
- Deployment 923 restored the cinema preview and checked its response. Native SHA-256 was 06e29cbad27c2153883d0b0c1759bb20b71d7a5824e7a0b7c87ebd2c06069b2c and chat.js SHA-256 was 1d090ecce5d2a05d31fa4c4b7740043e602e90d6667f4634879826abe342aff8. Reloading Edge showed “Unverified model output” above “Show original model reply” for 188bed81. The saved model usage remained visible.

## Live replay

The same prompt in Edge, default permissions, produced a real proposal on the first streaming call in 77.255 seconds (f41caab5). The operator checked the workspace and each argument, then approved 853f13c6. Exactly one run_process succeeded with exit 0 (68620). The live status showed 462 passed. All 16,791 benchmark manifest entries verified before and after the command. The second streaming call took 80.504 seconds. At 68712 the final comparison matched the previous verified run with 17 files, 462 passed, zero failed and zero skipped. Edge showed 8,792 input, 218 output and zero cached tokens across two calls in 2m 54.4s. This run needed no retry. It does not establish a consistent speed improvement or the cause of earlier empty replies.

# Work plan progress on macOS, 2026-12-16

The [previous run](20261216-work-plan.md) stayed on the first step. The updated runtime advances one step after a complete batch of matching successful tool results. Mixed, failed or partial results cannot advance it automatically. The plan describes intent. Inspect the underlying results to verify success.

## Reproduce in Edge

Use CantorServe gpt-oss-120b-4080x2 with Default permissions in the existing Vue benchmark. Open Activity and send the following request.

> Start with a plan. Then read lines 220-236 of packages/reactivity/src/dep.ts. Review addSub and cite the line that increments the subscriber count and the line that reattaches existing dependencies. Explain the difference briefly. No edits or commands.

Run `73d93a2783534f8f9b13567828b71e00` recorded the following events in order.

| Sequence | Observation |
| --- | --- |
| 78136 | Inspect source, step 1 of 2 |
| 78137–78138 | One read of dep.ts at line 220 for 17 lines |
| 78139 | Report results, step 2 of 2 |
| 78141 | Second model request started |
| 78358 | Run completed |

The read digest matched the file on disk. Line 222 increments the count and line 234 calls `addSub(l, true)`. Both citations matched. The Vue input inventory and separate generated test digest stayed unchanged.

Edge retained step 2 across reload during the second request. Edge and the installed VS Code extension 0.1.109 both showed the live second step and the final Last plan on the same run. Interactive CLI `/watch` replayed both revisions. Edge displayed 7,523 input, 280 output and zero cached tokens over 154.4 seconds. CLI usage verification covered 87 turns and 131 requests, 127 with reported totals.

All 16 selected native checks and 1,012 browser and extension tests passed. The isolated editor host exited with code 0 after manual quit. Its launcher returned 1. The editor input inventory matched before and after.

This check covers a read-only turn on macOS. Live editing and test phases, application JSONL plan events and platform release checks remain open.

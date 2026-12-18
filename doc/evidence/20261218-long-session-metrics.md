# Long session Send and Metrics in Edge

External Edge on macOS 26.7.3 arm64, xMind at 127.0.0.1 port 52337,
Default access, CantorServe gpt-oss-120b-4080x2 selected. This is a
local acknowledgement benchmark. No model requests were made by these
60 status checks. Native binary SHA-256
`d94d914f5f701f62a9f37fb0971c761dd48fd16d4001b6209122a9c3bb979e07`.
Existing Vue benchmark session `4359707cf1123cf6be73a58f3239e8af`
owned the cinema preview on 127.0.0.1 port 5173.

## Timing protocol

Use the [local Send method](20261215-context-send-latency.md) with
Activity selected. Fill an empty composer with `/server status 5173`.
Start before clicking Send, record the first observation that the
composer is empty, then require one additional completed selection and
HTTP 200 for the expected preview in the latest answer. Include browser
automation overhead. Wait for enabled Send before the next submission.
Record all 30 attempts in each batch. Nearest-rank p95 is the 29th
sorted observation. Wall times in ms include UI refresh and polling.

| Renderer | Initial turns | Clear p95 | Clear max | Completed selection and result p95 |
| --- | ---: | ---: | ---: | ---: |
| e73bbd06 | 1,083 | 485 | 486 | 1,519 |
| Paged metrics | 1,113 | 399 | 401 | 958 |

Composer clear times before and after, respectively

```text
448 472 477 470 470 467 462 450 470 466
455 453 468 478 465 484 477 473 486 457
468 485 473 441 466 469 473 471 473 484

375 378 365 360 363 355 354 353 350 370
354 355 359 371 359 348 345 363 357 359
357 399 360 357 366 393 401 366 367 372
```

Completed selection and result before and after

```text
1426 1498 1423 1465 1443 1347 1415 1387 1432 1398
1396 1405 1452 1396 1456 1459 1478 1459 1512 1443
1470 1342 1483 1442 1472 1536 1519 1488 1493 1477

880 910 833 837 863 860 816 887 937 863
853 912 892 858 863 869 869 889 890 864
885 946 913 878 899 1169 958 900 905 933
```

The first batch ran from `d3e4d4a3e9434cdeab0a9e718e5ea3d9` to
`5c9621fc139a4a808e3abd4c00dd0b61`. The second ran from
`ff433b2b76eb41509e850cf39d7c305d` to `fcb3f32600ca47e1b638d8dc7f978ec9`.
After reload the picker contained 1,143 runs and its last 60 IDs
matched the original observations in order, all distinct and completed.
Journal events 124434 through 124793 contained exactly one queued,
running, tool start, tool completion, assistant message with HTTP 200
and completion per run. There were no additional operations. The
preview body compared equal to cinema/index.html.

## Metrics and older requests

At 1,113 turns inspect the same Metrics panel before and after updating
chat.js from SHA-256 `db3829256c048a9a60c0a914246b5430369b182b431bb5eedeeae5c4afb9f5c6`
to `8d064c1c216d00a3d6d3f89973c65d06631300f4dd0c822d8dfdc5648beae603`.
The panel fell from 8,730 descendant elements to 362. Initial turn
disclosures fell to 50. Both views showed 113 requests, 24 failed turns,
11 cancellations, 18 retries and 23 empty replies. Partial totals matched
at 497,150 input, 10,934 output, 508,084 total and 33,688 cached.
The 6.8% cache rate used 110 requests.

Click Longest recorded wait. Edge focused request 2 of turn 1,027,
139.6 seconds to first token. Only one extra turn appeared. Show older
turns added 50 more unique turns, preserved the open table and focused
turn 1,063. All 101 visible turn labels were distinct. Reload before
the second timing batch.

The new renderer test failed on the original build (115 rows instead
of 50). The [shared suite command](20261218-recovery-order.md) passed
908 checks with zero skips. This measures one long session on a Mac.
The before and after samples are sequential and include browser overhead.
They cannot establish provider latency or platform-wide performance.

## Independent usage and outcome comparison

On a private database snapshot using the same executable and workspace,
run `node Tools/check-session-usage.mjs "$program" "$port" "$workspace" "$session" --outcomes`
against the isolated service. The first 40-second wrapper expired after
the usage checks. Raising the audit wrapper to 240 seconds let the
comparison finish with exit 0. The benchmark limits were unchanged.
Host and CLI matched across 1,143 turns and 505 distinct operations.
Token counts were present on 110 of 113 requests. The longest wait was
139,595 ms on request 2 of run `efcede877c20430b8537690ffc531b0c`.
Only 31 historical requests supplied dispatch limits. The missing
historical fields remain unavailable.

## Finding failures and retries across pages

In external Edge on macOS arm64, select the existing /server status 5173
session `4359707cf1123cf6be73a58f3239e8af` in vue-benchmark. The journal
contained 1,151 runs before stopping and restoring the owned preview through
xMind. No open runs or queued submissions were present at restart.
SQLite quick_check passed and the 2,201 runs, 9,138 messages, 126,682
events and 1,266 operations across sessions survived restart. The native
host served all five checked scripts and styles byte-for-byte. The preview
again displayed 1,593 records in Edge.

| Component | SHA-256 |
| --- | --- |
| Native host | aef868302b5566f91a0e9a44b763059662ddf7025c12b0cf81459d5fcf3d7a2b |
| chat.js | c5a8e3808ab9363df2e532d5b52ff799e7967f67cdb34d9f0f8be3c6fc7f80d0 |
| chat.css | f7e83a3032c5fad89143bc999b17740adbcbc0e6eb860e8a51f952642fa5182d |

Open Metrics and use Filter turns under Turns. The recorded session now
has 1,153 turns and 113 model requests. Session totals stayed at ≥508,084
tokens through each selection. Compare the displayed turn numbers with
the one-based positions in CLI usage JSON, newest first.

| Filter | Predicate | Turn numbers |
| --- | --- | --- |
| Failed | state equals failed | 1022, 942, 736, 704, 699, 662, 655, 654, 651, 648, 643, 642, 559, 558, 131, 128, 119, 98, 94, 68, 66, 59, 58, 35 |
| Cancelled | state equals cancelled | 125, 82, 67, 54, 51, 47, 43, 41, 39, 38, 37 |
| With retries | any request has kind retry | 662, 655, 654, 651, 648, 644, 643, 131, 128, 101, 98, 94, 77, 72, 67, 59, 58 |

All three lists matched exactly. There were 18 retries in 17 turns.
Expanding turn 942 showed a port conflict with no model requests.
From With retries, use Longest recorded wait. Edge switched to All turns,
opened turn 1,027 and focused request 2 at 139.6 s. The filter changes
only the list. No prompt, action or run selection is sent.

The new 130-turn renderer regression failed before implementation.
The [shared suites](20261218-recovery-order.md) passed 912 checks after
the change, including paging, stale controls, focus and session switches.

The same snapshot audit command above reached the 40-second wrapper
timeout after usage validation. The 240-second wrapper completed with
exit 0. Host and CLI agreed on all 1,153 turns and 510 distinct operations.
110 of 113 requests had totals and 31 had recorded dispatch limits.
No HTTP diagnostics were present in this session. This run verifies the
live Mac browser and shared renderer. It does not qualify a packaged
editor or other operating systems.

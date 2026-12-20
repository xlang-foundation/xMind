# Send while the model list is stalled

The first exchange completed while the saved profile's startup catalogue
request was still pending. Edge kept the answer, selection and enabled
Send button when native discovery reached its 30-second limit. The
composer displayed a timeout notice. Opening Settings from the notice
and explicitly fetching the list returned HTTP 200, added an alternate
model and cleared the notice. The selected model answered a follow-up
that depended on the earlier reply.

| Runtime | Private evidence stem | Session | First answer visible | Discovery 504 |
| --- | --- | --- | ---: | ---: |
| macOS | switch1280 | c1d301a4449dcb04c26650bdac53df7f | 138 ms | 30,014 ms |
| Linux ARM64 guest | switch1282.handoff-discovery | 0995d6d94ffe69d047d99a111556b64f | 1,351 ms | 30,011 ms |

Times start when Edge observed discovery start. Each is a single sample,
including form interaction. They do not establish a Send latency percentile.
Edge 159.0.4402.72 ran on the Mac in both cases. The [TLS test peer](../../Tools/discovery-send.mjs)
held the first GET open and returned deterministic chat completions.
It checked that both requests omitted tools and the second included the
first answer. Each journal had exactly two completed runs in one session
and zero operations. The Mac benchmark and nested xlang3 Git snapshots
were unchanged.

## Repeat

From the private benchmark state directory run
`node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" discovery`
with the handoff binary, SDK bin and browser source directory. For Linux,
run handoff-discovery from [check-linux-web.zsh](../../Tools/check-linux-web.zsh)
with --contracts. This run isolated that scenario using the journal guest
and current runtime and UI overlays. Require DISCOVERY SEND EDGE PASS,
DISCOVERY SEND JOURNAL PASS and, on Linux, XMIND GUEST PASS.

The [runtime hashes](20261220-mcp-http-write.md#follow-up--block-before-approval)
are unchanged. Updated assets use SHA-256.

| Asset | Digest |
| --- | --- |
| client.js | `7cea44db6a2339dcd7c22a21ae3dad5fcc976324a7dbf4a73984654f51af1971` |
| chat.js | `4d6587939f4f752047d1e4fc2ce2df12d8e3c156b759d13016365123678a14b4` |

## Mac service and live provider

The browser and editor suite passed 1,269 tests with zero skips (suites1283).
The idle Mac service on port 56384 was restarted with the updated assets.
Edge verified workspace, session, composer, Activity and Metrics (mac1284).
Live discovery in Edge returned HTTP 504 in 30,479 ms (availability1285).
The timeout notice was visible and Send stayed enabled with the original
selection. The public site responded and the unauthenticated models
endpoint returned 401 promptly. During a separate authenticated lookup
the xMind process established a TCP connection to the same address.
The 504 comes from xMind's local timeout handler. These observations do
not identify the cause of the upstream delay.

A separate live Edge Send used CantorServe gpt-oss-120b-4080x2 in the
existing Vue benchmark. Session `6f26d4a2d9eb00c4d8cecbc4d85ab4db`,
run `8b5bd0af59a64a7795d77d053e893bb7`, requested a C++17 Roman numeral
converter, tests, makefile and execution. Events 138022–138024 show a
provider HTTP 503 after one request (30.08 s), zero operations and no
token report. No Roman numeral files appeared. The before and after Git
snapshots and five frozen inputs matched (roman1286). No build or tests
were possible for that request. Live generation remains open.

## Thirty consecutive model turns after recovery

The current discovery test adds 30 timed prompts to the two discovery
turns above. Edge 159.0.4402.72 on Mac drove the Mac and Linux ARM64
[development builds](20261220-linux-chromium.md#browser-history-across-turns).
Both used the existing Vue benchmark or its diskless guest copy and
an isolated TLS peer with deterministic model answers. Discovery
returned 504 after 30,012 ms on Mac and 30,010 ms on Linux. Both
explicit refreshes succeeded. The subsequent measurements exclude
those two setup turns.

Measure wall time in the driver immediately before clicking Send
until the visible composer clears, including browser automation overhead.
Require a disabled Sending button during the first click event.
Double-click prompts 1, 6, 11, 16, 21 and 26. Wait for the unique
answer, unchanged model and enabled Send between submissions.
Use nearest-rank p95, the 29th sorted observation. Fail above 1,000 ms.

| Runtime | Receipt prefix | Median | p95 | Max |
| --- | --- | ---: | ---: | ---: |
| Mac | switch1414 | 63 ms | 77 ms | 81 ms |
| Linux | switch1415.handoff-discovery | 106 ms | 130 ms | 148 ms |

Mac session `4b57f8aac716141a9ab8ece31d7b0c26` ran from measured
turn `ea24de6c7f55441a9df2a30a158b7149` to `088676e8c4c54c07b62829dde1eeb495`.

```text
65 67 55 54 63 54 63 62 81 68
52 63 52 63 65 62 66 53 65 63
62 63 60 65 77 66 64 58 62 59
```

Linux session `82cb4b70a28da5c7d31cfe5bc9ca74f9` ran from measured
turn `39ec6ca688c14010bfb779822c3d6a1f` to `3b9d57442e724bebae25041612776f3a`.

```text
113 112 148 99 114 113 114 114 92 111
105 105 101 101 113 94 130 98 108 110
91 107 87 109 106 100 114 89 102 94
```

Each database contained 32 distinct completed runs in one session,
32 ordered user prompts, 32 corresponding answers, zero inbox entries
and zero operations. Each peer received exactly 32 chat requests. All
24 Mac and 17 Linux input checks matched. The Mac Git state matched
before and after. The guest exited successfully. This measures local
acknowledgement with a controlled model and excludes live provider
latency and release qualification.

## Retry from the composer

After a saved active profile lookup times out, Retry model list uses
the current saved credential. The renderer sends the profile ID, route
and profile revision. It disables the retry button until settlement.
The shared controller checks the selection, leaves a pending Settings
draft alone, and uses the existing discovery path outside the chat queue.

Repeat the two discovery commands above with the current
[Edge scenario](../../Tools/discovery-send.mjs). The first lookup stalls
for the native deadline. After HTTP 504, enter the follow-up and click
Retry model list without opening Settings. Edge pauses the successful
second catalogue response before delivery. Verify the draft and Send,
submit the follow-up, and require the correct contextual answer before
releasing the catalogue. The alternate model appears, the original
selection stays active and the timeout notice disappears.

| Runtime | Log | Session | Initial lookup | Send p95 |
| --- | --- | --- | ---: | ---: |
| macOS | switch1551 | 3c267a6105600c2697f24f5bfffbe140 | 30,014 ms | 70 ms |
| Linux ARM64 | switch1552.handoff-discovery | 0563738965cfae86c1a23477d87bba4c | 30,009 ms | 140 ms |

Edge 159.0.4402.72 on Mac passed both. Each p95 uses 30 subsequent
click-to-composer-clear samples, including six double clicks. The
controlled TLS peer saw two catalogue reads and 32 chat calls on each
platform. Both journals matched all 32 distinct completed runs and
ordered answers, with no queued entries or operations. All 31 Mac and
25 Linux input checks matched. The Vue and xlang3 Git snapshots matched.

All 1,276 browser and editor tests passed without skips (suites1553).
After idle restart 1554, the served browser, client, chat and layout
scripts matched the staged versions. The installed VS Code extension
was not exercised with this new control.

On the running Mac service, Edge received a local HTTP 504 for initial
discovery at 30,484 ms and another after explicit retry at 30,085 ms
(availability1555). The draft survived, the selected model stayed the
same, Send remained enabled and the retry control returned. No chat
was submitted. The public homepage returned 200 and the anonymous
models request returned 401 in under 200 ms each. Neither check locates
the cause of the delay on the authenticated path. The native server
maps TransportTimeout to 504 and maps provider HTTP errors to 502
with a separate provider_status field.

## Manual retry after a second refusal

Mac trial retry1707 reproduced a lost retry control in external Edge.
After a local 504 the first manual retry reached the controlled
provider, which returned 429 without a retry deadline. The native
response was 502 with provider_status 429. The active profile notice
disappeared before Edge could show the rate limit.

The updated shared client retains a manual retry for provider 429,
502, 503 or 504 without a deadline. Explicit insufficient_quota
errors are excluded from transient retries. A supplied valid future
retry time still takes precedence. The controller and renderer suites
cover permanent refusals, invalid status values and stale revisions.
All 1,285 UI tests passed in suites1708.

Using the handoff-discovery procedure above with the updated
[peer and Edge driver](../../Tools/discovery-send.mjs), wait for a
timeout, enter a draft, then manually retry twice. Verify that the first
retry shows HTTP 429, preserves the model and draft, and leaves both
controls enabled. Hold the second retry response until the follow-up
finishes, then confirm the notice clears and an additional model appears.
Check the next 30 submissions, including six double clicks, against the
journal. Both trials recorded 32 completed runs, no extra messages,
no queued prompts and no operations.

| ARM64 backend | Trial | Session | Local timeout | Send p95 |
| --- | --- | --- | ---: | ---: |
| Mac | retry1709 | 11979ac6d133dad05e7f37ce6c7e8950 | 30,026 ms | 80 ms |
| Linux guest | switch1710 | e7b353d6b22fb9afc61e03ccddf526ff | 30,011 ms | 120 ms |

Edge 159.0.4402.72 ran headless on Mac. Send measures click to cleared
composer, with response text checked separately. The public CantorServe
homepage and anonymous model list returned 200 and 401 respectively.
These observations do not establish authenticated inference availability.

### Installed VS Code

Repeat the installed sidebar test with EDITOR_TEST_DELAY=1 and
version 0.1.172. Here the first response is a 503 with a 12-second
wait. The next lookup returns 429 without a deadline, then the third
lookup is held until the second answer arrives. Both installations
preserved the draft and selection, honored the wait, then restored
manual retry. CLI receipts and reopened usage matched for three turns,
306 input, 30 output and ≥20 cached tokens. Linux also passed rollback
to 0.1.171 and uninstall.

| Platform | Trial | Session |
| --- | --- | --- |
| Mac ARM64 | editor1713 | 339bfe0316142d134d52147fcab46148 |
| Linux ARM64 | sidebar-20261220T170717Z-86168 | 9548fe122267511fae1d72eadfd6e9b4 |

The isolated Mac install emitted Node DEP0169 during installation.
Both packages verified the same client digest
`e0b27c8e39f7fd4ebffdf2fa04c2c96f7e3c6a06cd6ca68a8fc70047637cf6f2`.
The Linux x64 package was built only. No Windows install was tested.

## Concurrent lookups in three Edge tabs

In live1715 the Vue session change and reload produced six local
catalogue HTTP 409 responses. In three1716 the first page joined an
existing lookup and received HTTP 504. Two additional pages received
the native busy conflict. Each issued four model list requests within
1.5 seconds of its first conflict, with no retry button visible.
These are requests to the local runtime. They do not count model calls.

The native runtime allows one additional waiter on a saved profile
lookup. When there are no more slots the client now distinguishes that
specific conflict from a stale profile revision. It offers a manual
retry instead of refreshing metadata and resubmitting. Startup also
remembers when session selection already attempted discovery, even
if it finished before the rest of startup.

Run the same handoff-discovery scenario as above. After the first chat
response, open two more isolated Edge pages on the same runtime. One
joins the first request. The third must show the busy notice and retry
button, preserve the model, and leave Send enabled. Both extra pages
must issue exactly one lookup through the original deadline. Close
them and finish the refusal, recovery and double-click checks above.

Trial retry1717 lost the assertion to a pending page response during
cleanup. Trial retry1718 preserved the failure on the original UI.
The expected 409 arrived but no notice appeared. The updated browser
and editor suites passed 1,286 tests without skips (suites1719).

| ARM64 backend | Trial | Session | Local timeout | Send p95 |
| --- | --- | --- | ---: | ---: |
| Mac | retry1720 | 584534487303856fe8c1f31abb4cc81b | 30,070 ms | 69 ms |
| Linux guest | switch1721 | af698c9b54a673b0e704d31a84574d52 | 30,048 ms | 122 ms |

The native backends used a controlled peer. Both completed 32 turns
in one session with no duplicate admissions. Both used headless
Edge 159.0.4402.72 on Mac. These runs cover the browser client.
The previously packaged 0.1.172 editor predates the busy notice.

On the running Mac service, three1722 opened three isolated Edge
pages with the saved CantorServe profile. The first two received
local 504 responses three milliseconds apart at the shared deadline.
The third received 409 and issued only one request over the same
1.5-second observation window as three1716. Retry and Send were
enabled, and the selected model stayed unchanged. No chat was sent.

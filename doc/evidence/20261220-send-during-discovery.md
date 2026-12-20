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

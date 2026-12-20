# Saved provider discovery in Edge

## Live Mac

On the Vue benchmark with the saved CantorServe profile, opening Settings
and clicking Fetch models while startup was still reading the catalogue
produced five HTTP 504 responses from xMind. The lookup timed out. The
only selection shown was gpt-oss-120b-4080x2.

Startup and Settings now share a pending read when the saved profile,
backend, route and revision match. Supplying a new key, changing routes,
refreshing to a new profile revision or stopping the wait prevents reuse.
Native discovery wraps provider HTTP errors in 502. The client uses the
upstream status when available. A timeout, rejected key or quota response
ends that lookup. Transient 502 and 503 responses and fetch TypeErrors
can retry up to three times with backoff. Settings shows the retry number.

The Mac owner was idle before restart. Compared journal tables matched
across restart (state977.before and state977.after). The served client.js
matched the source. From the benchmark harness with playwright-core run

```sh
node "$root/Tools/check-discovery-edge.mjs" --mac-discovery
```

The check expects an outstanding startup lookup when Settings opens.
In discovery979.mac, Edge 159.0.4402.72 saw one HTTP 504 after 10,076 ms.
Send remained enabled and the selection stayed gpt-oss-120b-4080x2.
The failure leaves other models unknown. It does not establish a cause
for the previous HTTP 503 inference failures.

## Linux ARM64

The catalogue case in Tools/check-linux-web.zsh --contracts boots a
loopback TLS peer. It saves a disposable test profile in the VM. The
first upstream models request returns HTTP 429 after three seconds.
Edge opens Settings and requests the same list before that reply arrives.
The native response is 502. Settings shows 429. Clicking Fetch models
once more returns 200 and exposes alternate-test while keeping outage-test
selected. The guest verifies exactly two catalogue reads and zero
inference calls. It has no upstream relay.

The first guest lacked its local credential file, so the test profile
could not be activated (ui976.catalogue.console). With a guest-only key
the targeted scenario passed twice on the verified ui976 image and
journal-20261220T051251Z-82022 VM. See discovery979.catalogue.result and
discovery980.catalogue.result and their console logs. The second trial
used the system LibreSSL. Other --contracts scenarios were outside this run.

## Client regressions

Three initial test failures are in profile975.before. The old editor
host fixture also expected duplicate requests (browser976.log and
ed976.log). It now checks that matching requests join, discards the
shared request and exercises three independent late replies. The Mac
editor and browser suite passed 1,248 tests (browser977.log). The Linux
ARM64 simulated editor host passed 551 tests (ed977.log) on test VSIX
0.1.152, SHA-256 6bd945c3e6385ae991f9c649b4c4ed89cd30cb087635f121cfdcd412b02e080f.

## Slow single-response catalogues on Mac and Linux

A native lookup has a 30-second overall deadline. OpenAI-compatible
endpoints (including CantorServe) and OpenRouter can spend the remaining
budget on their single response. Anthropic and Gemini keep the ten-second
per-page limit within the same overall budget. The browser and extension
allow 35 seconds for the native request. Saved-profile transient retries
can start only within five seconds of dispatch. This window limits the
start of a retry, not the duration of the final request.

Run Tools/check-mac-handoff.mjs from the existing private benchmark
directory with the test-only TLS executable, SDK bin directory, browser
source and final argument `catalogue`. On Linux use the catalogue case
of Tools/check-linux-web.zsh --contracts. These are controlled local TLS
tests through external headless Edge 159.0.4402.72 on the Mac. The first
lookup is shared between startup and Settings. The provider returns 429,
which the UI shows through a local 502. Manually fetch again. The peer
waits 12 seconds before returning a second model.

| Edge result | Mac ARM64 | Linux ARM64 guest |
| --- | --- | --- |
| Original runtime 1053 | 502 then 504 | 502 then 504 |
| Native change 1054 | 200 in 12,024 ms on retry | 200 in 12,034 ms on retry |
| Updated client 1057 | 200 in 12,015 ms on retry | 200 in 12,018 ms on retry |

In each successful trial, two catalogue reads and zero inference calls
preserved the selected model. Settings closed and the extra model appeared.
The Linux CLI also made four discovery reads without profile or session
changes. With the real saved Mac profile, Edge still observed local HTTP
504 after 30,097 ms (1055). This timeout alone cannot identify the cause.

The Mac suite initially reported 97 missing index files and 21 missing
runtime configurations (1056). With XMIND_BROWSER_TEST_ASSETS pointing to
the benchmark UI and XMIND_BROWSER_TEST_HOST, MODULES, STDLIB and PACKAGES
(using the same prefix) pointing to the native fixture and embedded xlang3
SDK, all 1,255 tests passed across 38 files (1057).

```sh
node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

Local extension version 0.1.159 passed 557 checks each on Linux ARM64
and Linux x64 under user emulation. Both included slow error and client
timeout tests. The Darwin package was built without changing the installed
editor. Package SHA-256 values follow.

| Target | SHA-256 |
| --- | --- |
| darwin-arm64 | 25de792ece1cf0ef8801945c4c54084147b13b0c79c7dfbfbba5059efe562dff |
| linux-arm64 | 6de3f5aa56bb30ee2d62ceac97240801b954ff358761c0d8119c8b2306f526bc |
| linux-x64 | bf3688586bf69e22b5aa6c19b434b0b2eec5702b6b7e216d534fbcc0bc924a26 |

After restart (1058), the served Mac client matched the source byte for
byte. In visible Edge a new Vue session asked for the exact TypeScript
target and module from the root tsconfig.json. The saved run
`8063e5dd559d4de6a2da17b0b6766c52` recorded model.http_response status
503 and run.failed with provider_http_error status 503. There were zero
operation records. Metrics opened. Independent inspection found es2016
and esnext, but the model gave no answer. This live test failed.

## Duplicate saved profiles in Edge

In the real Mac workspace, Settings listed two CantorServe Qwen profiles
with identical labels (1063). Only one used the current file-backed key
store. A read-only lookup on that profile timed out. The older Keychain
profile was left alone. A separate application CLI probe returned 401
from local authentication before provider dispatch. The CantorServe
portal independently reported a broker call failure on sign-in.
This does not establish the cause of each model service error.

The updated Settings and footer show a consistent profile identifier
when the displayed provider name repeats. The identifier comes from the
public profile ID. It does not use the key. Generated IDs use the first
eight UUID characters when unique. A collision falls back to the full ID.
Both controls submit the full identity. After restart (1066), visible
Microsoft Edge showed distinct labels for both Qwen profiles and GPT-OSS
remained selected. Registry revision 12 was unchanged.

### Reproduction

Use the same Mac and Linux catalogue fixtures described above. The first
run (1064) checked the labels and verified inspection made no extra request.
The extended check (1065) saves two different test keys with the same
provider and model. The test server verifies each authorization header
without logging it. Check these outcomes in order.

1. Settings joins startup discovery. The active profile receives HTTP 429.
2. Explicit retry retrieves two models after 12 seconds. The selected
   model stays unchanged.
3. Reopen Settings, confirm both pickers distinguish the two profiles
   and select the alternate in Settings. There are still only two reads.
4. Fetch with the alternate profile. Only its own key reaches the peer,
   exactly once. The UI reports the fixture's HTTP 403. Close Settings.
   The original profile and model remain selected. No inference occurred.

| Edge 159.0.4402.72 on Mac | Active reads | Alternate reads | Successful retry |
| --- | ---: | ---: | ---: |
| Mac ARM64 backend | 2 | 1 | 12,018 ms |
| Linux ARM64 guest | 2 | 1 | 12,017 ms |

The Linux CLI then made four independent reads and preserved profile
and session state. The Mac suite passed all 1,257 tests. The renderer
regression covers a reordered profile list, typed key removal, overlapping
short identifiers and a user-defined ID matching a generated short name.
The initial assertion expected the browser host's normalized undefined
key. The renderer sends an empty string, which the host normalizes.

Local Linux VSIX 0.1.161 passed 559 checks each on ARM64 and x64 under
user emulation. Neither suite skipped any tests. The Darwin package was
built without changing the user's VS Code installation.

| Target | Local VSIX SHA-256 |
| --- | --- |
| darwin-arm64 | e311319518f475af0d3646dc574b1af464c45313a53297a693124216fe618808 |
| linux-arm64 | 63824a803d44c5bb5ae349fda6c27c9687ffe6cf8e3d21917b64725e21f74578 |
| linux-x64 | 2ae4d29818d8b617e8eabeea1caab68de2016539b3cc68f803d5bdc798b0e237 |

## Provider request identification and narrow-screen review

The Mac discovery recheck (models1117) received one HTTP 504 after
30,066 ms. Only the saved model remained visible. This does not rule
out other models. The earlier [Vue failure](20261220-platform-gates.md#latest-vue-availability-check)
was HTTP 503 during inference.

Open that session, select **Review failure**, then expand **Recorded
provider diagnostics**. The provider request ID must match the final
HTTP receipt. Only a correctly sequenced and timed failed attempt can
contribute an ID. A new attempt or a replacement header discards the old
value. Worker diagnostic and failure payloads cannot supply the ID.
The shared renderer accepts the native transport's hexadecimal, req_
and UUID formats. It leaves the compact notice unchanged.

On the Mac, Edge 159.0.4402.72 first verified the saved response at
1,420 px. After reloading at 390 px the sidebar covered the review button.
Closing it and clicking the button reopened it over the diagnostic.
The browser now starts with the overlay closed on narrow screens.
Review keeps the failure in view. Approval still reveals Activity.
With the service restarted while idle, both widths showed the exact
journal ID with no horizontal overflow (668 and 216 px available,
respectively). No prompt was resubmitted.

For Linux ARM64, repeat the retry-time case of
`Tools/check-linux-web.zsh --contracts` with the current renderer and
layout. The local TLS peer supplies a fixed request ID, a private error
message and a 120-second Retry-After. In the first narrow run the harness
opened Metrics before clicking History, obscuring that control. The
harness now inspects History before opening Metrics. Edge on Mac verified
live and reloaded diagnostics, History and Metrics against the guest.
Session `36308855a40b8e9b6b4c0ea3dced00aa` recorded one inference call.
This controlled check does not establish live provider availability.

The first Mac suite invocation omitted the asset and runtime paths.
With the embedded xlang3 configuration above, all 1,264 browser and
editor tests passed with zero skipped (suites1121).

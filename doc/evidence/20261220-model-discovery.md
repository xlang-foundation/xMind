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

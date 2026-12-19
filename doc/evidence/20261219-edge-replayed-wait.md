# Activity on joining an in-flight request

Use the [Vue width session](20261219-vue-width.md), the same isolated
Mac ARM64 host and Default access in headless external Edge 159.0.4402.55.
Send in the original window, then open a fresh browser context on the
same local UI after at least 20 seconds without model output. Select the
same session and open Activity. Read the clock, data-stalled and animation
count from the activity header using getAnimations with subtree enabled.

> Verify that someone importing isBinaryString from @vue/shared can use both forms. Check the public exports and generated declarations, run the production build and summarize any remaining failures. No source changes.

Run `f44529ec148341bfa827487c848d68c6` showed 26 s elapsed, 25 s model
time and Last update 0s ago with one animation. The new context counted
replayed headers as fresh progress. Motion stopped only after another
15 s. Empty stream and document responses consumed 3223/42 and 2982/36
input/output tokens. Failure 129770 recorded no operations.

The new full-page regression failed before the change. With the change,
a current parent attempt with a valid start tracks time to first output
or a complete document. Replayed headers do not restart that wait.
Invalid timestamps use local observation. A tool delta or other model
output restores ordinary activity timing. No timer decides run outcome.

An intermediate browser route override observed a connection interruption.
Discard that measurement. Restart the idle private host with the actual
asset and compare the served layout.js SHA-256 to the working tree
`6ce7b2dce4d2147b79fa67f1f4a6476d3b039a81029f47fd814318f386ff8c50`.
Repeat the same prompt in run `87e863d7183143b090d4ecd783aff3fb`.
At 23 s a new Edge context showed Awaiting first output for 23s,
data-stalled true and zero animations. At 29 s elapsed the wait and
model clocks both showed 28 s.

## Reproduction

Use the existing UI assets, embedded runtime and ASGI fixture. The first
unconfigured invocation failed 109 cases including missing index.html.
With only assets set, 20 fixture cases still lacked runtime configuration.
All 346 passed in 20.16 s with the full environment.

```sh
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
node --test views/browser/tests/*.test.cjs
```

Independently import @vue/shared from packages/runtime-core with Node
--conditions=production --input-type=module. Resolution selected
shared.cjs.prod.js. Ten inputs (empty, false, 1, null, 0 and 100 as strings,
five ones, a zero with a newline, A and 0010) passed with width omitted
and with each of 1 through 5, 0, -1, 3.5, Infinity and the string 3.
The declaration included exactWidth?: number. These 110 checks used the
previously built package. They do not establish agent build execution.

The second run also failed with empty content at 129794 after 3312/47
and 3071/36 input/output tokens. Both attempts recorded zero operations.
The tracked Vue diff SHA-256 stayed
`d3c6c890b00129a33205f7a468f462ad3685b97a83e4cbcc6b4d0e350956f597`.
The first-output clock passed. The consumer turn remains unqualified.

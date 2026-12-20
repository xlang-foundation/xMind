# Last command during a model wait

On macOS arm64, run the browser tests with the embedded xlang3 fixture.
Here `sdk` is the fixed Mac SDK bin directory and `ui` contains the built
browser assets. The first invocation lacked assets (109 failures).
Providing only the assets left 20 fixture configuration failures.
The following invocation passed all 359 tests in 42.95 s.

```sh
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_ASSETS="$ui"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
node --test --test-concurrency=1 views/browser/tests/*.test.cjs
```

The new layout test covers reversed command completion delivery, a late
failing CTest report with exit zero, private arguments and output, collapsed
history, settlement and session change. The browser server cached its
startup assets. After an idle restart, the served layout.js matched the
source SHA-256 `380f2c2b0fcc399b0e02e134008963df11c097b206ccb260344cc71d01cb867c`.

## Live run

In external headless Edge, select the existing xlang3 session, Default
access and CantorServe gpt-oss-120b-4080x2. Open Activity after sending
this request and approve only the specified command in the project root.

> Run the entire CTest suite in our existing build using ctest --test-dir build --output-on-failure once. Report the counts, exit code and any failing tests. Do not edit files or run other commands.

Turn `28eb0707bab34d1bbcf132fec9ac255c` ran operation
`e3dcd89a86bf945b4e10b7251a6aee29`. Observations on December 20 UTC
were recorded at approximately one-second intervals.

- 00:10:51 — Activity showed ctest failed, exit 8, 15280 ms total while waiting for the model.
- 00:10:52 — The receipt supplied 14529 ms process time and 62 tests, 52 passed and 10 failed.
- 00:12:10 — A fresh Edge client recovered the same figures during response generation.
- 00:12:26 — The turn completed and the live caption cleared. The reply reported exit 8 and the failures. Another fresh client confirmed the caption remained hidden.

The [prior suite](20261219-verification-record.md) and current catalogue
from Tools/check-xlang3-ctest.mjs matched byte for byte, including all ten
failures. The checker returned 1. LastTest.log SHA-256 was
`8ea26a9f46544704ebb1b286b82a6ccfb12924b653feec15fc32e38af3e199ba`.
It included the [new regression marker](20261219-cli-secondary-edit.md)
once. The result was visible about 95 seconds before turn completion.
This change does not reduce provider latency.

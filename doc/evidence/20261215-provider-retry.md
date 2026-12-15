# Provider retry diagnostics on macOS ARM64

The rate-limit regression initially showed generic HTTP 429 even with an explicit rate_limit_exceeded code. The direct provider path now carries an absolute retry_at_ms value for HTTP 429 and 503. The UI displays the earliest local time rounded up to the next second. It suppresses the hint for insufficient_quota and preserves earlier operation outcomes. The hint schedules no new turn. No raw header or response body is copied into the diagnostic.

## Reproduce

From xMind with the existing Mac build and installed development dependencies, run these checks serially.

```sh
d=.agentflow/macos-web-capability
cmake --build "$d" --target agentflow_chat_provider_contract agentflow_repository_contract xmind -j 5
ctest --test-dir "$d" --output-on-failure -R '^(native_chat_provider_contract|xlang_repository_contract)$' --repeat until-fail:3
XMIND_BROWSER_TEST_ASSETS="$PWD/$d/ui" node --test extensions/vscode/tests/renderer.test.js views/browser/tests/classic-script.test.cjs views/browser/tests/connection.test.cjs
clang++ -std=c++20 -fsyntax-only -INative/include -INative/third_party -I../xlang3/sdk Native/src/agent_worker_model_host.cpp
node --check Native/tests/agent_worker_coding_server_contract.mjs
```

The independent loopback chat peer returned a 60-second delay and an IMF-fixdate. It also supplied duplicate, malformed, overflowing, impossible-date and unrelated-status hints. The native test checks the timestamp, absence of completion and exact request sequence. The repository regression and chat contract each passed three consecutive runs. The repository regression does not exercise Windows worker dispatch.

The first renderer check failed as expected in retry-hint-render-red.log. The first broader run lacked the generated HTML at the default location. The corrected run used the existing UI assets. All 235 tests passed with direct and worker replay, rejection of invalid timestamps, and clearing diagnostics on new dispatch. A separate staged renderer run passed 163 overlapping tests using the staged renderer, webview, patch review and test sources with local dependencies. The worker host and Windows fixture passed syntax checks only.

## Build and live checks

Working tree build, including existing changes. Local before and after inventory hashes matched. The build retained duplicate library warnings.

| Scope | SHA-256 |
| --- | --- |
| retry-hint-build3 native sources, SDK, runtime and tools | 09759249e64360538fff7e182fec8dc47dfb63020cf91a62fa00a56a33029b1d |
| retry-hint-ctest2 including native binaries, libraries and runtime files | a19b40b10ddb675a57507899205fcc329548a6e736402368141499e1815f607e |
| retry-hint-ui3 client sources, assets and dependencies before deployment | c626a8ff1fb262d8b60534a3d195cf4dd1c1e140d30dd0c369f92dc3fe363b60 |
| xmind | 6d5358e526820cf1c8b75352cfb40724db9d6799ba916cfbfb02802f102839f9 |
| served chat.js | 16510ecdc86b652c0d381e02315bb2f878057887a636901d13149d1b8fe348bd |

Edge stopped the owned cinema service in e18bc54b5d3e4012844e13544dddc477. With 18 sessions idle, the primary backend restarted. The same conversation restored CantorServe, Default access and the previous C++ results and usage. After review of the exact Node invocation, 2faef231102c4d9a8bcf2c3fa32038d9 restarted the site. Edge rendered 1,593 entries. The served dataset and chat script matched disk byte for byte.

The fault responses were controlled. No live provider quota was consumed to induce a failure. Live Edge verification covered restoration and command approval only. Windows WinHTTP, full worker integration, Linux and legacy HTTP date formats remain unverified. The parser accepts decimal seconds through 2147483647 and IMF-fixdate.

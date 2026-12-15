# Browser transport and editor tests on macOS arm64

The [earlier run](20261215-request-failure-metrics.md#installed-vs-code-sidebar) could not start 18 cases. CMake built the embedded ASGI helper only on Windows. The target now links xlang3 and threads on all three platforms. Windows keeps its socket library and DLL copy. Both fixture paths load the repository's web adapter with the supplied packages, modules and standard library.

## Reproduction

Use a configured root CMake build with BUILD_TESTING enabled, the matching xlang3 SDK, installed editor dependencies and an existing portable runtime containing modules, stdlib and packages. Use an existing browser asset directory for the same workspace. These were the local paths in the reused Ninja build.

```sh
build="$PWD/.agentflow/macos-web-capability"
cmake --build "$build" --target xmind_browser_asgi_fixture -j 2
export XMIND_BROWSER_TEST_RUNTIME="$build/Portable xMind"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_ASSETS="$build/ui"
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

Use XMIND_BROWSER_TEST_PACKAGES to override the runtime's packages path. Set the host to the actual executable path for other CMake layouts. Credentials for the fixture are synthetic and local.

## Results

On macOS 26.7.3 with CMake 4.4.4 and Node 26.12.0, the server and planning files initially passed 37 tests. Two additional regressions exercise closing a failed spawn twice and cancelling before the owner credential arrives. The final combined run passed 883 of 883 tests in 48.29 seconds across 36 files, with zero skipped or cancelled. A separate process check found no remaining fixture host. The primary xMind process retained its original PID and listener.

The native helper used embedded xlang3 and a synthetic HTTP peer. The cases covered a blocked backend read while serving UI assets, session renewal after restart, workspace routing, stream handling and finite UTF-8 response lengths. The suite used the existing local assets, including an index differing from current page assembly by one blank line. It exercised working-tree files including pre-existing edits. It did not launch Edge, call CantorServe, qualify a packaged release or run on Windows or Linux.

| SHA-256 input or output | Digest |
| --- | --- |
| Native helper | `4268831b5076ab23e140c5fd2cf7e61b0512ef907e4dac46c7d1d528519b7b09` |
| Final test inputs, identical before and after | `9278d29ef1a6f48b1177c99dc4092a4a9290e171683b642205b3dc7da241196b` |
| Local asgi-164.log | `4c17edd7d85390902f35521b184ac5c635d61c0810c673c64718a033d863f5b0` |

The inventory covered Native, root CMakeLists.txt, browser and extension source files, xlang3 SDK and shared library, portable modules, standard library, packages and libraries, UI assets, extension dependencies, CMake, Ninja, Node, compiler and the fixture executable. The aggregate includes local paths.

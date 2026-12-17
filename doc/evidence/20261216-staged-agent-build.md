# Staged Mac build and CI inventory

On macOS 26.7.3 arm64, start from 09aef93f004dd622c2118ef18e3648717d9ae9c3. Use the isolated source mirror in the existing validation area. Preserve previous inputs and failed logs. Keep the installed runtime and the Vue project in place.

## Client source

The npm lookup for a Node 22 runtime returned ETARGET. Used the official node-v22.24.0-darwin-arm64.tar.gz after checking the vendor SHA-256 list. Node executable SHA-256 was 4f84c06153e97c218e58201e9730761b0b7490aabc7eb176b3c358eca045ea92. The extension package lock was 12f6b931731593c61e3512fc78ef0000184cc64620d0db8490a1061656269011.

1. Export extensions/vscode, views/browser and the inventory helpers from Git. Install with npm ci --prefix extensions/vscode --ignore-scripts --no-audit --no-fund and build assets with node views/browser/build.mjs ui.
2. Use viewSuites with the 76 tracked paths. Set XMIND_BROWSER_TEST_ASSETS to the absolute generated ui path. Run each list serially with node --test --test-concurrency=1 --test-reporter=tap from the extension directory and repository root respectively. Evaluate the receipts with testSummary and suitePassed.
3. Trial 1485 passed every test but rejected both summaries against stale 698 and 248 requirements. Trial 1486 changed only the inventory and its negative check for larger totals. Both inventory tests passed. All 724 extension and 254 browser tests passed, with zero failed, skipped, cancelled or todo. The 15,165 input checks matched before and after. This was a local serial run, not the hosted workflow.

## Native source

Trial 1487 excluded 10 untracked native files and replaced 16 locally modified inputs in the build mirror with Git versions. Verified 2,911 file blobs including native and view source and checked the native file list. The unified executable failed to compile at posix_agent.cpp line 637 because evidence_retry was defined only by the local browser integration. The staged plan-offer predicate now depends only on the tracked repair and correction state. The local browser retry condition remains in the working tree.

Trial 1488 verified the staged blob set and used the existing incremental Ninja build with the fixed 20261125 arm64 xlang3 runtime. Build xmind, xmind_server, xmind_cli, xmind_posix_commands_contract, xmind_requested_source_contract, agentflow_chat_provider_contract and agentflow_model_stream_contract serially. All 13 selected CTest checks passed in 49.33 seconds, covering requested source, application CLI, POSIX commands, five removal crash cases, edit replay, chat provider, stream protocol, CLI output and HTTP CLI. Native source and dependency manifest SHA-256 was 84f24b4a7ed9c9c5a97c2cfb970dc9c65ed0363c717c261ad1eb916e322f7ed9 and matched after testing. Executable digests were rechecked.

Trial 1489 compiled the POSIX agent and ran requested_source_contract with the new workflow commands locally, changing only output locations. The YAML and command block matched. Clang issued 65 warnings. Trial 1490 built xmind_browser_asgi_fixture, ran Native/tests/posix_session_model.mjs against the staged executable and generated assets, then ran both excluded browser files planning-routes.test.cjs and server.test.cjs using the embedded xlang3 host. Persistence, isolation, conflict, reset and redaction checks passed, as did all 39 transport tests. The 28,766 input hashes matched.

The staged executable SHA-256 was 0cc6a8eaeae031fa5a25f9e7a0e838ec82804fbbf98796062926cdac69422f63. The running development executable remained d0e8c030a900174daa66aa8bff6cfc14c06a0f8c120f004f639b62314919837f and retained its original served renderer. The staged build lacks the local browser feature set. No package, clean build directory, Linux or Windows execution, live provider turn or full release pass is claimed by these checks.

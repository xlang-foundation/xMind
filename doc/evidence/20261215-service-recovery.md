# Background server ownership after a Mac backend crash

A completed chat turn can leave a development server running. The previous recovery code missed those operations. In service-restart-1 the restarted backend reported an old command as executing even though it no longer owned the process. Recovery now records an uncertain operation and marks any unfinished output capture incomplete. The original turn keeps its terminal state. An operation belonging to a running turn becomes uncertain before that turn fails.

## Repeat with the existing benchmark

Use the existing configured build, the [relocated runtime modules](20261215-macos-package.md) and a Node installation available to the native command resolver. The [fixture](../../Tools/check-approval-restart.mjs) uses disposable state in the build directory and the local server command with an offline profile. The two execution modes approve only their own generated Node listener. It binds a random loopback port, returns a per-test marker and PID on a separate probe path and exits after ten seconds. The default mode leaves the initial proposal pending.

```sh
set -eu
root="$PWD"
d="$root/.agentflow/macos-web-capability"
cmake --build "$d" --target xmind agentflow_repository_contract -j 4
ctest --test-dir "$d" -R '^xlang_repository_contract$' --output-on-failure
node --test views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js
node views/browser/build.mjs "$d/ui"
cd "$d"
check_service() {
  node "$root/Tools/check-approval-restart.mjs" "$d/Native/xmind" "$d/Portable xMind" "$d/ui" "$d/vue-benchmark" "$@"
}
check_service --executing
check_service --completed
check_service
```

For the Edge check append `--hold` after `--completed`. Open the printed URL, select Activity, expand Run details, choose the completed turn, then expand Tools and changes. Close the tab and press Enter in the terminal.

## Mac arm64 results

* service-restart-5 interrupted a running turn. The journal recorded one executing event, one uncertain event and one failed turn. service-restart-6 interrupted a service after the turn completed. The journal recorded one uncertain event after completion. CLI watch ends at the terminal event. Query operations for the current service state.
* Both tests observed the same live listener after the backend died. A new request on the occupied port failed before creating an operation. Once the listener exited, another backend restart preserved the exact event history. service-restart-7 passed the pending-approval checks. All three before and after inventory hashes were `60dd653a9ac95788c80d5f52df18f0621a499125600739a32e93f6cd1a713639`.
* Edge showed the retry failure on port 55966 and the original completed answer. Operation `34652f05f526d4d638baf52295756186` showed uncertain, its requested address and the warning about lost control. The warning avoids claiming the workspace is quarantined for a service with its own resource.
* The repository contract and 190 renderer and layout tests passed. The configured Mac build did not include the dynamic plan repository target requested in service-build-1. service-build-2 built the available targets with warnings. Tested executable SHA-256 was `2249ac170d0babd58af447be9699a9dfc0a0c1ab49e0a4a5fdec516285dc6b4c`. The build included pending local changes.

The fixture checks persistent development servers on macOS. It does not establish recovery of arbitrary foreground commands, automatic service reattachment, or behavior on Windows and Linux. No previously running service was adopted or terminated. The main UI was left running on its existing build.

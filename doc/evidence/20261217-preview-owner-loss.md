# Development server cleanup after backend loss

The [previous Mac restart](20261217-undo-receipts.md#no-tools-policy-regression-on-macos)
left a Node listener on port 5173. In the old launch path, only foreground
commands joined a guard process group. A managed preview got its own
group with no listener for backend loss. Commit 9805823a starts the
guard before dispatch for both. The server continues between turns,
and the guard acts on its own group if the control socket closes.

## Native reproduction on Apple Silicon

Use the configured POSIX build with the xlang3 runtime and CTest enabled.

```sh
cmake --build "$build" --target xmind xmind_posix_commands_contract -j 4
ctest --test-dir "$build" -R '^native_posix_(server_)?owner_loss_contract$' --repeat until-fail:5 --output-on-failure
ctest --test-dir "$build" -R '^(native_(posix_commands|requested_source|web_stream|web_request_queue|permission_grants|application_cli|chat_provider)|model_request)_contract$' --output-on-failure
```

The new case starts an approved HTTP server with a child sharing the
listener. It waits for readiness and records completion before sending
SIGKILL to its fixture backend. It requires the server PID, descendant
and group to disappear, rebinds the port and reopens the journal. The
completed run stays completed and its operation becomes uncertain.
The fixture has an independent 12-second alarm for failure cleanup.

Before the fix CTest failed in 4.97s with "managed process survived owner
loss". After the fix the focused test passed in 1.73s. Both crash tests
passed five consecutive iterations each in 12.55s. The eight related
suites passed in 54.29s. Existing compiler and duplicate-library warnings
remain. The deployed executable SHA-256 was
`5f3f2bb2302f7fbca59a1c0ca0e1551ab79f8500e94531dfab665a73933dd605`.

## External Edge, same vue-benchmark workspace

In Default mode, session `4359707cf1123cf6be73a58f3239e8af`, stop the
old preview using /server stop 5173 before installing the new build.
Start it through the WebUI and review this exact command.

```text
/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173
```

Edge showed HTTP 200. The served bytes matched cinema/index.html.
The idle backend (15263) owned both guard 15331 and Node 15332 in
process group 15331. The sole executing operation was
`ab1e9c541879870a8aeb7bcd7d1870a1`. Remove the isolated launchd job
without first stopping this preview. Inspect the process table and
listener, then test binding the loopback port before starting the job again.

An initial signal-zero timing probe got EPERM during teardown. Exact
latency is unknown. A separate process table check found neither the
backend nor members of the old group. lsof showed no listener. A TCP
socket successfully bound 127.0.0.1:5173 without an HTTP probe.
After reopening the backend, run `66d1868ac9c640c881de1dc580e09a5a`
was completed and the operation recorded server_restart and uncertain.
Edge showed the old HTTP response in history alongside the uncertain
command. It took a new reviewed start to launch the replacement.

Replacement run `7a26eadf2bc946f5a8769120c6205243`, operation
`14d1700585dd023c7f3bf66fb12ba8da`, returned HTTP 200 on the same port.
The served index matched again. The new backend owned a separate guard
and Node in the same group. This covers same-group descendants on macOS.
Processes that deliberately detach, Linux runtime behavior and Windows
job cleanup require separate evidence.

## Identifying a historical HTTP result

In Edge, select the interrupted run above in the history picker. Once
its operations load, the recorded action header warns that the server
status is unknown after restart. The saved HTTP 200 remains in history.
Select the replacement run. The warning clears and the command shows
still executing. No command or model request is needed to inspect either.
The warning depends on the selected run's uncertain persistent background
development-server receipt with reason server_restart. It does not poll
the URL or infer liveness from the transcript.

Both renderer ordering cases initially failed to show the warning.
After the fix 917 tests passed with no skips.

```sh
XMIND_BROWSER_TEST_ASSETS=.agentflow/macos-web-capability/ui node --test extensions/vscode/tests/*.test.js views/browser/tests/connection.test.cjs views/browser/tests/layout.test.cjs
```

The served chat.js SHA-256 was
`0da53cf77f422d904bb276a278a96c54623c5ce86119907f9d822577cd53beee`.
The installed editor package predates this renderer change.

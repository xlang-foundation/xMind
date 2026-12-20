# Linux command recovery and application CLI on Linux and macOS

On 2026-12-19 Pacific the Linux ARM64 journal run passed five
contracts. The web runner passed its Edge check and eleven additional
cold boots. The Mac application CLI passed with the web transport
enabled and the Mac HTTP/CLI contract passed again after the harness
correction. These are integration checks with controlled inputs.

## Findings

- The Linux application CLI got ECONNREFUSED immediately after the
  native launcher published the browser URL. The embedded transport
  bound the socket in prepare but left listen to Uvicorn. Calling
  listen before returning the port lets clients connect while the app
  initializes. The same direct fetch passed without retries on Linux
  and Mac. The pre-fix log is combo1797730862.application_cli.serial.
- The console queue test wrote /exit after an unconfirmed receipt,
  racing the CLI's intentional failure exit. Linux reported EPIPE in
  cli_chat_queue.mjs. The fixture now stops writing on this terminal
  receipt. It still checks the nonzero exit, intact draft, warning,
  lookup and submission counts. See journal-20261220T014347Z-41528.serial.
- The initial guest placed the command executable outside the test
  workspace, breaking its relative path check. The fixture now links
  the same binary inside the disposable workspace. PID 1 also reaps
  orphaned descendants. A later 768 MiB boot failed to unpack the
  expanded image. The driver now gives these boots 1280 MiB and web
  boots 1792 MiB. The runner rejects unpack errors.
- Real foreground and server owner loss checks observed child cleanup,
  port release for the server and preserved uncertainty in the journal.
  Removal recovery covered before, rollback, collision, modified and
  missing scenarios. Separate boots verified edit replay and session
  model persistence, conflicts, reset and isolation. The optional
  external Ninja process-tree case was not supplied in this guest.
- The unified CLI exercised an immediate UI request, authentication,
  restart, queue recovery, watch resume, two callers sharing SQLite,
  approvals and usage. Ajv validated emitted records. The test uses
  its own simulated provider events for replay.

## Reproduction

Use the [web runner setup](20261219-linux-mac-edge.md#reproduce), the
current native test scripts and the installed VS Code extension
dependencies. Regenerate the journal image first to include the new
PID 1 and VM driver. Append `--contracts` to the check-linux-web.zsh
command. Run the equivalent Mac check from the validation directory
with absolute paths to the source, existing Vue workspace and SDK.

```zsh
node "$root/Native/tests/application_cli_contract.mjs" "$build/Native/xmind" \
  "$sdk/modules" "$sdk/lib/python3.14" "$out/ui" "$out/vue-benchmark" \
  "$sdk/lib/worldsense-site-packages" "$root/extensions/vscode/node_modules/ajv" \
  "$root/views/browser"
ctest --test-dir "$build" -R '^native_http_cli_contract$' --output-on-failure
```

Receipts under the existing benchmark directory are journal-20261220T014421Z-41916,
edge-20261220T014438Z-42273, mac767.log and chat772.log. The Mac executable
and Linux native sources use the same incremental mirror described in the
web runner setup. The browser transport and CLI test scripts use the
current tree. No installed release was replaced.

| Artifact | SHA-256 |
| --- | --- |
| Linux extended image | `d1490347f5b8cb0a0d9f1aa755601bc233da6e7fd99090c74d27846f6469c411` |
| Mac application CLI log | `428fc8adc2f3e236f3f9d0005c325b5affc7bf8d4f2ecb898c9817d902cfe30d` |

# Terminal action failures in an embedding app

## Regression

The human console described an empty final reply, but the application
event stream lost the terminal action code. In the disk-backed reconnect
test the expected `output_limit` was undefined. The test disconnected
after the retry record at sequence 4, reopened the host database and
resumed from that cursor. The first request correctly retained its own
error. The second request lost the distinction between truncation and
an empty reply.

The updated server and CLI both filter the two optional fields. The
external application example associates the failure with the adjacent
finished request. When a rejected attempt ID is present it must match.
The first attempt keeps its separate retry reason. The disk tests
check a single submission, no operation or tool events, identical
offline usage after reopening, and rejection of unknown provider text.

Run from the configured Mac checkout with the current watch schema,
application client and store.

```sh
ctest --test-dir "$BUILD" -R '^native_(application_cli|posix_commands|http_cli|cli_output|session_inbox|web_request_queue)_contract$' --output-on-failure
```

All six passed in 61.70s. The prior failure remains a separate attempt.

## Live replay

macOS 26.7.3 arm64, external Edge, existing Vue benchmark, Default access.
Development executable SHA-256
741f2fc71f9c5040cb51115c5b85d778b9f2f553403c621749ef513406e82e1e.
Use the [original CantorServe run](20261218-denied-edit-recovery.md)
and [previous CLI](20261218-cli-provider-diagnostics.md). The server
backup passed quick_check. Restart and all three attachments preserved
1,998 runs, 8,534 messages, 118,289 events and 1,163 operations. The
model start count stayed at 1,801 after the local preview was restored.

For each attachment create an independent in-memory host database.
Use the example in [the CLI guide](../native-interactive-cli.md) with
the current draft-07 watch validator and `applicationStore.attach`.
The request and run IDs are both `abde8064976342fc9a459a05eb9a8d52`.
Use session `256dc3b6d0ce8e51036b5ccd8519c38b`. Each observer returned
code 1 for the saved failed run.

| Executable | Diagnostics | Final payload |
| --- | --- | --- |
| Previous | Enabled | Failed state and provider_incomplete_action reason |
| Updated | Disabled | Failed state only |
| Updated | Enabled | Same state and reason plus action_error empty and content_state empty |

Reopen the host on the same database and call `resume({}, run_id)`.
It returned run.failed without a connection and usage remained identical.
The validator rejected substitutions of invalid_edit or provider_timeout
while retaining the empty content label, and rejected an arbitrary label.

Edge Metrics showed the same two attempts after restart. The first
was retried after 33,088 ms with 1,962 input and 39 output tokens. The
second failed after 29,881 ms with 1,721 input and 41 output. Both
reported zero cached input. The app retained 3,683 input, 80 output
and 3,763 total tokens. No new inference or benchmark edits were made.

## Cross-compilation

Zig 0.15.2 reported FileNotFound at 1:1 for the syntax-only invocation
on both translation units. Compiling actual objects instead succeeded
for all six combinations. Use the isolated native build sources with
the project SDK include path and the following command for each pair.

```sh
for target in x86_64-windows-gnu x86_64-linux-gnu.2.35 aarch64-linux-gnu.2.35
do
  for unit in apps/cli_main src/http_server
  do
    base="$OUT/$target-${unit##*/}"
    zig c++ -target "$target" -std=c++20 -fexperimental-library -g0 \
      -INative/include -INative/third_party -INative/third_party/cpp-httplib \
      -I"$SDK" -DXMIND_UNIFIED_EXECUTABLE -MD -MF "$base.d" \
      -c "Native/$unit.cpp" -o "$base.o"
    llvm-readobj --file-headers "$base.o"
  done
done
```

LLVM reported COFF x86_64, ELF x86_64 and ELF aarch64 respectively.
Dependency files had no MacOSX SDK reference. These are compile checks.
Native linking, installation and execution remain unverified there.

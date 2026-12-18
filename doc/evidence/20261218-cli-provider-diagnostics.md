# CLI replay of an empty CantorServe response

macOS 26.7.3 arm64, existing Vue benchmark, external Edge, unified
development executable SHA-256
85e0f3c23b4de5f15ef19247a7692cd65806022712f06283695ff8d03d9317f0.
The [original run and prompts](20261218-denied-edit-recovery.md)
used CantorServe gpt-oss-120b-4080x2, Default access and a 1,800s run limit.
This check observes an existing failure. It does not resubmit the task.

## Reproduce

Use the authenticated local server's API port and the existing benchmark
workspace. With the local credential supplied by the launcher, run

```sh
XMIND_CLI_OUTPUT=human xmind --port "$PORT" --workspace "$WORKSPACE" watch abde8064976342fc9a459a05eb9a8d52
```

The command exited 1 for the recorded failed turn. The console identified
an empty first reply, the retry and a final empty string. It explained
that output tokens can count even when there is no usable content and
advised reviewing previous actions. In Edge open the double minus session
`256dc3b6d0ce8e51036b5ccd8519c38b`, select Metrics and expand turn 2.

| Request | Result | Input | Output | Cached | Call / idle limits | Edge duration |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| Stream | Empty, retried | 1962 | 39 | 0 | 480s / 60s | 33.09s |
| JSON | Empty, failed | 1721 | 41 | 0 | 300s / 300s | 29.88s |

The CLI usage rows and limits matched Edge. Neither attempt produced a
first token. The first output limit was 300s for streaming. The two
requests totalled 3,763 tokens including 80 output. This does not identify
why the provider sent empty text or establish a charge.

Backup quick_check passed. Before and after the server restart and again
after watch, counts were identical at 1,996 runs, 8,530 messages,
118,273 events and 1,162 operations. Model start count remained 1,801
even after restoring the preview. Edge reloaded the 1,593-entry page.

## Automated evidence

```sh
ctest --test-dir "$BUILD" -R '^native_(http_cli|cli_output|posix_commands|application_cli)_contract$' --output-on-failure
```

The new presentation fixture first failed because all empty replies
displayed the same generic incomplete-action message. The updated console
passed the HTTP CLI, CLI output and POSIX command contracts. Synthetic
cases cover empty content shapes, invalid proposals, truncation, stream
errors, private fields and terminal escapes. The presentation change
does not extend the application watch schema.

The first application contract run failed when the literal-controls peer
echoed request fields as a queue receipt. The CLI attempted a receipt
lookup. The corrected peer verifies the submitted workspace, authority
and revision, returns the saved row shape and checks that no extra lookup
occurs. After synchronizing the fixture, application helpers and schemas,
the application CLI contract passed in 32.40s.

Zig 0.15.2 compiled cli_main.cpp as an object for x86_64-windows-gnu,
x86_64-linux-gnu.2.35 and aarch64-linux-gnu.2.35. LLVM verified the COFF
and ELF architectures. No Windows or Linux runtime was exercised.

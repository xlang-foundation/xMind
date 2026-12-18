# Empty responses in the Mac C++ benchmark

## Outcome

The historical [Peakgap session](20261218-peakgap.md) contained 71
requests across 18 turns with CantorServe gpt-oss-120b-4080x2. External
Edge on macOS and a separate native CLI replay of the same saved history
agreed on 252,248 input, 16,849 output, zero cached and 269,097 total.
The 20 empty replies comprised 14 streams and six JSON documents.
Edge counted 13 retried and seven failed, with 2,529 output tokens
already included in the totals. No new model requests were made.

The parser recorded an empty string in every case. Missing, null and
whitespace-only responses are distinct. Neither this classification
nor a positive token count establishes why the final text was empty.
There is no provider-side evidence here to attribute it to a model,
gateway or server setting.

## Reproduce

With the original local history, open session
`a973b34bc73ee30bf847267694d50de0` in Edge, choose Metrics and expand
turn 15. The original format appears separately from the retry format.

| Request | Observed in Edge | Outcome |
| --- | --- | --- |
| 1 | Stream returned empty string | JSON retry |
| 2 | Directory listing | Tool result |
| 3 | JSON response returned empty string | Streaming retry |
| 4 | Stream returned empty string | Failed |

For the CLI check, use a private copy of the inactive pre-upgrade backup,
an ephemeral owner token, a fresh credential key file and a loopback
server on an ephemeral port. Bind the same benchmark workspace. Run
the following command with the owner's token supplied in the child
environment. Only the temporary copy was used by this CLI server.

```sh
"$XMIND" --port "$PORT" --workspace "$w" usage \
  a973b34bc73ee30bf847267694d50de0 --limits --timing --json
```

The response passed the [version 1 schema](../session-usage-v1.schema.json).
Flatten turns[].requests, filter action_error equal to empty and count
response_format. The CLI reports the original format and the retry
format separately. The UI adds the content description. The CLI
does not forward the content_state field. The isolated server was
stopped and its temporary database and lock removed.

## Build and regression checks

Native SHA-256
`7a2782cd8658f9b699c626093833f2b67a646150b8387c1f325cfc0ccda5a071`.
Shared chat.js SHA-256
`d5f19aeb79b7904865920ba3cb5fce06275f59308451a176472a85f090c3bf6a`.
The native service started at 03:46:47 PST. The backup passed quick_check.
Counts before and after restart remained 2,078 runs, 8,772 messages,
122,152 events and 1,226 operations. The preview was stopped through
the owner session and restored under approval
`1cf577e5b8267de8f34129753e0c8797`. Edge showed 1,593 cinema links.

```sh
ctest --test-dir "$build" --output-on-failure \
  -R '^(xlang_repository_contract|native_(requested_source|posix_commands|chat_provider|http_cli|cli_output|application_cli)_contract)$'
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test \
  extensions/vscode/tests/{client,extension-host,renderer}.test.js \
  views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

Seven native checks passed in 60.48 seconds. All 896 selected browser
and editor checks passed. Fixtures include duplicate and mismatched
markers, unknown values, missing details, all four content states,
unrelated retries and late failures. The history reader requires a
single matching marker inside the direct attempt with recorded limits
and an adjacent rejection. No raw provider text enters the new fields.
The installed VS Code client and other operating systems remain unverified.

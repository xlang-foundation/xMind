# MCP discovery and schema changes during review

## Isolating the editor warning

Used the [Mac installed client setup](20261219-command-followup.md)
with external VSIX 0.1.144 and the same isolated editor profile. On
the baseline xMind build, start the independent Node peer through the
[access test](../../Native/tests/mcp_access_cli_contract.mjs).

```sh
mkfifo -m 600 "$scratch/editor-534.pipe"
node Native/tests/mcp_access_cli_contract.mjs "$binary" "$sdk" "$assets" "$workspace" "$scratch" --editor "$scratch/editor-534.pipe"
```

Use the printed origin and one-use pipe with the installed extension
test bootstrap. Open Settings and click Check connection for release.
The CLI disables access while the peer holds the first tools/list.
The sidebar reported changed settings, showed Disabled and Enable,
disabled Use in chat and Check connection and omitted the stale tool.
Click Enable and Check connection again. The installed sidebar showed
“Check passed · MCP 2026-07-28 · tools” and “tool · save_release_note”.
The CLI confirmed restored access revision 3. Both processes exited 0.
No tool invocation was requested in this discovery exercise.

VS Code logged five policy-context-unavailable errors in
agentHostMain.js, getMcpInstallations. Repeat the isolated launch with
`--disable-extension=agentflow-local.agentflow` and no backend connection.
A control extension test verified that getExtension for that ID returned
no extension in 30 checks spaced 400 ms apart. The same five errors
appeared. This warning reproduces in the editor without xMind. No editor
policy was modified to suppress it.

## Silent schema change

Test with the independent [stdio peer](../../Native/tests/posix_mcp_dispatch_peer.mjs)
and [dispatch contract](../../Native/tests/posix_mcp_dispatch_contract.cpp).
The silent-schema peer advertises tools without listChanged. After the
initial listing it reduces body.maxLength from 32 to 24. The approved
body `record` satisfies both schemas. Only comparing the tool definitions
can detect the difference before dispatch.

On the prior implementation the test failed with an output quarantine
error. The peer's unexpected-dispatch branch had already accepted
tools/call. The shared registry now refreshes the selected tool over
the same client, including pagination and duplicate checks, even without
notification support. It compares description, input and output schemas
and annotations before sending arguments. The original stdio notification
flag is checked before and during refresh. This adds read-only list
requests to servers that previously skipped verification. A peer can
still change after the check, since listing and dispatch are separate.

```sh
ctest --test-dir "$build" -R '^native_posix_mcp_dispatch_contract$' --output-on-failure
ctest --test-dir "$build" --output-on-failure
node Native/tests/mcp_access_cli_contract.mjs "$binary" "$sdk" "$assets" "$workspace" "$scratch"
```

On Apple silicon with isolated xMind SHA-256
`5afdf856fb48564905319db44e79446d8a4dbbf5609f31feb5133cceb907980e`,
the silent change now leaves only the initial fixture line, records
`mcp_catalogue_changed_before_dispatch` and rejects stale registry reuse.
The stable paginated peer still performs one approved write. All 58
native checks passed in 102.63 s. The CLI access test passed including
persisted denial, rediscovery and a delayed editor controller reply.
After idle restart Edge recovered the previous 13 turns and 79,071 tokens.

A manual Node peer check exercised the legacy dynamic-plan fixture
with two independent launches. The second listed, rechecked, called
once and wrote the exact expected bytes. The full dynamic-plan engine,
authenticated HTTP, Windows and Linux still require verification.

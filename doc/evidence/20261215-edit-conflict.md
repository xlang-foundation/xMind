# R3 and R5 · Concurrent changes to a reviewed file on macOS

An approval checks the file against its proposed before-image. The POSIX
direct agent also checks the version it observed earlier in this run before
preparing that proposal. It retains workspace, relative path, file identity,
size and a whole-file digest even for a paged read. A second read in the
same batch cannot silently replace an earlier observation used to generate
the batch. A successful write updates the saved version. The check uses
local snapshots and accepts no digest from the model.

A stale proposal or an edit target busy during approval stops the turn with
`file_version_conflict`. The failed attempt remains in history. The agent
skips later actions in that response. Already completed actions stand.
An uncertain write is handled separately. This guard covers observed paths
in the current direct-agent run. It does not require a read for every edit,
track versions across runs, or guarantee atomicity against arbitrary writers
during an in-place system call. Windows uses its own execution path.

## Live CantorServe test

Run [the test client](../../Tools/check-edit-conflict.mjs) once in an idle
benchmark session with Default access, the authenticated native API port,
an absolute Ajv path and the current schema. This uses live model capacity.

```sh
node Tools/check-edit-conflict.mjs "$XMIND" "$PORT" "$ROOT" "$SESSION" "$AJV"
```

The test creates one uniquely named C++ file with exclusive creation inside
the existing workspace. After the first read it changes revision one to
revision two in a comment without changing the size. The return statement
still matches. It never approves an edit. After verifying the expected
failure and concurrent bytes it removes only the owned fixture. A failed
assertion leaves the file available for inspection.

On the Mac, session `3d0573ef8d9175829290c10f45999d73` used the existing
vue-benchmark and CantorServe gpt-oss-120b-4080x2. Run
`app_d8cba4288617cf889afaac84b06b32f8235db566d782deba85573af3b5bb0dfc`
read race_e66ead9c8f.cpp at 42009–42010. The single request reported
4,595 input, 56 output and zero cached tokens. The edit failed at
42057–42058, the tool turn was recorded at 42059, and 42060 ended the run
with the expected conflict. There were zero operation rows and no second
request. The client verified the concurrent comment and original return
value before removing the fixture.

Replaying `watch RUN --after 42010 --jsonl` returned 50 schema-valid rows
and exit 1. With `--diagnostics`, the same cursor returned the same count
and exit status plus the specific diagnostic. No new run was submitted.

## Automated checks

Run `ctest --test-dir "$BUILD" -R '^native_posix_commands_contract$' --output-on-failure`.
The [contract](../../Native/tests/posix_commands_contract.cpp) covers equal-size
changes, a second read in the same response, a fresh proposal after a reread,
a concurrent writer while awaiting approval, and a newly approved edit
preserving the user's line. The stale approval recorded a failed operation
with reason `stale_edit_precondition`.

Seven native contracts, the application CLI suite with Ajv and the
[combined editor and browser suites](20261215-installed-editor-selection.md)
passed on the integrated Mac tree with pre-existing changes. The latter
passed 906 tests with no skips. Logs are refactor-402.log and layout-403.log
under .agentflow/macos-web-capability. The staged agent also passed Clang
syntax checking with warnings. The local binary SHA-256 was
`35afffbbb9985f06fc7b536b2f1c8dc9fe3c3c7c8e843a347308c907d0e05f32`.
The local service and Cinema preview were restarted and checked. The
renderer message was tested in the DOM fixture. The screen lock prevented
a visual check of this failure in Edge or the installed editor.

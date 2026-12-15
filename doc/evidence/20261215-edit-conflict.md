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

## Alternate spellings of an observed file

POSIX edit planning checks the relative filesystem path and also looks for
the same workspace and file identity under other names. This catches an
in-place change through a case alias on a case-insensitive Mac. Distinct
files whose names differ only in case remain independent. Replacing a file
at an observed path invalidates that path. The original identity check missed
replacements reached through a previously unseen spelling. The follow-up
check below covers save-by-rename. The approval-time check still applies.

The native contract exercises a real alternate spelling when the volume
supports it, plus synthetic same-identity and distinct-identity cases on
every POSIX host. On this Mac, seven native contracts and the application
CLI suite with schema validation passed in refactor-406.log. The staged
agent passed syntax checking with warnings. The integrated binary SHA-256
was `f8183ac83a78a36d86ee10b00276d09e80317367a7372d5962dccd73b813bc2e`.

For a live case test append `--case-alias` to the command above on a
case-insensitive volume. Verify the two tool.started paths separately in
the backend journal. The CLI omits filenames from these receipts, so a
conflict alone cannot prove the model used a different spelling.

The first live alias run
`app_253c6d5108ca2fbf6e798d52ef4af54c7618ff34806d8c9e09616137b6cb9522`
read `race_21aca2e137.cpp` at 42109 and attempted to edit
`Race_21aca2e137.cpp` at 42157. The backend stopped with
`file_version_conflict` at 42160. The test failed its one-request assertion.
The original prompt included “Do not read again”, which suppressed the
initial automatic read. The model requested that read itself, then proposed
the edit in a second request. A separate check confirmed both request
records, no operation events and the exact concurrent contents before
removing the fixture. The revised prompt keeps the one-request assertion.

The revised run
`app_58e0e67ba9ccd8d4bec66318ca8b1ea84cdbde553f45c794c4474ed4fccab70e`
passed with one CantorServe request. The journal showed a read of
`race_4d4b3fc4a8.cpp` at 42163 and an edit of `Race_4d4b3fc4a8.cpp`
at 42214. The run stopped at 42217 with `file_version_conflict`. The CLI
client verified the concurrent bytes, zero approval events and no duplicate
actions before removing the fixture. Both runs used the parent application
CLI in the existing benchmark session. The Mac screen was locked.

## Save-by-rename and missing targets

When neither the name nor identity matches an observation in a batch,
edit planning checks whether an earlier name resolves to the proposed file
today. It walks directories from the workspace descriptor and checks the
last component with `fstatat` without following links. This costs at most
one lookup per observed path per batch plus the directory walks. A pending
read of the replacement cannot clear a conflict in the earlier batch.

A deleted, inaccessible or unreadable target at an observed path now
stops planning with the same conflict reason. Unrelated paths whose parent
has disappeared are skipped. Unexpected lookup errors stop planning.
These checks assume that an earlier name still resolves to the replacement
for alias detection. They cannot associate two unrelated names and inodes
after an arbitrary move. A stale spelling can require an explicit reread
of that spelling.

The native contract holds the old inode under a temporary name, checks
deletion, recreates the same bytes, and verifies rejection both before and
after a pending read. A subsequent response can propose a fresh edit.
Separate cases cover a parent that became a file and a directory component
that exceeds the filesystem length limit.

On this Mac the seven native contracts and the application CLI suite passed
with schema validation in refactor-412.log. The deployed integrated binary
had SHA-256 `8daa08a49be5962b17390e1d82877b7f24a8c320d1672acaefa19648b827e59f`.
The service and Cinema preview both passed the restart checks.

Append `--replace-alias` to the live test command on case-insensitive
storage. The client saves the concurrent change to a second exclusive file,
checks its distinct identity, and renames it over the owned fixture.
Run `app_3811db5bb584965447932af01a90788a770fc4b438151f8e6e66811d9cdc62b1`
read `race_ece7a3c936.cpp` at 42236–42237. The one CantorServe request
reported 5,390 input, 94 output and zero cached tokens at 42280. The attempted
edit of `Race_ece7a3c936.cpp` at 42284 failed at 42285. Event 42287 reported
`file_version_conflict`. The test verified the replacement identity and
bytes, zero approvals and no repeated actions before removing the fixture.
This was a parent CLI run. Edge remained unavailable while the Mac was locked.

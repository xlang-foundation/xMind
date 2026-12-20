# Parent application recovery after provider setup

December 20 UTC. The Mac used the existing Vue benchmark. Linux ran in
a diskless ARM64 VM with kernel 6.12.115-0-virt. Both ran the native
executable against a fresh isolated database. No provider inference
was required for the setup tests.

## Reproduce

1. Run Native/tests/posix_session_model.mjs with the binary, modules,
   stdlib, UI, workspace, packages and browser module directory. Use Node
   with node:sqlite and install the extension validator dependencies.
   Leave the optional secondary root off for the host recovery check.
   Supply it separately for workspace isolation on Mac.
2. Run Native/tests/application_cli_contract.mjs with the same arguments,
   inserting the Ajv module directory before the browser module directory.
   The HTTP fixture injects rejection, concurrency and lost replies.
3. For Linux use the session_model and application_cli scenarios in
   Tools/check-linux-web.zsh with --contracts. The incremental run used
   the existing CLI image, relinked HTTP and CLI objects, current tests,
   application client and store, schemas and validator modules.

## Observations

The first real host test failed with “Required CLI protocol unavailable”.
Discovery omitted exec until a model was selected. The new health feature
distinguishes that state while preserving watch-only discovery.

Both platforms passed the updated cases. The test closed and reopened the
host SQLite connection between steps. A premature retry preserved the
rejection. Selecting a provider and reopening the saved request created
zero sessions. Explicit retry of local /server help produced exactly one
session and one completed run. A further offline resume read the terminal
checkpoint. The separate HTTP fixture switched from missing selection to
a locked key. Two competing retries after repair produced one submission.
A response with two code fields granted no retry. Existing capacity,
watch, cancellation, approval and lost-receipt checks passed.

| Artifact | SHA-256 |
| --- | --- |
| Mac ARM64 | 7c2f31554f6e334ecc690f979791df258905dc3a84fa4490e28e67c959428271 |
| Linux ARM64 | 5f3ef09e137c7d51b0fdb4666100b238621d934bac0980c225ea8fe122fd9208 |
| Linux cli1002 initramfs | 8bba20f69779acc44f3c13588de6630fd9e88e31c409733333506910088363b2 |

## Mac benchmark

The updated service restarted while idle on the same UI port. Counts before
and after matched for sessions, runs, operations and events. Vue had
208, 2474, 1402 and 137875. The secondary workspace had 3, 96, 35 and 16606.

After restart, headless Microsoft Edge 159.0.4402.72 opened a new Vue
session via the workspace toolbar and sent a read-only tsconfig question
with Default permissions. Session `be05c31ca64ad67578ffe943f9f9c99a`,
run `5ebf982e2ead4c0488c1adc7c69e0bc8`. Edge showed HTTP 503.
The native journal recorded one model call, model.http_response 503,
run.failed with provider_http_error and zero operations. This admitted
turn remains a failed live CantorServe check. Setup recovery does not
replay it.

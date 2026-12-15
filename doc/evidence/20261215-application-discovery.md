# Application discovery and subscription identities on Apple Silicon

## Verification

Run the [application CLI suite](20261215-mac-approved-commands.md) against
the unified executable with AJV enabled. Compare unscoped discovery with
discovery scoped to the benchmark and a different existing directory.

```sh
xmind --port "$PORT" capabilities --json
xmind --port "$PORT" --workspace "$DIR" capabilities --json
xmind --port "$PORT" --workspace "$OTHER_DIR" capabilities --json
```

The first response omitted workspace identity. The second returned the
verified benchmark identity and revision 1. The third returned no JSON.
An initial build rejected a mismatched directory with the generic exit 1.
The final build returned 3. The headless restart fixture checks scoped
discovery across authority rotation and excludes the authority ID.

With diagnostics enabled, the union of 26 public kinds and three additional
diagnostic kinds matched [the schema](../watch-v1.schema.json) including
the generic progress record. Page size was 32 and the maximum cursor was
9007199254740991. A first manual test supplied unified syntax to the legacy
standalone executable and received Invalid port. With its positional port
argument, the rebuilt standalone executable matched unified discovery.
Only the unified executable was deployed.

## Subscription IDs

The compiler flagged multi-character constants in the A2A handler. On this
build they narrowed to ASCII 48, so a valid task ID containing a zero
failed. The [local peer](../../Native/tests/cli_a2a_resubscribe.mjs)
reproduced the refusal. Both checks now use a single NUL character. The
same correction applies to filling the temporary request buffers.
The suite tested zero, NUL, CR and LF in both task and subscription IDs.
Each case made one local request. This does not exercise a remote A2A peer.

## Build and live service

The integrated checkout included the pending native browser and MCP work.
Build the matching configured CMake targets xmind and xmind_cli. The
multi-character warnings disappeared. Existing deprecation and duplicate
library warnings remained. The native build inventory matched before
and after at `e86b3bd359cd814296c538717144f53198c5247f0c06afc9d442f1cc16b3f618`.
The CLI test inventory matched at
`9f7cbfe9fab851f70269fa45cfdfcea0d713ee958248f1492f2347527a2662db`.
The full suite passed, including the silent page check at 15,315 ms.

After verifying the service was idle and checking the original preview
owner, retain the prior binary, install the signature-verified executable
and restart the service and [reviewed preview](20261215-mac-approved-commands.md).
The installed SHA-256 was
`cbae3ab10c4845380818e630fc175fda59689f5124102ac4c2f0518b8efab0e7`.
The preview compared byte for byte with cinema/index.html. The upgraded
CLI replayed [the installed editor turn](20261215-installed-silent-stream.md)
through sequence 37218 with 2,492 tokens. External Edge retained turn 7,
matching usage, model selection and Send. The service check covers the
development installation on this Mac.

# Embedded application recovery on macOS · 2026-12-15

The [example](../../Tools/application-client-v1.mjs) ran against the native executable on this Mac. The [test](../../Native/tests/application_cli_contract.mjs) launches an isolated backend for discovery, access checks and session isolation. Controlled HTTP peers provide deterministic failure timing for the actual CLI subprocesses. These checks make no model calls.

## Reproduce

Use absolute paths. Set ROOT to the checkout, WORK to its existing .agentflow/macos-web-capability directory and SDK to the xlang3 runtime bin directory. Run sequentially from WORK. The second invocation matches the standalone CTest arguments.

```sh
cd "$WORK"
node "$ROOT/Native/tests/application_cli_contract.mjs" "$WORK/Native/xmind" \
  "$SDK/modules" "$SDK/lib/python3.14" "$WORK/ui" "$WORK/vue-benchmark" \
  "$SDK/lib/worldsense-site-packages" "$WORK/node_modules/ajv"
node "$ROOT/Native/tests/application_cli_contract.mjs" "$WORK/Native/xmind" \
  "$SDK/modules" "$SDK/lib/python3.14"
```

Both exited 0. The first configuration checks the published JSON schema with AJV. Standalone uses a narrower fixture check. Local logs and matching input inventories use prefixes `embed-v1-2` and `embed-v1-3`. The earlier `embed-v1-1` preceded the transport and approval additions. Native executable SHA-256 was `d85d49bc44a045c1e0f03231df2335803b76b27ea871c7d5ab87463315b15636`. Caller SHA-256 was `a498f50c6c567ee5957bf8df16b340d25371d33775e53a821c533f42d7b2d771`.

| Fault or transition | Observed outcome |
| --- | --- |
| Transport closed after sequence 11 | Exit 5, no terminal event. Watch resumed at 11 and preserved the Unicode assistant content and 18 cached tokens. |
| Observe again after terminal sequence 19 | Exit 0 with no new event. The checkpoint stayed at 19. |
| Host transaction rejected sequence 14 | Last accepted sequence stayed at 9. A foreign request ID was rejected. The next watch issued only discovery and a GET after 9. Accepted sequences were 9 and 14 with one admission in total. |
| Backend advertised watch only | New submissions refused before POST. Existing observation succeeded. |
| Lost admission response | Exit 7 with one POST and no invented checkpoint. |
| Operation awaiting approval | Exit 4 with checkpoint 12. No decision was sent. |

The host transaction is simulated in memory. Real application storage, live provider recovery with this caller, previous-version compatibility and Windows and Linux execution still need separate evidence.

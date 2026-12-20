# Denying a restore and changing the file during review

[macOS ARM64](20261220-mac1032.receipts) and
[Linux ARM64 guest](20261220-linux1032.receipts) passed using external
Edge 159.0.4402.72 on the Mac. These runs extend the
[three-turn repair and restore workflow](20261220-repair-handoff.md).
The model decisions were scripted. The file operations, SQLite history,
Edge interactions, terminal events and CLI were real.

After redo, Edge reviewed the proposed inverse and clicked Deny under
Default access. The terminal notice explained the denial both immediately
and after reload on the same run. A second restore was denied from the CLI.
Neither changed the file. A third proposal showed the same saved contents.
The test appended a comment before approving that proposal. The CLI
returned ready. Execution failed with file_version_conflict and the
developer's full modified contents survived. A further restore failed
before creating any operation.

The two CLI decisions matched their respective reviews. Default watch
omitted the terminal reason. Diagnostic watch and session usage agreed
with the database on both reasons. The restores used no additional model
requests. The original ten calls still totaled 1,155 tokens. The existing
Vue workspace had unchanged Git diff and status hashes after cleanup.

## Reproduce

Use the [Mac and Linux instructions](20261220-repair-handoff.md#mac-and-linux-replay-1023)
with rebuilt native binaries, current chat.js and both current v1 schemas.
Use the following command to recheck the recorded identities and outcomes.

```sh
for platform in mac linux; do
  record="doc/evidence/20261220-${platform}1032.receipts"
  node Tools/handoff-edge.mjs --verify "$record" "$record" --decisions
done
```

For each platform the verifier rejected missing Edge denial, missing
reload evidence, missing CLI replay and a falsely successful stale write.
The separate application CLI contract passed on both platforms including
schema validation. All 329 VS Code renderer tests passed on macOS.

| Executable | SHA-256 |
| --- | --- |
| Mac local runtime | 58ad5198a2e8609e4f9ffaaa989caedb1ad05c0bde41eba422afa0447512e625 |
| Mac loopback fixture | 919efdff2efc0662ed7ea6c450fd391cbd6bb7607c37bdd70d460b911f96a85e |
| Linux ARM64 | 240bff85b80b06ea42d73e57c097ebc973302ac89dfea84ebb817aab5b59e50d |

The isolated Mac test used a disposable test CA. The local runtime used
the normal provider transport. The live Edge catalogue request after the
Mac update returned HTTP 504 in 10,054 ms. Live model execution remains
unverified for this revision.

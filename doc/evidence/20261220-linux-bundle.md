# Relocated Linux ARM64 runtime

## Failure and fix

The ordinary guest installs libxlang3_runtime.so in /lib. Trial bundle1497
moved that copy into the application's lib directory. The dynamic loader
could no longer start xmind, even for --help. The VM exited normally but
the guest verifier rejected status 256 and XMIND GUEST FAIL.

The Linux journal linker now embeds `$ORIGIN/../lib` so the loader finds
the SDK beside the real executable. The Linux CMake install target property
uses the same path. Trial bundle1498 relinked the development object set
with the new flag. The generated Ninja command independently expanded
to the same literal linker argument. The CMake install path was not run.

## Reproduce

Regenerate the Linux journal using [check-linux-journal.zsh](../../Tools/check-linux-journal.zsh)
so the guest init, Swift launcher and link graph include the change.
Run [check-linux-web.zsh](../../Tools/check-linux-web.zsh) with that journal
and --contracts. Its application_bundle boot uses a dedicated diskless
guest without host mounts. To repeat just the bundled case with a prepared
tests image, use the journal VM, kernel and tests archive as follows.

```sh
"$vm" "$image" "$archive" application_bundle >"$log"
node Tools/check-linux-receipt.mjs "$log" application_bundle
grep 'LINUX BUNDLE' "$log"
grep 'Validated emitted JSONL' "$log"
```

The [guest test](../../Tools/linux-bundle-guest.mjs) inventories a
development layout, moves it to a directory containing spaces and Chinese
characters and launches through a PATH symlink without LD_LIBRARY_PATH.
It redirects the assets directory to the same content outside the package
and requires rejection before database creation. It restores the directory
and runs the [application CLI contract](../../Native/tests/application_cli_contract.mjs)
in bundled mode. That contract checks HTTP 200 for the local UI, HTTP 401
for unauthenticated health access, application protocol output, approvals,
lost receipts and restart recovery. The inventory and manifest must remain
unchanged.

Trial bundle1499 passed the relocated CLI test. Trial bundle1500 also
passed the redirected-assets test. All 1,077 file hashes matched afterwards.
The focused boots used the earlier journal base, fresh init, launcher,
UI and CLI overlays, and the relinked executable. The full journal suite
was not rerun.

| Artifact | SHA-256 |
| --- | --- |
| Linux xmind | `b2f81ec960992f97910eb3e6b0cfb93acecec4ac6615861143367c518ecacfe1` |
| Guest init | `708ff4a848998762a3d7862bb7b670f526eef54392f2cc4e79278fab24533b06` |
| Mac VM launcher | `d3a77d715c980472b03540f971bfedceb15644600462ed40f7b29ba2367642dc` |

This verifies relocation inside a prepared guest. The remaining system
libraries were supplied by the guest. A clean distribution install,
upgrade, rollback, uninstall and release signature verification remain open.

## Separate live Mac check

Edge 159.0.4402.72 submitted the Vue tsconfig question through the running
Mac service. In session `61de83acb54d5967d2be4c1705a35571` CantorServe
returned HTTP 503 after 30.10 seconds on gpt-oss-120b-4080x2. The UI
retained the failed request and unavailable usage after reload. The
second question required a successful answer and was skipped.

## Edge coding workflow after relocation

Rebuild the guest init and Swift driver with the journal launcher above.
The web launcher with --contracts now runs handoff-bundle in its own
bundle_ui boot. The guest removes the system SDK and moves the runtime,
modules and assets as in the CLI case. The CLI and web owner both use
the symlink to the relocated executable. The owner receives no explicit
SDK, module, package or asset paths. The host drives external Edge over
the guest console bridge. For Mac, run the existing check-mac-handoff.mjs
with the handoff executable, SDK bin and views/browser, without a mode.
Use the following check on each console and Edge result pair.

```sh
node Tools/handoff-edge.mjs --verify "$console" "$result" --decisions --cycle --decision-loss
```

| Runtime | Trial | Session |
| --- | --- | --- |
| Linux ARM64 relocated development package | switch1503.handoff-bundle | `bb4c19b8c6feb5282ce82d2597f2c3cb` |
| Mac ARM64 [development handoff build](20261220-browser-command.md#controlled-results) | switch1504 | `5258c882a98144ad167282b2112c521d` |

Both used Edge 159.0.4402.72 and a scripted TLS model. Three coding turns
issued ten model requests. The CLI submitted the first task, Edge approved
actions with default permissions, and both surfaces agreed with the
journal. Edge repair receipts matched byte for byte. The reversed-bounds
test failed, clamp.cjs changed, the focused test passed and all six tests
passed. The guest and Mac independently reran the suite and compared 303
inputs against the median of the argument and bounds. Undo, redo, lost
approval and command acknowledgements, denial and an intervening developer
edit all passed. Mac benchmark Git snapshots matched before and after.

After shutdown the Linux package retained all 1,077 original file hashes.
A separate application_bundle boot (bundle1505) passed with the same
updated launcher. Mac trial mac1506 connected to the running service on
port 56384 and opened workspace settings, Activity and Metrics. The Mac
coding trial used a separate test runtime. Live inference, a relocated
Mac package of this revision and a full release install remain open.

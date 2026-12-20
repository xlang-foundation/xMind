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

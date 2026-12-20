# Linux guest receipts and Mac CLI comparison

## Verification changes

On macOS zsh 5.9, the original launcher returned 1 from syntax checking
starting at line 56, the first negated grep. The first 55 lines returned
0. Removing both negated checks in a diagnostic pipe produced 0.
This was a syntax-check status and did not establish a guest failure.

The [launcher](../../Tools/check-linux-web.zsh) now runs the
[receipt verifier](../../Tools/check-linux-receipt.mjs) for the baseline,
every Edge case and each native scenario. It rejects an unpacking error or
any deviation from the ordered kernel, program start, zero exit and final
success records. It compares browser mode and session across Edge and the
guest. For a lost HTTP write it matches the original request and reviewed
runs, and requires exactly one dispatch.

Run from the repository root with Node and zsh.

```sh
zsh -n Tools/check-linux-web.zsh
node --test Tools/check-linux-receipt.test.mjs
```

Both passed. Three test groups include swapped run IDs, stale sessions,
duplicate output, wrong architectures and nonzero exits. The verifier also
accepted previously saved serial logs for all twelve native scenarios.
That last check tested log compatibility only.

## Fresh runs

Trial switch1492 ran four cases of the [journal launcher](20261220-linux-chromium.md#reproduction)
on the [current development binaries](20261220-browser-command.md#controlled-results).
External Edge 159.0.4402.72 drove the Linux ARM64 guest from macOS.
All four guest exit records passed, and all 31 input hashes matched.

| Scenario | Evidence |
| --- | --- |
| retry-time | Session `671905737b79f07dea1f6fe5c910a6af` preserved the HTTP 503 retry time and request ID after reload with one inference request |
| handoff-http-write | Request `xmind-2578aad70c26f17a38e5141e248c7b1f-4` matched one dispatch |
| handoff-browser-managed | Session `94eb783c9bc2b4f5357e22f6ba0e9cf5` |
| handoff-browser-existing | Session `6e61cf2696008349352a80066930914e` preserved the sibling tab |

Linux cli1493 ran the application_cli and session_model guest programs
with fresh contracts and schemas added to the same image. Mac mac1494
ran [application_cli_contract.mjs](../../Native/tests/application_cli_contract.mjs)
and [posix_session_model.mjs](../../Native/tests/posix_session_model.mjs)
against xmind1483, the SDK modules and standard library, UI assets, Vue
workspace and web packages. The session test also received the browser
module directory. Both runs verified the same 14 input hashes.

The 32 CLI and four session output lines matched after excluding kernel
messages, normalizing line endings and accounting for two differences.
A silent observer detached after 15,289 ms on Linux and 15,322 ms on Mac.
The stopped watch process ended with SIGKILL on Linux and SIGTERM on Mac.
Both preserved the backend run. JSONL schema validation, lost admission
recovery, saved-key recovery and session isolation passed.

These focused cases used controlled peers and isolated credentials.
The full launcher, live CantorServe generation, installed editor and
packaged releases remain outside this result.

# CantorServe in read-only web sessions

The [Mac stall setup](20261219-network-stall.md) exposed a disabled
OpenAI selector when neither workspace edits nor commands were enabled.
The original Mac executable failed the new profile admission assertion.
The POSIX web owner now supplies https://serve.cantorai.com/v1 whenever
the caller omits the provider URL. Explicit routes still win. This change
is confined to embedded web startup. Headless startup stays separate.

## Reproduction

Use [the default-provider fixture](20261215-default-provider.md) with
the rebuilt Mac executable and runtime layout. In the existing private
benchmark directory run the following with absolute paths.

```sh
node "$root/Tools/check-default-provider.mjs" "$exe" "$runtime" "$ui" "$workspace"
```

The test starts without edit or command options. It requires an empty
profile list, the CantorServe discovery route and no inference before
configuration. It saves a synthetic profile through the CLI and checks
storage, restart, edit capability separation and a custom endpoint. It
checks that development servers, server browser checks and MCP access
are not enabled. No provider traffic is needed for these assertions.

For Linux follow the [Vue guest procedure](20261219-linux-vue-live.md#reproduction)
with --readonly. The guest runs the same profile checks, then starts a
fresh owner. On Mac use a disposable SQLite database, a private temporary
64-byte credential file and an independent local token. Launch the
rebuilt binary with the existing Vue workspace and no provider, edit or
command flags.

```sh
"$exe" serve --db "$db" --workspace "$workspace" --modules "$sdk/modules" \
  --stdlib "$sdk/lib/python3.14" --web-assets "$ui" --web-module-dir "$root/views/browser" \
  --web-packages "$sdk/lib/worldsense-site-packages" --port 0 --web-port 56386
```

In external Edge confirm CantorServe is selected before entering a key.
Fetch models, choose gpt-oss-120b-4080x2, retain Default permissions and
send the [Vue configuration question](20261219-linux-timeout.md#reproduction).
Reload after completion. Revoke the temporary key, stop the test owners,
then run the following for the Mac journal. The guest grades its own run.

```sh
node "$root/Tools/check-vue-readonly.mjs" "$db" "$session" "$workspace"
```

## Results

| Backend | Session | Requests | Input | Output | Cache | Elapsed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [Mac](20261219-mac-readonly.receipts) | 504655f6871b84b20adef51ca3bb8820 | 2 | 1905 | 107 | 0 | 87.139 s |
| [Linux](20261219-linux-readonly.receipts) | 9ca19470214fbec723436a7ec9c9eab6 | 2 | 1899 | 107 | 0 | 61.374 s |

Each journal showed one read of the same tsconfig.json, no operations
and zero retries. Both Edge sessions retained the selected model,
es2016 target, esnext module and matching totals after reload. The
temporary project key showed Revoked. Both profile tests passed.
The Mac native suite passed 60/60 in 105.27 s. Linux passed the guest
and integrity checks. This was a focused Linux exercise.

The normal Mac executable SHA-256 was
`83d37c764a47ad90df5a6d28479be4b8f8670becd2a53b566963a8a945c08065`.
After checking for active runs, pending approvals and queued items,
the existing owner on 56384 was restarted from PID 55431 to 61522.
Both backups passed quick_check. Before and after hashes matched for
sessions, runs, messages, operations, credentials, session_inbox and
events in both stores. The 199 sessions and 2486 runs were preserved.
The mapped executable matched the tested inode. Edge reloaded the saved
model and workspace and showed Send enabled. The service error log was empty.

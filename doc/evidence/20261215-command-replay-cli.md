# Parent application diagnostics and Edge on macOS ARM64

## Reproduce the command notice

Use the integrated tree based on 738313b1 with the existing local changes. Build xmind and the POSIX commands, requested source, repository and chat provider contracts. Run those four CTest cases and run the Node application contract with Ajv enabled from the existing benchmark workspace.

```sh
node "$source/Native/tests/application_cli_contract.mjs" "$build/Native/xmind" \
  "$sdk/modules" "$sdk/lib/python3.14" "" "" "" "$repo/extensions/vscode/node_modules/ajv"
```

Trial 357 passed native tests but the Node test declared a variable twice. After renaming it, trial 358 passed all four native tests, signature verification and the application contract. The integrated binary SHA-256 was `7df14a454a03fa11439c8a12270e98fe47150b0e0ae4510dcc8f0d2e4fa49f80`.

The [guard test](../../Native/tests/posix_commands_contract.cpp) exercises the actual dispatch counter, discovery and double projection. The [CLI test](../../Native/tests/application_cli_contract.mjs) uses a controlled event server with the actual CLI. It drops the connection after sequence 2, immediately after a skip linked to the successful operation at 1. Watching after 2 returns six redacted progress records for invalid references, then completion. The default stream gives progress even for the valid notice. No raw arguments or output crossed the boundary. See the [captured duplicate proposal](20261215-command-replay.md) for the earlier real failure. A fresh live duplicate has yet to be observed.

## Parent app to Edge and restart

With the earlier Mac backend still serving vue-benchmark, the new CLI correctly omitted the new diagnostic from discovery. Using [followTurn](../../Tools/application-client-v1.mjs), the compiled watch schema, diagnostics and stopOnInput, submit once in session `3d0573ef8d9175829290c10f45999d73` with a fresh request ID.

> Read intervals_test.cpp and quote the check with two separate intervals near INT_MIN and INT_MAX. Explain in one sentence why the expected length is correct. No edits or commands.

Run `app_2cbc885fae156ce1ef1fd255894e6caddbf3a3df05ac350eacd40dcdcbe4992b` returned 116 validated records from 40642 to 40757 and exit 0. Edge showed the prompt without reload, kept the prior selection and offered Show active turn. Following it showed request 1, live chunks and completion. The quoted check matched the unchanged file. The two disjoint half-open intervals each have length one. The upper interval excludes INT_MAX itself.

Edge and the single model.usage record agreed on 2,936 input, 106 output, zero cached and 3,042 total tokens. Edge rounded 68,657 ms to 1m 8.7s.

After completion, restart the idle managed backend with the verified binary and restore the Cinema preview. Discovery now included agent.command_repeat_skipped. In a fresh Node process resume the same run after read_file at 40645 with its original request ID `mac_cpp_359_f5d7f0e6-50e3-43c4-9ce9-e6754ddf0f01`. There were 112 remaining records, one identical usage receipt and exit 0. After 40757 there were zero records and exit 0. Edge retained the completed run and totals. This checks completed history, leaving restart during generation and other platforms as separate gates.

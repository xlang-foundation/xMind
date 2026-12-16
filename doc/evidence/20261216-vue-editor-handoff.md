# Vue follow-up from the installed sidebar — 2026-12-16

## Setup and scope

Trials 1365–1369 used the [isolated installed profile](20261216-installed-handoff.md) and the [existing C++ turn](20261216-existing-build.md) in session `5be50cb0bab39c6f64bc9974b37dd05e`. Vue was at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`. The Mac test host used a one-use token pipe, in-memory secrets and disabled workspace trust in that profile only. This covers an unsigned Apple Silicon package from the integrated working tree including local changes. Signing, normal trust prompts and other platforms remain unverified here.

After the 1,017 client tests, package with D pointing to the existing .agentflow/macos-web-capability directory.

```sh
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$D/xmind-0.1.110-darwin-arm64.vsix" 0.1.110
```

Upgraded the isolated profile from 0.1.109 and retained the previous archive. Only agentflow-local.agentflow@0.1.110 was listed. Initial inventory comparison flagged the installer's additional .vsixmanifest. Its bytes matched extension.vsixmanifest in the archive. All 25 installed files checked out after accounting for that mapping and excluding installer __metadata from package.json.

| Input | SHA-256 |
| --- | --- |
| VSIX | 21cd911a70be31b312f9f2c0e8697fbe44377fb1576a25a4d243d99950d49e55 |
| Client | 92b85010f31b69d71150fdf58b3d665badb397a3d43893d065e701de1dfe4e03 |
| Code | 81244953f2f66b4baabf8701231bb1b4cc11ddabf8566053648c78663a563f83 |
| xmind | 14b41029dea0754d25968d6f62fab38a3fcd611ff775f54b20203db41eb86529 |
| Shared chat.js | 523ed74735eafbb1a1eb7b8823b53690912049d49c2f9dc9616ced4b53ba0ead |
| normalizeProp.ts | 4aa0c6cebcdd530da17fbd44314891c5c9e9cfc2de8147650d376e0917298c9c |

## Reproduce the live queue

1. Open the installed sidebar on the same workspace as Edge. macOS accessibility showed six requests for `3c49d68c792b448ebc205086f5202c9c`, retries on #1 (empty JSON) and #3 (empty streaming), and first-token times of 29.08, 34.88 and 40.86 seconds on #4–6. The commands with four, zero and one arguments exited 0, 1 and 0 respectively. Review action 2 focused `0a41ed8380ff82d57c0593e55752620e` with the usage message.
2. Send in Edge through CantorServe. “Read packages/shared/src/normalizeProp.ts. What exactly does normalizeStyle(['color: red; width: 2px', [{color: 'blue'}, 'height: 4px']]) return, and why? No edits or commands.”
3. While the sidebar shows that active turn, click Queue once in VS Code with “Read packages/shared/src/normalizeProp.ts. What does normalizeStyle('color: red; width: 2px') return when the string is passed directly instead? No edits or commands.”
4. Check both surfaces for one queued message and reload Edge. The queue survived. After `4ebde029b9f54d02978902c8659cf209` completed, inbox item `inbox_eacf0e1b0a749ae6efedb4242d4b6108` was claimed once and the clients advanced to `ebb0c2c4f97fc7c55ec65b59dd60720d`. Both Vue runs recorded one read_file apiece and no command or edit operations.
5. Independently bundle packages/shared/src/normalizeProp.ts in memory with esbuild 0.28.2 (Node, CommonJS, bundle true, write false, __DEV__ false). Evaluate the two calls in Node. The array returned `{color: 'blue', width: '2px', height: '4px'}` and the direct string returned unchanged. Both rendered answers matched. The 32,884-entry inventory and separate CRC source and executable checks remained stable.

CLI usage JSON showed partial totals during execution. Final schema-checked totals matched Edge after reload and the refreshed sidebar.

| Turn | Input | Output | Cached | Turn time | First token |
| --- | ---: | ---: | ---: | ---: | ---: |
| C++ | 9,761 | 311 | 0 | 234.8 s | multiple requests |
| Vue array | 2,363 | 679 | 0 | 151,961 ms | 68,056 ms |
| Vue string | 2,910 | 229 | 0 | 81,923 ms | 53,552 ms |
| Session | 15,034 | 1,219 | 0 | 468,744 ms | — |

Three completed turns, eight requests, two retries, zero failures or cancellations, 16,253 tokens and 434,619 ms model time.

## Automated restart checks

Manual quit of the interactive test gave launcher exit 1 despite extension host exit 0. Keep this result separate from the automated checks. For the installed observer procedure set XMIND_TEST_SESSION to the session above and XMIND_TEST_EXPECT_COMPLETED_RUN to the expected root. Use fresh ready and pipe paths each time. Omitting the expected ID keeps interactive mode open.

- Trial 1368 expected the Vue string run. The installed client requested its completed status and the launcher exited 0.
- Trial 1369 expected `9ba0588aa1be48b7a0cf27bc2f75d042`, a completed run in session `e0671758b954c8701294081a26123ce5`. The client still requested the Vue string run. The observer rejected the mismatch after 30 seconds with “Expected completed root was not observed.” and exit 1.

The deadline starts after sidebar readiness. Automation checks the installed client's status lookup for the specified origin, session and root. Visual checks were separate. Package files and observer hashes were rechecked and temporary pipes and host manifests were gone after shutdown.

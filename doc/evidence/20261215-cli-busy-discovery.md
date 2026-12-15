# Host retry during CLI discovery on macOS

The [application CLI contract](../../Native/tests/application_cli_contract.mjs) used Node 26.12.0, the Mac xmind executable with SHA-256 1a1b7918b8fad26ea05c02e35ffbf8f3c2015f96588d8722ba48729bc0715756 and the existing Vue workspace. The capacity scenario uses a controlled local HTTP fixture and two host store instances on the same in-memory SQLite connection. This tests real CLI subprocesses. Separate GUI processes, provider capacity and Windows behavior remain unverified by this scenario.

Run from the repository root with the local Mac validation assets installed.

```sh
d="$PWD/.agentflow/macos-web-capability"
pkg="$d/Portable xMind"
node Native/tests/application_cli_contract.mjs "$d/Native/xmind" "$pkg/modules" "$pkg/stdlib" "$d/ui" "$d/vue-benchmark" "$pkg/packages" "$d/node_modules/ajv" "$pkg/web"
```

1. Start a request and return a confirmed capacity rejection. Check one submission. Disable execution in capability discovery, abort before discovery and detach during a held health response. Each must preserve the offline busy result with the same submission count.
2. Hold discovery for one retry. Let another caller receive a fresh rejection. Release the delayed response. Require a stale claim failure and exactly two total submissions.
3. Race two retries against the new rejection. Drop the response to the winner. Require one unconfirmed result and one failed claim. Reconnect read-only to completion. The final submission count must remain three.

The original host lost the rejection at step 1 (local cli-218.log). An intermediate build used a 64-bit SQLite row identifier outside Node's safe integer range (cli-219.log). The 53-bit identifier passed the race (cli-220.log). The extended run including an in-flight abort passed (cli-221.log). Its pre/post input digest was 8e4ff9eed29a6a7814d5bb99888efa868abe1fe66a7aeaa5dcc4812d31003753. The same suite detached from a silent event page after 15.314 seconds, resumed from sequence 11 and passed approval replay and lost acknowledgement checks.

## Independent processes and a shared file

The same command now also runs two [Node parent processes](../../Native/tests/cli_host_retry.mjs) against separate connections to one on-disk host database. Each calls the real CLI. The local HTTP fixture controls admission responses and counts POSTs. No provider quota was consumed for this test.

- With the original store, a 200 ms writer lock produced SQLITE_BUSY in the retry claim (cli-222.log). The bounded wait passed in cli-223.log.
- The final run held a write transaction beyond a third connection's explicit 25 ms timeout. SQLite returned error 5. The saved rejection remained available and the only POST was the original rejected submission.
- Both independent processes then reached discovery for that same receipt. The fixture took a write lock before releasing their health responses and scheduled a commit after 200 ms. One caller lost the claim and the other got exit 7 when the fixture dropped the reply. The total was exactly two POSTs including the original rejection.
- A fresh connection recovered the completed run read-only. The original connection read committed sequences 1 and 2 without another submission. Existing nonzero timeout settings, explicit zero and invalid values were checked separately.

The final Mac application CLI contract exited 0 (cli-224.log). Pre/post input digest 401b58003c6a40d642d172de04d4f7bce499b71cd4f9b5d732ef75cb1bb2ce02 includes the worker. This exercises process contention in the reference client. Separate shipping application windows and Linux and Windows installations still need their own evidence.

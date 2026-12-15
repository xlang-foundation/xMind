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

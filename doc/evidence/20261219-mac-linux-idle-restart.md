# Restart after three Vue turns on macOS and Linux

External Edge on this Mac used Default permissions and CantorServe
gpt-oss-120b-4080x2. Both servers ran the [write interruption
fix](20261219-posix-write-interruption.md) for the fourth turn. Both
restored the provider profile without entering a key again. Both
answered `"outDir": "temp"` and `"strict": true` correctly. The Linux
model reread tsconfig.json. The Mac model used the earlier context.

| Platform | Session | Fourth run | Requests in fourth turn | Fourth turn time |
| --- | --- | --- | ---: | ---: |
| Mac | 9bc60f25e723b0cd2583fb579a4a7e22 | 8fc59c24cb014e518844eafb4cdbdd4b | 1 | 34.753 s |
| Linux | 76ce72ad700ec8e0f1277bf518b84444 | 1fbd0ce086414a61836c24365a2e6c01 | 2 | 71.405 s |

| Four-turn session | Requests | Input | Output | Total | Turn time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mac | 6 | ≥6,297 | ≥264 | ≥6,561 | 146.687 s |
| Linux | 6 | ≥7,487 | ≥282 | ≥7,769 | 169.138 s |

The cancelled request on each platform had no usage receipt. The five
other requests reported zero cached tokens. The displayed totals matched
the read-only ledger. These are single trials with an idle backend
restart. They do not establish p95 latency or active-write recovery.

## Mac upgrade

The first three turns used the [previous Mac server](20261219-mac-vue-recovery.md).
With no active work or pending approvals, the operator took SQLite
backups and checked both databases. The same launchd job and workspace
configuration restarted on port 56384. PID 27324 became 55431. The
mapped inode matched the tested binary, SHA-256
`e5a882c99a5dacef4c4730567518499e7f9c8fb85b7407aed1157b60998929cb`.

Before sending the fourth message, state817.before and state817.after
matched across both databases. Each recorded a quick check and ordered
row hashes of sessions, runs, messages, operations, credentials,
session_inbox and events. Combined counts were 197 sessions, 2,451 runs,
9,996 messages, 1,429 operations and 12 credentials. Edge retained the
unsent draft across both the restart and a subsequent full reload.
Send admitted it once. The server error log was empty after the reply.

## Linux replay

Follow the [Linux recovery exercise](20261219-linux-vue-recovery.md)
using the current guest scripts and --recovery. After the first three
turns settle, type this into the composer and leave it unsent.

> In the same root tsconfig.json, which directory receives compiler output, and is strict mode enabled? Quote the two settings. Do not change files or run commands.

Send USR2 once to the test host PID printed by the runner. This action
is available only for the recovery fixture. Wait for VUE RESTART PASS
in the guest console. It requires a new process, HTTP readiness and
matching hashes for the same seven tables. Verify the draft, reload
Edge, verify again and send once. Check the answer and Metrics. Revoke
the temporary key before terminating the test host as usual. The
guest passes --restart to the checker after an actual restart. For
the four-turn Mac session run the same check explicitly.

```sh
node Tools/check-vue-recovery.mjs "$db" "$session" "$workspace" --restart
```

Local stem vue-live-20261220T030942Z-55614 used Linux 6.12.115 ARM64
and xmind SHA-256
`77811633500e8d0549ab3538fd4c4c2b1e009f7f3450a86e4ea0a4585e21e5cb`.
The guest PID changed from 389 to 913. Edge showed cancellation in
807 ms from the first Stop click and the fourth run's Stop control
in 144 ms from Send, measured through browser automation. The first
three run IDs were b7f2b8d4edef4ba2a166ecbd9cf9b8e9,
365c7b77887044239936b1809209b528 and 7743e2e2be165c04095e2a29fb8c8549.
The guest checked the source digest, two matching reads, ordered runs,
one queued handoff, zero approval operations and all four prompts.
The key showed Revoked in CantorServe. The guest exited successfully.

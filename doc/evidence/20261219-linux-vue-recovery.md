# Recovering a Linux Vue conversation in Edge on macOS

External Edge on this Mac used the Linux 6.12.115 ARM64 backend in a
diskless guest on December 19 Pacific. The same [Mac recovery
exercise](20261219-mac-vue-recovery.md) ran with Default access,
CantorServe gpt-oss-120b-4080x2 and the same Vue 3.5.46 source snapshot
as the [candidate build](20261219-linux-vue-candidate.md).

## Reproduce

Use a trusted, verified [Vue guest image](20261219-linux-vue.md) and
the existing validation directory. The optional flag selects a dedicated
recovery session. The default mode still expects a build and unit tests.

```sh
zsh Tools/check-linux-vue-live.zsh "$out" "$vue_stem" "$zig" "$image" "$ca_bundle" --recovery
```

Open the printed loopback URL in external Edge. Configure a temporary
project key in the guest and select the model. Follow the three Mac
prompts exactly. Reload with the second message in the composer before
stopping the first turn. Send the restored draft when cancellation
settles. Queue the third prompt while the second runs and reload again.
Inspect Activity, the answers, Metrics and the expanded cancelled row.
Revoke the temporary key, verify Revoked, close the guest tab and send
TERM to the printed host PID. The driver waits for the server process
to exit before checking the SQLite journal inside the guest.

## Recorded outcome

Local stem `vue-live-20261220T025520Z-52811`, session
`3b4bb2168352f4cb2f1836416f1d4d06`. The Linux executable SHA-256 was
`b3dd7d4f44aea0b772f0647a0bca737c886954c3e889180aab7b22aba0a6f03e`.

| Run | State | Requests | Input | Output | Wall time |
| --- | --- | ---: | ---: | ---: | ---: |
| 01ca9b8fe4e74e2c8c075d1fa5ffed16 | Cancelled | 1 | — | — | 7.503 s |
| 0f85ee0fd56042c79c9b6cc3da2115f6 | Completed | 2 | 2,045 | 102 | 50.794 s |
| 65465b5b6256d85c3e970cbd6d39c004 | Completed | 1 | 2,130 | 55 | 39.844 s |

Edge preserved the first run ID and the entire unsent draft. After Stop
the draft remained available. After the second reload exactly one queued
request was visible. Activity showed the first-output, idle and call
deadlines, then the read of lines 1–41 of tsconfig.json. The replies
reported es2016, esnext and bundler. No manual retry was needed.

The guest verified the exact three user messages and ordered run states,
one claimed queue item, one read matching the local file digest, zero
approval operations and unchanged source. The four request records gave
98,122 ms model time and 98,141 ms total turn time. Both displayed as
1m 38.1s. Edge showed ≥4,175 input, ≥157 output and ≥4,332 total.
The cancelled request showed dashes. The three other cache reports
were zero. No ASGI exception was recorded. The key was revoked.

This is one read-only cancellation exercise. It does not cover a stop
during a write, backend restart, graceful application shutdown, use of
a Linux desktop browser or three consecutive release runs.

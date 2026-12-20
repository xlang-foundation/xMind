# Live Vue read and recall in Edge

After a successful public readiness response, external visible Mac Edge
159.0.4402.72 sent two prompts to the Mac ARM64 service on port 56384
using CantorServe gpt-oss-120b-4080x2. Session
`0687104a905cddc1149f8921b590533a` used the existing Vue benchmark.

1. Inspect only the root package.json. Which package manager and version does this project specify, and what is its test script? Give the exact values. No edits or commands.
2. From your earlier answer, what was the package manager including its version? Give only the value. No tools.

| Run | Input | Output | Cached | Recorded tools |
| --- | ---: | ---: | ---: | --- |
| 33e7126a7f904b21914e6702d4cadbf2 | 2,415 | 73 | 0 | One read of package.json |
| c3c8a6417b794bf2a077a27d93a65633 | 343 | 50 | 0 | None |

The first reply named pnpm, version 12.21.0 and vitest. The second
returned exactly `pnpm@12.21.0`. Both completed with HTTP 200, no
operations and no retry. The cached count was explicitly zero. Edge
reloaded during each active call. The model time across both requests
was 74,211 ms and the journaled turn time was 74,248 ms. The Git
status and diff and the frozen runtime inputs matched before and after.

The first driver (live1815) rejected the separate name and version
because it required an @ sign. The recovery driver (live1817) attempted
to select a hidden session picker and never submitted. Live1818 checked
the original answer, opened the same conversation via the sidebar and
submitted the second question once. No run was replaced.

For a fresh test use a new session in the existing workspace and
submit the two prompts above in sequence. Wait for both turns to finish.
With the browser assets and Playwright Core installed beside the journal,
check the stored read digest, tool counts, answer values and expanded
Metrics in the actual UI on reopen and reload. Use the session ID of
the two-turn conversation and a loopback UI URL.

```sh
node Tools/check-vue-recall.mjs "$journal" "$session" "$workspace" http://127.0.0.1:56384/ui/
```

Read-only verification recall1819 passed both times with 2,758 input,
123 output, 2,881 total tokens and 0 cached. This sample covers live reads and recall only.

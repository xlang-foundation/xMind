# Vue test edit, command deferral and source selection

## Mac benchmark on 2026-12-16

Used the existing Vue checkout at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`, external Edge, Default permissions and CantorServe gpt-oss-120b-4080x2. Continued [the same session](20261216-vue-editor-handoff.md) `5be50cb0bab39c6f64bc9974b37dd05e`. Preserved the prior CRC program, cinema preview, previous Vue work and failed turns. No additional benchmark workspace.

The starting test file was clean, SHA-256 `5acb93862fecbcf511a0390532a7d5c5f3ccaf91a604533c3f8c982688d97c9b`. Independent Vitest 4.1.11 baseline passed all 30 tests. The inventory outside this file and .git contained 32,885 entries including Node and the compiler.

```sh
node node_modules/vitest/vitest.mjs run --project unit --no-cache packages/shared/__tests__/normalizeProp.spec.ts
```

Original user request in Edge

> Add one regression test to packages/shared/__tests__/normalizeProp.spec.ts for normalizeProps. Verify it returns the original object and normalizes both a class array and a style array on that same object. Only change this test file. I’ll ask you to run it separately.

## Observations and corrections

- 1377 detected stale client test inputs before replacement. 1378 revalidated 1,017 client tests and 1379 installed the [CLI and Send update](20261216-cli-provider-failures.md).
- 1380 `239404f788f34b27a5948f15c21e400d` read lines 1–120, received an empty stream then an invalid action. Two HTTP 200 responses, 8,370 tokens. No edit.
- 1381–1383 added POSIX restrictions for a directly named file and explicit command deferral. For this prompt, the agent can inspect and propose an edit to the target. It cannot offer a command or a new file. Before dispatch, the full batch must pass the tool list and edit path checks. These are narrow phrase matches. They do not sandbox arbitrary shell commands or infer every free-form restriction.
- 1384 `5be4a8bdc68a40a1ade6677394cb869e` received two empty replies with 6,183 input and 99 output tokens. A shorter follow-up 1385 `48426def558a47e59544f82259869a2d` also read only lines 1–120. Its stream was empty. The next JSON request timed out after 300 seconds waiting for headers. Edge Activity showed the separate attempt clock, idle limit and retry reason. The failure and partial usage (at least 3,261 tokens) survived the upgrade. Neither run wrote files.
- 1386 caught an ambiguous hint from “this test file”. 1387 passed the corrected source-selection test and the application CLI, chat provider, CLI output and HTTP CLI contracts serially. 1388 passed 1,017 browser/editor tests. 1389 passed POSIX session model persistence, isolation, conflicts, reset and redaction. The installed executable SHA-256 was `90ee0f298fae35cbcca45f8c2b5806455a205a803061f460aec6dbff003f8168`. The installer checked the saved build inputs and restored the preview on port 5173 with matching index bytes.
- 1390 `e126555c39354dd8976bce8aa77d69bb` repeated the original request in Edge. The read receipt now shows offset 213, 44 lines, no more pages, matching source hash. Independent inspection placed the describe block at line 213 and EOF at line 256. The hint is lexical and limited to ordinary JS and TS .spec and .test files with a unique matching describe call. It preserves explicit source ranges and falls back to the default page on ambiguous matches.
- 1390 generated a valid edit proposal. Edge reload retained the pending operation `28e4e0aabed3acce2d1af8af6b6bb3c1`. Review showed it would replace an existing test. Denied in Edge. State became cancelled, the original bytes and the rest of the inventory matched, and Send was available. This was a correct denial, not successful completion of the task.
- 1391 `3ffeaa7ee4fc4beeb341301581c63546` asked for a separate insertion preserving the existing tests. It read the correct 44 lines, then received a provider stream error. No operation or change resulted. Edge showed unavailable counts and an explanation of the discarded reply.
- 1392 `d6c25f523a12439da8728685f68f15c9` asked for the first test in the suite with a single edit. The reviewer showed zero removed lines and 16 new lines at 214. Approved `fd0824e90e1c1c3ac549b18e19197cae` under Default. xMind reported it had saved the edit and stopped. Removing the inserted lines in memory recovered the original file exactly. Independent Vitest passed 31 tests. TypeScript 6.0.3 with Vue's tsconfig reported TS18047 on the two new property accesses at lines 223 and 225.
- 1393 `de24b47cb89a4873bce0133d05d9bcfb` asked xMind to run the baseline command and report the count without edits. Following an empty stream, the command approval showed the exact Node executable, cwd, and literal arguments. Allowed `b420e635c918b6a7314ef0d3264c3702` once. Activity showed exit 0 with 31 passed and 0 failed. The final answer reported 31 passed. During this final model call the UI accepted one queued repair.
- 1394 `ddbde6ef35cd81299df2f5218280a70f` started after 1393 completed. It read lines 213–230. The agent rejected a nonmatching old_text before approval (content_conflict), then received an empty stream and empty JSON. 1395 `ad65ac92ff9a48a180017c5065acef82` narrowed the read to 223–225. Both replies were empty. The file retained its post-insertion hash `1b6d69241f97a3030cd08f35b0a5c858133696ae9482bd7ec971f5b7fb47f906`.

## Fresh session comparison

In Edge, fork before the first message, keeping the same workspace, provider, permissions and model. The new session `55060cc3b440be354e3e7f61ef4e3eec` showed an empty history. Repeat the exact 1395 request.

> Read lines 223-225 of packages/shared/__tests__/normalizeProp.spec.ts. In those three lines only, change result.class to props.class and result.style to props.style. Make one edit and stop.

1396 `0837e7de0f3749f48a2f22a3dbb36f8b` proposed the exact two substitutions in one request. Approved operation `4e51c9dfee895fdd63743cb8bcb5c218`. Verified only those two accesses changed, the identity assertion remained, and removal of the inserted 16 lines in memory reproduced the entire baseline. This comparison does not establish the cause of the earlier empty replies.

The repaired SHA-256 was `14627f3d033907eec2b3d60608a16ae438575224712cc108443a514f78d9ce2f`. Independent Vitest passed 31/31. TypeScript returned zero diagnostics for the affected file. The full Vue project check also exited 0 with an unused incremental state path outside the checkout.

```sh
node node_modules/typescript/bin/tsc --incremental --noEmit --tsBuildInfoFile "$D/props-1380.1397.tsbuildinfo"
```

1397 `b025bdad194749338f3f1a4c59cce2cc` repeated the Vitest request in the new session. After an empty first response the agent proposed the exact command. Reviewed and approved `3759c9e51fe6b8fb7a7c298757a74e57`. Edge reported 31 passed, 0 failed, exit 0. SQLite showed one successful edit and one successful command in this session. The file and other 32,885 entries remained stable.

After reload, Edge retained “31 tests passed” and the Metrics tab matched schema-validated CLI usage for the new session. Two turns, four requests, one retry, zero failed or cancelled turns. Input 5,870, output 260, total 6,130, cached input 0 reported on all four requests, model time 129,812 ms and total turn time 152,360 ms. The original failed runs remain separate.

The outcome required follow-ups and a fresh conversation. The tests cover a Mac integrated worktree, one Vue test file and one project type check. Repeatability, broader language and test framework handling, other operating systems and recovery without additional user guidance remain open.

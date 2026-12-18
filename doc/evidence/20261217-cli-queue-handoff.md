# Queued CLI follow-ups during Edge runs

On macOS arm64, use the existing Vue benchmark, default access and
CantorServe gpt-oss-120b-4080x2. Open the [two CTest turns](20261217-ctest-recovery.md)
in Edge, session `d0098d4233ac97059bb02133d84250fe`. Start a question in
Edge, attach with `/watch RUN_ID` in workspace-scoped xMind chat, then
type a follow-up during generation. Reload Edge before the first answer.

## Reproduction

Turn 3 (`0bd0c109bb914279ae66757c677a93c3`) compared the previous test
runs. The CLI asked which test ran twice. Edge showed one pending prompt
before and after reload. The server claimed
`inbox_11541930a972cfae5441c432ca9940f3` once, but the console returned
to the prompt early. Observing turn 4 (`d6fc574a3212b1c0386f094ced1605c1`)
required a manual attachment. The fastClaim fixture reproduced the
missing queued_run record before the fix.

## Retest

Updated Mac executable SHA-256
`7412ce109634ac6858ad175160637949fedc7b8802e6e519e1e56bf79e0c075b`.
Backup quick_check passed. Restart preserved 1,985 runs, 8,499 messages,
117,845 events and 1,154 operations. Edge reopened the managed cinema
preview with 1,593 entries.

1. In Edge ask “Using just the saved CTest results in this conversation,
   which test ran only once, and what was its result? No tools or edits.”
   Turn 5 was `141754bf40914718b8dc03b533bc938b`.
2. In the attached CLI ask “What is the exact name of the other test?
   Reply with just the name. No tools or edits.” Edge showed one prompt
   before and after reload. Inbox ID `inbox_317a7c36fe410a1112f79893f7624ca6`
   had workspace revision 1. The matching user message count went from
   zero to one on claim.
3. The console printed the compat pass and automatically followed
   `472a33d197d0ae1739b290d0a01201f3` to completion. The answer was
   `xlang3_cli_pickle_interop`. Both turns made one call each without tools.
   Edge showed 1,431 input, 29 output, 0 cached and 25.12s for turn 6.
4. All six runs completed. Summing prompt_tokens, completion_tokens and
   prompt_tokens_details.cached_tokens across eight model.usage events
   returned 13,605, 743 and 0, matching Edge. This sample covers zero cache
   only.

## Automated checks

Run from the repository root with BUILD set to a configured native build
and WORKSPACE set to an existing POSIX project.

```sh
ctest --test-dir "$BUILD" -R '^native_(http_cli|cli_output|posix_commands|session_inbox|web_request_queue)_contract$' --output-on-failure
node --input-type=module -e 'import {verifyChatQueue} from "./Native/tests/cli_chat_queue.mjs";await verifyChatQueue(process.argv[1],process.argv[2])' "$BUILD/Native/xmind" "$WORKSPACE"
```

Five contracts passed. After adding the changed-identity rejection case,
both standalone and scoped fixtures and the HTTP CLI contract passed again.
Lost receipts and malformed responses were simulated locally. Zig 0.15.2
compiled cli_main.cpp for Windows x64 and Linux x64 and arm64. LLVM
verified COFF and ELF headers. Linking and execution there remain unverified.

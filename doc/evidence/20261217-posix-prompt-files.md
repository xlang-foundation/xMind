# Sending workspace files in Edge on macOS

On December 16–17, 2026 (Pacific), the arm64 runtime served the existing Vue benchmark in Edge with Default permissions and CantorServe gpt-oss-120b-4080x2. Session `1ef86f4bea0a34285dded58786050d3b` began with an empty conversation. All prompts came through Files and the WebUI composer.

The runtime SHA-256 was `dfbe09b36846e94e7aa6541b658a636deaf204130a5fb6c4c9033e43d06e62cc`. Nine serial contracts passed in 44.92 seconds covering requested sources, browser sessions, application CLI, POSIX MCP and commands, model requests, CLI output, HTTP CLI and permission waiting. These results apply to macOS only.

## Replay

1. Attach `cinema/名字 filter.mjs` and ask how whitespace and hyphens work. Run `5b8ea510098944faa3d9974e0aa86c25` used one request. Its answer incorrectly included figure and en dashes.
2. During that request, queue a question about the exact test inputs in `cinema/filter.invalid.test.mjs`. Run `89acfd0f7bca1bea1d2892e93c82e34c` claimed the item once. It used two requests and a redundant file read. It correctly reported false for null, 123 and undefined queries with name Ada. After reload the two turns showed 5,462 input, 348 output and zero cached tokens. CLI watch and diagnostics replay for both runs omitted source bodies.
3. Reattach the source and ask for exact Unicode code points. Run `2a486821d7eb4485a5c06e794ddcdf63` corrected the answer in one request. Independently importing matchesName and comparing A-B against the five variants confirmed U+002D, U+2010 and U+2011 match while U+2012 and U+2013 do not. Running `node --test --test-concurrency=1 cinema/filter.invalid.test.mjs cinema/filter.test.mjs` passed all 12 tests.
4. During step 3, queue a request for the header of `packages/vue/dist/vue.global.js` (over 512 KiB). Run `87d179472c22035146390dd61429405c` failed once with zero model calls. Its persisted attachment had unavailable metadata and no content. Direct Send with the same file preserved the draft and selection, displayed the size limit and created no run.
5. Clear the test draft, attach both small files and ask whether the tests cover non-string names. Run `c5ca8a4766054feeaa10975f69fd41c9` started in the same session.

## Data checks

Read the session's user messages in sequence from SQLite in read-only mode. Compare each valid attachment's content with the UTF-8 workspace file. The first two files and the pair after recovery matched byte for byte. Queued paths are read when the turn starts. To request another exact review later, attach the files again. The runtime stores snapshots locally and omits earlier attachment bodies from subsequent model context.

## Multi-file outcome

Step 5 failed after 54.88 seconds with `chat_action_unavailable`. No tool executed. This diagnostic covers several invalid action shapes and does not identify a specific tool. This remains a reliability failure.

Reattaching both files and asking “Which argument to matchesName has no invalid-input test, and what should happen if that argument is null?” succeeded in run `0fa7407121be4d6fa31a53edbe1b941d` after 111.7 seconds. The answer identified name and false. An independent Node assertion confirmed matchesName(null, 'Ada') returns false. This was a manual follow-up.

After reload Edge displayed six turns, two failed turns, six requests, zero retries, 13,232 input tokens, 763 output tokens, 0 cached and 13,995 total. All valid snapshots matched, and the cinema file digest list retained SHA-256 `bd43676aa8f907c7ae40b54f7ebb2e6f2655b1cb72c3eb1ac19a1cef3c283eca`.

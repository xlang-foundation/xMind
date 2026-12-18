# Discovering the project type check after shared tests

The [previous Vue follow-up](20261217-vue-follow-up.md) attempted a
nonexistent script and then emitted build files during type checking.
Change 503ee414 keeps inspection available after an observed, successful
npm, pnpm or Yarn test when the user mentions type checking. The model
still selects the proposed command. There is no automatic script execution.

The first test build failed on an unqualified JSON type. The next test
constructed an invalid answer-only request with tools attached. The corrected
test uses the production restriction helper. Five focused contracts passed
in 23.21s (requested source, web stream, web request queue, POSIX commands
and chat provider). These cover projection with a prior edit and negative
cases including mismatched IDs and nonzero exits.

macOS binary SHA-256
`a9adcb847c87ee42f6e64711e1e499c7f7b639dc560327e606b7b5befe0d7ee4`.
The database backup passed integrity checking. Compared before and after
restart, all 1,931 runs, 8,342 messages, 114,921 events, 1,111 operations
and 123 inbox records remained present. The managed preview returned HTTP
200 and Edge displayed 1,593 entries after restart.

## Fresh verification in Edge

Used /new in the same Vue workspace, Default permissions, CantorServe
gpt-oss-120b-4080x2. Session `ca0cde171bad0a33f9fd01b3dac628ab`,
run `56aa0a6795ef4559904fc2ab665c996d`. This isolates verification from
the previous conversation. It does not repeat the edit.

> Please run npm test -- shared, then type-check the project. Tell me which checks passed. Leave the source files unchanged.

Operation `38d5c9c99f71cc2410140f28bc0ddbc7` ran the requested npm test.
Vitest found 180 tests, with seven snapshot failures in the emitted
`temp/packages/shared/__tests__/codeframe.spec.js`. An independent run
outside CI wrote nine snapshots under temp and passed 180 tests. This is
a contaminated result. The model guessed `npm type-check` after the failure.
Denied `48c1c5c9a5c8d6556da7e9f458cf119f`. Edge retained the cancelled run
(4,383 input, 88 output, zero cached, 1m 43.7s).

Preserved the emitted tree separately and restored temp from the backup
made immediately before the prior compiler invocation. The restored file
list and concatenated contents in archive order matched. CI-mode Vitest
then passed 90 tests across seven files. No source edits were made.

## Same prompt after restoration

New conversation `59352bdd688040c6b17700a94969a269` in the same workspace,
run `90d23fb0de074c8197fee4f05522104c`, same binary. Operation
`28a976f7a769f17edcd4f9b3e45f9fa7` ran `npm test -- shared` and passed
all 90 tests (1,194 ms process time).

The next streamed completion and document retry both returned empty actions.
The run failed before type checking. Usage across three requests was
6,223 input, 138 output, zero cached. Edge retained the successful test
receipt and offered the recovery report.

## Revised guidance

Change b683ff91 includes nonzero test exits while retaining failure
diagnostics. Change d2bb3d04 demonstrates the literal read action and adds
the verification-only request to the contract. No permission changes.
Five focused contracts passed in 23.60s and again in 23.34s on the final
build. Replaced the service with SHA-256
`a5d0faa64dc1e414e021dae25e60b6186a917322a035a24b55349e283c1e68de`.
Integrity passed and comparison found zero missing or changed rows among
1,935 runs, 8,354 messages, 115,042 events, 1,115 operations and 123
inbox records. Edge reloaded all 1,593 preview entries.

Same prompt and Default permissions in session `82b8968395676c5bf5c2bc7168d4a5b0`,
run `d8d2b333f6214897a37e2e0d18ba51ba`. Approved the two commands individually.
No manual hint about script names.

1. `baa3b965a2e5833acdb5a74ac472cef8` ran `npm test -- shared`, 90 passed.
2. `54e4b5ff6821cd3091a94fb923b45b26` read the first 96 lines of
   `package.json`. Its SHA-256 matched the workspace
   `00627823a4c679803a367d83171820b061492dd380c604a5e7a40a2cb9faed42`.
3. `b4b638b5fba51b129192f065d7be497c` ran `npm run check`, exit zero in
   4,884 ms. The script runs `tsc --incremental --noEmit`.

Independently ran `CI=1 npm run check` then `CI=1 npm test -- shared`
to detect duplicate test discovery after compilation. Both exited zero,
seven files and 90 tests passed. No JavaScript files under temp.
The tracked diff SHA-256 remained
`2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0`.

Edge displayed both command exits, 90 passed and no source changes.
The four usage receipts sum to 11,942 input, 209 output, zero cached and
12,151 total tokens, matching the UI. Elapsed time was 3m 37.5s.

This is one successful verification-only run on macOS. The failed-test
branch and prior-edit path on this binary have focused native coverage
only. The model can still choose a different command. Empty responses
and cross-platform repeatability remain open.

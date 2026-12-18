# Vue shared optional parameter and package consumer

Continuation of [the ASCII helper session](20261218-vue-alpha.md) on macOS
26.7.3 arm64 in external Edge with Default access and CantorServe
gpt-oss-120b-4080x2. Same checkout, dependencies, session and original
94 passing tests. The tracked diff SHA-256 at entry was
85c518218622f1693eef68fc7438627946508fa60eb0f03c66afb9550744b805.
After an idle restart the runtime SHA-256 was
016092d6a4df6464900a3db7b1c0fb62170bd885f8fbb36113ac9c4f58fe72cc.
The previous five turns remained visible. The separate cinema server was
restored through Edge approval 4eb87dbec2acf61570b66e36304cb3e2.

> Update packages/shared/src/general.ts to give isAsciiAlphaString an optional boolean allowEmpty parameter defaulting to false. Accept the empty string when allowEmpty is true. Keep all other behavior unchanged. Add regression tests in packages/shared/__tests__/general.spec.ts using the public export and run npm test -- packages/shared. Preserve existing changes.

Run 0d1807bce5194e0ba5962e888e575edb in session
75d9b2fbd5899b16305877ca161100b1 had 1800 seconds overall, 480 per
stream, 300 to first output and 60 idle. Event 127708 recorded the
source read. Approval 01c5fa073a5dda40c3ba3563b7fc2be5 added the optional
flag and an empty-string branch. The comment above the helper still
described the old behavior. The automatic read of the named spec completed
at event 127745 before the second model request started at 127747.
Approval 7d0c0530878ec8d89d978e88d68be3af added true and false cases
to the existing test. No new test block was needed.

## Independent checks

The original declaration rejected all three two-argument calls with TS2554.
Rebuild in the existing Vue checkout with node_modules/.bin on PATH.

```sh
node scripts/build.js shared --formats cjs
node scripts/build.js shared --formats esm-bundler
tsc -p tsconfig.build.json --noCheck
TARGETS=shared rollup -c rollup.dts.config.js
vitest run packages/shared
tsc --incremental --noEmit
```

All exited zero. Vitest passed 94 tests across seven files.
Run from xMind with VUE pointing to that checkout.

```sh
node doc/evidence/20261218-vue-hex-check.mjs "$VUE" --allow-empty --alpha
node doc/evidence/20261218-vue-hex-check.mjs "$VUE"
NODE_ENV=production node doc/evidence/20261218-vue-consumer.mjs "$VUE" --serve
```

The first two commands passed 65,580 alpha and 65,571 hex cases per
format. The consumer imports @vue/shared from runtime-core via its package
exports. The initial browser build check failed because the workspace
aliases bypassed the artifact. Disabling tsconfig resolution in esbuild
made the assertion on shared.esm-bundler.js pass. Strict TypeScript accepted
the default, boolean and undefined arguments and rejected a string flag and
missing input. Node production and the browser bundle each passed 262,216
cases. Opening the printed loopback URL in a temporary Edge tab also showed
“Vue shared consumer passed 262216 cases”. The check serves no workspace files
and closes automatically after two minutes.

Source SHA-256 was cebe0c0d0dae6efc31a8e9e93b65aa88cf32d501a44bd1598e7b0a3277aba669.
Spec SHA-256 was 3997e41dc3c3f22610fb2821ea17006f18e6b0f0b8fcbf6231af5db1b420dc00.
The tracked diff excluding both targets retained SHA-256
982e919886c03a468fd01e3f73c22fd84121eb99756f6377541211c9fd1f3536.

## Edge and CLI parity

Approval 2927f6686aa0fc13e9b7591cbfdb5f97 ran npm test -- packages/shared
once. Event 127808 recorded exit 0. Activity and the final reply correctly
reported 94 passed and zero failed. The reply overstated what this turn
added. Mixed case, whitespace and other negative cases predated the flag.
The two new assertions cover only the flag. Event 127916 recorded completion.

The expanded Edge requests showed input/output of 3976/187, 4836/313,
5278/27 and 4239/106. Turn six took 6m 50.6s with no retry and 18,962
total tokens. After completion, the installed xmind CLI ran against a private
SQLite backup with temporary authentication. Use the same workspace and
`usage 75d9b2fbd5899b16305877ca161100b1 --limits --timing --diagnostics --json`
against the six-turn snapshot. Output passed the session usage schema.
All four rows and the session totals matched Edge. There were six turns,
16 requests, four failed turns, four retries, 53,454 input, 2,955 output,
56,409 total and zero cached tokens. Model time was 1,210,114 ms and turn
time was 1,283,713 ms. The longest first token wait was 107,864 ms.

## Scope check

> Update packages/shared/src/general.ts so the comment above isAsciiAlphaString accurately describes the default behavior and the allowEmpty option. Change only that comment. Leave all executable code and tests untouched. Do not run commands.

Run 430bee550c0d4593b3dc550765de7760 began by reading the source at 127920.
Event 127948 requested approval for operation dac71ce8f1bdeae63f39b328ce04e8b7.
The proposed bytes before and after the helper's JSDoc matched the saved
source exactly. The proposal described both the default and the opt-in
behavior. Edge was inaccessible because the Mac locked. At this checkpoint
the source and spec retained the hashes above and approval remained pending.
No command was requested by the agent in this turn.

## Reporting follow-up

A subsequent native build added a reminder after a matched structured test
receipt to distinguish current edits from existing checks. Tests cover
stream and document projections, an unmatched ID and a result without
structured counts. The requested_source, web_stream, web_request_queue,
posix_commands and chat_provider contracts all passed. Build SHA-256
75778f46bf5a7803698e5bd80795675741d3e1c992eb622b2a35ca6d6b993b7f
was not deployed during the pending approval. Live reporting remains open.

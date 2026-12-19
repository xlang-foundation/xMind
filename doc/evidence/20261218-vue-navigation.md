# From the repository root to an observed source file

Repeat [the same Vue request](20261218-vue-discovery.md) from a fresh session
in installed Edge on this Mac. Retain that checkout, existing changes, profile,
model, Default access and time limits. Use the private owner on port 56384.
The earlier failed runs remain available. No provider settings changed.

## Contract

A feature discovery request can continue through up to six adjacent matched
list_files receipts. Carry forward only directories returned by the preceding
listing. The current directory must match its call and every tool ID must be
unique and matched. A truncated listing still supplies real choices. It
does not establish absence. Reject unlisted paths, path separators in child
names, mismatched kinds, command text and multi-line replies in the selector.
An accepted choice produces one proposal for a directory listing or a
120-line read. The native agent retains its permission and workspace checks.
A read ends the selection sequence.

In the isolated Mac build synchronize Native/src/cantorserve_actions.hpp,
Native/src/chat_provider.cpp and Native/tests/chat_provider_contract.cpp.
Run the following in order.

```sh
cmake --build "$build" --target agentflow_chat_provider_contract xmind -j 4
ctest --test-dir "$build" -R '^native_chat_provider_contract$' --output-on-failure
ctest --test-dir "$build" --output-on-failure
```

## Edge and native evidence

- The first version asked for a bare path. Binary SHA-256
  `0aab0b7901d8b38d3a0a6504a3c2061f143e38401a6d1652d4a135df5f4f8f6c`.
  All 58 tests passed in 90.72 s. Run `fd6f074a165149a0a22ed76f217baa3f`
  still failed after the root listing. The document and stream replies
  were empty. Edge showed 3,366 input, 144 output, zero cached, 3,510
  total and 85.1 s. The original Vue diff remained intact.
- The second version asked for a DIRECTORY or FILE label and an exact
  path. Binary SHA-256
  `4861a9603b6355413c6367184a6e3070255b63a99cb33399c3b6501ace0df2c8`.
  All 58 tests passed in 90.91 s. Session
  `352bac5f700911b25d472587e4f91813`, run `44db6b73ee3140aa860d1b5946315e2f`.
  One Send in Edge. The opening stream was empty. The retry selected
  the root. Independent checks against the ordered SQLite tool messages
  and the local filesystem verified each subsequent selection.

| Completion event | Path | Observation |
| --- | --- | --- |
| 128619 | . | First 64 entries, truncated |
| 128631 | packages | 13 entries |
| 128645 | packages/shared | 7 entries |
| 128659 | packages/shared/src | 16 entries |
| 128673 | packages/shared/src/general.ts | Lines 1–120 |

The SHA-256 recorded at 128673 matched the starting source digest
`886c24f66d0cffbbb824ff60742d016d8b85272b55938de6be745246d40bf7bb`.

After this read, the stream and its JSON retry were empty at 128687
and 128696. The second run failed with 12,425 input, 302 output,
zero cached, 12,727 total tokens and 258.2 seconds in Edge. Its first
post-read request used 4,177 input tokens, its retry used 4,011.

## Edit recovery

On a document retry after a verified listing chain and source receipt,
project the original user task and the exact source into the provider
request. Keep the full history locally. Verify the path against the
last directory, match operation IDs and workspace identities, label
partial pages and restrict proposals to an edit of that file. Preserve
the existing approval, version and occurrence checks.

The next binary SHA-256 was
`b9965b2477417bf65b9ae5aeb020a7fa1d2570da80afeba8a0cd5f4c55817a87`.
The provider contract passed in 3.83 seconds. Repeat in Edge session
`0e1d8473576691509d51d2573006e0a0`, run `93462214073046cba46e6c1c97761c79`.

All 58 native tests passed in 90.67 s. Events 128723, 128735, 128749,
128763 and 128777 repeated the same verified traversal with the same
digest. The next stream was empty (4,177 input, 55 output). This time
the retry used 1,489 input and 525 output tokens and proposed a nine-line
addition. Before approval I matched the entire proposed before-content
with the checkout and reviewed the unified diff. In Edge I clicked
Review pending action then Allow edit. Operation
`2973f9e45a090a767a28088e6230c012` succeeded at 128805. The resulting
file matched its proposed SHA-256
`70d1dc22b3d4abd5cf96e1360db3e79a234e90695aaef8d59f43458e90c4a16e`.

### Independent grading after the first edit

With the project node_modules/.bin prepended to PATH, use the following
in the existing Vue workspace. These checks are separate from agent work.

```sh
node scripts/build.js shared -f cjs
node scripts/build.js shared -f esm-bundler
vitest run packages/shared
tsc -p tsconfig.build.json --noCheck
rollup -c rollup.dts.config.js --environment TARGETS:shared
tsc --incremental --noEmit
```

All 94 existing tests across seven files passed. No test edits had been
made yet. The declaration exported (val: unknown) => boolean and a strict
NodeNext consumer compiled with a path under packages/runtime-core.
The top-level type check passed. The runtime-core consumer required
@vue/shared in development and production, passing 25 cases each
including boxed strings, numbers, null, undefined, whitespace, full-width
digits and long inputs. In the ESM build every UTF-16 code unit was put
between 0 and 1. Only 48 and 49 were accepted, passing all 65,536 checks.
Node emitted a module-type detection warning when importing this artifact.

xMind then listed packages/shared/__tests__ at 128818. The listing
contained general.spec.ts. The stream and document replies were empty
at 128833 and 128842. The run failed at 128844 before writing tests or
running them. The approved change remained saved across the failure
and a restart of Edge. Across 11 requests SQLite recorded 25,055 input,
925 output and zero cached tokens. This does not pass the Vue track.

### Assisted follow-up

In the same Edge conversation, submit the following once.

> Add tests for isBinaryString in packages/shared/__tests__/general.spec.ts. Check valid binary strings, non-strings, the empty string and invalid characters. Then run the shared tests and report the result. Keep the implementation unchanged.

Run `db7ddf8045dc4fdabe0104fbb1a63249` read the first 120 lines of the
test file at 128848. Its digest matched the unchanged starting test file.

The first assisted follow-up failed at 128872. Both the stream
(2,900 input, 95 output) and the document (2,734 input, 50 output)
contained empty text. No operation was offered.

I added a document-retry path for an explicitly named and observed
JavaScript or TypeScript spec or test file. The path has to match the
request and read receipt and edit_file must be available. Tests cover
a mismatched path, a missing edit tool and preservation of the pending
test-run instruction. The chat provider test passed in 3.90 s and
all 58 tests passed in 90.97 s on binary SHA-256
`393100c36bffb787fd7b1f1f8dce9a714c9ded2ae5e776c70e88b0cae0a1351d`.

Repeat the same follow-up in Edge in the same session. Run
`c57d92feb8e34f65be2fa07e77dd2191` read the unchanged test file at
128876. The first stream yielded an edit with unverifiable anchors.
xMind rejected it at 128962 without offering or applying it and
requested a correction over the streaming route at 128964.

That stream was empty at 128976. The document retry used 1,645 input
tokens and 423 output tokens. It lacked a valid edit terminator
(edit_end at 128985). The run failed at 128987. Edge showed 7,633
input, 1,392 output, zero cached, 9,025 total and 402.2 s. No test
edit was approved or applied and xMind did not run the tests.
The unit test for a correctly targeted retry passes. The live attempt
does not demonstrate successful test generation.

Post-run comparison with the saved starting diff verified that removing
the approved nine-line addition in memory reproduced the original file
exactly and all other tracked changes were byte-identical. The session
had one successful operation and no pending approvals. The Vue gate
remains open. The next failure to address is reliable generation of
an import and test together without asking the model to reproduce
multiple source blocks.

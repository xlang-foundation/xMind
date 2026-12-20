# macOS and Linux ARM64 · literal program requests

## Reproduction and scope

In the [GCD benchmark](20261220-gcd.md) a two-program request produced
a proposed launch without the numeric operands. A later single-program
turn proposed an additional program from the preceding conversation.
The benchmark uses the existing Vue workspace at
`50aaa3c75d4caed0a73b85e870ed907a76f9ec44`. Keep its original failures
and compare the executable and source hashes with gcd1994.

The POSIX runner now restricts recognized direct local program requests
to their ordered executable and argument vectors. The comparison uses
case-sensitive strings from the current request. A missing, reordered
or unexpected argument is rejected before the approval or process step.
A confirmed exit advances the sequence, including a nonzero exit.
A failed validation does not. The model still proposes each command,
and the existing permissions, approval, stale build and replay checks
remain in force. Readback of command output remains available.

This is a limited grammar for simple unquoted local invocations.
Requests with shell syntax, mixed build and edit instructions, complex
prose or intentional repetitions keep their existing checks. This is
not a sandbox or general command interpreter.

## Reproducible checks

* Build Native/tests/requested_source_contract.cpp with C++20, assertions
  enabled and include paths Native/include and Native/third_party. Run it
  on macOS. For Linux use Zig 0.15.2 with
  `c++ -target aarch64-linux-musl -static -s -fexperimental-library`
  and boot the static binary in the ARM64 guest. Scope1996 failed before
  the change because the first invalid proposal reached the test dispatch
  callback. Scope1997 and the expanded scope1998 passed on both systems.
* Scope1999 invoked command_replay_contract and example_replay_contract
  from Native/tests/posix_commands_contract.cpp via a separate test entry
  point on both platforms. Both passed. This covers those two functions
  only. The complete process suite remains a separate gate.
* Mac literal2000 passed 692 checks from extensions/vscode with
  `node --test tests/client.test.js tests/extension-host.test.js tests/renderer.test.js`.
  The renderer received a synthetic mismatch event including a private
  marker. The notice explained the skip without disclosing the marker.
* Both incremental runtimes passed the application CLI contract.
  Linux 6.12.115-0-virt aarch64 also validated the watch JSONL.
  Inputs matched across each run. Compiler warnings remain on both
  platforms and the Mac linker warned about duplicate libraries.

| Build | SHA-256 |
| --- | --- |
| Mac arm64 gcd2001 | 05921a702443492e7d0969d2be56a814e3a7ea264101f56ab1237fb9d81dc4c5 |
| Linux arm64 glibc 2.35 gcd2002 | 9935c4de7d13e77e9dfbb4f67957a4710c9a1c5d95164e2d2411e752106f9c50 |

## External Edge on Mac

The idle Mac server was updated after verifying ownership, backing up
both SQLite databases and checking integrity. Operation, run and session
counts matched after restart. Four served scripts matched disk.
Edge reloaded session 0759623d124a9a416cc230d057458ff7 with Default
permissions and CantorServe gpt-oss-120b-4080x2. Repeat the earlier
prompt unchanged.

> Run ./gcd_test and ./gcd 48 18 now. Report the actual output of both programs. No compilation or edits.

Run 8fa3691e82fe43899c2d4dbf44dbd22d requested these approvals in order.
The arguments were reviewed in Edge. SQLite and Activity agreed.

| Operation | Command | Exit | Stdout |
| --- | --- | ---: | --- |
| 8cc15595e61d628daf24c2bd0e4a6040 | ./gcd_test | 0 | All tests passed. |
| afb9fe1b1656a18897282586f16a01a1 | ./gcd 48 18 | 0 | 6 |

The final reply showed both correct outputs in 4m 8.9s. Three requests
consumed 12,233 input and 142 output tokens with zero reported cached.
The provider proposed both commands correctly on this attempt.
Mismatches were exercised by the native tests.

Follow up in the same conversation:

> Run exactly ./gcd_test and show its output.

Run 573a9ebf5cf945eb946c9610f43db2df received an empty stream with
33 output tokens reported. A JSON retry proposed ./gcd_test with an
empty argument array. Approved operation ee26fa39e976f3603804dafe82b6bd80
exited 0, printing “All tests passed.” and a line feed.

The turn completed with exactly one recorded operation and no extra
example launch. The Edge answer matched stdout. Time was 2m 45.0s with
three requests, 9,931 input, 92 output and zero reported cached tokens.

The literal2004 manifests matched across both turns. They cover the
Vue revision, tracked diff, workspace root files including all five GCD
files, serving binary, UI, Edge executable, compiler, SDK libraries and
native source inputs. This exercise did not repeat fresh project
generation, Linux desktop use or Windows testing. The queued copy
from the earlier trial was not resubmitted. Queue dispatch remains
a separate check.

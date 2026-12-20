# Context-limit recovery after a file changes

Edge 159.0.4402.72 on the Mac drove a Mac runtime and a Linux ARM64
guest separately. The model endpoint was a local TLS test server. The
actual agent, permission checks, file edit, command and CLI ran on each
target. The independently rerun Node suites passed six tests on each.

## Behavior

After a typed HTTP 400 input-limit rejection with no output and a
reported limit of at most 4,096 tokens, the direct POSIX agent attempts
to shorten the existing request. It compares message content and tool
argument bytes. It retries only if that projection shrinks, at most
once per run and within the original call count and time budget.
An irreducible rejection retains its HTTP code and context-limit reason.
No new automatic inspections are needed to construct the retry.

| Target | Private log stem | Edit run | Rejected → retry |
| --- | --- | --- | --- |
| macOS | switch1304 | cff11a68448741a3a46c3b88d2c054d6 | 6,697 → 2,926 |
| Linux | switch1305.handoff-context | 4850151c882e436ab5487e2cdce44ecd | 6,234 → 2,485 |

Sizes here are UTF-8 bytes of the messages array serialized by the
test server. They are independent of the internal comparison. The
reported 4,421 input tokens and 3,072 limit are injected test values.

## Reproduction and checks

Use the private benchmark state directory and the handoff test binary.
Run `node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" context`
with the SDK bin and browser source directories. For Linux use
handoff-context in [check-linux-web.zsh](../../Tools/check-linux-web.zsh)
with --contracts. The guest run isolated this scenario with the existing
journal image and updated executable and web assets. Require CONTEXT EDGE
PASS and CONTEXT JOURNAL PASS, plus XMIND GUEST PASS on Linux.

1. The [fixture](../../Tools/context-handoff.mjs) sets repository guidance
   and asks for a marker in a clamp implementation. The first turn uses
   a provider-requested read and answers PX-401.
2. The follow-up asks for a plan, reversed bounds support, preservation
   of the new marker and both test suites. The fixture replaces its own
   source with a version carrying CX-781 before the plan is published.
3. Reject the next request. Verify the new projection retains root
   instructions, first answer, pending task and four-phase plan. A
   digest reference replaces the historical inspection group. The new
   read must match the changed file. Check the actual approval diff and
   both test paths in Edge before approving.
4. Check the final bytes, exactly one replacement and one command, plan
   revisions 1 through 4 and the last plan after reload. Both complete
   source reads remain in SQLite. CLI usage shows two and six requests,
   with a single context retry on the second request of the edit turn.
5. In a separate session reject a no-tools prompt with no compressible
   history. Require one failed call and zero retries in both the journal
   and CLI. Edge must explain the context limit. The existing benchmark
   and nested xlang3 checkout retained their Git snapshots.

The earlier Mac trials 1297–1299 used an automatically prepared page
which was absent from the next turn. Trial 1299 exposed identical
2,651-byte message lengths before and after rejection. Trial 1300
demonstrated a compressible stored read. Trials 1302–1303 exercised the
fix before the final CLI and stored-source assertions were added.
The shared browser and editor suite passed 1,271 tests with zero skips.
The restarted Mac development service passed the Edge smoke check.

| Input | SHA-256 |
| --- | --- |
| Mac service | `8d5055d7ce9469adf72da0bfb3df784043001d3e82218bfc42339f0d7a1abea0` |
| Mac handoff executable | `3eccad8268fbb28769603036aa3236c748c77ee1719453329838839c6fd9639b` |
| Linux executable | `ba6c1ba1c2a4f7475c757f281cc61a1b50d5951a6beebd9d515c0861306d0176` |
| chat.js | `1b07b8d4a945a42df61ea3665be96cee50b4af4ec4b1937b8bf76d0cafe39eaa` |

Full checkpoint compaction, restart with a pending plan, worker retirement,
live generation and Windows qualification remain open.

Live model discovery on the Mac returned HTTP 504 after 30.419 seconds (availability1308). Edge showed the timeout and retained the selected model and enabled Send button.

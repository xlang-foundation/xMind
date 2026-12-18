# Preserving historical stdout in CantorServe follow-ups

Change 974be5f9 shortens the provider copy of command observations.
It keeps UTF-8 output verbatim and requires matching byte counts for
the channel, retained data and complete artifact, a matching operation
ID and a retired process tree before flattening nonempty channels.
The history window is still selected before compression. The change
does not widen access to saved outputs or modify the database.

## Native verification

The same five [focused contracts](20261217-command-recovery.md) passed
in 23.36s. Tests include Unicode, CRLF, escaped quotes, embedded NUL,
nonzero exits, unmatched call IDs, partial data, extra fields and both
normal and retry projections.

Used the six run_process receipts from session
`82b8968395676c5bf5c2bc7168d4a5b0` through the third turn. Read tool
message content with the embedded SQLite adapter, excluding the manifest
read. Compared compact JSON byte sizes for the original, the former
empty-channel projection, and `compact_command_channels`. They measured
6,040, 5,668 and 5,090 bytes respectively. This saves 578 bytes (10.2%)
of previously projected receipts, not 10.2% of the entire prompt.

The first measurement assumed all channels were complete and failed
on an object-valued excerpt. The corrected check verified this receipt
was identical to the old projection. For the other five receipts, restored
the duplicate artifact operation ID and rebuilt the UTF-8 objects with
byte_count and retained_bytes equal to string byte length. All five
matched the original serialized JSON exactly. No commands were replayed.

## Live check

Installed macOS binary SHA-256
`c6426ab6b97a68680153a1a35e8f7e762cea6103d82b00e4f0c337790e96a51f`.
Integrity passed. Restart preserved 1,942 runs, 8,382 messages, 115,587
events, 1,123 operations and 123 inbox records. The managed preview
returned HTTP 200 and Edge displayed all 1,593 entries.

In the same Vue session on Edge with Default permissions and CantorServe
gpt-oss-120b-4080x2, submitted run `acb4704e86694054b3c8e2032d1925cb`.

> No tools. Using the saved output from our last two turns, make a table of the four individual test files, their passed counts, and the Duration in ms printed by Vitest for each run. Which took longest? Use only recorded values and mark missing numbers unknown.

The previous replies included counts but omitted the Vitest Duration
lines. Independent extraction from stdout yielded the following values.

| File | Passed | Vitest duration |
| --- | ---: | ---: |
| general.spec.ts | 5 | 730 ms |
| codeframe.spec.ts | 7 | 49 ms |
| looseEqual.spec.ts | 28 | 298 ms |
| escapeHtml.spec.ts | 5 | 83 ms |

Edge returned all four correct counts and durations and identified
general.spec.ts as the slowest. The completed run had zero operations
and zero tool events, one request, 1,900 input, 222 output and zero
cached tokens. The provider call took 63,035 ms including 39,287 ms
to first token. This was a new history question with a different tool
policy. Its timings cannot establish a speedup over an earlier coding turn.

## Fifth turn with a fresh read

Edge run `26b122e68cb5463791117c8377edf594` asked how
`packages/shared/src/escapeHtml.ts` handles ordinary strings, the five
special characters and an already escaped ampersand. It prohibited
commands and edits. Read `5f3f8b60cb64f19a4325b90ddd98160f` returned
all 69 lines, SHA-256
`77968fa96dda60e9068079f5035f7199df112de99d43c4ab53c0bc0354402368`.
There were no write or command operations. Edge displayed the fast return,
all five entities and the conversion of `&amp;` to `&amp;amp;` correctly.
One request used 3,381 input and 569 output tokens with zero cached.
Provider time was 136,356 ms including 67,231 ms to first token.

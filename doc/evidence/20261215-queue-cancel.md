# Queue cancellation during a live turn on macOS

## Failure and change

Cancel originally waited behind unrelated controller work. An unchanged
queue snapshot could re-enable a pending button, while a failed cancellation
and failed refresh could leave it disabled. A late foreground read could
restore a removed row. Tests for the browser controller, editor host and
shared renderer failed before the fix.

Both hosts now route cancellation separately from ordinary messages and
check the selected session. The renderer binds the pending control to
a ticket and handles failed reads, stale acknowledgements and disconnects.
A read crossing a confirmed cancellation rechecks the inbox before using
it for display or dispatch. A claim that won the race is still handled
by the existing backend protocol. Cancelling a queue item never stops a run.

## Live check

On macOS 26.7.3 arm64, external Edge, existing Vue benchmark, workspace
revision 1, Default permissions, CantorServe gpt-oss-120b-4080x2,
start a new session. No tools were requested or used.

1. Send “Without using tools, give me a short test plan for a C++ command that counts set bits in an unsigned 64-bit decimal integer. Include five inputs and expected results.”
2. While it runs, queue “Without using tools, explain the result for input 37.”
   and then “Without using tools, explain the result for input 255.”
3. Cancel the first queued item. Observe only its button disabled with
   “Cancelling…” and then the cancellation confirmation. Reload before
   the active run completes. Only the second item remains.
4. Wait for handoff and reload again. Verify 255 has eight set bits, no
   pending prompts, two turns, one request each and Send available.

Session `8a8fe24e585dc00ad64c168e9f2a2f58`. CLI
`xmind --port "$PORT" --workspace "$ROOT" inbox "$SESSION" "$REQUEST" --json`
returned cancelled with no run for `inbox_9237eb5a9cee4dd69e94fbcf4d23f7ca`
and claimed for `inbox_5133a0de800c4bdf9f0f23e99ca9ca77`.
The latter mapped to the second run below. Read-only inspection of
session_inbox, runs, messages and events showed exactly two runs, two
user messages and two answers. No message contained the cancelled
follow-up. Each run recorded one model call and zero tool starts.
The reloaded UI matched both model.usage receipts.

| Run | Time in Edge | Input | Output | Cached |
|---|---:|---:|---:|---:|
| `6124d6338b044f5aa72e48a59bdd35d0` | 61.9s | 1425 | 193 | 0 |
| `e8be372e1f10b16f331624e9b7552ce7` | 35.83s | 1615 | 53 | 0 |

## Reproduction scope

Use the [embedded fixture setup](20261215-mac-asgi-fixture.md) and run
`node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`.
An initial invocation without fixture paths passed 891 cases and failed
to start 66 page fixtures and 20 embedded runtime cases. Both configured
runs passed 977/977 with no skips, including a repeat after deploying
the two scripts (49.36s). The working tree included pre-existing edits.
Browser and editor failure simulations used test doubles. The live
cancellation was in Edge. A packaged editor and other OSes remain open.

| SHA-256 | Value |
|---|---|
| Native runtime | `231c0c752f9a8587d2a254729e676f67da419e01cd0e3cfcf51931cb4539c880` |
| Served browser.js | `c4494c51fe5a97c52577af36fdf6485410875b059c7048b18fd0b8470ce84f28` |
| Served chat.js | `870ba43e56361654e8e275280873da063f901d9a376a55981b0868eb1e5cd99a` |
| Deployment inputs | `a849ce8f3ced74c17d96d3ed0f16c5eb79c5e5da42ab4c604ef2c5b5ddae878b` |

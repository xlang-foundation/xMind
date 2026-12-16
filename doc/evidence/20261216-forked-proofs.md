# Forked proof requests and tool restrictions on macOS

Repeat the [earlier C++ question](20261216-stream-comments.md) in external Edge. In the same Vue benchmark workspace select the fork button on the original maximum question, before message 2980. Send the identical question using CantorServe gpt-oss-120b-4080x2 and Default permissions. The new session `078a58f57557fc39ce45d9940a3d9894` retained the parent prefix. Comparing by row number in message sequence order, the 27 roles and saved payloads through the resubmitted prompt matched exactly. Neither prior answer to the question was included.

The native POSIX request builder now supplies a fixed instruction on proof and invariant questions to check assumptions and the entire domain, reconcile the proof and witness, and disclose gaps. This is model guidance. It neither checks a proof mechanically nor changes tool permissions.

## Permission regression

The first build's requested-source contract failed on a mixed-language question ending in `。 No tools.`. The policy splitter missed the sentence boundary. Full-width sentence separators now work for the tested no-tools, command and edit restrictions. The original text remains in the user message. Tests cover questions, quoted phrases and a limited set of standalone Chinese prohibitions. A standalone ban on edits also removes direct create and edit capabilities, including in a mixed batch. A requested command can still have side effects. This is not an operating system write barrier.

The corrected Mac build passed 21 selected native tests (grouped-1255), 1,014 browser and extension tests (session-views-1256) and the session model check. The initial failure remains in grouped-1254. The input manifests matched before and after each test suite. The installed binary hash is `1a8eaaa2606247226d7168809b421265ee0c11245056ec838c01773f19244b3e`.

## Live turns

> What is the maximum possible result of our digit_sum function over all signed 32-bit inputs? Give one test case and a short proof. No edits or commands.

> How would the maximum decimal digit sum change for uint16_t inputs? Give one test case and a short proof。No tools.

The second prompt was queued during the first. Run `761c13feff5b45e180190ec935c861f1` incorrectly returned 47, assuming there were only two valid ten-digit candidates. Run `d51cb6ea83db8f8dd1f7b3bc08b87e6f` incorrectly returned 24 for the unsigned case. Neither run recorded a tool call or operation. The full-width stop before No tools did not alter the saved question. The workspace inventory and the previously built source and executable matched before and after.

The signed reference result is 82 as shown in the earlier check. The unsigned reference is 41 at 59,999. Enumerate all unsigned inputs independently with Node.

```js
let best = -1, witness
for (let n = 0; n <= 65535; ++n) {
  const sum = Array.from(String(n), Number).reduce((a, b) => a + b)
  if (sum > best) { best = sum; witness = n }
}
console.log(best, witness)
```

## Second build

The revised instruction asks for an exhaustive partition, a bound for every case and a matching input. It suggests considering where an ordered input can first differ from its limit. It contains no benchmark constants or expected answers. The installed binary hash is `2e208660bec511adb5e638d0af17ba4d09563a80f64ccfb188f3613a469eff4f`.

The second fork `21d6f0159cd258ea5ea55fd347dcc6f4` used the same parent and boundary. All 27 message roles and payloads through the first question matched again. Both prompts matched the first fork. One queued input was claimed, and neither turn recorded a tool event or operation. The workspace inventory, source and executable still matched.

| Run | Input / output / cache | Result |
| --- | --- | --- |
| `6ef21dc6f24d4316ba1390a879313f2f` | 2925 / 374 / 0 | Failed. It opened with 46 and concluded 47. |
| `1eceba1a0b6d6a4d41f6451005ccc41d` | 2827 / 407 / 0 | Correct value and witness. Failed proof. It claimed 59,999 was the largest legal five-digit input. |

For the unsigned case, values through 59,999 have digit sum at most 5 + 4 × 9 = 41. From 60,000 through 65,535 the first two digits are 6 and at most 5, giving at most 6 + 5 + 3 × 9 = 38. The signed proof remains in the earlier check. Both proofs remain regression cases. A completed request only establishes transport and execution status.

Grouped-1258 passed 21 selected native tests. Session-views-1259 passed 1,014 browser and extension tests with no skips. The POSIX session model check passed. Native input manifest SHA-256 was `64fbbf57f9e47cb29b56ed823a29e54459ba5d55c52c1f8113f2a739d1414a3f`. Renderer input manifest SHA-256 was `1fe1cd714b4c48839d22024293a74316aaf60b782a62147852ce03e6e0e7a24c`. The requested-source test checks the projected Chat messages in normal and retry modes. No raw live provider request body was captured. The change is scoped to the POSIX agent. Linux and Windows have not been verified here.

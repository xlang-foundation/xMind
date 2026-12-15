# Recovering a lost Queue response · macOS · 2026-12-15

Scope covers R1 and R2 in the shared client. A disconnect after the backend saves a follow-up used to leave the user with a draft and no way to distinguish a lost response from a rejected write. Retrying could create another queued prompt or a new direct run once the original session became idle.

## Recovery rules

The browser uses tab session storage and VS Code uses workspace state. Each retains the submission ID under a SHA-256 digest of the stable workspace ID, session ID and exact prompt. The stored record contains neither plaintext prompt nor file names. A digest does not protect a predictable prompt against guessing.

An ambiguous write allows a read of the inbox. A retry first looks up that same ID, including after the queue item was claimed. The client checks session, workspace, content, state and attachments. A missing or mismatched receipt preserves the draft and permits another check. A confirmed cancellation clears only the matching record. An explicit refusal such as HTTP 409 releases the record for correction.

This protection depends on retaining the local store. Browser storage is scoped to a tab and origin. A new browser profile, a cleared store or a different origin cannot recover that record automatically. A claimed prompt outside the inbox page of 128 entries can remain unconfirmed. There is no automatic replay in that case.

## Controlled tests

Run the [six client suites](20261215-send-receipts.md) from the project root. The final result was 538 passes with zero skips. The source inventories for extensions/vscode and views/browser matched before and after, excluding the temporary dependency symlink. SHA-256 of the sorted file checksums was `a22c414ec0f1818c39b2014b591145322e8f62c4687acd39b77717c270dd49b9`.

- The [HTTP test](../../extensions/vscode/tests/client.test.js) closed the loopback socket after recording the input. A missing receipt, wrong workspace and extra attachment all failed confirmation. A fresh client recovered the matching claim. One POST and four GETs were observed. Separate cases check overlapping calls, rejection and cancellation.
- The [controller test](../../views/browser/tests/controller.test.cjs) preserved a shared test store between client instances. Retrying an idle Send produced no direct run after a queued write lost its reply.
- The [rendered browser fixture](../../views/browser/tests/classic-script.test.cjs) dropped the first queue response. It checked one write, cancellation, intentional resubmission and dispatch. The [extension host fixture](../../extensions/vscode/tests/extension-host.test.js) recovered the dropped reply and cancelled the correct item.

The first suite run failed because the simulated direct endpoint returned a wrapped item with an empty run ID and no workspace. The native HTTP endpoint returns an unwrapped item and omits the run ID until claim. The fixture now follows this contract. Subsequent runs passed 537 and 538 tests. Files under the existing build directory retain queue-receipt-1 through queue-receipt-4 logs.

## Live Edge run with CantorServe

On this Mac, use the existing Vue benchmark in Default mode. Ask xMind to read cinema/index.html and return the exact title. While it is running, queue a question asking which relative path loads the actor data. Reload Edge after the save acknowledgement. This checks real reload and dispatch. The artificial socket loss was confined to the controlled tests.

The restored page showed one pending prompt. Run `640facae8d59486a8e42756b5b93b0a1` returned “Chinese & Hong Kong Film Actors”. Item `inbox_28bc533eedba4c70a06e26059d33381a` was claimed by run `01f97b870f9df89ce8dd6ff69ac7e4fe`, which returned `stars.json`. Both runs completed a read_file call on cinema/index.html. The HTML served on port 5173 matched the source byte for byte. Its title and fetch call confirmed both answers.

Both expanded tables were checked against the four model.usage receipts via embedded xlang3. Cached tokens are part of input.

| Turn | Request | Event sequence | Input | Output | Cache | Total | Request duration |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 45 | Tool | 24625 | 3,769 | 40 | 0 | 3,809 | 60.8 s |
| 45 | Reply | 24642 | 4,372 | 10 | 0 | 4,382 | 63.6 s |
| 46 | Tool | 24679 | 4,477 | 57 | 4,370 | 4,534 | 10.61 s |
| 46 | Reply | 24692 | 5,080 | 6 | 0 | 5,086 | 73.3 s |

Turn 45 showed 8,191 total tokens over 124.4 seconds. Turn 46 showed 9,620 total tokens over 84.0 seconds and a 45.7% cache hit rate. The second turn's summary reported partial counts while its last request was still open.

## Accessible Send state

After the live requests, the Edge accessibility snapshot kept the name Queue even after the button text and title changed to Send. The renderer now sets the accessible name and visible text together. The fourth run of the six suites passed all 538 tests. The updated page switched from Queue to Send after the server launch `8d0a491e2d45438c8ad3026d4993574b`. Reloading during approval for `7ed700117d9545598a09114d30be2358` showed Queue. After Stop, both the accessibility snapshot and the button text showed Send and the control was enabled. The completed follow-up was selected again.

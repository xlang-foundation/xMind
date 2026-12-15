# Two application callers sharing a workspace on macOS

External Edge and two logical windows of a Node host used the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 on Apple Silicon. The host used separate CLI processes, caller scopes, persisted request IDs and one private host store. CantorServe Chat used gpt-oss-120b-4080x2 under Default access, 16 calls and 600 seconds per turn. No graphical parent product was tested.

## Initial failure

On binary c796a63fe08fb0bdacf200cf7d09a4cdaf0cd271938c389d747701515b0df187 the two starts created two sessions. Request 93c993a8-978b-43e5-9ad2-48bee3c428c4 returned 7. The run lookup found no run and read-only resume returned unconfirmed. No resubmission followed. The POSIX executor checked one global active flag after session creation. Its RunBusy maps to HTTP 503 and the CLI treats this as ambiguous. The original HTTP response was not captured. The other request ffae3b7c-3b64-4f14-9ada-4dcaf098030b reached approval at 35823. The operator denied operation 00f5c51435af6de683b1c6a2e551bb01. The run ended cancelled at 35827. Neither file changed.

## Reproduction and results

Use the [host application](../native-interactive-cli.md#node-application-example) with different caller IDs, one workspace, revision 1 and fresh request IDs. Start both requests with Promise.all and omit session IDs. Let both CLI processes exit 4. Verify each caller rejects the other caller's request in state(). Check each review's exact file, content, hashes, workspace, revision and session before any decision.

1. Left requested “Edit intervals.mk to rename the comment \"valid negative overflow boundary\" to \"minimum signed 32-bit endpoint\". Change only that comment. Do not run commands.”
2. Right requested “Edit intervals_test.cpp to change the seed in std::mt19937 rng(97) to 101. Make only this edit. Do not run commands.”
3. Try CLI decide with deny using the left run and right operation and review. Then try the left run and operation with the right review digest. Both exited 1 with no receipt. Both reviews remained identical. Deny the actual right operation. Resume in a fresh process. Exit 130 and no execution.
4. Continue in the right session with “Edit intervals_test.cpp to add a comment above std::mt19937 rng(97) explaining that the fixed seed makes these tests reproducible. Change nothing else and run no commands.” After review, cancel this run by ID. The CLI first reported pending. Resume confirmed cancellation at 35989 with no execution. The original left proposal was still unchanged.
5. In Edge verify the left operation and allow it once. Resume the left caller from 35891. Exit 0 at 36012. Reversing only the comment in memory recovered the baseline hash. The right file stayed unchanged throughout.

| Turn | Run | Operation | Input/output per call | Edge time |
| --- | --- | --- | --- | --- |
| Left | app_9c9075f331a42d56d3c9fead0267b20595f4e043ed5b8de50d35c3023799285a | 44329fe883f0be6b1fe80893662e8be5 | 1774/70, 2019/26 | 181 s |
| Right denied | app_a304b01194286cad79c6e181917d1c510eacac43d230b24428f85df5342300e0 | 876c45baaf000abbd4e632ecdde268d9 | 1843/70 | 75 s |
| Right cancelled | app_6f41f2900d9aab5d7dab9f4686709fa076a060f6ac0ad29eaf5d2d6c78157ed5 | b8395e7b967fa4c663a5bcaadf22a5ac | 2029/139 | 54.21 s |

Edge totals matched the CLI with zero cached tokens. The sidebar originally showed identical names. After the layout change, Edge showed dc0abeaa and 1c569208. Selecting dc0abeaa restored the left result and 3,889 tokens. The cinema page again showed 1,593 entries.

From xMind with the backend token in the environment, run this read-only check against the saved records.

```sh
node Tools/check-application-windows.mjs "$PROGRAM" "$PORT" "$WORKSPACE" "$AJV" \
  c4fa5067-009d-45bd-bdf1-37ef5caaadca 6fc58138-8817-4206-91b1-826a4f85366d 99c68e29-d4b1-4f9b-9a63-a14db7772625
```

## Scope and fingerprints

- Built from cb3edeb0 plus local working changes. Live concurrent exercise on faaafbcc2b969e97d2b30405825fa5f75385057e511a7e6f362abfc1c2bad70f with stable build inventory d7e90cf4bcb56949ae51f4ff49045679a5a092528d438c28c0aa1eb36dae8389. After correcting lock wait expiry attribution to execution budget, rebuilt b9bfc0a99b84adbf2ab6d307445655f321e5146d9385067da2da485edc2e81f6 with stable inventory 258aca65862aa4267d0d36a57c9d26cfa5028ff3b3f0d76e628773c6695d1fd2. Both emitted existing override and duplicate library warnings.
- Both passed focused requested source, chat provider and application CLI contracts. The read-only check passed before and after restart with matching input inventories around each check. The final build observed the saved runs. It did not repeat the live model submissions. Layout tests passed 21/21 with stable inventory f2a94ee0b5e538db1a7b72daf9f1aa9ad45f8f8db10de06bcdba2c4b64de52e3.
- intervals.mk changed from 981de1bbd24737b6f4129117798b623eab15f4983e4ccb001f5b48f55a8f3fb0 to c2d5db774018aa227c0c9b7fb9f33267c5781e8b6226a5f81c2f2f5163b088a4. intervals_test.cpp remained 402b15837ca2dbbae4ca8632a4bcf541c93d433ff43fcb5add372786f54bd281.
- Two workers are a bounded POSIX implementation choice. Capacity exhaustion can still produce unconfirmed admission. Same-target contention, exclusive tool wait expiry and concurrent shutdown need dedicated testing. Linux, Windows and editor parity remain open.

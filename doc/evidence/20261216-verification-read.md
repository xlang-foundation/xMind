# Fresh evidence for a read-only verification request

## Baseline

Run `127e259a951a45bb9563d785e6f0788b` in [the two-client trial](20261216-stream-health.md) ended after an empty stream and an empty JSON reply. No read occurred. The provider reported 84 output tokens across those calls, so the usage count alone cannot establish that a usable answer arrived.

## Scope

Recognize a read-only directive that starts with check, double-check or verify and explicitly names a source after “by reading” or “by inspecting”. Require one path and a complete clause. The current user message supplies the target. The existing bounded file tool and workspace policy still decide whether the file can be read. The implementation supplies evidence to the model and leaves its answer unmodified. This addresses a missed source selection. It does not guarantee a nonempty provider response.

## Checks on Apple Silicon

- Trial 1142 reproduced the missing target. Trial 1143 passed the focused native contract, including mixed-case paths, a quoted name with a space, vetoes, ambiguity, conditional language, traversal and URLs.
- Trial 1144 passed all 16 selected native checks.
- Trial 1145 passed 1,006 extension and browser checks. POSIX session model persistence, isolation, conflicts, reset and redaction passed. Trial 1146 installed the integrated Mac binary `b3b6a1aea60d1391a8027b0773b0bf2df7e657208aa1cd55bdd24d28ebc377ac` and restored the managed preview.

## Repeat with the same wording

In external Edge on the existing Vue session, select the failed turn above. Click Edit prompt, verify that the text matches the [original request](20261216-stream-health.md) exactly and click Send once with the same CantorServe model and Default permissions. Expand Finished in Activity.

Run `a643163863754b5cb27c73cf58f43da6` showed one file read through line 38. The journal showed tool start at 76598, completion at 76599 and model start at 76601. The reported SHA-256 matched the local Vue file `f5430e066093f860bcad9d0ad3a121657d4af4c0a4b2e199a525e4c19b0a25e0`.

The answer matched all five assertions in the file, including line 10 before the loop and lines 21, 25, 27 and 35 within it, in order. Edge and the saved assistant message both included the previously omitted observed-value check. Completion at sequence 76708 followed one CantorServe request with 3,706 input, 154 output and zero cached tokens. No command or edit ran. The post-run workspace and dependency inventories matched. The independent CLI check covered 75 turns and 113 requests, 109 with reported totals. The original failure remains recorded.

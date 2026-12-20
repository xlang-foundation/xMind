# Cache coverage on a saved Mac session and two development runtimes

## Saved provider receipts

On December 20 UTC Edge 159.0.4402.72 opened Mac session
`9f4a743d527eb0792b21be41f7c2843e` in the existing Vue benchmark. Both
before and after reload the seven turns contained 16 matching request rows.
Input was 51,864, output 2,352 and total 54,216. Four requests had positive
cached input, twelve had zero. Cached input of 12,889 was included in input
and the displayed rate was 24.9%. Thirteen responses had timing. The
remaining three displayed unavailable duration and first-token time.

The normal clock-based checker rejected this older journal because its
budget events lack timestamps. The [historical check](../../Tools/check-saved-token-rows.mjs)
uses a read-only transaction, requires matching sequential start, HTTP 200,
usage and finish records, and checks timing against each saved assistant
receipt. It checks session eligibility before selecting the row and compares
the journal again after each pass. An earlier selection attempt could not
find a deleted session. It remained deleted.

Run from the benchmark state directory with a new external Edge page
connected to the existing Vue workspace. Import `checkSavedTokenRows` and
call it with the page, the private database path and the session above.
Expect SAVED RECEIPTS PASS 7 16 13. No turn is resubmitted. This requires
the private journal. The portable test below needs no original database.

## Controlled replay on Mac and Linux ARM64

Use the builds and source workflow in [source review](20261220-source-review.md#cli-search-coverage-and-replay).
Run the source mode of Tools/check-mac-handoff.mjs and the handoff-source
case in Tools/check-linux-web.zsh. The Linux check ran in a VM on the Mac.
Edge ran on the Mac for both. The test used the first 13 numeric token
triples above with cache omitted on requests 4 and 10. The controlled peer
provided the actions. The three new turns included an intentional edit
conflict between two completed turns.

| Runtime | Session | Requests by turn |
| --- | --- | --- |
| Mac | `e8f1b750ca98f615a135f095f9690540` | 6, 4, 3 |
| Linux | `4e6e6efed71f98b0199f63baa21e1d15` | 6, 4, 3 |

Both produced EDGE TOKEN ROWS PASS, SOURCE CLI USAGE PASS and SOURCE PAGED
USAGE PASS. Edge expanded every request after reload. The CLI and VS Code
client agreed on request details, turn state and elapsed time even with a
two-message history page. This checks the client library, not an installed
editor window. Input was 37,027 and output was 1,940. Three positive, eight
zero and two missing cache counts gave a displayed lower bound of 8,145.
The denominator was 31,385 input tokens on 11 reporting requests. Edge
displayed 26.0%. The Mac workspace and nested Git snapshots were unchanged.

A separate live Mac model-list request returned HTTP 504 after 30,401 ms.
The selected model was unchanged and Send remained enabled. Fresh inference,
installed editor rendering on these builds and release qualification remain open.

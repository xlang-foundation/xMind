# Source ranges after questions in Edge — 2026-12-16

R2, R3 and R7 partial. External Edge on this Mac used the existing vue-benchmark session d315d0b1a75a934ce48ec5eb29021483, CantorServe gpt-oss-120b-4080x2 and Default permissions. No benchmark edits or permission changes.

## Before the change

- Send started 32480cbfe9324fcfa3e23e779bdeba29. The agent read dep.ts lines 220–242 before inference. Edge showed live provider traffic while waiting for text. Queue accepted a follow-up about soft removal. Reload restored the same run and one pending message. The first answer correctly identified addSub(l, true) and the skipped counter increment and registration. Usage was 3,445 input, 124 output and zero cached.
- The queued message inbox_e66d7bab028040c6a798be8a4d87baa7 started 4cf2f073537415123e0fde16f06db543 automatically. Its question preceded “Check lines 452-467 of packages/reactivity/src/effect.ts”. There was no tool read. The stream and one document retry both returned empty content. Edge showed the retry and then a failed turn with 7,245 input, 99 output and zero cached, matching both model.usage events. The failure remained visible after deployment. The missing read is a separate finding from the empty replies. Their cause is unproven.

## Changed behavior

An explicit range following a short, unquoted read-only question uses the normal bounded source tool. The parser checks the entire prompt for read restrictions and validates all ranges before dispatch. It preserves path case. The contract covers the original wording, an alternate inspection request, forbidden reads, quoted examples, traversal, edits and over-budget pages.

Mac integration worktree checks under .agentflow/macos-web-capability passed with matching inventories. grouped-1172.log covers 16 native checks, session-views-1173.log covers 1,011 tests, and model-1172.log covers session model persistence. Deployment 1174 verified idle state, preview restoration and served assets. Binary SHA-256 was 28b9082f50651b3bddb1a6567f20a9995b34af67d27c24808c1c3e4b7f54e81e.

## New Edge turn

“What happens when the last subscriber leaves? Check lines 450-468 of packages/reactivity/src/effect.ts and explain which two calls are skipped on soft removal and why. Two sentences, no changes or commands.”

Run df5f633af6bb4667be1dbdc0d137e490 read exactly 19 lines from offset 450 at event 77102 before the first model call at 77104. File SHA-256 f837e713d6e9fc6ea4002133e3aa9b6a0b67effb1c67e97ac976c57bdf01977a matched disk. Edge showed one completed request in 84.7 seconds with 3,635 input, 197 output and zero cached, matching model.usage. The answer identified unregisterLink(link) and dep.releaseLink() and explained retention of the count, consistent with effect.ts lines 457–466.

The three run identities each had one queue event, one start and one terminal result. Vue baseline files, dependencies and the generated regression test matched the prior inventories. The deployed CLI usage checker verified 81 turns and 119 requests with 115 reported totals, with no change to the event count during inspection. This does not establish provider reliability or platform parity.

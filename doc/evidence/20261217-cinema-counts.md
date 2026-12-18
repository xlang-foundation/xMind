# Cinema counts and queued prompts in Edge

On macOS 26.7.3 arm64, external Edge used the local service on 52337
with Default permissions, CantorServe gpt-oss-120b-4080x2 profile
8b88a2e0-3aa5-4c22-9b49-703fde711676 revision 10. Limits in seconds
were 300 to first output, 60 idle, 480 per call and 1800 per run.
The running [preview-owner build](20261217-preview-owner-loss.md)
had SHA-256 5f3f2bb2302f7fbca59a1c0ca0e1551ab79f8500e94531dfab665a73933dd605.
The checkout was at c74c5e83 with local changes. The existing Vue benchmark
was at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. Its initial
`shasum -a 256 cinema/* | shasum -a 256` gave
5d581aa1d7c61f5ae2a0e57f9147706208f03f3abf7687b28ec612eded22691d.
Independent Node v26.12.0 SHA-256 was
958810801e23d50ee96c648b269ab1c37e73510d7de7e38f797e6822b5003b3b.

## Session 232fbb84cfb55591f33a2df66998036e

1. Read cinema/collect.mjs and explain how it builds the film directory, handles pagination and avoids duplicates. What does it use for the source links? Keep it brief. No edits or commands.
2. In cinema/index.html, show male and female counts alongside the total for the currently visible results. Update all three numbers when I type, change gender, or clear search with Escape. Show zeroes for no matches. Keep the existing links and search behavior. Only edit that file.
3. Run node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs and report how many tests passed or failed. Leave the files unchanged.

Both follow-ups were queued while the preceding run was active.
Turn 1 read all 45 lines and correctly described the four Wikipedia
categories, cmcontinue pagination, Set keyed by pageid and curid URLs.
Turn 2 read the index. Edge showed the one-line replacement at line 27.
One approval of 9b84599fa741f5886f135a12a070ca8e applied three lines
counting each gender from the filtered array and updating textContent.
Only the index changed among nine files. Its SHA-256 changed from
9b57b765c294e91a09c8aa4dae25ed073926fc596763ab3b80bc66d3c6725693 to
370e8e545b83bd409bc9d3a3bab05e7c49135fca7885f7b7b9fac4dc8a7bc32c.

## Independent checks

The command in turn 3 passed 14/14 before and after the edit, exit 0.
Those tests exercise filtering. For the UI, verify that
`curl -fsS http://127.0.0.1:5173/ | cmp - cinema/index.html` exits 0,
then reload in Edge. The preview was already running from another session.
The 1,593 records in stars.json had 1,593 distinct page IDs and zero
source mismatches against https://en.wikipedia.org/?curid= plus page ID.
The Amguulan link opened the corresponding Wikipedia page (13790467).
Only this sample was followed. The directory snapshot was unchanged.

| Search | Gender | Rendered links and displayed total | Male | Female |
| --- | --- | ---: | ---: | ---: |
| Initial | All | 1593 | 774 | 819 |
| Zhu | All | 23 | 11 | 12 |
| Zhu | Female | 12 | 0 | 12 |
| Escape | Female | 819 | 0 | 819 |
| Empty | Male | 774 | 774 | 0 |
| Chan | Male | 37 | 37 | 0 |
| Chan | All | 70 | 37 | 33 |
| ZzzNonexistent | All | 0 | 0 | 0 |
| Ｚｈｕ | All | 23 | 11 | 12 |
| Escape | All | 1593 | 774 | 819 |

## Test execution and preview lifecycle

The approved operation 3e0356014c9a847ad2e16d5404505336 ran the exact
turn 3 command once in the benchmark root. Its untruncated output reported
14 passed, 0 failed, 0 skipped and exit 0. The assistant reported 14 passed
and 0 failed. All nine post-edit checksums still matched.

In the same Edge conversation, submit each command once after the prior
turn completes. Keep the original preview on 5173 running throughout.

```text
/server start 5174 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5174
/server check 5174 "Total: 1593, Male: 774, Female: 819"
/server stop 5174
```

Serve entry SHA-256 was 71823379988244680c872cc44fa68bd4294be14f8507cd5ebc077deab0ee9f1a.
After reviewing the literal arguments, one approval started the loopback
server (HTTP 200). One approval authorized xmind-browser browser_check
configuration 1 for that URL and exact text. Isolated Edge found it.
Stop reported process ended. lsof showed no listener on 5174 and the
original site on 5173 still matched the edited file byte for byte.

## Recorded requests

All six runs completed. Rows show input / output / cached input / model ms
from model.usage and budget.model_call.finished in request order.

| Turn | Run | Requests |
| --- | --- | --- |
| 1 | 8d44b606e9df4f879a01ee914a737b72 | 1420 / 254 / 0 / 54918 |
| 2 | 10ba8e606922b1a20289e88a70882348 | 2615 / 383 / 0 / 83353 and 2987 / 79 / 0 / 55190 |
| 3 | 494fb1df5d76f45b36fab8abc3920e48 | 2187 / 41 / 0 / 37206 and 2802 / 37 / 0 / 45482 |
| 4 | 558bf91acdcd4a7794eef0c144c0d35c | None |
| 5 | ba2d5d424aca43558798c755c69fb544 | None |
| 6 | c1f42f68ffed4f62a53f5734b2ddbe71 | None |

The expanded Edge tables for turns 2 and 3 matched these rows.
Session Metrics showed 5 requests, 12,011 input, 794 output, 12,805 total,
zero cached, 4m 36.1s model and 5m 20.3s elapsed across turns. No retries,
failures or cancellations. All five provider usage records explicitly
reported zero cached tokens. This run cannot verify positive cache hits.

One development workflow on this Mac passed without coaching or manual
file repair. The operator exercised search and filtering in external Edge.
xMind's own browser assertion covered the initial counts only. This leaves
the packaged release matrix and repeated qualification runs open.

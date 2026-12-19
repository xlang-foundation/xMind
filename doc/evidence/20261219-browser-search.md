# Search results and human verification in Edge

On macOS arm64 the isolated native build used the existing benchmark workspace.
The browser fixture used Microsoft Edge and loopback pages. The fixture makes no
provider requests.

## What the tests establish

- Run `ctest -R native_requested_source_contract` in the native build. An
  explicit browser-only search and open-result request needs a search, a result
  snapshot, a click on a listed index and nonblank text from the destination
  host. An unlisted click, a wait, an empty page, a different host and later
  navigation cannot verify the read. A request to list results needs no click.
  This check does not establish the exact destination path or factual accuracy.
- Run `xmind_browser_edge_contract` from the build's Native directory.
  Before the guard, the synthetic visible verification form failed the
  disclosure and permission check. The first guard also timed out when a dialog
  was open. The revised guard checks after dialog handling. The real Edge test
  passed with the verification body withheld and the old permission rejected.
  Detection covers selected Google and Bing paths and visible form markers.
  Other challenges can go unrecognized.
- The first full Mac run passed 56 of 58. The browser simulator answered true
  for the marker check and the application CLI rejected the new failure code.
  Both passed on rerun with the fixture and both public schemas corrected.
  All 1,180 UI tests passed.

## Live qualification

The public search, destination and citation must be verified independently.
A local regression pass alone leaves R9 open.

A complete repeat passed 58/58 on Mac. The installed test runtime SHA-256 was
`1f68f9cebe4f14b2de20c3ef75f68b940de3e6396f05bcda65e7a1c746815f2c`.

Edge 159.0.4402.72 submitted one Default-access turn through the local web UI
with managed headless Edge, Google selected, screenshots off and no remembered
login. Run `dc9fae5ae40147319cb530a2ac833b04` asked xMind to search for
MDN Array map, open the first MDN result and give its heading, one fact and
only an observed URL. CantorServe reported 3184 input and 36 output tokens
on the stream, then 2908 input and 39 output tokens on the JSON retry.
Both reported zero cached tokens. Both content fields were empty. The run
ended with `provider_incomplete_action` before any browser operation.
The UI showed failure and the managed session was disconnected. This attempt
does not establish whether Google would serve results or a challenge.

## Explicit searches and navigation redirects

In the same benchmark session, Edge submitted the identical browser-only
request twice more under Default access, once per build. In both cases the
reviewer approved exactly one search for `MDN Array map`. The search ran
before any provider request. The browser received a response, but xMind
correctly recorded the overall task as failed.

- `13dcf1971002444cb102987ed8e69fbb` ended with unconfirmed navigation.
  Settings showed the Google search URL with the submitted query. There
  was no confirmed result list or click.
- `384a87678d5948739eda54c11307cd62` also ended with unconfirmed
  navigation. Inspection of the disposable Edge tab and root frame showed
  Google's verification path. The generic failure hid the required handoff.
  The test stopped there. Neither attempt produced a destination or citation.

The literal-query shortcut covers a narrow English browser-only request
with an explicit query and result instruction. Other requests continue
through the model. Search and snapshot go through the normal tool policy.
After a listing, the next proposal may pick one listed index. Once the
destination opens, only a snapshot may verify it. The regression rejects
repeated searches, multi-action proposals and unlisted indices.

The CDP simulator reproduced a load replacement and a verification redirect.
The replacement test initially timed out during fixture teardown. Releasing
the simulated connection exposed the failing assertion. The updated test
accepts a fresh loader at the expected search endpoint with a matching query,
rejects a changed query and requires `browser_challenge` on a verification
redirect. The redirect assertion failed before the navigation fix and passed
afterward. No Google verification challenge was retried after identification.

### Verification in the web UI

Build SHA-256 `7b54670720b3826e68bf4da9a10ea2aa61e1787653e63e78482230c2e8578375`.
After an initial setup control timeout, reopening Browser use succeeded.
Run `5ca7e1271ca54693b561e5702ba8b453` used managed headless Edge and a
loopback page with a visible synthetic verification form. The reviewer
approved navigation and snapshot separately. The UI reported human
verification and tab release, including after reload. The run failed with
`browser_challenge`, with zero model calls. Neither operation result nor
any of the 15 events contained the private test marker. The operator
disconnected the managed browser and stopped the temporary page. The
separate native Edge contract passed. Public result selection, reading and
exact citation remain unverified in this run.

The isolated macOS build passed all 58 native tests in 96.63 seconds.

## Bing and CantorServe selection

These attempts used the same browser-only MDN request, Default permissions
and a freshly launched managed Edge target on the Mac. The web UI driver
ran in external Edge. Approvals were made in the UI. Google was left alone
after its verification request.

| Run | Evidence |
| --- | --- |
| `91530590c32f48d9b9b16ef50e75ff34` | Bing in headless Edge. The result container had hidden visibility and only navigation text appeared in the read. xMind received no usable list. |
| `b4e3bcb7f7674df9883db73f62f63b29` | Bing in windowed Edge returned ten visible results. The first was the MDN Array map reference. The model request timed out waiting for headers after 60,024 ms. |
| `5d1bb12562c74448bb3f642f95932bb5` | Ten Bing results. The initial buffered JSON exchange and its retry each reported 3,215 input and 56 output tokens with empty content. No click. |

The revised adapter limits selection to the current user request and fresh
listing. A complete decimal index matching a displayed entry can produce
one click proposal. NONE, an out-of-range index or extra text cannot
authorize a click. Once xMind observes a destination it requests a separate
snapshot, then removes tools for the summary. The document exchange uses
the remaining per-call budget, capped by the run deadline. Retry does not
repeat the search or click.

Run `node Native/tests/browser_search_dom.cjs` with playwright-core on
the Node module path and Edge available. All requests in this separate
DOM test are served by the fixture. It exercises the isolated-world browser
script, hidden results, citation eligibility and rejecting mismatched pages.
The ordinary listing deliberately excludes unredacted link targets.

### Successful live search through the web UI

Run `a162063f2b19477588c11340f0b8c83a` used build SHA-256
`62a83a745436313869c6ea04db98aa0cf39d278b1827a37a4daa6b453a1834bb`.
The isolated Mac build passed 58/58 native tests. In Edge 159.0.4402.72,
xMind submitted one search, read the Bing listing, clicked result index 0
and read its destination. Each of those four actions had a separate approval.
The operator checked the proposed link and allowed it, without supplying
the index or editing the model response.

An independent read in the same managed Edge tab confirmed the title
`Array.prototype.map()`, the canonical [MDN source](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map)
and the description of mapping elements to a new array. The saved answer
agreed with the heading, source and fact. The UI displayed the following
provider totals after reload.

| CantorServe request | Input | Output | Cached input | Model time |
| --- | ---: | ---: | ---: | ---: |
| Select result | 531 | 28 | 0 | 16.663 s |
| Readout | 2,586 | 124 | 0 | 75.599 s |
| Turn | 3,117 | 152 | 0 | 119.3 s including approvals |

The Markdown renderer originally included a trailing citation delimiter
in the link target as `%E3%80%91`. A renderer test reproduced it and passed
after the tokenizer fix. Clicking the existing answer from a fresh Edge UI
then opened the exact source URL with the expected H1. The search was
not repeated to repair the link.

### Same-tab follow-up after reopening the web UI

Run `d00e6e1b09c44313b69162c28fdcfe4e` asked “Use the browser only.
Read the current page again. Does map call the callback for empty slots
in a sparse array?” The external Edge UI had reopened and Settings still
showed the same managed MDN tab. The agent proposed one snapshot. Approval
produced one receipt with the relevant text and no new search or click.
The answer correctly reported that the callback skips empty slots. Its
URL matched the citation observed on the preceding turn.

The two provider receipts were 3,816 input / 41 output and 3,824 input /
107 output, both with zero cached input. After reload the UI showed two
requests, 7,640 input, 148 output, 7,788 total and 164.3 seconds. The
reviewer disconnected the managed browser. All 1,181 UI tests passed.

This validates one managed Bing path on Mac. It does not qualify Google,
a configured search API, all prompts, the full attached-browser matrix
or another OS. The buffered selection is specific to the tested
CantorServe adapter. Other browser questions can still take substantial
time or encounter empty responses.

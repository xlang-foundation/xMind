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

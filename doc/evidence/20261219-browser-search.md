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

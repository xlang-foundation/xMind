# File read visibility during a provider outage

In external Edge on macOS, use the existing Vue benchmark and Default
permissions with CantorServe gpt-oss-120b-4080x2. Ask the following.

> Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.

Before the change the failed card showed HTTP 503 without the file.
After reloading that saved turn it showed the same HTTP error followed
by “Last read · tsconfig.json · lines 1–41”. A fresh session in the same
workspace showed the file during the wait and after failure. Send returned.
Metrics showed one failed request and unknown tokens. The Mac journal
recorded read_file completion at sequence 137750, model start at 137752,
HTTP 503 at 137754 and provider_http_error at 137756. The provider did
not answer the question. Successful provider recovery remains unverified.

Run the following from the repository root for deterministic coverage.

```sh
node --test --test-name-pattern='provider interruption retains|timeout follow-up uses' extensions/vscode/tests/renderer.test.js
```

Both tests failed before the change and passed afterward. The renderer
rejects foreign, stale, invalid and later read labels and clears the label
on reset. A 503 after confirmed commands can offer a draft for review.
Drafting makes no submission. A read by itself does not qualify for that
action. This draft path was tested with fixtures.

All 1,213 browser and editor tests passed with no skips on macOS.
The Linux ARM64 guest web_ui check passed with the updated chat script
and Edge 159.0.4402.72 on the Mac. This guest check covers startup,
workspace, composer, Activity and Metrics only.

## Partial reads

Send a second message in that same Edge conversation.

> Read lines 51 through 54 of packages/shared/src/general.ts. What do those lines do? No edits or commands.

During the wait and on the failed card Edge showed “Last read ·
packages/shared/src/general.ts · lines 51–54 · more lines available”.
The earlier tsconfig receipt had no such suffix. Journal entries 137750
and 137760 recorded (1, 41, false) and (51, 4, true) for offset, count
and has_more. The Vue source has local modifications. Its SHA-256 after
the turn matched the recorded read digest. The only completed tool was
read_file. The second request also ended with HTTP 503.

The human CLI prints verified numeric ranges without arguments. Its
fixture and the live renderer test both failed before the change.
Run native_http_cli_contract and the renderer test matching
“live receipt keeps”. Mac CTest passed 60/60 in 52.70 seconds and the
browser and editor suite passed 1,213/1,213 with no skips.

On Linux ARM64 the 768 MiB guest failed to unpack the journal image,
including after removing unrelated tests. Booting the same original
image with 1,280 MiB passed http_cli and usage_ledger separately.
The test driver now selects that memory size for both isolated suites.
Use Tools/check-linux-journal.zsh with its documented dependencies, or
boot the journal image with each case separately using the Swift driver.
The separate Linux web_ui startup check also passed in Edge.

| Artifact | SHA-256 |
| --- | --- |
| Mac xmind | 3079e491ae932bd4f34b4c1cfb9053f21ae9aee68b3823856a391813d2a79436 |
| Linux xmind_cli | 722bd6dd1c50c763285b45459538fafe3ada91fe8e190db16e392c4398bd478b |
| cli923.cpio | f050a0910d0e11a4e71a57144c2313737afc70306cee12d3152b3331216c9c77 |

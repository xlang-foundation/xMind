# Cinema search repair in external Edge

## Reproduction on Apple Silicon

Use the existing vue-benchmark checkout at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. The folder contains other work. The initial inventory command encountered the nested xlang3 checkout as a directory. The corrected inventory hashes the parent tracked and nonignored files and records nested revision, status and tracked diff separately. Before and after baseline checks the manifest SHA-256 was 2a53f580ea2d0c79cbf5c7aac69af08ab4119b6449bea5937cb9b2f17f9e8943. Node v26.12.0 passed all eight pre-existing cases with `node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs`.

On the served page, search for Lü Yunfeng with the All filter. The composed spelling (10 code units) matched one result. The equivalent spelling with U+0075 and U+0308 (11 code units) returned zero. In Node, filter stars.json to entries whose NFC and NFD names differ. All five failed matchesName(name, name.normalize('NFD')). No test or implementation file was manually edited.

## Unassisted repair prompt

Use Default permissions and CantorServe gpt-oss-120b-4080x2 in the xMind WebUI. Each row is a new submission. No earlier run was resumed.

> In the cinema project, searching for Lü Yunfeng fails when I paste the same name with the umlaut encoded as a separate combining mark. Please reproduce this with a failing regression test, fix the name search without changing the data or weakening existing tests, then run the full cinema test suite and report the results.

| Run | Conditions | Input / output / cached | Time | Outcome |
| --- | --- | --- | --- | --- |
| 882fafa2e4024e0b997d7e55426a3885 | Existing session | 9761 / 78 / 0 | 175.0 s | Empty stream and empty document |
| 31b0652dbf3d4b88ad1346c134c4486e | Fresh session | 3159 / 67 / 0 | 61.8 s | Empty stream and empty document |
| ff60ccd24d77417a943aad70caabb467 | Fresh, br1522 read-only text retry | 2446 / 66 / 0 | 49.45 s | Empty stream and empty document |
| 7b4c114896214eb789ed3ec347bb546a | Fresh, br1524 native functions retry | ≥1700 / ≥34 / ≥0 | 31.06 s | Empty stream, then HTTP 501 unsupported_capability on request 942af53c8db04308a4e4077401ba817c |

No tool ran in these four attempts. The two alternative builds each passed 16 focused native checks and a visible Edge controller test. These results did not predict inference success. The native function experiment is retained as br1524.unsupported.patch in the private harness only. The 501 response applies to that request shape. It does not explain why HTTP 200 replies had empty content.

## Plain text discovery

Trial br1526 removed the unsupported native function request. All 16 selected native tests passed in 49.17 s and the visible Edge controller test passed. Input manifest 9a40b349f5485d42c0f8c3c1c1ea6f3e1ab3b3784b67389b095caf28bd19b6a9 was stable. Upgrade1527 installed a68d285a1203908fa5e46519a4b012dfad7b59bd7fce2b0a42d636de92aa7b1b with no differences in earlier event, run, operation or inbox rows.

Fresh run 8a54469d496440ea9ee13562a76f30e6 used 5,593 input, 164 output and 0 cached across four requests in 115.4 seconds. The first reply was empty. On the second request the model proposed a read of cinema/src/search.py, which did not exist. Activity correctly showed that failure. The document follow-up and its streaming retry were empty. The turn failed with no file changes. A read proposal alone is insufficient if the path is invented.

## Directory-only recovery

The updated adapter limits the document retry on an opening fix-and-test request to list_files. Only the workspace root or a complete directory name in the current user message may be proposed. The original tool policy applies to the next request. Rejection tests include partial paths, invented subdirectories, absolute paths, traversal, multiline content and write proposals. The test also covers a Unicode directory with spaces.

Trial br1528 checked 2,921 blobs. All 16 focused native tests passed in 49.01 s and the visible Edge controller exercise passed. Native manifest SHA-256 74274bf1f20950de170c051599f3a65bb9373c20ade1a1672e95a339fefb8462 matched afterwards. Upgrade1529 installed b9df6fa2fa5cb49891f38af47fed1adc2006188f218f495273eccc27508537a2, preserving prior runs, events, operations and inbox rows. The local preview was stopped and started through Edge in its owner session. Its HTML matched disk.

Run 41398add375d42d7b0009a6bb844a4e4 in session 64af9ddb3d5d545231465aebc43ab6a6 failed after 108.5 seconds. All four HTTP statuses were 200 and all cached counts were zero.

| Request | Input | Output | Result |
| --- | ---: | ---: | --- |
| 50b16b7a5d974b918e07b653eea28c52 | 1700 | 34 | Empty stream |
| 80e33c66646a4db8942279bedf903c25 | 393 | 31 | Listed cinema, activity 53ec24041355ef7ff86a4bd25e26603d |
| 13e85d75545e4983835b859b69a25ec2 | 1922 | 46 | Empty document after listing |
| fcac664707344f5d99c91793e65b45c9 | 1820 | 60 | Empty stream |

The listing succeeded and Edge showed the correct path. Totals matched the journal at 5,835 input and 171 output. The post-run workspace manifest matched the baseline. None of the six trials reached a regression test, edit or test execution. R4 remains open. Next verify selection of a source file against an actual directory receipt before accepting any edit.

## Selecting files from a recovered listing

For each trial below, repeat the same original prompt in a new Edge session in the existing workspace. Keep the same provider, model and access mode. Use the original preview session to stop and start port 5173 across upgrades. Confirm each preview launch and each proposed change separately.

- br1530 passed 16 focused native checks in 49.19 s and the visible Edge controller exercise. The input manifest remained 2745ab6aac3d65fd9227037b74817b18293548536108053a245937535dc22721. Upgrade1531 installed 4e74d76f99628c8253477ebf097be303abb48387d364d0ac42ef774d97d7c59a. Run d237a95414894de7ad8a82a8954f614c failed after listing cinema, 5,835 input, 171 output and 0 cached across four requests in 121.2 s. The optional update_plan tool prevented source selection. The synthetic test had omitted it.
- br1532 covered both the optional and required WorkPlan offers. A required plan removes source tools and precludes selection. The 16 native checks passed in 49.05 s and the visible Edge exercise passed. Input manifest 1cae6c61acc0948353c8c1cc1cfb82f12aced6f699d2a6365ebebbad9cdb7859 remained stable. Upgrade1533 installed cb276126e991c8c5a9a45f954a3a7f61f498a6e597e834da39807b14f124511f. Both upgrades preserved existing run, operation, event and inbox rows.
- Run 4ed2d41729634101946c6033fa75fec1 reached three reads after the directory listing. Edge showed find.mjs lines 1–35, search.mjs lines 1–17 and filter.test.mjs lines 1–23. The selection request took 452 input and 55 output tokens. The next stream and document were empty. This failed turn consumed 8,217 input, 252 output and 0 cached in 164.2 s over five calls. It did not edit or test.

## Post-read recovery

Trial br1534 passed 16 focused native checks in 48.99 s and the visible Edge exercise with stable manifest 3f50f46a58fd22a6264a3a93d204fa5a1bd8dd0a9311ebb20fd97cd834994369. Upgrade1535 installed a0c867b55739c3d0c727fef43c7d027db903b75a128fadb5d17b40297b4a2cb6 and preserved all earlier rows checked. These trials kept the directory listing and three reads from br1532.

- Run 055b24b44dc8480f9aabb0e651c23a5c failed after 163.2 s. Request five e3a8225c425847428a2cf6f5a1a5628a returned HTTP 503. Only four of five calls reported usage, at least 5,464 input, 183 output and 0 cached.
- Run a13dddfac1b741a3ac077212ce987e5d failed in 238.8 s, 6,828 input, 774 output and 0 cached. The fifth request 457eebf923c445e0ae8f291be4cb9ca3 returned HTTP 200 and reported 1,364 input and 591 output. Validation rejected the edit. The available evidence does not distinguish an invalid block from an edit to an unobserved file. No rejected draft was logged. Neither trial wrote a file or ran tests.

Trial br1536 constrained regression-test recovery to an append against observed test source. The 16 native checks passed in 49.06 s, and the visible Edge controller check passed. Stable input manifest 4eb8d822d9412bc87165acd84a18feb6a3e8d13f2a703eca29ede3fd1b71b5a6. Upgrade1537 installed d36ca45fa9ef052d7c5a62eb1435209e484c91967e3b320d2415cbadd130fd55 and preserved earlier rows. Run 95c6f36c195545f9aea902cd764dbcee listed the directory and read the same three files. The next stream and document were empty. Five calls took 122.3 s with 6,135 input, 240 output and 0 cached. All eleven unassisted trials failed. The append recovery has contract coverage only.

## Assisted follow-up in Edge

In session 105c08c5ec58e467d2c76cb5405f6539, send “Please add just the regression test to cinema/filter.test.mjs for the same Lü Yunfeng search bug. Leave the implementation alone for now.”

Run 7ee4059e226f4fd5b12baca962993c2c read the test and proposed a seven-line addition. After approval, operation 3385d39d130b1feaadc3a5735bb723f9 changed only cinema/filter.test.mjs (SHA-256 4d2cb8ec57fb83275339fb27e5b30ab6117d0c96a22af254b18292a4587425d7). An independent run of both suites passed eight cases and failed the new assertion on line 29. Through Edge, approve the proposed `node cinema/filter.test.mjs`. Operation b56bf2fd2c9bd6b8185a913259573dcd exited 1 with the same actual false and expected true.

While waiting for the third response, queue “Edit `cinema/名字 filter.mjs` so matchesName treats canonically equivalent Unicode spellings the same for both names and queries. Preserve the existing case, whitespace and invalid-input behavior. Change only this file.” The prior turn reported the failure correctly (11,099 input, 393 output, 0 cached, 261 s). The queue advanced automatically. Run 80a21edb7f6decfffbdf2ef837b529f1 read the six-line helper. Operation 708089273ac36221b75e5e6997adce77 replaced one line with three after review, normalizing both operands to NFC before lowercasing. The final helper SHA-256 was 25403841806644202ff758de183dc05d6305e66cafb2116ee28d035646bb244a.

After reload in external Edge both spellings returned exactly Lü Yunfeng, and clearing the search restored 1,593 entries. Independent Node checks passed all nine tests and all five affected names with NFD on either side and uppercase padded NFD queries. Plain Lu did not match Lü. Invalid inputs and blank queries retained their earlier behavior. Only the test and helper differed from the baseline inventory. Repeating the inventory after independent tests produced identical results.

Operation ce9e214089be10ad7184ae8572d2089e reran the single test file through xMind and exited 0 with six passes. The edit turn completed in 208.2 s with 11,602 input, 239 output and 0 cached. Its “All tests now pass” statement omitted that only one file had run. Future summaries should name the verified scope.

Queue “Run node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs and report the results.” Run ebadd2938b3d10bfead15cc26eab4761 started automatically. After approval operation 07cecbff6f1c31fc07b2a63793e637de ran both files and exited 0 in 155 ms. Edge showed nine passes and zero failures in both the captured output and final answer. Two model requests recorded 8,948 input, 217 output and 0 cached. All three guided turns completed and the final workspace inventory remained unchanged from the reviewed repair. R4 remains open for the original unassisted task.

## Node test scope in Activity

The default Node 26 reporter used ℹ lines. The previous parser accepted TAP and Vitest only, and command guidance dropped fully passing counts. br1539 recognizes complete, internally consistent Node summaries and rejects mixed, duplicate or incomplete footers. A validated receipt after a normal process exit supplies the counts. The exit status remains independent of the printed text. The assistant receives guidance to restrict claims to the invocation. A separate notice covers common broad claims, including “All tests now pass”. This phrase check cannot identify every possible overstatement.

The staged mirror matched 2,921 tracked inputs checked against Git, excluding unrelated working changes. The before and after manifest SHA-256 was 16c4a96602bb05c71a9c0b060534cbef6e6951e82af111186f8aee3edf0e8e07. Browser layout and VS Code renderer tests passed 275/275 via `node --test --test-concurrency=1 views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js`. The focused native suite passed 16/16 in 49.31 s, and the visible Edge controller exercise passed separately. These checks do not demonstrate installed VS Code or live CLI parity.

Upgrade1540 installed ARM64 xmind SHA-256 09f233402fcfdef076ae020cc38cc1623c4c9ac4af5b82e1b18e6f6e7af4fc75 with updated chat.js and layout.js. All prior runs, operations, events and session inbox rows matched the pre-upgrade backup. The restored cinema preview returned one decomposed-query match and 1,593 entries when cleared. In external Edge, reopen session 105c08c5ec58e467d2c76cb5405f6539 and inspect ebadd2938b3d10bfead15cc26eab4761. The original Activity row showed exit 0 and 155 ms only. After the upgrade the same row also showed “Node reported 9 tests · 9 passed · 0 failed” without replay.

Send “Run node cinema/filter.test.mjs and tell me if the tests pass.” Approve only the matching Node invocation. In run 97290100fc5a40f3b8a60849ee19c7f0 the process for operation cebf4fc07c4278235532a70160c6fe44 exited 0 in 88 ms. The original output, live Activity, command panel and chat receipt agreed on six passes and zero failures. The answer named the exact test file. Two CantorServe requests consumed 10,079 input, 45 output and 0 cached in a 154.6 s turn. This verifies scope in one fresh response. Model latency and the unassisted repair remain open.

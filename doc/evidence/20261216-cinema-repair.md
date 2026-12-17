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

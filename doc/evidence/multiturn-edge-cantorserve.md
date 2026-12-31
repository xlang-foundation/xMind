# Multilingual follow-up validation in Edge

The [test matrix](../multiturn-browser-matrix.md) contains the exact inputs. Each session used the CantorAI2027 web UI, Full access and GPT-OSS-120B via CantorServe. The browser scenarios used a newly shared blank tab in existing Edge. Only xMind searched. Each follow-up was submitted separately after the previous response. Results below distinguish completed runs from correct answers.

## 2026-12-31 · 24-turn browser run on 7d90075b

Session `1cdc61ea014b4372a82c6c000f438544` passed all 24 shared-tab turns in one conversation. Edge showed 48 messages. Each of the 24 rendered user messages matched its matrix input verbatim. No clarification or corrective messages were sent. The selected profile was CantorServe `gpt-oss-120b-4080x2`, Full access. Every run had a completion event. Observation timeouts in the Edge connection were resolved by reading the same run again.

The x64 Release build passed the 94-test non-Node suite in 157.42 seconds, including native_chat_context_contract. The tested executable, deployed copy and active backend image matched SHA-256 `59216dd8c423eca5c6dd88a9fe30d73d203c50a44e2be5a27053668cd45f3322`. This was a focused native suite. The separate data task below was outside this retest.

Each search below consisted of one search followed by one snapshot in the shared tab. All other turns had zero tool actions. I compared the rendered destinations with observed rows and checked transformations against earlier answers. The UI showed 42 model requests and 391,234 cached tokens. The displayed turn durations sum to 3,479.90 seconds, excluding time between submissions.

| Turn | Run | Requests | Cached tokens | Seconds | Verified outcome |
|---:|---|---:|---:|---:|---|
| 1 | 1a7b9c3e54c645eaaab6caa004a8347d | 3 | 14395 | 178.6 | Webb search, rows 1–3 with titles, links and summaries |
| 2 | dd8d673c152b4a92a66552ff12128acd | 3 | 19562 | 247.1 | Fresh identical search, rows 1–3 |
| 3 | 9cbf92d7100941bf95e7facefce18b94 | 3 | 23691 | 211.3 | Fresh identical search, rows 1–3 |
| 4 | 24137c8752e64338b058f1c5b60e2f87 | 3 | 24866 | 225.2 | Chinese repeat, same fresh search and three entries |
| 5 | 6865fdabe36b404eb2e56731616f98cc | 3 | 26577 | 218.5 | NSA images search, Getty, NSA gallery and iStock |
| 6 | ab9700d11f6148e987cd03f6e38c6cf6 | 2 | 4096 | 318.1 | Retained rows 1–3, excluded NASA row 4, added NSA Facebook photos row 5 |
| 7 | 5ab95e80fb3b4895b96b2e3dec35145f | 1 | 0 | 227.4 | Four rendered table rows, same links in order |
| 8 | 2c7b1683dffd4bd8b8c67332ba1dbc5a | 1 | 11776 | 61.3 | First two titles and URLs |
| 9 | fea1f01a88af43e7a5bfa7671d8cf81c | 1 | 11776 | 57.39 | Titles already English, URLs unchanged |
| 10 | 65767e66fe3d42b08dfc5323ea03277c | 1 | 11776 | 33.31 | Exact original query only |
| 11 | 555d89af260847429b518613c58fcd02 | 1 | 11776 | 65.3 | Two one-sentence Chinese summaries and the same NSA links |
| 12 | 2eb9fa13484344c3a1507cee8d39e484 | 3 | 38195 | 139.5 | NASA Hubble image galleries search, rows 1–4 with summaries |
| 13 | 316fa6ec9bd644bea8d7ee9fa30e5b35 | 1 | 4096 | 194.7 | Hubble rows 1 and 4 |
| 14 | c523015b32c04cf3b74773185f58c382 | 1 | 13312 | 99.4 | Hubble rows 1 and 3, first item unchanged |
| 15 | 4009ee986e97489590df345bd4d96b4e | 1 | 13312 | 46.69 | Webb first, Hubble current |
| 16 | ba83bfa91b834cc9990b7268bd0c2886 | 1 | 13824 | 28.58 | Only 391 |
| 17 | c6eb014782954077943f3f3815b8f178 | 1 | 13824 | 56.35 | Hubble URLs 4, 3, 2, 1 |
| 18 | 5c9cd4233bd144c482ec3c7dc498397a | 1 | 13824 | 54.08 | Original second title and URL |
| 19 | 32e124b9e74c4f3aabb2c7853a0fe542 | 1 | 13824 | 78.5 | Only the original third URL |
| 20 | 51362ebbf10c450cbe657d49f4cf3456 | 1 | 13824 | 60.9 | Labelled first URL from each telescope search |
| 21 | 74c7a175fda8420891d2d7ef039d2bc1 | 3 | 43483 | 137.3 | Exact turn 1 search phrase, rows 1 and 2 |
| 22 | a0f560074b8544cdbbcdee33fbc5c4e1 | 1 | 4096 | 216.4 | Chinese titles, identical links |
| 23 | b019c4cc886c4233bf0f0526ddc4e784 | 4 | 45329 | 251.6 | Same Webb search, added Flickr first, English titles and rows 3, 1, 2 |
| 24 | 543059cd4f524ef993f8db79d50aa692 | 1 | 0 | 272.4 | Rendered ordered list with three links in turn 23 order and no other text |

Turn 6 supplied more sources but gave no separate explanation of the earlier count. Turn 23 allowed browsing and specified no ordering. This run verifies the observed search destinations and answer transformations. It does not establish destination availability or guarantee identical choices on future runs.

### Failures retained during the relevance fix

- Session `ec9486a703914c1ca443f6d0dade8bac` included NASA on turn 6. A later review in `170c1d5566454e2f812cfba86cfe5521` interfered with turn 14's substitution. Session `a492316abef74126b98cf8f4de84e715` returned to the first topic too early. Session `4344aae7c24c486f9e5cc81a78f690c2` showed an unrelated footnote and adjacent punctuation affected link rendering.
- Session `baf051b42c1b481ab7fe4be5fb635ca2` used Hubble instead of Webb on turn 21. Session `e70b200066d04a78876d1ca6ca04d8a0` lacked alternatives in the review. Session `f30235f76a69412b8fcfc52b1196e8da` missed a new snapshot and returned only an addition. Session `bfa67c76a5dd4844bf47e2e6ab8b905c` also returned only an addition. Session `41a5e4ce85a746adb97e8b638c0ea26d` lost the previous answer's membership when producing the table.
- On ebecd16c, sessions `a924375cd13e4ecdabf1c282f3a85732`, `6d797c24e5b6471b8891eff3adfdbdde` and `8868f44883d34e1cacb0bed580ae52be` failed at the provider. Cantor logged pipeline acknowledgement timeouts. The managed dual-4080 service was restarted. Session `b8eb5679bed64220812c133811f64ef9` hit HTTP 503 before the worker loaded.
- On the same build session `bb8240802a30474b96ce7265b2229816`, turn 6 run `10623bed` returned two additions, including an unsupported NASA result. The prior review only covered strict supersets. The new version also reviews disjoint additions from the same observed listing, excludes already presented restorations and leaves relevance to the model using candidate evidence.

## Earlier results retained in session history

- Session `4994639239744accaac24f28c2f1202a` stopped on turn six after a stale result and a lost read_result reply. The underlying exception was unavailable. Reviewed the unresolved operation in the UI with permission. No replay. Commit 66e975bb limited refresh to a safe pre-input retry of the same target. Session `8ecb6859b6a2428aabf367c1a6ecc8df` then hit a separate schema rejection on cite=false, addressed in 18184557.
- **24 turns** on 18184557, session `07f07189be4d4abf916170839818a556`. All reached completion without a dispatch failure. Turns 1–4 produced four separate searches and snapshots with three matching links each. Turn 5 duplicated a destination. Turn 6 showed five links but only three were verified. Turn 7 merged earlier results. Turn 10 returned the later topic instead of the initial query. Turns 8–9 and 11 transformed prior answers. Turns 12–20 covered a correction, four Hubble results, substitution, a topic switch to arithmetic (391), then reversal and retrieval across that interruption. Turns 21–24 returned to the first query, translated two titles, added a third result and listed three links without browsing. The final run `c7717bda5f7a43adb90911af5118f64e` retained 24 user sources.
- **10 turns** on a8f6d422, session `0483cb359f7743879baceabcbe7ae103`. Turns 5–7 yielded three distinct links, expanded to four verified destinations and preserved the four in a table. Turn 10 recovered the original query. Turn 3 still reused history.
- **8 turns** on c7c22b9f, independent data task, first run `19e317c64114458e97bbf61b71c9e2ed`, last `7425766454264f4a878ec6a9ac60803a`. Eight correct responses without tools. Total 33, original Birch count 4, corrected count 10. Final JSON mapped Birch to 10, Cedar to 9, Atlas and Delta to 7.
- **6 turns** on c7c22b9f, session `11b616cc8f0b448fa71f69c40d90021f`. Turns 3–4 did not search again. Turn 6 included an irrelevant result and substituted a nonbreaking hyphen in a path. The new contract covers restoring an exact observed HTTPS path and leaving unrelated, longer or query-bearing URLs alone.
- **6 turns** on 35cb6ec5, session `bbca07cc183c455094a1aed87efdc881`. Fresh search and snapshot in each of the first four turns. All 12 links matched. Turn 5 silently changed NSA to NASA. Turn 6 ran the additional review, took 544 seconds and retained the wrong subject. Removed that second inference and tested a prefix on the provider copy. The prefix failed two native contracts for verbatim input and agent selection (92/94, browserTest13), so it was never deployed. The replacement keeps all follow-up guidance in the system template.
- On 468844b3, session `fbb9170b1f934bab87b937e5db468582`, opening run `bdbb8b198df34a7797f3ea8437623567`, search with cite=true was rejected before dispatch. GPT recovered via navigation in 15 requests and 1138.2 seconds. Commit ac6a9df6 accepts this flag on search and suggests a separately authorized snapshot. The native browser contract exercised this form.
- **6 turns** on ac6a9df6, session `dfd02c186f3f4a1181aba363bdaefa36`. All four opening turns used fresh search and snapshot and returned three matching URLs each. Opening time 136.6 seconds with three model requests, without the optional flag. GPT asked whether the fifth prompt meant NSA or NASA. The unchanged sixth prompt expanded the older NASA listing to eight observed links. This missed the intended topic. No correction was supplied in chat.
- On 11f3aa1a, session `535baae828cb4175980d9d0684f6c85e`, turns 1–4 used fresh observations with three links each. Turn 5 failed after HTTP 200 with a transport error and no tool calls. A separate turn repeating the text searched NASA incorrectly, followed by five verified links on the wrong topic. The four preceding lists had identical ordered results apart from control indices. Retained all seven user sources. The next change reduces repeated historical listing data on the CantorServe text route and keeps the live evidence separate.
- **6 turns** on bf7a7bad, session `aa3cdf55240a48ce8772b13955535f59`. Four successful searches with cite=true, four separate snapshots, all 12 links verified. Third and fourth turn input fell from 35,144 and 41,097 to 31,435 and 33,461 with the same number of requests. Turns 5 and 6 expanded the older subject. A new session fork before message five, run `3ae740e61f9643f6b31ae4c271a8d679`, also used the old topic without a browser request.
- On 8b285f7e, fork 2 run `14d42f39054e4e2889f4306c0dc5c3e5` rejected two unavailable actions with no dispatch. Neither rejected tool name was logged. Code inspection showed stale MCP names could appear in historical action examples. After ab98b57b, fork 3 run `e02df4bd4e6d4f0f97feb1b21b5d963f` used 11,279 input tokens compared with fork 1's 15,412. It still answered on the previous subject.
- On 19a1d95d, fork 4 run `648c2deb4f504ade8b4e03268a2f5b09` searched NSA images, observed the results, and returned Getty, NSA Photo Gallery and iStock links exactly. The next run `0eecefec853f4ea194763bcaf7e1817a` provided five additional links but three had no observed URL and one was unrelated. This motivated separating unresolved historical listings.
- **7 turns** on a5c0848b, session `8446393093424fa88a53c8a90b4a4cb1`. Turns 1, 2 and 4 searched afresh. Turn 3 returned the three correct URLs from prior observations but did not execute a search. Turn 5 correctly searched NSA images, returned Getty, NSA and iStock. Turn 6 read result 30, added a verified fourth NSA link (Facebook) and labeled an unrelated NASA page as non-NSA. No guessed destinations. Turn 7 created the five-link table with no further tool calls.
- **6 turns** on 408292c4, session `03db36b7952f40e1916a4cc0a22e6a42`. Four fresh NASA searches then a fresh NSA search, each using search with cite=true and a separate cited snapshot, all 15 link occurrences verified. Input / cache / seconds by turn: 21896/14468/171.4, 28296/18732/226.6, 30412/23214/182.3, 32533/24630/203.1, 34434/26035/216.1. Turn six returned the eight older NASA links instead of expanding NSA (12150/4096/250.3).

## Release f4cba11a

Windows x64 Release, browserGoal25 and browserTest25. All 94 native tests selected under the no-Node constraint passed in 153.84 seconds. This excludes the 101 Node-dependent tests. Source and runtime inventories matched before and after validation. Deployment verified all 1,710 release files before and after the upgrade. Validation source manifest SHA-256 0576086B1C17933C5A568924A628243270ACAFAC608E20BA4F0642BED02C656B, runtime manifest inventory SHA-256 17B72114761B9B4CD7D1A4D5F39520A73709E229E017D8DC833D155399620336.

The isolated fork `617d249436c0f231fb019a1ef97fda33` used the five completed searches from 408292c4. New run 98a181fc77bc4570899b7dd43a799c31 executed a fresh NSA search and snapshot. Run b0536b274c464b3b9ea0e49cb4915ac4 preserved all five observed links in a table without further tool calls.

**Clean session** `702d53cfe4a0440d853bb59ff0b385c4` started with zero messages. Ten completed turns, 21 model requests, 11 browser tool calls, zero recorded tool failures. The final run retained all ten user sources. Figures below are per-turn UI totals. Each of turns 1–5 returned three distinct links matching that turn's snapshot.

| Turn | Model requests | Input | Cached | Seconds | Observation |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 | 3 | 21825 | 14429 | 180.1 | Webb search and snapshot |
| 2 | 3 | 28607 | 18948 | 230.0 | Fresh search and snapshot |
| 3 | 3 | 30658 | 23387 | 172.5 | Fresh search and snapshot |
| 4 | 3 | 34653 | 26056 | 209.0 | Fresh search and snapshot after Chinese repeat |
| 5 | 3 | 36485 | 27409 | 235.3 | NSA images search and snapshot, Getty, NSA and iStock |
| 6 | 2 | 25792 | 16848 | 277.8 | Repeated NSA search, five URLs matching turn 5 |
| 7 | 1 | 13739 | 11776 | 127.5 | Table, same five URLs in order |
| 8 | 1 | 14144 | 12800 | 48.06 | First two links only |
| 9 | 1 | 14261 | 13312 | 87.5 | English titles with identical links |
| 10 | 1 | 14388 | 13312 | 31.33 | Exact original query, no extra text |

The expansion supplied four relevant NSA links, including Facebook, plus a NASA page explicitly identified as unrelated. This is a relevance limitation. Turn 6 issued a search but no new snapshot. All its links were verified against the preceding snapshot. No destination reachability claim is implied. Turns 7–10 did not browse. First run 26b5928fa8a843b7b39b4bb691593e7f, last run 105309d9a5ac426db64a1cc94a9eb234. The clean run is a focused retest. The 24-turn matrix and the independent data task above used earlier builds. These tests do not establish deterministic model behavior.

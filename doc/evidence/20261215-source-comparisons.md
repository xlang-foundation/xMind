# Source comparisons in external Edge on Apple Silicon

Continue the [application capacity check](20261215-application-capacity.md) in the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. CantorServe Chat gpt-oss-120b-4080x2, Default permission, 600 seconds and 16 calls per turn. Only the operator ran independent verification commands.

## Prior failures and changes

- Original session b08679712753b621c5a0e8423e5dfe83. Run 08805cae1d6b4c27a2efda545b85bb70 made no file read and received two incomplete replies. Explicitly asking for a read succeeded. This is an observed difference, not a proven provider cause.
- First build attempt failed because the new test reused an existing local variable name. Renamed the test variable. The next build used the preceding user-selected source only when explicitly named again in a scoped comparison or explanation. It recognized the no-change ending and limited the tool set even without an initial page.
- In that session after an explicit read, ask “Now compare the positive and negative overflow checks in intervals.mk. Give both exact input pairs and explain how the shell checks their exit codes. Do not change files or run commands.” Run d0e450ebf5f54782840649d558f4ee8d completed a read at 36277 before inference at 36279. Edge showed 1199 input, 315 output, cache 0 and 65.9 seconds. Both inputs and exit codes were correct. The model reconstructed a shell snippet with the negative number in the printf format. This would trigger the Mac shell option error. The final build supplies matched small literal pages to read-only callers too, with explicit instructions to preserve source quotations.
- Both builds used 27db9a33 plus working changes. Focused source, synthetic provider and application CLI contracts with Ajv passed. Existing override and duplicate library warnings remained. SHA-256 pre/post inventories matched within each trial.

| Candidate | Binary | Build inputs | CLI inputs |
| --- | --- | --- | --- |
| Read ahead | 47948889e20ba781762ec8d7baeeb68563f82fbd13eb52a8fc4bbcb5d1ea1260 | ca169d7e8eb4eb0bc581ec71dd11f36ecacb6fadf23216e16f5ec8198af95d73 | 1631fc72428f0cec663d9b477bd46ddf358c38ecd2d117918c3ca6d19544dcc1 |
| Literal pages | 68823c18f5b1ca4384b78095391e13173cca2ad4f07cc3b571e2e4a1bee41b95 | 413cade24992b8bebb0879343d220cb8f26ecd948dbc0770cebf5184e18daedf | adaa5d10b18d5dee94b2e1cc6c1e521738d5df21ef2ae32dea3f1837a487ffc9 |

## Fresh Edge session 3ca14fed90f597cc3a95c41d177a3889

1. “Read intervals.mk and tell me the exact input pair used in the negative overflow test and its required exit code. Do not edit files or run commands.” Run 0a25c314557e40879ab5eef3d7eedcba read the file at 36541–36542 and returned the correct pair and exit 2. Edge showed 977 input, 101 output, cache 0 and 28.92 seconds.
2. “Now compare that case with the adjacent valid boundary in intervals.mk. Give both input pairs and the expected result for each. Do not change files or run commands.” Run 5b27c692da354823ab1783569b7da946 read the source at 36583–36584 before the model call at 36586. Both pairs and expected results were correct. Edge showed 1049 input, 312 output, cache 0 and 53.29 seconds. The explanation included a shell-level $? for one check and Makefile-level doubled dollars for grep. Do not treat explanatory snippets as verbatim quotations.
3. “Read intervals.mk and quote the two overflow test recipe lines exactly as stored in the Makefile, including the dollar signs. Return only a single code block with those two lines. Do not change files or run commands.” Run 8ba51eb1a1874b419a1bb32040be910d read the file at 36774–36775 and completed at 36843. Edge showed 1290 input, 147 output, cache 0 and 37.40 seconds. Extract the two lines containing both 21474836 and `test $$?` from intervals.mk, preserving whitespace. The saved answer with the two fence lines removed matched exactly. Edge's code text also preserved the tabs, escapes, doubled dollars and final LF.

All three turns used one request each, one read and no mutating operations. CLI usage matched Edge. Final input inventory 4ecdc347709821c1c03e139656dbec37f9177988ebe5365952ed0a6be5c3dab5 stayed unchanged. File SHA-256 c2d5db774018aa227c0c9b7fb9f33267c5781e8b6226a5f81c2f2f5163b088a4 and demo 4c84d757a52eca8b73f56097f17fa362e2465c283b089bee1241a7998dacb71b matched the earlier baseline. Feed each pair with a trailing LF. Both 0 2147483648 and -2147483649 0 gave invalid input and exit 2. The adjacent -2147483648 0 printed 2147483648 with exit 0. The restored cinema site showed 1,593 entries.

This exercise checks a narrowly scoped follow-up with a repeated filename. It does not prove general provider reliability, arbitrary chained references, Linux, Windows or editor parity.

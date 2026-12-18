# Installed Mac attachment recovery in VS Code and Edge

On December 18, 2026, tested revision `61448630` with external runtime
SHA-256 `122792dec82df2b9912f38c7f8de0cb55b315e728bc6dd4e86236bc788e49b9b`.
Upgraded the isolated Apple Silicon VS Code profile from 0.1.136 to
0.1.137. The VSIX SHA-256 was
`9d8e62a3298a5a3f0258590172a55cca41082b245463ae67d37dab5f1c8e9f4b`.
The installed verifier matched 25 files. The installed chat script matched
the browser copy and all 289 installed renderer tests passed.

## Reproduction

1. Open the same vue-benchmark conversation in Edge and the installed
   sidebar. Here it was `3a5b1ac124a80c28d8524d0836cab598` from the
   [attachment isolation check](20261218-attachment-scope.md).
2. With no file attached, send “Answer only from the attached file. What is
   the minimum grid column width, and at what screen width does the layout
   switch to a single column?” from VS Code.
3. Check the failure, use Edit prompt and verify the draft is identical.
   Attach only `cinema/style.css` via the macOS picker and send once.
4. Expand session metrics in both clients. Compare with the stored runs,
   model.usage events, tool.started events and operations using embedded xlang3.

## Observations

Run `d23ddcc62a9f48b78296573397ec08dc` recorded only queued, running and
failed events. VS Code explained the missing attachment and showed zero
requests. Edge added this turn but kept the previous failure selected
until the next running turn. Automatic selection of a remote turn that
finishes between refreshes remains an open usability issue.

Run `b028a2ca6751412da4c558fed8dfc31c` completed through CantorServe
`gpt-oss-120b-4080x2` in 26.58 seconds with first token at 17.961 seconds.
The answer matched both CSS rules, a 200px minimum and one column at
600px or narrower. Both clients showed 500 input, 170 output and zero
cached tokens. Neither run started tools or created operations.

The clients and stored usage agreed on 10 turns, 3 failures, 7 requests,
4,378 input, 595 output, 4,973 total and zero cached tokens. The provider
explicitly returned zero for each request. The managed preview was restored
and Edge counted 1,593 links. This covers the Mac external client only.

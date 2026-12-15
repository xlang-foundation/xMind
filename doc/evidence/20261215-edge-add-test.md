# Adding a regression test from Edge on macOS

Use the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 with the C++ files from the [interval repair](20261215-interval-repair.md). The initial intervals.mk SHA-256 was c2d5db774018aa227c0c9b7fb9f33267c5781e8b6226a5f81c2f2f5163b088a4. Preserve that version and the binaries before testing. In the existing conversation under Default permissions, send this prompt through Edge using CantorServe gpt-oss-120b-4080x2.

> Add the missing regression test in intervals.mk for a standalone plus sign. Check that it exits with exactly 2 and keep all existing tests. Run make -f intervals.mk check and tell me the actual result and test count.

Session 3ca14fed90f597cc3a95c41d177a3889 retained both attempts.

- Run 12fe68690cfe467fa3590c82917a1edc failed with provider_incomplete_action after two empty responses. No tools ran. The Makefile matched the backup. The cause of the provider's empty responses remains unknown.
- The updated Mac runtime (SHA-256 1a1b7918b8fad26ea05c02e35ffbf8f3c2015f96588d8722ba48729bc0715756) recognized the explicit edit target. Run 17950fb0ad4a4accaf8f193827615008 read intervals.mk at events 37269–37270 before the first model request. The build included local changes outside this patch.
- Follow the run with CLI watch and compare CLI review with Edge before each approval. Edge approved edit 402987b234439907112bc52da812b695 and foreground command 735bb02b31049b58f6e03acb3bfeabc4 separately. Only a comment and the recipe below were inserted. Final SHA-256 was 0ccce5eeb0f227d4406ce77e418a70cd7d9f33e573c81de980deadcf2b0fd1ec.

```make
	(printf '+' | ./intervals_demo); test $$? -eq 2
```

The make command exited 0. Run the generated intervals_test independently to verify PASS 1005 interval checks. The new recipe is separate from this unit count. Both a bare plus and a plus followed by newline produced empty stdout, invalid input on stderr and exit 2. Feeding the isolated recipe to make with a substitute that checked the exact input and returned 0, 1, 2 or 3 passed only for 2.

Edge showed 4m 3.2s and 9,945 tokens. Expanded input counts matched CLI watch. The three input/output pairs were 2699/316, 3175/34 and 3609/112. All reported zero cached tokens. Run completion was event 37651. UI, runtime, toolchain and benchmark source inventory matched before and after, excluding the reviewed edit and rebuilt binaries.

Seven native contracts passed covering source selection, commands, owner loss, model requests, secrets, repository and session inbox. This case covers an Edge submission with CLI observation on macOS. It does not establish CLI submission by another shipping application or platform parity.

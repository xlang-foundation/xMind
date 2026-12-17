# Test and browser assertions in Activity

In Edge on the Mac, open the saved /server status 5173 session
`4359707cf1123cf6be73a58f3239e8af`. Select each run under Activity and
expand Finished. These are historical checks. No action was submitted.

| Run | MCP operation | Assertion shown | Tool duration |
| --- | --- | --- | --- |
| d502c6d4b46f4da88340c6725116cd45 | succeeded | Failed, expected text not visible | 9,788 ms |
| 2ad9dcc43624452c89d2381b39580985 | succeeded | Passed | 6,787 ms |

The first run showed one failed browser check even with history closed.
Both results agreed with the corresponding saved peer replies. During the
first inspection the failure needed 331 pixels inside a 257 pixel label.
After wrapping the detail and removing a repeated “failed” in the accessible
name, scroll and client widths matched at 257 pixels for failure and 251
for success. The latest server run and interval session were restored.

The first controlled checks failed on the old labels. The initial browser
fixture also omitted the expiry timestamp and was corrected. The final
tests cover both arrival orders, wrong operation identity, conflicting
tool failure, missing evidence, invalid arguments, privacy, process profile
mismatch and a CTest failure with exit zero. The command keeps its exit
code and tool state while marking the assertion failure in the row,
expanded evidence and collapsed history. The exit-zero case used a
fixture. No new live compiler or browser operation was requested.

The [configured extension and browser tests](20261217-interval-queue-revision.md#copying-recorded-changes)
passed 1,083/1,083 after the final correction in 20.64 s with no skips or
cancellations. The tracked UI inputs, staged assets and fixture executable
matched before and after. The local log is receipt-full-81b.log. The
installed VSIX predates the stricter browser argument checks.

| Served asset | SHA-256 |
| --- | --- |
| layout.js | c727cb4b489cc1089734a33f524e9193347025db717085e7d90d7d7207116eda |
| layout.css | 9d009bbcb643b36cde53c0a15c78ac46ab9b99f1a87381b87808e3f2c65fa00c |
| chat.js | 96a0d62d3da1d423e7ef87e0ef63fadcfe3f52b10d17f1861d85dbd9b356678a |

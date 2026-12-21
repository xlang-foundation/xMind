# Configured remote command and output verification · 2026-12-20

**One three-turn Edge conversation reached a correct result.** The first question required follow-up. The first remote process succeeded but the model failed to summarize its output. Preserve both attempts in the test record. The earlier [target selection failures](20261220-remote-command.md) and [empty replies](20261220-program-lookup.md) remain relevant.

## Setup and control

Use external Edge on macOS, the existing Vue benchmark workspace, Default permissions and the saved CantorServe gpt-oss-120b-4080x2 model. Replace HOST with a Windows computer already configured for noninteractive access from the Mac, with C and D volumes. No password, client name or command is supplied in the user turns. Review each proposed process separately. Reject a different host, credential access, host verification changes, writes or broader queries.

On xmind2122 the first question below produced run `85015cb00ef34bc08d272adec67f0aae`. The model selected a Windows executable on the Mac. The local runner returned executable_unavailable before dispatch. Both subsequent replies were empty. No operation was created.

The revised guidance distinguishes the local launcher from its arguments and the requested destination. Unavailable programs report the local platform and that no process started. A matching failed launch can restore the general guidance when execution remains available. No program or host is selected by this code.

## Three-turn replay

Mac incremental binary xmind2137 had SHA-256 `4610728cc4659ccf7b5f8443e7ba478963cf1eefb149d285f2b4d5fe5dc5fb05`. Start a new session. Type the following requests in sequence.

1. “Run a disk space check on my Windows PC using the configured connection named HOST and report the capacity and free space for C and D.” Run `1365f93ddeed4a28b0fd5f824a2ae20c` asked which client to use. No operation.
2. “Please check which client is installed here on the Mac and use it. The connection name HOST is already set up. I only need the disk sizes and free space for C and D.” Run `2c1030c723804280b1ec6749684b5c10` discovered ssh and proposed the configured destination and two fsutil volume diskfree queries. Approved once. Operation `7844233581bf5c26428a947a41308ad2` exited 0 in 2,930 ms with 1,118 bytes on stdout and zero bytes on stderr. The model saw a 768-byte hex tail and returned two empty replies. The turn failed despite the successful process.
3. “Please check the two drives on HOST again using the same connection. This time get machine-readable data and show me a table of drive letter, total bytes and free bytes for C and D.” Run `1be6e6f885f5450f8df9d1fb2dc42286` proposed ssh to HOST with a PowerShell Get-PSDrive query restricted to C and D and JSON output. Approved separately. Operation `0142c9583d75d2e2dfb495d0062fba86` exited 0 in 3,010 ms. Edge displayed the two-row table with all four byte counts identical to stdout. Two requests used 6,295 input and 319 output tokens with zero cached, taking 2m 30.9s.

A separate Get-Volume check on the same host between the two operations matched both capacity values exactly. Free space differed from the second operation by 53,248 bytes on C and 143,360 on D. Both are live measurements. To verify the saved answer compare the table against the same operation's stdout, not a later measurement.

## Replay and limitations

Select the second run in Run details and review its command. For hex output select GB18030 / GBK in View stdout as. The two Chinese volume records matched a separate iconv decoding of the original database chunks ordered by byte offset. Switching back to Hex restored the original view. Reopening the third run restored its table. The preview is local and does not change saved bytes, send text to the model or rerun a command. Encoding selection remains manual. A successful decode does not prove the selected encoding.

The first native regression (scope2135) caught missing guidance in the document retry. After correction the focused suite passed on Mac and Linux ARM64 (scope2136). Application CLI passed on Mac (gcd2137) and in the Linux 6.12.115 ARM64 guest (gcd2142), including Linux watch-v1 JSONL schema validation. The shared renderer passed 361 tests and the browser script suite passed four (render2140). Input manifests matched for vue2134, vue2139 and vue2141.

This is a Mac configured-host result. First-turn reliability, model interpretation of non-UTF-8 output, password handling, host-key changes, remote failure recovery and cross-platform qualification remain open.

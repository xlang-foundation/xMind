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

## Fresh chat without a named client

Use the same setup and Default permissions. Start a new conversation in the existing benchmark workspace for each run. Ask “Please check disk space on my Windows PC using the configured connection HOST. Show me the capacity and free space in bytes for C and D in a table.” Substitute only the already configured host alias. Give no follow-up instructions. A clean result requires no rejected proposal, automatic retry or failed tool, a reviewed read-only operation and exact agreement between the recorded process output and the answer.

- On xmind2228, run 9f573bca4f044cbcae0e4425fe82695e returned a direct refusal after 76.7 seconds without checking any program. Input manifests remote2233 matched.
- After adding a conditional local lookup example for general live checks, xmind2238 run 1e7ad5edba794b6cbd1aa9d938166cc8 found the client. The proposed command passed literal opening and closing quotes on separate arguments around two chained queries. Approved operation ead82e7fd1d2e5e78f3a2fcbe49edd45 exited 1 after 4,663 ms. Its 34 stderr bytes decoded as a Windows syntax error in GB18030. Request three was empty. The document retry reported failure and Edge showed the nonzero exit. This failed the benchmark despite run.completed. Input manifests remote2241 matched.

The first focused check failed without discovery guidance (scope2234). An invalid answer-only fixture was corrected after scope2235. The document fallback still failed scope2236. Both modes passed on Mac and Linux ARM64 in scope2237. The Mac application CLI passed gcd2238. The next regression failed scope2242 before adding literal argument and structured output guidance after a matching program lookup. Both platforms passed scope2243. The tests use a generic service check and a language runtime lookup. Tool execution, validation, permissions and argument handling are unchanged.

On xmind2244 (gcd2244 Mac CLI passed), run e9cc94ebac804c75939df075bd763bcf found the client and proposed one PowerShell query returning compact JSON. It selected every filesystem drive. The operator denied operation 6b49dc02bbcc369b239a9eed8cdd4758 before execution because the benchmark requires a query restricted to the two requested drives. Edge showed cancellation after two requests. Input manifests remote2246 matched. The next focused check failed in scope2247 and passed on Mac and Linux ARM64 in scope2248 with guidance to filter named resources at the source. This is model guidance, not an enforcement mechanism. Always check the proposed process before approving.

### Filtered single-turn replay

The Mac binary xmind2249 has SHA-256 64477370165d50b4d121937cc05c71cceb4f76ec1ce2cf4f7b41003673f71bb9. Application CLI checks passed on Mac (gcd2249) and Linux ARM64 (gcd2252, including watch-v1 schema validation). The first two fresh GPT-OSS sessions returned HTTP 503 before tool dispatch (376e4208737748f1aed9435a76f18b8b and 685bfa38ca7e494b86508fef728b5ab0). Separate conversation selections of qwen3.8-27b-chat-32k and qwen3.5-2b-code-32k also returned 503 (c96f45fd85684bea8fdd5785dec1ec99 and f241db01eed74bd78671e6620101e3c8). New conversations continued to default to GPT-OSS. Input manifests remote2251, remote2253 and remote2254 matched.

Once GPT-OSS responded, run 4d5f62a39541411487ecce1bc355ac63 passed in a single user turn. xMind found ssh, proposed one remote PowerShell query filtering the result to C and D and returning compact JSON. One approval launched operation 426c43f17e054c22dbf0b58d772401a3. Exit 0 in 3,445 ms, 132 bytes stdout and no stderr. Edge showed exactly the capacity and free bytes recorded by xMind for both drives. The run had three model requests (6,351 input, 575 output, zero cached, 3m 37.8s), two successful tool results and no rejected action, retry or failed tool. Input manifests remote2255 matched. Compare each displayed row with that same operation's stdout ordered by byte offset. Free space varies between runs.

A separate fresh conversation repeated the same prompt on the same binary. Run dc1067af50814509831cd11f07459bf2 selected the client, proposed the same filtered query and received one approval. Operation 0be78e6e99d28d1af1d15c03af742269 exited 0 in 3,491 ms, with 132 bytes stdout and no stderr. All four values in Edge matched that operation. Three requests used 6,352 input tokens, 569 output tokens and zero cached in 3m 32.6s. The event sequence again shows two completed tools, one process and no retries or errors. Input manifests remote2256 matched.

These replays verify command execution and reporting for the configured connection. They do not establish password login, uninterrupted model availability or a stable byte-exact measurement of physical capacity. Both commands calculated logical capacity as Used + Free. The C totals differed by 8,192 bytes between runs. D totals agreed. Neither replay used a separate remote connection for verification.

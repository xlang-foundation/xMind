# Explaining an observed program result

Repeat the [two queued prompts](20261217-command-once.md) in a fresh Edge
conversation with Default permissions on this Mac. Use the same Vue benchmark
and CantorServe gpt-oss-120b-4080x2. Approve only the two specified argument
vectors. Neither prompt names a source file or suggests an algorithm.

## Failed explanation with model guidance

Session c8882a35d58c740a26c9c91d4aa367e0 on binary 0f55642c
ran each command once. Run adeb4968 correctly reported the invalid argument
and exit 1. Run 76dc1f76 recovered from an empty response, reported exit 0
and stdout 3, then attributed the output to printing the first argument.
There was no source read. Usage across the two turns was 3155/92 and
5259/377 input/output tokens with zero reported cache tokens.
An independent check with `./streak 9 1 2 4 4` still printed 3 and exited 0.

## Local source check

For a direct run and explanation request, match a successful command receipt
to its proposal and the requested executable. Use the normal workspace tools
to find one visible sibling source and read one page. Do not infer build
provenance from a filename. The lookup covers simple root names and selected
compiled languages. Complex build layouts and Windows remain unverified.

The isolated macOS build 9cb9f5e8 passed native requested source, web stream,
web request queue, POSIX commands and chat provider contracts. Restart
preserved 1890 runs, 8223 messages, 112697 events, 1084 operations and 121
inbox records against the checked backup. Edge reloaded the benchmark
preview with 1593 entries.

Session 8c280eb36f7a7c03b338f71adf276b97 showed one queued prompt.
Run 55040e50 executed once, returned exit 1, empty stdout and the expected
invalid integer diagnostic. Edge reported 2 requests, 3161 input, 87 output,
0 cached and 67.4 seconds. Run 67f315c3 rejected a response without command
evidence, then executed exactly once after approval 788753d1. It returned
exit 0, stdout 3 followed by a newline and empty stderr. The list and
read receipts show one lookup and a complete 116-line read of streak.cpp
(SHA-256 101aefe372ccfa41a28f24da779e13082ebb28de4e985fe1204c152ee3c5aa10).
The executable and source hashes were unchanged.

The second answer traced the strict comparisons at lines 11–24, including
the reset on equal 4s, identified 1, 2, 4 as the longest run and correctly
compared both exits. Edge reported 3 requests, 5475 input, 750 output,
0 cached and 186.1 seconds. The final request took 112.441 seconds including
51.371 seconds to first token. This passes the two-turn behavior check.
It leaves latency, broader source resolution and release parity open.

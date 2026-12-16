# C++17 build and tests from one prompt

Trial 1330 completed the [previously failed task](20261216-crc-build.md) in one user turn with individual Default permission reviews. One incomplete reply required a retry. This is one successful run on macOS, with a first-turn duration of 425.1 seconds.

## Reproduce in Edge

Use the previous Mac setup, benchmark checkout and budgets. Start a fresh session with both new target names absent. Keep the old trial files. Use CantorServe gpt-oss-120b-4080x2 and review each file and argument vector individually.

> Create a small C++17 command-line utility in crc32verify.cpp that prints the standard CRC-32 of a single text argument as eight lowercase hex digits. Support empty text and a --self-test option with known test vectors. Compile it as crc32verify, run the tests and show me the result. Leave the rest of this workspace unchanged.

Run `e4c7513ae6744b37bf8248a7782be8a5` recorded the following operations.

| Operation | Action | Result |
| --- | --- | --- |
| c425b399c4778914e3b864af01f6c8fd | Create crc32verify.cpp | 1,729 bytes |
| aab39959b96da15053e79b5ab1e7d418 | `/usr/bin/g++ -std=c++17 crc32verify.cpp -o crc32verify` | Exit 0 |
| abdd30826b17c5a00fcc0c74a33bbb23 | `./crc32verify --self-test` | Exit 0, silent |
| 4700fb4736cb60ea36809a8956e67cfb | `./crc32verify ""` | Exit 0, 00000000 |

The source checks empty text, a, abc, message digest and 123456789. Trial 1331 independently ran the self-test and compared 57 single-argument invocations against Node 26.12.0 `zlib.crc32(Buffer.from(input)).toString(16).padStart(8,'0')`. Use empty text, 123456789, the pangram below, 你好, a newline between a and b, --, 00000000, 🍋, 8192 x characters and 7D@#z repeated each odd count from 1 through 95. All matched with exit 0 and empty stderr. The 32,884 other workspace entries remained unchanged.

Trial 1327 passed 25 native checks. Trial 1328 passed 1,016 client checks. Trial 1329 deployed the local Mac build. SHA-256 values follow.

- Runtime `20e7dfb94d721a3690944c73e38dcf7abfd04ec1cf69f8ae4efcce4507408ed7`
- Source `e1d43c0e1850766387ed2ee49745ccd8b01c3138e788c38a615912574a444e49`
- Executable `e6db49a54df4811da6fd7ea8c4702c68288bf7c4a3fd93b34e2572393eed3675`

## Follow-up and persistence

> Once that is done, run the compiled utility on the text "The quick brown fox jumps over the lazy dog" and tell me the actual output and exit code. Do not change any files.

Run `9355daccdfe040818dd94dacea276439` used operation `323e3a6fd2f3c3d397b42c30c5a612fe` with the entire phrase as one argument. The receipt and answer both showed 414fa339 and exit 0. Both target hashes and the rest of the benchmark inventory stayed unchanged.

Reload Edge, expand Turn 1 in Metrics and compare with schema-validated `xmind --port "$PORT" --workspace "$PROJECT" usage 157a49ff50e8232424c71d6433827050 --json`. Six requests in turn one included an empty reply at request four and a JSON retry. Two more completed turn two. All eight reported zero cached tokens. Both surfaces agreed on 16,199 input, 1,226 output and 17,425 total tokens, zero failed turns, 481,778 ms of model time and 535,634 ms of turn time rounded in Edge.

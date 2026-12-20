# Linux C++ repair in Edge and independent Mac verification

On December 19 Pacific, xMind ran inside an ARM64 Linux 6.12.115 guest
on this Mac. Microsoft Edge ran on macOS. The existing Vue benchmark
provided the four interval files. The guest received copies in RAM.
The original Mac project was unchanged.

## Live test

CantorServe served gpt-oss-120b-4080x2. Under Default permissions I
approved the two Make commands and the reviewed two-line edit.

| Turn | Requests | Input | Output | Cache | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: |
| f425f1c5ce1d4418882c6d75223d88eb | 3 | 3,603 | 224 | 0 | 103.9 s |
| 40e995bdaf09078162895c15c3cd8663 | 6 | 15,799 | 646 | 0 | 375.4 s |

1. Asked xMind to run `make -f intervals.mk check` once and explain the
   result without editing. Make exited 2 because clang++ was missing.
2. While the first turn was active, queued a request to replace both
   hardcoded compiler commands with `$(CXX)`, preserve every other line
   and run the same target. xMind started the queued turn automatically,
   read the file, edited lines 3 and 40 and ran the target. The process
   exited 0 in 445 ms and printed `PASS 1006 interval checks`.

Two empty replies recovered through retries. The reported usage includes
90 output tokens for these attempts. The time includes approval waits.
Zero cached tokens were reported across nine requests.

## Reproduction and verification

Use [the Linux web procedure](20261219-linux-mac-edge.md) in the trusted
validation directory. The live test also requires the original local
`vue-benchmark/intervals{.mk,.cpp,.hpp,_test.cpp}` files. Their four
SHA-256 values are pinned in Tools/check-linux-build.zsh. The files are
local benchmark artifacts and are not distributed with xMind.

```sh
zsh Tools/check-linux-build.zsh "$directory" "$edge_stem" "$zig" "$kernel" "$ca_bundle"
```

This opt-in fixture verifies 29 Debian packages before adding them to
the guest. It relays guest TLS only to serve.cantorai.com on port 443.
Open the printed loopback URL in Edge, configure a disposable project
key in guest Settings, and perform the two turns above. Revoke that key
before sending TERM to the printed host PID. I verified Revoked in
CantorServe. The harness then checks unchanged C++ files, exact recipe
contents and the presence of both agent-built executables before deleting
the guest binaries for a clean GCC rebuild.

- Guest receipt `build-20261220T020201Z-45271.receipts` recorded a clean
  GCC build, 1,006 checks with UBSan, seven extra CLI cases and guest pass.
  The Make target also exercises 20 shell cases.
- On macOS I reconstructed the two substitutions in a separate copy in
  the existing validation directory. The Makefile matched the guest SHA-256
  `bb5e170721a88e0987bf88a19ea14697c69bcd49ef746a02aed88fbc7a624ada`.
  Running `make -f intervals.mk check CXX=clang++` passed the same target
  (`mac783.log`).

## Stream teardown regression

The live Linux console recorded an ASGI CancelledError during the queued
workflow. Both turns finished. The production POSIX session test now
replays a completed local turn eight times, alternating EOF and early
disconnect, verifies the run remains completed and checks server stderr.

On the same Linux image (edge-20261220T014438Z-42273), the new test
failed before the transport change (`baseline787.serial`, status 256)
and passed after replacing only xmind_web.py (`baseline788.serial`,
status 0). The response now cancels the sibling reader or disconnect
listener without cancelling the ASGI request owner. Mac POSIX session
testing and all 32 Mac browser-server tests passed. The synthetic Mac
test also passed before the change. The live provider run predates the
fix. These checks do not qualify a Linux desktop or release package.

The fresh post-fix Linux run passed 17 scenarios. The five journal checks
are in `journal-20261220T021433Z-46578.receipts`. Edge 159.0.4402.72
and eleven additional scenarios are in `edge-20261220T021450Z-46938.*`
using Tools/check-linux-web.zsh with `--contracts`. These covered command
and server owner loss, removal recovery, edit skip, session persistence,
stream teardown and application CLI including watch schema validation.
The optional graph catalogue returned 404 as before. Graph execution
remains unverified.

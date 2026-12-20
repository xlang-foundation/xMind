# One creation, one build and a skipped duplicate

This controlled regression covers the [live UPC failure](20261220-upc.md)
and the extra self-test seen in the [ISBN task](20261220-isbn.md).
The TLS peer supplies scripted responses and usage. The native CLI starts
one request in the Vue benchmark. Headless Microsoft Edge on the Mac
reloads before each approval and checks the source text, working directory
and exact argument vector. The compiler and resulting program run on
the platform under test. No production account is used.

1. The peer proposes creating xmproof.cpp. CLI exec exits 4 for review.
   The test checks that the file is absent. CLI watch continues from
   the last cursor and Edge approves creation.
2. The peer verifies the written bytes and returns an empty stream.
   Edge shows recovery. The peer holds the document retry while checking
   the original task, the focused system instruction and the literal RUN
   guidance on the final message. No ACTION example may appear there.
3. The retry proposes the compiler. Edge approves the build, the
   no-argument self-test and a demonstration using 21. All three processes
   exit 0 and the last prints 42.
4. The peer requests the no-argument test again. The journal must have
   exactly four operations and four approvals, including the creation.
   The skip event must reference the original test operation and exit 0.
   A seventh model request returns the answer.
5. The CLI verifies the original and resumed event sequence against full
   replay and an empty terminal suffix. CLI usage and the Edge table
   agree on all seven requests before and after reload. The supplied
   totals are 84 input, 28 output and 42 cached, with cache included
   in input. These counts exercise accounting only.

## Reproduce

Follow the [empty-reply harness setup](20261220-empty-cli-edge.md#reproduction)
with the native sources from 8bedcd65 and the updated Tools in this change.
Add empty-build to the Mac mode list. Use the existing benchmark with
xmproof and xmproof.cpp absent. For Linux enable EDGE_TEST_CPP=1 in the
contract driver Tools/check-linux-web.zsh and select handoff-empty-build.
Use the GCC packages pinned in Tools/linux-build-packages.txt.

The Mac used the next1916 objects with the isolated transport linked
as xmind-empty-only, SHA-256
`b4484cbb75c1a262ec22e0af3d95b621ec397ec5f650f834c7e27eb32edcc73a`.
Linux used next1917 in a diskless Linux 6.12.115 ARM64 guest, SHA-256
`a1aba764df0b38de1d09f8680dfcda0e5505890698f9813c89ef3288f723d0db`.

## Attempts and receipts

Mac em1921 incorrectly expected the first request following recovery
to stream. The client uses a document once more and then resumes
streaming. The assertion stopped the run after compilation, leaving
a fixture executable that changed the workspace inventory. The log,
database and verified executable were retained. Mac em1923 passed
after correcting the transport expectation.

Linux em1922 timed out at the 90-second guest deadline during compiler
review. Shutdown hid the original error. The test had required the Mac
compiler path. Linux em1924 passed with the resolved GCC path
/usr/bin/aarch64-linux-gnu-g++-12, the original deadline and explicit
review logging. Mac em1925 passed with /usr/bin/g++.

| Operation | Mac em1925 | Linux em1924 |
| --- | --- | --- |
| Create | af31cbd7e930e6caab01e047fddf5b45 | 9ffd3a3886a3cdc1e8b42b9b9ce05920 |
| Build | 41da04ca437d521eea961a6b547366b0 | 3783cb896bfc9ebbdf7b7bf26ec3f8d5 |
| Self-test | 8873d10f0397ad1ced307519f9cbc475 | 586278af087fd85abe389d57ed8fb54c |
| Example | 43e742b473acffbffd43a78c5c176955 | 4da8417733f56ff3bb8c21d34cac7f46 |

Final runs had matching input manifests and paired browser and journal
identities. Each Linux guest exited 0. The failure scenarios passed by
reporting their expected failure without an extra file change.

| Scenario | Mac session | Linux session (em1924 build, em1926 others) |
| --- | --- | --- |
| empty-build | 9f516631f88e3aa5f45ed5eaf6477788 | 88ce415dc9ec0c82bf91e7729866e6f1 |
| empty | 4166d2c671b20e9035b8d5910e3741c8 | 5d1249c77bf8e6ee57a272c8dbcc178b |
| empty-short | 20556aea2de8f80aaf2daab6cd6bd513 | 96fe4b192a01266d2ed40e0753788f0f |
| empty-edit | f6f0c0ffb785375bde81a8b5c1ea6a03 | 3548bd9e2c3eff24dc85e37780909d42 |
| empty-edit-short | 94251ad57a632045159da81f546b70a9 | 80a62a19b832c234907a91dd70b92a79 |
| empty-edit-failed | 7d815a7747846727cabb3f399c7b1f4f | 87769d0bb562fd8a5f37c3c6eca819fb |
| empty-edit-disconnect | 1d40ad4151aa7b7bf303c8c24645ecaa | 29753d40ecfc0834e092649d39740dfa |

# Edge and a durable parent application on the Mac

External Edge, Default access, CantorServe gpt-oss-120b-4080x2 and existing Vue session `5be50cb0bab39c6f64bc9974b37dd05e`. Use [the Node host example](../native-interactive-cli.md) with a private host database outside the benchmark. The local database must be separate from xMind's runtime database. Keep the same backend, caller and workspace scope across restarts. Supply credentials through the environment. The live trials used Node 26.12.0 and validated watch records against the repository schema.

## Edge submits and CLI decides

Trial 1450 passed 13 native contracts including a new disk restart exercise. The host rejected extra prompt or cursor fields in attach, saved the exact request, run and session IDs before discovery and resumed at sequence zero after discovery failed. The controlled peer exercised approval, another restart, terminal failure and offline reopen. It recorded no submissions by the observer.

Trial 1451 used the integrated Mac executable from [trial 1446](20261216-separated-edits.md). Submit in Edge.

> Verify the latest ID change. Run node node_modules/vitest/vitest.mjs run --project unit --no-cache packages/shared/__tests__/normalizeProp.spec.ts once. Report the count and exit code from this run. Do not edit files.

For run `c9a4781e6ce84452aa2a158eaa14bf05`, use the run ID as the watch request ID and call store.attach with diagnostics and tool receipts enabled. The observer exited 4 at event 88964. A fresh Node process reopened the host database. CLI review matched Edge operation `f71c838f5cb1efb0e5f35bf72e1d0c67`, the Vue directory, exact Node executable and arguments, empty environment overrides and foreground profile. Verify the workspace identity, revisions, expiry, operation and session before submitting the returned review ID once to decide. Edge updated without reloading. Vitest passed 31 tests with exit 0.

Resume in another process from the persisted cursor. The host received 17 new events through 88981 and exited 0. Offline resume returned 46 events with one approval and one execution. Edge and CLI agreed on 13,479 input, 191 output and zero cached tokens over 4m 40.4s. The observer estimated 252,019 ms of model time from journal timestamps. Session usage measured 252,000 ms. The difference included journal overhead.

## Timing correction

Trial 1452 added opt-in response timing for diagnostic watches. Prefer measured elapsed and first-token times for the matching attempt, retaining the timestamp fallback on old journals. All 13 native contracts passed in 48.60s. Trial 1453 passed 1,019 browser and VS Code automated tests. Trial 1454 passed POSIX session selection, isolation, conflict, reset and redaction checks. The integrated Mac arm64 development executable had SHA-256 b0551a34f89a5214125829feaf0691239ba31d789542add1694d8f303165e106. The checkout included other work.

## CLI submits and Edge decides

Trial 1455 used store.start with diagnostics and tool receipts, revision 1 and request ID vue-intervals-5be50cb0bab39c6f64bc9974b37dd05e-1455.

> Run ./intervals_test once in this workspace and quote its exact output and exit code. Do not rebuild or edit files.

The existing executable independently printed PASS 1006 interval checks. Its SHA-256 was f99aec8b4b7520086884259bbdb84e9c1ffd8776190510730d1dd4a2d202c01d. Edge followed run app_8c4187e5bbe631a6b41f1c8482e8fcf2cf881a1e821e072c2d0cb59bf1617f83 without reloading. The host exited 4 at 89016. Review operation 7dbdfc964c917418a75208a58d426d0e in Edge and allow the workspace executable once with no arguments. Edge showed the same output and exit 0. Resume in a new host process. All 55 new events followed the saved cursor through completion at 89071, exit 0. Reopen offline with store.resume({}, request_id). The 74 records included one queue entry, one approval request, one execution, one success and one completion. C++ inventory and Vue test hash checks passed.

| Request | Input | Output | Cache | First token ms | Elapsed ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tool | 4551 | 44 | 0 | 74236 | 75398 |
| Reply | 4451 | 51 | 0 | 68772 | 73669 |

The offline host and session usage agreed exactly. Expanded Edge rows matched to display precision. Edge showed 9,097 tokens and 2m 45.3s wall time, including time outside the 149,067 ms spent on model calls. Deliberately pinned history, installed VS Code and Linux and Windows releases remain unverified by these trials.

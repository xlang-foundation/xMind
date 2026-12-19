# Recovery after a silent model response on macOS

## Trigger and scope

The [original Edge run](20261218-posix-workspaces.md)
ce670e238b6941dba87b5337e66cd65b remains failed. After a successful read
the next response delivered keepalives but no output for 300,025 ms.

For a CantorServe inspection turn, the POSIX owner now permits one
answer-only retry after a silent timeout in the response body. A matching
nonempty read_file receipt must immediately follow the single read
proposal. The retry keeps the current request, including instructions
and observed content, disables tools and consumes another model call.
The original deadline still applies. At least 60 seconds must remain.
Cancellation, partial output, a previous timeout retry, an unresolved
ordered read or a failed file read precludes this path. A returned tool
proposal cannot execute on the retry.

The journal keeps the timed-out attempt. The event
`agent.read_answer_retry` links it to the next attempt. Usage marks it
`retried` with reason `read_answer_timeout`. Missing provider usage
remains unknown. No token counts are inferred from the retry.

## Reproduce

Use a completed Ninja build in an existing private directory. The test
builder uses the build's compilation and link commands with a separate
object and executable. Only the test copy of posix_agent.cpp sees the
test provider. Never package these test binaries. The normal executable
has no injection option.

```sh
cd "$build"
python3 "$root/Native/tests/build_read_timeout_peer.py"
node "$root/Native/tests/posix_read_timeout.mjs" "$build/Native/xmind-timeout-peer" "$sdk" "$d/ui" "$root/views/browser" "$w/xlang3"
```

The synthetic peer exercised the actual owner, queue, file reader,
persistence and usage endpoint. All four cases passed.

| Provider behavior | Attempts | File reads | Retries | Result |
| --- | ---: | ---: | ---: | --- |
| Silent timeout then answer | 3 | 1 | 1 | Completed |
| Partial output then timeout | 2 | 1 | 0 | Failed |
| Two silent timeouts | 3 | 1 | 1 | Failed |
| Retry asks for another read | 3 | 1 | 1 | Failed |

For the live test set XMIND_CREDENTIAL_KEY_FILE to the configured file
and use an idle local source database with an active CantorServe profile.
The runner takes a private online backup, sends the test question and
observed source to the configured provider, and removes the temporary
test database. The test injects an immediate response-body timeout
between the live read proposal and live answer. It does not simulate
five minutes of waiting or send a network request for the injected call.

```sh
cd "$build"
python3 "$root/Native/tests/build_read_timeout_peer.py" --live
node "$root/Native/tests/posix_read_timeout.mjs" "$build/Native/xmind-timeout-peer-live" "$sdk" "$d/ui" "$root/views/browser" "$w/xlang3" "$source_db"
```

Run e4d379dcb9c4ba09c7f941939368da56 completed on gpt-oss-120b-4080x2.
The journal contained three started attempts, two provider usage events,
one retry marker and one started and completed tool. The file receipt
recorded eight lines from offset 13 with SHA-256
`5f2141321b5b532499d59eb51f8c6e7667c1af5b7d1c8a9ddfa8ce3a227dd328`,
matching the checkout. The answer referenced CXX and
CMAKE_CXX_STANDARD_REQUIRED ON, consistent with lines 15 and 18.

The normal Mac binary SHA-256 was
`e74439d8b266c588d158ad182fa54ebd70fd933b6d783cc65b244ff5f8f5fe09`.
The first two test builds exposed a raw string delimiter error and a
missing test include. After correction the isolated build passed 58
native tests in 97.87 seconds and 461 renderer and controller tests.
Local logs include build382.log, build383.log, suite384.log and
render382.log. The normal build was started on port 56384. A naturally
occurring timeout on the new build in Edge, Linux and Windows recovery
and installed editor verification remain open.

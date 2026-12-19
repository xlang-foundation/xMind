# Diagnosing an xlang3 HTTP failure in Edge

Used the [existing CTest 53 failure](20261219-xlang3-ctest.md), xlang3
revision `a69399c860affb65a04b7ae959df39b0316957a0`, arm64 macOS,
Microsoft Edge 159.0.4402.72 headless, Default access, CantorServe
gpt-oss-120b-4080x2, session `7dc7455be8a9659eeed4fce14d94a429`.
Original xmind SHA-256
`18a1bf53ac316c982901f8c6810261be860e5403ee175dd2d822024994d0e08e`.

> Read tests/native/net/client.py, tests/native/net/server.py and tests/native/net/run_module.py. CTest xlang3_cli_net_module_server_client failed with actual=['False', '0', ''] and KeyError: 'X-Test'. Diagnose the earliest failure, explain what is still unknown and suggest one check to narrow it down. Read only, no edits or commands.

Run `56fd60166ac04508828fb3c693db8c00` read all three files before
dispatch. Events 2396, 2398 and 2400 matched the workspace hashes.
The single request used 3,784 input, 512 output, 0 cached, 76,528 ms
to first token and 154,219 ms elapsed. Limits were 300 s to first
output, 60 s idle, 480 s per call and 600 s per turn.

The answer correctly identified the false GET result, zero status and
empty body before the header lookup. Its advice to read the live server's
stdout and stderr after the port check could block indefinitely and
would precede the failing request. No such change was applied.

## Independent observations

The first standalone server launch lacked the Python library and exited
1 before listening. With XLANG3_PYTHON_LIB set to the existing SDK's
lib/python3.14, started build/xlang3 with the absolute paths of
tests/native/net/server.py and build/Release/modules from build.
Confirmed the listener belonged to that child on loopback port 18173.
The driver's connect-and-close readiness probe succeeded. The process
was still running after 120 ms. An independent HTTP client requested
/small with a three second timeout. The connection closed without a
response and the server exited on SIGBUS before cleanup. A planned
comparison without the readiness probe did not start because the port
was still in use. The probe's contribution remains unproven.

The macOS report xlang3-2026-12-19-095918.ips places the fault inside
a stack guard in ___chkstk_darwin, called from Interpreter::run_function
on an HTTP handler thread. In build/libxlang3_runtime.dylib (SHA-256
`b3e1c685aa4b86ccd5c4cc5993eeab6ee3e834cccd5e00b1388b8dc31ae317d7`),
otool -tvV showed a stack reservation of 0x120630 bytes for that
function. This exceeds the 496 KiB stack adjacent to the guard.

The earlier report xlang3-2026-12-19-084937.ips from the original suite
also recorded SIGBUS with the same stack probe, interpreter and HTTP
handler. Both reports matched UUIDs for the executable, runtime and net
module. The runtime UUID from dwarfdump was
`5608CD1B-C5A2-4AA2-835C-EF1F9DB3A8ED`.

**Build qualification caveat.** The cache declared Release but set
CMAKE_CXX_FLAGS_RELEASE to -O0 -DNDEBUG. The Ninja rule for
xlang_vm_loop.cpp.o had the same flags. The earlier 42/62 result is
for this unoptimized configuration. It does not establish the outcome
of an optimized build. CMakeCache.txt and build.ninja SHA-256 were
`554c3af77df9ff4d2447c6c8628e4fac3780cb9d4983ff3a6389869c9272dab9`
and `bb3c0df6e28b01870db75ad491b62aff3fdaaf16c1d91f5d9a2c7308e0c374ff`.

## Follow-up after updating xMind

The two new native regressions initially failed in sequence. The source
selector did not accept a named CMake cache range, then the inspection
request lacked guidance for piped subprocesses. The fix permits bounded
explicit ranges only for automatic cache selection. It preserves the
existing 200-line total budget and normal tool permissions. Tests cover
whole-file exclusion, unsafe paths, tool vetoes and evidence from another
turn. The CantorServe inspection prompt now gives nonblocking diagnostic
guidance when a current tool result contains a piped subprocess. This is
model guidance, not an execution guarantee.

The isolated native suite passed 60/60 in 36.63 seconds. After checking
both workspaces were idle, restarted xMind on port 56384 with SHA-256
`cb2772d36fae080fd04f2b74bf4c0a604fa380e530d0c10850dbe22b8ffe9687`.
Reopened the same session in external Edge.

> Read lines 26 through 43 of build/CMakeCache.txt and lines 18 through 59 of tests/native/net/run_module.py. Which C++ optimization level is configured for this build? Reconsider your proposed server diagnostic. What single check would safely show whether the server exited at the time of the client failure? Give a brief answer. No edits or commands.

Run `75fa65ba3ae74d248b1e4c3bd3bb05f8` recorded exactly the requested
18 and 42 lines at events 2811 and 2813, before model dispatch at 2815.
The call used 3,717 input, 177 output, 0 cached, 74,497 ms to first token
and 89,348 ms elapsed. It correctly identified -O0. The proposed poll
after readiness but before starting the client missed the possibility of
a crash during the request. This is a partial result. The tracked xlang3
inventory hash remained
`c5f111e013f306de4cf7f8839d37152772ac8a08ca4cfeddeee035c6c20446f9`.

## Diagnostic edit

Clarified that the process should be sampled in the failure branch
after the dependent operation and before cleanup. Applied the same
guidance to edit requests. The isolated native suite passed 60/60 in
36.01 s. The idle restart used xmind SHA-256
`7c6c9791c8d138373d8f86ba59407b20a72f47437d00ffa0765e1bcb8361b4c2`.

> Edit tests/native/net/run_module.py to include the server process status in the existing client failure message. The server might die during the request. Preserve every existing check, error detail and cleanup step. Make the smallest change and do not run commands.

Run `e320aa439dd1484192d4d91b14915f04` read the complete 64-line file
at event 2908 before dispatch at 2910. Original file SHA-256
`e1fbd4d09acc094709b16700a2a4fec4358792a26166d869b464dd585be9607b`.

The first request used 4,852 input, 342 output, 0 cached, 107,307 ms to
first token and 134,279 ms elapsed. The turn limit was 1,800 s with the
same per-call limits as the review. Compared the full diff and checked
the preview with simulated processes before allowing operation
`fc900155e69c33e79515b6bf8d1e35ca` in Edge. The only addition was
`f"\nserver_status={server.poll()!r}"` in the client failure exception.
It preserved every original check and sampled before the finally block.
The saved bytes matched the preview (SHA-256
`5a72a3b4a1d3b8818e4a7f2cecd80beb6b5fb0b5982eb5b1ecafb977a1cc69be`).
Replacing just this file's digest in the tracked inventory with its old
digest reproduced the original inventory hash.

From the xMind root, run the [independent diagnostic check](../../Tools/check-xlang3-net-diagnostic.py).

```sh
python3 -I Tools/check-xlang3-net-diagnostic.py .agentflow/macos-web-capability/vue-benchmark/xlang3/tests/native/net/run_module.py
```

It passed five simulated cases covering success, nonzero exit with
matching output, signal termination and output mismatches with server
exit 1 and 0. It checks exact errors, polling order and cleanup. The
server status records a point-in-time observation. None indicates that
poll did not observe an exit at that instant. No native crash was needed
for these checks. The network failure itself remains unresolved.

The final request used 4,474 input, 43 output, 0 cached, 68,249 ms
to first token and 74,987 ms elapsed. Edge restored the correct
completed run and answer after reload. The journal checker matched
15 turns, 26 requests, 2 retries, 2 failed turns, one cancellation,
≥76,411 input, ≥3,391 output, ≥79,802 total, ≥0 cached, 1,961,763 ms
model time and 1,993,862 ms turn time. The benchmark edit stays in the
existing xlang3 checkout. This assisted sequence is not an unassisted
qualification pass.

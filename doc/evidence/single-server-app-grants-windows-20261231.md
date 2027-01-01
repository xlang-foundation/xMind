# Windows local application access

On December 31, 2026 the packaged x64 Release at `3585f58e` issued an
observation grant over native xlang3 IPC. A separate local HTTP client
read the exact session and lost access after revocation. The desktop
owner and its history were left alone.

## Packaged executable

The machine endpoint reported offline before the check. The packaged
CLI created an empty session in an isolated workspace. The resulting
server reported ready on `lrpc:17642`. Its PID was 32052 with creation
time 134432511616245655 in Windows file time.

The test client captured the CLI's 60-second grant in a private pipe.
It kept the credential in memory and used the returned loopback origin
with redirects and proxies disabled.

| Request | Result |
| --- | --- |
| Read the granted session | HTTP 200 and the same session ID |
| Enumerate all sessions | HTTP 403 |
| Revoke by public ID with the managed CLI | Confirmed |
| Read the granted session again | HTTP 401 |

The Release package and the running copy each matched all 1,730
manifest entries. The executable SHA-256 was
`095cafc810e63eaffa67471cde1ebcd92aba5760e24d7d46ddde69c0bb54769c`.
All ten embedded PNG icon sizes matched from 16 through 256 pixels.
The workspace remained empty. After the isolated owner exited the
machine endpoint again reported offline. The pre-existing desktop
process retained PID 45000 and creation time 134431822208258685.

## Build and verification

MSVC first rejected two JSON comparisons in the CLI. The corrected
build compares strings directly. The first focused test then failed
because the repository permanently reserves deleted session IDs.
The test now checks rejection of ID reuse, revocation at deletion and
refusal to issue new credentials for a deleted session.

The corrected HTTP contract passed in 3.36 seconds. It used the real
loopback server and xlang3 persistence with a recording executor. It
checked all four scopes, invalid grants, cross-session and cross-listener
denials, queued input, cancellation, membership changes, expiry and
revocation while a run event stream was open. No model was called.

All 96 native Windows CTest commands matched the generated inventory
and passed serially in 157.61 seconds, including the expanded HTTP
contract in 3.13 seconds. The file lists and hashes of 7,720 validation
inputs and binaries matched before and after the suite. Inventory SHA-256
was `a1e691f11305799626a337aa976cd62e82a9a6fa9a2e564b7f715b9642e34f5f`.
The compiler emitted existing third-party code page and C++ deprecation
warnings. The OpenAPI structural check found 20 paths, 24 unique
operations, matching path parameters and 85 resolved internal references.

The 101 Node-dependent registrations were excluded by instruction.
No Linux or macOS build was started here. This unelevated Windows
environment had no installed XMindServer service. Service startup at boot,
restart throttling and isolation across actual Windows accounts remain
unverified. The grant checks cover dedicated workspace listeners only.

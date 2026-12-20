# MCP write after form approval and a missing reply

This extends the [stdio recovery checks](20261219-mcp-inherited-output.md).
The new `form-lost` case uses an independent local subprocess and a real
journal. After a denial, the marker must still be empty apart from its
fixture header. A separate approval lets the peer request roots and a
confirmation form. The native test answers through the loopback HTTP
handler. The peer checks both responses and the private continuation,
appends the second request ID to the marker and exits with status 23
before sending its reply.

xMind must record an uncertain outcome for that exact request ID.
The receipt must omit the form content and private continuation.
After closing and reopening the database, an attempt to acknowledge a
peer error must fail. A new session negotiates a fresh tool and tries
the same write with fresh approval. The second operation must be
cancelled and the marker must still contain exactly one write.

## Reproduce

Follow the linked Mac and Linux build procedure with the current test
sources. Run the dispatch test, CLI recovery and Edge recovery. Use
`Tools/check-linux-web.zsh` with `--contracts` for the Linux workflows.
The focused guest runs here reused the existing Linux web image with
the updated fixture, peer, client and test scripts overlaid.

The earlier Mac run left SQLite sidecars from disposable test journals.
Those eight files were moved into the private validation directory.
The fixture now cleans up its own sidecars once the last owner closes.
The first Linux incremental compile lacked the HTTP include path. An
incorrect kernel filename prevented the first boot. An older VM runner
then failed to start the recovery test with status 32512. Using the
HTTP test includes, verified Image685 and the MCP recovery VM resolved
these harness failures.

## Results on ARM64

Run 1115 used external headless Microsoft Edge 159.0.4402.72 on macOS
with the Mac backend and a Linux 6.12.115 guest over the console bridge.
Edge reviewed the original run after restart. On both systems it showed
the instruction to check the target with no button to acknowledge a
recorded error. Read-only SQLite checks before and after review found
exactly one answered form bound to the original operation, the same
uncertain receipt and zero reconciliations. The form itself was
submitted through the HTTP handler by the test, outside Edge.

Direct CLI, interactive chat and the VS Code client module each ran five
cases. The 15 results matched across platforms after newline normalization.
All three kept the missing form reply uncertain. The Mac benchmark Git
diff and status hashes were unchanged after the final run.

| Dispatch fixture | SHA-256 |
| --- | --- |
| macOS | `837c9a1d5ab2a752aae0acd96933391b578f5cef2d839375f1232fea56e15923` |
| Linux | `fa3854f6fa962afad5c0272c7ef4f9337fce5243c9571f774ee8e03d540b1e6b` |

These checks cover a real local stdio write. Remote HTTP delivery,
live inference, a graphical editor and desktop automation remain separate.

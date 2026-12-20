# Linux CLI to Edge and back

The [recorded identities](20261220-linux-cli-edge.receipts) come from
bridge990 on Linux ARM64 6.12.115 and Microsoft Edge 159.0.4402.72
running headless on the Mac. The Linux VM used an isolated HTTPS peer
with deterministic model output and token counts. It contained a copy
of the Vue benchmark package manifest and a five-case Node test. The
Mac checkout and its saved provider were outside the guest.

## Flow

1. The Node test parent checked capabilities and launched /xmind exec
   with protocol 1, a unique request ID in the fresh database, and no
   session ID. The CLI exited 4 at sequence 13. CLI review confirmed
   the target and proposed contents. The file did not exist yet.
2. Edge opened the pending CLI session under Default access. It used
   Review pending action and Allow creation for clamp.cjs. The guest
   verified the actual file before returning the first answer.
3. Edge sent the follow-up and reviewed the node --test clamp.test.cjs
   command. The guest required the five-pass test output in the model
   request before returning the second answer. Edge reloaded the page,
   opened Metrics and expanded both turns.
4. Fresh CLI processes used watch after the saved cursor, usage and
   outcomes. Watch returned newer events for the same first run ending
   in run.completed. Outcomes identified one creation and one command
   with exit 0 and five reported passes. The journal and Edge agreed on
   both run and operation IDs in a single session. The test independently
   compared the written source, verified the test file stayed unchanged,
   reran the tests and checked 101 inputs against a separate range check.

| Turn | Request | Input | Output | Cached input |
| --- | ---: | ---: | ---: | ---: |
| Create | 1 | 101 | 10 | 20 |
| Create | 2 | 102 | 10 | 20 |
| Test | 1 | 103 | 10 | 20 |
| Test | 2 | 104 | 10 | 20 |
| Total | 4 | 410 | 40 | 80 |

The total was 450 tokens. Cached input was included in input. Edge and
the CLI checked every row. No further model call occurred on reload.

## Reproduction and limits

Run Tools/check-linux-web.zsh with --contracts using a verified Linux
journal image and its web test dependencies. The catalogue and handoff
scenarios boot separately with temporary loopback TLS material. Compare
the two log files with the following command from the repository root.

```sh
node Tools/handoff-edge.mjs --verify "$tag.handoff.console" "$tag.handoff.result"
```

This run executed that pair of VM scenarios using the existing cli981.cpio
base and journal-20261220T051251Z-82022 VM. The base SHA-256 was
d4cc7d644983e67af74626f8b28b474242c6ebb82187b5a2510dad4c71d45e2f.
The unified CLI and owner executable had SHA-256
19270b3dc079ed74bd97a58014f4185b9c82d4c7d4e4acf68ee94cafdbccb3c0.
The first driver waited on a hidden approval button (discovery985).
The next opened Review pending action before allowing. A later check
read the model argument content instead of the reviewed snapshot field
after_content (discovery987). Correcting that check and verifying the
workspace revision passed in discovery988. Discovery989 and bridge990
passed the stronger identity and independent result checks.

This verifies the test parent, native Linux runtime and Edge. It leaves
the shipping VS Code handoff, a Mac owner running the same scenario
and actual CantorServe model decisions unverified.

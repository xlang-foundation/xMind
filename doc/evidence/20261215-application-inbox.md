# Application inbox on macOS arm64

The [queue commands](../native-interactive-cli.md#queue-a-follow-up-from-an-application)
use the existing SQLite-backed inbox. The parent application can reconnect
by session and request ID after the server rotates its workspace authority.

## Verification on 2026-12-15

Run the commands from the [workspace check](20261215-queue-workspace.md#reproduce)
on the current sources. Use the existing Vue benchmark root, an explicit AJV
installation and the portable package. The test owns its temporary database.

- Three CTest contracts passed. After 129 claims the native test recovered
  the first run by submission ID and retrieved a cancelled receipt separately.
- The Node test launched the real executable and reopened the database in a
  second headless process. Separate CLI processes discovered the commands,
  submitted Unicode text through stdin, listed two prompts in order, retrieved
  the same submission after restart and confirmed cancellation twice. The
  server rejected reuse after cancellation. No run started. The test also
  checked denied access, stale workspace, changed revision, duplicate input
  fields, conflicting text and omission of prompt content from output.
- A loopback test peer controlled failures. A dropped POST reply produced
  exit 7. Read-only recovery returned the supplied claim without an additional
  write. Only the recognized capacity response returned exit 8. A duplicate
  receipt field and a foreign session failed closed. A claim racing DELETE
  returned the run ID instead of a false cancellation.
- Default provider checks, JSONL schema validation and the existing CLI
  application suite passed. No inference, live browser, Windows or Linux
  result is implied. Live queue dispatch across clients remains open.

Trial 182 linked the candidate and verified its signature. SHA-256 was
`e165f67edc2e0281f3d8fed8c015b55a2bcfb74f1fe20d89d7882c257013a5a2`.
The build inventory stayed at
`a08345d847855521a2d4b44cd960f65546fa66b08813cac4d6e340d5154c008d`.
Trial 183 included the additional peer cases. The suite inventory stayed at
`a517618e03cc3dc8c0bffbeaf1273cfc58d0ff68ed85a804f225d09532613648`.

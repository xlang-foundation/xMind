# Local server commands with an unavailable provider key

On macOS, run `node Native/tests/posix_session_model.mjs <xmind> <modules> <stdlib> <ui> <workspace> <packages> <browser-module-dir>` with absolute paths in a writable working directory. The test creates its own database and key file. It configures a loopback provider and enables approved web commands. On restart it removes only the disposable key after checking the saved session model.

Before this change, model-1265 recorded HTTP 500 for /server help. On the updated runtime, model-1267 and model-1266 both passed. A stale model, stale profile revision and missing binding each yielded 409. A model request still yielded 500 without creating a run. Local help returned 202 and completed. The ordinary missing-key error still needs a more useful user-facing explanation.

The local command retains the public selection for the execution budget. It still requires a configured profile. The check covers a missing file after startup, with no changes to the live key.

Grouped-1266 passed 21 selected native tests and session-views-1268 passed 1,014 browser and extension tests. The Mac runtime SHA-256 was `5376578dfc5dd8f036a9d282973007a00bca328a4f7b038b1df430fe801e9ad3`. Deployment 1269 restored the managed preview through the CLI and compared its body with cinema/index.html. In external Edge, submit `/server status 5173 /` in the owning conversation. Run `fb0b10ac1c4449d884a56397b2a78e5b` showed HTTP 200 with the preview link. Its journal recorded one tool start, one tool completion, one assistant reply, one run completion and no model events. The workspace inventory and C++ file hashes remained unchanged. Linux and Windows were not exercised.

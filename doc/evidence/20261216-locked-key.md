# Unreadable provider key and Send recovery on macOS

The [previous fixture](20261216-server-credential.md) returned HTTP 500 for an ordinary prompt when the disposable key file was missing. The client preserves an uncertain receipt on 500 because an unrelated server failure can follow a write.

Run the same [session model test](../../Native/tests/posix_session_model.mjs) with the updated runtime. A saved profile whose key cannot be opened now returns 409 with code `provider_key_unavailable` and a fixed recovery message on Send, model selection and discovery. The test verifies that the existing selection is unchanged and local help still completes. A new profile without a key returns 400. The CLI contract checks exit 1 and a fixed diagnostic without printing server detail. The shared client releases the rejected ticket, permits a fresh Send and skips a revision retry for this specific code. Profile revision conflicts still retry once.

For the manual check, keep the second disposable server open after the final profile assertion and print its Browser listening URL. Open that URL in external Edge. Select Independent conversation, enter “Explain this project in one sentence.” and click Send twice, waiting for the rejection each time. Before shutting down the fixture, list its sessions with GET /v1/sessions and read each session's runs.

- Trial 1273 preserved the draft but showed generic startup diagnostics. Its temporary session count check expected 201 for a GET and failed on 200.
- Trial 1278 used the corrected GET check. Edge showed the key recovery instructions at startup and after both submissions. The draft stayed editable with Send enabled. Independent conversation had zero runs. Model selection had only the completed local help run.
- Grouped-1275 passed 21 selected native tests. Session-views-1276 passed 1,016 browser and extension tests. The session fixture passed before deployment and after the manual check. The benchmark inventory and separate C++ hashes matched.
- Deployment 1277 installed runtime SHA-256 `34cf6602079cf2a5186af7eb7afe7b639feec6f572c88ee316d72b6ebc3d2db5` and the shared client. The CLI restarted the managed preview and the response matched cinema/index.html. On reload the live Edge tab showed gpt-oss-120b-4080x2 with Send enabled. The live key was unchanged.

These checks cover direct submissions. Queued input recovery, live provider inference after key replacement, and Linux and Windows behavior remain separate checks.

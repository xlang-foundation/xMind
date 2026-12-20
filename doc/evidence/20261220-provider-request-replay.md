# Provider errors in request history

## Live Mac discovery

On December 20 UTC, external Edge 159.0.4402.72 opened the Vue benchmark
on port 56384 using Tools/check-discovery-edge.mjs --mac-discovery.
One saved-profile lookup returned HTTP 504 from xMind after 10,133 ms.
The selected model remained gpt-oss-120b-4080x2 and Send stayed enabled.
Separate unauthenticated checks returned 200 for the CantorServe home
page and 401 for /v1/models. Neither proves authenticated inference is
available. The preceding live failed turn had HTTP 503 without a retry
time. The UI should never invent a waiting period for it.

## Linux service and external Edge on Mac

Use the catalogue and retry-time cases in Tools/check-linux-web.zsh
--contracts. The local replay used the incremental ARM64 Linux VM,
current UI assets and a disposable loopback TLS server. No external
provider or account was contacted by the VM.

* The catalogue-only case passed with zero inference calls. Settings
  recovered from an upstream 429 and kept the original selection.
* In session `e2c4dcf6fe94aeda7685369a77b3c505` the controlled server
  returned 503, model_unavailable and Retry-After of 120 seconds. Edge
  opened both disclosures and checked the retry time against the request
  interval, allowing two seconds of clock skew and rounding up to the
  next second. History, session metrics and the failure card agreed on
  12:02:11 AM local time before and after reload. The guest logged one
  inference call and exited with XMIND GUEST PASS. The private fixture
  message did not appear in the request details.

## Reproduction and scope

Use Native/tests/application_cli_contract.mjs with a real CLI, xlang3
modules, stdlib, web assets, workspace, web packages, Ajv and browser
module directory. Run the Linux application_cli scenario against the
same contract. The HTTP fixture disconnects after the first rejected
model reply. It resumes at sequence 4 and checks that the second
request alone carries the failure. It reopens the host SQLite database
offline and checks the same request records with no second submission.
An initial Mac harness edit referenced an undeclared variable in an
unrelated assertion. That assertion was restored before rerunning.

The Mac browser and extension run used the embedded ASGI fixture and
passed 1,249 tests. The Linux editor checks use Tools/check-linux-editor.zsh
with external test packages, separate from the guest service check.

| Artifact | SHA-256 |
| --- | --- |
| Linux application CLI test image | 07966e23a77d3d2032810071a65749c37532a03b48f617c9f832e20e7145be05 |
| 0.1.157 Linux ARM64 VSIX | 3e440ed08005979597e37a4e628cf1db391bf4c3edb185c013fca4debaf3f73c |
| 0.1.157 Linux x64 VSIX | bd1ff180aa0c1571b88b2cbcbf4683977865f71b9fc8dbac6ebf37ff6f8d874b |

The final Mac and Linux ARM64 application runs exited 0. The added cases
covered rate limiting, model unavailability, a mismatched provider code,
an invalid retry timestamp, a recognized stream failure and an unknown
stream code. When the second request had no usage receipt, the four
totals retained the first request's values and were marked partial.
Both Linux editor archives passed 552 checks each. x64 used QEMU user
emulation. These runs do not qualify a native Linux desktop release.

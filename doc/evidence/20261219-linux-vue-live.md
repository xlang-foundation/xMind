# Full Vue build and tests through live Linux xMind

On December 19 Pacific, external Microsoft Edge on this Mac connected to
Linux xMind on port 56385. The Linux ARM64 backend used CantorServe
gpt-oss-120b-4080x2 and Default permissions. The project was the same
707-file input as the [paired Vue check](20261219-linux-vue.md).
The build and test processes each ran once through the web UI after
review of the exact Node executable, argument list and workspace.
The first turn failed. This is an assisted recovery.

| Turn | Requests | Input | Output | Cache | Time | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 0cdc06a5f5124bc19f135a9a3d9844d0 | 2 | 2,771 | 128 | 0 | 60.6 s | Empty replies, no command |
| 28b43966182f4614a72f2d1025efb1f1 | 3 | 3,434 | 100 | 0 | 91.3 s | Build exit 0, process 10.491 s |
| 9edb75181da4862b8f72dcff54c9a7c2 | 3 | 6,917 | 273 | 0 | 165.2 s | Unit exit 0, process 18.550 s |

The initial message was “Build the entire Vue project here with node
scripts/build.js once. Dependencies are installed. Leave source files
unchanged and tell me briefly whether the build succeeded.” After
both empty replies, the queued test prompt was held. I cancelled the
held prompt, then sent “Run node scripts/build.js now in this workspace.
Report the exit code only. No edits.” After the command exited I queued
the following turn before the model returned its answer.

```text
Run this once and summarize passed, skipped and failed tests. Use unit* literally and leave sources unchanged.
node node_modules/vitest/vitest.mjs run packages/ --project unit* --maxWorkers=2 --reporter=dot --reporter=json --outputFile.json=temp/xmind-unit.json
```

The build response was 0. The test turn started automatically and
recovered from an empty reply. Its answer correctly reported 185 test
files passed, one skipped, 4,192 tests passed, six skipped and zero
failed. Session Metrics showed three turns, two empty replies retried,
one terminal empty reply and 209 output tokens on empty replies.
All eight model requests contributed to usage. The dashboard confirmed
the temporary benchmark credential was revoked.

## Independent verification

The live console and receipts are under the local validation stem
`vue-live-20261220T022848Z-50161`. The guest started without built
packages or a previous report. The source comparison passed, all 62
expected JS files across 11 packages were present, and four Vue global
bundles passed runtime checks. The JSON report and an independent
Linux rerun both matched the prior Mac test inventory by path,
name and outcome. The four GC tests passed separately. No ASGI
exception appeared during the failed turn or the queued handoff.

The original host comparison failed after guest success because Vitest
prefixed a receipt line with its terminal cursor restoration sequence.
The corrected receipt reader was run against the unchanged console.
It found both matching inventories and the GC receipt. The image,
driver, CA bundle and relay hashes verified. The first receipt file
was retained. The comparison digest for both reports and the Mac was
`519bf3d15b0d385304841d7a4cb629d09c20997a7fda238751c4bbb2a8d77c85`.

## Reproduction

Start with the verified paired Vue image, trusted validation directory,
ARM64 Linux kernel and CA bundle. Run the command below on the Mac.

```sh
zsh Tools/check-linux-vue-live.zsh "$out" "$vue_stem" "$zig" "$image" "$ca_bundle"
```

Open the printed loopback URL in Edge, save a temporary project key
in Linux xMind, select the model and send the messages above. Only
retry a failed request after checking that no command ran. Revoke
the key before sending TERM to the printed host PID. This closes
the provider relay and triggers the independent checks. The VM has
a 25-minute deadline. A fresh model conversation may differ.

The live guest predates the follow-up change to command guidance.
The run verifies the JavaScript build and unit workflow. Type checking,
declarations, a new end-to-end feature, a Linux desktop, and release
packages need their own evidence.

## Follow-up command guidance

The initial wording did not select the existing foreground command
instructions. The Mac regression failed with “explicit project build
lost command guidance” (test804.log). After the change the same native
POSIX contract passed in 26.01 s (test805.log). A Linux rebuild of the
command contract passed on a cold boot with the updated test binary
over the verified paired web contract image (cmd806.serial). The tests
check both request formats, restrictions, planning examples and a
missing command tool. This proves prompt selection only. The cause of
the provider's empty responses remains unconfirmed.

# Vue build, queued tests and type check in Edge

On December 19 Pacific, external Edge on this Mac drove a Linux ARM64
xMind build including be4c383f. The guest ran Vue 3.5.46 with the same
707 source inputs as the [paired test](20261219-linux-vue.md).
CantorServe used gpt-oss-120b-4080x2 with Default tool permissions.
The Linux executable SHA-256 was
`b3dd7d4f44aea0b772f0647a0bca737c886954c3e889180aab7b22aba0a6f03e`.

| Turn | Requests | Input | Output | Cache | Time | Command result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| fd9d44df01dc48c1b7b8e03f72a90d25 | 2 | 3,385 | 56 | 0 | 82.1 s | Build exit 0 in 10.469 s |
| 5e6d276091a4ac352ded07cea8aa5201 | 2 | 4,808 | 219 | 0 | 132.0 s | Vitest exit 0 in 18.587 s |
| 5345475da4146f286a4f21a41a7ca685 | 3 | 7,624 | 92 | 0 | 137.7 s | Type check exit 0 in 6.498 s |

Follow the [live instructions](20261219-linux-vue-live.md#reproduction).
Use the original failed build prompt and queue the same unit prompt
from that report. During the unit turn queue “Run node
node_modules/typescript/bin/tsc --noEmit once to type-check the project.
Tell me the exit code and any errors. Do not edit files.” Review each
command before allowing it in /tmp/vue-benchmark.

Both queued turns started automatically. The first two commands were
proposed on their first requests. The third turn recovered from an empty
streaming response before approval. Each command ran once. The final
answers agreed with the exits and test counts. Metrics showed 15,817
input, 367 output including 34 on the empty reply, 16,184 total and
5m 51.8s across three turns. Cache was reported as zero. The dashboard
confirmed revocation of the temporary key. This one successful replay
does not establish the frequency or cause of empty responses.

## Verification and failure record

Local stem `vue-live-20261220T024058Z-51367` retains the original
failed guest receipt. After the three UI turns the verifier confirmed
unchanged source, 11 packages, 62 expected JavaScript outputs, four
working globals and the same test inventory as macOS. Its independent
rebuild then failed to find Rollup. The verifier now includes the
workspace node_modules/.bin directory on PATH.

A separate offline boot used the same image with the corrected guest
script overlaid in newc format and the vue_build entry point.
The combined SHA-256 over package paths and bundle digests matched
the live build at `9bf2b0885aa147951095cb64fe054ca648b4f584ca91d5582ccc608bdf8f32ca`.
A second direct build reproduced all 62 files byte for byte.

The offline suffix was `.cold1797734919`. Both offline Linux inventories,
the live inventory and a new native macOS run agreed on 4,192 passes,
six skips and zero failures. The normalized inventory SHA-256 was
`519bf3d15b0d385304841d7a4cb629d09c20997a7fda238751c4bbb2a8d77c85`.
Both platforms passed the four separate GC tests, source type checking
and the dts-test project. Linux also passed declaration emit, Rollup
declaration bundling and the built consumer test. The Mac source
manifest matched before and after testing.

The fixed guest ran offline. A fresh end-to-end live run of the revised
verifier remains open. Native macOS checks used the command line.
This exercise does not qualify a Linux desktop or either release package.

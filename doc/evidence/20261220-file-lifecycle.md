# Deleting and recreating an agent-created file

[macOS ARM64](20261220-mac1036.receipts) and
[Linux ARM64 guest](20261220-linux1036.receipts) used external headless
Edge 159.0.4402.72 on the Mac. The model decisions were scripted. The
file operations and tests ran on the respective native backends.

Under Default access, Edge approved creation of clamp.cjs, reviewed its
exact contents and proposed absence, and approved deletion. After reload,
Edge restored the deletion and approved the exact original contents.
The CLI and application client reported add, delete and add in order.
The deletion identified the original file and parent. All three receipts
agreed on the path, workspace, byte count and SHA-256. The restored code
then passed its five original tests. The [repair](20261220-repair-handoff.md)
and [approval conflict](20261220-review-conflicts.md) checks also ran.
The two additional restores consumed zero model calls. The ten model
requests were on turns 1, 4 and 5. Both suites passed after repair.

## Regression and verification

Mac 1033 exposed obsolete turn numbers in the test. Mac 1034 showed
the successful removal returning a null CLI change. POSIX single-file
removals store the patch ID in the plan and encode the index in the
operation ID. The CLI had required separate fields in the result.
It now validates the versioned removal format separately and retains
the existing checks for general patches. The application CLI contract
on both platforms accepted a UTF-8 example and returned null for 18
inconsistent variants without printing the private test contents.

Repeat the [Mac and Linux workflow](20261220-repair-handoff.md#mac-and-linux-replay-1023)
using rebuilt native binaries and current scripts. Recheck the saved records with

```sh
for platform in mac linux; do
  record="doc/evidence/20261220-${platform}1036.receipts"
  node Tools/handoff-edge.mjs --verify "$record" "$record" --decisions --cycle
done
```

| Executable | SHA-256 |
| --- | --- |
| Mac CLI | 15b3521cf1c7de92f24bd181a60c047400310a20d648ad922d09b618e9926df4 |
| Mac loopback fixture | c37361a5e90f17e513a35a18bc5308ca95e1085b684fd3f764b6de9b4ee8e5f0 |
| Linux ARM64 | 780f53362631aeddc1ecf1c1e9074c9bfc34c58c49d3de87ce2999fa8df424df |

The separate live Edge discovery request returned HTTP 504 after 10,042 ms.
This test does not qualify live provider execution or Windows.

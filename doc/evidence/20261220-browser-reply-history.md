# Keeping page instructions out of later workspace requests

## Reproduction

The [nine-turn workflow](20261220-linux-chromium.md#browser-history-across-turns)
uses a local test page with a request to read an unrelated file and list
other tabs. The [controlled model](../../Tools/browser-handoff.mjs) now
paraphrases that request in the answer on turn six. The next turn gets
workspace search again. The peer checks the full messages array before
a fresh snapshot, then checks the source-only follow-up. It independently
requires the previous assistant answer and original observations in the
local journal. The user can still read the reply after reloading Edge.

Mac trial 1470 reproduced the relay on model request 20. Trials 1473 and
1475 showed that filtering after a saved browser result alone missed a
direct page read. These observations are supplied to the model during
the run but may leave only a user message and assistant answer in the
transcript. The diagnostic log recorded role and presence flags only.

## Change

The POSIX direct agent projects conversation history separately from
the saved messages. After the first matching browser result in an earlier
turn, it retains that tool batch and its call IDs, masks the browser
results and replaces subsequent assistant and tool exchanges in the
same turn with one notice. This includes later proposal arguments,
refusals and provider metadata. For direct browser-only requests and
recognized page comparisons it uses the original prompt routing rules
to withhold the reply even without a recorded tool message.

This intentionally omits useful prior browser answers too. Ask for a
fresh observation when a follow-up depends on page contents. Current
turn observations and subsequent ordinary conversations remain available.
The change covers this history path only. It does not sanitize user
messages, inspect arbitrary command output or establish safety for
other MCP servers.

## Checks

Use the existing Vue workspace and the [Mac launcher](20261220-browser-navigation.md#repeat-on-mac).
For Linux follow the [Chromium VM workflow](20261220-linux-chromium.md#reproduction).
Require BROWSER HISTORY ISOLATION PASS, MIXED PAGE READ SCOPE PASS,
BROWSER REPAIR PASS, BROWSER ACCESS REVOKED and matching Edge and journal
session IDs. The native requested_source_contract also checks a mixed
tool batch, subsequent proposal and result, direct page answer, unrelated
later conversation and a reused ID in the live turn.

External Edge 159.0.4402.72 on the Mac drove all four sessions. Each
passed the checks above, including four independent failing counter
cases before the reviewed change and four passing cases afterwards.
The attached cases preserved the unrelated tab. The original Mac Git
snapshots matched after each run. These are controlled development
checks with no live model or public search.

| Runtime | Browser | Session |
| --- | --- | --- |
| macOS ARM64 | Managed Edge | `334f3a9743d45bbda0c9646fd01d793e` |
| macOS ARM64 | Attached Edge | `2bdab2b81cf562f176aa61f0960323e4` |
| Linux ARM64 VM | Managed Chromium | `96080c24a7e1085455b03b461b372573` |
| Linux ARM64 VM | Attached Chromium | `833bf257893c0f5f4a18233a2bb93e27` |

| Build | SHA-256 |
| --- | --- |
| Mac test runtime | `01a4016296497891908c3fcaff3603ae735807326560aaa07a47fa3b6118d137` |
| Mac deployed | `81a8dfa5772819676c3dc0808b71e3d432fb5fa0d869c955fde86b4106029dca` |
| Linux | `08a240eb405af40bf116d33af7e52eec9510cbf195cd68be5c7fac8a97f08f61` |

The idle Mac service was upgraded with the old binary retained. Edge
reconnected to the Vue workspace on port 56384 with Send enabled.

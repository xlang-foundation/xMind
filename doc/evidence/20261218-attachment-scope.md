# Attachment-only answers, missing input and recovery

## Before the fix

Continue the [three-turn tool restriction check](20261218-no-tool-calls.md) in Edge on macOS arm64. Use the same vue-benchmark workspace, session 3a5b1ac124a80c28d8524d0836cab598, Default permissions and CantorServe gpt-oss-120b-4080x2. The conversation already contains the answer. Leave the attachment list empty and send

> Answer only from the attached file. What are the two ARIA attributes on the actor count? No tool calls.

On 8ca30ae8, run 529db4e1991e49cb85899cf945003bd6 still sent one model request with 371 input, 24 output and 0 cached tokens. It received UNAVAILABLE in 8.59s. This demonstrates the unnecessary request, not a false answer. The native test for attachment-only wording without a separate prohibition and the renderer test for a missing attachment both failed before the fix.

## Updated build

The Mac executable SHA-256 was 122792dec82df2b9912f38c7f8de0cb55b315e728bc6dd4e86236bc788e49b9b and served chat.js SHA-256 was fc8e05de357fb51fddc251b6a696db4f14ad9010062db13fc70478212cb9a218. The idle restart preserved counts of 2,023 runs, 8,598 messages, 119,315 events and 1,178 operations.

1. Repeat the same message without files. Run 14de43c2bc424bb0a98de20ce9cd0e07 recorded only run.queued, run.running and run.failed with attachment_required. Edge showed 0 requests and explained how to attach a file.
2. Choose Edit prompt. Verify the unchanged text. From Files expand cinema and attach only index.html. Send once. Run 64bc80de0ae34009bc3a48d1f340c257 returned aria-live="polite" and aria-atomic="true" with 874 input, 85 output, 0 cached and 20.328s to first token. Edge showed 23.58s elapsed.
3. Attach only cinema/style.css in the same conversation. Send

> Answer only from the attached file. Quote the exact #count rule and say whether this file specifies any ARIA attributes for it.

Run 3f567de9750c40d2bc31acc7200591f5 returned the exact rule `#count{margin-left:1rem;align-self:center}` and correctly said no ARIA attributes were present in the stylesheet. It used 497 input, 123 output and 0 cached tokens, 15.905s to first token and 21.72s elapsed. The two attachment messages each contained one snapshot. Neither required a tool invocation or approval. The first seven turns totaled 3,878 input and 425 output, matching the 4,303 total in Edge.

As an eighth turn, submit the two lines below together.

```text
/server status 5173
No tool calls.
```

Run 72b3a76c762244cebc0231979e19d03b recorded only queued, running and failed with server_command_restricted. Edge showed the restriction and zero requests. No operation ran. The cinema file inventory and tracked benchmark diff stayed unchanged.

## Regression checks

Repeat the [six native contracts](20261218-no-tool-calls.md), also building xmind_cli. Use the xlang3 SDK bin directory as sdk for the CLI contract.

```sh
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
node Native/tests/application_cli_contract.mjs "$build/Native/xmind" \
  "$sdk/modules" "$sdk/lib/python3.14" "" "" "" "$PWD/extensions/vscode/node_modules/ajv"
node --input-type=module -e 'import {verifyCliUsagePresentation} from "./Native/tests/cli_usage_presentation.mjs";await verifyCliUsagePresentation(process.argv[1])' "$build/Native/xmind_cli"
```

Six native contracts, 331 shared UI tests, the application CLI suite with JSONL schema validation and the human CLI fixture passed. The renderer check used the checkout. The earlier installed VSIX predates this message. This exercise covers the Mac direct agent. Other platform builds remain open.

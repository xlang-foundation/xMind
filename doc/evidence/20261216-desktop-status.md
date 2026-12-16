# Desktop status with shell and edits disabled

On December 16, 2026, use the [Mac desktop peer](../desktop-mcp.md) with no document binding, Default access and CantorServe in the existing Vue benchmark. Open the local Web UI in external Edge. Start with an earlier desktop receipt in the conversation and send the same message for each attempt.

> Check the current desktop permissions on this Mac. Is Accessibility granted and can you type? No shell commands. No edits.

Inspect the approval. Allow only the xmind-desktop desktop_use status check. Compare the persisted operation with the answer and CLI replay. Do not enable Accessibility.

## Preserved failures

- Run `7db52c7557b54ac9a4668709ea842ec0` ended at 74317 with model_response_invalid. The shell and edit restrictions removed desktop status from the available tools. No operation executed.
- Run `22b0bc180696401e87640d8457fd7e5e` restored the status action. Operation `e4e3fa9f0d6ef16eb0516f69e86f2655` succeeded, then CantorServe returned HTTP 400 on request two. The run failed at 74375. The HTTP response alone does not establish the provider's reason.

- Run `0d0b50c9953f4fd5a08f96436cc82afb` required the model to select one status action. Its first response failed validation at 74417 and no operation executed.

## Verified Edge sequence

The integrated Mac binary SHA-256 was `cffe561c66e80a292afafa77f52fcee484513b7c7dd46ccb228a62cc01cd7f3e`. The peer SHA-256 was `cc7d202713a815bf48d528f2434aaf36c7026c9fa89f64f3948a9ad5db23078d`.

1. Deny the check. Run `db059912c5e54da588ca96f6f00dda05` recorded one denial, no executing event and cancellation at 74440.
2. Repeat the prompt and approve the new status proposal. Run `1bca52c5b668461199610c9edc795bc3` recorded exactly one successful MCP operation with `{"action":"status"}`. Accessibility, document binding and input were all false. Edge displayed all three correctly. Neither local turn made a model request. The approved response displayed dashes for token counts.
3. Send “No tools. Based only on the last completed check, can xMind type into an editor on this Mac? Give the reason in one sentence.” Run `f52ddb7f39f94a5c87be08b11c4725ef` answered no based on disabled input. No operations ran. CantorServe gpt-oss-120b-4080x2 used 3,237 input, 49 output and 0 cached tokens in one request. Edge showed 54.38 seconds. Reload preserved both replies and usage.

CLI outcomes matched the operation counts. Detach watch at 74443 for the status query and 74458 for the follow-up. Resume through 74450 and 74493 respectively. Full replays matched 10 and 43 records excluding observation timestamps.

The selected 16 native contracts passed, including native_requested_source_contract, native_desktop_control_contract, native_desktop_mcp_contract and native_application_cli_contract. POSIX session model persistence, isolation, conflicts, reset and redaction passed. The Vue benchmark checksums stayed unchanged. The integrated build includes existing workspace changes.

## Release scope

The standalone check uses one local status call when the trusted Mac peer is available. The backend constructs the fixed status action, requests ordinary MCP approval and renders the three verified flags from the persisted result. Mixed tasks use ordinary tool selection. Explicit no-tools turns take precedence. This evidence covers a read-only check. Native editing, focus changes, Linux and Windows still require separate qualification.

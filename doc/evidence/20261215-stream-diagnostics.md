# Chat stream failures after HTTP 200

The [live reconnect check](20261215-activity-decisions.md) preserved run
`4f5c329b824548739e0d580745188bf6` in the existing Vue benchmark. Events
37763–37766 show HTTP 200, first body, attempt settlement and failure.
The original parser used one diagnostic for both non-object events and
objects with an error field. The saved event cannot identify a more specific
cause. No provider configuration was changed.

## Reproduction on the Mac

1. In external Edge open Activity, Run details and select that failed run.
   Expand Recorded model protocol diagnostic. The UI now explains the
   ambiguous stream failure and displays `chat_provider_error_event`.
2. With the authenticated workspace CLI, run
   `watch 4f5c329b824548739e0d580745188bf6 --after 37765 --jsonl`.
   The payload has only the failed state. Append `--diagnostics` to get
   `provider_protocol_error` and the same diagnostic as Edge. Both exit 1.
3. Restore the prior selection. The maximum journal sequence remained
   37818. UI, runtime, C++ sources and binaries matched the initial inventory.

The installed Mac binary SHA-256 was
`117a1bee1b40bdcd09f12d103b1a7b49bb2f67ff35b276f556f1d4ed460bb471`.
The local build included existing worktree changes outside this patch.
The cinema preview was restored and compared with its index file.

## Controlled failures

The native model_stream_protocol_contract and model_request_contract passed.
The stream test injects an error after a tool delta. It requires rejection,
no model.done and a failed finish. Known tool truncation, invalid tool,
upstream protocol and rate limit codes are distinguished. Private or
non-string codes never become diagnostics. These are synthetic events,
not additional live provider failures.

The [application CLI contract](20261215-cli-busy-discovery.md) passed with
schema validation, including filtering an unknown code and an unrelated
failure reason. The shared renderer suite passed 181 tests for both native
reason names and other existing behavior. The installed VS Code extension
was not retested. Local logs cli-239 and layout-240 recorded matching
pre/post digests b5023cd3f8ebf2f1949b5498a3586264398e68effa6d34163e9b1db8928afc24
and d66a5c6956914d6eb96eb03e5125102b8260f9a81048398e2d45f091451bdcf8.

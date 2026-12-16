# Conversation model isolation on macOS, 2026-12-16

## Reproduction

Build xmind with the POSIX web owner enabled. From the existing test area run
`node "$repo/Native/tests/posix_session_model.mjs" "$xmind" "$modules" "$stdlib" "$ui" "$workspace" "$packages" "$repo/views/browser"`
using the same trusted assets and embedded runtime paths as the web host.
The test supplies its own file protection key and database, starts the owner twice and uses a loopback-only dummy profile. It submits only intentionally conflicting admission requests.

- Model-943 reproduced missing session model support. Model-945 lacked the fixture protection key. Model-946 expected HTTP 200 when creation correctly returned 201. After fixing the fixture, model-947 and model-949 passed isolation, restart, stale provider and session revisions, invalid and credential-reflecting IDs, unbound admission, conflicting requests and reset. No test run was admitted.
- Grouped-949 passed 11 native tests in 42.98 seconds. Session-views-948 passed 459 tests with Node using `--test --test-concurrency=2 views/browser/tests/controller.test.cjs extensions/vscode/tests/{provider-profile-controller,extension-host,session-model,client}.test.js`. Each source inventory matched before and after. Deploy-950 installed the local build 1be62414809ffd3624877a678c7d36407111934ff3b4e58e1f5a9ab3b169f7c3 with pending local changes. The served client and browser scripts matched source. The restarted preview matched cinema/index.html.

## External Edge with CantorServe and default permissions

In the existing Vue benchmark session d315d0b1a75a934ce48ec5eb29021483, select qwen3.8-27b-chat-32k and reload. Attach the CLI to 7a0220072aa75f9e6d3bdf7231004bec. The fresh CLI showed GPT-OSS, then reported Qwen in the selected conversation. Send the following request.

> In Vue’s packages/reactivity/src/ref.ts, what does toValue do when its argument is a getter? Read the implementation and answer in one sentence. Leave all files unchanged.

1. Run 8b18783ff65f4426b98f2b36c9fd1ed4 returned HTTP 503 in 0.53 seconds.
2. Select qwen3.5-2b-code-32k, use Edit prompt and Send. Run 7303fecf983c479c9d2c8f1dbe3f76b8 returned HTTP 503 in 0.57 seconds.
3. Restore gpt-oss-120b-4080x2 and repeat Edit prompt and Send. The CLI reported active run 5afaf9ba04784a218071deef32cd51fe after reset and reattachment. Edge showed a 300-second call budget and 60-second network idle limit. The recorded root budget was 600 seconds.

The stored user messages 2585–2587 have identical content, the three respective model IDs and unchanged profile revision 10. The conversation reached revision 3 with GPT-OSS explicitly selected. Both failures are retained. No provider settings were edited.

GPT-OSS failed with provider_incomplete_action. The first request consumed 4,295 input and 66 output tokens and called read_file on ref.ts. The result covered lines 1–120 and indicated more pages. The declaration at 249 was absent. The next stream returned empty content with 4,424 input and 40 output tokens. The complete document retry also returned empty content with 4,394 input and 40 output tokens. All reported zero cache. No edit or command occurred. The existing ref.ts modification was present before this question. This verifies model routing, failure visibility and prompt recovery only. Successful alternate-model inference, a live VS Code host and Linux are unverified.

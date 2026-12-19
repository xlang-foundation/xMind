# Two workspace owners in the Mac browser

Tested the isolated macOS arm64 build on 2026-12-18. The candidate
executable SHA-256 was
`98aeeeaa10e91a0a17c6c3092385e87ecec9cb7c9fdd65fa911f6fb44d57e7c2`.
It used a private SQLite backup of the idle Vue benchmark and the existing
xlang3 checkout inside it. The primary service continued running separately.
The two views share source files but do not synchronise conversation state.

## Interactive test

In external Microsoft Edge, select xlang3 in the sidebar. Compose an unsent
draft, open the Vue conversation 75d9b2fb and then return to xlang3.
The draft appeared only in xlang3. The first candidate had no provider
in the second workspace and disabled Send. After sharing the primary
profile service and rebuilding, Edge discovered three models, selected
gpt-oss-120b-4080x2 and enabled Send. Default permissions remained visible.
The temporary unsent draft did not survive the host restart.

1. Ask xMind to read the root CMakeLists.txt for its minimum CMake version
   and project name. Run d69ca260697941dcaa6f271a6523d675 returned xlang3
   and 3.20 in 42.04 seconds, using two requests and 1,931 tokens.
2. Queue a question about the C++ standard. Inbox item
   inbox_85441597bce94be592f78d2dcd9d1c50 was claimed by
   f3d382963f2b5c618aae9ad654d91c69. It answered C++17 in 35.83 seconds
   with one request and 2,056 tokens. Both answers matched the checked-out
   CMake file. Only the secondary database contained these two runs.
3. Ask about project languages and whether the standard is required.
   Run ce670e238b6941dba87b5337e66cd65b read the file. Its second request
   received keepalives but no output. It stopped with provider_timeout
   after 300,025 ms against a 300,000 ms first-output deadline. The
   independent check found C, CXX and CMAKE_CXX_STANDARD_REQUIRED ON.
   The xlang3 working diff hash stayed unchanged.

The automation connection interrupted two attempted mid-turn checks.
The first two replies were subsequently visible in Edge. Exact timing of
a workspace switch during a pending request remains unverified.

## Repeatable local checks

Run in the existing private build directory with two distinct existing
directories outside the private test database location.

```sh
node "$root/Native/tests/posix_session_model.mjs" "$build/Native/xmind" "$sdk/modules" "$sdk/lib/python3.14" "$d/ui" "$w" "$sdk/lib/worldsense-site-packages" "$root/views/browser" "$w/xlang3"
```

Both server starts passed. The old cookie was rejected with HTTP 401.
Missing or stale workspace identity returned HTTP 409. The second session
retained its own model selection and was absent from the primary catalogue.
The isolated Mac build passed 58 native tests in 93.01 seconds and 298
browser tests in 20.16 seconds. Local logs are suite380.log and multi380.log.
Linux, Windows and installed editor checks remain open.

# POSIX web owner and trusted xlang3 worker

macOS 26.7.3 arm64, Node 26.12.0, base 51daea9d, existing isolated Ninja
build with the same [persistence changes](20261218-mac-native-build.md).
The operator enabled the approved command and edit profile. The three
turns used the real CantorServe model gpt-oss-120b-4080x2 through the
local HTTP API. The test took a private snapshot of the existing Vue
benchmark database. It used a synthetic callable in the build directory,
and removed the snapshot and temporary configuration after each test.
No benchmark source or original conversation was modified.

## Failures and corrections

The initial build failed because a local skill selection shadowed the tool
selection (`web358.log`). Separate names fixed it. On the first live run
`f8df2e8154376e0601ccea8ab257848c`, the worker succeeded but the turn failed.
Run `feb748588414f0e48b396950be65de4d` reproduced it. The second request
received HTTP 400 after operation `00061d4aa47621c57bc4d8cdeba49f84`
succeeded. Clearing the tool list alone bypassed CantorServe's text
adapter. Marking the post-tool request answer-only restored receipt
projection while keeping execution disabled. Run
`cd8a6b3d9eca7932291cf7d745efa6f3` then returned the actual values.
Earlier denied operations remained denied.

## Reproduction

Use the [trusted worker setup](../authoring.md#selecting-a-worker-on-the-posix-web-server).
For the opt-in live test, supply absolute paths and an existing private
build directory. Use a benchmark database with an active CantorServe
profile, its matching credential key file and no pending work. The test
calls the provider and uses quota. It verifies the proposal before allowing
the fixture. The final scenario deliberately modifies the temporary entry
file before the decision.

```sh
cd "$BUILD/Native"
export XMIND_CREDENTIAL_KEY_FILE
node "$SOURCE/Native/tests/posix_xlang_live.mjs" "$PWD/xmind" "$RUNTIME" "$ASSETS" "$SOURCE/views/browser" "$BENCHMARK" "$DATABASE"
```

The unregistered alias returned HTTP 400 before run creation. The final
candidate produced these outcomes in one session.

| Run | Decision | Recorded result |
| --- | --- | --- |
| 363ea916aeab29f45ceae2275b800e6f | Allow | One successful operation. Both the durable result and final answer contained worker:Orchid and 42. |
| 7be391b7f15b9ba32cb4ac931cc1cecd | Deny | Operation denied and run cancelled. |
| 47a04f0bbb7064e642106da8e2279157 | Allow after source changed | Operation failed with trusted_callable_not_dispatched. Run failed with xlang_source_changed. |

The candidate passed 58 of 58 CTest cases in 90.93 seconds and 299 of 299
renderer tests (`suite362.log` and `render361.log`). The renderer tests
cover literal argument display and disabled approval for a malformed
source digest. A separate isolated startup served chat.js byte-for-byte.
The CLI and application client agreed on 7 historical turns, 17 requests,
58,029 input and 3,182 output tokens. These figures describe the existing
benchmark session, separate from the live worker test.

SHA-256 digests

- xmind `aa9d2df0b4ca9738ad5e5127a9e39766d9b2f69b7375bceffa264f9d42d38917`
- chat.js `7c346abf93961832b7caabbf5277c5578eecaa91e67a9d5318d36bc6065a79a1`

The screen was locked. External Edge interaction, live deployment, VS Code
host interaction, Linux and Windows runs are outstanding. The entry-file
check does not pin imported dependencies or sandbox filesystem access.

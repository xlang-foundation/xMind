# Indented omissions in CantorServe edits

On macOS arm64, Edge session `60da95225f0b74a50cf89518584f0b9f` used
CantorServe gpt-oss-120b-4080x2 in the existing Vue workspace. The nested
xlang3 checkout was at `a69399c860affb65a04b7ae959df39b0316957a0`
with an existing version JSON change. The original test script SHA-256 was
`71be335b126f9988e02aa0ccc2859fc3c9b7cbd1e2fd4ba2343a31704a9b2627`.

With XLANG3_PYTHON_LIB set to the configured interpreter's lib/python3.14,
`ctest --test-dir xlang3/build -R '^xlang3_cli_compat$' --output-on-failure`
failed at the module argv check because the working directory was a Path.
Without that environment the interpreter could not load site. A separate
attempt using the checkout binary itself as the harness interpreter crashed
with exit 139. The registered test uses the configured interpreter.

## Failed run and replay

Run `c68239b94f7c42378d22856f55f1c940` read the file and proposed two
str(work) conversions followed by an indented ellipsis and unchanged
environment checks. Edit `2fb3e638cbe4bb08d03463bcf59028e3` failed with
`too_few_matches`. Four requests used 10,480 input, 814 output and zero
cached tokens. The final reply was empty. No write or test ran.

Reconstructed a literal EDIT block using the saved old_text and new_text
and a read receipt for the original 78 lines. Both sections occurred once
at byte offsets 1192 and 2739. The new decoder returned a 1,923-byte
match and 1,933-byte replacement. Applying this in memory produced the
exact original with only the two conversions. This checks the literal
decoder independently of the original provider wire format.

Run the native checks with
`ctest --test-dir "$build" -R '^native_(requested_source|chat_provider|posix_commands|web_stream|web_request_queue)_contract$' --output-on-failure`.
All five passed in 23.59 seconds. Runtime SHA-256
`b0fc8ab018c9f1e071addf5c40ff50767630b89885df3b885431484ab45693da`
retained all 1,947 runs and 116,306 events across restart. The cinema
preview reopened in Edge with 1,593 entries.

## Edge retry and command review

Run `77b6dd88c1a94c80b1e212717e55dfd9` repeated the request. xMind
proposed a contiguous 271-byte match, so this run did not exercise gap
expansion. Approved edit `21d9dd3e65f8f58a5dcf596ee3590b9e` changed only
the two working directories on lines 33–34. The script matched the baseline
with exactly two `], work)` to `], str(work))` substitutions and hashed to
`c196ba2bf742478701731d26ff44472f0d4935a04ebbb79c6999264b2daf514c`.
Engine source and binary hashes stayed unchanged. Independent focused
CTest passed 1/1 in 1.66s.

Denied command `80f7534893a57531464f43182047e4bf` omitted the requested
build directory and proposed Debug and four jobs at the Vue root.
The turn ended cancelled with the approved change intact. The command
guidance now also applies after a confirmed write on both transport paths.
All five native contracts passed again in 23.38s including this regression.

Follow-up `12eda4ca15414bacadd3629c22b98ac4` requested just the test in
xlang3/build. After an empty stream, xMind proposed
`ctest -R xlang3_cli_compat --test-dir xlang3/build`. An independent -N
listing matched exactly test 57. Approved operation
`55582a7b527f23a9b99b425923aec13a` exited zero. Edge showed 1/1 passed
in 0.55s and the reply agreed. The turn took 150.7s across three requests
with 7,362 input, 184 output and zero cached tokens. This follow-up
preceded installation of the new post-edit guidance.

## Version JSON regression

On runtime `59529467a0d94b8eca90ea9135c9643ec8fb5e6f71a70b72b2adf07cf26a89e3`,
run `9f9781ad37cf49d79bde914f1852b12a` requested complete JSON coverage
using the existing assertion helper, keeping all prior checks. Edit
`1642df17a13d07149ea5babdc94f5a66` initially expected only the version.
It was approved in the benchmark to exercise failure recovery.
Command `254a7701792337f220fa021e9ab9afa6` targeted the correct build
and single test immediately, with the previous successful command also
available in history. It exited 8. Edge showed zero passed and one failed.
Independent CTest with --output-on-failure and CTest's LastTest.log
agreed that the actual output included implementation before version.

The streamed reply and its document retry were empty. The run failed.
The next user turn supplied the actual line from the log. This explicitly
assists recovery. In a separate build we added guidance to request
--output-on-failure when choosing flags. All five contracts passed in
23.50s. This separate build did not serve the assisted turn.

## Assisted correction and negative control

Run `89a84b3be3dd47658b1a901ab1adc9fd` proposed edit
`9db1038ae23bac974c9f21e80a0310fa` to check exactly
`{"implementation":"XLang3","version":"3.14.7"}` with the existing
assert_output helper. Removing the added line 38 in memory reproduced
the previous script byte for byte. Final script SHA-256 was
`0d3e0aa9a6b4294b90fa00a5090c84e16c15d6c2c68a3d8b7b59303b64286857`.
The engine source and tested binary remained unchanged.

For a negative control, pass the configured interpreter the harness,
an executable shim path and the existing build/cli_compat directory.
The shim delegates every call unchanged to build/xlang3 except a sole
--version-json argument, for which it prints the same JSON with version
0.0.0 and exits zero. The prior script exited zero against that shim.
The new one exited 1 at the added assertion with the incorrect version.
Independent focused CTest against the real binary passed 1/1 in 1.69s.
xMind operation `9f4037350367ccedb2b5ad1400084504` ran the same selector
as the earlier follow-up. Edge showed test 57 passing in 0.51s, exit 0.

The final reply matched the recorded command and one passing test.
Edge retained 3 requests, 12,830 input, 271 output, zero cached and
241.6s elapsed after installing the diagnostics build
`207d498b1bf81a2a9d30c7b3be46fb181b32fb5a3535209c8a403810ed4a9161`.
All 1,955 existing runs and 116,681 events survived. The new diagnostic
guidance still needs a fresh live failure recovery check.

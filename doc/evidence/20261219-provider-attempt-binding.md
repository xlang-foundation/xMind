# Provider errors across model attempts

The shared editor and browser renderer remembered a worker availability
failure by run alone. The new regression test failed before the fix when
a second request started and a generic provider failure still displayed
the previous 503. Each model start now clears the prior observation.
A dispatch records the attempt and worker generation for subsequent
diagnostics. A new HTTP response replaces error details while preserving
the binding. Older sequenced observations cannot replace newer evidence.

Run the renderer test named “late provider diagnostics cannot replace the
current attempt or worker generation”. It covers a new attempt, an
incorrect generation, late availability and timeout messages, an older
HTTP event and a subsequent successful response. Six targeted tests
passed after the change. The full Mac browser and editor suite passed
1,211 tests with zero skipped (browser911.log).

External Edge on macOS 26.7.3 arm64 submitted the root tsconfig question
in Vue session e296dbebba123e6b3cc843b3128ad50f using Default permissions
and CantorServe gpt-oss-120b-4080x2. The one attempt failed with HTTP
503. The journal contained no more specific cause. After updating the
renderer and reloading, the failure card and expanded Metrics row both
retained HTTP 503. Model time was 30.12 s and turn time was 30.13 s.
There was no second run. The cross-attempt fault above used synthetic
events, not this single-request session.

The Linux web check used the verified edge-20261220T021450Z-46938.cpio
with an appended newc archive containing the current linux-xmind as xmind
and ui/chat.js. Run Tools/linux-web-edge.mjs with the verified
journal-20261220T050717Z-80925.vm, Image685 and the combined image.
Headless Edge 159.0.4402.72 on Mac passed session, workspace, composer,
Activity and Metrics against Linux 6.12.115-0-virt aarch64. The optional
graph catalogue returned 404. The guest exited successfully.
The SHA-256 values for ui911.cpio and ui/chat.js were respectively
`95c05f6bc23f561bf2c90494805923a05f8ea3ca92f9d238131600602f3cb284`
and `f50bfe240e9a60b3fa20dbb4717f0d55b23b6c08eb867855204758af33e41bc8`.

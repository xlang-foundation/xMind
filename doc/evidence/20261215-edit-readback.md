# Repeated edit after verification on macOS

## Reproduction and scope

The [interval recovery trial](20261215-interval-recovery.md) ended with a second approval for an identical insertion. In run 7c3a0b0155254be2b8fe3edd13f60e9c the calls had different IDs but the same target, original text and replacement. The original line remained unique after insertion. Literal matching alone therefore permitted a second copy.

On the POSIX path a successful save now records the operation ID, file fingerprint and a digest of both literal fields with an explicit length boundary for the original. A later proposal must pass ordinary workspace checks and planning first. The latest identical edit on that same file in the same run at the same saved hash returns a skipped receipt referencing the first operation before review. A changed replacement or file still goes through normal review. The record is in memory and expires with the run. The browser displays “Skipped” and “Already applied” for this receipt. The guard does not detect paraphrased patches or a sequence of different edits with equivalent effects.

The CantorServe projection recognizes an immediately adjacent, paired edit, successful command and read of the same path showing the replacement. It omits the example edit in that situation and asks the model to report observed results or take a distinct remaining step. This is a prompt change only. It cannot mark the task complete.

## Reproduction checks

* The new requested source assertion failed on the previous prompt projection. With the change, both streaming and document retry prompts preserve the literal file and recognize the saved fragment. A different tool ID, failed command or absent replacement prevents the reminder.
* The POSIX command contract approves a real insertion, reads back the file and constructs a valid second proposal that would duplicate the line. It checks the original operation ID and exercises distinct replacements, field boundaries, new runs, new identities and equal-length changed contents. This checks the decision function with real file state. It does not force the live provider to repeat an edit.
* On Apple Silicon build xmind and the native test targets, then run `ctest --test-dir "$build" -R '^(native_requested_source_contract|native_posix_commands_contract|native_chat_provider_contract|model_request_contract|native_anthropic_(request|stream|history)_contract|xlang_repository_contract)$' --output-on-failure`. All eight passed in 13.82 seconds. The configured browser and VS Code suites from the previous trial passed 980/980 in 49.28 seconds, including the skipped Activity row.
* The local runtime SHA-256 is 02cb8f9059c860e3ec25c2d1d426aeec259884dc99884cc8683faeecd827bb1e. Source matched the build mirror. Deployment checked the executable signature, local API and served assets and restarted the existing cinema preview. This is a local build from the working tree, with no Windows or Linux qualification.

## Edge trial

In the same session under Default permissions with CantorServe gpt-oss-120b-4080x2, send the following after the previous denial.

> Edit intervals.mk to add one regression test for two touching intervals 1 4 and 4 9. Require exit 0 and exactly 8 followed by one newline, using the same sentinel pattern as the first example. Keep all existing checks intact. Run make -f intervals.mk check, read the file back to confirm the new test appears once, and report the result.

Run e37a66f906f64c9381290a8b049c0cfc cleared the composer in 840 ms. Before the edit the executable returned bytes 38 0a in hexadecimal for the requested pair.

The first request showed the new network idle explanation at 67 seconds with no visible update for 66 seconds. Edge offered one new Make recipe, then the exact requested make command. Both were reviewed and allowed. Activity showed PASS 1006 interval checks. The read at event 53979 returned the 1,171 bytes stored on disk. The three call IDs matched their receipts and the literal replacement occurred once. Request 4 reported exit 0 and one occurrence. Send returned. CLI outcomes showed one successful replacement and one successful process (1,386 ms, exit 0). Event 54132 completed the run. The model issued no repeat, so the live run exercised the reminder and the single-write outcome. The deterministic native and browser tests cover the skip decision and display separately.

Independent grading compared the full Makefile with the previous bytes plus a single copy of the first recipe with only the input changed. The new check passed the nine controlled output and status probes described in the prior trial, using 8 as the expected value. Rerunning the binary reproduced 1,006 checks and the separate input checker passed all 28 cases. Of 14,965 hashed files only intervals.mk changed. Its new SHA-256 is 524755febbb424bbed2e6d993fbb26ca23b02cb8f938bc8effcfed61b87c3b80.

| Usage event | Input | Output | Cached | Model time in Edge |
|---|---:|---:|---:|---:|
| 53913 | 4,616 | 613 | 0 | 155.0 s |
| 53942 | 5,009 | 30 | 0 | 78.8 s |
| 53974 | 4,417 | 38 | 0 | 69.9 s |
| 54127 | 5,542 | 190 | 0 | 102.2 s |

The expanded rows and journal agree on 19,584 input and 871 output tokens. CantorServe reported zero cache in every response. The full turn took 422.2 seconds, including 405.9 seconds of model time. Slow model responses remain an issue.

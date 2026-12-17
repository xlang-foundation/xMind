# VS Code reconnect and queue recovery on macOS arm64

## Reproduction and scope

Use the [isolated editor installation](20261216-installed-queue-restart.md) with the existing vue-benchmark, the installed external client, in-memory VS Code secrets, and the existing local runtime. Only this validation profile is in scope. The Code binary SHA-256 was 81244953f2f66b4baabf8701231bb1b4cc11ddabf8566053648c78663a563f83. The xmind SHA-256 was 86bd76ad4f94ec4bbd731c742ccef1822b5d1d3a46a09f846e8f2f9b4eb16e98.

The initial combined test invocation omitted the native ASGI fixture configuration. Trial 1600 passed 1,004 out of 1,005 and failed the browser planning transport test. Configure the existing embedded xlang3 fixture and include server.test.cjs as well.

```sh
d="$PWD/.agentflow/macos-web-capability"
export XMIND_BROWSER_TEST_RUNTIME="$d/Portable xMind"
export XMIND_BROWSER_TEST_HOST="$d/.native-source-179/build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

Trial 1601 passed all 1,036 tests. Trial 1602 installed external client 0.1.114 (VSIX SHA-256 69efb878f17b48388abc3acc2a94aea9915a9c1feb377a3ccdee760cbcd67fd6).

## Origin changes during startup

Trial 1603 exposed two issues. The restored sidebar prompted for the previous port even after the test bootstrap changed the origin. Dismissing that prompt revealed an independent setup error. The test used the browser origin for an API client and received HTTP 401. Use the current **xMind Server** listener reported by the runtime, checking that both loopback sockets belong to the same process. Never forward the server credential to arbitrary endpoints. The browser origin remains the user-facing link.

Trial 1604 reproduced the missing cancellation in the editor host test. The extension now cancels a pending startup prompt when invalidating a workspace. It ignores delayed input and verifies the same connection generation after asynchronous credential reads. Trial 1605 passed the new regression, same-origin credential delivery and ordinary user cancellation. Trial 1606 passed all 1,037 client and browser tests in 51.20 seconds. The before and after inventory of editor and browser sources, dependencies, served assets, runtime and helper binaries matched with SHA-256 f6abd5a7b4faf869b81e441ad8ada4ac6c453f286319ac835168c55a15826cb4.

Trial 1607 followed the same isolated VSIX packaging procedure with version 0.1.115, SHA-256 8c371650d094cbcb7cca71f78985aee302487196fb0a0881b79484558f4baf07. Both installs listed only the intended extension version. All 25 payload files and the mapped .vsixmanifest matched each package after excluding installer metadata in package.json.

## Live sidebar

Trial 1608 restarted the idle local server. Existing operation, event, run and inbox rows matched the backup. The external client connected on the new API port using the private test pipe. The editor showed no remaining authentication prompt. The driver expected an older Vue inspection selection and did not record it. The visible sidebar instead selected completed run fc39d52d7a684070b3e77f86e7a4b055. This trial does not prove persistence of that older selection.

Using macOS accessibility in Code, expand Session metrics and Turn 11. The [saved cinema result](20261217-edit-conflict.md) showed 13 passed and 0 failed, 17,862 input and 401 output tokens, zero cached, and 369 seconds elapsed. The five input rows were 3,515, 3,274, 3,796, 4,110 and 3,167. Session totals were 61,954 input and 2,760 output. Both spaces on each side of CHAN survived in the quoted assertion. Edge showed the same saved result.

## Live cancellation and restored text

In the same Edge conversation (1ef86f4bea0a34285dded58786050d3b), attach cinema/filter.invalid.test.mjs and ask which test checks a blank query and an invalid name. During generation queue a header question with the oversized Vue global bundle and then a 267-character plain text question with 名字 beyond the preview cutoff. The installed editor followed run fbf9cabb8c314a2da54cab8362583c75 and displayed both pending prompts. The oversize item failed before inference in cfcab09439bb949781aefc9435736a4c. The sidebar showed the remaining prompt on hold. Click Cancel queued prompt in VS Code, then Edit cancelled prompt. The full text matched the Edge submission. Clear this scratch draft without sending. Edge showed no queued prompt. Inbox entry inbox_978717fc77e74f629663499e74d1d42e was cancelled with no run ID or matching user message. This verifies installed client cancellation and recovery on this Mac.

The live answer was wrong. It denied the existence of the new test despite a 585-byte saved snapshot that matched disk. Both clients showed the incorrect answer. This is separate from transport and installation success.

## Restricting source evidence to current attachments

The same conversation contained two older read_file results for cinema/filter.invalid.test.mjs. Both differed from the 585-byte current snapshot. They could appear alongside the attachment under the earlier history policy. They are a possible explanation for the failed answer. There is no proof of the model's cause.

For an explicit no-tools review starting with a restriction such as “Read only the attached test file”, the POSIX agent now projects the current user turn and trusted instructions, excluding earlier conversation and tool messages. The attachment bytes enter after local routing. Ordinary questions and requests to compare with a prior answer keep their conversation context. This is a narrow English language rule, not a general guarantee that the model will read source correctly.

Trial br1609 matched 2,923 tracked build inputs. Before and after inventory SHA-256 was 653dc7db974bdddc783ce636a73dbfdd61e76e3e149df057c2b7c222e2822943. The ten serial native checks from [the edit benchmark](20261217-edit-conflict.md#verification) passed in 47.41 s. The requested-source test includes stale reads, trusted instructions, preserved spacing and both stream and document request projection.

Trial 1610 installed xmind SHA-256 9a338d0add226092f872432a25ed371e178fcbbef2ba84ecd2e91c9f5ac18446 after confirming the managed preview had stopped and no agent work was active. All prior runs, operations, events and inbox rows matched the backup. The installed extension reconnected to the new server origin. This time the observer targeted session 1ef86f4bea0a34285dded58786050d3b. It saw the earlier failed queued run and then the running Edge turn 66e78e991ca74c1c914e94c7e848647d. The restarted cinema page showed 1,593 entries.

Attach cinema/filter.invalid.test.mjs again in Edge using the same Default permissions and CantorServe model. Both persisted user payloads matched byte for byte. The file hash remained 7542b8fa5e32d77311a8bb50c2c62747f7d20b128fab11a1a9e99d3c4af1f65e.

> Read only the attached test file. Which test checks a blank query combined with an invalid name, how many spaces does it use, and what result does it expect? Answer in one sentence, no tools or changes.

Both Edge and the installed VS Code sidebar showed the correct test name, three spaces and false. The earlier incorrect answer remained visible. The new run used one request with 412 input, 105 output and zero cached tokens. First token arrived in 26.014 s and model time was 31.201 s. Edge retained the answer and 517 tokens for turn 14 after reload, including 31.22 s turn time in chat. The original incorrect run used 3,219 input and 56 output tokens. One repeat cannot establish a typical speed or accuracy improvement.

An independent rerun of both Node suites passed all 13 distinct tests. Only cinema/filter.invalid.test.mjs differed from the inventory taken before the earlier coding turn. The isolated test host exited cleanly and the temporary activation driver was moved out of its profile.

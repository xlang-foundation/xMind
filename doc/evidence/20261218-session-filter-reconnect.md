# Finding an active run and reconnecting in Edge

On the Mac web backend from the [worker review](20261218-worker-review.md)
with updated layout assets, the existing Vue benchmark had 179 sessions.
The original Edge accessibility listing exposed only the first 100 in one
observation. Edge Find could still reach the later conversation. No records
were missing from SQLite.

## Reproduce

1. Expand the Vue workspace in the external Edge UI. Find the prior
   isAsciiAlphaString conversation by mixed-case title or short ID
   `75d9b2fb`. Check that filtering leaves the selected chat untouched.
2. With the prior comment edit in history, send the following once.

   > Based on our last change, what does isAsciiAlphaString return for an empty string by default and with allowEmpty set to true? Answer in one sentence from the conversation, without using tools or changing files.

3. Enable Running. Reload while waiting for output. Re-enable Running
   and compare the run ID on Stop before and after the reload.
4. Turn off Running. Find `4359707c` and open the preview conversation.
   Verify the server history. Find `75d9b2fb` again and use Down and
   Enter to reopen the Vue chat. Compare the run ID again.
5. Verify the reply, Send availability and usage. Check that Running
   excludes the completed chat. Clear the query with Escape.

## Observations

All three Stop controls referenced `901318f2370c42dcb5c200034898d235`.
Edge displayed first-token wait time and the latest provider signal.
The preview showed the cinema start commands. The Vue chat retained its
question and answered false by default and true with allowEmpty enabled.
The empty-string branch in packages/shared/src/general.ts returns allowEmpty,
which defaults to false. The completed conversation left the Running list.

SQLite contained one matching user message and a completed run for session
`75d9b2fbd5899b16305877ca161100b1`. There was one run.queued, one
budget.model_call.started, one model.usage, one conversation.assistant,
one run.completed and zero operations. Edge showed 82.0 seconds and
5,269 input, 46 output, 0 cached and 5,315 total tokens, matching the
provider usage event. This covers one live reconnect and a same-workspace
switch. Cross-workspace queue isolation requires separate evidence.

## Automated checks

The new 180-session regression first failed because no search control
existed. The broader suite initially lacked its default generated assets.
Using the active server's UI directory passed all 298 tests.

```sh
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test views/browser/tests/{layout,responsive-layout,classic-script,controller,connection,stream-deadline}.test.cjs
```

Local logs in .agentflow/macos-web-capability are layout371.log through
layout374.log. Search applies only to expanded workspaces. Its text and
the Running toggle are transient and reset on a page reload.

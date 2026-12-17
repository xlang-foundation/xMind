# VS Code session creation and follow-up from Edge on macOS

Installed the locally packaged darwin-arm64 VSIX 0.1.116 in the isolated
editor profile for the existing vue-benchmark workspace. The archive SHA-256
was a9150b760980b346efc6e52a1125f7e2155fe1a81675edc8c6f41ecb50d4a119.
The development host used a test observer with workspace trust disabled.
This check covers the installed extension in that host. Normal first-run
trust, other platforms and public distribution still need separate checks.

1. With a disposable Unicode draft in the original conversation, double-click
   New conversation in VS Code. One new session appeared in both clients
   (35cbde695d4ab13f929c6fe130eddddf) with an empty composer. Returning
   restored the draft exactly. Clear that draft. No draft was submitted.
2. From VS Code under Default permissions ask CantorServe gpt-oss-120b-4080x2
   to review the full-width character classes in `cinema/名字 filter.mjs`
   without commands or edits. Edge picked up the live turn without reload.
   Run 4ab38feb31714431b699287a172f36ad read the file once and identified
   the repeated lowercase range and its lack of behavioral impact.
3. While the review was active, queue a follow-up in Edge to remove the
   duplicate in both classes, change nothing else and run both filter suites.
   Both clients showed one pending prompt. Inbox item
   inbox_e74d8faae9a442ffaac49cd75ee21a82 started run
   ed55292c48a6368d812beadc0df55ae1 automatically. Its first edit failed
   safely with `too_many_matches` after reading the file.
   CantorServe then produced an empty stream and an empty document reply.
   Both clients eventually showed failure, 7,439 input, 426 output and
   0 cached tokens in three requests. No change was applied.
4. A more explicit follow-up from Edge (4e89c4b3ea9640c39eabbd5a09fae86f)
   gave the exact two replacements with the unquoted space-containing path.
   Both replies were empty. No tool ran. A fourth turn
   (4e9a5603f8ed4bec8742bb2c5aad418b) named the two declarations and
   explicitly requested a read of the quoted path. The read returned the
   original SHA-256 2379c876e166ce1210f1768d42d26b9459c6ee390f275ace63d852c0369e2f1a.
   Its first proposed replacement failed with `too_few_matches`.
   The model recovered on the original build. Both clients showed operation
   ad609ba58b690f1c700e0cf9c71edc0b. After reviewing the before and after in
   Edge, allow the edit in VS Code and observe Edge dismiss the pending edit.
   Approve operation fcfe5509762140d6027a52ba0cbfb12b in Edge for
   `node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs` from
   the benchmark root. VS Code cleared approval and showed exit 0, 14 passed,
   0 failed while the final model request was still pending.

## Independent checks

The before1624.sha inventory of 14,975 tracked and non-ignored files including
the nested xlang3 checkout had only one changed entry. The edited file hashed
to ae699c06781cf0292e582978715eca0644125de236b572b004ec949091cc5222.
Replacing both `[ａ-ｚＡ-Ｚ０-９]` strings with `[ａ-ｚａ-ｚＡ-Ｚ０-９]`
in memory reproduced the original hash. The same Node command independently
passed all 14 tests. Converting ASCII letters and digits in each name to
full-width and spaces to U+3000 gave 1,593 of 1,593 matches. After reloading
the website in Edge, both Ｂａｉ　Ｆａｎ and Ｂai　Ｆan found only Bai Fan.
Clearing search restored 1,593 entries.

## Persistence and usage

After the fourth turn completed, both clients showed four turns, ten
requests, two failed turns and two retries. The ten model.usage receipts
summed to 23,712 input, 1,866 output and 0 cached tokens. Both views showed
25,578 total, 12m 3.7s model time and 12m 24.9s turn time. The final turn
alone took 6m 51s. These timings include real provider delays.

Closed the isolated editor host and stopped the managed cinema preview via
Edge. Built b73bfbb7 separately from the unrelated local Windows changes.
The native requested source, chat provider, model stream and model request
contracts passed. Local runtime SHA-256 after the change was
257803cccc3fff0c4510dbd53139f605addd9d6f254fc7e7331c9c5db0af2de1.
Compared the pre-restart SQLite backup to the restarted store using EXCEPT
from backup to live on runs, operations, events and session_inbox. Zero
missing rows in each. Reloaded Edge and restored the same managed preview
on port 5173. It returned HTTP 200 and listed 1,593 entries. Reopening
35cbde69 showed the same four-turn metrics.

## Counted replacement on the updated Mac runtime

In Edge, submit this follow-up in the restored session.

> Read `cinema/名字 filter.mjs` and replace both occurrences of the comment `// full-width alphanumerics` with `// Convert full-width letters and digits to ASCII` in one edit. Only these two comments should change. Run node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs and report the results.

Run 069c5934bb25488f993fbd9aaf0a6eb2 read 18 lines. Its first model
request produced one edit_file call with expected_occurrences equal to 2
and the two literal comments as old_text and new_text. Review and allow
a10c60852ab2dbd7dc2053bc3fdf9406. Reversing just these two comments
in memory restored the previous hash. The new file SHA-256 was
4616bffb8e56921a565558afc295ea227398b56cbda02ca630176b4ed016fd87.
The inventory still differed on only that file. The independent Node run
passed all 14 tests and all 1,593 name variants matched. Approve command
9c34939a1827373e1646461340288bb5 in Edge. The UI showed 14 passes,
0 failures and exit 0. Reloading the site and repeating the full-width
query returned Bai Fan, then all 1,593 entries when cleared.

The fourth turn also used expected_occurrences on its successful attempt.
The new guidance makes this option explicit for a complete read. These
runs do not establish a reduction in failure rate. The revised conflict
guidance has contract coverage only.

Turn five completed in 3m 51.9s. Expanding it in Edge showed three
completed requests with input/output pairs 3,663/145, 3,941/38 and
2,984/113. Model time was 3m 35.8s. Session totals matched an independent
sum of all 13 model.usage events for the five runs, including both failures.
Input was 34,300, output 2,162 and cached input 0. The UI showed 36,462
total tokens.

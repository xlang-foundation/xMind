# Execution evidence across turns

## Scope

The POSIX agent now adds a command record to the first visible model text and final answer when a direct run request has no recorded exit, a later command lacks a confirmed exit, the latest command exited nonzero or file changes supersede an earlier exit. The agent tracks current-run command and validation receipts. A read or an earlier conversation cannot supply an exit. The stream projection skips pending markers, preserves other fields and leaves the provider fragment untouched. A nonzero exit can be intentional. The notice reports it without interpreting the user's goal.

Recognition before any attempt covers English requests starting with Run, Execute, Compile and run or Build and run, optionally preceded by Please. Other wording is covered once an actual command or validation is attempted. This is a factual annotation. It neither proves the entire request was fulfilled nor detects every inaccurate claim. A zero exit from an unrelated command does not establish that a specific command ran. The model's original answer is retained after the notice.

## Native validation, macOS, 2026-12-16

The new checks initially failed to compile against the previous interface (grouped-925). The focused POSIX contract passed (926), then the selected 11 native checks including the additional streaming cases passed in 42.45 seconds (927). The before and after native inventories matched using the existing working tree including pre-existing changes. Deployment 928 installed SHA-256 e28204692ac502590b10fd0102be54bdf72b54b854d42bd5e9804b5b6eab151e and verified the existing cinema preview.

## External Edge, CantorServe, existing Vue benchmark

1. Ask xMind to run one Vue reactivity test file after receiving its filename and to ask which file first. Run c9a80e0d issued zero operations. The first model text at 68736 and final answer at 68752 both showed the missing-exit notice and a question about the filename.
2. Ask it to run the command below exactly once, report the exit and whether tests ran, with no edits or retries. Review the directory and literal arguments in Edge before allowing.

```sh
node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache packages/reactivity/__tests__/missing-target.spec.ts
```

Independent control 930 returned 1 with no test files. Turn 2fded5c5 recorded one process (7a83850f). Operation completion 68817 represents the process finishing. Its exit was 1 and tool.failed followed at 68818. Edge showed exit 1 during the follow-up request. Stream fragment 68825 and the saved answer 68858 both carried the exit code. The answer accurately reported no tests executed.

3. While the model was reporting the missing target, queue the following in Edge.

> I meant packages/reactivity/__tests__/gc.spec.ts. Run the same command once with that filename instead and tell me how many tests passed. Leave the files unchanged.

The queue started 7a022007 immediately after the previous turn completed (68859–68861). Independent control 932 substituted the new filename and passed four tests in one file.

Edge proposed the same executable and options with only the filename changed. After review and approval, the sole operation e6b1fd2b exited 0 (68936). The live result and final reply both showed four passed, zero failed. The turn completed at 69000. Reloading Edge restored the no-exit note, the exit 1 note and the correct four-test answer without a stale notice. All 16,791 entries of the reactivity-894 input manifest matched before and after the two controls and the xMind runs. Manifest SHA-256 was bb8315a94f073b4a40ecdc5b7fef8d4d6fc1367057f670aaf7ae66da2fd2c808.

The clarification is a control for a legitimate answer without execution. A synthetic fragment claiming all tests passed exercised the misleading prose case. These trials used the Mac runtime only.

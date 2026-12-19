# Checking a saved change before continuing

Use the [existing Mac benchmark and runpack session](20261217-runlen.md)
with CantorServe gpt-oss-120b-4080x2, Default permissions and headless
Microsoft Edge 159.0.4402.72. Keep the original files and failed turns.
Use the [same browser environment](20261219-edge-replayed-wait.md)
and the isolated [native build](20261219-cpp-behavior.md).

## Failure reports

After loading the matching chat.js, choose Activity → Run details in
Edge. Reopen these saved failures and check the recorded action list.

| Run | Expected and observed |
| --- | --- |
| `47911214e5294c4f94232182975ec36b` | Saved digitroot.cpp without a later command exit |
| `2062e3f888674706b1f114b82733dd53` | Saved peakgap.cpp and a compiler exited 0 without a later command exit |
| `af355b00f2e948aaa136e7559532b998` | Saved runpack.cpp without a later command exit |

Only the last was the current failed turn of its conversation. With the
composer empty choose Draft follow-up, check the warning, clear the
unsent draft and restore the latest successful digitroot run. No POST
to runs, inbox or operations occurred during inspection. No failure
panel remained on that successful run. The compiler label uses the
reviewed executable basename. It cannot prove what was built or tested.

The new renderer test failed before the change. Run
`node --test views/browser/tests/*.test.cjs extensions/vscode/tests/*.test.js`
with the linked environment. 1,180 passed without skips in 20.66 s.

## Resuming the interrupted run

Select session `025d0493695bb948605fcc70c40fc2b5` and use Draft follow-up.
Review the prefilled task and send it once without editing. Run
`7b93f28f57044f95be577ea6439f0dca` on the prior native build began with
a creation instead of a workspace check. Reviewed and approved the
new file runpack_test.cpp containing four valid-input assertions.
Its SHA-256 was `57713bafca97b4eb2dc87497a3ec14ee40786b1677a6b3a545fd5a03d4c1da79`.
The existing Makefile creation was rejected at 133262. No command
ran. Empty stream and document responses ended the turn at 133286.
After reload the failed run and saved edit were present.

Restart the idle host with native SHA-256
`3d578af78f1d3c020614faf7b9362a65e2dea5d1f563589e9932f849f371c4ab`.
Draft follow-up again. Verify the original task occurs just once and
the new notice describes the latest attempt. Send the unchanged draft
once. Run `8def2f6a702a411dbe4acae06f5297bf` started at 133287.
This build limited the tool offer to read-only workspace tools. It
passed 58 native tests in 92.30 s. On the live recovery prompt the
stream and fallback returned no text, with 30 and 23 output tokens.
The run failed at 133310 without any tool effect. A restricted offer
alone could not obtain a workspace check.

For an unchanged follow-up, resolve earlier root filenames from prior
edit and creation proposals for the same task, including a rejected
creation. Under the existing list_files permission, inspect the root
and give the provider only matching visible file names. Never infer
absence from the filtered listing. If nothing matches, only offer
inspection tools until a fresh result arrives. The lookup grants no
additional read, command or edit permissions.

## Recheck after restart

The final native build
`a17f8582a80a56b8192d740a3a5e10d87651635f7f5a867d7864e88471aa98a2`
passed 58 tests in 92.34 s. After the idle restart choose Edit prompt
on the last failed turn, verify the same recovery text and send once.
Run `d664e4bfe2e74da796278f1fd3509f3b` recorded list_files on the
workspace root at 133313–133314 before the first request at 133316.
Edge Activity displayed the completed listing while waiting for output.
The stream and document returned empty content despite 69 and 75
output tokens respectively. Run failed at 133336 and remained failed
after reload. The last two runs together had zero operation rows.
The stage ordering passed. Autonomous recovery failed.

The tracked diff and the status inventory outside runpack matched the
baseline. The original source hash still matched the earlier session,
the added tests matched the approved proposal and Makefile was unchanged
across the backend updates. Review the two generated sources, then from
the existing benchmark workspace run the following with the same
absolute scratch path d and repository path root.

```sh
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic runpack.cpp -o "$d/independent460"
node "$root/doc/evidence/20261217-runlen-check.mjs" "$d/independent460" --invalid
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic -Dmain=runpack_cli_main -c runpack.cpp -o "$d/independent460.o"
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic runpack_test.cpp "$d/independent460.o" -o "$d/tests460"
"$d/tests460"
"$d/independent460" AAABBCA
```

The independent checker passed 61 valid and 16 invalid cases. The
standalone test program passed four valid-input assertions. Renaming
the CLI entry point in the independent object was necessary because
both generated files define main. The example printed 3A2B1C1A. These
external checks do not count as xMind producing automated invalid-input
tests, building, running or demonstrating the program.

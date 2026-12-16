# Interrupted creation undo on macOS, 2026-12-16

The test executable forks before opening its fixture database. The child creates a file through the permission workflow, requests its removal and receives approval. Only the contract target compiles the abrupt exit hooks. The parent checks the exit code and directory entries, opens the database under a new backend lease, checks the uncertain operation and calls the same recovery method as the POSIX agent.

| Crash point and intervention | Observed after recovery |
| --- | --- |
| Before the exclusive rename | Original bytes verified at the public name |
| Immediately after the exclusive rename | Original bytes restored and hidden entry gone |
| A new file occupies the public name | Both files preserved, operation uncertain |
| Same-length edit to the hidden file | Edited bytes preserved, operation uncertain |
| After unlink and before recording success | Public file remains absent, operation uncertain |

All five runs remained failed. The two verified rollbacks recorded failed operations with `rollback=original_verified`. Startup consumes the candidate list once. A second crash during recovery, older unmarked proposals, startup with edits disabled and unresolved conflicts still require inspection. This check covers process loss, not power loss or a hostile writer racing a rename.

## Reproduction

Use a configured native build with xlang3 and CTest enabled on macOS. Run sequentially.

```sh
cmake --build "$build" --target xmind xmind_posix_commands_contract -j 2
ctest --test-dir "$build" -R '^native_removal_crash_' --output-on-failure
```

The first local build (grouped-1241) failed to compare strings against JSON fields. Explicit string extraction fixed compilation. The second (grouped-1242) passed 21 selected tests in 47.60 seconds including all five crash cases, CLI, repository, browser session, desktop and provider contracts. The source mirror matched the working tree, including existing local changes. Native source and selected protocol input manifests matched before and after. Binary hashes verified after testing and codesign verified the built xmind executable.

| Local record | SHA-256 |
| --- | --- |
| Input manifest | 204f36ab670c27c348484f196adbfee939e0506f910225d0c6f9e03469689a31 |
| xmind_posix_commands_contract | 6b0e3f67710e39d2741df821c9dfc5b7311cd09f5ed6db556555361ab2753b78 |
| xmind | a87c99d44bf1b0284d6b69ac383ba4c2c093bec1bf64a2cbf809f8a2ff0a8fe1 |
| grouped-1242.log | a8080fa4d482c59e18e148c6ab3e9aa5f2781253b0ddba03591f0a234588d2c8 |

The live benchmark server was left running on its earlier build. Edge restart behavior, Linux and Windows require separate verification.

# Inspect a saved file after a failed turn

Use the [Mac benchmark](20261219-cli-secondary-edit.md) with external
headless Edge, Default access and CantorServe gpt-oss-120b-4080x2.
After an idle restart the served chat.js and extension source matched
SHA-256 `efd8ce88dc1913d3936ea105f29da72774fa34a7323aaf4b8c695543c5ca35f5`.

The first browser driver attempt timed out on the collapsed run picker.
No draft or submission occurred. Open Activity → Run details and select
`app_71619fcf3447a20db22242652d12593a2d925e54afea45035b75296b46fb825a`.
Its two replace_file receipts refer to the same file. Both Review links
remain. There is one Draft read-only review button. Clicking it produced
the following editable draft and left the database at 94 runs.

> Review `tests/cpp/native_path_tests.cpp`. Summarize the current implementation and flag any unfinished work. Read only, no commands or edits.

After clearing the test draft and reopening Edge, repeat the selection,
draft the same review and explicitly click Send once. The 95th run was
`7e4e7bd2a89d423692ebb384fb6643b7`. Event 15714 confirmed a fresh read
of all 92 lines including the later marker change. The read SHA-256
`9ca1f472c633a751240c1a57290d17cc70c59597fc22b584268e203cfcaced2b`
matched the independent source hash.

The extension source suite passed 847 tests with
`node --test --test-concurrency=1 extensions/vscode/tests/*.test.js`.
The [embedded browser suite](20261219-activity-command-result.md)
passed 359 tests. This run did not reinstall the VS Code extension.
The draft shortcut accepts confirmed same-root create and replace
operations with simple relative paths. It excludes patches, paths with
spaces or non-ASCII characters, hidden files and other workspace roots.
It does not make later user edits to the draft read-only.

The turn completed at event 16557. Events 15711 through 16557 contained
one tool start and completion, no process events and no database operations
for this run. The C++ file still matched the saved preview byte for byte.
After reload the answer described both missing keys, the subsequent
callable check and Windows-specific directory handling. Its assessment
of completeness is a source review only. No platform test was requested.
The response recorded 68,279 ms to first token and 184,655 ms elapsed,
4,151 input tokens, 866 output tokens and 0 cached input tokens.

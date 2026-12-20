# Failed turn isolation on Mac and Linux ARM64

The new test in `Native/tests/session_inbox_contract.cpp` starts a real
dispatcher backed by the xlang3 SQLite journal. Its test executor counts
submission attempts before the database claim. It queues installation and
launch behind a running build, fails the build, queues a diagnostic and
submits an independent README request. Only the independent request may
reach the executor before shutdown. After reopening the journal, cancelling
installation must leave launch held. Cancelling launch must release the
diagnostic exactly once. These are simulated actions without a live model,
installation or external program launch.

The original Mac suite passed once. The third standalone attempt then
failed the submission and run count assertion in `inbox851.log`. The
dispatcher could read a runnable prompt, observe that its parent had
since failed, and call the executor with stale data. The journal still
requires a valid claim. The failure does not establish that any command
ran. The dispatcher now observes the active root first and reads the hold
afterwards. The journal's claim check remains in place.

The first standalone Linux repeat failed to unpack its initramfs
(`journal-20261220T045026Z-72508.repeat.serial`). The full suite included
MCP and therefore had more memory. The standalone inbox case now gets
the same 1280 MiB guest allocation.

## Reproduction

Use the existing configured Mac build and Linux validation workspace.
The native source mirror excludes unrelated working tree edits. The Mac
host ran macOS 26.7.3 on arm64. The local diskless VM ran Linux
6.12.115-0-virt on aarch64.

```sh
ninja -C "$build" -j2
XMIND_TEST_CMAKE="$(command -v cmake)" XMIND_TEST_NINJA="$(command -v ninja)" \
  ctest --test-dir "$build" -j3 --output-on-failure
ctest --test-dir "$build" -R '^native_session_inbox_contract$' --repeat until-fail:5 --output-on-failure
XMIND_GUEST_OBJECT_PREFIX=arm710 zsh Tools/check-linux-journal.zsh "$d" "$zig" "$d/Image685" "$xlang" "$src"
# Set tag to the journal basename emitted by the script.
"$d/$tag.vm" "$d/Image685" "$d/$tag.cpio" session_inbox session_inbox session_inbox session_inbox session_inbox
```

The Linux journal run `journal-20261220T045126Z-73876` passed SQLite,
repository, persistence, session inbox, MCP dispatch and HTTP/CLI.
The guest archive SHA-256 was
`97d1c5c5c03a2f46937e0c1184d4c83078978df2a1486e29ec3488834bbe24a7`.
The dispatcher source SHA-256 was
`f132fdb095e24a035c9c0edb6daf7b91ec56e76d8a3efb66076b9633f55a49fe`.

All 60 Mac tests passed in 38.83 seconds (`ctest852.log`). The inbox
contract passed five further consecutive runs on each platform
(`inbox852.log` and the guest's `.repeat.serial`). The guest boot hashes
matched before and after. The idle local runtime was restarted with
Mac executable SHA-256
`4ff8b4e5f15420227175e98ce9cd8bd652f8e29c43698c0a1df0825e347550fe`.
The selected table counts and hashes matched for both workspace databases.

## Live Edge check

In Vue session `4ff81c7aa3a61772aef6019340f5afa8` with Default permissions
and CantorServe gpt-oss-120b-4080x2, ask for target and module from only
the root tsconfig.json. While waiting for output, queue a request to
recall the target without tools. Edge showed the file read and then
HTTP 503. After reload the queue still explained that an earlier turn
failed. Cancel the held prompt and verify the editable cancelled text.
A read-only journal check found one failed run and one cancelled inbox
row with NULL run_id for that session. This verifies failure handling.
Successful model completion and the clean Mac mixed trial remain open.

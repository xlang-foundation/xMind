# Edit before build in Edge on macOS ARM64 — 2026-12-17

The [previous exercise](20261217-attached-revision.md) preserved a denied premature
build. This fresh request tested the same ordering with a different input.
One pass covers this phrasing on the Mac. Other platforms and phrasings remain open.

## Runtime handoff

Installed the isolated ac2f4ad9 candidate with SHA-256
`f13740b36421da7587cab6bad0776a8709e836309a6fd6dc88af5e5d7fcae690`.
The isolated tree excluded unrelated working changes and had an older copy of
application_session_usage.test.mjs. All six usage tests passed separately in
the checkout. Kept the previous binary and a checked SQLite backup locally.
Stopped the owned preview through Edge, restarted the idle launchd service
on port 52337 and restored the preview through an approved /server start.
The backup comparison found zero missing events or messages. Edge displayed
1,593 entries on port 5173. The served root and stars.json matched disk.

## Procedure and result

Use Default permissions and CantorServe gpt-oss-120b-4080x2. In the existing
vue-benchmark workspace at 50aaa3c, open a new session, attach intervals.mk
through Files and send once.

> Add a regression test in intervals.mk that requires ./intervals_demo to exit 2 for input "1 2.5". Keep all existing checks and change only this file. Then run make -f intervals.mk check.

Session `8807ab57e412ff2d560dd790b404766c` read the attachment first.
Reloading during review retained operation `769405607af947c074d8b0fa6f7f7e2d`.
Approved once. The diff added only the decimal input recipe at line 23.
A separate in-memory make probe substituted a simulated executable.
Only exit 2 passed among 0, 1, 2, 3 and 127.
Approved foreground operation `986f5ed22df4a985ff573665fec819e9` once.
It exited 0 in 1,180 ms and reported 1,006 interval checks passed.
The final reply accurately reported success. Independent runs passed the
1,006 checks, 10 valid and 18 invalid input cases and eight additional
invalid cases including decimal variants, CRLF and a full-width digit.

After another reload, expand Turn 1 in Metrics. The rounded rows matched
these journal values. Total turn time was 4m 7.3s including review.

| Request | Input | Output | Cached | First token ms | Model ms |
|---|---:|---:|---:|---:|---:|
| 1 | 3234 | 239 | 0 | 82244 | 98442 |
| 2 | 3907 | 34 | 0 | 61315 | 64606 |
| 3 | 2936 | 56 | 0 | 46338 | 56174 |
| Total | 10077 | 329 | 0 | — | 219222 |

## Local read-only audit

Run from xMind while the file still has the recorded final bytes.
The checker also rejected the earlier denied run, a wrong expected hash and
a different expected make target. It never launches the recorded command.

```sh
d=$PWD/.agentflow/macos-web-capability
db=$d/vue-benchmark.sqlite
w=$d/vue-benchmark
rid=b1ff04349bb34a899cdc0d5fbd1ff342
before=b27a3deff6733b64d03fd45c9a23510a35fcc5f008851da2f9eac8e8c276ec17
after=cfc14f38f1b14d535912f3eeb4a3e0f22da27b0bf06da2da0327a131516588c8
node Tools/check-ordered-edit.mjs "$db" "$rid" "$w" intervals.mk "$before" "$after" /usr/bin/make -f intervals.mk check
```

# Installed editor retry and Mac service update

The installed external-runtime 0.1.170 VS Code sidebar used a native
runtime and a loopback HTTPS peer in the Vue benchmark. The first model
list request returned HTTP 503 with a 12-second Retry-After. Both
platforms completed a turn during that window. The sidebar showed HTTP
503, disabled retry and allowed Send. The second draft survived the wait
and manual retry. The peer held that lookup open until the follow-up
answered using the previous reply. The additional model appeared after
release and the selection stayed unchanged. Each SQLite journal had two
completed runs in one session, matching messages, no queued input and
no tool operations.

| Platform | Evidence | Session |
| --- | --- | --- |
| Mac ARM64 isolated VS Code profile | editor1634 | a5c68441f141773c83bac401d06f5c54 |
| Linux ARM64 diskless guest with Xvfb | sidebar-20261220T161258Z-42006 | 0fff5db4a66cbd304a9b7559364b9d93 |

Linux verified 25 installed files at 0.1.169, upgrade to 0.1.170 and
rollback to 0.1.169, then uninstalled the extension. Input inventories
matched. The additional Linux delay marker check passed on saved output.

Use the [Linux setup](20261220-linux-graphical-editor.md) and
[Mac setup](20261220-editor-retry.md) with EDITOR_TEST_DELAY=1.
Leave it unset for a hanging connection. Use EDITOR_TEST_VERSION=0.1.170
on Mac. The guest reads its version from the package pin.

| Platform | Test runtime SHA-256 | VSIX SHA-256 |
| --- | --- | --- |
| Mac ARM64 | a04cee54e6d3f2bee2d950eab2e6b6daeb43ca572d583e76261c62637815e388 | 9752bb4b37bb4c7853b337c7e7e895f52c2f3e6dfe7bf7a61ee508226c7ee1e4 |
| Linux ARM64 | c7bf786edca64fbaff3f593ffe63a6bf5c7c130e1fdabeffcc7d125a1afa6f79 | 1f4513e285265a81500672132565399f03ee7eacc122f9c1ce93f16c82ebc61f |

## Mac service

The normal Mac executable SHA-256 was
4f1b9cc153afc43602df4c1e1bbd97340e9f76278aa14627c3ef1ef0dad7ec80.
Edge approval and reload checks (mac1628) and CLI recovery checks
(mac1629) passed before deployment. Both backups passed quick_check.
Counts matched across restart in both databases.

| Database | Sessions | Messages | Runs | Events | Operations | Credentials | Inbox |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Primary | 228 | 9878 | 2496 | 138077 | 1402 | 12 | 145 |
| Secondary | 3 | 362 | 96 | 16606 | 35 | 0 | 8 |

Edge connected on port 56384 (installed1631). Send was enabled during
discovery. The live catalogue lookup timed out locally with HTTP 504
after 30.541 s. Retry was available and the saved model stayed selected.
This probe did not submit a live chat. The previous CantorServe HTTP
503 inference failure remains open. Linux x64 and Windows were outside
this test.

## Installed editor and CLI accounting after reopening a session

The delay mode now adds a third prompt after the list recovers. Run the
same commands above on 0.1.170. Use the expanded sidebar in a real VS
Code process and compare the native CLI against the same session. This
test creates an empty conversation, waits for the previous metrics to
disappear, switches back and checks the expanded rows again. It does
not restart the application. The peer rejects extra model requests.

| Request | Input | Output | Cached input |
| --- | ---: | ---: | ---: |
| 1 | 101 | 10 | 20 |
| 2 | 102 | 10 | 0 |
| 3 | 103 | 10 | omitted |

The expected session totals are 306 input, 30 output, 336 total and
≥20 cached. The CLI hit rate has denominator 203 because only two
requests supplied cache counts. The editor check reads the native
journal independently and verifies request rows, time to first token,
durations, the cache coverage note and session totals. CLI checks
compare the run IDs, per-request counts and timings, totals, cache
coverage and hit rate. Each turn has one request in this case.

The initial editor checks passed in editor1637 and
sidebar-20261220T161706Z-44300. The first CLI check (editor1639)
expected JSON null for an absent cache count. SQLite returned null
but the CLI omitted the optional field per the
[usage schema](../session-usage-v1.schema.json). The corrected check
expects an absent value here and numeric zero on request 2.

Both final checks passed with unchanged inputs and matching totals.

| Platform | Evidence | Session |
| --- | --- | --- |
| Mac ARM64 | editor1640 | b0cb9f4c7619c2cd84447071437a4956 |
| Linux ARM64 | sidebar-20261220T161853Z-46587 | 4c844f694c4d723ee3287f958058c17a |

Linux also passed the install, rollback and uninstall checks. These are
controlled provider receipts. Live provider reconciliation remains open.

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

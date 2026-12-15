# Application reconnect while an approval is outstanding

The Mac arm64 build adds an opt-in [watch mode](../native-interactive-cli.md#return-control-to-a-parent-application). Continuous observers retain their existing behavior. A caller requesting stopOnInput requires the advertised feature on resume. A request to observe a pending operation only reads state. The parent must keep its last committed cursor, check the current proposal and wait for the user.

## Reproduce

Use the existing configured build and the [relocated development runtime](20261215-macos-package.md) for its modules and web assets. The new executable loads the configured SDK runtime. The older package executable does not contain this feature.

```sh
set -eu
root="$PWD"
d="$root/.agentflow/macos-web-capability"
p="$d/Portable xMind"
cmake --build "$d" --target xmind xmind_cli -j 4
cd "$d"
check_application() {
  env -i HOME="$HOME" PATH=/usr/bin:/bin TMPDIR="$d" LANG=en_US.UTF-8 \
    "$(command -v node)" "$root/Native/tests/application_cli_contract.mjs" \
    "$d/Native/xmind" "$p/modules" "$p/stdlib" "$@"
}
check_application "$p/assets" "$d/vue-benchmark" "$p/packages" "$d/node_modules/ajv" "$p/web"
check_application
```

## Observations

Both configurations passed in reconnect-input-5.log. The real local server supplied capability discovery. Controlled HTTP peers exercised event timing and fault cases.

* From cursor 11 the parent committed the approval at 12 and received exit 4. Starting again at 12 with the same pending operation returned 4 with no duplicate event. A paused run also returned 4.
* A resolved proposal allowed completion. Continuous observation continued through a wait. Access denial returned 3 and a foreign operation returned 5.
* Recovery by request ID after lost admission returned 4 without a second submission. The first assertion in reconnect-input-4.log missed a second workspace check. The revised test requires that check and changes authority during replay in a separate case. It observed exit 5 before any operation read.
* Build inventories in reconnect-input-3.before and .after matched. The test inventories in reconnect-input-5-before.sha and -after.sha matched. The tested xmind SHA-256 was `fe3a1947424ca78ecc3640e7eab24278dc789e4fcc3e56e89416cd08ad6828b4`. The build included pending changes. Both executables linked with existing warnings.

This test did not use a live provider. The new mode still needs a live approval handoff and Linux and Windows execution. The outstanding-operation check reads the current run's operation list once on catch-up. Very large histories need a bounded pending-only query and load testing.

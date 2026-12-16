# Mac launcher upgrade, rollback and credential recovery

The [upgrade check](../../Tools/check-macos-upgrade.mjs) passed on macOS 26.7.3
arm64 with Node 26.12.0. It exercised the two [development
packages](20261215-macos-package.md) from the same Mac. Both were built
from working trees with pending changes. This is partial R11 evidence.

## Reproduce

Use a private build directory outside the workspace, with no existing
`xmind` entry. Use the two retained package paths and their independently
recorded manifest digests. The verifier expects the older file credential
format in the first package and the updated CLI in the second.

```sh
root="$PWD"
d="$root/.agentflow/macos-web-capability"
cd "$d/.native-source-179/build"
node "$root/Tools/check-macos-upgrade.mjs" \
  "$d/Portable xMind" "$PWD/xMind 0.143" "$d/vue-benchmark" \
  53a31cdb823ee2243d95e3bba17cf520b3640ff947d22e0be30dd506f7e947b3 \
  9d97914fcb97b0f2d99f39fea4021f6bab4d8a31f5a385ad9ccd6c2e787faf7d
```

## Observations

The first pass in `package-470.log` used absolute paths and kept the
original profile active. The next pass in `package-471.log` changed the
active profile before rollback and used a launcher link. The final
`package-472.log` also exercised PATH lookup and collision handling.

1. Installed the old launcher in an isolated directory. Created a Unicode
   session and message through the CLI. Set full access for this disposable
   session and saved a synthetic provider credential via the VS Code
   `BackendClient`. No model runs, commands or edits were requested.
2. Switched the launcher to the pinned package. Reopened the session, checked
   the saved permission and selected the original profile. Appended a second
   message, reset access to default and activated a new test profile.
3. Switched back to the older package. Both messages and the lower permission
   persisted. The old package listed the newer profile as active, but selecting
   it returned HTTP 400. The profile registry remained unchanged. Selecting
   the original profile succeeded.
4. Removed the link, reinstalled the new launcher and selected the newer
   profile successfully. Removed the link again. The test checked SQLite
   integrity, foreign keys, unchanged encrypted credential bytes and a private
   key file, then cleaned up its own data. The Vue `package.json` remained at
   SHA-256 `00627823a4c679803a367d83171820b061492dd380c604a5e7a40a2cb9faed42`.

Each boot checked the browser entry point over HTTP, compared session data
and history across the CLI and editor client, and rejected the preceding
boot's token when present. A regular file at the launcher path, an existing
link during a fresh install, a mismatched digest, an empty target and
a stale uninstall request all failed without replacing the existing entry.

## Limits

The older package can display a profile it cannot decrypt. Keep a compatible
profile available before switching back, or return to the newer package.
Never replace or downgrade a saved key to work around this limitation.
No personal database, provider secret, Keychain access or network inference
was used. The exercise did not test a clean host, network isolation, signed
distribution, package deletion, the running VS Code extension host or an
interactive Edge session.

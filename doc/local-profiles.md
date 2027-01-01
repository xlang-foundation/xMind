# Windows workspace discovery and storage

Choose a workspace in the Web UI or pass `--workspace DIR` to the
console. One Windows server can host several workspaces. Each workspace
has a protected startup record, called a profile in older commands.
There is no extra user profile to select. Saved model profiles are
separate. The server owns execution and SQLite access through embedded
xlang3. The controller does not read or modify agent tables.

## Finding the store

1. A running managed server publishes a protected locator. An authorized
   client verifies the owner and discovers the store, including a custom
   one. An explicit conflicting root is rejected.
2. On a cold start, `--profile-root DIR` selects a private startup root.
   Use the editor's `agentflow.profileRoot` setting for the same override.
3. Without an override, Windows preserves an existing
   `%USERPROFILE%\.xMind\p` directory. If that path exceeds 84 characters,
   it checks for an existing `%USERPROFILE%\p` instead. Otherwise a new store
   uses the Windows LocalAppData known folder under `XLangFoundation\xMind\p`.
   If the new path is too long, select a shorter private root.

The startup record is keyed by the workspace folder's native identity.
Workspace folders cannot overlap storage. To move the databases while
keeping the runtime and protected startup records in place, use
[Settings → Storage](single-server.md#storage-and-upgrades). Review the
affected workspaces and shared model data before confirming the move.

```powershell
xmind --workspace D:\Projects\Example --config D:\Private\.config\providers.yaml
xmind --workspace D:\Projects\Example sessions
xmind --workspace D:\Projects\Example profile-info
```

`--config` passes the one provider YAML to the backend. `--graphs-config` can
pass a native graph configuration. These paths and the proposal policy are
retained with the profile; reconnecting without launch options preserves them.
Changing an explicit retained option requires an explicit backend update.
`--read-only` selects an initial owner without file-effect proposals. Otherwise
a new owner permits proposals that still require normal native approval.

Explicit `--port PORT` remains an operator-selected HTTP connection using
`XMIND_AUTH_TOKEN`. It cannot also change managed-profile launch options.
The native console workspace pinning checks apply to automatic connections.
Invalid console commands are rejected before profile creation.

## Startup and ownership

Use `xmind server-status` to identify the owner. Cold launchers serialize
startup and repeat discovery under a machine-wide startup lock. The
server holds a separate ownership lock for its lifetime. It publishes
one generation on `lrpc:17642`. A new workspace can join this owner even
when its local API port differs from another workspace's port.

On a cold start the controller prepares a protected record and a verified
runtime outside the workspace, including `xmind.exe` and its paired xlang3
dependencies. It never fetches or substitutes another interpreter.

The backend starts suspended in a Windows Job Object assigned atomically by
`CreateProcess`. Until startup is published, a lost controller closes the job
and terminates its own unpublished process. PID and creation time are committed
before the controller resumes that process.

After binding an available loopback port, the backend validates the prepared
record against its actual process, runtime, workspace and authentication and
publishes readiness. The controller then releases startup-only job termination
and checks the authenticated workspace and owner metadata before returning
the connection. The managed CLI sends commands through native xlang3 IPC.
The browser and authorized local applications use loopback HTTP.
[Interface and ABI details](single-server.md#interfaces-and-abi).

Clients validate PID, creation time, actual executable identity, runtime
inventory, workspace identity and backend authority. A live but unreachable
owner is an unresolved outcome and does not authorize a competing backend or
an empty database. An observed exited owner can restart against the same
retained database, authentication and launch configuration. Closing a console
detaches observation and leaves its backend running.

## Private state

The profile directory has a user-owned Windows ACL. Directory aliases and
hard-linked control files are rejected. The rendezvous payload, including its
bootstrap access token, is encrypted with user DPAPI and bound to the actual
profile directory identity. It is process-control state, not a second store
for agents or provider credentials. Provider credentials and agent information
remain in the backend's SQLite repositories.

`profile-info` returns public connection metadata without the token. Backend
startup output goes to the protected profile's `native.log`. The token is not
passed on the command line or imported into model context.

This controller is not an OS sandbox. Trusted code running as the same Windows
user retains that user's operating-system permissions.

## Verification history

See the [single-server acceptance record](evidence/single-server-acceptance-windows-20261231.md)
for current Windows evidence, including simultaneous launches from two
workspaces, one tray icon and owner recovery. The earlier tests below
apply to their recorded builds.

The actual unified executable passed managed startup, four concurrent reconnects,
an authenticated native owner check, console detach, protected-record damage
refusal, a real file-reading graph and exact session/history preservation after
an observed owner exit and restart. The complete **109 native contracts** and
**10 focused checks** passed with unchanged source inputs.
[Source hashes, binaries and original logs](evidence/native-local-profile-local.json).

The test stages the actual native/xlang3 runtime and full pure-source inventory;
its provenance and license metadata are scoped integrity fixtures. It performs
no provider requests and does not establish release-package or installed-editor
acceptance. The initial path-length and directory-lock failures and the test
reporting failure are recorded in the evidence.

At that checkpoint VS Code 0.1.5 used its separately accepted runtime and
managed launcher. The earlier controller test did not cover its adoption.

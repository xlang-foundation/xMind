# Windows service account and privilege checks

The service previously used the primary process token as Windows supplied
it. Checking ownership of the store cannot tell whether the same user has
additional rights in a service logon. Microsoft describes the default in
[required service privileges](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/ns-winsvc-service_required_privileges_infow).

The service now checks the account and removes surplus privileges before
calling `run_service_owner`. At that point it has no machine lock, profile,
database, listener, worker or command. The account must still pass all
existing data ownership and decryption checks. The change only applies
after SCM dispatch and registration of the control handler.

## Native checks

The Windows service contract used Windows-generated SIDs to reject the
three built-in service accounts. With a placeholder user SID, enabled and
disabled Administrators membership both failed. A deny-only group passed.
The test then queried the real process token and duplicated it as a
primary token. The original handle had only query and duplication rights.

* A query-only handle to the duplicate could not remove privileges. The
  check failed and the duplicate's privileges stayed unchanged.
* With adjustment rights on the duplicate, the check reduced five
  privileges to one, `SeChangeNotifyPrivilege`. A second call succeeded.
  The original token's privilege data matched byte for byte.
* Inspection of an invalid handle failed. The focused test passed in
  0.05 seconds.

## Installed-system checks still required

A duplicate process token does not exercise an SCM logon. No Windows
account, service registration, group policy or existing process token
was changed. The test did not register the service or open the desktop app.

On an installed test machine, verify that the non-administrative data
owner can open the protected store, publish the SDK endpoint, accept an
interactive connection and run a controlled command. Inspect the service
and command tokens for extra privileges. Check access granted to service
groups separately. Repeat after a scheduled restart and check that the
interactive user's original privileges remain unchanged. Do not use an
owner-writable service image under a privileged account for testing.

## Release verification

Revision `0cfd0f88` passed all 96 native Windows CTest cases in 160.91
seconds, including the service contract. The 101 Node tests remained
excluded by request. The 7,736 validation input and output paths and
hashes matched before and after the suite. Inventory SHA-256 was
`f19fdfda6361db361433205f4cb4f13ca742a2b8f9aeb7192807aedce1c63fdf`.

The x64 Release executable SHA-256 was
`00d57fc2e0665f7b35f2cbade481edf811d508f47bef67ebe000a30b0ae52049`.
The package matched all 1,730 manifest entries and ten embedded icon
frames. No xMind processes, XMindServer registration or listener on the
prior UI port remained after validation.

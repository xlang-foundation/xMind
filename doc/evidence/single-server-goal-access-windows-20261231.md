# Full access during goal cancellation

The previous [dispatch check](single-server-goal-dispatch-windows-20261231.md)
blocked an obsolete operation at claim time. The session permission
control could still mark it approved while cancellation was pending.
The regression test reproduced the incorrect record with the message
“Full access granted an obsolete goal approval.” The test observed the
stored decision without dispatching an effect.

The repository now uses the same goal ownership check for the bulk
permission update and individual approval. It checks each pending task
inside the access change transaction. The new session setting is saved,
while the earlier goal's pending operation retains its state and empty
decision actor. A nested graph reads its superseded state from the outer
goal through the graph invocation record.

The tests held the old tasks between revision and cancellation. They
checked a direct branch and a nested task. The pending operations could
still be denied and the previously approved ones could be cancelled.
An operation that had already started retained its late receipt. A
separate permission test verified that switching to Full access still
resolves a current request. The goal, operation and permission tests
passed in 2.62 seconds. No live model or desktop application was used.

## Release verification

Revision `20c824e4` passed all 96 native Windows CTest cases serially in
161.65 seconds. The 101 registrations requiring Node were excluded by
request. All 7,735 validation input and binary paths and hashes matched.
The inventory SHA-256 was
`c92aabb1ff84e91236891f2677787a6a98119838450e4e83dd2573c63cbb3157`.

The x64 Release executable SHA-256 was
`c09a69be109f57ffe8bdf510fd76f68085ff3468f2efb752df61731c475d1fc1`.
The package matched all 1,730 manifest entries and ten embedded icon frames.
No xMind process, registered XMindServer service or listener on the prior
UI port was present after verification.

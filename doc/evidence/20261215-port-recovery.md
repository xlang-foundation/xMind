# Send recovery and run selection on macOS

On December 15, the shared client test reproduced a lost response followed by a changed loopback port. The second client incorrectly allowed Queue. The new test binds two clients to one workspace store, drops the first POST reply, returns 404 on status, then exposes the committed run. Queue stays blocked. A changed attachment selection gets an explicit error after confirmation. The same attachment recovers successfully. Neither retry submits another POST. The transport in this test is simulated. Recovery requires access to the same store. Edge session storage is origin and tab scoped. Receipts from older clients are discoverable on their original port only.

## External Edge

The existing Vue benchmark served cinema on 5173. From its owner conversation in the local UI on 52337, send `/server status 5173` through the composer. Measure wall time immediately before clicking Send until the composer clears. Wait for a different completed run, Send availability and the final HTTP 200 article before the next click. Compare the selected IDs to those already in the picker. These timings include automation overhead and exclude model generation.

A preliminary check ended on the sixth send when the completed state preceded the answer row. The row subsequently showed HTTP 200. After adding the answer wait, 30 clicks produced 30 completed runs in SQLite events 27156–27335. Edge briefly exposed an older first option twice, giving only 29 distinct observed selections. The picker regression test recorded two insertions for two options. The renderer now replaces the list at once and clears selection when the requested ID is absent.

After restarting xMind and restoring the site from the same session, all 30 observed selections were distinct and absent from the original list. SQLite events 27352–27531 covered 30 completed runs, from `4bd2988784cc4b76a750763b688ce637` to `643d9c82776347d7b8728c1ce3202444`. Verify through embedded xlang3 with the following query.

```sql
SELECT r.state, COUNT(DISTINCT e.run_id), COUNT(*)
FROM events e JOIN runs r ON r.id=e.run_id
WHERE e.seq BETWEEN 27352 AND 27531 GROUP BY r.state;
```

Milliseconds in order, with nearest-rank p95 of 514 ms and maximum 529 ms.

```
529 367 321 303 344 371 510 334 336 360
360 345 371 405 395 392 401 427 394 402
514 397 383 407 431 426 433 452 404 392
```

The live page reloaded with 1,593 entries. This check covers rendering and the local command path only.

## Reproduction inputs

The working tree passed 541 focused tests with no skips. Run with the extension dependencies available.

```sh
node --test extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{controller,layout,classic-script}.test.cjs
```

Local logs under `.agentflow/macos-web-capability` use the prefix `port-receipt-` with red, green, picker-red and picker-green suffixes. The first inventory attempted to hash a dependency directory. Subsequent inventories excluded that symlink and checked the jsdom manifest separately. The final source inventory and Node and jsdom manifest hashes matched before and after testing. The files below identify the deployed working tree, which includes other in-progress changes.

| Input | SHA-256 |
| --- | --- |
| Native xmind | d85d49bc44a045c1e0f03231df2335803b76b27ea871c7d5ab87463315b15636 |
| client.js | 55d75aa0836e6c67324d86430e3c4d2ab8da8ac236dddecccc67da23faf29918 |
| chat.js | f78f433558b82e6f10bb7c16c56d030ae444d51c091830d2bbe3141d1c02bf30 |

# Local server recovery after provider failure

On macOS 26.7.3 arm64 in external Edge, continue the existing Vue
[failed queue exercise](20261219-failed-queue.md) in session
`4ff81c7aa3a61772aef6019340f5afa8`. The earlier single-turn evidence
is a checkpoint. This exercise extended that session to seven turns.

1. Send the original read-only tsconfig question again. Both attempts
   read the file and ended in CantorServe HTTP 503. Neither supplied
   usage. The cache breakdown showed two unavailable and zero reported
   zeros. The cancelled queued prompt did not run.
2. Send `/server status 5179`. The conversation owned no server. This
   failed locally with no model request. The original recovery message
   incorrectly assumed another conversation had started a server.
3. Send the command below. Review the resolved Node executable and
   arguments and allow this launch. Check the HTTP 200 link separately
   in Edge. The served package name and version matched the workspace
   file at packages/shared/package.json, @vue/shared 3.5.46.
4. Reload xMind, send `/server status 5179` and check HTTP 200 again.
   Send `/server stop 5179`. The approved operation succeeded with exit
   code zero. The Mac had no remaining listener on port 5179.
5. Reload with the updated renderer and send `/server status 5179`.
   Verify the ownership failure now conditionally mentions another
   conversation and offers the local start syntax with port 5179.
   The five server turns made no provider calls.

```text
/server start 5179 /package.json node node_modules/serve/build/main.js --no-clipboard --no-port-switching -l tcp://127.0.0.1:5179 packages/shared
```

Edge showed seven turns, four failed turns, two requests, model time
1m 2.0s and total turn time 1m 9.6s. The read-only ledger returned
62,017 ms and 69,552 ms respectively with no supplied local exemptions.
It checks the activity and operation IDs, approval events, tool arguments,
terminal state and zero model events for local-only server turns.
It also read the earlier 31-turn mixed session with 26 local turns and
five requests without exemptions. Neither trial passes the clean
30-turn model success gate.

The Mac browser and editor suite passed 1,210 tests with zero skipped.
The deployed chat.js SHA-256 was
`f7d49e2cad1864ba523765fabc4d6f4669f46935295520607790edc8ee1e438d`.
The [usage fixtures](20261219-usage-failure-audit.md) passed four tests
on Mac and in the diskless Linux ARM64 guest. The Linux journal run
`journal-20261220T050005Z-76424` passed all seven scenarios. The archive
SHA-256 was
`3513c79402b3a630958a00fbdf9486e883a8b025bfaa696202b7fb1577d00a16`.

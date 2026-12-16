# Live request time and provider limits

The shared renderer shows an active model call in the browser Activity
panel and beside the editor turn. It uses the recorded start timestamp
and the selected attempt's limits. Only the backend can report a timeout.
An idle limit applies to transport activity. UI events can be quiet even
while the provider is sending data.

## Mac replay

Run from xMind with Node and the existing editor dependencies. The
[checker](../../Tools/check-model-clock.mjs) opens SQLite read-only,
uses the checkout renderer in a DOM fixture and advances a simulated clock
to the original finish timestamps. It reads lifecycle events only.

```sh
d=.agentflow/macos-web-capability
node Tools/check-model-clock.mjs "$d/vue-benchmark.sqlite" "$d/ui/index.html" \
  a569dffebd7d84047e882617db20bfe8 \
  b74d74a4710b44d88fb939bab3496a2c \
  app_e1f0ea06395ec994ab40b1b93242ac1bcc24878f6ad1ee13f94ffa2d51c5fd0c
```

| Saved run | Call durations shown in seconds | Result |
| --- | --- | --- |
| Historical provider timeout | 7, 300 | Failed. No limit records existed, so the view displayed no inferred limits. |
| Idle timeout | 72, 60 | Failed while waiting for response headers. The provider reported an idle limit of 60 seconds. |
| Command evidence check | 83, 81, 106, 79, 86 | Completed. The final call limit dropped from 300 to 248.303 seconds. |

All nine calls cleared the line on finish. Both failures preserved the
backend error. Replay sent no prompt, cancellation or decision.

The [nine Node suites](20261215-edge-draft-recovery.md) passed 773 tests
without skips in layout-457.log. The initial browser test looked for the
clock inside the tab button. The corrected test checks the Activity panel
in the full page, including the streamed start, limits and finish. The
editor fixture covers a future timestamp, foreign and malformed limits,
interruption, a retry and a delayed backend result. Reaching the displayed
limit issued no command.

The running local UI served the tested chat and layout scripts byte for
byte after an index refresh. The Cinema preview matched its file. This
check covers saved Mac calls and controlled DOM tests. It does not verify
a live Edge reload, an installed editor or a different OS.

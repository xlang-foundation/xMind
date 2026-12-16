# Recovering public reply text in Edge

## Before and after

The [source range test](20261216-read-range.md) recorded 88 public text
events in run `bd6ece0fac624dbc81ab3afaeda59ff5`. The original renderer
hid them while waiting for model.done, which never arrived. The attempt
ended with chat_stream_error. After updating the client and restarting
the idle Mac service, I reloaded the same session in external Edge.
The failed turn retained its 3m 1.6s duration and unknown token counts.
Expanding Unfinished reply showed the partial text ending mid-sentence
at “delete”, with literal Markdown and a warning. It remained a failure.

The shared renderer keeps up to 16,384 UTF-16 code units of public text
from the selected request. It displays a collapsible preview while receiving
text. A matching finished attempt can supply an unfinished reply on a provider
timeout or chat stream error. The existing backend restart path still
requires a matching interruption event. Pending action markers, tool
arguments and reasoning do not supply preview text. The preview adds no
assistant message or executable action.

## Reproduction

Run from the xMind root with the browser fixtures configured.

```sh
node --test --test-name-pattern='live public preview|restart inspector' extensions/vscode/tests/renderer.test.js
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

The new regression failed before the patch (775), then both focused tests
passed (776). The full suite passed 989/989 (777) with matching before
and after input manifests. Replacing the local assets alone left old
bytes in memory (778). After restart (779) the served JavaScript and CSS
matched the tested sources and the managed preview matched its index.

## Recovery turn

In the same Vue benchmark session with CantorServe and default permissions,
send

> Read lines 463–468 of packages/reactivity/src/effect.ts. Trace the condition twice with soft false and a map present. If dep.sc starts at 2, what is its new value and is the key deleted? What if it starts at 1? Give just the two cases. No edits or commands.

Edge run `b27eedf77c04416a83525b208790d40b` showed a six-line read in
2 ms. Event 62607 matched the previous source hash. A separate Node
check asserted the expressions at lines 463 and 468, then evaluated them
with a Map containing the key. Starting at 2 leaves 1 and keeps the key.
Starting at 1 leaves 0 and removes it.

CantorServe returned HTTP 503 model_unavailable after 21.40s. Edit prompt
restored the same text. Sending it once more created run
`9e62a9501d404c9d8aa98d6525b129c4`, which received the same error after
35.82s. Events 62613 and 62623 confirm both failures. Neither run produced
public text, copied the old preview, edited files or executed commands.
The tracked Vue hash remained unchanged. Token counts remained unknown.

This verifies replay of a real failed stream and isolation on retry.
Live rendering during active generation is covered by renderer tests only.
The answer, real-time display on a successful Edge turn and the installed
VS Code extension still require verification.

# Queue recovery across a goal revision on Windows

The portable x64 Release build used the packaged native console and an
external Edge tab. Both clients selected the same isolated workspace.
The test used a graph with two sample file reads and one human decision.
No model provider was configured. A prior accepted goal and the desktop
server were preserved. The test store was backed up before the schema change.

## Repository and scheduler

Revision `787d3360` adds the goal revision to each newly queued input.
The same transaction verifies the saved revision before a claim can create
a run. Dispatch checks the hold before accessing a provider. Startup queries
pending session IDs directly and retries if that query fails. The previous
implementation scanned each session's history and stopped on the first error.

The focused native inbox test passed in 9.63 seconds. It used an executor
fixture and actual persistence through embedded xlang3. The cases included
creating a first goal, revising criteria with an unchanged objective, a
duplicate request ID, a stale direct claim, an unrelated historical session
whose ID cannot be used for queue operations, an independent session and
recovery after closing and reopening the store. The executor admitted the
independent prompt and then the current prompt once each. An older schema
fixture tested both an existing goal and a session without a goal.

## Live clients

1. The CLI created session `c0338acec84f081570d93f3e9cf84e5a` and started
   graph `queue43`. With both reads complete and the graph paused, the CLI
   queued `queue43old`. Edge displayed one pending prompt and goal revision 1.
2. The CLI revised the goal. Edge showed revision 2, the cancelled graph and
   the goal hold without reloading. An identical enqueue request with the
   original ID returned the original held item. A distinct request,
   `queue43new`, appeared behind it with reason `earlier_prompt`.
3. After the test owner exited, a new CLI reader started another owner. The
   queue, goal and 11 root events matched byte for byte. The last two events
   were `goal.superseded` and `run.cancelled`. Edge failed to confirm cancellation
   of the second prompt. The CLI still reported both queued.
4. The Windows view adapter allowed direct inbox cancellation but omitted
   the connection-bound path supported by the backend. Revision `07881876`
   shares the native route check between the two. The browser contract tests
   cover valid direct and bound paths, invalid binding and input IDs, reserved
   paths and unrelated resources. Authentication and binding checks remain
   in the server.
5. After the upgrade both receipts still matched. The CLI added a third
   prompt, `queue44last`. The controlled restart changed the owner from PID
   28344 to 41488 and retained port 57179. All three entries matched after
   reopening. The same Edge tab cancelled only the third item. The CLI
   verified its cancelled state and both original entries were unchanged.
6. The CLI cancelled the second item. Edge showed only the stale prompt.
   Cancelling it in Edge offered **Edit cancelled prompt**, which restored
   the exact original text as an unsent draft. The test cleared the draft.
   All three receipts were cancelled and the queue was empty. The goal,
   graph events and the earlier session's accepted goal were unchanged.
   Only the isolated owner was retired.

The packaged and running executable SHA-256 was
`bfd1d91eb2192e28042d1faee5f5f2afa8b56322b6a12c0bb1a6e1f6d16fc9eb`.
Each manifest matched all 1,730 files. This covers pending inbox entries.
It does not establish resumption of work already admitted as a run, recovery
of a pending tool approval or installed service restart.

## Validation inventory

After the second rebuild the complete native Windows inventory passed
96 of 96 tests in 158.84 seconds. The browser contract took 8.68 seconds
and the inbox contract took 10.12 seconds. The generated registration
check matched all 96 native commands. The 101 Node registrations remained
excluded, including the JavaScript assertions for the new hold reason.
The before and after inventories of 7,711 files matched with SHA-256
`6a6fcd4ae4c55528a712f886360ba296bdce363d641cc88b2f5d765f97f0d50a`.
The OpenAPI file parsed successfully. All 76 local references resolved,
the 21 operation IDs were unique and each of the 17 paths had declarations
for its path parameters. This was a structural check. Live acceptance above
used the native CLI and browser, not a third-party HTTP client.

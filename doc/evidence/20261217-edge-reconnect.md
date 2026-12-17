# Edge submission recovery on macOS

## Reproduce the transport failure

Use the generated browser assets with the current chat.js, browser.js and
client.js. Run from the repository root with XMIND_BROWSER_TEST_ASSETS set
to the generated UI directory.

```sh
node views/browser/tests/reconnect-edge.mjs --socket-close
```

Open each printed loopback URL in external Edge. Enter “Review the current
branch” once per tab. Click Send in the idle session and Queue in the busy
session. After reconnect, check the original run or queue item, reload the
tab, and check it again. End the fixture with Ctrl-C. It uses in-memory
responses and never forwards requests to a model or native workspace.

The first setup attempts failed workspace validation because the fixture
used a malformed ID and an extra field. The first socket exercise then
revealed a repeated POST and an incorrect fixture assumption about queue
IDs. Queue IDs include the inbox_ prefix. The initial client treated the
run conflict as a rejection. A regression test confirmed that the native
409 detail “Run already exists” caused the client to forget the ID.

In the corrected exercise Edge repeated the run POST before any user
retry. The second request had the **same ID**. The fixture returned the
native duplicate-run conflict. For Queue the fixture truncated the body
after sending 202 headers. Both first lookups returned 401. After reconnect
both tabs retained their drafts, displayed Check run or Check queue and
kept those controls across reload. The two manual checks returned 404 in
each tab and issued only GETs against the original ID.

| Operation | ID | POSTs before checks | GET statuses | POSTs after checks, cumulative |
| --- | --- | ---: | --- | ---: |
| Send | a46510f55d2341ca8d1698406849c8d3 | 2 | 401, 404, 404 | 2 |
| Queue | inbox_4c7e772a519740de90f792a156e3cd22 | 1 | 401, 404, 404 | 1 |

Socket retries depend on the browser and connection reuse. Omit
`--socket-close` to truncate both responses after headers. This exercise
checks browser behavior with simulated server faults. Native persistence
under dropped responses has [separate coverage](20261215-live-receipt-recovery.md).

## Native UI deployment

The local runtime loaded the changed scripts after a restart. HTTP copies
of all three matched the staged assets byte for byte. Comparing the backup
against the restarted SQLite database found zero missing or changed records
in runs, operations, events and session_inbox. Edge started the cinema
server again in run 68bf842cda6b4597ba93ef7132e878a0 after command review.
The site returned HTTP 200 and displayed 1,593 entries.

## Live CantorServe and external Edge

The existing vue-benchmark conversation used default permissions and
gpt-oss-120b-4080x2. In Edge, send “Read cinema/index.html and tell me
the exact ids of the search input and gender filter. Use only the source
file, without editing anything or opening the browser.” While waiting,
queue “From that same file, what are the exact option values and displayed
labels for that gender filter? Keep it read-only.” Reload during generation.

Run d5eae6c3036447f187dc2dd48e53e294 survived the reload with its elapsed
time and one pending prompt. It read the file and returned search and
filter. The 3,340 input and 61 output tokens matched the journal. The
inbox item inbox_0491f9c770bf4b63bf0cd87743bf5d2b was claimed automatically
by run d1481b12dec711b21a451c3cd5eefe76. That run recorded an empty first
stream, then an automatic retry. The retry requested a read of
cinema/index.html. Before the third response, Edge showed partial totals
of at least 5,403 input and 103 output, matching 2,822 + 2,581 input
and 45 + 58 output. These include the empty attempt.

Both runs completed. Each journal contained one read_file call and no
other tool execution. The follow-up returned all → All, male → Male and
female → Female. The IDs and option pairs matched lines 43–47 of the
benchmark file and the live Edge DOM at port 5173. Expanding the usage
row gave these values, consistent with the SQLite model.usage records.

| Request | Input | Output | Cached | Total | Time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Retried | 2,822 | 45 | 0 | 2,867 | 50.25 s |
| Tool | 2,581 | 58 | 0 | 2,639 | 49.14 s |
| Reply | 3,181 | 80 | 0 | 3,261 | 62.4 s |
| Turn | 8,584 | 183 | 0 | 8,767 | 161.8 s |

The live session had a normal connection apart from the manual reload.
The zero cache values were reported by the provider. This exercise does
not establish positive cache reuse or platform parity.

Run the automated checks with the same asset environment.

```sh
node --test extensions/vscode/tests/{client,renderer}.test.js views/browser/tests/{controller,connection,layout,classic-script}.test.cjs
```

652 tests passed on this Mac.

## Inspecting retry progress

The Activity tab already explained the empty reply. The inline chat timer
only showed a request number. A late finish for the rejected attempt could
also clear the new request's phase in Activity. Both regression tests
failed before the changes. The retry reason now follows a matching
finished attempt and its rejection into the next distinct call. The
renderer uses fixed descriptions and does not show raw provider text.
The reason clears when that call ends.

To reproduce, run the same browser fixture with `--retry-progress` instead
of `--socket-close`. Open its single URL, select Activity, wait until the
silence warning appears, and reload. The fixture replays synthetic events
in the order seen above plus a delayed finish for the first attempt. It
holds the second request open and sends stream heartbeats.

The first replay lacked a live stream and correctly displayed a connection
warning. With the stream connected in external Edge, chat and Activity
both showed “Waiting for complete reply…” and “Retrying after an empty
reply”. The silence counters reached 15 seconds despite heartbeats and
showed 16 seconds after reload, still on request two. The shared renderer
and browser suite above passed 653 tests. This is controlled UI coverage.
The earlier live model run motivated the change and predates these labels.

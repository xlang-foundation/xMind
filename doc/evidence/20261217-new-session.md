# Local /new and session creation recovery

On macOS in external Edge, the existing vue-benchmark conversation was
/server status 5173. With the first change f56eccde installed, typing
`/ne` selected a local suggestion. Enter filled `/new` and changed the
button to Create. Enter again opened an empty conversation. SQLite counts
in the benchmark database were measured at each step.

| Step | Sessions | Runs | Messages | Inbox | Operations | Model calls started |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before input | 95 | 1,592 | 4,094 | 93 | 854 | 1,292 |
| After autocomplete | 95 | 1,592 | 4,094 | 93 | 854 | 1,292 |
| After submission | 96 | 1,592 | 4,094 | 93 | 854 | 1,292 |
| After invalid arguments, Help selection and returning to the original | 96 | 1,592 | 4,094 | 93 | 854 | 1,292 |

The new session was 9fb8a3c3a723d81b2ea7b0325ccd99b8. No model was needed.
The old composer was empty on return. The first pass exposed a stale
validation message after changing the text, and Help reopened the
suggestion menu for a command already selected. These were corrected.

## Controlled failure in Edge

With XMIND_BROWSER_TEST_ASSETS set to the generated UI, run
`node views/browser/tests/reconnect-edge.mjs --retry-progress`.
The simulated session has a live run named busy. Its creation endpoint
deliberately returns a list with HTTP 200. Before validation the client
reported an invalid execution identity and lost both the clock and Stop.

After the fixes, typing `/new title` and clicking Create left an inline
warning and the original text. Editing the text to `/help` removed the
warning. Choosing `/new` from Help filled the command with the menu closed.
On a fresh fixture, Tab after `/ne` only filled the command. Enter reported
that creation was unconfirmed and advised checking the list. The original
Stop title still named busy. Request two and its elapsed time remained
visible, and clearing the composer restored Queue. No native workspace
or provider was connected to the failure fixture.

## Regression suite

Run with generated assets as above from the repository root.

```sh
node --test extensions/vscode/tests/{renderer,client,extension-host}.test.js views/browser/tests/{controller,connection,layout,classic-script}.test.cjs
```

821 tests passed on the Mac, including rejection of reserved workspace
names, invalid IDs and mismatched session metadata, draft preservation,
duplicate submission prevention and observation recovery in both hosts.
The VS Code checks use a harness. The CLI already handles /new by clearing
the current session selection and defers persistence until the next prompt.

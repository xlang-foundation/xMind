# Native browser observations and desktop refusal on macOS

Mac arm64, local xMind native build, Microsoft Edge. The browser
fixture owns its test pages and controller profiles. It runs directly
through xMind's native browser controller without model requests.
All private markers are synthetic. Use the existing build directory.

```sh
cmake --build "$build" --target xmind_browser_edge_contract -j4
(cd "$build/Native" && ./xmind_browser_edge_contract)
```

## Reading a rendered page

The original snapshot included hidden or editable shadow text. The
first regression stopped at that assertion. A second run with the
DOM fix and a separate accessibility assertion showed that Chromium
also exposed text below a generic editable container. Both assertions
now pass. The local /visibility fixture includes hidden heading and
code roots, a visible article, an open shadow tree, textarea drafts,
contenteditable elements and a same-origin frame. Check that no
PRIVATE- marker reaches either observation. Confirm the visible
heading, code, button and frame text remain in the snapshot and
the accessible heading and widget remain in the accessibility tree.

The page changes a draft via a button after the initial snapshot.
Typing by the old index must return a stale control error. A new
snapshot must still omit the draft. The controller compares only
a bounded prefix (140 characters) locally. It cannot detect every
concurrent change. The test does not establish that arbitrary visible
text, accessible names, screenshots or page metadata are private.

The full native Edge executable also passed managed and attached
tab checks, navigation, input, redirects, downloads, upload, dialogs,
PDF and detach checks. Its SHA-256 was
42cc22aed5f424430eb3ca04763b9713908ffc8e6a3db2086bb2affe9b5346bb.

## Desktop status

```sh
(cd "$build/Native" && node "$root/Native/tests/desktop_mcp_contract.mjs" "$PWD/xmind_desktop_mcp" --expect-inactive)
```

The native peer reported Accessibility false and session_unavailable.
The inactive-session test passed with peer SHA-256
3bf4c5400e16a2ff906971bdf58f13473d2942683a7eb92a92b43c8f88cdabeb.
No permission prompt, capture or editor input was requested.
Active-session typing, saving, reopening and takeover remain unverified.

## Mac integration

The same Edge executable passed a second time. The isolated native
suite passed 58/58 in 92.60 seconds. After confirming no active runs,
pending operations or queued prompts, restart the local service at
127.0.0.1 port 56384 with xmind SHA-256
7c6bac6754b5b3f898e6436beac83e6ac06b05458b726ae9de39d8ea374f29cc.
The UI returned HTTP 200. The counts and high-water marks in the local
journal matched before and after restart (2,315 runs, 9,513 messages,
134,927 events). In Edge 159.0.4402.72 reopen the [prior runpack
session](20261219-compile-proposals.md#process-signals-in-browser-activity).
Activity showed signal 6 and 305 ms on the old failure, then exit 0
and 346 ms on the latest success. There were no page errors or
requests to create runs, change operations or submit queued prompts.
This is a UI continuity check. The browser observation regression
itself ran via native CDP and did not involve CantorServe.

## Draft changes and replacement selections

On the same Mac and Edge fixture, extend /visibility with a text field,
textarea and editable element. Set the editor to a synthetic draft
over 200 characters long. Take a snapshot, then click Change values
to alter all three drafts, changing only the suffix of the editor.
The initial failure was “changed text accepted input”. The controller
had compared only the first 140 characters of the editor and had no
snapshot value for ordinary text fields. A separate focus handler
collapsed the selection without changing the input value. That case
failed with “changed selection accepted input” after the value fix.

Run the native browser executable as above. Verify the stale fields,
an input modified on focus, a collapsed selection and an oversized
draft all reject typing. Verify stale Backspace and Enter are rejected.
The fixture still shows “No input yet”. Take a fresh snapshot, check
that no synthetic PRIVATE- draft is present, and verify successful
replacement in the text field, textarea and long editor. Existing tests
exercise repeat typing, Enter and inputs in same-origin and shadow trees.

The updated implementation supersedes the 140-character comparison
above. It compares the full rendered text or value up to 65,536 UTF-16
code units in the isolated world, declining larger drafts. A confirmed
replacement updates the comparison value for the next action. The last
check and CDP dispatch are separate operations. This does not establish
atomicity, protection for non-text changes, or selection checks on input
types that expose no selection range.

The native Edge fixture passed twice with executable SHA-256
91ba0382a9dd510f2be4910649479f23a974fe92bceaf3c0dbdd350e40531999.

The isolated Mac build passed 58/58 native tests in 92.57 seconds.
Idle restart installed SHA-256
87b39c2adfeb77fa3ce1f7d3d0691b7913b25e7b6c9ef12707803cc2ae227fc0.
Reopening the local UI in Edge and switching between the same two
recorded runs again showed signal 6 and exit 0 respectively, with
no page errors or run, operation or inbox writes. Journal counts
remained 2,315 runs, 9,513 messages and 134,927 events.

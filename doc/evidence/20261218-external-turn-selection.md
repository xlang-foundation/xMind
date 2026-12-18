# Following fast external turns on macOS

The [0.1.137 observation](20261218-installed-attachments.md) showed an
old failure beside a newer turn. Both clients followed active runs only.
The shared selection rule now checks the newest root in repository
admission order when idle. An explicit inspection still takes priority.

## Automated reproduction

Use the UI assets from the local benchmark installation. From xMind run

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

Before the fix, six focused tests failed across both clients for completed,
failed and cancelled turns. The first broad run lacked the default fixture
index and failed 78 connection tests. With the benchmark assets specified,
all 889 passed. Tests cover explicit inspection, competing Send and session
switches, multiple new roots, metadata updates and removal.

## Live reproduction on December 18

Used Edge and the isolated external VS Code installation upgraded to 0.1.138.
Verified 25 installed files against VSIX SHA-256
`3723bc867a046aa0ae7db4c7e5ed6fbcd722f239fc746830674d1154ec565f88`.
After idle restart the served scripts matched source. Their SHA-256 values
were `c07525bf9baf9eb37e27d31d2dcc2f8148ed4ac9e282f4f4dfb7176b2e6ed8d7`
for client.js and `8894a6fcd2031ef57842624de279b463e637b4dad4860dbe58ac05e30f9d2c79`
for browser.js. Edge displayed 1,593 links on the restored cinema preview.

Open session `3a5b1ac124a80c28d8524d0836cab598` in both clients and
leave the run selector untouched. Both started on completed run b028a2ca.

1. Send “Answer only from the attached file. What is the grid gap between
   actor names?” without a file in VS Code. Edge selected the same failure
   `fbaacb23a2774b73bb881d4449555e62` and gave the missing-file explanation.
2. Send “Answer only from the attached file. What is the padding of the
   actor grid?” without a file in Edge. VS Code selected the same failure
   `7e001bd5b60b4c608f911f357df895c4`. Neither failure had model usage.
3. Use Edit prompt in Edge, attach cinema/style.css through Files and send
   with default permissions. Both displayed the correct 1 rem and cleared
   the error. VS Code followed `80e1fe6ffdf748598569da35cf09c056` from
   running to completed. CantorServe returned 487 input, 65 output and
   zero cached tokens in 16.56 seconds. Stored first token was 14.190 seconds.

Embedded xlang3 queries found zero tool starts and operations for these
three turns. The benchmark diff and cinema file hashes were unchanged.
Pinned selection and cancellation were tested with fixtures in this pass.
Linux and Windows installation checks remain separate.

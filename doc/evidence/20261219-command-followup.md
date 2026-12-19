# Failed command and diagnostic follow-up across clients

Use the [Mac exit report setup](20261219-exit-reports.md) on build
`1822abd4509b5140aef2ff0d46d78cc261b06f334008e29a8d508e1051d6a202`
in session `58a0bca4d1bd057cd83aaf8c64b52eea`. Continue in the same
Vue benchmark, Default access and CantorServe gpt-oss-120b-4080x2.
Check that parity_check_missing_header.cpp is absent. The existing
parity_check source and executable retained their baseline hashes.

## Edge turns

> Run g++ -std=c++17 -fsyntax-only parity_check_missing_header.cpp and report its exit code.

Run `ef04506e44b544569e13222c115dfe6c` requested one approval. Check the
executable, arguments and workspace before allowing. Operation
`9579539722cfd2a861129f7b0806d8fa` ran the specified command using
`/usr/bin/g++`, exited 1 in 82 ms and retired its process tree. The
answer was “Command exit code 1.” Edge marked the reporting turn
completed and explicitly displayed one nonzero exit under Activity.
An independent invocation in the same directory gave exit 1 and the
same two diagnostic lines. Reload and send the following.

> Why did that last command fail? Quote the exact compiler diagnostic and name the missing file. Do not run any commands or edit files.

Run `2900b72226314378893c9059fd492e66` named the absent source file
and included all 108 bytes of recorded stderr verbatim in the saved
answer. No operation or approval occurred in this turn.

```text
clang++: error: no such file or directory: 'parity_check_missing_header.cpp'
clang++: error: no input files
```

| Turn | Requests | Input | Output | Cached | Model ms | Edge elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 12 | 1 | 3,970 | 70 | 0 | 71,545 | 72.2 s |
| 13 | 1 | 3,558 | 127 | 0 | 80,533 | 80.6 s |

## Restart, CLI and editor

With no active runs, pending operations or queued prompts, restart
the same build and database. With the private launcher environment run
the following from the repository root.

```sh
session=58a0bca4d1bd057cd83aaf8c64b52eea
node Tools/check-session-usage.mjs "$exe" "$port" "$project" "$session" --outcomes
XMIND_BACKEND_PORT="$port" node Tools/check-usage-parity.mjs "$exe" "$project" "$PWD/extensions/vscode"
```

CLI and host agreed on 13 turns, 26 requests with reported totals
and limits, and 14 distinct operations. No denied outcomes in this
session. The extension client library compared 189 sessions, including
20 paginated histories, 2,321 turns and 2,234 requests with 451
content states. This aggregate comparison covers usage only.

After a second idle restart use the [installed sidebar procedure](20261219-installed-editor-progress.md)
with version 0.1.144. The installed payload matched all 25 files of
VSIX SHA-256 `b89781e88885a3958de399b588bc7958772f1d92356c64d495b00247cff2fd02`.
Use the isolated profile and one-use FIFO. Open the sidebar with
`Tools/open-vscode-ui.cjs`, select the session in the webview, and
expand Session metrics. In a fresh external Edge process open the
same session and select Metrics. Both clients showed the nonzero exit,
the exact diagnostic, and matching turn counts and times.

The complete visible session metrics text with turn details collapsed
matched in both clients, 1,124 characters with UTF-8 SHA-256
`936528fcccb71c19d967ba251591dc3c504a3b4cdfccb4f2d7de33c73f96d507`.
The 79,071 tokens comprise 76,392 input and 2,679 output, with zero
cached. One failed and two cancelled turns were preserved. All three
empty replies were retried. Model time was 1,755,736 ms and total
turn time 1,794,122 ms. Only 21 of 26 requests had a timing split.

The editor test host exited 0 and the temporary driver manifest and
FIFO were removed. VS Code logged a separate failure to list installed
MCP servers (`policy-context-unavailable`). No MCP server was tested
in this exercise. Older sessions with changed device identities and
other OS packages remain outside this result.

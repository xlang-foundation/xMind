# Installed editor and CLI recovery on macOS arm64

## Installed editor

Use the [isolated VS Code setup](20261215-stream-recovery.md) with
version 0.1.95, the existing Vue benchmark and XMIND_TEST_STREAM_MODE
set to `silent`. The [test entry point](../../Tools/vscode-stream-loss.cjs)
withholds the first four successful event bodies in the installed extension
host. It records when each request opened and when the client cancelled it.
The instrumented process uses in-memory secrets and a private FIFO.
The default mode remains `drop` for the earlier EOF scenario.

With run `9a44610978ea4ead82de67f3bf81a819` selected in the editor, send
the following once from external Edge in the same session under Default
permissions using CantorServe Chat gpt-oss-120b-4080x2.

> Read intervals.cpp and intervals.mk. What happens if a line contains just a plus sign, and does the Makefile test this specific input? Give the exact error message and exit code. No edits or commands.

- Run `0177c95b114a4bc6abdd84c64ea41263` had four silent reads lasting
  5002, 5001, 5002 and 5001 ms. The sidebar retained the old run, offered
  Show active turn and switched from Queue back to Send without interaction.
- CLI replay covered sequences 37152–37218. The recorded reads were
  intervals.cpp and intervals.mk. Both views showed one request, 2,320
  input, 172 output, zero cached, 2,492 total and 60.6 seconds. Usage
  matched the CLI. This was the seventh turn in the session.
- Independently build intervals.cpp with Apple Clang 21, C++17 and
  `-fsanitize=undefined -fno-sanitize-recover=all`. Pipe a plus sign and
  newline into the program and compare stdout and stderr separately.
  Empty stdout, exactly `invalid input` plus a newline on stderr and exit 2
  matched the answer. No recipe in intervals.mk covers this input.

The installed archive SHA-256 was
`0e150c244d3ca5081a1c1663acd978ca822f7a0a1ac85af93ae77221c30817e1`.
Client, extension entry point and chat script matched the checkout.
The package, dependency, native executable, fixture and source inventory
matched before installation and after the live check at
`9b3cd5ac466d049945ec0916b69b7318d594f34e6d04e09757aaacecf8708912`.
This development package includes pending UI changes. Closing the empty
test window ended its launcher with code 1. The editor logged extension
host exit 0.

## Parent application

Run the [CLI contract](../../Native/tests/application_cli_contract.mjs)
as in the [approved command checks](20261215-mac-approved-commands.md).
The local synthetic peer accepts only GET and returns a complete page
ending at sequence 11. It withholds the last byte of the next page. The
first subprocess exited 5 after 15,311 ms, before the 25-second peer
backstop. No event from the incomplete page reached the host. A new
subprocess requested only the page after 11 and reached run.completed.
The combined sequence list matched every saved event exactly once.
The full application CLI suite passed with schema validation. Input digest
`a4a84ecdf0ea8a7a28a95d259f1234a4df7d9c00f315058f38c23e9a1ccb7530`
matched before and after. The host initiated the read-only reconnect.

# Saved goals in ordinary chat on Windows

The x64 Release build at `e9e9c442` passed the goal, inbox and chat context
contracts in 11.03 seconds. A recording gateway received two requests
from the native AgentRunner. The fixture changed the saved goal between
admission and execution of the first request. The first request retained
revision 1. The second contained the original first message as plain text
and revision 2 with the updated criterion on the latest message. Neither
reply changed the saved goal, started a graph or recorded acceptance.

The goal contract also checked a Chinese follow-up, quoted multiline
text, preservation of the attachment boundary and a trailing tool result.
An attempted client override of the snapshot was rejected before a run
was stored. A completed graph awaiting review supplied its attempt ID
and state. After review, the next message carried only the accepted
status and revision. Reopening the temporary xlang3 SQLite store
preserved the prior cancellation, completed graph and evidence.

The serial suite matched all 96 native Windows commands in the generated
inventory. All 96 passed in 159.35 seconds. The 101 Node-dependent
registrations were excluded by request. The names and hashes of all
7,722 validation inputs and binaries matched before and after the suite.
The inventory SHA-256 was
`584e5719269bea71e86d0805f3b8554100dbd74ebfb89d235f0231be842866e1`.
MSVC emitted code-page, deprecation and shadowing warnings.

All 1,730 package entries matched the manifest. The packaged executable
SHA-256 was
`e537679150f32392a9528f3304c91ff1766145d09a2681ce1d5efdb426ba2e7e`.
All ten embedded panda frames matched the icon from 16 through 256 pixels.
The desktop app was left closed. There was no xMind process, tray window
or listener on the previous UI port.

The recording gateway verifies model input. It cannot establish how a
live model interprets a follow-up or assesses evidence. The check did
not exercise a live browser, another Windows user or an installed service.
No xMind service was present and the Windows token lacked administrative
rights. Linux and macOS validation remain separate.

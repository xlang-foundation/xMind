# Windows cold startup across data folders

At `ac34a26a`, Windows portable launchers coordinate the time between an
offline discovery result and publication of the server. Previously two
launchers using different roots could each prepare a new runtime. The
server lifetime lock alone could only resolve the conflict in the children.
The [startup protocol](../single-server.md#discovery-and-singleton-ownership)
now serializes this preparation and checks the observed generation again
on workspace connection.

## Exclusive native test

Build the optional target `xmind_startup_race` and use `--exclusive` on an
idle portable machine with no installed service. This fixture uses the real
Windows machine locks and xlang3 discovery endpoint. It needs a hidden
launcher without a console. It stays outside the default CTest inventory
because it occupies the machine endpoint.

Four hidden processes started in two temporary working directories.
Every participant had to observe an offline machine before any could
continue. Two took the default launcher path through the guard and two
took the workspace client path. The winner delayed publication by 200 ms.
The test host recorded one receipt per other participant through the
generation-checked workspace interface. The coordinator independently
checked the ready owner, waited for all participants and verified that
discovery returned offline after exit.

| Round | Owner PID | Generation | Other participants verified |
| --- | ---: | ---: | ---: |
| 1 | 42776 | 1798781050224609900 | 3 |
| 2 | 36316 | 1798781061122776400 | 3 |
| 3 | 31116 | 1798781066740916700 | 3 |
| 4 | 9224 | 1798781072393414600 | 3 |
| 5 | 41644 | 1798781077758867000 | 3 |

The fixture used the production guard and discovery code with a test
callback. It did not start the packaged application, create workspace
stores, copy managed runtimes or verify a cross-account launch.

## Release validation

The focused session, workspace and service contracts passed in 0.94 s.
All 96 native Windows tests passed serially in 153.13 s. The 101
Node-dependent registrations were excluded by request. All 7,731
validation paths and hashes matched before and after the run. Inventory
SHA-256 was `fbccb7c3905cdb0aa6bbe9cd4be13496efe103bacbf36edcdd5443335dbfb326`.
The incremental x64 Release build emitted C4819 and C4996 warnings.

The package matched all 1,730 manifest entries. The executable SHA-256
was `37aeac03f11595e35f9ae7c5c893a9aa46e8eefa646bfa472a32868b8517d06b`.
All ten panda icon frames from 16 to 256 pixels matched. The desktop
remained closed with no xMind process, tray window or listener on the
previous Web UI port. See the [Windows acceptance matrix](single-server-acceptance-windows-20261231.md)
for the remaining live checks.

## Simultaneous packaged startup and tray on Windows

A later run used the x64 Release package at `9397284e`, executable
SHA-256 `00d57fc2e0665f7b35f2cbade481edf811d508f47bef67ebe000a30b0ae52049`.
No server, tray window or registered XMindServer service was present.
The first fixture was inside the protected `.agentflow` tree. All four
launches correctly rejected that location as a workspace and exited 2.
That attempt started no server. The second fixture used a fresh private
directory under the native test build with a process-local user profile.

The two `serve` invocations and two `profile-info` clients started within
7.8269 ms of each other, before the owner existed. They used two working
directories. All four exited 0 without a visible window. The two server
launchers had empty output. Workspace B reported starting the owner and
workspace A reported attaching. Both named PID 37112. The catalogue
listed both workspaces. Their separate loopback listeners belonged to
the same server process.

Two `server-status` observations surrounding an additional `xmind tray`
request matched byte for byte. They showed ready PID 37112, generation
`1798787313891326800`, `lrpc:17642` and Web UI port 60086. The extra
tray invocation exited 0. Windows reported one tray window and one
successful Shell icon lookup for that PID before and after the request.
The embedded web record confirmed the same PID, birth and tray registration.

After checking process identity, the test closed the isolated tray window,
verified that the Shell no longer found its icon and terminated the idle
fixture owner. This was not an orderly service shutdown test. The next
`server-status` returned offline with exit 1. No xMind process, tray window,
icon or listener on any of the three test ports remained. No service was
installed. The 9,304 input and package paths and hashes matched before
and after, inventory SHA-256
`f3c22c0e9a4f13ffe3c75c3e172d6d4003fcf4b480517566b70bb2cdb2c11fc7`.
Automatic policy blocked fixture directory removal. The private test files
remain outside the package and Git.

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

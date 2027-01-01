# Graph results in a saved goal review on Windows

In the [earlier live review](single-server-model-review-windows-20261231.md),
GPT-OSS attributed the creation of reports to a graph that read existing
files. The conversation contained task IDs, states and outputs. The
operation behind each output was missing.

## What the server records

At `a1bc8193` the final join gets the run ID and graph revision. It looks
up each completed task by ID in the admitted definition. The join records
the source type and tool name without copying the tool arguments, private
configuration or agent instructions. Nested invocations preserve the
mapping between the invocation and its child operations. Skipped tasks
have no origin. A model or file cannot supply the top-level source field.

The goal instructions ask the reviewer to distinguish observations from
claims inside a report. No user text is classified by keyword. The
reviewer still decides whether to accept a criterion.

## What was exercised

The session goal contract ran a nested graph over three real files. One
file contained JSON claiming a write and a completed node. Its unchanged
contents appeared inside the result of a recorded `read_file`. A capture
at the model boundary observed the matching run and annotated join exactly
once. The follow-up left the goal unaccepted. This exercised the request
construction with a synthetic reply. It does not establish what GPT-OSS
would answer on another turn.

The graph runner contract used a native C++ loopback HTTP peer with five
synthetic requests. Both reviewers had to arrive before either received
a response. Checks covered per-agent tools and instructions, human input,
a skipped task, typed dependencies, nested invocations and preserved
child outputs. The original scheduler, file tools, command execution and
xlang3 database path ran in the test. No live provider was called.

## Initial build and package at `a1bc8193`

All 97 native Windows CTest cases passed in 174.59 seconds. The 7,758
input paths and hashes matched before and after. Inventory SHA-256
`fef916e45e14148e2fb0ec58e4c9f4fd6d797dc2c9629395b40e0d22444b8e19`.
This group excludes 100 registrations using Node test helpers.

Release executable SHA-256
`6b0c68d0679485b16c32aee0a236cd4805269a59313540fc2dbe8467c107bdb8`.
Manifest SHA-256
`d198b04bd17bbd442d5dfa27511bcef13e773bacb4bb57daa120ae49a8a5cd35`.
The native verifier accepted the release. All 1,734 files, 31 SDK inputs,
four redistributables, 32 x64 import tables and ten icon sizes passed
checks. A CLI process loaded all five dependency DLLs from the release
directory. Packaged xlang3 passed 18 workspace and seven storage checks.
The packaged status command found the earlier portable test server. The
Shell confirmed one icon for that process. No service was installed.

## Client tests

The first editor run passed 930 of 935 cases. Four packaging checks used
an invalid temporary license location under the private state tree.
Moving the temporary fixtures to the build directory kept the path check
intact. The cancellation test had 11 calls and a stale total of 10.
It now checks exactly one DELETE and one GET on every call. A new test
verifies a complete app-local CRT set and rejects each missing member,
an unknown DLL and changed bytes. All 935 cases passed in 19.00 seconds.

The first browser run passed 394 of 395 cases. The Settings test omitted
the Storage panel and expected End to select the fourth tab. It now checks
all five panels and navigates through Storage while preserving an unsaved
model key. All 395 cases passed in 57.27 seconds. These tests used Node
as a test runner and the native embedded xlang3 web fixture. They did
not open a real Edge session.

## Windows regression investigation

Three groups of 48, 26 and 26 CTest cases use Node for test clients or
synthetic peers. The initial passes were 44, 20 and 18 respectively.
The Windows launcher originally signalled a relay instead of the child
it owned. Waiting for the actual process to exit resolved file locks
and the roaming view shutdown failure. Node does not host xMind Server.

The process test had cached a removed version of PowerShell. CMake now
rediscovers a missing executable and prefers the system installation.
The tests check the current ledger limit, read tool descriptions from
the checked-in templates and account for the second MCP catalogue check
after approval. The CLI test distinguishes validation before the approval
from one read after a lost reply and still requires exactly one decision.
An HTTP response without a provider request ID retains its status.

Two failures involved the machine owner. With the server stopped,
looking up the current directory could start the previous generation
before an explicit executable reimport. When the sole protected primary
matches the current directory, the upgrade can start directly. The test
checks the new binding revision and preserved sessions. A new workspace
opened by an upgrade-capable view now joins the existing compatible
server. An attempted replacement while several workspaces are active
must leave their PID, provider registry and selected settings intact.

Two failures involved the model's view of reads. Complete identical
directory listings can now share one model-visible result when the
receipt contains the matching path. Both originals remain in history.
For file paging, a short delivered page narrows the requested range
before overlap detection. The tests follow the returned offsets and
also check that repeated overlapping reads still trigger recovery.

## Final Windows x64 Release at `67053f13`

The full serial CTest run passed 197 of 197 registrations in 789.11
seconds. Each test command matched the generated Windows inventory
after accounting for hidden launchers and the test client preload.
The timeouts were unchanged. All 7,765 recorded paths and hashes
matched before and after. Inventory SHA-256
`38760df1e61b86f24372ffc9191715bfd17b8352763ff977e7744ec088862ca5`.
The separate editor and browser results above predate the final native
changes. They are not part of that count.

The package uses xlang3 `f9c86f710cabf0279a617590ea12644af128a5c1`.
The native generation verifier accepted the manifest. Checks covered all
1,734 listed files, 31 SDK inputs, four Visual C++ redistributables,
32 x64 import tables and ten embedded icon sizes. Packaged xlang3 passed
18 workspace and seven storage cases. A read-only CLI fixture and the
live server each loaded the five DLLs from beside their own executable.

| Artifact | SHA-256 |
| --- | --- |
| Release executable | `b4e1c7cfae42e73c7514a782c7ed565e0d3048260b065b0d77bde798ccf3290d` |
| Manifest | `278023f4c0ac616bf63700e5d311463bb28827f2a801f0b7fa66695e3c8118dd` |

The portable server started from the existing landing workspace.
Its running image matched the release hash. The local Web UI returned
HTTP 200. A second launch without arguments exited successfully and
left the same PID and IPC generation ready. Windows reported one tray
window and one Shell icon for that PID. No service was installed.

The [platform acceptance record](single-server-acceptance-windows-20261231.md)
lists outstanding service and second-login checks. The Linux and macOS
runs remain separate. The local build used the SDK above. The GitHub
workflow still pins an older SDK that lacks the IPC deadline header.
Publishing the workflow update requires GitHub workflow write access.

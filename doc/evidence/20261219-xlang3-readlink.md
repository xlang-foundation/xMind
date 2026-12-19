# xlang3 readlink diagnosis and repair in Edge

Used the [existing Release build and full-suite baseline](20261219-xlang3-ctest.md)
at revision `a69399c860affb65a04b7ae959df39b0316957a0` with three prior
tracked edits. Same arm64 Mac, external headless Edge 159.0.4402.72,
Default access, CantorServe gpt-oss-120b-4080x2, xlang3 workspace.
Test 34 failed before reaching any readlink assertions. Original
tests/cli/test_readlink.py SHA-256
`9fde483c2875335596886f5b8d4fed1fc3fb619542da828a676c77f3b1792d58`.

## Initial diagnosis and denied edit

Session `d630b380299db253f36194cfecda59d9`, xmind SHA-256
`3cfc9e54873d70a6f0f66a857f6605573fea2c7dd004455b486fdce06701610f`.

> Read tests/cli/test_readlink.py and diagnose why xlang3_os_readlink fails under the xlang3 test driver with RuntimeError: process argument must be str or bytes. Suggest the smallest portable fix without weakening the test. Do not edit files or run commands.

Run `aa2c5fca8ef1460884a25b21a3f692b2` read all 38 lines. It attributed
the failure to sys.argv[1] being a Path. Independent execution under
the SDK xlang3 driver showed that argv entry was a string. With the
same executable and argument list, changing only cwd reproduced the
error with a PosixPath and succeeded with its string form. The native
driver uses text_arg on the working directory. The following probe
runs from the benchmark root with SDK set to the driver executable
and XLANG3_PYTHON_LIB set to its lib/python3.14 directory.

```sh
"$SDK" -c 'import pathlib, subprocess, sys
print(type(sys.argv[1]).__name__)
p=pathlib.Path.cwd()
for wd in (p,str(p)):
 try:
  r=subprocess.run([sys.argv[1],"--version"],cwd=wd,capture_output=True,text=True,timeout=10)
  print(type(wd).__name__,r.returncode,r.stdout.strip())
 except Exception as e:
  print(type(wd).__name__,type(e).__name__,str(e))' "$PWD/build/xlang3"
```

> I checked the driver. sys.argv[1] is already a string. Passing a Path as cwd reproduced the error and a string worked. Apply the smallest portable fix to tests/cli/test_readlink.py. Keep all assertions intact, then run only xlang3_os_readlink with CTest in build and report the result.

Run `e4494e8dc65944c39ad4fdb1ff7e685b` still proposed wrapping sys.argv[1].
The observer rejected the mismatch before approval. Denied operation
`771d4ad23a7f4d835e2c10aa9a4b77db` in Edge. The turn ended cancelled
and the original test remained byte-identical. Input/output/cached
tokens and model duration were 2,617/426/0 in 130,290 ms and
3,226/72/0 in 61,484 ms respectively.

## Revised diagnostic guidance

The CantorServe projection for read-only source diagnosis now asks for
positional and named arguments to be traced to their assignments, evidence
for type claims and a one-variable check when uncertain. The new test
checks the guidance outside untrusted source in both stream and fallback
projections. The isolated native suite passed 60/60 in 36.09 s via
`ctest --test-dir "$build" --output-on-failure -j4`. xmind SHA-256
`da0c4b7bf57d5e19d2772e1452ad21cbcf89ebbcb6cde7340031049bc5e83ce8`.

After an idle restart, created session `7dc7455be8a9659eeed4fce14d94a429`
via /new in Edge. Sent the identical initial diagnosis request.
Run `39d7db8bda5c435db3435c307bee565f` read the correct file, then searched
src for the CTest registration name and found no matches. The registration
is in root CMakeLists.txt. The stream and JSON retry both returned empty
content. The run failed with provider_incomplete_action. Usage was
1,406/191/0, 1,442/43/0 and 1,395/44/0. This does not establish an
unassisted diagnosis. Both diagnosis turns had a 600 s budget, 480 s
stream deadline, 300 s first output and 60 s idle limit.

## Assisted repair

> The driver rejects a Path as the subprocess working directory. Pass that working directory as a string instead. Apply the smallest portable fix to tests/cli/test_readlink.py. Keep all assertions intact, then run only xlang3_os_readlink with CTest in build and report the result.

Run `63a1612961cf44f396071479960d5318` failed after an empty stream
and invalid fallback action. No proposal reached approval. Usage was
1,815/38/0 and 583/34/0 with a 1,800 s turn budget. Split the request
into two ordinary turns in the same session, each with a 600 s budget.

> Read tests/cli/test_readlink.py and fix the subprocess working directory type. Convert cwd to a string and leave everything else unchanged. Do not run commands.

Run `e5a0fabfd0e04adbadc096a0b1a51979` read the file and proposed
operation `42219b313c2fe8fea6e2e3cb8b3bbd6a`. The observer checked the path,
original bytes and entire proposed replacement before clicking Allow edit.
Only line 35 changed from `cwd=root` to `cwd=str(root)`. The file SHA-256
became `67f0842a54dac35f12a56daf0510feb746e385c477a0723f129d5159dd324ace`.
The original three tracked diffs were byte-identical after the edit.
The completed reply correctly described the change after reload.
Requests used 1,758/91/0 in 46,124 ms and 1,969/73/0 in 43,568 ms.

> Now run just the xlang3_os_readlink test with CTest in build. Report the result and exit code. Do not edit files or retry.

Run `4c637bf5fa15465497bd2726a6c07c5f` proposed operation
`14da3466593f800371e76a0c8a6e48c9`. Reviewed and approved
`ctest -R xlang3_os_readlink --output-on-failure --test-dir build`.
It exited 8 in 562 ms and the reply correctly reported a failure.
Requests used 1,832/117/0 in 49,732 ms and 2,646/88/0 in 55,335 ms.
The [inventory checker](../../Tools/check-xlang3-ctest.mjs) with selection
34,34 independently found one failure in the saved log (SHA-256
`0d715abe0e7e2c61f9e249d22c758ed3de42ad4bea3c12c9e0d5f4b8dd1b1417`).
This time the child ran and failed its first assertion on the relative
target of link.

## Independent fixture check

Created uniquely named links in the benchmark with a relative target
of regular, inspected them with macOS readlink and build/xlang3, then
removed those links. SDK and build xlang3 os.symlink both stored an
absolute path. System ln -s stored the literal relative target and
both readers returned regular. In src/runtime/vfs.cpp, Vfs::create_link
passes the resolved target to the filesystem. The bundled SDK driver
is external to this project. Using the system utility for fixture setup
isolates the readlink behavior on this non-Windows CTest path.
The xlang3 symlink creation defect remains open.

> Read tests/cli/test_readlink.py. The SDK driver turns relative symlink targets into absolute paths. For this POSIX-only readlink test, use subprocess.run with ln -s and check=True to create both fixtures with their original relative targets. Use string paths. Preserve all assertions and change nothing else. Do not run commands.

Run `70febdbaabd84c90a4e95ec5b878492c` proposed replacement
`8cf589cc0ab48f1635d46bb1c180aa08`. The first observer stopped
for review. After comparing the complete diff, reopened the same proposal
in Edge, checked both file versions and approved exactly the two fixture
lines. The resulting file SHA-256 was
`13465b12341f97fa68022159b69360281a06c692db3162b581b41ff83bae83c3`.
Both link commands use separate arguments, check=True and cwd=str(root).
Every assertion and original link target is unchanged. The tracked-file
digest is now `b4d7723007fe20923b953c8470cb340f7798beab6c260a4d213596b61f332ff3`.
Usage was 2,821/302/0 in 99,512 ms and 3,183/199/0 in 84,938 ms.

> After the fixture change, run just the xlang3_os_readlink test with CTest in build. Report the result and exit code. Do not edit files or retry.

Run `4c26d734d22445908d84b06167dcf045` used the same CTest arguments
as before. Approved operation `4063a8765279f6daaafbd48b8fedc02b` once.
The command exited 0 in 422 ms. Test 34 passed in 0.13 s.
Independent verification returned 0 with one pass and no failures.
The saved LastTest.log SHA-256 was
`03590f32b6f1b48d5fd5c2dd4c543647cd6302092139c85de63413b4dc0f59f4`.
Use the same D and SDK variables as in the full-suite receipt.

```sh
node Tools/check-xlang3-ctest.mjs "$D/ctest64baseline.json" "$D/ctest546built.json" \
  "$D/vue-benchmark/xlang3/build" "$SDK" "$D/suite566.log" 34,34
```

Only the readlink test was rerun. Neither change repairs the xlang3
runtime itself. This is an assisted POSIX fixture repair. The original
full suite still records 42 passes and 20 failures.

The final two turns each had a 600 s budget. The retest requests used
2,976/57/0 in 53,019 ms and 3,530/64/0 in 62,573 ms. After reload
Edge displayed the correct test name, pass result and exit 0.

## Selecting the source for a combined request

The original combined request in run `63a1612961cf44f396071479960d5318`
had model calls at event sequences 1287 and 1299 with no file read.
The native source-selection regression reproduced the missing target
using the same prompt. The updated helper selects a workspace read for
a direct “apply a fix to” or “apply a change to” instruction after a
short description. It reuses the existing file validation and grants
no edit or execution permissions. Tests cover a quoted file with spaces,
multiple targets, traversal, examples, questions and read restrictions.
The isolated native suite passed 60/60 in 35.60 s.

After checking that both workspaces were idle, restarted the local service
using xmind SHA-256 `fff20790d99043b7165a8698f96b1e23328e3141ec58c2fc512a96d0171d5311`.
Reopened the same session in external Edge with Default access.

> Both ln subprocesses can hang. Apply a small fix to tests/cli/test_readlink.py. Give both ln calls a 30 second timeout. Keep all assertions intact, then run only xlang3_os_readlink with CTest in build and report the result.

Run `bd060f7f141846c1be01816e252b1d7e` recorded a read of all 38 lines at
sequence 1719. The content hash matched the fixture edit above.
The first model call started at sequence 1721. This was a new request,
not a replay of the original repair. The turn budget was 1,800 s with
a 480 s stream deadline, 300 s to first output and 60 s idle limit.

In the same turn, approved edit `a255873e245d6ce053ea1c4126f8a421`
after comparing the full diff. Only the two ln calls gained
`timeout=30`. The new file SHA-256 was
`501d06bb8cc09323631713bee15b3e255bb622b9d27c4984eef115596f93c005`.
The three prior tracked edits matched the saved diff byte for byte.

Approved command `af36fdc9f5fa81339520f68919857a6f` in Edge.
`ctest -R xlang3_os_readlink --output-on-failure --test-dir build`
exited 0 in 1,373 ms. The independent checker verified case 34 alone
passed using the saved LastTest.log, SHA-256
`95924b4917f0f47d76a23de099ea4e11e0458480902eaef383370d6af0b7f729`.

```sh
node Tools/check-xlang3-ctest.mjs "$d/ctest64baseline.json" "$d/ctest546built.json" "$w/xlang3/build" "$sdk/xlang3" "$d/suite569.log" 34,34
```

| Request | Input | Output | Cached | First token ms | Elapsed ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Edit | 4,263 | 202 | 0 | 64,792 | 102,055 |
| Test | 4,843 | 43 | 0 | 69,507 | 73,703 |
| Report | 3,892 | 95 | 0 | 60,575 | 74,907 |

After reload, Edge showed the completed turn and correct result including
exit 0. This verifies a scoped follow-up with approvals. The earlier repair
needed guidance and the full suite remains unverified after these edits.

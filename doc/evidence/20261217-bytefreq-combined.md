# Single-request boundary test in Edge on macOS

This follows the [denial and recovery trial](20261217-edge-edit-recovery.md).
Use the same Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44,
with the revised source and binary recorded there. The Mac build is from
986a9021. macOS 26.7.3 arm64, Apple Clang 21.0.0 and Node 26.12.0.
The SHA-256 values for the runtime and the main dependencies were

| Component | SHA-256 |
| --- | --- |
| xmind | 1d4f282e71ab8c2e5340b5363f65e7f39c4f66f4ce5e49da4802c08fd9fe9ac8 |
| chat.js | d8ae462cda3239e174c9acf132f721acdb27df5340e62bb77827fb5840bb1ffc |
| libxlang3_runtime.dylib | 55593c5ed4a7ae7f91fa2907ec294ea1777d32530540b68996f49672160516d0 |
| xlang_sqlite3.x3pkg.dylib | ba90ce5eb618227f3edf072584e369e3835f99c50faaf7e8df19c3c6121f38d1 |

Save the original bytefreq.cpp and bytefreq outside the workspace.
Start a fresh conversation in external Edge with Default permissions,
CantorServe gpt-oss-120b-4080x2, saved profile revision 10. Session
`e0cf4965fc30375c370c69a04bf837e3`, run `fac3f9fc8baa4b00be65ff32e53b1fa9`.
The run budget was 600 s. Initial streaming limits were 300 s to first
output, 60 s idle and 480 s overall.

> Change bytefreq.cpp to add a self-test for repeated 00 and FF bytes in mixed case. Keep the existing tests and output. Rebuild bytefreq and run the self-tests. Report the output and exit status.

Event 109137 read the original source before model dispatch. The first
response was rejected as edit_multiple at 109160. No operation was
created from that response. Event 109162 requested one correction.

## Independent mutation check

Use the following for each reviewed source. Set srcfile to the source,
out to a fresh scratch executable path outside the workspace and
expected to 0 for the baseline or 79 for a test that catches the fault.
The in-memory copy undercounts FF only when both boundaries repeat.
The assertion wrapper uses a distinct exit to avoid a crash report.
The baseline printed PASS and exited 0 despite the injected fault.

```sh
set -eu;node - "$srcfile" "$out" "$expected" <<'NODE'
const {readFileSync,existsSync}=require('node:fs'), {spawnSync}=require('node:child_process'),assert=require('node:assert/strict')
const [file,out,expected]=process.argv.slice(2)
assert(!existsSync(out))
const s=readFileSync(file,'utf8')
assert.equal(s.split('return counts;').length,2)
const input=s.replace('return counts;', 'if(counts[0]>1 && counts[255]>1) --counts[255];\n    return counts;')
  .replace('static bool run_self_tests()', '#undef assert\n#define assert(x) do { if(!(x)) std::exit(79); } while(false)\nstatic bool run_self_tests()')
assert(input.includes('#undef assert'))
const c=spawnSync('clang++',['-std=c++17','-Wall','-Wextra','-Werror','-pedantic','-x','c++','-','-o',out],{input,encoding:'utf8',timeout:15000})
assert.equal(c.status,0,c.stderr)
const r=spawnSync(out,['--test'],{encoding:'utf8',timeout:3000})
console.log({status:r.status,stdout:r.stdout,stderr:r.stderr})
assert.deepEqual([r.status,r.stdout,r.stderr],[Number(expected),Number(expected)?'':'PASS\n',''])
NODE
```

The revised suite exited 79 with the fault. The only change was this
insertion before the invalid-input checks at line 104.

```cpp
    // Test: repeated 00 and FF bytes in mixed case.
    test({"00", "ff", "00", "FF"}, "00=2 FF=2\n");
```

## Observed operations

Each of the following had a separate approval in Edge. No other edit
or command was approved in this run.

| Operation | Action | Result |
|---|---|---|
| 25a5061779aaffbe8bc16637b5880e18 | Insert the two lines shown above | File saved once |
| 1e80fa8ddf91cc48f6ab428cfa7c21fd | `/usr/bin/g++ -std=c++17 bytefreq.cpp -o bytefreq` | Exit 0 |
| 29cca4c2a47f8ff24bb665b258832212 | `./bytefreq --test` | Exit 0, PASS followed by LF, empty stderr |

The source SHA-256 was
`705f52a68d77cc151f952b4395b81e85bdf350fd4b06364a11543e9cced13b05`.
The executable SHA-256 was
`15c7410f960171150a6dc6cf6d52bd2b8347008d3a093fee018782aa658ec151`.
With w set to the benchmark directory and exe a fresh scratch path,
run these from xMind. Both binaries passed 39 valid, 40 invalid and
eight flag cases. Each printed PASS followed by LF on --test and
00=2 FF=2 followed by LF on the boundary input.

```sh
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic "$w/bytefreq.cpp" -o "$exe"
for program in "$exe" "$w/bytefreq"; do
  node doc/evidence/20261217-bytefreq-check.mjs "$program"
  node doc/evidence/20261217-bytefreq-flags.mjs "$program"
  "$program" --test
  "$program" 00 ff 00 FF
done
```

## Run reconciliation

The session contained one user message and one completed run. There
was one successful replacement and two successful process operations.
The final answer reported PASS and exit 0. The baseline and final
tracked diff hashes matched, as did porcelain status excluding the two
bytefreq paths. No manual benchmark changes or follow-up hints were used.

| Request | Outcome | Input | Output | Cache | Model ms |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Invalid edit, retried | 3073 | 270 | 0 | 82796 |
| 2 | Corrected edit | 3058 | 223 | 0 | 75532 |
| 3 | Compile | 3694 | 40 | 0 | 60155 |
| 4 | Test | 2397 | 32 | 0 | 40477 |
| 5 | Report | 2504 | 109 | 0 | 51894 |
| Total | 15400 tokens | 14726 | 674 | 0 | 310854 |

Expand Turn 1 in Metrics and compare with the ordered model.usage
events. Match start and finish events by attempt ID, using elapsed_ms
or the difference in timestamps for request one. The UI showed 5m 10.9s
model time and 5m 24.2s total, consistent with 324177 ms from run start
to terminal status. The first model attempt did not produce a usable
edit and still counted toward the total.

This verifies one combined edit, build and test on an existing program.
The full C++ qualification also requires generating a project from
scratch, subsequent repairs and repeated passes on packaged builds.

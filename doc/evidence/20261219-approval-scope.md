# Web UI and editor approval checks

On macOS 26.7.3 arm64 the original browser and editor controllers each
restored an expired request after switching runs and receiving a stale
permission list. Both accepted a changed operation resource list. A
fifth test found the browser displayed pending rows from a mixed
workspace response. All five failed before the fix.

The shared approval code checks the selected workspace and duplicate
pending identities before indexing a batch. It preserves completed
history. Both clients reread operation resources, and saving a grant
also requires a fresh matching session grant ID, action and resource.
The tests cover a revoked grant and duplicate requests too.

With the existing web assets and native HTTP test host configured, run

```sh
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
node --test --test-reporter=tap extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

All 1,193 passed in 20.64 seconds. An initial run without the Mac test
environment had 109 failures including missing default browser assets.
Editor coverage here uses a test host, not an installed extension.

## External Edge

The existing local service restarted while idle with the isolated
[CLI build](20261219-cli-approval.md). Its served assets matched the
checkout. SHA-256 for browser.js was
`04e9803be200dde46bda872ec239044cfb67317d62cff7be76fd82f519247917`
and for client.js was
`48f08fa08ff1cd35c330ac79a52d5b966e7b344fac821d6c08ccb229f29f0a13`.

Microsoft Edge 159.0.4402.72, Default access, vue-benchmark, CantorServe.
The automation used the real UI in a headless Edge process on this Mac.
It opened a new session and sent the following request once.

> Create a single file parity_check.cpp containing a C++17 function for even bit parity of an unsigned integer and a main with three assertions. Just propose the file, no commands.

Run `cc0fb8d858114aecaf0d80e463620299` reported 1,004 input and 300
output tokens with zero cached tokens but no usable content on the
stream. xMind retried in JSON mode. The original 105-second test
observation window ended. The test followed the existing run ID.

The retry returned a C++ code block in chat (899 input, 469 output, zero
cached). The first and second requests took 98,737 and 113,890 ms.
Piping the block into `clang++ -std=c++17 -fsyntax-only -x c++ -` exited
1 with three non-constant expressions in static assertions. The generic
overload also looped on an invariant `sizeof(T) > 1` condition. The
operator never executed this version.

The second request in session `58a0bca4d1bd057cd83aaf8c64b52eea` was

> Now write that code to parity_check.cpp in the project root. Do not run any commands.

Run `8bce12ee4a24402dbbdba826f7764d67` used 1,468 input, 539 output and
zero cached tokens over 159,149 ms. Its proposed file retained both
defects. The following steps reproduced a decision race on the real API.

1. Open that session in two tabs and reveal the approval for
   `aa817a51f1720dfee3fbf2bb5643f0e2` in each.
2. In the first tab, pause the operation detail GET before it reaches the
   server using a Playwright route. Click Deny and wait for that GET.
3. Click Deny in the other tab. Wait for the persisted operation to become
   denied, then continue the original GET without modifying its response.
4. Count decision POSTs containing the operation ID in both tabs. The
   second tab sent exactly one. The first sent none. The run was cancelled,
   the file remained absent and a reload showed no pending approval.

The benchmark was an existing working tree at
`50aaa3c75d4caed0a73b85e870ed907a76f9ec44`, with previous changes retained.

## Corrected C++ file

The third request was

> The last version fails to compile because even_parity is not constexpr, and the template loop can hang. Create a corrected parity_check.cpp now. Keep just one constexpr bool even_parity(unsigned x) function and a main with three static_assert tests, including the highest bit. No commands.

Run `3280bbd231f348738f2b477092d33c4b` proposed creation through
operation `dd32657600512713310b245d5d59a648`. After inspecting the source
and reopening the session in Edge, the operator approved exactly once.
The saved file SHA-256 matched the proposal
`307e23fc0bf99df7274185e1f464e1a2113d08940c99762196eb6fcbe687f4cd`.

Independent checks from the benchmark root used Apple clang 21.0.0.
Both builds and executables exited zero. The independent program
checked 165,601 inputs, including all 16-bit values, each one-bit
value, its complement and 100,000 reproducible pseudorandom values.

```sh
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic parity_check.cpp -o "$d/parity515"
"$d/parity515"
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic -x c++ -o "$d/oracle515" - <<'CPP'
#define main generated_test_main
#include "parity_check.cpp"
#undef main
#include <bitset>
#include <random>
#include <limits>
#include <iostream>
int main(){
 std::size_t count=0;
 auto verify=[&](unsigned x){
   const auto expected=(std::bitset<std::numeric_limits<unsigned>::digits>(x).count()%2)==0;
   if(even_parity(x)!=expected)std::exit(1);
   ++count;
 };
 verify(~0u);
 for(unsigned i=0;i<=65535;++i)verify(i);
 for(unsigned k=0;k<std::numeric_limits<unsigned>::digits;++k){verify(1u<<k);verify(~(1u<<k));}
 std::mt19937 rng(515);
 for(unsigned i=0;i<100000;++i)verify(rng());
 std::cout<<count<<" independent checks passed\n";
}
CPP
"$d/oracle515"
```

The repair used 1,600 / 331 and 1,947 / 74 input / output tokens with
zero cached. The two calls took 96,315 and 57,645 ms. The next turn was

> Compile parity_check.cpp with g++ -std=c++17 -Wall -Wextra -o parity_check parity_check.cpp and run ./parity_check. Tell me both exit codes. Leave the source unchanged.

Run `0f83792a77df40bf8356db981b60ca6c` compiled with exactly the
requested arguments. Operation `487196737307bb6b4e141f3920d8dda1`
exited 0 with the process tree retired. An empty model response led
to a JSON retry. The proposed executable was correct but the model
also supplied `./parity_check` as an argument. The operator denied
operation `d5f3f98cc3fe3238f964ee6f9d90768b` in Edge. The run was
cancelled, so there is no execution receipt for this attempt.

## Retest of the exact invocation

Before the fix the native POSIX command contract failed with
`extra argument reached command approval`. For an unambiguous single
literal `run ./program` at the end of a sentence or instruction, xMind
now rejects unexpected arguments before approval and asks for an empty
array. The guard never executes a corrected command on the model's
behalf. Explicit arguments, distinct case-sensitive names and multiple
invocations were checked separately. This narrow check does not parse
arbitrary shell syntax.

The isolated binary SHA-256 was
`0e40552d8f9f0dfa10d99b8bc3499ac32b78dc3ad66a56360de809a6e34e2e30`,
with chat.js
`59f7918cefec1755c0a0498e34ab332ee67fe218af91363f19a53bce06194a6b`.
The native suite passed 58/58 in 96.23 s and the UI suite passed
1,193/1,193 in 20.65 s. After an idle restart, Edge selected the
same session, verified the earlier cancelled run and sent the same
compile-and-run request. Both operations required separate approvals.

| Operation | Executable | Literal arguments | Exit | Elapsed |
| --- | --- | --- | --- | --- |
| `f478edb894c38d83d17f584ae3599766` | `/usr/bin/g++` | `["-std=c++17","-Wall","-Wextra","-o","parity_check","parity_check.cpp"]` | 0 | 114 ms |
| `b27b113f87aecb7ec7ccef68f0b4a7e9` | workspace `parity_check` | `[]` | 0 | 309 ms |

Both recorded normal termination and retired process trees. The source
digest was unchanged. The model proposed the correct argument array on
its JSON retry. The extra-argument rejection was exercised in the native
contract. The live retest did not trigger that rejection.

Run `e4244f29fc2d47f4ba846b63f42d1021` completed. After reload and in
a fresh Edge process the answer reported compilation exit 0 and execution
exit 0, matching SQLite. Input/output per request was 2,896/46,
3,044/39 (empty), 2,958/53 and 3,181/31, all with zero cached input.
The compiler did not run twice during recovery. This assisted example
does not count as an unassisted qualification pass.

## Streamed proposal after compilation

Before the next change the two runs above both returned empty streamed
replies immediately after a clean compile. The stored diagnostic for the
last run recorded an empty content field and neither auxiliary output
nor a separate message. An empty stream is insufficient to establish
where in the upstream stack the content disappeared.

The native request test first failed for a literal local program with no
arguments. The formatter recognized a request to run tests but missed
a request to run a specific program. The new handling shares the CLI
argument guard's case-sensitive path recognition and requires a paired,
successful, silent compiler result for the named input and matching
`-o` output. It requests one program token from the model. It cannot
create an operation on its own. Both streaming and JSON fixtures check
false matches, changed tool IDs, diagnostics, failed builds, multiple
outputs and explicit flags.

The Mac build `568921c452a19e65e45fc6b90abdb6ef94e85e2c624fb1ee92807db8fbaa9693`
passed 58/58 native tests in 96.59 seconds. After restarting the idle
service, Edge repeated the same compile-and-run prompt under Default
access. Run `63b6d0bf72cc4ec4ac6e695feb12ad93` recorded the same
two executable paths and argument arrays as the previous table.
Operation `656e5783271fd8ada6941829627b47a9` compiled in 80 ms and
`06e66e18b8b63a9037e6214dd6e33372` ran in 265 ms. Both exited 0
with their process trees retired. The first request used 3,239 input
and 46 output tokens in 54,530 ms. The next request streamed the
correct proposal with 2,311 input and 23 output tokens in 38,878 ms
without a retry. A single live pass does not establish a failure rate.

The third request took 62,472 ms with 3,549 input and 51 output tokens.
All three calls reported zero cache hits. No empty response or retry
was recorded. Edge showed completed after reload, the saved answer
reported both exits correctly and the source hash was unchanged.

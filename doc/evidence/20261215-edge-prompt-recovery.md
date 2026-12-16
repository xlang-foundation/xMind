# Recover a coding turn in Edge · 15 December 2026

On this Mac, open the local xMind UI in external Edge, use Default permissions and CantorServe `gpt-oss-120b-4080x2`. Use the existing Vue benchmark workspace with the interval exercise. Session `3d0573ef8d9175829290c10f45999d73` contains the attempts below. Reproduce in order, preserving the failed turns.

## Recover the timed-out command and queue an edit

Use Edit prompt on `b74d74a4710b44d88fb939bab3496a2c`, verify the text and send once.

> Run make -f intervals.mk check once. Report just the test count and exit status from this run. Do not edit source files.

While waiting for the first token, queue the following once and reload Edge.

> Strengthen the first example in intervals.mk so make check fails if the demo prints anything other than the expected union length. Change only that recipe, then rerun make -f intervals.mk check and report what you verified.

Edge restored the running turn and one queued message, `inbox_4ea3a09be365493db4818dafdca72284`. After reviewing and approving only the make command, run `191b1f6b69124b96b28b2ac9cee671fc` executed it once. The process returned 0 in 1,388 ms. Edge reported 1,006 checks and exit 0. The two requests used 4,275 + 4,770 input tokens and 50 + 64 output tokens, with zero cached. The displayed total was 9,159 tokens over 2m 45.6s. Independent checks of the binaries reproduced the count, output 8 and passed 10 valid and 18 invalid cases.

The first turn ended at event 44117. The queued turn `d83c2807e0114d27e0746e5608273a72` began at 44118. Both the stream and document retry returned HTTP 200 with 4,367 input and 42 output tokens each, zero cached and no usable action. It failed at 44136 without executing a tool. The provider's reason for returning empty content is unknown.

## Repeat the failed request after the source selection fix

The original request failed the new assertion in `native_requested_source_contract` (local log `refactor-482.log`). With “strengthen” and “improve” using the existing bounded target parser, all seven selected native tests and the application CLI contract passed (`refactor-483.log`). The replacement binary had SHA-256 `d7350efb6a19d90e9b2c7076ba6524e0478b71eaacc5d960df3e37af6c1c37c0`.

After restart, Edit prompt restored the identical text. Send created `2e11b0c896f44c24b1bf7ec34d126551`. Events 44155–44156 show a read of `intervals.mk` before the first model request. The original makefile had SHA-256 `0ccce5eeb0f227d4406ce77e418a70cd7d9f33e573c81de980deadcf2b0fd1ec`.

This time xMind proposed a one-line replacement ending with `grep -q '^8$$'`. Run the proposed recipe in isolation via `make -s -f - check` with the demo replaced in memory by a printf emitting each sample. The proposal rejected 9, 18 and empty output but returned success for both `8\n` and `8\nextra\n`. Deny in Edge recorded operation.denied at 44227 and run.cancelled at 44230. No file was changed.

## Give the counterexample in the same session

> Edit intervals.mk again. I declined the grep proposal because it accepts 8 followed by an extra line. Change only the first demo recipe to require the entire output to equal 8 and the demo to exit successfully. Capture stdout in a shell variable and compare it as a string. Then run make -f intervals.mk check and report the result.

Edge started run `44b945e5b83f4a909a6d048035f23b5a` and the read finished at 44234.

The replacement affected only line 4. After verifying the proposed recipe with the following probe, approve that edit only. The applied makefile had SHA-256 `d0f43ea2889ab2a1c1f4a96fb643906bda8adc4535ef7813383d353f0db0c0b5`. From the benchmark directory run this against the reviewed file. It supplies the isolated recipe on stdin without changing the benchmark.

```python
import subprocess
def probe(recipe):
 for data in [r'8\n',r'9\n',r'8\nextra\n',r'18\n',r'',r'fail']:
  test=recipe.replace('./intervals_demo',("(printf '8\\n'; exit 1)" if data=="fail" else "printf '"+data+"'"))
  p=subprocess.run(['/usr/bin/make','-s','-f','-','check'],input='.PHONY: check\ncheck:\n'+test+'\n',text=True,capture_output=True)
  print(repr(data),p.returncode);assert (p.returncode==0)==(data==r'8\n')
from pathlib import Path
probe(Path("intervals.mk").read_text().splitlines()[3])
```

Only the first case succeeded. The last case emitted the expected number but exited 1. The comparison uses shell command substitution, which discards trailing newlines. It checks the value and exit status, allowing differences in trailing blank lines.

Review the exact argument vector `["/usr/bin/make","-f","intervals.mk","check"]` and benchmark working directory in Edge before approving. Event 44350 recorded exit 0. One replacement and one command succeeded. The previous C++ source, header and test hashes were unchanged. Running `./intervals_test` independently printed `PASS 1006 interval checks`. The demo printed 8 for the first example. From the xMind repository root, check the reviewed binary with the following command. The local build passed 10 valid and 18 invalid cases. For a different build, review the executable and supply its own SHA-256.

```sh
node Tools/check-interval-input.mjs "$PWD/.agentflow/macos-web-capability/vue-benchmark/intervals_demo" 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab
```

Edge reported exit 0 and all checks passed. The expanded rows matched the three model.usage records at 44312, 44341 and 44416.

| Request | Input | Output | Cached | Elapsed |
| --- | ---: | ---: | ---: | ---: |
| Replacement | 4,889 | 242 | 0 | 1m 47.2s |
| Command | 5,155 | 33 | 0 | 1m 21.1s |
| Reply | 5,076 | 115 | 0 | 1m 30.9s |

The full turn ended at event 44421 after 5m 14.0s, including review time. Edge showed 15,120 input, 390 output and 15,510 total tokens. This exercise covers one macOS development build with human feedback. It leaves cross-platform release qualification, provider latency and the underlying empty replies open.

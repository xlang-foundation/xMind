# Rechecking a successful program after a demonstration

The [live ISBN task](20261220-isbn.md) prompted a focused regression check.
After creating a source file and compiling it, the agent ran a no-argument
check, demonstrated an input, then asked to run the same check again.
The previous replay guard remembered only the demonstration.

## Dispatch contract

Run the POSIX commands contract or compile a C++20 driver containing
the following lines with Native/tests, Native/include and Native/third_party
on the include path.

```cpp
#include "example_replay_contract.hpp"
int main(){agentflow::example_replay_contract();}
```

On macOS ARM64 with the original guard at 5d7aff8d, scope1904 aborted
with "example replay: duplicate". After the change, scope1905 exited 0
on macOS ARM64 and inside the ARM64 Linux guest (static musl build).
The same ten scenarios ran on each platform. The standalone test supplies
synthetic tool receipts and counts actual dispatch callbacks and notices.
It verifies the prior operation ID, duplicate escalation, no copied output,
and no new exit claim. A repeat request, batch, missing build, other
program, failed or unconfirmed example, recompile, unrelated task or
intervening read all allow a new dispatch in the tested sequence.

The guard uses English task cues and literal argv. It cannot establish
whether arbitrary programs are stateful. It deliberately limits reuse
to a no-argument check across successful examples of one local program
in the same turn with a file change and a tracked build.

## Edge regression

Use the existing Vue benchmark and Tools/cpp-handoff.mjs via
Tools/check-mac-handoff.mjs cpp and the handoff-cpp mode of
Tools/check-linux-web.zsh. The interval fixture exercises a legitimate
retry after an edit. Model replies are scripted, while the browser,
native command execution and builds are real. The duplicate sequence
itself was tested at the dispatch boundary, separately from Edge.

Edge 159.0.4402.72 passed both runs. Each recorded two completed turns,
13 requests, an expected exit 2 followed by exit 0 after the repair,
file details and activity after reload, and matching journal checks.
The input manifests compared equal before and after each validation.

| Run | Session | Runtime SHA-256 |
| --- | --- | --- |
| macOS ARM64 replay1908, test transport | 90d8321953b73b14ff315e5c9d07d3c8 | debdbad6bdf806051efee0368e7a44460a81f10581f95bf12c0f560db05d2c75 |
| Linux 6.12.115-0-virt ARM64 replay1909 | 8ca19cbd1a9eb384b86cac560fee73d0 | 597e513dfc3be0db8afe9e70540e2b68295c8b8a5309fb35663a0e6c5513f07e |

Mac deployment 1910 used the production transport binary
37506c80a679391f2d2adae63b26b454bac2df35239562f935300e50c8567662.
After idle checks and database backups, both databases retained their
run, operation and session counts. The UI responded on port 56384 and
client.js, browser.js and chat.js matched the deployed files. This is
a startup check. Live provider behavior after the change remains unverified.

# Switching during live Send · R1, R2 and R7

On 2026-12-18 PST the existing Mac benchmark used the two-workspace
[private host](20261218-posix-workspaces.md) on loopback port 56384.
Installed Edge 159.0.4402.55 ran headlessly via playwright-core on macOS
26.7.3 arm64. The Mac screen was locked. Default permissions, CantorServe
gpt-oss-120b-4080x2, streaming, 600 s run, 480 s request, 300 s first
output and 60 s idle. No project writes or approvals were requested.

## Reproduction

1. In xlang3 session 9b20ddee45df5582a0a3d7451eaec340 ask “Check the root
   CMakeLists.txt again. Which languages does the project enable, and does
   it require the selected C++ standard? Give the two exact CMake lines only.”
   The first automation assertion stopped early because the header already
   said Vue while xlang3 was still visible. Reopen the existing turn without
   submitting it again. Switch to Vue session 75d9b2fbd5899b16305877ca161100b1
   and back, then reload. SQLite showed running at each transition. Edge
   returned the two matching lines in 52.97 s. There was one model call.
   No new file read was demonstrated on this turn.
2. Ask “Based on the CMake values we just checked, summarize the minimum
   CMake version, enabled languages and required C++ standard in one sentence.
   No tools or changes.” Before Send, delay one /ui/workspaces/select and
   return a simulated 409. Press Enter during the delay. Verify the composer
   is read-only, the switch is labelled, and no run is admitted. Verify the
   draft returns, then send once. Switch to Vue, type an unsent draft,
   return to xlang3 and reload while running. The answer correctly included
   CMake 3.20, C and C++, and required C++17 in 31.21 s.
3. For the delayed admission test, pause the browser response using Edge
   CDP Fetch at the Response stage for */v1/runs. An earlier attempt using
   a separately fetched request returned HTTP 401 and created no run.
   Ask “Would CMake 3.19 satisfy this project? Answer briefly with the
   minimum version from our conversation. No tools or edits.” Hold the
   genuine 202 until Vue is active. Release it, return to xlang3 and click
   Check run. Before the client fix, the composer did not clear in 12 s.
   SQLite showed the run finished with the correct negative answer.
4. Repeat the rejected switch and delayed admission with “Would CMake 3.21
   pass the minimum version check in this project? State the required
   minimum too. No tools or edits.” After the fix, the 202 was held at
   06:56:47.738 UTC on December 19. Vue was active at 06:56:48.084 and
   xlang3 at 06:56:48.619. Check run cleared the original prompt and
   restored Queue. Reload reconnected at 06:56:49.861. SQLite still
   showed running. Edge recorded one POST throughout.
   The single prompt appeared once after completion. Edge answered yes,
   with the correct minimum of 3.20, in 32.64 s.

## Independent checks

The four additional runs increased the xlang3 count from 3 to 7.
Vue stayed at 2,243. The previous timeout remains recorded. Each new
run completed with one model.usage event. Cached input was explicitly zero.

| Run | Input | Output | Total | UI check |
| --- | ---: | ---: | ---: | --- |
| 1f759750c1734afe95e4250b7bca8461 | 2283 | 101 | 2384 | matched |
| a6d63d68647f4a3a85f0ed59a711a4fc | 961 | 80 | 1041 | matched |
| 25bd675899f64ef39565a2c7dbd981d1 | 1047 | 41 | 1088 | lookup failed before fix, SQLite only |
| 20c26f193bf34c8595bef2911ded74f1 | 1109 | 60 | 1169 | matched after fix |

Checked CMakeLists.txt lines 13–18 at a69399c860affb65a04b7ae959df39b0316957a0.
The tracked diff SHA-256 stayed 94a95cebd2f4a37b78de7f58e7749b13a80bff842c18f8b6dab585b637c402c7.
The code was already modified before this exercise.

With generated assets in XMIND_BROWSER_TEST_ASSETS, Node 26.12.0 passed
747 tests with zero failures. The regression cases failed before their fixes.

```sh
node --test views/browser/tests/{classic-script,connection,controller,layout,responsive-layout,stream-deadline}.test.cjs extensions/vscode/tests/{client,renderer}.test.js
sqlite3 -readonly "$DB" "select run_id,payload from events where kind='model.usage' order by seq desc limit 4;"
git -C "$XLANG3" diff HEAD | shasum -a 256
```

Final delayed response test SHA-256 values

- Native e74439d8b266c588d158ad182fa54ebd70fd933b6d783cc65b244ff5f8f5fe09
- client.js 253eeaec3f2ac93be80f16558e016b5094041eb468cda8ffe4cb51ba3e950cb5
- browser.js de27e3af40771d6b1588df347e9878eb1eeab3e3db3b3cc332c1b1cd802bcbe9
- layout.js 06b530fffe88df83591420a7b07c8a5836eeab7aed47883488e9e50816c6d2db
- chat.js c6e243aca4802bc649d1db3a8aaf3a285356f3661b405801cf7a1811db8fa0ea

This covers direct Send in an existing conversation. Live delayed queue
acknowledgements, desktop interaction and packaged cross-platform runs
remain separate checks.

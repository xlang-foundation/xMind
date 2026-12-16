# Network activity during a quiet call on macOS

Use the [Vue conversation and previous getter question](20261216-path-first-declaration.md). With CantorServe gpt-oss-120b-4080x2 revision 10 and default permissions, send the following in external Edge.

> What happens when I pass a plain number like 42 to that same function? Check the implementation in packages/reactivity/src/ref.ts and explain briefly. Read only.

Run b82077ae3b1b4cdfa55db40297def454 displayed the first body sample after 11 seconds. At 16 seconds the progress clock was quiet for 15 seconds and provider data was 5 seconds old. Reloading the active tab restored the same run and clocks at 22 seconds, with 21 seconds since visible progress and 11 seconds since sampled data. At 61 seconds the view showed a quiet minute and fresh provider traffic. No token was claimed. The journal has five timestamp and attempt pairs for the stream. Sampling is triggered by successful body reads, at most once per ten seconds, and suppressed by ordinary model events. It carries no response content.

Request one recorded 3,925 input and 40 output tokens. The complete document retry reset the sample clock and showed the 180-second network idle limit after the stream's 60-second limit. Both requests retained the 300-second call and 600-second run bounds. Request two recorded 3,926 input and 40 output tokens. Both had zero cache and empty content. The run failed without a tool call. The tracked workspace diff, status, ref.ts and checked deployment hashes matched before and after.

Grouped-956 passed 11 native checks in 42.83s including native body delivery and deterministic sampling. Model-956 passed the isolation and restart test. Session-views-957 passed 710 checks using node --test --test-concurrency=2 with the browser controller and layout suites plus the VS Code provider profile controller, extension host, session model, client and renderer suites. Input inventories matched. Deploy-958 installed the local build 059fe1a34c03454219389b9e9cb9bf768b2bf530494665ec3390242e7ca6a113 including existing changes. Only POSIX native Chat uses the new callback. Windows network observation and live VS Code remain unverified.

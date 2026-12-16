# Mac live restart and Edge follow-up

On 2026-12-16 the installed Mac runtime at revision `5283ac38` used CantorServe in the existing Vue benchmark. The installed executable SHA-256 was `712f44ca46ad81a8b31db48a193f9eee341ff06bfb15a371de980963460bf3d9`. This exercises the [restart scenario](../coding-agent-product-readiness.md) with a live provider after the [offline replay](20261216-application-unfinished-reply.md).

## Reproduce on an idle test backend

1. Select the benchmark session in Edge. Stop its managed preview and check for unrelated runs, queued inputs, child processes and approvals before interrupting anything.
2. From a separate parent using `Tools/application-store-v1.mjs`, start a fresh request with diagnostics and a durable SQLite store. Ask for ten C++ CSV parser test examples without tools. Confirm Edge selects the same running turn.
3. Count committed `model.text` events in the parent. At ten, verify this is the only active run and there are no operations. Restart the dedicated backend and detach the observer. Open the same store in another process and call `resume` with the new connection and original request ID.
4. Compare the committed text with **Unfinished reply** in Edge. Reopen the terminal record offline and read it again with no connection. Send a different question in Edge.

## Observed

Run `app_9d5bce93d114e75fea611a8f3e3ff49eef9b0ba9b587e688396b9ac4586d281b` showed five provider traffic updates. The tenth fragment was durable at sequence 69438. Reconnection appended fragment 69439, the interruption at 69440 and the terminal failure at 69441. Both final events recorded `server_restart`. Attempt `dab3991c7eb8e8ce5844f4d577510002` had `was_started=true`. One model call started and zero operations ran.

The host returned code 1 and retained unknown input, output, cache and total counts. Edge displayed the literal characters `**How to test a C++ CSV parser –` with an incomplete text warning. The host preview matched all eleven fragments including the trailing space. A separate read-only process returned the same terminal cursor without credentials. Event sequences were unique and the store checksum stayed unchanged.

Edge follow-up `36e73016e13645d693d8dc0fdc8b20c9` asked for the field count in `7,"red, green",blue` and a one-sentence explanation. xMind answered “The row contains **3 fields**.” The count was correct. The explanation was missing. The original interrupted turn remained failed. This new turn completed with one request, 14 provider traffic samples, zero operations, 3,074 input, 35 output, 0 cached and 3,109 total tokens in 2m 39.4s.

## Progress display

The first follow-up showed “No update” inline while Activity was reporting provider traffic. The shared renderer now distinguishes the age of the last reply update from the age of the latest provider sample. Traffic alone never advances the reply timer. The selected 710 browser and VS Code tests passed with unchanged inputs. The Mac service loaded the updated chat asset after the run finished. The managed cinema preview was restored and its HTTP body matched the existing index file.

Reloading Edge retained the completed turn and metrics. On a new question about why that comma stays inside one field, run `267ea75398f54aeb93f0179ef73fe15d` showed “Elapsed 16s · No reply update for 15s · Provider data received 5s ago” in chat. Activity retained separate update and model clocks.

The final answer correctly explained that commas inside quoted fields are literal characters. Edge reported one request, 3,127 input, 42 output, 0 cached and 3,169 total tokens in 50.79s. The original benchmark diff and status, reference file, executable, browser controller, client, host modules and watch schema matched their pre-test fingerprint. This check covers the Mac runtime and Edge. VS Code was tested through automated checks only.

# Empty GPT-OSS chat responses on Shawn-Srv-001

UI run ef42c57b798c49b2af1980133dfb4ab5 on December 25, 2026 UTC. CantorServe's managed inference receipts matched the time window and the complete xMind totals of 17,229 prompt and 413 sampled tokens. The gateway and inference IDs differ. The match uses timestamps and token accounting. No message text or generated token IDs are included here.

| Request | UTC | Receipt prefix | Input | Sampled | Commentary | Final | Message characters |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 06:25:47 | da61aca | 520 | 42 | 0 | 6 | 22 |
| 2 | 06:26:15 | aa2b807 | 1407 | 27 | 0 | 6 | 22 |
| 3 | 06:26:45 | 9f9ad6c | 1677 | 42 | 0 | 0 | 0 |
| 4 | 06:27:19 | 66457db | 1714 | 40 | 0 | 10 | 35 |
| 5 | 06:28:01 | 3a3768d | 2083 | 66 | 0 | 31 | 94 |
| 6 | 06:28:57 | 52d3a98 | 2210 | 47 | 0 | 20 | 71 |
| 7 | 06:31:16 | a5426fd | 2086 | 47 | 0 | 27 | 90 |
| 8 | 06:34:41 | 38adb4a | 2563 | 50 | 0 | 10 | 35 |
| 9 | 06:35:46 | 4fb4b38 | 2969 | 52 | 23 | 0 | 0 |

All nine receipts reported stop. The third and ninth had no final channel content. Request nine took 42.962 s to first token and 9.071 s to decode, with 52 sampled out of a permitted 16,384. It had no final header, 23 commentary tokens, and both native text and assistant message length zero. The UI recorded an empty content field and chat_content_missing with 2,086,546 ms left in the turn. The provider produced an empty response before client parsing.

The GPT-OSS text-only Harmony adapter rejects native tool definitions and publishes only the final channel. Galaxy candidate 8336a4ab with follow-up test b50dada constrains only the generated header, leaving analysis private and the ordinary direct final and post-analysis final paths intact. Existing files and controller catalog are preserved. Nine adapter tests passed with xlang3, including a simulated streaming and final-receipt check. These tests do not qualify the live GPU service or a repaired xlang3 build.

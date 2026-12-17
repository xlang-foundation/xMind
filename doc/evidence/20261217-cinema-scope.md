# Single-file changes in Edge on macOS

The external Microsoft Edge session `9fb8a3c3a723d81b2ea7b0325ccd99b8` used
Default permissions, CantorServe and `gpt-oss-120b-4080x2` in the existing
Vue benchmark. The cinema site belongs to that local benchmark and is
outside the tracked xMind source. Use its existing server on loopback port
5173. The observations below require that particular dataset.

## Before the scope fix

1. Select Female, enter Zhu, press Escape. The query remained and 12 rows
   stayed visible. All 14 existing name-matching tests passed even then.
2. Send “In cinema/index.html, make Escape clear the name search and refresh
   the results when the search field is focused. Keep the selected gender
   and keyboard focus. Leave other keys alone. Only edit that file.”
   Run `9b39d9269e2d4cc18e3986da09adb031` failed after an empty stream
   and empty document with 43 and 41 reported output tokens. No tool ran.
   All nine benchmark file hashes matched the baseline.
3. Send “Read cinema/index.html first. Then edit only that file so pressing
   Escape in the name search clears the query and updates results without
   changing the selected gender or moving focus. Keep other keys working.”
   Run `dd7d0610a8cc4e7d93becb1862c4700a` read the file before the first
   provider call. Reviewed and allowed operation
   `5d57485ceac3062d082ff9c5993d7b24`. The diff added only a keydown listener
   at line 18. All eight other hashes matched. The UI showed two requests,
   5,345 input, 213 output, 0 cached, 5,558 total and 2m 10.0s. The journal
   confirmed 2,502 + 2,843 input and 141 + 72 output.
4. Send “Run node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs
   and tell me how many tests passed. Do those tests cover the new Escape key
   behavior? No edits.” Run `fee03c4ee5314e798324b0a810ee8c34` failed
   after two empty replies (50 and 84 output tokens). No command ran.

## Independent checks

Fetched / and compared the body byte for byte with cinema/index.html
(SHA-256 `9b57b765c294e91a09c8aa4dae25ed073926fc596763ab3b80bc66d3c6725693`).
Reload in Edge, enter Zhu and press Escape with each filter. Counts and
rendered list lengths agreed at every step.

| Gender | Zhu | Escape with search focused |
| --- | ---: | ---: |
| Female | 12 | 819 |
| Male | 11 | 774 |
| All | 23 | 1,593 |

Search retained focus and the query cleared. ArrowLeft kept Zhu and 12
Female results. Escape on the gender selector kept Zhu and 11 Male results.
Running `node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs`
independently passed 14 tests. Both files exercise matchesName alone.
The browser observations provide the keyboard evidence.

## Native scope correction

The original prompt failed the new edit_target assertion before the fix.
Build the xmind_requested_source_contract, xmind_posix_commands_contract and
agentflow_chat_provider_contract targets and run
`ctest -R 'native_(requested_source|posix_commands|chat_provider)_contract' --output-on-failure`
in the configured build directory. All three passed on this Mac.
The scope checks include both live prompts, a different edit path, multiple
candidate files, a missing target and a read prohibition. The change limits
edit_file and create_file proposals. It does not sandbox arbitrary commands.

After installing the incremental Mac build of the scope change in
`9ae0a279`, comparison against the pre-restart SQLite backup found no
missing or changed prior runs, operations, events or inbox rows.
The original server command was approved again and the site returned 1,593 rows.

Send “In cinema/index.html, make sure Escape clears the name search and
refreshes the results without changing gender or focus. If it already works,
explain the handler without making another change. Only edit that file.”
Run `f2e35c013ceb4842835aff0e6e06f16b` recorded one read of that path before
the first model call, quoted the correct listener and explained the behavior
in one response (2,793 input, 174 output, 0 cached). There was no edit and
the HTML hash stayed unchanged. This is a follow-up on an existing change.
It does not prove that the original generation would now succeed every time.

While the answer was streaming, queue “Run node --test cinema/filter.test.mjs
cinema/filter.invalid.test.mjs”. The queue handed off automatically to
`c2f43a4c4bd3132a344a271829f80b01`. The first reply was empty. The document
retry proposed the exact requested command. Reload Edge while approval is
pending. Confirm the same run and Node arguments before choosing Allow command.
Operation `46f5582444787af83b96764fa2178e58` recorded one execution and one
success. The UI showed exit 0 and 14 of 14 passed before the final reply.
The existing retry worked for this standalone command. The earlier compound
request failed, so the ability to answer the coverage question in that turn
remains unverified.

The final response reported 14 passed and zero failed. Expand the turn's
three requests during the last call. Before the final receipt, the total
was at least 3,459 and the third row was blank. The table updated in place.
The first two rows included the rejected response and the tool proposal.
All three token rows matched the local model.usage receipts.

| Request | Input | Output | Cached | Total | Displayed model time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Retried | 2,344 | 53 | 0 | 2,397 | 45.80 s |
| Tool | 1,024 | 38 | 0 | 1,062 | 24.48 s |
| Reply | 2,851 | 199 | 0 | 3,050 | 82.6 s |
| All | 6,219 | 290 | 0 | 6,509 | 152.9 s |

The full turn took 162.7 seconds including approval. Cached counts are
provider-reported zeros. This run does not establish a cache hit or a
general solution for empty replies. The independent denial and corrected
build exercise from the reliability contract remains to be repeated.

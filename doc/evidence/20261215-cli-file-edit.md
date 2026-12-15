# Cross-client file approval on macOS · 2026-12-15

This focused R2, R3, R4, R5 and R7 check uses the existing Vue benchmark and Default session `4359707cf1123cf6be73a58f3239e8af`. The provider is CantorServe. The test module is independent of the served page. Its cases exercise string matching and do not verify the biographies or the website’s own filtering code.

## Baseline and failed attempt

1. In Edge ask xMind to create `cinema/名字 filter.mjs` with one exported pure function matchesName(name, query) using case-insensitive substring matching and literal whitespace. Review the new file and allow just that creation. Run `6cf3e5867e3a4050ad728c571b93d151` wrote once. The approved and observed SHA-256 both equal `8a2c09e13d1fc4192216dda9dd990f4ee37bb5c2ec05acaf53eefe83724c54e8`. Edge showed two requests, 9,629 input and 131 output tokens with 0 cached. The journal agreed.
2. Inspect the module before execution. Run the [isolated matching checks](../../Tools/check-cinema-search.mjs) with the reviewed digest. The next feature is trimming whitespace around the query. Three of eight focused cases and all 1,593 padded name cases failed before this feature. The Node syntax check passed.
3. Use the [interactive parent](../../Tools/check-application-edit.mjs) below to request the change through stdin. Preserve both attempts. The first run `app_3c4b383a450eb6e89ac58d6c5bcf138bd253cb1d73fdaa4e34b0ee044927f64f` read the file and failed with provider_incomplete_action. Events 25108–25589 recorded four requests, two retry markers, 19,912 input, 549 output and zero cached tokens. No operation executed. The digest stayed unchanged. The original parser classification was unavailable.
4. Edge showed the request counter without the retry cause. The updated Activity view replayed “Incomplete reply skipped” for the failed run and cleared it when switching back to live work. All 17 layout tests passed with the existing JSDOM dependency.

## Reproduction

Use the workspace at revision 1 with the CLI owner credential inherited from the backend launcher. Supply an absolute path to the existing Ajv 8 package. The parent makes a billable request and prints the private before and after text for local review. Type `allow REVIEW_ID` or `deny REVIEW_ID` with the displayed review ID. Never forward these private previews to telemetry. Run only reviewed code in a trusted test workspace.

```sh
node Tools/check-cinema-search.mjs "$WORKSPACE" "$BEFORE_SHA256"
node Tools/check-application-edit.mjs "$PROGRAM" "$PORT" "$SESSION" "$WORKSPACE" "$AJV"
node Tools/check-cinema-search.mjs "$WORKSPACE" "$AFTER_SHA256"
```

## Repair and verification

The first repair distinguished existing-file edits from new-file creation and recorded a bounded parser classification. Run `app_822f6de75839880c592bcd8584b31a27e7fcdd7202dd7b4796bc7942fca52fc5` recorded invalid_action for both requests and failed. The journal showed 9,363 input and 351 output tokens, zero cached tokens and no write. Edge displayed the recovery note during the retry. The failed attempt and the earlier one remain in the session.

The next build offered an explicit literal replacement block on the CantorServe text adapter. It converts complete blocks to the normal edit_file tool. It preserves exact bytes within sections and rejects malformed or unoffered edits. The runtime still checks the workspace, exact match, permission, file identity, previous content and final bytes.

Request `8109b301420679128ad940994a783956` created `app_b66b9ee080eb349cee5d4a651a5ec14dfac2c9952b3949d66a7dd0e7cf8760f0`. The first model call produced a valid edit. Edge and the CLI displayed the same replacement. The parent checked the original bytes and digests. After explicit approval of review `5e36e9bf796fe2b23fcb21fa4cea0195ed7a32cb637bcf84e9b7ff6fb301e506`, operation `df36aacb18cc4a9f61eecd69c3a18c94` moved from awaiting approval to ready, executing and succeeded at sequences 26048–26051. The generated code trims the query and immediately matches empty text. The reviewed bytes, saved file, operation receipt and HTTP-served module all matched SHA-256 `80f2b930f58b312c93c06616676d75ec3694924905bdf8a2cb686709969528cb`. Node syntax validation, eight focused cases and 1,593 padded-name checks passed with no input changes during verification.

The local build directory retains file-edit-1 through file-edit-4 logs. Build 1 had a raw string delimiter collision. Build 3 had a test variable name collision. Both were corrected. Builds 2 and 4 passed the five application CLI, chat provider, POSIX commands, Web stream and Web request queue contracts and the dual-listener CLI test. The final native input inventory and six binary hashes stayed stable during verification. The tested Mac development binary SHA-256 was `d85d49bc44a045c1e0f03231df2335803b76b27ea871c7d5ab87463315b15636`. The tests include other local changes, including POSIX retry handling. A clean packaged build, Linux, Windows and VS Code still need independent qualification.

## Recovery after completion

The initial parent incorrectly treated the multiline status JSON as JSONL and exited after observing the completed operation. The corrected caller reads status as one document. It can verify a completed edit without submitting a fresh ID. Pass the original request ID, run ID and reviewed final hash to the same caller.

```sh
node Tools/check-application-edit.mjs "$PROGRAM" "$PORT" "$SESSION" "$WORKSPACE" "$AJV" "$REQUEST_ID" "$RUN_ID" "$AFTER_SHA256"
```

After restart the parent checked status, observed the saved run and replayed its original submission. All 182 records through sequence 26102 matched on sequence, kind and payload. Each streamed line validated against the published schema. The journal still held two requests, one operation execution, one success and one completion. The receipts reported 4,433 + 4,567 input and 136 + 84 output tokens with zero cached. After restoring the regular launcher, Edge showed 9,000 input, 220 output, 0 cached and 9,220 total in 2m 51.2s. Both failed attempts remained selectable. The original service restarted under run `7c5a363a5fc643ad96254d062bebaa68` and Edge rendered 1,593 entries at port 5173.

The local edit-live-1 through edit-live-4 logs preserve the failed attempts and replay check. The replay mode was exercised after the caller fix. The new-turn path was tested up to the status parsing error, so a single uninterrupted end-to-end run with this final caller remains open.

The [subsequent page integration](20261215-cli-page.md) exercised the corrected caller uninterrupted with a new HTML edit and the same approval and replay protocol.

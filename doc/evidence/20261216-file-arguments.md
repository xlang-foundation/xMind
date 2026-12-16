# File argument checks and empty reply recovery

## Edge baseline

In the Vue benchmark session on the Mac, use Default access with
CantorServe gpt-oss-120b-4080x2.

> Read lines 84–103 of packages/reactivity/src/dep.ts and lines 207–232 of packages/reactivity/src/dep.ts. Start the Vue GC repair by adding a module-private, feature-detected FinalizationRegistry for abandoned property links immediately above addSub. Hold only a WeakRef to the Dep. When finalized, release one count and delete only a zero-count entry still mapped to that same Dep. Keep the existing ES2016 TypeScript config compatible. Leave registration and hard-removal handling for the next turn. Make one edit and stop.

Run `1b2f77c8e2ef4fcba4e1aa7099b70de7` read 20 and 26 lines from
the same revision. No proposal was available. The stream and document
retry both returned HTTP 200 with empty public content. The recorded
reason was provider_incomplete_action. The database shows no edit in
this turn. The token counts do not establish what generated the tokens.

| Event | Input | Output | Cached | Total |
| --- | ---: | ---: | ---: | ---: |
| 65377 | 2,632 | 263 | 0 | 2,895 |
| 65386 | 2,602 | 131 | 0 | 2,733 |
| Edge, 2m 15.5s | 5,234 | 394 | 0 | 5,628 |

## Numeric checks

The POSIX dispatcher now checks signed and unsigned integers before
converting them to int. The extracted parser test failed before the
bounds checks (805) and passed after (806). Test zero, negative, floats,
booleans, strings, null, maximum plus one, 4294967297, -4294967295 and
the maximum unsigned 64-bit integer. Verify one and each maximum are
accepted. The maxima are 2147483647 for read offset, 200 for read size,
40 for search size and 1024 for expected edit occurrences.
The 11 selected native tests passed (807).

## Browser recovery

Before the update the Edge accessibility snapshot reported Finished · 3
with visible text Finished · 2 after switching runs. The summary now sets
the same accessible and visible text, including applied edits, and only
updates when the count or description changes.

The recovery test failed at 808. An overly broad assertion at 809 matched
“complete” inside “Incomplete”. The corrected test passed at 810. The
client suite passed 989 tests at 811. The summary test failed before the
change (812) and both focused checks passed at 813. All 989 tests passed
again at 814, with unchanged input hashes.

After the idle restart (815), the Mac binary hash was
`00dcad8082b34b5b985a9cee66bd762830c4097e97b525d11cd0ede53ba5650a`.
Reloading Edge showed two finished reads, the empty content reason,
the original totals and the new notice explaining output tokens. Edit
prompt restored the entire original text. I shortened it for a new turn

> Read lines 207–216 of packages/reactivity/src/dep.ts. Insert a small private cleanup registry just before addSub for the Vue GC fix. Use a feature-detected FinalizationRegistry holding WeakRef<Dep>. On collection decrement sc once and delete the same mapped Dep only at zero. Registration comes later. Make one edit and stop.

Run `34890f9dcea644edaf93faa64fed9d44` showed one finished read.
Event 65409 confirmed offset 207, count 10 and the original dep.ts hash.

## Denied draft

The model proposed an insertion before addSub. I used the Activity
review and Deny button. The draft used a type annotation where an
initializer was needed, referenced an undefined depMap and would have
held the dependency directly. Operation aa26b3d81cf15919e75ee5c6ba314a6e
was denied and the run was cancelled. Edge showed two finished operations.
Event 65574 recorded denial. The dep.ts hash remained
`398dca9aca80d24f73033cf11ee944681b9ade8d10bc466f3ebf4ccfcf0eb47a`.
From .agentflow/macos-web-capability, compare the syntax without
executing the proposal or writing either file

```sh
node <<'JS'
const ts=require('./vue-benchmark/node_modules/typescript')
const sql="select arguments from operations where id='aa26b3d81cf15919e75ee5c6ba314a6e'"
const draft=JSON.parse(require('node:child_process').execFileSync('sqlite3',['-readonly','vue-benchmark.sqlite',sql],{encoding:'utf8'}))
for (const key of ['before_content','after_content']) {
  const parsed=ts.createSourceFile('dep.ts',draft[key],ts.ScriptTarget.Latest)
  console.log(key, parsed.parseDiagnostics.map(d=>d.code))
}
JS
```

The original had no syntax diagnostics. The proposal produced TS1005.
A new projection test initially indexed an inserted message (817).
After correcting the index, it showed that the denied draft was being
serialized as an action in the next model request (818). The corrected
adapter passed the focused test (819) for a denied edit, denied creation,
a skipped command, an unmatched receipt and normal and retry formats.
This concerns model context. The original local proposal stays inspectable.

## Follow-up

All 11 selected native checks passed again (820). The idle service restart
(821) installed binary
`e5153d0be7770432f99e2c05d5098d17683d62bcaf631f6011d7cd6de3b80dc8`.
After reload, Edge retained the cancelled turn, operation ID, denial
and complete diff. I sent the following in the same session

> Read lines 85–94 of packages/reactivity/src/dep.ts and lines 204–210 of packages/reactivity/src/dep.ts. I denied the previous change. What map and key fields does Dep actually declare, and what is on line 207 now? Give the line numbers in two sentences. No edits or commands.

Run `6f2e260252e74525baa4cde1b81432f0` produced read receipts 65597 and
65599. Both matched the original dep.ts hash. The on-disk file declares
map at 88, key at 89 and addSub at 207.

Edge showed the exact three declarations with correct line numbers.
The turn finished in 46.95s. Event 65669 matched the displayed request
with 2,624 input, 82 output and zero cached tokens. Only the two reads
ran, with no new approval operations and no repeated write. The tracked
Vue hash remained `26bc7a232ffdef5906f0357e3c7a50dce86dd7adf03c09139e14450a33fb9c71`.
The Vue failure is still open. No registry code was installed.

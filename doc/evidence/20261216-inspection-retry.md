# Recovery after empty read-only replies — 2026-12-16

R2, R3 and R7 partial on the Mac integration worktree. Original failed Edge run 4cf2f073537415123e0fde16f06db543 remains in history. Its empty stream and empty JSON retry both reported usage. No provider-side cause was established.

## Provider contract

CantorServe's existing single document retry now distinguishes a workspace inspection from a request that allows edits or commands. The original tool schemas remain in force. The model is asked to use verified results, request only a missing observation and avoid requesting the same page again. The text guidance cannot guarantee compliance or make the provider return content. Existing dispatch checks and run budgets still apply.

The local HTTP peer accepts an actual provider request containing a prior line 37 receipt, returns an empty stream with usage, and checks the retry for preserved schemas, untrusted data boundaries, line numbers, one original read and the latest question. Its answer decodes without a tool call. A separate double-empty route verifies the retry bound. This is a deterministic HTTP fixture.

In .agentflow/macos-web-capability, grouped-1176.log retains a fixture failure from parsing trailing citation guidance as JSON. The corrected fixture compares the entire schema and trailing guidance byte for byte. grouped-1177.log passed 16 selected native tests, session-views-1178.log passed 1,011 tests and model-1177.log passed session isolation and persistence. Deployment 1179 restored the Vue workspace's managed preview and checked served assets.

## Live Edge check

Run 7a4506ef544c47ae96ef255eaf07feb1 used the existing Vue session with Default permissions and CantorServe. “Can a stale dependency delete its replacement? Check lines 102-108 of packages/reactivity/src/dep.ts. Explain the guard in one sentence, no changes or commands.” The automatic range parser missed “Can”. The model independently chose read_file from line 102 for ten lines, three more than requested. The second request followed that observation. The turn completed with 6,860 input, 191 output and zero cache over 126.9 seconds. No empty response occurred. The answer attributed protection to the early return for a nonpositive count. This failed semantic review. In the counterexample with sc initially one, the decrement reaches zero but map.get(this.key) !== this prevents deletion of the replacement at line 105.

## Corrective changes

The range and single-file inspection grammars now share the question opener check. Explicit requests in short read-only questions can start with “Can” or “Which”. Native coverage includes the missed seven-line case and refusal with a read veto. The automatic read uses normal workspace limits and checks. The model can still ask for other pages if permitted. The read-only prompt now asks for control flow explanations grounded in the operation's actual conditions. No benchmark path or answer is included in product guidance.

Selected native checks passed in grouped-1181.log after the range change. After the control flow guidance change, grouped-1182.log passed 16 native checks, session-views-1183.log passed 1,011 browser and extension tests, and model-1182.log passed persistence checks. Deployment 1184 verified idle state, assets and preview restoration. The tested Mac binary SHA-256 is 96adf510909acf828586b945c8df3923bef2de8f02d24379924dd159f94788a4. The local worktree includes prior integration changes.

## Independent check

Four cases passed under Node 26.12.0. Run from the Vue benchmark root. The check executes the reviewed method in isolation with the original bytes pinned and the TypeScript return annotation stripped. It does not build or exercise the full library. Source, dependencies and the generated regression test matched the existing inventories before and after the check.

```sh
node --input-type=commonjs <<'NODE'
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const source=fs.readFileSync('packages/reactivity/src/dep.ts','utf8');
assert.equal(crypto.createHash('sha256').update(source).digest('hex'),
  '2511505e8ebd2b81f45de3dba3a5a3339d50dc3922aa0711a0a87dc11f72a21d');
const method=source.split('\n').slice(101,108).join('\n');
const js=require('node:module').stripTypeScriptTypes('({\n'+method+'\n})');
const {releaseLink}=require('node:vm').runInNewContext(js,{}, {timeout:1000});
for(const [count,replaced,end,deleted] of [[1,true,0,false],[1,false,0,true],[0,false,0,false],[2,false,1,false]]){
  const dep={key:'x',sc:count,map:new Map()};
  const entry=replaced?{}:dep;
  dep.map.set(dep.key,entry);
  releaseLink.call(dep);
  assert.equal(dep.sc,end);
  assert.equal(dep.map.has(dep.key),!deleted);
  if(!deleted)assert.equal(dep.map.get(dep.key),entry);
}
console.log('Four releaseLink checks passed');
NODE
```

## Fresh follow-up in the same Edge session

“Which condition actually protects the replacement? Check lines 102-108 of packages/reactivity/src/dep.ts and reconsider the previous answer for a starting count of one. Cite the line and explain briefly. No changes or commands.”

Run 8a0bea94b037401bbabbd5a581b221e5 read exactly seven lines starting at 102. The receipt hash matched disk. The read completed before the sole inference. In 96.6 seconds the model identified the comparison on line 105, distinguished the decrement on line 104 and explained why a replacement survives. The question included a specific counterexample, so this is a successful follow-up, not an unassisted repeat of the original task. Edge and the provider receipt agreed on 4,007 input, 246 output and zero cache. No live empty reply occurred in these two turns. The deployed CLI verified 83 turns and 122 requests with 118 reported totals. No event was added by that inspection. Platform qualification remains open.

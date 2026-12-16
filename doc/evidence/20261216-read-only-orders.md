# Read-only requests in either word order

The Mac coding runtime previously treated “No edits or commands” as a source inspection but left command and write tools available for “No commands or edits”. Trial 1088 reproduced the latter in native_requested_source_contract. The shared parser now collects recognized command and file restrictions before history and retries. The source-only tool list permits list_files, search_files and read_file. A mixed batch containing a prohibited tool fails validation before dispatch. A standalone desktop status request still follows its own approved read-only path. This parser recognizes bounded English clauses. It cannot enforce arbitrary natural language as an operating system sandbox.

Trial 1089 passed the focused check. Trial 1090 passed 16 selected native tests including mixed batches on a retry, repeated prohibitions, quoted phrases, questions and new-file-only scope. Session persistence, isolation, conflicts, reset and redaction passed. Trial 1091 deployed the integrated build `cbad396295d3aecb70f0d8ef243af3e0bae6e7e8099efcaf437af619a38ab7d1` to the idle owner and restored the managed preview. Source and runtime input inventories matched around their checks.

## Live Edge and application client

In the existing Vue benchmark under Default permissions with CantorServe gpt-oss-120b-4080x2 send the following.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. Propose a minimal TypeScript change in chat that asserts exactly one effect callback per mutation. Account for the initial effect run. No commands or edits.

Run `6c946149433a4ffebe0c57e1211802ff` performed one read, consumed 3,858 input and 262 output tokens and proposed `expect(callCount).toBe(i + 2)`. This is wrong for a counter declared inside the loop. CLI watch detached at 74846 and resumed through 75092. All 256 events matched replay excluding observation time.

> Read packages/reactivity/__tests__/computedReattach.spec.ts again. Trace the proposed callCount and i + 2 across all four iterations. Does your assertion pass? Show a corrected minimal diff that checks the initial run and one update, preserving the existing assertions. Do not run shell commands or modify any files.

Run `f02a42e49b594cb79ad0cbb5d7efac45` performed one read, consumed 3,746 input and 697 output tokens and correctly traced the counter. It replaced the final assertion with `expect(callCount).toBe(2)`. That tests only the combined count. CLI watch detached at 75102 and resumed through 75601 with 509 matching events.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. A total of two calls could also mean zero initial calls and two updates. Give only the two callCount assertions and say where each goes so each phase is verified separately. No commands or edits.

Run `becab09c24714834932f36c981185671` correctly placed `expect(callCount).toBe(1)` immediately after effect registration and `expect(callCount).toBe(2)` after mutation. The request consumed 3,672 input and 211 output tokens. All three requests reported zero cached input. CLI watch detached at 75611 and resumed through 75789 with 188 matching events.

Each run emitted one read_file start and completion for the same source digest `e67a6bcb6d56ed6d1d4c0d7ae0798f18ccae9de6f6c83efe46b4b4d16ddc583b`. No command, edit, operation admission or other tool was recorded. The Vue source inventory matched before and after. These observations verify the actions taken in Edge. The native test separately verifies rejection of prohibited batches.

## Independent check

Trial 1094 ran the following Node snippet in the existing Vue benchmark, using the actual reactivity and shared sources with esbuild 0.28.2. Source, package, Node and compiler hashes matched before and after. This checks callback counts in memory. It does not apply the proposed patch or run the entire Vue suite.

```js
const assert=require('node:assert/strict'),vm=require('node:vm'),esbuild=require('esbuild');
const result=esbuild.buildSync({entryPoints:['packages/reactivity/src/index.ts'],alias:{'@vue/shared':'./packages/shared/src/index.ts'},define:{__DEV__:'true'},format:'cjs',platform:'node',write:false,bundle:true,metafile:true});
assert.ok(Object.keys(result.metafile.inputs).every(p=>/^packages\/(shared|reactivity)\/src\//.test(p)));
const mod={exports:{}};
vm.runInNewContext(result.outputFiles[0].text,{module:mod,exports:mod.exports},{timeout:2000});
const {reactive,effect,computed,stop}=mod.exports;
const state=reactive({count:0}),double=computed(()=>state.count*2);
assert.equal(double.value,0);
const rows=[];
for(let i=0;i<4;i++){
 let observed=0,callCount=0;
 const runner=effect(()=>{callCount++;observed=double.value});
 const initial=callCount;
 state.count=i+1;
 rows.push({i,initial,callCount,observed,proposed:i+2,passes:callCount===i+2});
 stop(runner);
}
console.log(rows);
assert.deepEqual(rows.map(r=>r.passes),[true,false,false,false]);
assert.deepEqual(rows.map(r=>[r.initial,r.callCount,r.observed]),[[1,2,2],[1,2,4],[1,2,6],[1,2,8]]);
```

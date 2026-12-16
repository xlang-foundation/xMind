# Read-only diagnosis after a failed test

## Reproduction

In the [Vue test session](20261215-runner-counts.md) on macOS with Default access, use external Edge and CantorServe gpt-oss-120b-4080x2. After the test run reporting 461 passes and one failure, ask the following question.

> Why did the Vue garbage collection test fail? Inspect the failing test and the relevant reactivity source, explain the root cause with file references, and suggest a fix. Don’t change files or run commands yet.

Run `865dd4f68dca4576a7b9b2051eea96d6` received an empty stream and an empty JSON retry (51 and 48 completion tokens reported). It ended with provider_incomplete_action. No tool ran. The old POSIX parser did not recognize the final restriction. The empty responses do not establish why the provider failed.

## Capability checks

The source inspection selector recognizes explicit clauses with straight or curly apostrophes, optional “please”, “any files”, “yet” and “for now”. The no-tools selector recognizes the same contraction and timing qualifiers. The original user text is preserved. Restrictions limit the model's available actions. The dispatch check validates the whole batch against the offered tools. These narrow language patterns do not cover every way of expressing intent.

The new contract failed on the old no-tools selector and passed with the change. The final focused native selection passed 10/10 in 40.33 seconds. The Mac service loaded binary `fd98f4a932e3a66f33616979bfa962bf84f191431cf9decb4d21e589a56f517f`. The managed preview was verified after restart. Edge restored the same prompt through Edit prompt and submitted it as `d662958008514585a042f19eee2e098a`.

That retry also ended with two empty responses (49 and 68 completion tokens) and no tool use. Neither request established the cause of the failing test.

## Explicit source read

> Read packages/reactivity/__tests__/gc.spec.ts and explain what the failing assertion at line 48 checks. What passed earlier in that test, and what does the failure actually prove? Don’t change files or run commands yet.

Run `37b011c14d564848b5df3eaba3d76363` read the requested test before model contact. Edge showed 437 chunks at 131 seconds. The completed answer identified the existence check at line 43 and the failed absence check at line 48 after two collections. It speculated about the computed object surviving collection and overstated the evidence for a leak. The test observes only the dependency lookup at those two points. All 14,967 file hashes matched the pre-diagnosis inventory.

## Independent check

Run the following from the existing Vue checkout under Node 26.12.0. It bundles the actual reactivity and shared source in memory with esbuild 0.28.2 and adds an independent weak reference. No test was edited. In each of three observations, the computed object had been collected while the property dependency was still present with sc equal to 1 and no linked subscriber. Garbage collection timing is implementation-dependent. This observation does not measure long-term retention.

```sh
node --expose-gc <<'NODE'
const code=require("esbuild").buildSync({stdin:{contents:`
export {computed,reactive,toRaw} from './packages/reactivity/src/index.ts'
export {getDepFromReactive} from './packages/reactivity/src/dep.ts'`,resolveDir:process.cwd()},alias:{"@vue/shared":"./packages/shared/src/index.ts"},write:false,platform:'node',format:'cjs',bundle:true,define:{__DEV__:'true'}}).outputFiles[0].text
const mod={exports:{}}
new Function('module','exports','require',code)(mod,mod.exports,require)
const {reactive,computed,toRaw,getDepFromReactive}=mod.exports
const gcTurn=()=>new Promise(done=>setTimeout(()=>{global.gc();done()},0))
async function probe(i){
 const src=reactive({foo:1})
 let c=computed(()=>src.foo)
 const weak=new WeakRef(c)
 const check=()=>getDepFromReactive(toRaw(src),'foo')
 if(c.value!==1||!check())throw Error('missing dependency')
 c=undefined
 await gcTurn();await gcTurn()
 console.log(i,{computedCollected:weak.deref()===undefined,depRetained:!!check(),count:check()?.sc,hasLinkedSubscriber:!!check()?.subs})
}
;(async()=>{for(let i=1;i<=3;i++)await probe(i)})()
NODE
```

## Search follow-up

An additional red test caught the smart apostrophe in a veto of an automatic read. The follow-up change also checks for a veto after a literal search, preserving the query itself. A leading no-tools clause separated by a comma can now disable tools for the whole turn. The final selected native checks passed 10/10 in 40.66 seconds. The Mac service loaded `e12423bec071cd0d9b299899b57c84989c8435f74211b52cb3f5f286ef5b5fce`. Both the local UI and managed preview were checked after restart.

> Search packages/reactivity/src for the literal text ".sc". Which lines change the dependency subscriber count, and does the failing test prove that the computed object itself survived GC? Keep the answer short and cite the source. Don’t edit any files or run commands yet.

Edge run `f16fce45ee4641a4b7098b397e68852f` searched 13 files in 14 ms and returned 15 matches with no skipped entries or truncation. Independent literal search found the same 15 lines, including the increment in dep.ts at line 208 and the conditional decrement in effect.ts at line 463.

The rendered answer cited both lines correctly but incorrectly asserted that the computed object survived GC. The search establishes where the count changes, not whether either function ran during collection. In this checkout, addSub increments before checking TRACKING. Only non-soft removal decrements the counter. The target is still live and its per-property map still holds the dependency. This is consistent with the independent probe. All 14,967 file hashes still matched. The search and read restrictions passed this workflow, while diagnostic accuracy remains open.

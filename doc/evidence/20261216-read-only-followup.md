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

## Distinguishing a retained dependency from a live subscriber

The diagnosis contract initially failed because a prior assistant answer passed through unchanged. The new POSIX inspection request identifies past assistant prose as unverified. It preserves the original task, journal and paired tool records. The contract checks projection twice, including the CantorServe document fallback. The focused native selection passed 10/10 in 40.55 seconds.

After installing `ac439280f72e0e6957066ee5b50ba2af6d9d336f2ae3ccddbb34c00cc135c055`, the same literal search question was submitted as a new turn in external Edge. The session still contained the prior incorrect answer. Run `771b632fc44e419da5490e39f4134a6b` searched 13 files in 14 ms with 15 matches and no truncation or skipped entries.

A second in-memory check used a live reference as the control. In the snippet above, replace the probe and driver with the following.

```js
async function probe(i,keep){
 const src=reactive({foo:1})
 let c=computed(()=>src.foo)
 const weak=new WeakRef(c)
 const check=()=>getDepFromReactive(toRaw(src),'foo')
 if(c.value!==1||!check())throw Error('missing dependency')
 if(!keep)c=undefined
 await gcTurn();await gcTurn()
 if(keep && (c!==weak.deref()||c.value!==1))throw Error("lost control")
 console.log(i,{keep,computedCollected:weak.deref()===undefined,depRetained:!!check(),count:check()?.sc,hasLinkedSubscriber:!!check()?.subs})
}
;(async()=>{for(let i=1;i<=3;i++)for(const keep of [true,false])await probe(i,keep)})()
```

All three pairs retained the dependency with sc equal to 1 and no linked subscriber. All three controls retained the computed object, and all three released cases lost it. The identical dependency lookup in both cases cannot distinguish these states.

The first retest still incorrectly inferred object survival from a retained entry. The prior-answer label alone was insufficient.

A second regression test failed on the missing evidence check next to the search results. The revised projection asks for alternative explanations and missing measurements outside the untrusted tool text. For identical repeated explicit read-only searches it substitutes a status message for the earlier generated conclusion in the model request only. Earlier tool results remain available. The new checks cover the normal and fallback formats and a request with edit tools. The focused native selection passed 10/10 in 41.16 seconds.

After installing `046a3dd9e008c163edee8f9272c276e0e4a9541fb52a0f2e89e3239aedfe8e05`, external Edge displayed both earlier incorrect replies. Run `d8c564d6307e4836bd36eed1137852fb` submitted the unchanged question with Default access in the same session. The new search completed in 12 ms with 15 matches in 13 files, no skips and no truncation.

The answer now said that the assertion cannot establish survival. It still described the lookup as checking sc and attributed decrement to garbage collection without evidence. The correction was partial.

> Read packages/reactivity/__tests__/gc.spec.ts. Check your last answer against the exact expression at line 48 and inspect the definition of getDepFromReactive in packages/reactivity/src/dep.ts. What does the assertion actually observe? Correct any unsupported claims in two sentences. Don’t edit any files or run commands yet.

Run `46ad8459273b467c994b632eaead82e0` read the test and received two empty replies. It did not reach the lookup definition.

## Direct declaration lookup

POSIX read_file accepts an optional symbol instead of an offset. A unique lexical declaration hint starts a bounded page at its source line, with a default of 24 lines. The normal workspace snapshot, byte limit and permission checks apply. No unique hint returns a diagnostic recommending literal search or a line offset. This is a lexical convenience, not a parser. Unsupported syntax, comments and multiline strings can mislead it. The direct user form below supplies both the symbol and the relative path. The initial test build failed on the missing helpers. The final focused native selection passed 10/10 in 40.69 seconds, including a declaration beyond line 380, duplicate and missing names, vetoed reads and rejected path forms.

> Read the definition of getDepFromReactive in packages/reactivity/src/dep.ts. Quote the return statement and cite its line number. What does the failed test actually measure and what can't we conclude from it? Keep it brief. Don’t edit any files or run commands yet.

On Mac build `092d6a07ed7b720343a814c6535dfa4ab9a1e694a294a47a486a11cfb3d551bf`, Edge run `17e446eac59145299ad3ba28b47e3d25` recorded a read of dep.ts in 1 ms before the first model request. Independent numbered source inspection located the declaration at line 391 and `return depMap && depMap.get(key)` at 396.

The answer correctly identified the retained property entry and the missing direct observation of the computed object, but quoted line 7 instead of 396. The original reply remains in the session.

## Absolute citations

The line-number contract failed on the original unnumbered page. The updated CantorServe projection numbers the latest matching source page for a symbol or line request when edits and creation are unavailable. It uses the one-based offset and validates the reported line count, including empty lines and trailing newlines. The editable projection retains the original bytes. Neither projection changes the stored receipt. The focused native selection passed 10/10 in 41.13 seconds.

To reproduce the native selection in the configured Mac build, use the existing build directory as BUILD and the configured xlang3 runtime.

```sh
cmake --build "$BUILD" --parallel 4 --target xmind xmind_requested_source_contract xmind_posix_commands_contract agentflow_chat_provider_contract
ctest --no-tests=error --test-dir "$BUILD" -R '^(native_requested_source_contract|native_edit_skip_replay|native_application_cli_contract|native_posix_commands_contract|native_chat_provider_contract|model_request_contract|native_anthropic_(request|stream|history)_contract|xlang_repository_contract)$' --output-on-failure
```

Mac build `ecb403703244f04cb7dfa6483237bb9345599b5228a490fdeae7a22b5177d800` restored the managed preview and the original session. Run `be313fa27746454d9df55715d761b641` submitted the identical definition request through Edge and recorded another 1 ms source read.

The final Edge answer quoted `return depMap && depMap.get(key)` at line 396 and correctly distinguished the retained dependency entry from the unmeasured lifetime of the computed object. One request took 79.4 seconds and reported 3,933 input, 191 output and zero cached tokens. The last five runs above each recorded one source read or search, with no file edit or process execution. All 14,967 benchmark file hashes matched the earlier inventory. This controlled result does not establish general diagnostic accuracy or repair the Vue failure.

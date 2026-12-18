# Vue regression insertion in Edge on macOS

Reused Vue 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 with the
[assisted helper and 89 tests](20261217-vue-signature.md). The full
tracked diff before starting hashed to
`17afd9e20b3d36dec8834e955ab30a7e0158a00a943200bfc42163e8ea8782f1`.
The test file SHA-256 was
`df0f5f3cd19114a0367ccca2a044ae3e7491caf393bbe94506d1798bca8509f7`.

Installed macOS binary SHA-256
`39fb99ebfb340669b659a14f7b0a9146b78b8be7fd55c7b047364f3d2cee2031`.
The backup passed integrity checks. No differences in existing records
across restart for 1,914 runs, 8,291 messages, 114,182 events, 1,099
operations and 123 inbox rows. Restarted the managed preview and verified
HTTP 200 and 1,593 entries on Edge reload. Used a fresh Edge conversation
in vue-benchmark with Default permissions and CantorServe gpt-oss-120b-4080x2.

> Update packages/shared/__tests__/general.spec.ts with a separate regression test proving isNonEmptyString never coerces an object whose toString throws, rejects an array containing a string, and accepts a single tab. Keep the existing tests and implementation unchanged. Run npm test -- shared and report the result.

First run `9281f0e3a2e442b7af1b29b4f377884b` failed after three requests
(7,918 input, 441 output, 0 cached, 3m 0.7s). The source read matched
the baseline. A nonunique edit failed without a write. The next reply
and retry were empty. Resent the identical prompt in the same session.

## Independent mutation checks

Run from the Vue benchmark root with its installed Vitest 4.1.11.
This focused probe uses the root configuration without subprojects so
the Vite plugin operates in the same project as the selected test.
The initial probe with subprojects transformed zero files and is invalid.
The corrected probe transformed the module once per run. The original
four tests in general.spec.ts passed on the control and on all three
deliberately defective variants. No implementation files are written.

```sh
for variant in control coerce array tab;do
VARIANT=$variant node --input-type=module <<'JS'
import {startVitest} from 'vitest/node'
import {loadConfigFromFile} from 'vite'
const {config}=await loadConfigFromFile({command:'serve',mode:'test'},'vitest.config.ts')
delete config.test.projects
const key=process.env.VARIANT
const base="typeof val === 'string' && val.length > 0"
const expr={control:base,coerce:"(String(val), "+base+")",array:"Array.isArray(val) || ("+base+")",tab:"val !== '\\t' && ("+base+")"}[key]
let changed=0
const plugin={name:'verify-helper',enforce:'pre',transform(code,id){
 if (!id.endsWith('/packages/shared/src/general.ts'))return
 const match='export const isNonEmptyString = (val: unknown): boolean =>\n  '+base
 if(code.split(match).length!==2) throw Error('unexpected helper')
 changed++
 return code.replace(match,match.slice(0,-base.length)+expr)
}}
const ctx=await startVitest('test',['packages/shared/__tests__/general.spec.ts'],{watch:false,run:true,config:false},{...config,plugins:[plugin]})
console.log('transformed',changed,'failed tests',ctx.state.getFiles().flatMap(f=>Array.from(f.tasks).filter(t=>t.result?.state==='fail').map(t=>t.name)))
await ctx.close()
if(!changed)process.exitCode=2
JS
echo "$variant exit $?"
done
```

## Recovery and second build

The identical follow-up `2b3692d28168426a843839af6eac01a1` first missed
the source text and produced an invalid action. The retry suggested all
three checks inside an existing Vitest test. Denied proposal
`4421e4b2122f0f4818cce08c5fa61d9d` in Edge. The run was cancelled after
three requests and the test file still matched the original byte for byte.

* fd0f721b extends unique range hints after rereading repeated multiline
  targets. The earlier receipt did not establish which literal failed.
* 754d2e79 checks actual npm, pnpm and Yarn test arguments after a failed
  command. Live failure recovery with this change remains open.
* f8775287 reuses the test append proposal for a separate test requested
  in a named JS or TS suite with a complete current read. The resulting
  edit still needs exact matching, version checks and normal review.
  The requested source, web stream, web request queue, POSIX commands
  and chat provider contracts passed together in 23.36s.

Installed SHA-256
`c161a40ba383bee3da412e0b37491eea04a6b394f5f3e7696fbce521badc1a98`.
Backup integrity passed and all 1,918 runs, 8,303 messages, 114,341
events, 1,101 operations and 123 inbox rows matched across restart.
The preview reopened in Edge with 1,593 entries. Repeated the original
prompt once in a fresh conversation on the same workspace and model
with Default permissions. Run `9b534fde56064ea8a8e964aee657420a`
read the same test file hash.

Run 9b534fde failed. The first proposal again matched too many places
and both remaining replies were empty. The first request had the same
2,524 input and 245 output tokens as before. The source diff was unchanged.
The isolated contract had omitted the optional progress tool. Adding the
real `WorkPlan::offer` call reproduced the missing focused projection
before bf21f64a. After distinguishing optional progress from mandatory
planning, all five contracts passed in 23.35s. A required plan still
offers only the planning tool.

## Optional planning fix in Edge

Installed SHA-256
`8d79fa13a035283ebe9613f234698f57e297579dd76f009efed40e93e64a7973`.
Integrity and row comparisons passed for 1,921 runs, 8,310 messages,
114,410 events, 1,102 operations and 123 inbox rows. The managed preview
returned HTTP 200 and Edge showed 1,593 entries. Submitted the unchanged
request once in fresh session `8aaa364a58f422e9d19b712e112d0075`.
Run `0c6a849e80db4fefb2a566030c000582` read the original file hash.

The optional planning fix reduced the first request to 1,447 input
tokens. The provider proposed a malformed edit, then an ambiguous one.
Two empty responses ended the run after 4m 10.3s. No write occurred.
The POSIX reader returns the implicit workspace ID as folder ID with
revision 1. Reproduced the failed projection with that exact metadata
in the contract. Commit b33921d1 accepts that shape and continues to
exclude explicit folder selections and mismatched IDs. A split-stream
test checks that BEGIN_TEST produces only pending edit markers. All
five focused native contracts passed in 23.51s.

## Implicit workspace read in Edge

Installed binary SHA-256
`5e1d163a6e6387287772f9a052368d390f9c236046ffd471a08abfce8d982187`.
The backup passed integrity checks and no prior rows differed across
restart for 1,924 runs, 8,317 messages, 114,514 events, 1,103 operations
and 123 inbox rows. Verified HTTP 200 and 1,593 directory entries.
Run `c6ae4c8e0c8242bf8fa73853c8690b88` used the unchanged prompt and
baseline test file in a fresh session with Default permissions.

The first request used 917 input and 159 output tokens. Edge displayed
a 17-line addition at line 63. Approved edit
`68fe36a49264506800ca2b6aed407405` preserved all 62 original lines.
The saved file hash matches the operation receipt
`ff1b7ab15a0380f2a3de464cad6a7e576bbeee211f93f8e5d9d595fd3c3c0f00`.
The tracked diff excluding the test was unchanged at
`3e9fd87c8bff50bd99c12cf1d500dd09053cba78d341df6f5353b2063cc22079`.

| Check | Original | With the new test |
| --- | --- | --- |
| Focused file, real helper | 4 passed | 5 passed |
| Force string coercion | 4 passed | New test caught the throwing conversion |
| Accept arrays | 4 passed | New test rejected the unexpected true result |
| Reject a tab | 4 passed | New test rejected the unexpected false result |

Each probe transformed the module once. Every defective variant failed
only the new test. Independently ran `node node_modules/vitest/vitest.mjs run packages/shared`
(90 passed across seven files), `node node_modules/typescript/bin/tsc --noEmit --incremental --tsBuildInfoFile temp/tsconfig.tsbuildinfo`
and Prettier's check on general.spec.ts. All passed. The generated array
assertion uses an unnecessary `as any` cast.

Approved xMind command `2a446a0cef8d033c1ba06d572fd07565` ran
`npm test -- shared` in vue-benchmark. The command receipt recorded
exit 0 and 90 passed. Both the active chat and Activity showed 90 passed
and 0 failed. No extra task instructions were sent in this session.

The turn completed with three successful tool calls (read, edit, test),
two approvals and zero retries. The final Edge answer identified all three
behaviors and reported 90 passed. Session Metrics showed one turn, no failed
or cancelled turns, and the following counts matched the three saved
model usage events.

| Request | Input | Output | Cached |
| --- | ---: | ---: | ---: |
| 1 | 917 | 159 | 0 |
| 2 | 4,198 | 30 | 0 |
| 3 | 3,243 | 134 | 0 |
| Total | 8,358 | 323 | 0 |

Edge showed 8,681 total tokens, 2m 41.5s model time and 3m 2.3s total
turn time. The longest wait control expanded the table and focused
request 2 with 1m 3.8s to first token. This is one successful macOS
test addition on the existing assisted implementation. It does not
qualify new implementation generation or prove repeatability.

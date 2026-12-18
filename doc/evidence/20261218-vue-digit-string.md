# Vue multi-file test in external Edge

## Starting state

On macOS ARM64, the [CLI upgrade](20261218-cli-http-history.md)
was active. I selected the existing vue-benchmark workspace and used
`/new` in Edge. Session `8c9df7c64bd04449fc6cd47f21731e21` used
CantorServe gpt-oss-120b-4080x2 and Default permissions. Model first
output, idle, call and run budgets were 300, 60, 480 and 1,800 seconds.

Vue origin was https://github.com/vuejs/core.git at detached
50aaa3c75d4caed0a73b85e870ed907a76f9ec44. Six tracked files already
had edits. No root AGENTS.md was present. Node v26.12.0, Vitest 4.1.11
and TypeScript 6.0.3 were installed. The original shared suite had 90
passing tests in seven files. The incremental no-emit check passed.

| Input | SHA-256 |
| --- | --- |
| pnpm-lock.yaml | 83f705adfe4afebb862607a3b2940fc92e5707b002df59feff8be5c7a03845fe |
| git diff HEAD | 2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0 |
| Diff excluding the two targets | 982e919886c03a468fd01e3f73c22fd84121eb99756f6377541211c9fd1f3536 |
| packages/shared/src/general.ts | dbcb9fe1aa82f183aabfa148cf5a9604e5dc6fc38a4228350640e7273946f3fb |
| packages/shared/__tests__/general.spec.ts | b1bbe626b938eb69155ba9c11ed1a4b9c071347c67710af7f6062be39530d0c2 |

## First turn

> Add a public isAsciiDigitString(value: unknown): boolean helper to @vue/shared in packages/shared/src/general.ts. It should accept only nonempty primitive strings made entirely of ASCII digits, including leading zeros. Add unit tests in packages/shared/__tests__/general.spec.ts and run the shared tests. Preserve the existing changes.

Run `ad7127cb0571488bbc75240fc4b4212f` read general.ts and proposed
two new lines at line 54. I approved `8a1aacab3194d1fd2c57395d2ecfac04`.
The original source bytes were intact around the insertion. Command
`b2cbb2b182d30097e7e371bfdd40b9de` ran npm test -- packages/shared
in the workspace with exit 0 and the original 90 passes. An unsupported
append proposal before reading the test file failed at 122744. The
runtime recorded invalid_arguments and made no edit. The next request
read the file at 122762 and verified its original digest.

The next stream began output after 115,184 ms. Its separate edits
failed anchor verification at 122788. The runtime rejected the proposal
and started a bounded retry at 122792.

## Independent grading

The first build attempt lacked rollup on PATH. Exposing the local
node_modules/.bin fixed that. The combined format argument produced
only CommonJS so I ran the ESM build explicitly. The ESM import worked
with Node's module type detection warning. Both artifacts passed
65,571 runtime assertions each including every UTF-16 code unit
between two digits. The strict virtual consumer produced only the
expected TS18046 for trying to call a method on unknown. The signature
was a plain boolean with no type predicate.

Run from the Vue workspace after reviewing the generated code.

```sh
export PATH="$PWD/node_modules/.bin:$PATH"
node scripts/build.js shared --formats cjs
node scripts/build.js shared --formats esm-bundler
node node_modules/typescript/bin/tsc -p tsconfig.build.json --noCheck
TARGETS=shared node node_modules/rollup/dist/bin/rollup -c rollup.dts.config.js
node <<'JS'
const assert=require('node:assert/strict'),path=require('node:path'),ts=require('typescript')
const {isAsciiDigitString:f}=require('./packages/shared/dist/shared.cjs.prod.js')
assert.equal(typeof f,'function')
const yes=['0','000','1','9876543210','42','9'.repeat(50000)]
const no=['','\n','12\n','1\r','1\u2028','1\u2029','-5','+2','5.5','1e3','4 0',' 22','33 ','４','٠','2０','²','0x1','1\0',1,0,0n,null,undefined,true,Symbol(),new String('9'),['4'],{toString(){throw Error('coerced')}}]
for(const val of yes)assert.equal(f(val),true)
for(const val of no)assert.equal(f(val),false)
for(let i=0;i<65536;i++)assert.equal(f('3'+String.fromCharCode(i)+'4'),i>=48&&i<=57)
console.log(yes.length+no.length+65536,'runtime assertions passed')
const opts={strict:true,noEmit:true,skipLibCheck:false,types:[],module:ts.ModuleKind.NodeNext,target:ts.ScriptTarget.ES2022,moduleResolution:ts.ModuleResolutionKind.NodeNext}
const file=path.resolve('consumer295.cts')
const host=ts.createCompilerHost(opts),read=host.readFile,src="import {isAsciiDigitString} from './packages/shared'\ndeclare const x:unknown\nconst result:boolean=isAsciiDigitString(x)\nif (!isAsciiDigitString(x)) x.toFixed(1)\n"
host.readFile=p=>p===file?src:read(p)
const program=ts.createProgram([file],opts,host),errors=ts.getPreEmitDiagnostics(program)
console.log(errors.slice(0,4).map(e=>[e.code,ts.flattenDiagnosticMessageText(e.messageText,' ')]))
assert.deepEqual(errors.map(e=>[e.code,e.start]),[[18046,src.indexOf('x.toFixed')]])
const checker=program.getTypeChecker(),decl=program.getSourceFile(file).statements[0].importClause.namedBindings.elements[0].name
const sig=checker.getTypeAtLocation(decl).getCallSignatures()
assert.equal(sig.length,1)
assert.equal(checker.getTypePredicateOfSignature(sig[0]),undefined)
assert.match(checker.signatureToString(sig[0]),/^\(\w+: unknown\): boolean$/)
console.log('Strict consumer and signature passed')
JS
```

For the ESM pass, use the same assertions under NODE_ENV=production
with node --input-type=module. Import createRequire from node:module
and bind require to createRequire(import.meta.url) for the dependencies.
Load the subject with await import('./packages/shared/dist/shared.esm-bundler.js').

| File | SHA-256 |
| --- | --- |
| general.ts | efa3f9d70f931442870fc9977a85eb47642404763904ea2cddcba5309d4095cb |
| shared.cjs.prod.js | 13b6723e756379113c616fde7658e89269e99e39ec9f1377adbb09397672a719 |
| shared.esm-bundler.js | b944956cff11075b0bbe99199bf6055264d851a1f6c524d5770f0540e4dc8b91 |
| shared.d.ts | 3319d82ee174ee1a147916c17bca87a63c836fef680d8c6a3577c6eb31f1967c |

## Import and rejected replacement

The retry added the public import in operation
`6943d34ee6d056676bdc6523c3db04d0`. The file SHA-256 was
0fd5305ff1d4c293440a23f80ff9f3ed949ad86d39b689b2523c9209b8eff317.
At this point tsc correctly reported TS6133 at line 1, column 49.
The earlier 90 passes remained visible. I updated the renderer and
reloaded during the turn. Edge now showed that all test reports
predated the latest edit. Operation `f1acce1dadfaf67459379cec2226cf9a`
would have removed the header of an existing test and failed Babel
at line 91, column 1. I denied it. The timing notice persisted on the
cancelled turn. Edge reported seven requests, 29,041 input, 1,849
output, zero cached and 30,890 total in 11m 29.4s. The first attempt
did not finish unassisted.

## Assisted follow-up

> Update packages/shared/__tests__/general.spec.ts with a separate test for isAsciiDigitString using the existing import. Cover leading zeros, empty strings, mixed text, non-ASCII digits and non-strings. Keep all existing tests. Run the shared tests and report the result.

Run `03fc5a345ce641079c4673e6b8d515e3` read the file and received
HTTP 400 at 122862 with no provider error code. A controlled chat
peer reproduced native tool history on the text-only named-test path.
The focused request now uses the same bounded history and plain text
tool observations as discovery. The original journal remains intact.
The test checks streaming and JSON with prior rejected work. Separate
wire tests check that a saved implementation leads to a read suggestion
for an explicitly named, untouched test file before a command example.
This suggestion does not grant access or execute any tool.

The native build SHA-256 was
c67cafbe81287a3b713fc4bd188817e2a6df4deb5bca8dc983b885f7c3658be5.
The loaded chat.js SHA-256 was
1a1cdf0aae0a659c34edff61204cdce231be1c95c893efa7302962c17c54303c.
After a checked snapshot the Mac service restart retained 2,090 runs,
8,814 messages, 122,871 events and 1,238 operations. Edge restored the
cinema preview with HTTP 200 and 1,593 entries after approval
`5db68c1548dc6873967a152e34949656`.

Edit prompt restored the exact follow-up. After verifying equality
I sent it once in the original session. Run
`0eceaae7a35740c793bb55c20d576704` received HTTP 200 at 122888.
The additional failed turn changes the history. The provider's
original rejection cause cannot be established from the bare 400.

## Assisted recovery

Edge showed a parsed 26-line addition at line 80. I approved operation
`8d009770d18bdad099df13c656f0db1b` after checking the full original
prefix. xMind appended one test with 14 assertions. The resulting test
file SHA-256 was
372f7631d30ed2150f421c8a620bfc625ba51ce51b1f00bfdb967fa6d840c74d.
The implementation hash and the diff outside the targets stayed unchanged.

I independently ran `node_modules/.bin/vitest run packages/shared`
(91 passed in seven files) and `node_modules/.bin/tsc --incremental --noEmit`
(exit 0). I replayed the appended test in memory with the built CommonJS
export and five deliberately incorrect replacements. All 14 checks passed
on the export. Coercing values, accepting empty strings, accepting Unicode
decimal digits, checking only the prefix and rejecting leading zeros each
failed at least one assertion. No benchmark file was changed by the replay.

The xMind regression run passed 897 browser and editor checks and five
targeted native contracts. The controlled peer failed before the fix
when it observed native tool history on the text route.

After approval in Edge, xMind ran `npm test -- packages/shared` in
operation `0753bcd3756bbb056b4aeb42c8377664`. The captured exit code
was 0 with 91 passes and zero failures. The final answer matched at
event 123039 and the run completed at 123040. Edge showed three requests,
8,886 input, 408 output, zero cached and 9,294 total tokens in 4m 38.1s.

The installed CLI on an isolated SQLite snapshot passed the usage schema
and `Tools/check-session-usage.mjs --outcomes` checks. It matched Edge
across three turns and eleven requests including the cancellation and
HTTP 400. Ten reported usage with 37,927 input and 2,257 output tokens,
zero reported cached tokens and 40,184 total as a lower bound. One lacked
usage. Model time was 831,812 ms and elapsed time was 967,971 ms.

This verifies assisted recovery. The initial multi-file request still
needs a fresh unassisted pass on the revised build.

# Consumer behavior and retry after a save

This continues the [length-limit run](20261218-vue-length.md) in the same
Mac Edge session, using CantorServe gpt-oss-120b-4080x2, Default permissions,
the same Vue benchmark and unchanged model budgets.

## Controlled fault and local replay

The provider peer's /saved-retry stream returns an empty reply after a
successful edit. Before the change the JSON retry still contained the
pre-edit page. The peer failed with "Retry still includes pre-edit file".
On the new build the adapter keeps the original user instructions, edit
diff and receipt but omits the obsolete page contents. It marks the read
and write as earlier proposals. The peer then returned a test command,
which decoded as a proposal. The test does not launch npm. The ordinary
stream and local history retain the page. This test does not establish
why the real server returned empty content.

Run the native requested_source and chat_provider contracts plus
web_stream, web_request_queue and posix_commands with CTest. All five
passed. Negative fixtures cover wrong IDs, duplicate IDs, other paths,
other roots, explicit folder selection and failed reads or writes.

For a local replay I selected just the user, read, read result, edit and
save messages at sequences 8823–8827 and 8832–8836 from the benchmark
journal, with a minimal system instruction and read, edit and command
tools. I called text_actions with document_retry true and compared the
original read JSON to the rendered observation including its wrapper.
They went from 4,223 to 385 bytes and from 3,655 to 379 bytes respectively.
Both retained the exact write receipt and original in-memory messages.
Only the source edit prompted inspection of the unvisited test file.

## Mac restart

The checked idle snapshot passed quick_check. Before and after restart
the counts were 2,101 runs, 8,851 messages, 123,436 events and 1,248
operations. Runtime SHA-256 was
cdabe581e19a35d6b672e15679c19949ebe3b3626fa01edc558d50c571a90b6b.
The four served scripts matched the checkout. Preview operation
`3894cd84047f0fb8e57db77c768dd843` returned HTTP 200.

## Edge turn

Session `8c9df7c64bd04449fc6cd47f21731e21`, run
`3c54dc8a17564c07bab6381bad1cd60b`. Starting tracked diff SHA-256
adbe09cd42dfd7c59bb8d3459ba340f3397ca496ccc7410e63474f3e3b520028.
The two file hashes matched the previous report.

> Update packages/shared/__tests__/general.spec.ts with a separate test for a consumer using the public isAsciiDigitString export to filter an array of unknown values to ASCII digit codes at most four characters long. Verify the exact filtered list including leading zeros, duplicates and order. Cover mixed inputs, non-ASCII digits and overlong strings. Keep existing work and run the shared tests.

Independent check run from the workspace using the previously built
production package. Both the Node consumer and the strict TypeScript
consumer passed. The virtual file was never written.

```sh
NODE_ENV=production node <<'JS'
const ts=require('typescript'),assert=require('node:assert/strict'),path=require('node:path')
const file=path.resolve('packages/runtime-core/consumer303.cts')
const requirePackage=require('node:module').createRequire(file)
const {isAsciiDigitString:f}=requirePackage('@vue/shared')
const xs=['0007',9,'1','12345','09','0007','１２３','1234',true,null,'٩',undefined,'3.2','',new String('7'),'1']
assert.deepEqual(xs.filter(v=>f(v,4)),['0007','1','09','0007','1234','1'])
const opts={strict:true,noEmit:true,types:[],module:ts.ModuleKind.NodeNext,target:ts.ScriptTarget.ES2022,moduleResolution:ts.ModuleResolutionKind.NodeNext}
const host=ts.createCompilerHost(opts),read=host.readFile
host.readFile=p=>p===file?`import {isAsciiDigitString} from '@vue/shared'
declare const values:unknown[]
const codes:unknown[]=values.filter(x=>isAsciiDigitString(x,4))
// @ts-expect-error the callback returns boolean and does not narrow unknown
const strings:string[]=codes
// @ts-expect-error numeric length only
isAsciiDigitString("123","4")`:read(p)
const program=ts.createProgram([file],opts,host)
const diags=ts.getPreEmitDiagnostics(program)
assert.deepEqual(diags.map(e=>e.code),[])
assert.ok(program.getSourceFiles().some(f=>f.fileName.endsWith('/shared/dist/shared.d.ts')))
console.log('production consumer and declarations passed')
JS
```

Edge showed a 31-line insertion at line 118. I approved
`2e0680dd64a5b2f9560c996f0c0ea52a` after checking the existing file
was an exact prefix. The generated test uses the public source barrel
and an inferred readonly tuple of mixed values. It compares the entire
result including two identical strings. It does not itself type the
array as unknown[]. The independent consumer above checks that type.

Test SHA-256 became
01345b6a673b53aab7d973a0a52072956db401a9806dc47f57b39041bcba3354.
The tracked diff excluding that file retained SHA-256
1b649bdf07fcd1a8aaaaa1ac9eab8b181aeff4ab4c9a7970d9ae405f206fe624.
Independent `node_modules/.bin/vitest run packages/shared` passed 92
tests in seven files and `node_modules/.bin/tsc --incremental --noEmit`
exited 0. I transpiled the new test alone and replayed it in memory with
the production export and five variants. It passed the actual export
and caught ignoring the limit, strict inequality, accepting Unicode
digits, coercing input to string and excluding leading zeros.

I reloaded Edge during approval of `npm test -- packages/shared`.
The detailed panel collapsed. Review pending action showed the same ID
`af2cab23804d9f50cc0db9dc2cac8afc`, arguments, folder, remaining
countdown and pending state. I approved once. The journal showed one
run_process operation with awaiting approval at 123501, ready at
123502, executing at 123503, succeeded at 123512 and tool completion
at 123513. Edge showed exit 0, 92 passed and zero failed.

## Outcome

The final answer at 123631 matched the actual test result and 123632
completed the run. This consumer turn took one prompt and the ordinary
two approvals. Edge showed three model requests, 11,329 input tokens,
403 output tokens, zero cached tokens and 4m 15.0s elapsed.

The installed CLI replay on a private snapshot passed the usage schema
and check-session-usage.mjs with --outcomes. Edge and CLI agreed on
eight turns, 27 requests, three failures, two cancellations, four retries
and 26 requests reporting totals. Session lower bounds were 104,355
input, 5,443 output, zero cached and 109,798 total. Model time was
2,183,618 ms and turn time 2,403,778 ms.

The live consumer turn did not require a retry. The controlled empty
stream and replay establish the retry payload change only. Live recovery
from an empty post-save stream still needs separate evidence. The
previous assisted turns preclude counting this as a full Vue track pass.

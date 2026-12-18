# Vue optional length limit in Edge

On the same Mac, continuing the [digit helper session](20261218-vue-digit-string.md)
with xMind c86f5b5c, the same installed binary, default permissions,
CantorServe gpt-oss-120b-4080x2 and the existing Vue workspace.
The starting tracked diff SHA-256 was
88ae371fa0c56a5c6a1929fc08e7bb91357a4bf51574513a64609fd7be7f7f46.
The starting source and test hashes matched the end of that session.
Run `11fd03ac39b341daa66f118bd10ef716` began with one Send.

> Extend isAsciiDigitString in packages/shared/src/general.ts with an optional maxLength number. When supplied it must be a positive safe integer and the string must be no longer than that limit, otherwise return false. Keep existing one-argument behavior. Add boundary and invalid-limit tests in packages/shared/__tests__/general.spec.ts, preserve existing work and run the shared suite.

The old CommonJS production export passed the 65,571 one-argument
checks and failed the first overlength check, accepting '000' with
limit 1. The new cases use the same yes and no arrays from the previous
report and a separate oracle for bounded input.

```js
for(const limit of [undefined,1,2,3,4,4096,Number.MAX_SAFE_INTEGER,0,-1,1.5,Infinity,NaN,2**53,null,'3',true,3n,Symbol(),{valueOf(){throw Error('converted')}}]){
  for (const v of [...yes,...no,'001','01']) {
    const ok=typeof v==='string' && v.length>0 && !/[^0-9]/.test(v)
    assert.equal(f(v,limit),ok && (limit===undefined || Number.isSafeInteger(limit)&&limit>0&&v.length<=limit))
  }
}
console.log('bounded checks passed')
```

I approved `4c0178faa8bcbf42420d7753d69ef113` after reviewing the
replacement of the two original lines with 15 lines. No other source
bytes changed. I ran the previous report's build commands for CommonJS,
ESM and declarations, then the old and new assertions on both exports.
Both passed. Node emitted its module type detection warning for ESM.
The strict consumer also assigned the result of the two-argument call
to boolean, required a type error for a string limit via @ts-expect-error
and checked the optional number parameter. The only unsuppressed
diagnostic was the intended TS18046 from the original negative case.

| File | SHA-256 |
| --- | --- |
| general.ts | 64bfd15b6accadb8c930c2e9d5f047b533f110be7a21199087165fd2ef2b726b |
| shared.cjs.prod.js | 4886a910760cbf42291f14d098e2dc53981902d6909bf97ae1d42e19d941f6e1 |
| shared.esm-bundler.js | e6c44fe00e7cd80ede9b7b06de61f9cecff0647e6c595941ab3dbdc57f42312b |
| shared.d.ts | c9f47739536066fb800501f8df7fdf432a18d3c0851ba5bb36a5cfca61c54958 |

## Partial failure and restart

After the save the model reported 52 output tokens without usable text
(event 123104), then 46 on its empty non-streaming retry (123113).
The run failed at 123115. No test file edit or test execution followed.
A separate controlled reproduction found that explicit test instructions
with qualifiers were missing the named read suggestion. This does not
establish why the provider returned empty replies.

The new request contract failed before the change at line 2570.
After the change, the requested source, web stream, web request queue,
POSIX commands and chat provider contracts passed. The adapter recognizes
direct qualified test instructions with one path, including Markdown
code spans. A proposed read still requires a permitted read tool and
an untouched named target. No change was made to permissions.

I stopped the managed preview through its owner session, verified idle
state and a SQLite snapshot, and updated the service to SHA-256
82ec13bc48c6190e236c569b5e1c7c851a4df2c2dd4d4eced216c4028274aafe.
Counts stayed at 2,094 runs, 8,829 messages, 123,122 events and
1,242 operations. Edge restored the preview through operation
`eaf426b52f4d6a091bc9f5ba4ff5ecfc` with HTTP 200 and 1,593 entries.
Edit prompt returned the identical text. I submitted it once as run
`12c120eaa5d040daae55b8aa4bd106e4`. The existing saved edit makes
this a recovery attempt, not an independent qualification run.

The next stream was empty (123146). A non-streaming retry selected
the test file and read its 105 lines at 123159 with the original digest.
I approved `b45d9102b21ee14f9971bb13afb0a3cb` in Edge. The insertion
at line 105 added seven assertions inside the existing test. SHA-256
8af13653beadad372e628540d56990b5271b45f8c867e3325c6e1cffedb088c5.
The diff outside the targets matched the previous report.

Independent Vitest passed all 91 tests and TypeScript passed. A TypeScript
compiler host stripped the four new suppression comments in memory and
found no diagnostics. The 21 helper assertions failed on implementations
that ignored the limit, required strict inequality or allowed unsafe
integers. A mutant allowing fractions survived. The sample '123' exceeds
1.5 regardless of integer validation. The held-out cases reject that
mutant. Another empty stream followed the save at 123188.

The JSON retry was empty at 123197. The failure at 123199 is retained.
xMind had not executed the suite in either length-limit attempt.

## Review and follow-up

The review UI previously said only that Babel parsed the proposal.
The new check compares counts of @ts-ignore and @ts-nocheck in parsed
comments. It is advisory. It does not count quoted examples or detect
relocations that leave counts unchanged. The new fixture failed before
the change. All 897 web and editor tests passed after the change.

Refreshing the cached assets retained 2,097 runs, 8,838 messages,
123,206 events and 1,244 operations. Served chat.js SHA-256 was
a5df860c53a283158d9616eb11072a570978ebaa55e593c57b0096d3cc9075d9.
Preview operation `e35a39ae8e7434e256c441f5cde54b0a` returned HTTP 200.
In external Edge, the saved diff showed the new warning for four
additional @ts-ignore comments. I sent this follow-up as
`5652a7615ef9484da07869a4048e370b`.

> Clean up packages/shared/__tests__/general.spec.ts. Remove the four unnecessary @ts-ignore comments. Make the fractional maxLength test isolate the integer rule by using a string shorter than the fractional limit. Keep all other assertions. Run the shared suite and report the outcome.

I denied `00d683779a8a035aa9b55cc71b3cc5a2` because the proposed
two digits still exceeded 1.5. The test digest stayed unchanged.
I then sent the following correction in run
`ae2a19bdc1dc46deb901ed91ad5ba576`.

> Two digits still exceed 1.5. Update packages/shared/__tests__/general.spec.ts to use a single ASCII digit for the 1.5 case and remove the four @ts-ignore comments. Keep the other assertions unchanged. Run npm test -- packages/shared and report the result.

I approved `3f137ea915282108272b8eb6c7a22a75`. The one-digit assertion
now fails the fraction-accepting mutant. All four mutants failed at least
one of the 21 helper assertions. No suppression remained. Independent
Vitest passed 91/91 in seven files and the incremental no-emit TypeScript
check exited 0. The final test SHA-256 was
099a2e925a36a7b829a88f50f2b94c9d7343c5d6c35ae337f9ae5271613b2a43.
The source and diff outside the two target files stayed unchanged.

## Result

After review, operation `a1e17436b26e244d0b40a7d67a595f45` ran
`npm test -- packages/shared` in the benchmark. Edge showed exit 0,
91 passed and 0 failed. The answer matched at 123428 and the run
completed at 123429. This last turn used three requests, 12,351 input,
393 output and 0 cached tokens in 4m 10.9s.

The installed CLI against a private snapshot passed the usage schema
and check-session-usage.mjs with --outcomes. Edge and CLI agreed on
seven turns, 24 requests, three failures, two cancellations, four
retries and 23 reported usage records. The lower bounds were 93,026
input, 5,040 output, zero cached and 98,066 total tokens. Model time
was 1,967,505 ms and elapsed time was 2,148,819 ms. Edge reported
five empty replies accounting for 247 output tokens. The missing
content and usage alone do not explain the provider's internal cause.

The corrected work passes the independent checks with assistance.
The original extension request failed. No unassisted pass is claimed.

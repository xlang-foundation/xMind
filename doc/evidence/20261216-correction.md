# Correcting a diagnosis from measurements

Use the [Vue session and runtime probe](20261216-multi-range.md) in external
Edge on the Mac, Default permissions and CantorServe gpt-oss-120b-4080x2.

> I measured the failing Vue case. The WeakRef cleared, dep.sc stayed at 1, dep.subs was empty, and removeSub was called zero times, soft or hard. Stopping a separate effect recorded one hard removal. Based on this evidence, correct your last diagnosis and explain what a safe fix must preserve in three sentences. No tools.

## Baseline

Run `6d781b3c018f45779708de7ba1746be6` finished in 1m 6.6s. Its single
request used 2,599 input, 234 output and zero cached tokens (event 64733).
No tool activity occurred. The reply accepted zero removals but invented
a pause by a GC runner. It also proposed only releasing the last counted
subscriber, which could leave stale counts when a dependency is shared.

## Checks

For a correction, look for a clear distinction between a measured
observation and a proposed mechanism. A correct diagnosis needs no
unobserved callback. A safe implementation must preserve live subscribers,
avoid double release and avoid retaining the object being collected.

The new requested-source contract failed before the fix (791). Only
the final excerpt carried absolute line numbers. The updated CantorServe
adapter also numbers earlier eligible reads of the current inspection
when each receipt matches its adjacent call and path. Tests cover the
normal and document retry paths, old turns, editable requests, mismatched
paths and IDs, and preservation of canonical messages (792). The POSIX
no-tools projection labels earlier assistant claims as unverified and
preserves paired tool results (793).

## First comparison

All 11 selected native tests passed (794). After installing the build
(795), I used Fork before this message on the baseline prompt and sent
the same text in Edge. A read-only SQLite comparison by message position
confirmed identical roles and payloads through the question for all
112 messages (44 assistant, 23 tool and 45 user).

Run `cb023aa18c4142a9990e800b68ab651c` completed in 1m 15.2s with
2,686 input, 249 output and zero cached tokens (event 64948). There
were no tools. The reply still claimed a GC runner paused the effect.
The warning alone did not correct the diagnosis.

## Second comparison

A regression for the wire projection failed at trial 797. The revised
projection (798) keeps the last answer under review and omits older
standalone assistant prose for explicit requests to correct, revisit,
recheck, revise or reassess the last or previous diagnosis without tools.
It retains user and tool messages and leaves stored history untouched.
The phrase matcher is limited to English and prompts up to 4,096 bytes.
This tradeoff can omit useful older assistant context during a review.
Ordinary recall prompts retain the older text.

**Rejected experiment.** The experimental build passed 11 checks (799)
and was installed for trial 800. The second fork reproduced all 112
original messages through the prompt. Run
`d8af7dd210d64c4c8efc0e3485893f9a` completed in 1m 21.9s, with 3,486
input, 186 output, zero cached tokens and no tools. It incorrectly said
a soft unsubscribe occurred. The projection lost context without fixing
the error. I removed that experiment and its phrase matcher, checked
the source against the trial 794 manifest and restored that tested
binary (802) after the editor helper exited. Its SHA-256 is
`5953832d03112df55e08e32e5ee3d636913f5b0faa98a5d1c306a2fc6b9690fb`.
Earlier claims remain labeled and stored. No diagnostic accuracy gate
is claimed from these trials.

## Read access after the no-tools turn

> Read lines 73–82 of packages/reactivity/src/computed.ts, lines 207–216 of packages/reactivity/src/dep.ts, and lines 451–463 of packages/reactivity/src/effect.ts. Cite the exact line numbers for the initial flags, count increment, tracking guard, flag reset and soft call. Which of those can explain a count of one with no linked subscribers? The trace recorded zero calls to removeSub. Keep it under 100 words. No edits or commands.

Run `47427f70b51e42ca9cd16fd6f25f6b46` in the second fork showed all
three reads in Edge before the reply. SQLite receipts matched the paths,
offsets, counts and SHA-256 of the files on disk. Independent checks from
the Vue root give the five expected lines in order.

```sh
sed -n '78p' packages/reactivity/src/computed.ts
sed -n '208,209p' packages/reactivity/src/dep.ts
sed -n '454p;458p' packages/reactivity/src/effect.ts
```

The completed answer cited all five locations correctly and identified
the increment before the tracking guard as sufficient to explain the
count. The guard excerpt omitted its trailing opening brace. This is a
citation check, not proof of exact byte reproduction or a GC repair.
Edge reported one request in 1m 24.6s. Event 65360 confirmed 2,477 input,
376 output, zero cached and 2,853 total tokens. Exactly three tool calls
completed. No commands or writes occurred. The tracked Vue aggregate
remained `26bc7a232ffdef5906f0357e3c7a50dce86dd7adf03c09139e14450a33fb9c71`.

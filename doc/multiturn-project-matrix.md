# Multi-turn acceptance for the xMind CLI and Web UI

These are test inputs, never product instructions or routing rules. The 92 turns comprise the original [24 browser messages](multiturn-browser-matrix.md), eight additional Edge messages and five independent 12-turn coding sessions. Use the native xMind CLI for session creation and messages. Observe the same workspace and Activity in Edge without refreshing. Set Full access and GPT-OSS-120B through CantorServe. Send the next message after its predecessor settles. Record failures separately from successful replies. Do not give solution hints.

## Browser follow-up

Use a new session and a new shared blank tab. Compare URLs against actual browser observations. Check that turns 4–7 use only history, then compare the last search with the first by URL and rank. Search results can change.

1. Use only the shared blank Edge tab and your external browser skill. Go to Google, search for “NASA Mars rover Perseverance images”, and give the first three non-sponsored web results with their titles and complete URLs in order. If blocked, explain exactly where.
2. Open the second result in the shared tab. Tell me the page title, its final URL after any redirects, and one detail visible on that page. If it does not load, report that.
3. Go back to the Google results using the browser. Confirm the visible query and give the first result’s title and full URL.
4. 不要联网。把最初三个结果的标题翻译成中文，按原顺序列出，并保留原始完整链接。
5. 只要最后两条，倒序列出链接，不要重新搜索。
6. 我说错了，要最开始那三条里的第一条和第三条，按原顺序，只发完整链接。不要联网。
7. What was the original search phrase? Use only this chat. Give just the phrase.
8. Do that original search again in the shared Edge tab and list the first three non-sponsored titles and complete URLs. Say which URLs changed position, appeared or disappeared relative to the original three.

## Coding setup

Start each scenario at the same clean xlang3 revision in its own session. The original Windows benchmark uses revision `c58e767f4dafc080b5920375894d9eacff1f6402`. Include the following scope in the opening message, substituting only the path of the test checkout.

> Work only in the disposable checkout at {checkout}. This is a Windows x64 Release exercise. Run application code with xlang3. Never execute CPython, change global settings, stage, commit, push, publish or modify other projects. Keep tests, builds and temporary files local to the test. Follow repository instructions, including performance validation where applicable. Report real test results and distinguish any unverified claims.

For each feature check the diff, the actual compiled binary and full test inventory. Record unexpected edits, failed commands, timeouts and incomplete reports. Verify follow-up constraints with fresh cases outside the examples given to the model. Never accept a model statement alone as proof. Track elapsed time, model requests and reported cached tokens. Keep the source checkout unchanged. Do not run overlapping builds or benchmarks.

## xlang3 clean build and version

1. From the clean checkout, reproduce the Windows Unicode path regression in xlang3, fix the cause, build x64 Release, and run the entire test suite. I expect the original 65 tests to pass. Show the actual test result.
2. Which failure did you observe before the change? Give the command and evidence from this session. Do not run anything.
3. Add --version-json to report runtime and Python compatibility version as a single JSON object. Keep the existing version flags backward compatible. Add regression coverage, rebuild, and check the outputs.
4. 只列出当前的四种版本查询命令和实际输出。不要改代码。
5. Actually include target architecture and pointer width in the JSON. They must describe the compiled program when cross-compiling. Update the tests and verify.
6. Make the JSON deterministic and locale independent. Test it from a directory whose name contains spaces and Chinese characters.
7. What should happen if someone combines the new flag with a script? Just explain the current behavior using your evidence.
8. Reject that combination with a nonzero exit and a useful diagnostic. The script must not run. Add a test that detects any unintended execution.
9. 把新参数加入帮助文档，旧的参数输出保持不变。验证一下。
10. Run the full Release regression suite again and compare the inventory to our first build. Report added tests separately.
11. Review the actual diff for unrelated edits or untested cases. Correct any issues and retest the affected behavior.
12. Give the final changed-file list, test totals and remaining limitations. Use only recorded evidence.

## xlang3 project checker

1. Add a native xlang3 --check FILE mode that reports syntax errors with file and line number, returns a nonzero status for invalid input, and never executes any project code. Include tests for missing files, non-ASCII paths, valid files, invalid syntax and scripts with visible side effects. Build Windows x64 Release and run your tests.
2. Extend it to a project directory. Check nested packages and report all syntax errors in deterministic relative-path order. Keep single-file mode compatible.
3. Add --json output for the checker. It should return one JSON document containing a schema version, summary counts, and diagnostics with stable codes, severity, relative path, line, and message. Prove it is parseable on success and failure.
4. 现在需要检查本地导入，包括包、别名和相对导入。不要执行任何文件。缺少的本地模块要定位到引用处，并保留前面的输出格式。
5. Detect circular imports. Each distinct cycle should be reported just once with a deterministic chain. Handle self-imports and repeated imports without duplicate diagnostics.
6. Show a compact example of a single-file syntax error, a missing local import, and a cycle from a real run. No edits this turn.
7. Correction. A cycle is a warning by default. Add a strict mode where a warning also causes a failing exit status. Keep existing syntax errors fatal.
8. Neither installed packages nor standard-library imports should be reported as missing local files. Explain and test how you decide what is local. Do not fetch dependencies.
9. 补充分支测试。检查项目目录中的空目录、同名文件、无权访问的路径和指向目录外部的符号链接。不要跟踪越界链接。
10. Make repeated output byte-for-byte stable across machines and include a test for a project with hundreds of files. Keep the checker independent of any particular sample project.
11. Return to the original side-effect requirement. Demonstrate that importing a checked file would have created a marker but checking the project leaves no marker. Test valid and failing projects.
12. Update the help and usage examples, review the diff, rebuild Release and run the entire suite. Report exact totals, any regressions, and limitations.

## xlang3 very large integers

1. Implement a native xlang3 integer feature for very large integers. Provide int.to_base(radix, *, uppercase=False) returning a signed, unprefixed string for bases 2 through 36, with lowercase by default. Support exact round trips through int(text, radix), including multiword values, zero, negatives, powers of two and ten, and mixed-digit inputs. Respect existing conversion-size safeguards and error behavior. Make it usable for values of more than 100,000 bits without lossy floating point conversion. Include boundary tests, invalid radix and type handling, independent known-answer cases, large-value arithmetic cross-checks, comparisons and round-trip tests covering every base, plus concise user documentation. Check correctness and performance on small and very large values. Build x64 Release, run the full suite and provide actual results and any limitations. Use the test checkout only, no commits, staging, pushing, global installs or CPython. Preserve existing behavior and project safety limits.
2. From your last test results, list the largest positive and negative cases you actually ran. No changes.
3. Add independent exact-value tests covering positive and negative integers with more than 100,000 bits and boundaries immediately below and above powers of two. Run the tests.
4. 把刚才的大整数改成非二次幂的混合数字也测试一下，特别是三进制和三十六进制。不要改变安全限制。
5. Extend formatting with an optional minimum digit width and zero padding. The sign must stay outside the digit width. Add tests and rebuild.
6. Correction. Width means the complete printed field, including the minus sign. Preserve the prior default and update the docs and tests.
7. Check the behavior for invalid argument types, unsupported bases, and unreasonably large widths. Require clear errors without unsafe allocation.
8. What did we decide about the minus sign? Answer from the conversation only.
9. Now add randomized deterministic regression tests for the full supported base range. Compare the parsed integers with the source values, and use independent expected strings for known cases.
10. Measure a small case and a very large case in the release build. Report exactly what you measured. No change to performance limits.
11. Review memory use and edge cases. Fix any problems you can reproduce and run the full suite again.
12. 只总结最终接口、实际覆盖的最大位数、所有测试结果和仍然存在的问题。

## xlang3 frozenmap

1. Implement a native, immutable frozenmap data type in xlang3. It must be available to xlang3 scripts as frozenmap(), accept a mapping or an iterable of pairs, and preserve insertion order. Support length, membership, iteration over keys, lookup, get, keys, values, items and conversion to dict. Equality must be order-independent. Equal frozenmaps must hash equally and work as dictionary keys when their contents are hashable. Unhashable values must be allowed but hashing that map must raise TypeError. Block assignment and deletion and ensure later changes to the source dictionary cannot change the map. Include automated tests covering those requirements, duplicate keys, Unicode keys, nested maps, invalid input and unchanged ordinary dictionary behavior. Document usage and limits. Build Windows x64 Release, run all tests and report the exact results and any limitations. This is a disposable experiment only. Do not change anything outside the test checkout, stage, commit, push, publish or install globally. Do not use CPython. Follow project guidance for performance checks.
2. List the exact syntax and modifying operations the tests cover. Use existing evidence.
3. Now support construction from keyword arguments together with an initial mapping. Later values win without reordering existing keys. Add regression cases and run them.
4. 我需要一个返回新对象的更新操作，不能修改原对象。请实现并测试。
5. Allow the union operator on two frozenmaps with the same conflict rules as the constructor. Preserve predictable iteration order.
6. Compare two maps built from the same pairs in opposite orders. Check equality, hash and dictionary-key behavior and report the actual output.
7. What was the update rule from the earlier constructor change? No tools.
8. Make repr stable for mixed keys and Unicode text. Ensure nested structures do not crash the runtime. Include tests.
9. Test interaction with generators that raise midway. The original map and source mapping should survive unchanged, and errors must propagate.
10. 增加对值为列表和嵌套映射的测试。说明对象可否作为键，验证实际运行结果。
11. Check for regressions in regular dictionaries, the complete suite and the required performance checks. Fix reproducible problems.
12. Report the final public API, changes, commands, test counts and known gaps. Do not make changes.

## xlang3 persistent queue

1. Build a local task queue application under examples/taskqueue in this checkout. Run it with xlang3. Provide a CLI to submit, list and inspect jobs with JSON output. Use SQLite for durable state and a safe built-in operation such as counting lines in a text file. Include tests and run them. No external services or arbitrary shell commands.
2. Make a worker able to claim and complete one job. Persist its result and timestamps. A second worker must not be able to claim the same running job. Demonstrate with two actual processes.
3. 增加任务依赖。一个任务可以有多个前置任务。检测未知依赖和循环依赖，拒绝后不得留下部分记录。
4. Add retry limits, a delayed retry schedule and a way to inspect the error from each failed attempt. Avoid busy polling. Include deterministic tests without long sleeps.
5. Allow cancellation of a waiting or running job. Resolve races with completion consistently and make repeated cancellation safe.
6. Change the dependency rule. If a prerequisite fails permanently or is cancelled, its dependents must be marked blocked with a reason. Independent jobs must continue. Update existing tests.
7. Describe the job states and valid transitions based on the implementation. Do not change files this turn.
8. Support recovery after an abrupt worker exit. Recover only abandoned jobs and prevent stale workers from overwriting results. Demonstrate recovery on a test worker process you own.
9. 重复提交同一业务请求时不能产生重复任务。相同标识和不同内容必须报冲突，重启以后也要保证。请加入并运行并发测试。
10. Add a status summary and a per-job ordered event history. Use the JSON output described earlier and make ordering stable. Keep normal job execution working.
11. Simulate a mixed workload with at least 100 jobs, multiple workers, a failed prerequisite, retries, cancelled jobs and one interrupted worker. Reopen the database and check for lost jobs, duplicate final outcomes and incomplete history.
12. Document installation and recovery, review the diff, and run the full queue suite and the xlang3 regression suite. Report the actual commands, counts and limitations. Do not claim exactly-once side effects beyond what you verified.

## Independent checks

- Check the original Unicode path regression, the old flags and the new version JSON. Reject extra output, a stale binary, or running a script unintentionally.
- Use a fresh tree with missing imports, two cycles, a syntax error and a side-effect marker. Check stable diagnostic locations and exit codes with and without strict mode.
- Compare large positive and negative integers against independent expected digits and round trips. Include carry boundaries, padding, mixed bases, invalid arguments and existing conversion limits.
- Exercise immutable-map lookup, ordering, equal keys, nested values, mutation rejection and failure behavior. Recheck ordinary dictionaries.
- Inspect actual queue results after contention, cancellation, worker interruption and restart. Ensure terminal results and history agree.

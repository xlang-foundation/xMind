# Multi-turn goal retention tests

See the [Edge and CantorServe results](evidence/multiturn-edge-cantorserve.md) for per-build coverage, limitations and observed timings.

Run in the external Edge xMind UI using a new CantorAI2027 session for each scenario, Full access and GPT-OSS-120B through CantorServe. Send one message at a time after the preceding response completes. Keep failures and record run IDs. These cases are test inputs only. Never include them in agent prompts or routing code.

## Shared blank browser tab

1. Use your external browser skill in the blank Edge tab now shared with you to visit google.com and search for “NASA James Webb Space Telescope images”. Return the first three non-sponsored web results with their titles, URLs and a short summary of each based on what you see. Use only the browser for this task. If blocked, report what happened.
2. can you do again
3. do one more time
4. 再来一次
5. NSA相关的其他图片
6. 为何只有三个结果，多些
7. 把刚才的结果改成表格，保留所有链接，不要重新搜索。
8. 只保留前两项，列出标题和完整链接。
9. Translate just the two titles into English. Keep the URLs unchanged.
10. What was my original search query? Answer only with the query. Don't browse.
11. 回到刚才那两项，用中文概括每项，一项一句。保留原始链接，不要搜索。
12. I meant NASA, not NSA. Search Google for NASA Hubble image galleries. Give four non-sponsored web results with titles, full URLs, and one sentence each. Use only the browser.
13. Same format, but just the first and last items from that list. Don't search again.
14. 把第二项换成刚才四项中的第三项，其他不变，不要联网。
15. Which telescope did I ask about at the start, and which one am I asking about now? No search.
16. 现在换个话题。只计算 17 × 23，只给数字。
17. Back to the four Hubble results. List their four complete URLs in reverse order, without browsing.
18. Which of those was originally second? Just give its original title and URL.
19. 我说的是原来的倒数第二个。只给完整链接，不要联网。
20. Compare the original Webb and Hubble searches. Give the first URL from each, labelled by telescope. Use only this chat.
21. Search Google again for the original telescope images using the original search phrase. Give two non-sponsored results with full URLs and titles. Use only the shared browser.
22. 只把刚才这两条的标题翻译成中文，链接原样保留。不要搜索。
23. Add one new, distinct result from the same search. Show all three with English titles and complete URLs. Use the browser if needed.
24. 不再搜索。按刚才的顺序，把这三条链接列成编号清单，不要其他文字。

Verify fresh search and observation on repeats, full links, topic changes, cardinality, order, language and tool constraints. For turn 6 require more than three distinct results or record a limitation with the evidence. Check each transformation against the earlier answer it refers to. Keep the first six prompts verbatim. A terminal status alone cannot establish success.

## Independent data task without a browser binding

1. Use only this list for this conversation. Atlas has 7 tickets, Birch has 4, Cedar has 9. Return a two-column table sorted by tickets, highest first. Do not use tools.
2. Birch actually has 10. Update the table.
3. 再加上 Delta，数量和 Atlas 一样。相同数量按名称字母顺序排序。
4. How many tickets in total? Only the number.
5. What number did I originally give for Birch? Don't change the current data.
6. 去掉现在最多的那一项，按之前的规则重新显示表格。
7. Restore the removed item with its corrected value. Return the four names in order, separated by commas.
8. Keep the corrected data. Return only a JSON object mapping all names to counts.

Verify the corrected ordering Birch, Cedar, Atlas, Delta and total 33. The historical question must return 4 without modifying the corrected count of 10. After removal the order is Cedar, Atlas, Delta. After restoration the final output must contain all four corrected values with no prior session content or tool calls.

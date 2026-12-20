# File read visibility during a provider outage

In external Edge on macOS, use the existing Vue benchmark and Default
permissions with CantorServe gpt-oss-120b-4080x2. Ask the following.

> Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.

Before the change the failed card showed HTTP 503 without the file.
After reloading that saved turn it showed the same HTTP error followed
by “Last read · tsconfig.json · lines 1–41”. A fresh session in the same
workspace showed the file during the wait and after failure. Send returned.
Metrics showed one failed request and unknown tokens. The Mac journal
recorded read_file completion at sequence 137750, model start at 137752,
HTTP 503 at 137754 and provider_http_error at 137756. The provider did
not answer the question. Successful provider recovery remains unverified.

Run the following from the repository root for deterministic coverage.

```sh
node --test --test-name-pattern='provider interruption retains|timeout follow-up uses' extensions/vscode/tests/renderer.test.js
```

Both tests failed before the change and passed afterward. The renderer
rejects foreign, stale, invalid and later read labels and clears the label
on reset. A 503 after confirmed commands can offer a draft for review.
Drafting makes no submission. A read by itself does not qualify for that
action. This draft path was tested with fixtures.

All 1,213 browser and editor tests passed with no skips on macOS.
The Linux ARM64 guest web_ui check passed with the updated chat script
and Edge 159.0.4402.72 on the Mac. This guest check covers startup,
workspace, composer, Activity and Metrics only.

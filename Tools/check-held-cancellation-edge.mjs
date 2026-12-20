// Live Mac benchmark. Only the response to our own queue DELETE is dropped.
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(process.cwd() + "/package.json")(
  "playwright-core",
);
const [workspace, file] = process.argv.slice(2);
const original = readFileSync(join(workspace, "tsconfig.json"));
const db = new DatabaseSync(file, { readOnly: true });
const browser = await chromium.launch({
  channel: "msedge",
  headless: false,
  args: ["--use-mock-keychain"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1480, height: 920 },
  });
  page.setDefaultTimeout(15000);
  await page.goto("http://127.0.0.1:56384/ui/");
  await page.waitForFunction(
    (w) =>
      document.querySelector("#workspace-label")?.title === w &&
      document.querySelector("#sessions").value,
    workspace,
  );
  const sessions = page.locator("#sessions"),
    prompt = page.locator("#prompt"),
    send = page.locator("#send");
  const old = await sessions.inputValue();
  await prompt.fill("/new");
  await send.click();
  await page.waitForFunction(
    (old) =>
      document.querySelector("#sessions").value &&
      document.querySelector("#sessions").value !== old,
    old,
  );
  const id = await sessions.inputValue();
  const runs = () =>
    db.prepare("select id,state from runs where session_id=?").all(id);
  const queue = () =>
    db
      .prepare(
        "select id,state,content,run_id from session_inbox where session_id=?",
      )
      .all(id);
  assert.equal(runs().length, 0);
  assert.equal(queue().length, 0);
  console.log("New session", id);
  await prompt.fill(
    "Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.",
  );
  await send.click();
  await page.waitForFunction(
    () =>
      document.querySelector("#send").textContent.includes("Queue") &&
      !document.querySelector("#prompt").value,
  );
  const question =
    "Read only the root tsconfig.json. What is moduleResolution? No edits or commands.";
  await prompt.fill(question);
  await send.filter({ hasText: "Queue" }).click();
  const row = page.locator("#inbox-status .inbox-row");
  await row.waitFor();
  const [queued] = queue();
  assert.equal(queued.content, question);
  assert.equal(queued.state, "queued");
  console.log("Queued", queued.id);
  for (
    let i = 0;
    i < 610 && ["queued", "running"].includes(runs()[0]?.state);
    ++i
  )
    await page.waitForTimeout(1000);
  const [run] = runs();
  assert.equal(run.state, "failed");
  await row.getByText(/An earlier turn failed/).waitFor();
  const failure = JSON.parse(
    db
      .prepare(
        "select payload from events where run_id=? and kind='run.failed'",
      )
      .get(run.id).payload,
  );
  console.log("First turn", run.id, failure.reason, failure.status);
  assert.equal(failure.reason, "provider_http_error");
  assert.equal(failure.status, 503);
  await page.reload();
  await row.getByText(/An earlier turn failed/).waitFor();
  assert.equal(await sessions.inputValue(), id);
  const methods = [];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Fetch.enable", {
    patterns: [
      {
        urlPattern: "*/sessions/" + id + "/inbox/" + queued.id,
        requestStage: "Response",
      },
    ],
  });
  const codes = [];
  cdp.on(
    "Fetch.requestPaused",
    async ({ requestId, request, responseStatusCode }) => {
      methods.push(request.method);
      codes.push(responseStatusCode);
      console.log("Receipt transport", request.method, responseStatusCode);
      if (
        request.method === "DELETE" &&
        responseStatusCode >= 200 &&
        responseStatusCode < 300
      )
        await cdp.send("Fetch.failRequest", {
          requestId,
          errorReason: "ConnectionReset",
        });
      else await cdp.send("Fetch.continueRequest", { requestId });
    },
  );
  await row.locator(".inbox-cancel").click();
  await page.getByRole("button", { name: "Edit cancelled prompt" }).click();
  assert.equal(await prompt.inputValue(), question);
  assert.deepEqual(methods, ["DELETE", "GET"]);
  assert.deepEqual(codes, [204, 200]);
  assert.deepEqual(
    queue().map((row) => ({ ...row })),
    [{ ...queued, state: "cancelled", run_id: null }],
  );
  assert.deepEqual(runs(), [run]);
  assert.equal(
    db.prepare("select count(*) n from operations where run_id=?").get(run.id)
      .n,
    0,
  );
  assert.deepEqual(readFileSync(join(workspace, "tsconfig.json")), original);
  console.log("HELD CANCEL PASS", browser.version(), methods.join(" "));
} finally {
  db.close();
  await browser.close();
}

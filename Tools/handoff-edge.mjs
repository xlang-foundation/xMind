import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
export async function handoffEdge(chromium, { nodePath = "/usr/bin/node", port = 56385 } = {}) {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--use-mock-keychain"],
  });
  const p = await browser.newPage({ viewport: { width: 1500, height: 940 } });
  p.setDefaultTimeout(7500);
  try {
    await p.goto("http://127.0.0.1:" + port + "/ui/");
    let session, first;
    const allow = async (name, ...targets) => {
      await p
        .getByText("Review pending action", { exact: true })
        .first()
        .click();
      const button = p.getByRole("button", { name, exact: true });
      await button.waitFor();
      const active = await p.locator("#sessions").inputValue(),
        run = await p.locator("#runs").inputValue();
      if (!session) {
        session = active;
        first = run;
      } else {
        assert.equal(active, session);
        assert.notEqual(run, first);
      }
      const section = button.locator(
        "xpath=ancestor::section[@data-operation-id]",
      );
      const visible = await section.innerText();
      const operation = await section.getAttribute("data-operation-id");
      assert.ok(operation);
      if (name === "Allow command") {
        const argv = visible.match(/Executable and literal argument vector\s*(\[[^\]]+\])/);
        assert.ok(argv, "Missing literal argument vector");
        assert.deepEqual(JSON.parse(argv[1]), [nodePath, "--test", ...targets]);
      } else assert.ok(visible.includes("Math.max"));
      for (const path of targets) assert.ok(visible.includes(path), "Missing approval target " + path);
      assert.equal(await p.locator("#access-mode").inputValue(), "default");
      console.log(
        "EDGE approve " + JSON.stringify({ session: active, run, operation }),
      );
      await button.click();
      await p.locator('section[data-operation-id="' + operation + '"]')
        .getByRole("button", { name, exact:true }).waitFor({state:"hidden"});
    };
    await allow("Allow creation", "clamp.cjs");
    await p.getByText("Created clamp.cjs.", { exact: true }).first().waitFor();
    await p
      .locator("#prompt")
      .fill(
        "Run node --test clamp.test.cjs and report the result. Do not edit any files.",
      );
    await p.locator("#send").click();
    await allow("Allow command", "clamp.test.cjs");
    await p.getByText("Five tests passed.", { exact: true }).first().waitFor();
    await p.locator("#prompt").fill(
      "Run the reversed bounds test in reversed.test.cjs. Fix clamp.cjs so it handles either order of the bounds, then rerun the failing test and both suites. Leave tests unchanged.",
    );
    await p.locator("#send").click();
    await allow("Allow command", "reversed.test.cjs");
    await allow("Allow edit", "clamp.cjs", "Math.min(min, max)");
    await allow("Allow command", "reversed.test.cjs");
    await allow("Allow command", "clamp.test.cjs", "reversed.test.cjs");
    await p.getByText("Reversed bounds failed before the fix. All six tests now pass.", {exact:true}).first().waitFor();
    await p.reload();
    const record = p.locator("#history details.completed-actions");
    const heading = record.locator("summary");
    await heading.waitFor();
    assert.match(await heading.innerText(), /1 failed command/);
    assert.match(await heading.innerText(), /Test reports before the latest edit · 1 of 3/);
    await heading.click();
    const receipts = await record.locator("bdi").allInnerTexts();
    assert.equal(receipts.length, 4);
    assert.match(receipts[0], /exit 1.*0 passed · 1 failed/s);
    assert.match(receipts[1], /Edited clamp\.cjs/);
    assert.match(receipts[2], /exit 0.*1 passed · 0 failed/s);
    assert.match(receipts[3], /exit 0.*6 passed · 0 failed/s);
    console.log("EDGE REPAIR RECEIPTS", JSON.stringify(receipts));
    await p.locator("#details-metrics").click();
    await p
      .locator("#inspector-metrics")
      .getByText("1,155", { exact: true })
      .first()
      .waitFor();
    assert.equal(await p.locator("#sessions").inputValue(), session);
    for (const number of [1, 2, 3]) {
      const metrics = p.locator("#inspector-metrics");
      await metrics
        .locator("summary")
        .filter({ hasText: "Turn " + number + " · " + (number === 3 ? 6 : 2) + " requests" })
        .click();
      const table = metrics.getByRole("table", {
        name: "Requests for turn " + number,
      });
      await table.waitFor();
      const cells = await table
        .locator("tbody tr")
        .evaluateAll((rows) =>
          rows.map((r) => Array.from(r.cells, (c) => c.textContent)),
        );
      assert.deepEqual(
        cells.map((row) => row.slice(1, 4)),
        Array.from({length: number === 3 ? 6 : 2}, (_, i) => [String(99 + 2 * number + i), "10", "20"]),
      );
    }
    console.log("EDGE HANDOFF PASS", browser.version());
  } catch (error) {
    console.error(error.message.slice(0,300));
    console.log((await p.locator("body").innerText()).slice(-940));
    throw error;
  } finally {
    await browser.close();
  }
}

if (process.argv[2] === "--verify") {
  const rows = (file, label) =>
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.startsWith(label))
      .map((line) => JSON.parse(line.slice(label.length)));
  const [journal] = rows(process.argv[3], "HANDOFF journal ");
  const approved = rows(process.argv[4], "EDGE approve ");
  assert.deepEqual(
    approved,
    journal.ops.map((op) => ({
      session: journal.runs.find(run => run.id === op.run_id).session_id,
      run: op.run_id,
      operation: op.id,
    })),
  );
  console.log(
    "HANDOFF MATCH all session, run and operation identities verified",
  );
}

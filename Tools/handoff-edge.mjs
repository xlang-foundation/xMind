import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
export async function handoffEdge(chromium) {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--use-mock-keychain"],
  });
  const p = await browser.newPage({ viewport: { width: 1500, height: 940 } });
  p.setDefaultTimeout(7500);
  try {
    await p.goto("http://127.0.0.1:56385/ui/");
    let session, first;
    const allow = async (name) => {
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
        assert.ok(visible.includes("--test"));
        assert.ok(visible.includes("node"));
      } else assert.ok(visible.includes("Math.max"));
      assert.ok(
        visible.includes(
          name === "Allow creation" ? "clamp.cjs" : "clamp.test.cjs",
        ),
      );
      assert.equal(await p.locator("#access-mode").inputValue(), "default");
      console.log(
        "EDGE approve " + JSON.stringify({ session: active, run, operation }),
      );
      await button.click();
    };
    await allow("Allow creation");
    await p.getByText("Created clamp.cjs.", { exact: true }).first().waitFor();
    await p
      .locator("#prompt")
      .fill(
        "Run node --test clamp.test.cjs and report the result. Do not edit any files.",
      );
    await p.locator("#send").click();
    await allow("Allow command");
    await p.getByText("Five tests passed.", { exact: true }).first().waitFor();
    await p.reload();
    await p.locator("#details-metrics").click();
    await p
      .locator("#inspector-metrics")
      .getByText("450", { exact: true })
      .first()
      .waitFor();
    assert.equal(await p.locator("#sessions").inputValue(), session);
    for (const number of [1, 2]) {
      const metrics = p.locator("#inspector-metrics");
      await metrics
        .locator("summary")
        .filter({ hasText: "Turn " + number + " · 2 requests" })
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
        [99 + 2 * number, 100 + 2 * number].map((n) => [String(n), "10", "20"]),
      );
    }
    console.log("EDGE HANDOFF PASS", browser.version());
  } catch (error) {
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
    journal.runs.map((run, i) => ({
      session: run.session_id,
      run: run.id,
      operation: journal.ops[i].id,
    })),
  );
  console.log(
    "HANDOFF MATCH both session, run and operation identities verified",
  );
}

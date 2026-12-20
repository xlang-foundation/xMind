// Observe the native model catalogue without reading credential fields or changing the selection.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(process.cwd() + "/package.json")(
  "playwright-core",
);
export async function checkDiscovery(port, controlled) {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--use-mock-keychain"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1520, height: 920 },
    });
    const reads = [],
      statuses = [];
    const isLookup = (req) =>
      req.method() === "POST" &&
      new URL(req.url()).pathname.endsWith("/provider/profiles/models");
    page.on("request", (req) => {
      if (isLookup(req)) reads.push(Date.now());
    });
    page.on("response", (res) => {
      if (isLookup(res.request())) statuses.push(res.status());
    });
    const started = page.waitForRequest(isLookup, { timeout: 12000 });
    await page.goto("http://127.0.0.1:" + port + "/ui/");
    await started;
    const model = page.locator("#model"),
      fetch = page.locator("#settings-save");
    const selected = await model.inputValue();
    assert.ok(selected);
    await page.locator("#settings").click();
    assert.equal(statuses.length, 0, "Startup discovery already settled");
    await fetch.click();
    await page.waitForFunction(
      () => !document.querySelector("#settings-save").disabled,
      null,
      { timeout: 65000 },
    );
    const message = await page.locator("#settings-status").textContent();
    console.log(
      "EDGE DISCOVERY",
      browser.version(),
      reads.length,
      statuses,
      Date.now() - reads[0],
      "ms",
    );
    assert.equal(reads.length, 1);
    assert.equal(await model.inputValue(), selected);
    assert.ok(await page.locator("#send").isEnabled());
    if (controlled) {
      assert.deepEqual(statuses, [502]);
      assert.match(message, /429/);
      await fetch.click();
      await page.waitForFunction(
        () => !document.querySelector("#provider-settings").open,
      );
      assert.deepEqual(statuses, [502, 200]);
      assert.equal(reads.length, 2);
      assert.equal(await model.inputValue(), selected);
      assert.ok(
        (await model.locator("option").allTextContents()).includes(
          "alternate-test",
        ),
      );
      console.log("EDGE DISCOVERY RECOVERY PASS");
    } else {
      if (statuses[0] === 504) assert.match(message, /timed out/);
      console.log("MODELS", await model.locator("option").allTextContents());
    }
  } finally {
    await browser.close();
  }
}
if (process.argv[2] === "--mac-discovery") await checkDiscovery(56384, false);

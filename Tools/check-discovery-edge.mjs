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
        () => !document.querySelector("#provider-settings").open ||
          !document.querySelector("#settings-save").disabled,
        null, {timeout:35000},
      );
      assert.equal(await page.locator("#provider-settings").evaluate(el => el.open), false,
        "Model refresh did not finish successfully. HTTP " + statuses.join(", "));
      const elapsed = Date.now() - reads[1];
      assert.deepEqual(statuses, [502, 200]);
      assert.ok(elapsed >= 11500, "Expected the delayed catalogue response");
      console.log("EDGE DELAYED CATALOGUE", elapsed, "ms");
      assert.equal(reads.length, 2);
      assert.equal(await model.inputValue(), selected);
      assert.ok(
        (await model.locator("option").allTextContents()).includes(
          "alternate-test",
        ),
      );
      // Two profiles share a provider and model. Selecting one for inspection
      // must not activate it or trigger a third lookup.
      await page.locator("#settings").click();
      const profiles=page.locator("#provider-profile"),footer=page.locator("#footer-provider");
      const active=await footer.inputValue(),other="test-18bc019f-968a-43fb-bfa2-445656e13589";
      assert.ok(active && active!==other);
      assert.equal(await profiles.inputValue(),active);
      for(const picker of [profiles,footer]){
        const rows=await picker.evaluate(el=>Array.from(el.options,o=>[o.value,o.text]).filter(([id])=>id));
        assert.equal(rows.length,2);
        assert.notEqual(rows[0][1],rows[1][1]);
        assert.match(new Map(rows).get(other),/ · 18bc019f(?: · |$)/);
      }
      await profiles.selectOption(other);
      assert.equal(await profiles.inputValue(),other);
      assert.equal(await footer.inputValue(),active);
      assert.equal(reads.length,2);
      await fetch.click();
      await page.locator("#settings-status").filter({hasText:/403/}).waitFor({timeout:6000});
      assert.deepEqual(statuses,[502,200,502]);
      assert.equal(await profiles.inputValue(),other);
      await page.locator("#settings-close").click();
      assert.equal(await footer.inputValue(),active);
      assert.equal(await model.inputValue(),selected);
      assert.equal(reads.length,3);
      console.log("EDGE DUPLICATE PROFILE PASS");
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

// Guest TLS fixture only. It responds 503 with a 120-second Retry-After.
export async function checkRetryTime(port) {
  const browser = await chromium.launch({
    channel: "msedge", headless: true, args: ["--use-mock-keychain"],
  });
  try {
    const page = await browser.newPage({viewport: {width: 1520, height: 920}});
    page.setDefaultTimeout(12000);
    // Exercise the copy bridge without replacing the user's system clipboard.
    await page.addInitScript(() => {
      Object.defineProperty(navigator.clipboard,"writeText",{value:async text=>{window.copiedReport=text;}});
    });
    await page.goto("http://127.0.0.1:" + port + "/ui/");
    await page.locator("#prompt").fill("Describe this project without changing files.");
    const started = Date.now();
    await page.locator("#send").click();
    const session = page.locator("#sessions");
    let saved, hint;
    for (const reload of [false, true]) {
      if (reload) {
        await page.setViewportSize({width:390,height:850});
        await page.reload();
      }
      const failure = page.locator("#run-failure");
      await failure.getByText(/Retry after/).waitFor();
      const observed = Date.now();
      const notice = page.locator("#failure-notice [role=status]");
      await notice.waitFor();
      const summary = await notice.innerText();
      assert.match(summary, /^Model unavailable · HTTP 503 · Request [0-9.]+s$/);
      assert.ok((await failure.innerText()).includes("Model request took " + summary.split("Request ")[1]));
      await page.locator("#failure-review").click();
      if (reload) assert.ok(await page.locator("#context-inspector").isHidden());
      const diagnostics=failure.locator("details").filter({hasText:"Recorded provider diagnostics"});
      await diagnostics.locator("summary").click();
      const reference=await diagnostics.locator("pre").innerText();
      assert.match(reference,/^Provider request ID: 123456789abcdef0123456789abcdef0$/m);
      assert.doesNotMatch(reference,/Private fixture/);
      assert.match(reference,/^HTTP 503\nFinished UTC: [\dT:.Z-]+\nDuration: \d+ ms\n/);
      assert.doesNotMatch(reference,/Describe this project|Bearer|\/tmp\//);
      await diagnostics.getByRole("button",{name:"Copy diagnostics"}).click();
      await diagnostics.getByRole("button",{name:"Copied",exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.copiedReport),reference);
      console.log("EDGE DIAGNOSTIC COPY PASS",reload?"reload":"live");
      console.log("EDGE REQUEST ID PASS",reload?"reload":"live");
      console.log("EDGE FAILURE NOTICE",reload?"reload":"live",summary);
      const current = await session.inputValue();
      assert.ok(current);
      if (reload) assert.equal(current, saved);
      saved = current;
      for (const panel of ["#history", "#inspector-metrics"]) {
        if (panel === "#inspector-metrics") {
          if (reload) await page.locator("#details-toggle").click();
          await page.locator("#details-metrics").click();
        }
        const row = page.locator(panel + " .request-meta").filter({hasText: "HTTP 503"});
        await row.waitFor({state:"attached"});
        const disclosure = row.locator("xpath=ancestor::details[1]");
        if (!(await disclosure.evaluate((element) => element.open)))
          await disclosure.locator(":scope > summary").click();
        await row.waitFor({state:"visible"});
        const text = await row.innerText();
        assert.match(text, /HTTP 503 · Model unavailable · Retry after/);
        const match = text.match(/Retry after .*?\(local time\)/);
        assert.ok(match);
        // Account for guest clock granularity and upward second rounding.
        if (!hint) {
          const expected = await page.evaluate(([start, end]) => {
            const values = [];
            for (let t = Math.floor(start / 1000) - 2; t <= Math.ceil(end / 1000) + 2; t++)
              values.push("Retry after " + new Date((t + 120) * 1000).toLocaleString() + " (local time)");
            return values;
          }, [started, observed]);
          assert.ok(expected.includes(match[0]), "Retry-After was not 120 seconds");
          hint = match[0];
        }
        assert.equal(match[0],hint);
        const historyStop=page.locator("#history .turn-stop");
        await historyStop.waitFor({state:"attached"});
        assert.equal(await historyStop.textContent(),summary+" · "+hint);
        assert.ok((await failure.innerText()).includes(hint));
        assert.doesNotMatch(text,/Private fixture/);
      }
    }
    console.log("EDGE RETRY TIME PASS",browser.version(),saved,hint);
  } finally {
    await browser.close();
  }
}

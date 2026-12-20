import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
const { chromium } = createRequire(process.cwd() + "/package.json")(
  "playwright-core",
);
const root = fileURLToPath(new URL("../", import.meta.url));
const [bin, sdk, w] = process.argv.slice(2);
assert.ok(
  bin && sdk && w,
  "Expected native binary directory, SDK and benchmark workspace",
);
const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const modules = sdk + "/modules",
  stdlib = sdk + "/lib/python3.14";
const modes = [];
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-mock-keychain"],
});
const fixture = spawn(
  bin + "/xmind_posix_mcp_dispatch_contract",
  [
    w,
    modules,
    stdlib,
    process.execPath,
    root + "/Native/tests/posix_mcp_dispatch_peer.mjs",
    "--cli-recovery",
  ],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const closed = once(fixture, "close");
try {
  for await (const line of createInterface({ input: fixture.stdout })) {
    if (!line.startsWith("{")) continue;
    const { mode, db } = JSON.parse(line);
    modes.push(mode);
    if (mode === "process") {
      fixture.stdin.write("done\n");
      continue;
    }
    const page = await browser.newPage();
    const server = spawn(
      bin + "/xmind",
      [
        "serve",
        "--db",
        db,
        "--modules",
        modules,
        "--stdlib",
        stdlib,
        "--workspace",
        w,
        "--port",
        "0",
        "--web-port",
        String(port),
        "--web-assets",
        process.cwd() + "/ui",
        "--web-module-dir",
        root + "/views/browser",
        "--web-packages",
        sdk + "/lib/worldsense-site-packages",
      ],
      {
        env: {
          ...process.env,
          XMIND_AUTH_TOKEN: randomBytes(32).toString("hex"),
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    const stopped = once(server, "close");
    page.setDefaultTimeout(10000);
    try {
      for (let i = 0; i < 60; i++) {
        if (server.exitCode !== null) throw Error("server exited");
        try {
          await page.goto("http://127.0.0.1:" + port + "/ui/");
          break;
        } catch (error) {
          if (i === 59 || !error.message.includes("ERR_CONNECTION_REFUSED"))
            throw error;
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      await page.getByText("MCP dispatch", { exact: true }).first().waitFor();
      if ((await page.locator("#sessions").inputValue()) !== "session")
        await page.getByText("MCP dispatch", { exact: true }).first().click();
      await page.waitForFunction(
        () => document.querySelector("#runs").value === "run",
      );
      await page.locator("#details-activity").click();
      const activity = page.locator("#operation-activity");
      await activity.waitFor();
      if (!(await activity.evaluate((el) => el.open)))
        await page.locator("#operation-activity-summary").click();
      const ops = page.locator("#operations");
      const resolve = ops.getByRole("button", {
        name: "Resolve recorded MCP error",
      });
      assert.ok(["peer-error", "disconnect", "inherited-write"].includes(mode));
      const query = (sql) =>
        execFileSync("sqlite3", ["-readonly", db, sql], {
          encoding: "utf8",
        }).trim();
      const state = () =>
        query("select state from operations where id='" + mode + "'");
      const before = query(
        "select result from operations where id='" + mode + "'",
      );
      assert.equal(state(), "uncertain");
      if (mode === "peer-error") {
        await resolve.waitFor();
        assert.ok(await resolve.isDisabled());
        await ops
          .getByLabel("MCP error review note")
          .fill("Checked the recorded fixture marker.");
        await ops
          .getByRole("checkbox", { name: /reviewed this tool error/ })
          .check();
        await resolve.click();
        await resolve.waitFor({ state: "detached" });
        assert.equal(state(), "failed");
        assert.equal(
          JSON.parse(
            query("select result from operations where id='peer-error'"),
          ).reconciliation.note,
          "Checked the recorded fixture marker.",
        );
      } else {
        await ops.getByText(/Check the target/).waitFor();
        assert.equal(await resolve.count(), 0);
        assert.equal(
          query("select result from operations where id='" + mode + "'"),
          before,
        );
        assert.equal(state(), "uncertain");
      }
      console.log("EDGE PASS", mode, state());
    } finally {
      server.kill();
      await stopped;
      await page.close();
    }
    fixture.stdin.write("done\n");
  }
  assert.deepEqual(await closed, [0, null]);
  assert.deepEqual(modes, [
    "peer-error",
    "disconnect",
    "inherited-write",
    "process",
  ]);
} finally {
  fixture.stdin.end();
  await closed;
  await browser.close();
}

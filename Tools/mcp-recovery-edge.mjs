import { review } from "./mcp-review-ui.mjs";
import assert from "node:assert/strict";
import { observeJournal } from "./mcp-review-journal.mjs";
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
      const verify = observeJournal(db, mode);
      await review(page, mode);
      const after = verify();
      console.log("EDGE PASS", mode, after.row.state, after.events);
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
    "form-lost",
    "process",
  ]);
} finally {
  fixture.stdin.end();
  await closed;
  await browser.close();
}

import { channel } from "./linux-web-channel.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdirSync, copyFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const workspace = "/tmp/vue-benchmark";
const vue = process.argv[2] === "--live-vue";
if (!vue) mkdirSync(workspace);
const live =
  vue || process.argv[2] === "--live-build"
    ? await import("./linux-build-guest.mjs")
    : null;
if (vue) live.prepareProvider();
else if (live) live.prepare(workspace);
else copyFileSync("/package.json", workspace + "/package.json");
const child = spawn(
  "/xmind",
  [
    "serve",
    "--db",
    "/tmp/state.sqlite",
    "--modules",
    "/",
    "--stdlib",
    "/stdlib",
    "--workspace",
    workspace,
    ...(live
      ? ["--workspace-edits", "approved", "--web-commands", "approved"]
      : []),
    "--port",
    "0",
    "--web-port",
    "56385",
    "--web-assets",
    "/ui",
    "--web-module-dir",
    "/web",
    "--web-packages",
    "/packages",
  ],
  {
    env: {
      ...process.env,
      HOME: vue ? "/vue-home" : "/tmp",
      XMIND_AUTH_TOKEN: randomBytes(32).toString("hex"),
      XMIND_CREDENTIAL_KEY_FILE: "/tmp/state.key",
    },
    stdio: ["ignore", "ignore", "inherit"],
  },
);
try {
  for (let i = 0; i < 240; i++) {
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, null);
    const res = await fetch("http://127.0.0.1:56385/ui/").catch(() => null);
    if (res) {
      assert.equal(res.status, 200);
      assert.match(await res.text(), /id="prompt"/);
      console.error("LINUX UI READY");
      const bridge = channel(process.stdin, process.stdout, true, !!live);
      const relay = live && (await live.listen(bridge));
      process.stdout.write("ready\n");
      await bridge.read();
      relay?.close();
      process.stdin.destroy();
      break;
    }
    assert.ok(i < 239, "UI startup timeout");
    await delay(200);
  }
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
  }
}
if (live && !vue) live.verify(workspace);

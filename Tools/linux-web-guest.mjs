import { channel } from "./linux-web-channel.mjs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, copyFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const workspace = "/tmp/vue-benchmark";
mkdirSync(workspace);
copyFileSync("/package.json", workspace + "/package.json");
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
      HOME: "/tmp",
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
      const bridge = channel(process.stdin, process.stdout, true);
      process.stdout.write("ready\n");
      await bridge.read();
      process.stdin.destroy();
      break;
    }
    assert.ok(i < 239, "UI startup timeout");
    await delay(200);
  }
} finally {
  child.kill();
}

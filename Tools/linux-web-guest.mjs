import { channel } from "./linux-web-channel.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, mkdirSync, renameSync, copyFileSync, existsSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

if(existsSync("/linux-browser-guest.mjs"))(await import("./linux-browser-guest.mjs")).prepare();
const workspace = "/tmp/vue-benchmark";
const bundled = process.argv[2] === "--bundle-web";
const program = bundled ? "/tmp/xmind" : "/xmind";
const vue = process.argv[2] === "--live-vue";
if (existsSync("/source-handoff.mjs")) renameSync("/vue-benchmark",workspace);
else if (!vue) mkdirSync(workspace);
const live =
  vue || process.argv[2] === "--live-build"
    ? await import("./linux-build-guest.mjs")
    : null;
if (vue) live.prepareProvider();
else if (live) live.prepare(workspace);
else copyFileSync("/package.json", workspace + "/package.json");
const catalogueCheck = !live && existsSync("/catalogue-check");
const handoffCheck = !live && existsSync("/linux-handoff-guest.mjs");
if (catalogueCheck || handoffCheck) {
  mkdirSync("/etc/ssl/certs", { recursive: true });
  writeFileSync("/tmp/state.key", randomBytes(64), { flag: "wx", mode: 0o600 });
}
let outage;
if (handoffCheck) {
  outage = await (await import("./linux-handoff-guest.mjs")).handoff(workspace, undefined, program);
} else if ((vue || catalogueCheck) && existsSync("/receipt-outage.mjs")) {
  outage = await (await import("./receipt-outage.mjs")).outage();
}
const recovery = !live && existsSync("/mcp-mode")
  ? await (await import("./linux-mcp-guest.mjs")).prepare(workspace) : null;
const switching=handoffCheck&&(existsSync("/workspace-check")||
  (existsSync("/crash-after-write")&&readFileSync("/crash-after-write","utf8").trim()==="handoff-stop-command"));
if(switching){
  mkdirSync(workspace+"/xlang3");
  if(existsSync("/workspace-check")&&["handoff-stream","handoff-stop","handoff-guidance","handoff-nested","handoff-checkout","handoff-worktree","handoff-origin"].includes(readFileSync("/workspace-check","utf8").trim()))
    writeFileSync(workspace+"/xlang3/AGENTS.md","Keep guest policy 723 isolated.\n",{flag:"wx"});
  writeFileSync("/tmp/workspaces.json",JSON.stringify([workspace+"/xlang3"]),{flag:"wx"});
}
const start = () => spawn(
  program,
  [
    "serve",
    "--db",
    recovery?.db ?? "/tmp/state.sqlite",
    ...(bundled ? [] : ["--modules", "/", "--stdlib", "/stdlib"]),
    "--workspace",
    workspace,
    ...(switching?["--web-workspaces","/tmp/workspaces.json"]:[]),
    ...((live || handoffCheck) && !existsSync("/check-vue-readonly.mjs")
      ? ["--workspace-edits", "approved", "--web-commands", "approved"]
      : []),
    "--port",
    "0",
    "--web-port",
    "56385",
    ...(outage ? ["--web-provider-base", outage.base] : []),
    ...(bundled ? [] : ["--web-assets", "/ui", "--web-module-dir", "/web", "--web-packages", "/packages"]),
  ],
  {
    env: {
      ...process.env,
      ...outage?.mcpEnv,
      HOME: vue ? "/vue-home" : "/tmp",
      XMIND_AUTH_TOKEN: outage?.auth ?? randomBytes(32).toString("hex"),
      XMIND_CREDENTIAL_KEY_FILE: "/tmp/state.key",
    },
    stdio: ["ignore", outage ? "pipe" : "ignore", "inherit"],
  },
);
let child = start();
async function ready() {
  for (let i = 0; i < 240; i++) {
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, null);
    const res = await fetch("http://127.0.0.1:56385/ui/").catch(() => null);
    if (res) {
      assert.equal(res.status, 200);
      assert.match(await res.text(), /id="prompt"/);
      console.error("LINUX UI READY");
      return;
    }
    await delay(200);
  }
  throw Error("UI startup timeout");
}
async function stop() {
  if (child.exitCode === null && child.signalCode === null) {
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
  }
}
export let restarted = false;
async function restart() {
  assert.ok(!restarted, "Only one restart per recovery trial");
  const { DatabaseSync } = await import("node:sqlite");
  const mixed = existsSync("/check-vue-mixed.mjs");
  const snapshot = () => {
    const db = new DatabaseSync("/tmp/state.sqlite", { readOnly: true });
    try {
      db.exec("BEGIN");
      const states = db.prepare("SELECT state FROM runs ORDER BY rowid").all();
      assert.deepEqual(states.map(r=>r.state), mixed ? Array(15).fill("completed") : ["cancelled","completed","completed"]);
      assert.equal(db.prepare("SELECT count(*) n FROM session_inbox WHERE state='queued'").get().n,0);
      const hash = createHash("sha256");
      for (const table of ["sessions","runs","operations","messages","events","session_inbox","credentials"]) {
        hash.update(table);
        const stmt = db.prepare("SELECT * FROM " + table + " ORDER BY rowid");
        stmt.setReadBigInts(true);
        for (const row of stmt.iterate()) {
          hash.update(JSON.stringify(row, (_,v)=>typeof v === "bigint" ? v.toString() : v));
        }
      }
      return hash.digest("hex");
    } finally {
      db.close();
    }
  };
  const before = snapshot();
  const pid = child.pid;
  await stop();
  child = start();
  await ready();
  assert.notEqual(child.pid, pid);
  assert.equal(snapshot(), before, "Journal changed on idle restart");
  restarted = true;
  console.error("VUE RESTART PASS",pid,child.pid);
}
try {
  await ready();
  await outage?.configure(child);
  const audit = vue && existsSync("/linux-receipt-fault.mjs")
    ? await (await import("./linux-receipt-fault.mjs")).receiptFault({withStop: !!outage, withRetry: outage?.retry})
    : null;
  const stall = vue && existsSync("/provider-stall.mjs")
    ? (await import("./provider-stall.mjs")).providerStall("/tmp/state.sqlite")
    : null;
  const bridge = channel(process.stdin, process.stdout, true, !!live, !!audit, stall);
  const relay = live && !outage && (await live.listen(bridge));
  process.stdout.write("ready\n");
  try {
    await bridge.read(undefined, vue && (existsSync("/check-vue-recovery.mjs") || existsSync("/check-vue-mixed.mjs")) ? restart : undefined,
      handoffCheck ? async mode=>{
        if(mode==="stop-command")return outage.interrupt(child);
        if(mode!=="crash")return outage.changeDuringReview(mode);
        await outage.interrupt(child);
        child=start();
        await ready();
        await outage.configure(child,true);
      } : undefined);
    audit?.();
    await outage?.close();
    stall?.audit();
  } finally {
    if(relay) relay.close();
    bridge.stop();
    process.stdin.destroy();
  }
} finally {
  await stop();
}
await recovery?.verify();
if (live && !vue) live.verify(workspace);

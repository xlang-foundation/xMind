// Run from the private benchmark state directory. Never use a personal profile.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { lstatSync, realpathSync, writeFileSync, readFileSync, unlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { handoff } from "./linux-handoff-guest.mjs";
import { handoffEdge } from "./handoff-edge.mjs";

const [program, sdk, web, conflict] = process.argv.slice(2);
const empty=conflict?.startsWith("empty");
assert.ok([undefined,"empty-build","empty","empty-short","empty-edit","empty-edit-short","empty-edit-failed","empty-edit-disconnect", "delete", "recreate", "restore", "cli-deny", "catalogue", "resume", "switch", "guidance", "nested", "crash", "crash-edit", "crash-command", "stop-command","cpp","queue-stop","git-review","source","server","server-crash","browser-existing","browser-managed","http-write","discovery","context","context-restart"].includes(conflict));
assert.equal(process.platform, "darwin");
assert.equal(basename(program), empty?"xmind-empty-only":"xmind-handoff-only");
process.umask(0o077);
const dir = process.cwd(), root = join(dir, "vue-benchmark");
assert.equal(realpathSync(root), root);
for (const name of ["clamp.cjs", "clamp.test.cjs", "reversed.test.cjs", ...((conflict==="crash-command"||conflict==="stop-command")?["clamp-process.pids"]:[])])
  assert.equal(lstatSync(join(root, name), { throwIfNoEntry: false }), undefined);
for (const key of Object.keys(process.env))
  if (key.startsWith("XMIND_")) delete process.env[key];
const { chromium } = createRequire(join(dir, "package.json"))("playwright-core");
const prefix = join(dir, "handoff-" + randomBytes(10).toString("hex"));
const db = prefix + ".sqlite", ca = prefix + ".crt", secret = prefix + ".key";
const pem = execFileSync(process.env.OPENSSL || "openssl", [
  "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
  "-nodes", "-days", "1", "-subj", "/CN=127.0.0.1", "-addext",
  empty?"subjectAltName=DNS:serve.cantorai.com":"subjectAltName=IP:127.0.0.1", "-keyout", "/dev/stdout", "-out", "/dev/stdout",
], { encoding: "utf8" });
const tls = { key: pem.match(/-----BEGIN PRIVATE KEY-----[^]+?-----END PRIVATE KEY-----/)[0],
  cert: pem.match(/-----BEGIN CERTIFICATE-----[^]+?-----END CERTIFICATE-----/)[0] };
const queue=process.env.EDITOR_TEST_QUEUE;
const inputChange=["existing","replace","appear"].includes(queue)?queue:"";
const editor=conflict==="discovery"&&process.env.EDITOR_TEST_VERSION?{
  heldQueue:["1","restart","review","changed","stop"].includes(queue)||!!inputChange,restartQueue:["restart","review","changed","stop"].includes(queue)||!!inputChange,
  inputChange,changedInput:queue==="changed"||!!inputChange,stopReview:queue==="stop",reviewQueue:["review","changed","stop"].includes(queue)||!!inputChange,delayCatalogue:process.env.EDITOR_TEST_DELAY==="1"
}:undefined;
const files = new Map(), disposable = [];
let browserTest,fixture, child, finished, deadline;
const stop = () => child?.kill();
try {
  for (const [path, data] of [[ca, tls.cert + "\n"], [secret, randomBytes(64)]]) {
    writeFileSync(path, data, {flag:"wx"});
    disposable.push(path);
  }
  const nested=conflict==="nested", guidance=nested||conflict==="guidance", switching=guidance||conflict==="switch";
  if(guidance||conflict?.startsWith("context"))assert.equal(lstatSync(join(root,"AGENTS.md"),{throwIfNoEntry:false}),undefined);
  const multiple=switching||conflict==="stop-command";
  if(multiple){
    const secondary=join(root,"xlang3");
    assert.equal(realpathSync(secondary),secondary);
    writeFileSync(prefix+".json",JSON.stringify([secondary]),{flag:"wx"});
    disposable.push(prefix+".json");
  }
  const nodePath = realpathSync(process.execPath);
  if(nested){
    const parent=join(root,"packages/shared");
    assert.equal(realpathSync(parent),parent);
    for(const name of ["packages/AGENTS.md","packages/shared/AGENTS.md","packages/shared/clamp.cjs"])
      assert.equal(lstatSync(join(root,name),{throwIfNoEntry:false}),undefined);
  }
  const branch=nested?execFileSync("/usr/bin/git",["branch","--show-current"],{cwd:root,encoding:"utf8"}).trim():"";
  const revision=nested?execFileSync("/usr/bin/git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim():undefined;
  if(nested)assert.match(revision,/^[0-9a-f]{40}$/);
  if(conflict?.startsWith("browser-"))browserTest=await (await import("./browser-handoff.mjs")).browserFixture(chromium,conflict==="browser-existing",undefined,{root,files});
  fixture = await handoff(root, {empty:empty?conflict:null,editor,browserTest,queueStop:conflict==="queue-stop",sourceTest:conflict==="source",server:conflict==="server"||conflict==="server-crash",serverCrash:conflict==="server-crash",gitReview:conflict==="git-review",context:conflict?.startsWith("context"),restartPlan:conflict==="context-restart",discovery:conflict==="discovery",httpWrite:conflict==="http-write",cpp:conflict==="cpp",stopCommand:conflict==="stop-command",resume:conflict==="resume",branch,revision,program, node:nodePath, db, tls, files, switching, guidance, nested, catalogue:conflict === "catalogue", crash:conflict?.startsWith("crash"), commandCrash:conflict==="crash-command", offlineEdit:conflict === "crash-edit"});
  let output = "";
  function start(webPort) {
    output = "";
    child = spawn(program, ["serve", "--workspace", root, "--db", db,
      "--modules", sdk + "/modules", "--stdlib", sdk + "/lib/python3.14",
      "--web-assets", dir + "/ui", "--web-module-dir", web,
      "--web-packages", sdk + "/lib/worldsense-site-packages",
      ...(multiple?["--web-workspaces",prefix+".json"]:[]),
      "--workspace-edits", "approved", "--web-commands", "approved",
      "--port", "0", "--web-port", String(webPort), "--web-provider-base", fixture.base],
      { cwd: dirname(program), env: {...process.env, ...fixture.mcpEnv, XMIND_AUTH_TOKEN:fixture.auth,
        XMIND_CREDENTIAL_KEY_FILE:secret, XMIND_HANDOFF_CA:ca}, stdio:["ignore","pipe","inherit"] });
    finished = once(child, "close");
    child.stdout.on("data", chunk => { output += chunk; });
  }
  start(0);
  deadline = setTimeout(stop, 90000);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  await fixture.configure(child);
  const port = Number(output.match(/http:\/\/127\.0\.0\.1:(\d+)\/ui\//)?.[1]);
  assert.ok(port, "No local web address");
  const restart=async()=>{
    await fixture.interrupt(child);start(port);await fixture.configure(child,true);
    for(let i=0;i<60;i++){
      if(await fetch("http://127.0.0.1:"+port+"/ui/").then(r=>r.ok,()=>false))return;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw Error("UI restart timed out");
  };
  if(empty){
    const {emptyEdge}=await import("./empty-reply-handoff.mjs");
    await emptyEdge(chromium,port,conflict,()=>fixture.changeDuringReview("empty"));
  } else if(browserTest){
    await browserTest.drive(port);
  } else if(switching){
    const {switchEdge}=await import("./workspace-switch-edge.mjs");
    await switchEdge(chromium,port,guidance,nested);
  } else if(conflict?.startsWith("context")){
    const {contextEdge}=await import("./context-handoff.mjs");
    await contextEdge(chromium,port,conflict==="context-restart"?restart:null);
  } else if(editor){
    const api=Number(output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
    assert.ok(api);
    const {editorDiscovery}=await import("./editor-discovery.mjs");
    await editorDiscovery({chromium,api,auth:fixture.auth,root,prefix,editor});
  } else if(conflict==="discovery"){
    const {discoverySendEdge}=await import("./discovery-send.mjs");
    await discoverySendEdge(chromium,port);
  } else if(conflict==="http-write"){
    const {httpWriteEdge}=await import("./http-write-handoff.mjs");
    await httpWriteEdge(chromium,port,restart);
  } else if(conflict==="server"||conflict==="server-crash"){
    const {serverEdge}=await import("./server-handoff.mjs");
    await serverEdge(chromium,port,nodePath,conflict==="server-crash"?restart:null);
  } else if(conflict==="queue-stop"){
    const {queueEdge}=await import("./queue-stop.mjs");
    await queueEdge(chromium,port);
  } else if(conflict==="source"){
    const {sourceEdge}=await import("./source-handoff.mjs");
    await sourceEdge(chromium,port,db);
  } else if(conflict==="git-review"){
    const {gitReviewEdge}=await import("./git-review-handoff.mjs");
    await gitReviewEdge(chromium,port,true);
  } else if(conflict==="cpp"){
    const {cppEdge}=await import("./cpp-handoff.mjs");
    await cppEdge(chromium,port);
  } else if(conflict==="resume"){
    const {resumeEdge}=await import("./workspace-switch-edge.mjs");
    await resumeEdge(chromium,port);
  } else if (conflict === "catalogue") {
    const {checkDiscovery} = await import("./check-discovery-edge.mjs");
    await checkDiscovery(port, true);
  } else await handoffEdge(chromium, {nodePath, port, conflict, changeDuringReview:async mode=>{
    if(mode==="stop-command")return fixture.interrupt(child);
    if (mode!=="crash") return fixture.changeDuringReview(mode);
    await fixture.interrupt(child);
    start(port);
    await fixture.configure(child,true);
  }});
  await fixture.close();
} catch (error) {
  throw fixture?.failure ?? error;
} finally {
  clearTimeout(deadline);
  stop();
  const force = setTimeout(() => child?.kill("SIGKILL"), 3000);
  await finished;
  clearTimeout(force);
  fixture?.dispose();
  await browserTest?.dispose();
  for (const path of disposable) unlinkSync(path);
  for (const [name, expected] of files) {
    const file = join(root, name);
    const stat = lstatSync(file, {throwIfNoEntry:false});
    if (!stat) continue;
    assert.ok(stat.isFile() && expected.includes(readFileSync(file, "utf8")), "Unexpected contents left in " + file);
    unlinkSync(file);
  }
}

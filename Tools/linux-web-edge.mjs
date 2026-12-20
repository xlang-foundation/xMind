// External Edge is on macOS. The server and embedded xlang3 run on Linux.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { channel } from "./linux-web-channel.mjs";
import assert from "node:assert/strict";
const { chromium } = createRequire(process.cwd() + "/package.json")(
  "playwright-core",
);
const [driver, image, archive, mode] = process.argv.slice(2);
async function exercise(port, workspace) {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--use-mock-keychain"],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    const health = page.waitForResponse(r =>
      new URL(r.url()).pathname === "/v1/health" && r.status() === 200);
    let graphRequests = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname === "/v1/graphs") graphRequests++;
    });
    const required = new Set([
      "/ui/session",
      "/v1/health",
      "/ui/workspaces",
      "/v1/workspace",
      "/v1/sessions",
    ]);
    page.setDefaultTimeout(10000);
    page.on("response", (r) => {
      const route = new URL(r.url()).pathname;
      if (r.status() === 200) required.delete(route);
      if (r.status() >= 500) errors.push("HTTP " + r.status());
    });
    page.on("requestfailed", (r) =>
      console.error("FAILED", r.failure().errorText),
    );
    page.on("pageerror", (e) => console.error(e.message.slice(0, 90)));
    page.on("pageerror", (err) => errors.push(err.name));
    const response = await page.goto(`http://127.0.0.1:${port}/ui/`);
    assert.equal(response.status(), 200);
    await page.waitForFunction(
      (root) => document.querySelector("#workspace-label")?.title === root,
      workspace,
    );
    assert.equal(await page.locator("#connection").isVisible(), false);
    await page.locator("#prompt").fill("UI smoke");
    assert.equal(await page.locator("#prompt").inputValue(), "UI smoke");
    await page.locator("#current-workspace").click();
    await page
      .locator("#workspace-config-dialog")
      .waitFor({ state: "visible" });
    await page.locator("#workspace-config-close").click();
    for (const tab of ["activity", "metrics"]) {
      await page.locator("#details-" + tab).click();
      await page.locator("#inspector-" + tab).waitFor({ state: "visible" });
    }
    assert.deepEqual([...required], []);
    assert.deepEqual(errors, []);
    // The default POSIX smoke owner has no graph executor.
    assert.equal((await (await health).json()).graph_catalogue, false);
    assert.equal(graphRequests, 0, "Unexpected graph discovery on an agent-only owner");
    console.log(
      "EDGE PASS",
      browser.version(),
      port,
      "session, workspace, composer, Activity and Metrics",
    );
  } finally {
    await browser.close();
  }
}
if (driver === "--mac") {
  await exercise(56384, image);
} else {
  const bundled = mode === "handoff-bundle";
  const vm = spawn(driver, [image, archive, bundled ? "bundle_ui" : "web_ui"], {
    env: {...process.env, XMIND_TEST_FIRST_OUTPUT: mode==="handoff-empty-timeout" ? "1" : "0"},
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exited = once(vm, "exit");
  vm.stdin.on("error", (error) => {
    if (error.code !== "EPIPE") throw error;
  });
  const bridge = channel(vm.stdout, vm.stdin);
  const server = createServer(bridge.accept);

  try {
    const { promise, resolve } = Promise.withResolvers();
    const conflict = ["handoff-delete", "handoff-recreate", "handoff-restore", "handoff-cli-deny", "handoff-crash", "handoff-crash-edit", "handoff-crash-command", "handoff-stop-command"].includes(mode) ? mode.slice(8) : undefined;
    const empty=mode.startsWith("handoff-empty");
    const changed = Promise.withResolvers();
    const reader = bridge.read(resolve, undefined, empty || conflict || mode==="handoff-http-write" || mode==="handoff-server-crash" || mode==="handoff-context-restart" ? changed.resolve : undefined);
    await Promise.race([
      promise,
      reader.then(() => {
        throw Error("Guest exited before ready");
      }),
    ]);
    server.listen(56385, "127.0.0.1");
    await once(server, "listening");
    const restart=async()=>{
      vm.stdin.write("review-crash\n");
      let timer;
      try{
        await Promise.race([changed.promise,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error("No guest restart acknowledgement")),20000);
        })]);
      }finally{clearTimeout(timer);}
    };
    const changeBranch=mode==="handoff-checkout"||mode==="handoff-worktree";
    const changeOrigin=mode==="handoff-origin";
    if(empty){
      const {emptyEdge}=await import("./empty-reply-handoff.mjs");
      await emptyEdge(chromium,56385,mode.slice(8),async()=>{
        vm.stdin.write("review-empty\n");
        await changed.promise;
      });
    } else if (mode==="handoff-switch"||mode==="handoff-guidance"||mode==="handoff-nested"||changeBranch||changeOrigin) {
      const {switchEdge}=await import("./workspace-switch-edge.mjs");
      await switchEdge(chromium,56385,mode!=="handoff-switch",mode==="handoff-nested"||changeBranch||changeOrigin,changeBranch,changeOrigin);
    } else if(mode==="handoff-browser-managed"||mode==="handoff-browser-existing"){
      const {browserFixture}=await import("./browser-handoff.mjs");
      const fixture=await browserFixture(chromium,mode==="handoff-browser-existing",{marker:process.env.XMIND_TEST_MARKER});
      await fixture.drive(56385);
    } else if(mode==="handoff-server"||mode==="handoff-server-crash"){
      const {serverEdge}=await import("./server-handoff.mjs");
      await serverEdge(chromium,56385,undefined,mode==="handoff-server-crash"?restart:null);
    } else if(mode==="handoff-queue-stop"){
      const {queueEdge}=await import("./queue-stop.mjs");
      await queueEdge(chromium,56385);
    } else if(mode==="handoff-source"){
      const {sourceEdge}=await import("./source-handoff.mjs");
      await sourceEdge(chromium,56385);
    } else if(mode==="handoff-git-review"){
      const {gitReviewEdge}=await import("./git-review-handoff.mjs");
      await gitReviewEdge(chromium,56385,false);
    } else if(mode==="handoff-cpp"){
      const {cppEdge}=await import("./cpp-handoff.mjs");
      await cppEdge(chromium,56385);
    } else if(mode==="handoff-resume"){
      const {resumeEdge}=await import("./workspace-switch-edge.mjs");
      await resumeEdge(chromium,56385);
    } else if(mode==="handoff-context"||mode==="handoff-context-restart"){
      const {contextEdge}=await import("./context-handoff.mjs");
      await contextEdge(chromium,56385,mode==="handoff-context-restart"?restart:null);
    } else if(mode==="handoff-discovery"){
      const {discoverySendEdge}=await import("./discovery-send.mjs");
      await discoverySendEdge(chromium,56385);
    } else if(mode==="handoff-http-write"){
      const {httpWriteEdge}=await import("./http-write-handoff.mjs");
      await httpWriteEdge(chromium,56385,restart);
    } else if (mode==="handoff" || bundled || conflict) {
      const {handoffEdge}=await import("./handoff-edge.mjs");
      await handoffEdge(chromium, {conflict, async changeDuringReview(action) {
        assert.equal(action, conflict?.startsWith("crash") ? "crash" : conflict);
        vm.stdin.write("review-" + action + "\n");
        let timer;
        try {
          await Promise.race([changed.promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error("No guest acknowledgement of "+action)), action==="crash"?20000:5000);
          })]);
        } finally {
          clearTimeout(timer);
        }
      }});
    } else if (mode==="retry-time") {
      const { checkRetryTime } = await import("./check-discovery-edge.mjs");
      await checkRetryTime(56385);
    } else if (mode==="catalogue") {
      const { checkDiscovery } = await import("./check-discovery-edge.mjs");
      await checkDiscovery(56385,true);
    } else if (mode) {
      const { review } = await import("./mcp-review-ui.mjs");
      const browser = await chromium.launch({channel:"msedge", args:["--use-mock-keychain"]});
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(10000);
        await page.goto("http://127.0.0.1:56385/ui/");
        await review(page, mode);
        console.log("EDGE MCP PASS",browser.version(),mode);
      } finally {
        await browser.close();
      }
    } else await exercise(56385, "/tmp/vue-benchmark");
  } finally {
    server.close();
    if (vm.exitCode === null) vm.stdin.write("stop\n");
    const [code] = await exited;
    assert.equal(code, 0);
  }
}

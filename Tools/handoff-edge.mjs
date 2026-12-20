import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const original = "module.exports = (value, min, max) => Math.max(min, Math.min(max, value));\n";

const repaired = "module.exports = (value, min, max) => Math.max(Math.min(min, max), Math.min(Math.max(min, max), value));\n";

export async function handoffEdge(chromium, { nodePath = "/usr/bin/node", port = 56385, conflict, changeDuringReview } = {}) {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--use-mock-keychain"],
  });
  const p = await browser.newPage({ viewport: { width: 1500, height: 940 } });
  p.setDefaultTimeout(7500);
  try {
    await p.goto("http://127.0.0.1:" + port + "/ui/");
    let session, first;
    let lastEdit, lostDecision, lostReceipt;
    const decisionFaults = new Map();
    let reviewFailure;
    const crossClient = conflict === "cli-deny";
    if (!conflict || crossClient) {
      // Abort the actual browser request or its response. Reissuing it
      // through a separate HTTP client changes same-origin credentials.
      const cdp = await p.context().newCDPSession(p);
      cdp.on("Fetch.requestPaused", async ({requestId, request, responseStatusCode, responseErrorReason}) => {
        const id = new URL(request.url).pathname.split("/").at(-2);
        const fault = decisionFaults.get(id);
        let drop = false;
        if (lostDecision && request.method === "GET" && !responseStatusCode && !responseErrorReason &&
            new URL(request.url).pathname.endsWith("/operations/" + lostDecision.operation) &&
            lostDecision.attempts === 1 && lostDecision.checks < 2) {
          drop = ++lostDecision.checks === 1;
          if (!drop && crossClient) {
            try { await changeDuringReview(conflict); }
            catch (error) { reviewFailure = error; drop = true; }
          }
        }
        if (fault && request.method === "POST" && new URL(request.url).pathname.endsWith("/decision")) {
          if (responseStatusCode || responseErrorReason) {
            if (fault.drop === "response" && !fault.status && responseStatusCode) {
              fault.status = responseStatusCode;
              drop = true;
            }
          } else {
            fault.attempts++;
            drop = fault.attempts === 1 && fault.drop === "request";
            if (!drop) fault.forwarded++;
          }
        }
        if (drop) await cdp.send("Fetch.failRequest", {requestId, errorReason:"Failed"});
        else await cdp.send("Fetch.continueRequest", {requestId});
      });
      await cdp.send("Fetch.enable", {patterns:["Request","Response"].map(requestStage =>
        ({urlPattern:"*/operations/*", requestStage}))});
    }
    const allow = async (name, ...targets) => {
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
        const argv = visible.match(/Executable and literal argument vector\s*(\[[^\]]+\])/);
        assert.ok(argv, "Missing literal argument vector");
        assert.deepEqual(JSON.parse(argv[1]), [nodePath, "--test", ...targets]);
      } else {
        assert.ok(visible.includes("Math.max"));
        if (name === "Allow creation") {
          assert.equal(await section.locator("pre.after").textContent(), original);
        } else if (name === "Allow deletion") {
          assert.equal(await section.locator("strong").filter({hasText:"DELETE:"}).innerText(), "DELETE: clamp.cjs");
          assert.equal(await section.locator("pre.before").textContent(), original);
          assert.equal(await section.locator("pre.after").textContent(), "");
          assert.ok(visible.includes("After · absent"));
        } else if (name === "Allow edit" || name === "Deny") {
          assert.equal(targets.length, 3);
          assert.equal(await section.locator("pre.before").textContent(), targets[1]);
          assert.equal(await section.locator("pre.after").textContent(), targets[2]);
          targets = targets.slice(0, 1);
        }
        lastEdit = operation;
      }
      for (const path of targets) assert.ok(visible.includes(path), "Missing approval target " + path);
      assert.equal(await p.locator("#access-mode").inputValue(), "default");
      console.log(
        (crossClient ? "EDGE attempt " : name === "Deny" ? "EDGE deny " : "EDGE approve ") + JSON.stringify({ session: active, run, operation }),
      );
      if ((conflict === "restore" && name === "Allow edit" && await section.locator("pre.before").textContent() === repaired) ||
          (conflict === "delete" && name === "Allow deletion") ||
          (conflict === "recreate" && name === "Allow creation" && run !== first)) {
        await changeDuringReview(conflict);
      }
      if ((!conflict || crossClient) && !lostDecision && name === "Allow creation") {
        lostDecision = {operation, drop:"request", attempts:0, forwarded:0, checks:0};
        decisionFaults.set(operation, lostDecision);
        await button.click();
        const check = section.getByRole("button", {name:"Check approval", exact:true});
        try {
          await check.waitFor();
        } catch (err) {
          console.error("EDGE missing recovery", JSON.stringify(lostDecision), "disabled", await button.isDisabled());
          throw err;
        }
        assert.equal(await button.isDisabled(), true);
        await check.click();
        await section.getByText(/Could not check the approval/).waitFor();
        assert.equal(await button.isDisabled(), true);
        assert.equal(lostDecision.attempts, 1);
        assert.equal(lostDecision.checks, 1);
        await check.click();
        await check.waitFor({state:"hidden"}).catch(error => { throw reviewFailure ?? error; });
        if (reviewFailure) throw reviewFailure;
        if (crossClient) {
          await button.waitFor({state:"hidden"});
          for (const phase of ["live","reload"]) {
            if (phase === "reload") await p.reload();
            await p.locator(".turn-denial").first().waitFor();
            assert.equal(await p.locator("#runs").inputValue(), run);
            assert.equal(await p.locator("#sessions").inputValue(), session);
            assert.equal(await p.locator(".operation-actions .primary").count(), 0);
            console.log("EDGE external denial", JSON.stringify({phase,session,run,operation,...lostDecision}));
          }
          assert.equal(lostDecision.forwarded, 0);
          assert.equal(lostDecision.attempts, 1);
          assert.equal(lostDecision.checks, 2);
          return;
        }
        assert.equal(await section.getAttribute("data-operation-id"), operation);
        assert.equal(await section.locator("pre.after").textContent(), original);
        assert.equal(lostDecision.attempts, 1);
        assert.equal(lostDecision.forwarded, 0);
        assert.equal(lostDecision.checks, 2);
      } else if (!conflict && !lostReceipt && name === "Allow command") {
        lostReceipt = {operation, drop:"response", attempts:0, forwarded:0};
        decisionFaults.set(operation, lostReceipt);
      }
      await button.click();
      await p.locator('section[data-operation-id="' + operation + '"]')
        .getByRole("button", { name, exact:true }).waitFor({state:"hidden"});
    };
    const restoreSaved = async name => {
      await p.locator("#details-activity").click();
      const panel = p.locator("#operation-activity");
      await panel.waitFor();
      if (!await panel.evaluate(el => el.open))
        await p.locator("#operation-activity-summary").click();
      const restore = p.locator('#operations section[data-operation-id="' + lastEdit + '"]')
        .getByRole("button", {name});
      await restore.click();
    };
    const conflictNotice = async () => {
      const run = await p.locator("#runs").inputValue();
      for (const phase of ["live", "reload"]) {
        if (phase === "reload") await p.reload();
        const failure = p.locator("#run-failure");
        await failure.waitFor();
        assert.match(await failure.innerText(), /file changed or was busy/i);
        const label={delete:"Delete created file",recreate:"Recreate deleted file",restore:"Restore previous contents"}[conflict];
        assert.equal(await failure.locator(".restore-conflict").innerText(),label+" · clamp.cjs");
        assert.equal(await p.locator("#runs").inputValue(), run);
        await p.locator("#details-activity").click();
        const panel = p.locator("#operation-activity");
        await panel.waitFor();
        if (!await panel.evaluate(el => el.open)) await p.locator("#operation-activity-summary").click();
        const section = p.locator('#operations section[data-operation-id="' + lastEdit + '"]');
        const note = section.locator(".file-conflict");
        await note.waitFor();
        assert.match(await note.innerText(), conflict === "restore" ? /Edit stopped/ : conflict === "delete" ? /Deletion stopped/ : /Creation stopped/);
        assert.ok((await section.innerText()).includes("clamp.cjs"));
        assert.equal(await section.locator(".operation-restore").count(), 0);
        console.log("EDGE conflict", JSON.stringify({phase, mode:conflict, session, run, operation:lastEdit}));
      }
    };
    await allow("Allow creation", "clamp.cjs");
    if (crossClient) return;
    const offlineEdit=conflict==="crash-edit";
    if (conflict === "crash" || offlineEdit) {
      await changeDuringReview("crash");
      await p.reload();
      await p.locator("#run-failure").getByText(/backend restarted/i).waitFor();
      assert.equal(await p.locator("#sessions").inputValue(),session);
      assert.equal(await p.locator("#runs").inputValue(),first);
      assert.equal(await p.locator(".operation-actions .primary").count(),0);
      if(offlineEdit){
        await restoreSaved(/Delete created file .*clamp\.cjs/);
        for(const phase of ["live","reload"]){
          if(phase==="reload")await p.reload();
          await p.locator("#run-failure").getByText(/file changed or was busy/i).waitFor();
          assert.equal(await p.locator("#run-failure .restore-conflict").innerText(),"Delete created file · clamp.cjs");
          const undo=await p.locator("#runs").inputValue();
          assert.ok(undo && undo!==first);
          assert.equal(await p.locator("#sessions").inputValue(),session);
          assert.equal(await p.locator(".operation-actions .primary").count(),0);
          console.log("EDGE rejected undo",JSON.stringify({phase,session,undo}));
        }
      }
      await p.locator("#prompt").fill("Run node --test clamp.test.cjs and report the result. Do not edit any files.");
      await p.locator("#send").click();
      await allow("Allow command", "clamp.test.cjs");
      await p.getByText("Five tests passed.",{exact:true}).first().waitFor();
      assert.equal(await p.locator("#sessions").inputValue(),session);
      const second=await p.locator("#runs").inputValue();
      await p.reload();
      await p.locator("#details-metrics").click();
      const panel=p.locator("#inspector-metrics");
      await panel.locator(".session-stat-grid").first().waitFor();
      assert.equal(await p.locator("#sessions").inputValue(),session);
      assert.equal(await p.locator("#runs").inputValue(),second);
      const grid=await panel.locator(".session-stat-grid > div").evaluateAll(nodes=>
        Object.fromEntries(nodes.map(n=>[n.querySelector("dt").innerText,n.querySelector("dd").innerText])));
      console.log("EDGE restart metrics",JSON.stringify(grid));
      const details=panel.locator("details.turn-usage");
      assert.equal(await details.count(),offlineEdit?3:2);
      assert.match(await panel.innerText(),/Cache rate based on 3 of 4 requests\./);
      for (const [index,row] of (await details.all()).entries()) {
        if(!await row.evaluate(el=>el.open))await row.locator("summary").click();
        if(offlineEdit && index===1){
          console.log("EDGE offline turn",JSON.stringify(await row.innerText()));
          assert.equal(await row.locator("table").count(),0);
          continue;
        }
        const cells=await row.locator("tbody tr,tfoot tr").evaluateAll(rows=>
          rows.map(tr=>Array.from(tr.cells,c=>c.innerText).slice(0,4)));
        assert.deepEqual(cells,index===0?
          [["1","103","10","20"],["2","104","10","20"],["All","207","20","40"]]:
          [["1","101","10","20"],["2","—","—","—"],["All","≥101","≥10","≥20"]]);
        if(index>0)assert.match(await row.innerText(),/#2 · Interrupted/);
        console.log("EDGE restart requests",JSON.stringify({turn:(offlineEdit?3:2)-index,cells}));
      }
      verifyRestartMetrics(grid,offlineEdit);
      console.log("EDGE resumed session",JSON.stringify({session,first,second}));
      return;
    }
    await p.getByText("Created clamp.cjs.", { exact: true }).first().waitFor();
    if(conflict==="crash-command"||conflict==="stop-command"){
      await p.locator("#prompt").fill("Run node --test reversed.test.cjs once and report the result. Do not change any files.");
      await p.locator("#send").click();
      await allow("Allow command","reversed.test.cjs");
      const run=await p.locator("#runs").inputValue();
      if(conflict==="stop-command"){
        await changeDuringReview("stop-command");
        const stop=p.locator("#cancel");
        assert.equal(await stop.getAttribute("data-run-id"),run);
        const posts=[];
        p.on("request",r=>{
          if(r.method()==="POST"&&r.url().endsWith("/cancel"))posts.push(new URL(r.url()).pathname);
        });
        const primary=await p.locator("#workspace-picker").inputValue();
        const other=await p.locator(".workspace-toggle:not(.selected)").getAttribute("data-workspace-id");
        assert.ok(primary&&other&&primary!==other);
        const select=async id=>{
          await p.locator('.workspace-toggle[data-workspace-id="'+id+'"]').click();
          await p.waitForFunction(id=>document.querySelector("#workspace-picker").value===id&&
            document.querySelector("#workspace-control").dataset.switching==="false",id);
        };
        await select(other);
        assert.match(await p.locator("#workspace-label").innerText(),/xlang3/i);
        assert.ok(await stop.isHidden());
        assert.notEqual(await p.locator("#sessions").inputValue(),session);
        assert.doesNotMatch(await p.locator("#history").innerText(),/reversed\.test\.cjs/);
        await select(primary);
        await stop.waitFor();
        assert.equal(await stop.getAttribute("data-run-id"),run);
        assert.equal(await p.locator("#sessions").inputValue(),session);
        assert.equal(posts.length,0);
        console.log("EDGE COMMAND SWITCH PASS",run);
        const start=Date.now();
        const fault=process.env.EDGE_TEST_SWITCH_STOP;
        if(fault==="lost-stop"||fault==="lost-ack"){
          // Drop the actual browser request or its response. Never resend
          // the POST through a different client or workspace binding.
          const cdp=await p.context().newCDPSession(p);
          const requestStage=fault==="lost-stop"?"Request":"Response";
          const paused=Promise.withResolvers();
          cdp.once("Fetch.requestPaused",event=>paused.resolve(event));
          await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*/runs/"+run+"/cancel",requestStage}]});
          await stop.click();
          const event=await Promise.race([paused.promise,p.waitForTimeout(3000).then(()=>{throw Error("Stop interception timed out");})]);
          assert.equal(event.request.method,"POST");
          assert.equal(event.responseStatusCode,fault==="lost-ack"?202:undefined);
          await p.locator('.workspace-toggle[data-workspace-id="'+other+'"]').click();
          await p.locator('#workspace-control[data-switching="true"]').waitFor({state:"attached"});
          await cdp.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"Failed"});
          await cdp.detach();
          await p.locator('#workspace-control[data-switching="false"]').waitFor({state:"attached"});
          assert.equal(await p.locator("#workspace-picker").inputValue(),other);
          const warning=p.locator(".workspace-stop-warning");
          await warning.waitFor({timeout:2500});
          assert.match(await warning.innerText(),/vue-benchmark/i);
          assert.ok((await warning.innerText()).includes(run.slice(0,8)));
          assert.match(await warning.innerText(),/may still be running/);
          assert.ok(await stop.isHidden());
          assert.equal(posts.length,1);
          await warning.getByRole("button",{name:"Dismiss"}).click();
          await warning.waitFor({state:"detached"});
          await select(primary);
          if(fault==="lost-stop"){
            await stop.waitFor();
            assert.equal(await stop.getAttribute("data-run-id"),run);
            assert.equal(posts.length,1);
            await stop.click();
          }
          console.log("EDGE STOP LOSS PASS",run,fault);
        }else if(fault==="command"){
          const path="**/runs/"+run+"/cancel";
          const held=Promise.withResolvers(),release=Promise.withResolvers();
          await p.route(path,async route=>{
            held.resolve();
            await release.promise;
            await route.continue();
          },{times:1});
          const order=[];
          p.on("request",r=>{if(r.url().endsWith("/ui/workspaces/select"))order.push("select");});
          p.on("response",r=>{if(r.url().endsWith("/runs/"+run+"/cancel"))order.push("cancel");});
          let reply;
          try{
            await stop.click();
            await Promise.race([held.promise,p.waitForTimeout(3000).then(()=>{throw Error("Stop was not dispatched");})]);
            await p.locator('.workspace-toggle[data-workspace-id="'+other+'"]').click();
            await p.locator('#workspace-control[data-switching="true"]').waitFor({state:"attached"});
            assert.ok(await p.locator("#workspace-picker").isDisabled());
            reply=p.waitForResponse(path);
          }finally{release.resolve();}
          const response=await reply;
          assert.ok(response.ok(),String(response.status()));
          await response.finished();
          await p.locator('#workspace-control[data-switching="false"]').waitFor({state:"attached"});
          assert.deepEqual(order,["cancel","select"]);
          assert.equal(await p.locator("#workspace-picker").inputValue(),other);
          assert.ok(await stop.isHidden());
          assert.doesNotMatch(await p.locator("#history").innerText(),/reversed\.test\.cjs|Cancelled/);
          await select(primary);
          console.log("EDGE COMMAND DELAY PASS",run,response.status());
        }else await stop.click();
        await stop.waitFor({state:"hidden",timeout:5000});
        const elapsed=Date.now()-start;
        for(const phase of ["live","reload"]){
          if(phase==="reload")await p.reload();
          await p.locator("#history .usage-toggle").filter({hasText:/Cancelled/}).first().waitFor();
          assert.equal(await p.locator("#runs").inputValue(),run);
          assert.equal(await p.locator("#sessions").inputValue(),session);
          await p.locator("#details-activity").click();
          const panel=p.locator("#operation-activity");
          await panel.waitFor();
          if(!await panel.evaluate(el=>el.open))await p.locator("#operation-activity-summary").click();
          const section=p.locator("#operations section[data-operation-id]").filter({hasText:"reversed.test.cjs"});
          await section.waitFor();
          assert.match(await section.innerText(),/cancelled/i);
          assert.equal(await section.locator(".operation-actions .primary").count(),0);
        }
        const testPrompt="Run node --test clamp.test.cjs once. Do not change files.";
        await p.locator("#prompt").fill(testPrompt);
        await p.locator("#send").click();
        await p.locator("#run-failure").getByText(/blocked this action before it started/i).waitFor();
        await p.locator("#details-activity").click();
        const panel=p.locator("#operation-activity");
        if(!await panel.evaluate(el=>el.open))await p.locator("#operation-activity-summary").click();
        const blocked=p.locator("#operations section[data-operation-id]").filter({hasText:"clamp.test.cjs"});
        assert.match(await blocked.locator(".blocked-effect").innerText(),/command did not run/);
        await blocked.getByRole("button",{name:"Inspect earlier operation"}).click();
        const held=p.locator("#operations section[data-operation-id]").filter({hasText:"reversed.test.cjs"});
        const release=held.getByRole("button",{name:"Acknowledge and release workspace quarantine"});
        await release.waitFor();
        assert.equal(await p.locator("#runs").inputValue(),run);
        assert.ok(await release.isDisabled());
        assert.match(await held.innerText(),/stdout · \d+ bytes/);
        await held.getByLabel("Process reconciliation note").fill("Checked PID marker and source contents after command cancellation.");
        assert.ok(await release.isDisabled());
        await held.getByLabel(/I inspected the workspace/).check();
        await release.click();
        await release.waitFor({state:"detached"});
        await held.locator(".command-reviewed").waitFor();
        assert.match(await held.locator("h4").innerText(),/cancelled/i);
        await p.reload();
        await p.locator("#history .usage-toggle").filter({hasText:/Cancelled/}).first().waitFor();
        await p.locator("#details-activity").click();
        if(!await panel.evaluate(el=>el.open))await p.locator("#operation-activity-summary").click();
        await held.locator(".command-reviewed").waitFor();
        await p.locator("#prompt").fill(testPrompt);
        await p.locator("#send").click();
        await allow("Allow command","clamp.test.cjs");
        await p.getByText("Five tests passed after review.",{exact:true}).first().waitFor();
        assert.equal(posts.length,fault==="lost-stop"?2:1);
        assert.ok(posts.every(path=>path.endsWith("/runs/"+run+"/cancel")));
        console.log("EDGE COMMAND STOP PASS",JSON.stringify({session,run,elapsed}));
        return;
      }
      await changeDuringReview("crash");
      for(const phase of ["restart","reload"]){
        await p.reload();
        await p.locator("#run-failure").getByText(/backend restarted/i).waitFor();
        assert.equal(await p.locator("#sessions").inputValue(),session);
        assert.equal(await p.locator("#runs").inputValue(),run);
        await p.locator("#details-activity").click();
        const panel=p.locator("#operation-activity");
        await panel.waitFor();
        if(!await panel.evaluate(el=>el.open))await p.locator("#operation-activity-summary").click();
        const section=p.locator("#operations section[data-operation-id]").filter({has:p.locator(".command-restart")});
        await section.waitFor();
        const operation=await section.getAttribute("data-operation-id");
        assert.match(await section.innerText(),/reversed\.test\.cjs/);
        assert.match(await section.innerText(),/verified stop and complete output/);
        assert.equal(await section.locator("textarea,.operation-actions .primary").count(),0);
        console.log("EDGE interrupted command",JSON.stringify({phase,session,run,operation}));
      }
      await p.locator("#prompt").fill("Run node --test clamp.test.cjs once. Do not change files.");
      await p.locator("#send").click();
      await p.locator("#run-failure").getByText(/blocked this action before it started/i).waitFor();
      const blocked=await p.locator("#runs").inputValue();
      assert.ok(blocked&&blocked!==run&&blocked!==first);
      for(const phase of ["live","reload"]){
        if(phase==="reload")await p.reload();
        await p.locator("#run-failure").getByText(/blocked this action before it started/i).waitFor();
        assert.equal(await p.locator("#sessions").inputValue(),session);
        assert.equal(await p.locator("#runs").inputValue(),blocked);
        assert.equal(await p.getByRole("button",{name:"Allow command",exact:true}).count(),0);
        await p.locator("#details-activity").click();
        const panel=p.locator("#operation-activity");
        if(!await panel.evaluate(el=>el.open))await p.locator("#operation-activity-summary").click();
        const cancelled=p.locator("#operations section[data-operation-id]").filter({hasText:"clamp.test.cjs"});
        await cancelled.waitFor();
        assert.match(await cancelled.locator('h4').innerText(),/blocked before approval/i);
        assert.match(await cancelled.locator('.blocked-effect').innerText(),/command did not run/);
        assert.doesNotMatch(await cancelled.textContent(),/Awaiting decision/);
        const attempt=await cancelled.getAttribute("data-operation-id");
        console.log("EDGE blocked command",JSON.stringify({phase,session,blocked,attempt}));
      }
      await p.locator("#prompt").fill("Fix clamp.cjs so the function handles either order of bounds. Leave tests alone.");
      await p.locator("#send").click();
      await p.waitForFunction(prior=>document.querySelector("#runs").value!==prior,blocked);
      await p.locator("#run-failure").getByText(/blocked this action before it started/i).waitFor();
      const edit=await p.locator("#runs").inputValue();
      await p.reload();
      await p.locator("#run-failure").getByText(/blocked this action before it started/i).waitFor();
      assert.equal(await p.locator("#runs").inputValue(),edit);
      await p.locator("#details-activity").click();
      const activity=p.locator("#operation-activity");
      if(!await activity.evaluate(el=>el.open))await p.locator("#operation-activity-summary").click();
      const proposal=p.locator("#operations section[data-operation-id]").filter({hasText:"clamp.cjs"});
      await proposal.waitFor();
      assert.match(await proposal.locator('h4').innerText(),/blocked before approval/i);
      assert.match(await proposal.locator('.blocked-effect').innerText(),/file change was not applied/);
      assert.doesNotMatch(await proposal.textContent(),/Awaiting decision/);
      assert.equal(await proposal.locator("pre.before").textContent(),original);
      assert.equal(await proposal.locator("pre.after").textContent(),repaired);
      assert.equal(await proposal.locator(".operation-actions .primary").count(),0);
      const write=await proposal.getAttribute("data-operation-id");
      await proposal.getByRole("button",{name:"Inspect earlier operation"}).click();
      const held=p.locator("#operations section[data-operation-id]").filter({has:p.locator(".command-restart")});
      await held.waitFor();
      assert.equal(await p.locator("#sessions").inputValue(),session);
      assert.equal(await p.locator("#runs").inputValue(),run);
      assert.ok(await held.evaluate(el=>document.activeElement===el),"Expected focus on the interrupted operation");
      console.log("EDGE inspected blocker",JSON.stringify({session,edit,write,run,operation:await held.getAttribute("data-operation-id")}));
      await held.getByRole("button",{name:"Back to blocked action"}).click();
      await proposal.waitFor();
      assert.equal(await p.locator("#runs").inputValue(),edit);
      assert.equal(await proposal.getAttribute("data-operation-id"),write);
      assert.ok(await proposal.evaluate(el=>document.activeElement===el));
      console.log("EDGE returned to blocked action",JSON.stringify({session,edit,write}));
      await p.locator("#prompt").fill("Read clamp.cjs again and tell me whether the original expression is still present. Do not edit anything.");
      await p.locator("#send").click();
      await p.getByText("The original clamp expression is still present.",{exact:true}).first().waitFor();
      const inspect=await p.locator("#runs").inputValue();
      assert.equal(await p.locator("#sessions").inputValue(),session);
      console.log("EDGE protected edit",JSON.stringify({session,edit,write,inspect}));
      return;
    }
    await restoreSaved(/Delete created file .*clamp\.cjs/);
    await allow("Allow deletion", "clamp.cjs");
    if (conflict === "delete") return await conflictNotice();
    await p.getByText("Removed the unchanged file created by xMind.", {exact:true}).first().waitFor();
    console.log("EDGE RESTORE delete", lastEdit);
    await p.reload();
    await restoreSaved(/Recreate deleted file .*clamp\.cjs/);
    await allow("Allow creation", "clamp.cjs");
    if (conflict === "recreate") return await conflictNotice();
    await p.getByText("Recreated the removed file from its saved contents.", {exact:true}).first().waitFor();
    console.log("EDGE RESTORE recreate", lastEdit);
    await p
      .locator("#prompt")
      .fill(
        "Run node --test clamp.test.cjs and report the result. Do not edit any files.",
      );
    await p.locator("#send").click();
    await allow("Allow command", "clamp.test.cjs");
    await p.getByText("Five tests passed.", { exact: true }).first().waitFor();
    await p.locator("#prompt").fill(
      "Run the reversed bounds test in reversed.test.cjs. Fix clamp.cjs so it handles either order of the bounds, then rerun the failing test and both suites. Leave tests unchanged.",
    );
    await p.locator("#send").click();
    await allow("Allow command", "reversed.test.cjs");
    await allow("Allow edit", "clamp.cjs", original, repaired);
    await allow("Allow command", "reversed.test.cjs");
    await allow("Allow command", "clamp.test.cjs", "reversed.test.cjs");
    await p.getByText("Reversed bounds failed before the fix. All six tests now pass.", {exact:true}).first().waitFor();
    await p.reload();
    const record = p.locator("#history details.completed-actions");
    const heading = record.locator("summary");
    await heading.waitFor();
    assert.match(await heading.innerText(), /1 failed command/);
    assert.match(await heading.innerText(), /Test reports before the latest edit · 1 of 3/);
    await heading.click();
    const receipts = await record.locator("bdi").allInnerTexts();
    assert.equal(receipts.length, 4);
    assert.match(receipts[0], /exit 1.*0 passed · 1 failed/s);
    assert.match(receipts[1], /Edited clamp\.cjs/);
    assert.match(receipts[2], /exit 0.*1 passed · 0 failed/s);
    assert.match(receipts[3], /exit 0.*6 passed · 0 failed/s);
    console.log("EDGE REPAIR RECEIPTS", JSON.stringify(receipts));
    await p.locator("#details-metrics").click();
    await p
      .locator("#inspector-metrics")
      .getByText("1,155", { exact: true })
      .first()
      .waitFor();
    assert.equal(await p.locator("#sessions").inputValue(), session);
    for (const number of [2, 3])
      await p.locator("#inspector-metrics summary").filter({hasText:"Turn " + number + " · 0 model requests"}).waitFor();
    for (const [number, start, count] of [[1,101,2],[4,103,2],[5,105,6]]) {
      const metrics = p.locator("#inspector-metrics");
      await metrics
        .locator("summary")
        .filter({ hasText: "Turn " + number + " · " + count + " requests" })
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
        Array.from({length: count}, (_, i) => [String(start + i), "10", "20"]),
      );
    }
    for (const [action, before, after] of [["undo", repaired, original], ["redo", original, repaired], ["deny", repaired, original]]) {
      await restoreSaved(/Restore previous contents .*clamp\.cjs/);
      if (action === "deny") {
        await allow("Deny", "clamp.cjs", before, after);
        const run = await p.locator("#runs").inputValue();
        for (const phase of ["live", "reload"]) {
          if (phase === "reload") await p.reload();
          const failure = p.locator("#run-failure");
          await failure.waitFor();
          assert.match(await failure.innerText(), /Permission was denied.*earlier actions in Activity/s);
          assert.equal(await p.locator("#runs").inputValue(), run);
          console.log("EDGE DENIAL", phase, run);
        }
      } else {
        await allow("Allow edit", "clamp.cjs", before, after);
        if (conflict === "restore") return await conflictNotice();
        console.log("EDGE RESTORE", action, lastEdit);
      }
    }
    assert.equal(lostDecision.attempts, 2);
    assert.equal(lostDecision.forwarded, 1);
    assert.equal(lostReceipt.attempts, 1);
    assert.equal(lostReceipt.forwarded, 1);
    assert.equal(lostReceipt.status, 200);
    console.log("EDGE recovery", JSON.stringify([lostDecision, lostReceipt]));
    console.log("EDGE HANDOFF PASS", browser.version());
  } catch (error) {
    console.error(error.message.slice(0,300));
    console.log((await p.locator("body").innerText()).slice(-940));
    throw error;
  } finally {
    await browser.close();
  }
}

const rows = (file, label) =>
  readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.startsWith(label))
    .map((line) => JSON.parse(line.slice(label.length)));
function verifyRestartMetrics(grid,offlineEdit=false){
  const expected={Turns:offlineEdit?"3":"2",Requests:"4","Failed turns":offlineEdit?"2":"1","Cancelled turns":"0",Retries:"0",
    Input:"≥308",Output:"≥30","Total tokens":"≥338","Cached input":"≥60","Cache hit rate":"19.5%"};
  for(const [key,value] of Object.entries(expected))assert.equal(grid[key],value,key);
}
if(process.argv[2]==="--verify-command-crash"){
  const [log,edge]=process.argv.slice(3);
  const exits=rows(log,"HANDOFF command exit ");
  assert.equal(exits.length,1);
  const {session,first,creation,run,operation,pids,elapsed}=exits[0];
  assert.ok(session&&first&&creation&&run&&operation&&first!==run&&creation!==operation);
  assert.ok(Number.isInteger(elapsed)&&elapsed>=0&&elapsed<5000);
  assert.equal(pids.length,2);
  assert.ok(pids.every(p=>Number.isSafeInteger(p)&&p>1)&&pids[0]!==pids[1]);
  const approvals=rows(edge,"EDGE approve ");
  const legacy=process.argv[5]==="--before-preflight";
  assert.equal(approvals.length,legacy?3:2);
  const notices=rows(edge,"EDGE blocked command ");
  const {blocked}=notices[0];
  const attempt=legacy?approvals[2].operation:notices[0].attempt;
  assert.ok(blocked&&attempt&&blocked!==first&&blocked!==run&&attempt!==operation&&attempt!==creation);
  assert.deepEqual(approvals,[{session,run:first,operation:creation},{session,run,operation},...(legacy?[{session,run:blocked,operation:attempt}]:[])]);
  assert.deepEqual(notices,["live","reload"].map(phase=>({phase,session,blocked,...(legacy?{}:{attempt})})));
  assert.deepEqual(rows(log,"HANDOFF preflight "),legacy?[]:[{blocked,attempt,events:["operation.cancelled"],actor:""}]);
  assert.deepEqual(rows(edge,"EDGE interrupted command "),["restart","reload"].map(phase=>({phase,session,run,operation})));
  const files=!legacy&&process.argv[5]!=="--command-only";
  if(files){
    const reviews=rows(edge,"EDGE protected edit ");
    assert.equal(reviews.length,1);
    const {edit,write,inspect}=reviews[0];
    assert.ok(edit&&write&&inspect);
    assert.equal(new Set([first,run,blocked,edit,inspect]).size,5);
    assert.equal(new Set([creation,operation,attempt,write]).size,4);
    assert.deepEqual(reviews,[{session,edit,write,inspect}]);
    if(process.argv[5]!=="--before-inspection"){
      assert.deepEqual(rows(edge,"EDGE inspected blocker "),[{session,edit,write,run,operation}]);
      assert.deepEqual(rows(edge,"EDGE returned to blocked action "),[{session,edit,write}]);
    }
    assert.deepEqual(rows(log,"HANDOFF protected edit "),[{session,edit,write,inspect,writeEvents:["operation.cancelled"],sha256:createHash("sha256").update(original).digest("hex")}]);
  }
  assert.deepEqual(rows(log,"HANDOFF command recovery "),[{session,run,operation,blocked,attempt,calls:files?8:4,state:"uncertain",reason:"server_restart",tokens:files?916:450}]);
  console.log("HANDOFF MATCH command interrupted, two PIDs retired, no replay");
}else if (process.argv[2] === "--verify-restart") {
  const [log,edge]=process.argv.slice(3);
  const recovered=rows(log,"HANDOFF recovered ");
  assert.equal(recovered.length,1);
  const {session,first,second,creation,command,sha256,requests}=recovered[0];
  assert.ok(session && first && second && first!==second && creation && command && creation!==command);
  assert.equal(sha256,createHash("sha256").update(original).digest("hex"));
  assert.deepEqual(requests,["completed","interrupted","completed","completed"]);
  const written={session,run:first,operation:creation};
  assert.deepEqual(rows(log,"HANDOFF crash "),[written]);
  assert.deepEqual(rows(edge,"EDGE approve "),[written,{session,run:second,operation:command}]);
  assert.deepEqual(rows(edge,"EDGE resumed session "),[{session,first,second}]);
  const totals=rows(edge,"EDGE restart metrics ");
  assert.equal(totals.length,1);
  const offlineEdit=process.argv[5]==="--offline-edit";
  verifyRestartMetrics(totals[0],offlineEdit);
  const edits=rows(log,"HANDOFF offline edit ");
  const turns=rows(edge,"EDGE offline turn ");
  assert.equal(edits.length,Number(offlineEdit));
  assert.equal(turns.length,Number(offlineEdit));
  const undo=edits[0]?.undo;
  if(offlineEdit){
    assert.ok(undo && undo!==first && undo!==second);
    assert.deepEqual(edits,[{session,undo,sha256:createHash("sha256").update(original+'module.exports.unit = "degrees";\n').digest("hex")}]);
    assert.match(turns[0],/Turn 2 · Failed · 0 requests.*file changed or was busy.*No model request was recorded/is);
  }
  assert.deepEqual(rows(edge,"EDGE rejected undo "),offlineEdit?["live","reload"].map(phase=>({phase,session,undo})):[]);
  console.log("HANDOFF MATCH restart preserved one creation and one command with partial usage");
} else if (process.argv[2] === "--verify-external") {
  const decisions = rows(process.argv[3], "HANDOFF CLI DENY ");
  assert.equal(decisions.length, 1);
  const [decision] = decisions;
  for (const key of ["session","run","operation"]) assert.ok(decision[key]);
  assert.deepEqual(rows(process.argv[4], "EDGE attempt "), decisions);
  assert.deepEqual(rows(process.argv[4], "EDGE external denial "), ["live","reload"].map(phase =>
    ({phase,...decision,drop:"request",attempts:1,forwarded:0,checks:2})));
  assert.deepEqual(rows(process.argv[3], "HANDOFF cancellation "), [
    {...decision,reason:"permission_denied",calls:1,file:false}
  ]);
  console.log("HANDOFF MATCH external denial verified");
} else if (process.argv[2] === "--verify-conflict") {
  const mode = process.argv[5];
  assert.ok(["delete","recreate","restore"].includes(mode));
  const restoring=mode==="restore";
  const protectedRows = rows(process.argv[3], "HANDOFF protected ");
  assert.equal(protectedRows.length, 1);
  const {session, run, operation} = protectedRows[0];
  assert.match(session, /^[a-f0-9]{32}$/);
  assert.match(run, /^[a-f0-9]{32}$/);
  assert.match(operation, mode === "delete" ? /^[a-f0-9]{32}-0$/ : /^[a-f0-9]{32}$/);
  const expected = (restoring ? repaired : mode === "delete" ? original : "") + "// Independent developer change while review is open.\n";
  assert.deepEqual(protectedRows[0], {mode, session, run, operation, calls:restoring ? 10 : 2,
    reason:restoring ? "stale_edit_precondition" : mode === "delete" ? "removal_precondition_failed" : "creation_precondition_failed",
    operationState:"failed", terminal:"run.failed", diagnostic:"file_version_conflict", totalTokens:restoring ? 1155 : 223,
    sha256:createHash("sha256").update(expected).digest("hex")});
  const approvals = rows(process.argv[4], "EDGE approve ");
  assert.equal(approvals.length, restoring ? 9 : mode === "delete" ? 2 : 3);
  assert.ok(approvals.every(a => a.session === session));
  assert.equal(new Set(approvals.map(a => a.operation)).size, approvals.length);
  assert.equal(new Set(approvals.map(a => a.run)).size, restoring ? 6 : approvals.length);
  assert.deepEqual(approvals.at(-1), {session, run, operation});
  assert.deepEqual(rows(process.argv[4], "EDGE conflict "),
    ["live","reload"].map(phase => ({phase, mode, session, run, operation})));
  console.log("HANDOFF MATCH", mode, "conflict, file bytes and replay verified");
} else if (process.argv[2] === "--verify") {
  const journals = rows(process.argv[3], "HANDOFF journal ");
  assert.equal(journals.length, 1);
  const [journal] = journals;
  assert.equal(journal.calls, 10);
  assert.equal(new Set(journal.ops.map(op => op.id)).size, journal.ops.length);
  assert.ok(journal.ops.every(op => op.state === "succeeded"));
  assert.ok(journal.runs.every(run => run.state === "completed" && run.session_id === journal.runs[0].session_id));
  const cycle = journal.ops.length === 10;
  const offset = cycle ? 2 : 0;
  if (process.argv.includes("--cycle")) assert.ok(cycle);
  if (cycle || journal.ops.length === 8) {
    const edge = readFileSync(process.argv[4], "utf8");
    const guest = readFileSync(process.argv[3], "utf8");
    assert.equal(journal.runs.length, 5 + offset);
    for (const [i, action] of [[6 + offset, "undo"], [7 + offset, "redo"]]) {
      assert.equal(journal.ops[i].run_id, journal.runs[i - 3].id);
      assert.equal(journal.ops[i].tool, "replace_file");
      assert.ok(edge.split(/\r?\n/).includes("EDGE RESTORE " + action + " " + journal.ops[i].id));
    }
    const changes = Array.from(guest.matchAll(/^HANDOFF change ([a-f0-9]{64}) ([a-f0-9]{64})\r?$/gm), m => m.slice(1));
    assert.equal(changes.length, 3);
    if (cycle) {
      const ids = journal.ops.slice(0, 3).map(op => op.id);
      const sha256 = createHash("sha256").update(original).digest("hex");
      assert.equal(changes[0][0], sha256);
      assert.deepEqual(rows(process.argv[3], "HANDOFF cycle "), [{ids,sha256,bytes:Buffer.byteLength(original)}]);
      const clean = guest.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
      for (const [i, tool] of ["create_file","patch_file","create_file"].entries()) {
        assert.equal(journal.ops[i].tool, tool);
        assert.equal(journal.ops[i].run_id, journal.runs[i].id);
        const action = i === 1 ? "delete" : "add";
        assert.ok(clean.includes("HANDOFF actions " + (i+1) + " " + JSON.stringify([action])));
        if (i) assert.ok(edge.split(/\r?\n/).includes("EDGE RESTORE " + (i === 1 ? "delete" : "recreate") + " " + ids[i]));
      }
    }
    assert.notEqual(changes[0][0], changes[0][1]);
    assert.deepEqual(changes[1], [...changes[0]].reverse());
    assert.deepEqual(changes[2], changes[0]);
    assert.match(guest, /^HANDOFF conflict [a-f0-9]+ file_version_conflict 0 operations, developer edit preserved\r?$/m);
    assert.match(guest, /^HANDOFF PASS 3 turns 10 requests 6 tests \+ undo and redo\r?$/m);
  } else {
    // Historical repair-only receipts.
    assert.equal(journal.ops.length, 6);
    assert.equal(journal.runs.length, 3);
  }
  if (process.argv.includes("--decision-loss")) {
    assert.ok(cycle);
    assert.deepEqual(rows(process.argv[4], "EDGE recovery "), [[
      {operation:journal.ops[0].id, drop:"request", attempts:2, forwarded:1, checks:2},
      {operation:journal.ops[3].id, drop:"response", attempts:1, forwarded:1, status:200},
    ]]);
    assert.equal(journal.ops[0].tool, "create_file");
    assert.equal(journal.ops[3].tool, "run_process");
    console.log("HANDOFF MATCH lost decision, failed lookup and lost command acknowledgement verified");
  }
  if (process.argv[5] === "--decisions") {
    assert.equal(journal.ops.length, 8 + offset);
    const denied = rows(process.argv[3], "HANDOFF denied ");
    assert.equal(denied.length, 1);
    assert.deepEqual(rows(process.argv[4], "EDGE deny "), denied);
    assert.equal(denied[0].session, journal.runs[0].session_id);
    const edge = readFileSync(process.argv[4], "utf8").split(/\r?\n/);
    for (const phase of ["live", "reload"])
      assert.ok(edge.includes("EDGE DENIAL " + phase + " " + denied[0].run));
    const guest = readFileSync(process.argv[3], "utf8").split(/\r?\n/);
    const decisions = guest.filter(line => line.startsWith("HANDOFF decision "));
    assert.equal(decisions.length, 2);
    const seen = new Set([...journal.ops.map(op => op.id), ...journal.runs.map(r => r.id)]);
    const unique = id => {
      assert.match(id, /^[a-f0-9]{32}$/);
      assert.ok(!seen.has(id));
      seen.add(id);
    };
    unique(denied[0].run);
    unique(denied[0].operation);
    for (const [i, line] of decisions.entries()) {
      const [, , choice, run, op, ...outcome] = line.split(" ");
      unique(run);
      unique(op);
      assert.deepEqual([choice, ...outcome], i === 0
        ? ["deny", "denied", "denied", "permission_denied"]
        : ["allow", "ready", "failed", "file_version_conflict"]);
      assert.ok(guest.includes("HANDOFF replay " + run + " " + outcome.at(-1) +
        " private by default, watch and usage agree"));
    }
    console.log("HANDOFF MATCH denial, review conflict and diagnostic replay verified");
  }
  const approved = rows(process.argv[4], "EDGE approve ");
  assert.deepEqual(
    approved,
    journal.ops.map((op) => ({
      session: journal.runs.find(run => run.id === op.run_id).session_id,
      run: op.run_id,
      operation: op.id,
    })),
  );
  console.log(
    "HANDOFF MATCH all session, run and operation identities verified",
  );
}

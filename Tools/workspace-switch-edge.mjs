import assert from "node:assert/strict";

export async function switchEdge(chromium, port, guidance=false, nested=false, changeBranch=false, changeOrigin=false) {
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  const release=Promise.withResolvers(), resumeRead=Promise.withResolvers();
  const stream=guidance&&!nested&&process.env.EDGE_TEST_SWITCH_STOP==="stream";
  const stopAcross=stream||guidance&&!nested&&process.env.EDGE_TEST_SWITCH_STOP==="1";
  const stopped=Promise.withResolvers(),releaseStop=Promise.withResolvers();
  const stopPaths=[];
  let stoppedRun,stoppedSession,oldStop;
  let routeFailure;
  const proceed=async route=>{
    try{await route.continue();}catch(error){routeFailure??=error;}
  };
  try {
    const p=await browser.newPage({viewport:{width:1500,height:940}});
    p.setDefaultTimeout(10000);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    const q=id=>p.locator("#"+id);
    const review=()=>p.getByText("Review pending action",{exact:true}).first().click();
    await review();
    const allow=p.getByRole("button",{name:"Allow creation",exact:true});
    await allow.waitFor();
    const session=await q("sessions").inputValue(), run=await q("runs").inputValue();
    const primary=await q("workspace-picker").inputValue();
    const secondary=await p.locator(".workspace-toggle:not(.selected)").getAttribute("data-workspace-id");
    assert.ok(primary&&secondary&&primary!==secondary&&session&&run);
    const select=id=>p.locator('.workspace-toggle[data-workspace-id="'+id+'"]').click();
    const ready=id=>p.waitForFunction(id=>document.querySelector("#workspace-picker").value===id&&
      document.querySelector("#workspace-control").dataset.switching==="false",id);
    const queued="Add a comment to clamp.cjs only in the original project.";
    const draft="Unsaved follow-up for the original workspace";
    await q("prompt").fill(queued);
    assert.match(await q("send").innerText(),/Queue/);
    await q("send").click();
    const cancel=p.locator(".inbox-cancel");
    await cancel.waitFor();
    const inbox=await cancel.getAttribute("data-inbox-id");
    await q("prompt").fill(draft);
    const blocked=Promise.withResolvers();
    await p.route("**/ui/workspaces/select",async route=>{
      blocked.resolve();
      await release.promise;
      await proceed(route);
    });
    // Start a real approval, but hold the final proposal recheck until
    // after the user has selected the other workspace.
    const op=await allow.locator("xpath=ancestor::section[@data-operation-id]").getAttribute("data-operation-id");
    const decisionPath="/operations/"+op+"/decision";
    const writes=[];
    p.on("request",request=>{
      if(request.method()==="POST"&&new URL(request.url()).pathname.endsWith(decisionPath))
        writes.push(request.method());
    });
    const recheck=Promise.withResolvers();
    await p.route("**/operations/"+op,async route=>{
      recheck.resolve(route.request());
      await resumeRead.promise;
      await proceed(route);
    });
    const controls=await Promise.all([allow.elementHandle(),cancel.elementHandle()]);
    await allow.click();
    await Promise.race([recheck.promise,p.waitForTimeout(5000).then(()=>{throw Error("Missing approval recheck");})]);
    await select(secondary);
    await Promise.race([blocked.promise,p.waitForTimeout(5000).then(()=>{throw Error("Missing workspace switch");})]);
    for(const id of ["operations","inbox-status"])assert.ok(await q(id).evaluate(el=>el.inert));
    assert.ok(await q("send").isDisabled());
    assert.ok(await q("cancel").isDisabled(),"Stop must be disabled during workspace selection");
    const read=await recheck.promise;
    resumeRead.resolve();
    const response=await Promise.race([read.response(),p.waitForTimeout(5000).then(()=>{throw Error("Unsettled approval recheck");})]);
    console.log("EDGE approval recheck",response?.status(),read.failure()?.errorText);
    assert.equal(response?.status(),200);
    // Exercise the synchronous action guards as well as the inert browser UI.
    for(const control of controls)await control.evaluate(el=>el.click());
    release.resolve();
    await ready(secondary);
    assert.notEqual(await q("sessions").inputValue(),session);
    assert.equal(await q("prompt").inputValue(),"");
    assert.equal(await cancel.count(),0);
    assert.equal(await allow.count(),0);
    assert.equal(await q("operations").locator("[data-operation-id]").count(),0);
    if(guidance){
      await q("prompt").fill("Create clamp.cjs as a secondary policy example. Leave other files unchanged.");
      await q("send").click();
      const proposal=allow.locator("xpath=ancestor::section[@data-operation-id]");
      if(stream){
        await p.waitForFunction(()=>document.querySelector("#turn-progress-text").textContent.includes("Preparing tools"));
        assert.equal(await allow.count(),0);
      }else{
        await review();
        await allow.waitFor();
        assert.match(await proposal.locator(".guidance-binding").textContent(),/AGENTS\.md/);
      }
      if(stopAcross){
        stoppedRun=await q("runs").inputValue();
        stoppedSession=await q("sessions").inputValue();
        assert.ok(stoppedRun&&stoppedRun!==run&&stoppedSession&&stoppedSession!==session);
        const stop=q("cancel");
        await stop.waitFor();
        assert.equal(await stop.getAttribute("data-run-id"),stoppedRun);
        oldStop=await stop.elementHandle();
        const cdp=await p.context().newCDPSession(p);
        cdp.on("Fetch.requestPaused",async ({requestId,request,responseStatusCode})=>{
          try{
            const path=new URL(request.url).pathname;
            stopPaths.push(path);
            assert.equal(request.method,"POST");
            assert.ok(path.endsWith("/runs/"+stoppedRun+"/cancel"));
            assert.equal(responseStatusCode,202);
            stopped.resolve();
            await releaseStop.promise;
          }catch(error){routeFailure??=error;stopped.resolve();}
          try{await cdp.send("Fetch.continueRequest",{requestId});}catch(error){routeFailure??=error;}
        });
        await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*/runs/*/cancel",requestStage:"Response"}]});
        await stop.click();
        await Promise.race([stopped.promise,p.waitForTimeout(5000).then(()=>{throw Error("Missing Stop response");})]);
        if(routeFailure)throw routeFailure;
      }else{
        await proposal.getByRole("button",{name:"Deny",exact:true}).click();
        await allow.waitFor({state:"detached"});
      }
    }
    await q("prompt").fill("Second workspace draft");
    await select(primary);
    await ready(primary);
    await cancel.waitFor();
    if(stopAcross){
      releaseStop.resolve();
      await oldStop.evaluate(el=>el.click());
      await q("cancel").waitFor();
      assert.equal(await q("cancel").getAttribute("data-run-id"),run);
      assert.ok(await q("cancel").isEnabled());
    }
    assert.equal(await cancel.getAttribute("data-inbox-id"),inbox);
    assert.equal(await q("sessions").inputValue(),session);
    assert.equal(await q("runs").inputValue(),run);
    assert.equal(await q("prompt").inputValue(),draft);
    assert.deepEqual(writes,[]);
    await cancel.click();
    await cancel.waitFor({state:"detached"});
    await review();
    const section=allow.locator("xpath=ancestor::section[@data-operation-id]");
    assert.equal(await section.locator("pre.after").textContent(),"module.exports = (value, min, max) => Math.max(min, Math.min(max, value));\n");
    await allow.click();
    if(guidance){
      await q("run-failure").getByText(changeBranch||changeOrigin?/Git checkout changed/:/AGENTS.md changed/).waitFor();
      await q("prompt").fill("Read the current project instructions and create "+(nested?"packages/shared/":"")+"clamp.cjs as originally requested.");
      await q("send").click();
      await p.waitForFunction(previous=>{
        const current=document.querySelector("#runs").value;
        return current && current!==previous;
      },run);
      await review();
      const fresh=p.locator('section[data-operation-id]:not([data-operation-id="'+op+'"])').filter({has:allow});
      await fresh.waitFor();
      const details=await fresh.locator(".guidance-binding").textContent();
      assert.doesNotMatch(details,/No AGENTS|example\.invalid\/fixture|replaced-origin/);
      if(changeOrigin)assert.match(details,/review\/nested.*[a-f0-9]{40}/);
      if(nested)assert.match(details,changeBranch?/review\/next.*[a-f0-9]{40}/:/Git: .*?[a-f0-9]{40}/);
      assert.match(details,nested?/packages\/AGENTS\.md/:/AGENTS\.md/);
      await fresh.getByRole("button",{name:"Allow creation",exact:true}).click();
    }
    await p.getByText("Created clamp.cjs.",{exact:true}).first().waitFor();
    if(nested){
      const original="module.exports = (value, min, max) => Math.max(min, Math.min(max, value));\n";
      const repaired="module.exports = (value, min, max) => Math.max(Math.min(min, max), Math.min(Math.max(min, max), value));\n";
      let last;
      for(const action of ["edit","undo","redo"]){
        const prior=await q("runs").inputValue();
        if(action==="edit"){
          await q("prompt").fill("Update packages/shared/clamp.cjs to handle reversed bounds. Only change the clamp expression.");
          await q("send").click();
        }else{
          await q("details-activity").click();
          const panel=q("operation-activity");
          await panel.waitFor();
          if(!await panel.evaluate(el=>el.open))await q("operation-activity-summary").click();
          await p.locator('#operations section[data-operation-id="'+last+'"]')
            .getByRole("button",{name:/Restore previous contents .*clamp\.cjs/}).click();
        }
        await p.waitForFunction(prev=>{
          const id=document.querySelector("#runs").value;
          return id && id!==prev;
        },prior);
        await review();
        const button=p.getByRole("button",{name:"Allow edit",exact:true});
        const proposal=button.locator("xpath=ancestor::section[@data-operation-id]");
        await proposal.waitFor();
        const binding=await proposal.locator(".guidance-binding").textContent();
        assert.match(binding,/packages\/AGENTS\.md[^]*packages\/shared\/AGENTS\.md/);
        assert.equal(binding.match(/AGENTS\.md/g).length,action==="edit"?2:3);
        assert.equal(await proposal.locator("pre.before").textContent(),action==="undo"?repaired:original);
        assert.equal(await proposal.locator("pre.after").textContent(),action==="undo"?original:repaired);
        last=await proposal.getAttribute("data-operation-id");
        await button.click();
        await button.waitFor({state:"detached"});
        if(action==="edit")await p.getByText("Updated clamp.cjs for reversed bounds.",{exact:true}).first().waitFor();
        console.log("EDGE NESTED",action,last);
      }
    }
    assert.deepEqual(writes,["POST"]);
    if(stopAcross){
      await select(secondary);
      await ready(secondary);
      assert.equal(await q("sessions").inputValue(),stoppedSession);
      assert.equal(await q("runs").inputValue(),stoppedRun);
      assert.equal(await q("prompt").inputValue(),"Second workspace draft");
      assert.equal(await allow.count(),0);
      assert.ok(await q("cancel").isHidden());
      assert.equal(stopPaths.length,1);
      if(stream){
        const cancelled=q("history").locator(".usage-toggle").filter({hasText:/Cancelled/});
        await cancelled.waitFor();
        await q("prompt").fill("What is two plus three? Answer in words without using tools.");
        await q("send").click();
        const answer=p.getByText("Two plus three is five.",{exact:true});
        await answer.first().waitFor();
        const next=await q("runs").inputValue();
        assert.ok(next&&next!==stoppedRun);
        await p.reload();
        await answer.first().waitFor();
        await cancelled.waitFor();
        assert.equal(await q("sessions").inputValue(),stoppedSession);
        assert.equal(await q("runs").inputValue(),next);
        assert.doesNotMatch(await q("history").innerText(),/STREAM_SENTINEL|Created clamp\.cjs\./);
        const usage=q("history").locator(".turn-usage");
        assert.equal(await usage.count(),2);
        const rows=[];
        for(const details of await usage.all()){
          if(!await details.evaluate(el=>el.open))await details.locator("summary").click();
          rows.push(await details.locator("tbody td").allInnerTexts());
        }
        assert.deepEqual(rows[0].slice(0,4),["—","—","—","—"]);
        assert.match(rows[0][4],/^\d+\.\d+s$/);
        assert.deepEqual(rows[1].slice(0,4),["105","10","20","115"]);
        console.log("EDGE STREAM USAGE",JSON.stringify(rows));
        console.log("EDGE STREAM STOP PASS",JSON.stringify({stoppedRun,next}));
      }
      console.log("EDGE SWITCH STOP PASS",JSON.stringify({run,stoppedRun,stoppedSession}));
    }
    if(routeFailure)throw routeFailure;
    console.log(guidance?"EDGE GUIDANCE PASS":"EDGE WORKSPACE PASS",browser.version(),JSON.stringify({primary,secondary,session,run,inbox}));
  } finally {
    releaseStop.resolve();
    resumeRead.resolve();
    release.resolve();
    await browser.close();
  }
}

// Fail after a confirmed write. Only an explicit Send may start the next turn.
export async function resumeEdge(chromium,port){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const context=await browser.newContext({viewport:{width:1460,height:940}});
    const p=await context.newPage();
    p.setDefaultTimeout(12000);
    const q=id=>p.locator("#"+id);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    await p.getByText("Review pending action",{exact:true}).first().click();
    const allow=p.getByRole("button",{name:"Allow creation",exact:true});
    await allow.waitFor();
    const session=await q("sessions").inputValue(),first=await q("runs").inputValue();
    assert.ok(session&&first);
    assert.match(await allow.locator("xpath=ancestor::section[@data-operation-id]").innerText(),/clamp\.cjs/);
    const pending=q("activity-running").locator('[data-kind="write"][data-phase="waiting"]');
    await pending.waitFor({state:"attached"});
    assert.equal(await pending.locator("strong").textContent(),"clamp.cjs");
    assert.equal(await p.locator(".live-activity").getAttribute("data-motion"),"off");
    assert.equal(await pending.evaluate(row=>row.getAnimations({subtree:true}).length),0);
    await allow.click();
    const failure=q("run-failure"),prompt=q("prompt");
    const delayed=process.env.EDGE_TEST_LOST_REPLY==="retry";
    const original=delayed?[503,"Service unavailable"]:[504,"Gateway timed out"];
    const historyFailure=async(code,label)=>{
      const row=p.locator("#history .turn-activity > summary, #history .turn-stop")
        .filter({hasText:"HTTP "+code});
      await row.waitFor({state:"attached"});
      const text=await row.textContent();
      assert.ok(text.includes(label+" · HTTP "+code+" · Request "),text);
      assert.doesNotMatch(text,/Private fixture/);
      return text;
    };
    let draft,originalFailure;
    for(const reload of [false,true]){
      if(reload){
        await p.setViewportSize({width:390,height:850});
        await p.reload();
      }
      await failure.getByText("HTTP "+original[0],{exact:false}).first().waitFor();
      const written=q("activity-finished").locator('[data-kind="write"][data-state="completed"]');
      await written.waitFor({state:"attached"});
      assert.equal(await written.locator("strong").textContent(),"clamp.cjs");
      assert.equal(await written.evaluate(row=>row.getAnimations({subtree:true}).length),0);
      assert.equal(await q("activity-running").locator(".activity-item").count(),0);
      console.log("EDGE STATIC WRITE PASS",reload?"reload":"live");
      const saved=await historyFailure(...original);
      originalFailure??=saved;
      assert.equal(saved,originalFailure);
      await q("failure-review").click();
      await q("failure-actions").getByText(/1 file change recorded/).first().waitFor();
      assert.equal(await q("runs").inputValue(),first);
      assert.equal(await q("sessions").inputValue(),session);
      const follow=q("draft-follow-up");
      await follow.waitFor();
      await prompt.fill("Unsent draft");
      await follow.click();
      assert.equal(await prompt.inputValue(),"Unsent draft");
      await prompt.fill("");
      await follow.click();
      const restored=await prompt.inputValue();
      assert.match(restored,/1 file change recorded/);
      assert.match(restored,/Original request\nCreate clamp\.cjs/);
      assert.doesNotMatch(restored,/Private fixture/);
      if(delayed){
        assert.ok(await q("send").isDisabled(),"Recovery draft ignored Retry-After");
        await prompt.press("Enter");
        assert.equal(await prompt.inputValue(),restored);
        await q("retry-draft-wait").waitFor();
        const extended=restored+" Only verify the export.";
        await prompt.fill(extended);
        assert.ok(await q("send").isDisabled(),"Same-line addition bypassed Retry-After");
        await prompt.press("Enter");
        assert.equal(await prompt.inputValue(),extended);
        await prompt.fill("Unrelated question");
        assert.ok(await q("send").isEnabled());
        await prompt.fill("  "+restored+"  ");
        assert.ok(await q("send").isDisabled(),"Whitespace bypassed Retry-After");
        await prompt.fill(restored);
        assert.equal(await q("runs").inputValue(),first);
      }
      if(reload)assert.equal(restored,draft);
      else draft=restored;
      assert.equal(await q("runs").inputValue(),first);
      console.log("EDGE DRAFT PASS",reload?"reload":"live");
    }
    let deniedEdit;
    const mode=delayed?undefined:process.env.EDGE_TEST_LOST_REPLY;
    assert.ok([undefined,"1","failed","denied"].includes(mode));
    const loseReply=!!mode,denied=mode==="denied",failed=mode==="failed";
    const posts=[],reads=[],failures=[];
    let accepted,routeError,status;
    if(loseReply){
      status=p.waitForResponse(r=>accepted&&new URL(r.url()).pathname==="/v1/runs/"+accepted)
        .then(r=>r.json()).catch(()=>null);
      p.on("request",req=>{
        if(req.method()==="GET")reads.push(new URL(req.url()).pathname);
        if(req.method()==="POST"&&new URL(req.url()).pathname==="/v1/runs")
          posts.push(req.postDataJSON().id);
      });
      p.on("requestfailed",req=>{
        if(req.method()==="POST"&&new URL(req.url()).pathname==="/v1/runs")
          failures.push(req.failure()?.errorText);
      });
      // Drop only the response. Edge sends its own authenticated request.
      const cdp=await p.context().newCDPSession(p);
      cdp.on("Fetch.requestPaused",async ({requestId,request,responseStatusCode})=>{
        try{
          if(request.method!=="POST"){
            await cdp.send("Fetch.continueRequest",{requestId});
            return;
          }
          try{
            const {id,session_id}=JSON.parse(request.postData);
            assert.deepEqual(posts,[id]);
            assert.equal(session_id,session);
            assert.match(id,/^[0-9a-f]{32}$/);
            assert.ok(responseStatusCode>=200&&responseStatusCode<300,"Admission returned "+responseStatusCode);
            const {body,base64Encoded}=await cdp.send("Fetch.getResponseBody",{requestId});
            assert.equal(JSON.parse(base64Encoded?Buffer.from(body,"base64").toString():body).id,id);
            accepted=id;
            if(denied){
              const other=await p.context().newPage();
              other.setDefaultTimeout(6000);
              try{
                await other.goto(p.url());
                const runs=other.locator("#runs");
                await runs.locator('option[value="'+id+'"]').waitFor({state:"attached"});
                if(await runs.inputValue()!==id)await runs.selectOption(id);
                await other.getByRole("button",{name:"Review pending action",exact:true}).first().click();
                const deny=other.getByRole("button",{name:"Deny",exact:true});
                await deny.waitFor();
                assert.equal(await other.locator("#runs").inputValue(),id);
                assert.equal(await other.locator("#sessions").inputValue(),session);
                const proposal=deny.locator("xpath=ancestor::section[@data-operation-id]");
                assert.match(await proposal.innerText(),/clamp\.cjs/);
                deniedEdit={id:await proposal.getAttribute("data-operation-id"),
                  before:await proposal.locator("pre.before").textContent(),
                  after:await proposal.locator("pre.after").textContent()};
                assert.notEqual(deniedEdit.before,deniedEdit.after);
                await deny.click();
                await other.locator(".turn-denial").waitFor();
              }finally{await other.close();}
            }else{
              // Let the fast local peer finish before the client checks its ID.
              await new Promise(resolve=>setTimeout(resolve,1200));
            }
          }finally{
            await cdp.send("Fetch.failRequest",{requestId,errorReason:"ConnectionReset"});
          }
        }catch(error){routeError??=error;}
      });
      await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*/v1/runs",requestStage:"Response"}]});
    }
    await prompt.fill(draft+"\nRead clamp.cjs to confirm the export. "+(denied?"Propose a fix for reversed bounds.":"Do not edit anything."));
    if(delayed){
      assert.ok(await q("send").isDisabled());
      await q("retry-draft-wait").waitFor({state:"hidden",timeout:16000});
      assert.equal(await q("runs").inputValue(),first);
      assert.ok(await q("send").isEnabled());
      assert.ok((await prompt.inputValue()).includes("Read clamp.cjs"));
      console.log("EDGE RETRY DEADLINE PASS");
    }
    await q("send").click();
    if(loseReply){
      const receipt=await status;
      if(routeError)throw routeError;
      assert.equal(receipt?.id,accepted);
      assert.equal(receipt?.state,denied?"cancelled":failed?"failed":"completed");
    }
    const answer="Confirmed the clamp export without rewriting it.";
    const observe=async()=>{
      if(!failed&&!denied)return p.getByText(answer,{exact:true}).first().waitFor();
      if(denied){
        const notice=p.locator(".turn-denial");
        await notice.waitFor();
        assert.match(await notice.innerText(),/Permission denied.*operation did not run/);
        if(!await q("details-activity").isVisible())await q("details-toggle").click();
        await q("details-activity").click();
        const history=q("activity-finished");
        await history.waitFor();
        if(!await history.evaluate(el=>el.open))await history.locator(":scope > summary").click();
        const row=history.locator('[data-kind="write"][data-phase="denied"]');
        await row.locator("summary").click();
        await row.getByRole("button",{name:"View file details",exact:true}).click();
        const section=q("operations").locator('section[data-operation-id="'+deniedEdit.id+'"]');
        assert.ok(await section.evaluate(el=>document.activeElement===el));
        assert.equal(await section.locator("pre.before").textContent(),deniedEdit.before);
        assert.equal(await section.locator("pre.after").textContent(),deniedEdit.after);
        console.log("EDGE DENIED FILE DETAILS PASS",deniedEdit.id);
        assert.equal(await p.locator(".operation-actions .primary").count(),0);
        assert.equal(await failure.isVisible(),false);
      }else{
        await failure.getByText(/HTTP 502/).first().waitFor();
        assert.doesNotMatch(await failure.innerText(),/HTTP 504|Private fixture/);
      }
      assert.equal(await q("draft-follow-up").count(),0);
    };
    await observe().catch(async error=>{
      if(loseReply)console.error("Admission observation",JSON.stringify({
        accepted,posts,failures,status:await q("status").innerText(),
        selected:await q("runs").inputValue(),reads:reads.filter(path=>accepted&&path.includes(accepted)).slice(-10)
      }));
      throw routeError??error;
    });
    assert.equal(await historyFailure(...original),originalFailure);
    const followFailure=failed&&await historyFailure(502,"Bad gateway");
    const second=await q("runs").inputValue();
    assert.ok(second&&second!==first);
    if(loseReply){
      assert.equal(second,accepted);
      assert.ok(reads.includes("/v1/runs/"+second));
      assert.equal(await prompt.inputValue(),"");
    }
    await p.reload();
    await observe();
    assert.equal(await historyFailure(...original),originalFailure);
    if(failed)assert.equal(await historyFailure(502,"Bad gateway"),followFailure);
    console.log("EDGE HTTP HISTORY PASS",originalFailure,followFailure||"");
    assert.equal(await q("sessions").inputValue(),session);
    assert.equal(await q("runs").inputValue(),second);
    if(loseReply){
      if(routeError)throw routeError;
      assert.deepEqual(posts,[second]);
      assert.deepEqual(failures,["net::ERR_CONNECTION_RESET"]);
      console.log("EDGE LOST REPLY PASS",second,mode);
    }
    console.log("EDGE RESUME PASS",browser.version(),JSON.stringify({session,first,second}));
  }finally{await browser.close()}
}

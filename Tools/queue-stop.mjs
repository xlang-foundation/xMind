// A real Stop while the first provider request is still waiting for headers.
// The queued turn has its own identity and must still pass through review.
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";

const file="queue-stop-review.txt";
const prompts=[
  "No tools. Explain how a queue works in one paragraph.",
  "Create queue-stop-review.txt containing the single line pending review.",
  "No tools. What is 15 plus 8?"
];
const answer="The sum is 23.";

export function queuePeer(root){
  const target=join(root,file);
  assert.ok(!existsSync(target));
  let released=false;
  return {
    respond(step,body,call,res,send){
      assert.ok(step>=1&&step<=3);
      assert.ok(!existsSync(target));
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(prompts[step-1]));
      if(step===1){
        res.once("close",()=>{released=true;});
        return;
      }
      if(step===2)return send(call("create_file",{path:file,content:"pending review\n"}));
      assert.ok(released,'Stop must release the first connection before recovery');
      send({content:answer});
    },
    async audit(db,calls,cli,scoped){
      assert.equal(calls,3);
      assert.ok(released,"Original provider connection remained open");
      assert.ok(!existsSync(target));
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["cancelled","cancelled","completed"]);
      const session=turns[0].session_id;
      assert.ok(turns.every(t=>t.session_id===session));
      const items=db.prepare("select session_id,state,run_id,content from session_inbox").all();
      assert.equal(items.length,1);
      const [queued]=items;
      assert.deepEqual([queued.session_id,queued.state,queued.run_id,queued.content],
        [session,"claimed",turns[1].id,prompts[1]]);
      const ops=db.prepare("select run_id,state,tool,decision_actor from operations").all();
      assert.equal(ops.length,1);
      assert.equal(ops[0].run_id,turns[1].id);
      assert.equal(ops[0].state,"denied");
      assert.equal(ops[0].tool,"create_file");
      assert.ok(ops[0].decision_actor);
      const events=db.prepare("select kind,json_extract(payload,'$.reason') reason from events where run_id=? order by seq");
      const first=events.all(turns[0].id);
      assert.equal(first.at(-1).kind,"run.cancelled");
      assert.equal(first.filter(e=>e.kind==="budget.model_call.started").length,1);
      assert.ok(!first.some(e=>e.kind==="tool.started"||e.kind==="model.usage"));
      assert.equal(events.all(turns[1].id).at(-1).reason,"permission_denied");
      const [usage]=await cli([...scoped,"usage",session,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.run_id),turns.map(t=>t.id));
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[1,1,1]);
      assert.equal(usage.turns[1].cancellation_reason,"permission_denied");
      assert.equal(usage.turns[0].requests[0].input,undefined);
      console.error("QUEUE STOP JOURNAL PASS",session,...turns.map(t=>t.id));
    }
  };
}

export async function queueEdge(chromium,port){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:920}});
    p.setDefaultTimeout(10000);
    const q=id=>p.locator("#"+id);
    const send=async i=>{await q("prompt").fill(prompts[i]);await q("send").click();};
    const stops=[];
    await p.addInitScript(()=>{
      window.activityEvents=[];
      window.addEventListener("message",({data:m})=>{
        if(m?.type!=="event"||!["run.running","budget.model_call.started","agent.model_call_limits"].includes(m.event?.kind))return;
        const stamp=m.event.data?.at_ms??m.event.data?.started_ms;
        window.activityEvents.push([m.event.kind,stamp?Date.now()-stamp:null]);
      });
    });
    p.on("request",req=>{
      const path=new URL(req.url()).pathname;
      if(req.method()==="POST"&&path.endsWith("/cancel"))stops.push(path);
    });
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    await send(0);
    await q("details-activity").click();
    try{await q("model-call-clock").waitFor();}
    catch(error){
      console.error("CLOCK FAILURE",await p.evaluate(()=>({
        events:window.activityEvents,activity:document.querySelector(".activity-now + .activity-time")?.textContent,
        call:document.querySelector("#model-call-clock")?.textContent,
        cancel:document.querySelector("#cancel")?.dataset.runId
      })));
      throw error;
    }
    const limits=async()=> (await q("model-call-clock").innerText()).split(" · ").filter(t=>t.includes("limit "));
    await q("model-call-clock").filter({hasText:"Network idle limit"}).waitFor();
    const original=await limits();
    assert.ok(original.some(t=>t.startsWith("Call limit ")));
    await p.locator(".activity-now + .activity-time").filter({hasText:/^Elapsed .*Request 1 .*Awaiting first output/}).waitFor();
    console.error("CLOCK EVENTS",JSON.stringify(await p.evaluate(()=>window.activityEvents)));
    const session=await q("sessions").inputValue(),first=await q("runs").inputValue();
    assert.ok(session&&first);
    assert.match(await q("send").innerText(),/Queue/);
    await send(1);
    const row=p.locator(".inbox-cancel");
    await row.waitFor();
    const inbox=await row.getAttribute("data-inbox-id");
    assert.ok(inbox);
    await p.reload();
    await row.waitFor();
    assert.equal(await row.getAttribute("data-inbox-id"),inbox);
    assert.equal(await q("sessions").inputValue(),session);
    assert.equal(await q("runs").inputValue(),first);
    assert.match(await q("inbox-summary").innerText(),/Stop targets only the selected run.*may start/);
    await q("details-activity").click();
    await q("model-call-clock").filter({hasText:"Network idle limit"}).waitFor();
    assert.deepEqual(await limits(),original);
    const stop=q("cancel");
    await stop.waitFor();
    assert.equal(await stop.getAttribute("data-run-id"),first);
    const lost=process.env.EDGE_TEST_STOP_LOSS==="1";
    const notice=q("stop-unconfirmed");
    let interception,interceptError,ackLost=false;
    if(lost){
      // The first click cannot reach the runtime. Require an explicit
      // second click and then lose only the acknowledgement of that POST.
      const path="**/runs/"+first+"/cancel";
      await p.route(path,route=>route.abort("connectionreset"),{times:1});
      await stop.click();
      await p.waitForFunction(()=>document.querySelector("#cancel:enabled")?.textContent==="Stop");
      await p.waitForFunction(()=>document.querySelector("#model-call-clock")?.textContent.match(/Model call ([2-9]|[1-9][0-9]+)s/));
      assert.equal(stops.length,1);
      assert.equal(await q("runs").inputValue(),first);
      console.error("STOP AFTER POLL",await q("status").textContent(),await q("turn-progress-text").textContent());
      assert.ok(await notice.isVisible(),"Stop failure vanished while the same request was active");
      assert.match(await notice.innerText(),/Stop.*not confirmed/i);
      assert.equal(await row.getAttribute("data-inbox-id"),inbox);
      await p.unroute(path);
      interception=await p.context().newCDPSession(p);
      interception.on("Fetch.requestPaused",async e=>{
        try{
          assert.equal(e.request.method,"POST");
          assert.ok(new URL(e.request.url).pathname.endsWith("/runs/"+first+"/cancel"));
          assert.equal(e.responseStatusCode,202);
          await interception.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"ConnectionReset"});
          ackLost=true;
          console.error("STOP ACK LOST",e.responseStatusCode);
        }catch(error){interceptError=error;}
      });
      await interception.send("Fetch.enable",{patterns:[{urlPattern:"*/runs/*/cancel",requestStage:"Response"}]});
    }
    const old=await stop.elementHandle();
    await old.evaluate(button=>button.addEventListener("click",()=>{
      window.pendingStop=button.disabled&&button.textContent==="Cancelling…";
    },{once:true}));
    const start=performance.now();
    await stop.click();
    const ack=Math.ceil(performance.now()-start);
    assert.ok(await p.evaluate(()=>window.pendingStop));
    assert.ok(ack<=1000);
    await p.waitForFunction(id=>document.querySelector("#runs").value&&document.querySelector("#runs").value!==id,first,{timeout:5000});
    const elapsed=Math.ceil(performance.now()-start);
    assert.ok(elapsed<=5000);
    if(interceptError)throw interceptError;
    if(interception){
      assert.ok(ackLost,"Expected a dropped Stop acknowledgement");
      await interception.detach();
      assert.ok(await notice.isHidden());
    }
    const next=await q("runs").inputValue();
    await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
    const deny=p.getByRole("button",{name:"Deny",exact:true});
    await deny.waitFor();
    assert.ok((await deny.locator("xpath=ancestor::section[@data-operation-id]").innerText()).includes(file));
    await old.evaluate(b=>b.click());
    assert.equal(await q("runs").inputValue(),next);
    assert.equal(stops.length,lost?2:1);
    assert.ok(stops.every(path=>path.endsWith("/runs/"+first+"/cancel")));
    await deny.click();
    await deny.waitFor({state:"detached"});
    await p.waitForFunction(()=>document.querySelector("#send:enabled")?.textContent.trim()==="Send ↑");
    await send(2);
    const done=p.getByText(answer,{exact:true}).first();
    await done.waitFor();await p.reload();await done.waitFor();
    assert.equal(await q("sessions").inputValue(),session);
    assert.equal(await row.count(),0);
    assert.equal(stops.length,lost?2:1);
    console.log("QUEUE STOP EDGE PASS",browser.version(),session,ack,elapsed);
  }finally{await browser.close()}
}

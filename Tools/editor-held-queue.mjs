// Real installed editor and CLI, with only the TLS provider scripted.
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";

const first="No tools. Explain how a queue works.";
const queued=["Create held-sidebar.txt containing one line.","Create held-cli.txt containing one line."];
const last="No tools. What is 11 plus 20?";
const answer="The sum is 31.";

export function heldQueuePeer(editor,root){
  const unchanged=()=>{
    for(const name of ["held-sidebar.txt","held-cli.txt"])assert.ok(!existsSync(join(root,name)));
  };
  unchanged();
  editor.started=Promise.withResolvers();
  editor.release=Promise.withResolvers();
  return {
    models(res){
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({object:"list",data:[{id:"handoff-test",object:"model"}]}));
    },
    async respond(step,body,res,send){
      unchanged();
      assert.ok(step<=2);
      for(const prompt of queued)assert.ok(!JSON.stringify(body.messages).includes(prompt));
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(step===1?first:last));
      if(step===1){
        editor.started.resolve();
        await editor.release.promise;
        res.writeHead(503,{"Content-Type":"application/json","Retry-After":"20"});
        res.end(JSON.stringify({error:{code:"service_unavailable",type:"service_unavailable",
          message:"Private upstream detail",param:null}}));
      }else send({content:answer});
    },
    audit(db,calls){
      unchanged();
      assert.equal(calls,2);
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["failed","completed"]);
      assert.ok(turns.every(t=>t.session_id===editor.session));
      const items=db.prepare("select id,session_id,state,run_id,content from session_inbox order by rowid").all();
      assert.deepEqual(items.map(r=>[r.id,r.session_id,r.state,r.run_id,r.content]),
        queued.map((text,i)=>[editor.ids[i],editor.session,"cancelled",null,text]));
      assert.equal(db.prepare("select count(*) n from operations").get().n,0);
      const messages=db.prepare("select json_extract(payload,'$.content') text from messages where role='user' order by seq").all();
      assert.deepEqual(messages.map(r=>r.text),[first,last]);
      console.error("HELD QUEUE JOURNAL PASS",editor.session,turns[0].id,turns[1].id);
    }
  };
}

// Run only after the editor process has exited. The native owner stays up.
export async function whileClosed(editor){
  if(editor.reviewQueue)return editor.waitForReview();
  const list=()=>editor.command(["inbox",editor.session]);
  const before=await list();
  assert.deepEqual(before.items.map(i=>i.request_id),editor.ids);
  assert.ok(before.items.every(i=>i.state==="queued"&&!i.hold_reason));
  editor.release.resolve();
  for(let i=0;i<40;i++){
    const {items}=await list();
    assert.deepEqual(items.map(item=>item.request_id),editor.ids);
    if(items[0].hold_reason==="previous_turn_failed"){
      assert.equal(items[1].hold_reason,"earlier_prompt");
      console.log("EDITOR OFFLINE HOLD PASS",editor.session);
      return;
    }
    await delay(100);
  }
  assert.fail("Both requests must be held before restarting the editor");
}

async function startQueue(frame,editor,version,submit,rows){
  const q=id=>frame.locator("#"+id);
  await submit(first);
  await Promise.race([editor.started.promise,delay(7000,null,{ref:false}).then(()=>{throw Error("First call missing");})]);
  const session=editor.session=await q("sessions").inputValue();
  assert.ok(session);
  await q("send").filter({hasText:"Queue"}).waitFor({timeout:5000});
  await submit(queued[0]);
  editor.run=await q("runs").inputValue();
  assert.ok(editor.run);
  await rows.first().waitFor({timeout:5000});
  const id=await rows.first().getAttribute("data-id");
  const list=()=>editor.command(["inbox",session]);
  const {items,workspace_id,workspace_revision}=await list();
  assert.deepEqual(items.map(item=>item.request_id),[id]);
  const request_id="held_cli_2";
  editor.ids=[id,request_id];
  const enqueue=editor.enqueue=expected=>editor.command(["enqueue",session,"--stdin"],
    JSON.stringify({request_id,workspace_id,workspace_revision,prompt:queued[1]}),expected);
  assert.equal((await enqueue()).item.state,"queued");
  await rows.nth(1).waitFor({timeout:7000});
  assert.deepEqual(await rows.evaluateAll(rs=>rs.map(r=>r.dataset.id)),editor.ids);
  console.log("EDITOR QUEUED BOTH",version);
}

export async function driveHeldQueue(frame,editor,version){
  if(editor.reviewQueue)return editor.driveReview(frame,version);
  const q=id=>frame.locator("#"+id);
  const rows=frame.locator(".inbox-row[data-id]");
  const submit=async prompt=>{
    await q("prompt").fill(prompt,{timeout:5000});
    await q("send").click({timeout:5000});
  };
  if(!editor.session){
    await startQueue(frame,editor,version,submit,rows);
    if(editor.restartQueue)return;
    editor.release.resolve();
  }
  const {session,ids:[id,request_id],enqueue}=editor;
  const list=()=>editor.command(["inbox",session]);
  const failure=q("run-failure");
  await failure.filter({hasText:"service outage (HTTP 503)"}).waitFor({timeout:7000});
  assert.match(await failure.textContent(),/Code: service_unavailable/);
  assert.doesNotMatch(await failure.textContent(),/Private upstream detail|selected model is unavailable/i);
  const usage=await editor.command(["usage",session,"--diagnostics"]);
  const request=usage.turns[0].requests[0];
  assert.equal(request.http_status,503);
  assert.equal(request.provider_error_code,"service_unavailable");
  assert.ok(!JSON.stringify(usage).includes("Private upstream detail"));
  console.log("EDITOR SERVICE OUTAGE PASS",version,session);
  const held=rows.first().locator(".inbox-hold").filter({hasText:"An earlier turn failed"});
  await held.waitFor({timeout:6000});
  assert.equal(await q("sessions").inputValue(),session);
  assert.equal(await q("runs").inputValue(),editor.run);
  assert.deepEqual(await rows.evaluateAll(rs=>rs.map(r=>r.dataset.id)),editor.ids);
  if(editor.restartQueue)console.log("EDITOR QUEUE RESTART PASS",version,session);
  assert.deepEqual((await list()).items.map(i=>i.hold_reason),["previous_turn_failed","earlier_prompt"]);
  await q("new").click({timeout:5000});
  await rows.first().waitFor({state:"detached",timeout:5000});
  // Clearing the old inbox precedes acknowledgement of the new session.
  assert.match(session,/^[a-f0-9]{32}$/);
  await q("sessions").locator('option:checked:not([value=""]):not([value="'+session+'"])')
    .waitFor({state:"attached",timeout:5000});
  assert.notEqual(await q("sessions").inputValue(),session);
  await q("sessions").selectOption(session,{timeout:5000});
  await held.waitFor({timeout:5000});
  assert.equal(await rows.count(),2);
  assert.equal((await editor.command(["cancel-input",session,id])).item.state,"cancelled");
  await frame.locator('.inbox-row[data-id="'+id+'"]').waitFor({state:"detached",timeout:7000});
  await held.waitFor({timeout:5000});
  assert.equal(await rows.first().getAttribute("data-id"),request_id);
  assert.equal((await enqueue()).item.hold_reason,"previous_turn_failed");
  await rows.first().locator(".inbox-cancel").click({timeout:4000});
  await rows.first().waitFor({state:"detached",timeout:6000});
  await enqueue(1);
  assert.equal((await editor.command(["inbox",session,request_id])).item.state,"cancelled");
  await frame.getByRole("button",{name:"Edit cancelled prompt"}).click({timeout:4000});
  assert.equal(await q("prompt").inputValue(),queued[1]);
  assert.ok(!(await list()).items.some(i=>i.state==="queued"));
  await q("prompt").fill("");
  await q("edit-failed-prompt").click({timeout:5000});
  assert.equal(await q("prompt").inputValue(),first);
  assert.ok(request.retry_at_ms>Date.now());
  assert.ok(await q("send").isDisabled());
  await q("prompt").press("Enter");
  assert.equal(await q("prompt").inputValue(),first);
  await q("retry-draft-wait").waitFor({timeout:3000});
  const extended=first+" Answer briefly.";
  await q("prompt").fill(extended);
  assert.ok(await q("send").isDisabled(),"Same-line addition bypassed Retry-After");
  await q("prompt").press("Enter");
  assert.equal(await q("prompt").inputValue(),extended);
  await q("prompt").fill(last);
  assert.ok(await q("send").isEnabled());
  await q("prompt").fill(first);
  assert.ok(await q("send").isDisabled());
  await q("retry-draft-wait").waitFor({state:"hidden",timeout:24000});
  assert.ok(Date.now()>=request.retry_at_ms);
  assert.ok(await q("send").isEnabled());
  assert.equal(await q("runs").inputValue(),editor.run);
  assert.equal(await q("prompt").inputValue(),first);
  console.log("EDITOR RETRY DEADLINE PASS",version);
  await submit(last);
  await frame.getByText(answer,{exact:true}).first().waitFor({timeout:7000});
  console.log("EDITOR HELD QUEUE PASS",version);
}

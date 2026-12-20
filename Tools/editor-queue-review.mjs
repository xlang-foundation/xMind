// Approve the queued work only from a second editor process.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {lstatSync,readFileSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
import {checkEditorUsage,ledger} from "./check-edge-usage.mjs";

const file="queued-sum.test.cjs";
const source=`const test = require("node:test");
const assert = require("node:assert/strict");
const sum = values => values.reduce((a, b) => a + b, 0);
test("empty", () => assert.equal(sum([]), 0));
test("signed", () => assert.equal(sum([5, -7]), -2));
`;
const first="No tools. What should a sum of an empty list return?";
const task="Create queued-sum.test.cjs with a sum function and Node tests for empty and signed lists. Run node --test queued-sum.test.cjs and report the result.";
const answer="Both tests passed.";
const counts=[[101,10,0],[102,11,35],[103,12,null],[104,13,64]];
export function reviewPeer(editor,root,local){
  const path=join(root,file),node=local?.node??"/node";
  const journal=local?.db??"/tmp/state.sqlite";
  const absent=()=>assert.equal(lstatSync(path,{throwIfNoEntry:false}),undefined);
  absent();
  local?.files.set(file,[source]);
  const started=Promise.withResolvers();
  const release=editor.release=Promise.withResolvers();
  let session,firstRun,input,run,creation,command;
  const receipt=async()=> (await editor.command(["inbox",session,input])).item;
  editor.waitForReview=async()=>{
    assert.equal((await receipt()).state,"queued");
    release.resolve();
    const db=new DatabaseSync(journal,{readOnly:true});
    try{
      const pending=db.prepare("select id,run_id from operations where state='awaiting_approval'");
      for(let i=0;i<80&&!creation;i++){
        const row=pending.get();
        if(row){creation=row.id;run=row.run_id;}
        else await delay(100);
      }
      assert.ok(creation,"Missing offline approval");
      const item=await receipt();
      assert.deepEqual([item.state,item.run_id],["claimed",run]);
      assert.notEqual(run,firstRun);
      const review=await editor.command(["review",run,creation]);
      assert.equal(review.session_id,session);
      assert.equal(review.tool,"create_file");
      const args=JSON.parse(review.arguments_json);
      assert.deepEqual([args.path,args.after_content],[file,source]);
      absent();
      console.log("EDITOR OFFLINE REVIEW PASS",session,input,run,creation);
    }finally{db.close();}
  };
  editor.driveReview=async(frame,version)=>{
    const q=id=>frame.locator("#"+id);
    const submit=async text=>{
      await q("prompt").fill(text,{timeout:5000});
      await q("send").click({timeout:5000});
    };
    if(!session){
      await submit(first);
      await Promise.race([started.promise,delay(7000,null,{ref:false}).then(()=>{throw Error("No first request");})]);
      await q("send").filter({hasText:"Queue"}).waitFor({timeout:5000});
      session=await q("sessions").inputValue();
      firstRun=await q("runs").inputValue();
      assert.ok(session&&firstRun);
      await submit(task);
      const row=frame.locator(".inbox-row[data-id]");
      await row.waitFor({timeout:5000});
      input=await row.getAttribute("data-id");
      assert.ok(input);
      assert.equal((await receipt()).state,"queued");
      return;
    }
    for(const name of ["Allow creation","Allow command"]){
      await frame.getByRole("button",{name:"Review pending action",exact:true}).first().click({timeout:9000});
      const allow=frame.getByRole("button",{name,exact:true});
      const card=allow.locator("xpath=ancestor::section[@data-operation-id]");
      await allow.waitFor({timeout:6000});
      assert.equal(await q("sessions").inputValue(),session);
      assert.equal(await q("runs").inputValue(),run);
      assert.equal(await q("access-mode").inputValue(),"default");
      const operation=await card.getAttribute("data-operation-id");
      const text=await card.innerText();
      assert.ok(text.includes(file));
      if(name==="Allow creation"){
        assert.equal(operation,creation);
        assert.equal(await card.locator("pre.after").textContent(),source);
        absent();
      }else{
        command=operation;
        assert.ok(command&&command!==creation);
        assert.equal(readFileSync(path,"utf8"),source);
        const argv=text.match(/Executable and literal argument vector\s*(\[[^\]]+\])/);
        assert.ok(argv);
        assert.deepEqual(JSON.parse(argv[1]),[node,"--test",file]);
      }
      await allow.click({timeout:5000});
      await allow.waitFor({state:"detached",timeout:6000});
    }
    await frame.getByText(answer,{exact:true}).first().waitFor({timeout:7000});
    const metrics=q("inspector-metrics");
    const newest=metrics.locator("details.turn-usage").first();
    await newest.filter({hasText:"Turn 2 · completed"}).waitFor({state:"attached",timeout:5000});
    const recorded=ledger(journal,session);
    assert.deepEqual(recorded.map(t=>t.calls.length),[1,3]);
    assert.deepEqual(recorded.flatMap(t=>t.calls.map(c=>[c.input,c.output,c.cache])),counts);
    const totals=await checkEditorUsage(frame,journal,session);
    assert.deepEqual(await newest.locator("summary .turn-counts span").allTextContents(),
      ["In 309","Out 36","Cache ≥99","Total 345"]);
    const {turns,summary}=await editor.command(["usage",session]);
    assert.deepEqual(turns.map(t=>t.run_id),[firstRun,run]);
    assert.deepEqual(turns.map(t=>t.requests.map(r=>[r.input,r.output,r.cache??null,r.ms,r.ttft])),
      recorded.map(t=>t.calls.map(c=>[c.input,c.output,c.cache,c.ms,c.first])));
    assert.equal(summary.model_ms.value,totals.modelMs);
    assert.equal(summary.elapsed_ms.value,totals.wallMs);
    assert.deepEqual(summary.cache,{value:99,reported:3,partial:true});
    assert.equal(summary.cache_rate_requests,3);
    assert.ok(Math.abs(summary.cache_rate_percent-100*99/307)<1e-9);
    console.log("EDITOR QUEUE USAGE PASS",version,JSON.stringify(totals));
    console.log("EDITOR QUEUE APPROVAL PASS",version,run,command);
  };
  return {
    usage(step){
      const [input,output,cache]=counts[step-1];
      return {prompt_tokens:input,completion_tokens:output,total_tokens:input+output,
        ...(cache===null?{}:{prompt_tokens_details:{cached_tokens:cache}})};
    },
    models(res){
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({object:"list",data:[{id:"handoff-test",object:"model"}]}));
    },
    async respond(step,body,res,send,call){
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(step===1?first:task));
      if(step===1){
        started.resolve();
        await release.promise;
        return send({content:"Zero."});
      }
      if(step===2){
        absent();
        assert.ok(body.messages.some(m=>m.role==="assistant"&&m.content.includes("Zero.")));
        return send(call("create_file",{path:file,content:source}));
      }
      assert.equal(readFileSync(path,"utf8"),source);
      if(step===3)return send(call("run_command",{executable:"node",arguments:["--test",file]}));
      assert.equal(step,4);
      const result=JSON.parse(body.messages.filter(m=>m.role==="tool").at(-1).content);
      assert.deepEqual([result.exit_code,result.reported_tests.passed,result.reported_tests.total],[0,2,2]);
      send({content:answer});
    },
    async audit(db,calls){
      assert.equal(calls,4);
      const turns=db.prepare("select id,state,session_id from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>[t.id,t.state,t.session_id]),[firstRun,run].map(id=>[id,"completed",session]));
      const items=db.prepare("select id,state,run_id from session_inbox").all();
      assert.deepEqual(items.map(i=>[i.id,i.state,i.run_id]),[[input,"claimed",run]]);
      const ops=db.prepare("select id,state,tool,run_id,decision_actor from operations order by rowid").all();
      assert.deepEqual(ops.map(o=>[o.id,o.state,o.tool,o.run_id]),[
        [creation,"succeeded","create_file",run],[command,"succeeded","run_process",run]]);
      assert.ok(ops.every(o=>o.decision_actor));
      const usage=await editor.command(["usage",session]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[1,3]);
      assert.equal(readFileSync(path,"utf8"),source);
      const test=spawnSync(node,["--test",file],{cwd:root,encoding:"utf8",timeout:8000});
      assert.equal(test.status,0);
      assert.match(test.stdout,/pass 2/);
      console.error("QUEUE APPROVAL JOURNAL PASS",session,run,command);
    }
  };
}

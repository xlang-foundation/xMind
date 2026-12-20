// Approve the queued work only from a second editor process.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {unlinkSync,writeFileSync,lstatSync,readFileSync,openSync,closeSync,constants,writeSync} from "node:fs";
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
const createTask="Create queued-sum.test.cjs with a sum function and Node tests for empty and signed lists. Run node --test queued-sum.test.cjs and report the result.";
const answer="Both tests passed.";
const note="// User change while approval is pending.\n";
const counts=[[101,10,0],[102,11,35],[103,12,null],[104,13,64]];
// A permissive test provider could accept an orphaned command call that
// a real chat-completions endpoint would reject on the next turn.
function checkToolPairs(messages){
  const pending=new Set();
  for(const message of messages){
    if(message.role==="tool"){
      assert.ok(pending.delete(message.tool_call_id),"Unmatched tool result");
      continue;
    }
    assert.equal(pending.size,0,"Unanswered tool call before "+message.role);
    for(const call of message.tool_calls??[]){
      assert.equal(message.role,"assistant");
      assert.ok(call.id&&!pending.has(call.id));
      pending.add(call.id);
    }
  }
  assert.equal(pending.size,0,"Missing final tool result");
}
export function reviewPeer(editor,root,local){
  const direct=!!editor.inputChange,appear=editor.inputChange==="appear",replace=editor.inputChange==="replace";
  const task=direct?"Run the Node tests and report the result. Do not edit files.":createTask;
  const stop=editor.stopReview,interrupted=stop||editor.changedInput;
  const finalSource=editor.changedInput&&!replace?source+note:source;
  const follow="Read queued-sum.test.cjs again and quote its "+(stop||replace?"first line":"final comment")+". Do not run anything or edit the file.";
  const quoted=stop||replace?source.split("\n")[0]:note.trim();
  let pendingReview;
  const path=join(root,file),node=local?.node??"/node";
  const journal=local?.db??"/tmp/state.sqlite";
  const absent=()=>assert.equal(lstatSync(path,{throwIfNoEntry:false}),undefined);
  absent();
  if(direct&&!appear)writeFileSync(path,source,{flag:"wx"});
  const original=replace?lstatSync(path,{bigint:true}):null;
  if(!appear)local?.files.set(file,[source]);
  const started=Promise.withResolvers();
  const release=editor.release=Promise.withResolvers();
  let session,firstRun,input,run,creation,command,recovering=false,recoveryRun;
  const receipt=async()=> (await editor.command(["inbox",session,input])).item;
  editor.waitForReview=async()=>{
    assert.equal((await receipt()).state,"queued");
    release.resolve();
    const db=new DatabaseSync(journal,{readOnly:true});
    try{
      const pending=db.prepare("select id,run_id from operations where state='awaiting_approval'");
      for(let i=0;i<80&&!creation&&!command;i++){
        const row=pending.get();
        if(row){if(direct)command=row.id;else creation=row.id;run=row.run_id;}
        else await delay(100);
      }
      assert.ok(creation||command,"Missing offline approval");
      const item=await receipt();
      assert.deepEqual([item.state,item.run_id],["claimed",run]);
      assert.notEqual(run,firstRun);
      if(!direct){
        const review=await editor.command(["review",run,creation]);
        assert.equal(review.session_id,session);
        assert.equal(review.tool,"create_file");
        const args=JSON.parse(review.arguments_json);
        assert.deepEqual([args.path,args.after_content],[file,source]);
        absent();
        if(interrupted){
          const decision=await editor.command(["decide",run,creation,"--stdin"],
            JSON.stringify({review_id:review.review_id,decision:"allow"}));
          assert.equal(decision.operation_id,creation);
          for(let i=0;i<80&&!command;i++){
            const row=pending.get();
            if(row&&row.id!==creation){command=row.id;assert.equal(row.run_id,run);}
            else await delay(100);
          }
          assert.ok(command,"Missing command review");
        }
      }
      if(interrupted){
        const proposal=await editor.command(["review",run,command]);
        assert.equal(proposal.tool,"run_process");
        assert.deepEqual(JSON.parse(proposal.arguments_json).arguments,["--test",file]);
        pendingReview=proposal.review_id;
        assert.ok(pendingReview);
      }
      if(appear){
        writeFileSync(path,finalSource,{flag:"wx"});
        local?.files.set(file,[finalSource]);
      }else if(replace){
        const current=lstatSync(path,{bigint:true});
        assert.ok(current.isFile()&&current.ino===original.ino&&current.dev===original.dev);
        assert.equal(readFileSync(path,"utf8"),source);
        const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
        try{
          unlinkSync(path);
          writeFileSync(path,source,{flag:"wx"});
          assert.notEqual(lstatSync(path,{bigint:true}).ino,original.ino);
        }finally{closeSync(fd);}
      }else if(editor.changedInput){
        const fd=openSync(path,constants.O_RDWR|constants.O_APPEND|constants.O_NOFOLLOW);
        try{
          assert.equal(readFileSync(fd,"utf8"),source);
          assert.equal(writeSync(fd,note),note.length);
          local?.files.get(file).push(source+note);
        }finally{closeSync(fd);}
      }
      console.log("EDITOR OFFLINE REVIEW PASS",session,input,run,creation??command);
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
    for(const name of interrupted?["Allow command"]:["Allow creation","Allow command"]){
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
        if(interrupted)assert.equal(operation,command);
        else command=operation;
        assert.ok(command&&command!==creation);
        assert.equal(readFileSync(path,"utf8"),finalSource);
        const argv=text.match(/Executable and literal argument vector\s*(\[[^\]]+\])/);
        assert.ok(argv);
        assert.deepEqual(JSON.parse(argv[1]),[node,"--test",file]);
      }
      if(stop){
        assert.equal(await q("cancel").getAttribute("data-run-id"),run);
        await q("cancel").click({timeout:5000});
        await q("cancel").waitFor({state:"hidden",timeout:7000});
      }else await allow.click({timeout:5000});
      await allow.waitFor({state:"detached",timeout:6000});
    }
    if(interrupted){
      if(stop){
        await q("inspector-metrics").getByText("Turn 2 · cancelled",{exact:false}).first().waitFor({state:"attached",timeout:7000});
        await editor.command(["decide",run,command,"--stdin"],
          JSON.stringify({review_id:pendingReview,decision:"allow"}),1);
      }else await q("run-failure").filter({hasText:"command did not start"}).waitFor({timeout:7000});
      if(appear)assert.match(await q("run-failure").innerText(),/A command input appeared, changed or became unavailable/);
      assert.equal(readFileSync(path,"utf8"),finalSource);
      console.log(stop?"EDITOR STOP REVIEW PASS":"EDITOR CHANGED INPUT PASS",version,session,run,command);
      recovering=true;
      await submit(follow);
      await frame.getByText(quoted,{exact:true}).first().waitFor({timeout:9000});
      assert.equal(await q("sessions").inputValue(),session);
      recoveryRun=await q("runs").inputValue();
      assert.ok(recoveryRun&&![firstRun,run].includes(recoveryRun));
      await q("run-failure").waitFor({state:"hidden",timeout:5000});
      const metrics=q("inspector-metrics").locator("details.turn-usage");
      await metrics.first().filter({hasText:"Turn 3 · completed"}).waitFor({state:"attached",timeout:5000});
      assert.match(await metrics.nth(1).textContent(),stop?/Turn 2 · cancelled/:/Turn 2 · failed/);
      const totals=await checkEditorUsage(frame,journal,session);
      await q("new").click({timeout:5000});
      await metrics.first().waitFor({state:"detached",timeout:5000});
      assert.notEqual(await q("sessions").inputValue(),session);
      await q("sessions").selectOption(session,{timeout:5000});
      await frame.getByText(quoted,{exact:true}).first().waitFor({timeout:7000});
      await metrics.first().filter({hasText:"Turn 3 · completed"}).waitFor({state:"attached",timeout:5000});
      assert.equal(await q("runs").inputValue(),recoveryRun);
      assert.deepEqual(await checkEditorUsage(frame,journal,session),totals);
      await q("run-failure").waitFor({state:"hidden",timeout:5000});
      console.log("EDITOR INPUT RECOVERY PASS",version,recoveryRun,JSON.stringify(totals));
      return;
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
      if(direct&&step>=2)step++;
      const [input,output,cache]=step===5&&recovering?[105,14,65]:counts[step-1];
      return {prompt_tokens:input,completion_tokens:output,total_tokens:input+output,
        ...(cache===null?{}:{prompt_tokens_details:{cached_tokens:cache}})};
    },
    models(res){
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({object:"list",data:[{id:"handoff-test",object:"model"}]}));
    },
    async respond(step,body,res,send,call){
      if(direct&&step===2)assert.ok(!body.messages.some(m=>m.role==="tool"));
      if(direct&&step>=2)step++;
      if(recovering){
        const messages=body.messages;
        checkToolPairs(messages);
        assert.ok(messages.filter(m=>m.role==="user").at(-1).content.includes(follow));
        assert.ok(messages.some(m=>m.role==="assistant"&&m.content?.includes("Zero.")));
        assert.equal(readFileSync(path,"utf8"),finalSource);
        if(step===4)return send(call("read_file",{path:file}));
        assert.equal(step,5);
        const result=JSON.parse(messages.at(-1).content);
        assert.equal(messages.at(-1).role,"tool");
        assert.equal(result.content,finalSource);
        return send({content:quoted});
      }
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
      assert.ok(!interrupted||step===3,"Unexpected model request after interrupted command");
      if(appear)absent();
      else assert.equal(readFileSync(path,"utf8"),source);
      if(step===3)return send(call("run_command",{executable:"node",arguments:["--test",file]}));
      assert.equal(step,4);
      const result=JSON.parse(body.messages.filter(m=>m.role==="tool").at(-1).content);
      assert.deepEqual([result.exit_code,result.reported_tests.passed,result.reported_tests.total],[0,2,2]);
      send({content:answer});
    },
    async audit(db,calls){
      if(interrupted){
        assert.equal(calls,direct?4:5);
        const rows=db.prepare("select id,state,result from operations order by rowid").all();
        const terminal=stop?"cancelled":"failed";
        assert.deepEqual(rows.map(o=>[o.id,o.state]),direct?[[command,terminal]]:[[creation,"succeeded"],[command,terminal]]);
        if(stop){
          assert.equal(db.prepare("select decision_actor from operations where id=?").get(command).decision_actor,"");
          const events=db.prepare("select kind from events where run_id=? and kind like 'operation.%' order by seq").all(run);
          assert.deepEqual(events.slice(-2).map(e=>e.kind),["operation.awaiting_approval","operation.cancelled"]);
        }else assert.equal(JSON.parse(rows.at(-1).result).reason,"command_input_changed");
        const usage=await editor.command(["usage",session,"--diagnostics"]);
        assert.deepEqual(usage.turns.map(t=>[t.run_id,t.state,t.requests.length]),
          [[firstRun,"completed",1],[run,terminal,direct?1:2],[recoveryRun,"completed",2]]);
        if(!stop)assert.equal(usage.turns[1].failure_reason,"command_input_changed");
        assert.deepEqual(usage.turns.flatMap(t=>t.requests.map(r=>[r.input,r.output,r.cache??null])),
          [...counts.filter((_,i)=>!direct||i!==1),[105,14,65]]);
        assert.equal(readFileSync(path,"utf8"),finalSource);
        console.error(stop?"STOP REVIEW JOURNAL PASS":"CHANGED INPUT JOURNAL PASS",session,run,command);
        return;
      }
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

// A previous inspection becomes obsolete. Force a real context rejection
// after the next turn has published its plan but before it edits anything.
import assert from "node:assert/strict";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const code="CX-781",guard="Preserve the release marker "+code+".\n";
const oldRead="The previous marker is PX-401.",done="All six tests passed with the new marker preserved.";
const steps=["inspect","edit","test","report"];
const testFiles=["clamp.test.cjs","reversed.test.cjs"];
export function contextPeer(root,local,source,original,replacement,node,restartPlan){
  const large=local?process.env.EDGE_TEST_LARGE_CONTEXT==="1":existsSync("/large-context");
  const limit=large?8192:3072;
  const path=root+"/clamp.cjs";
  const old=source+"// PX-401\n"+"// Historical documentation for the previous version.\n".repeat(62);
  const current=source+"// "+code+"\n",fixed=current.replace(original,replacement);
  writeFileSync(path,old,{flag:"wx"});
  local?.files.set("clamp.cjs",[old,current,fixed]);
  writeFileSync(root+"/AGENTS.md",guard,{flag:"wx"});
  local?.files.set("AGENTS.md",[guard]);
  const offline=fixed+"// Offline edit OU-819\n";
  let held,interrupted;
  const rejectContext=res=>{
    res.writeHead(400,{"Content-Type":"application/json"});
    res.end(JSON.stringify({error:{type:"context_length_exceeded",code:"context_length_exceeded",
      message:"The rendered chat input has "+(limit+1349)+" tokens; this model profile allows at most "+limit+" input tokens",param:null}}));
  };
  let phase=0,priorRead=false,rejected,reduced,planCalls=0,activeTurn;
  return {
    beforeRestart(db){
      assert.equal(phase,6);
      const rows=db.prepare("select id,run_id,tool,state from operations order by rowid").all();
      assert.deepEqual(rows.map(r=>[r.tool,r.state]),[["replace_file","succeeded"],["run_process","awaiting_approval"]]);
      held=rows[1].id;interrupted=rows[1].run_id;
      assert.equal(rows[0].run_id,interrupted);
      assert.equal(readFileSync(path,"utf8"),fixed);
    },
    offlineChange(){
      assert.ok(held);
      assert.equal(readFileSync(path,"utf8"),fixed);
      writeFileSync(path,offline);
      local?.files.get("clamp.cjs").push(offline);
    },
    respond(step,body,call,res,send){
      const messages=body.messages,system=messages[0].content;
      const tools=body.tools?.map(t=>t.function.name)??[];
      const results=messages.filter(m=>m.role==="tool").map(m=>m.content);
      const history=JSON.stringify(messages);
      console.error("CONTEXT STEP",step,phase,Buffer.byteLength(history));
      if(restartPlan&&phase>=6){
        const prompt=messages.filter(m=>m.role==="user").at(-1).content;
        assert.ok(held&&system.includes(code));
        assert.ok(!history.includes("Historical documentation"),"obsolete inspection restored after restart");
        assert.match(system,/"source_groups_sha256":"[a-f0-9]{64}"/);
        assert.ok(history.includes(oldRead),"earlier answer lost");
        assert.match(prompt,/Last plan .*3 of 4 · Run tests → Report results/);
        assert.match(prompt,/1 file change recorded/);
        assert.match(prompt,/cancelled before approval/);
        assert.equal(readFileSync(path,"utf8"),offline);
        if(phase===6){
          phase++;
          return send(call("read_file",{path:"clamp.cjs"}));
        }
        if(phase===7){
          assert.equal(JSON.parse(results.at(-1)).content,offline);
          phase++;
          return send(call("run_command",{executable:"node",arguments:["--test",...testFiles]}));
        }
        assert.equal(phase,8);
        assert.equal(JSON.parse(results.at(-1)).reported_tests.passed,6);
        phase++;
        return send({content:done});
      }
      if(phase===7){
        assert.equal(tools.length,0);
        assert.ok(history.includes("twenty plus one")&&!history.includes(oldRead));
        phase++;
        return rejectContext(res);
      }
      assert.ok(system.includes(code),"root instructions missing");
      const read=()=>call("read_file",{path:"clamp.cjs"});
      if(phase===0){
        if(!results.length){assert.ok(!priorRead);priorRead=true;return send(read());}
        assert.ok(results.some(t=>t.includes("Historical documentation")));
        phase++;
        return send({content:oldRead});
      }
      assert.ok(history.includes(oldRead));
      if(phase===1){
        assert.deepEqual(tools,["update_plan"]);
        assert.equal(readFileSync(path,"utf8"),old);
        writeFileSync(path,current);
        phase++;planCalls++;
        return send(call("update_plan",{steps,current:1}));
      }
      assert.ok(system.includes("Latest work plan")&&system.includes(JSON.stringify(steps)),"plan dropped");
      if(phase===2){
        assert.ok(history.includes("Historical documentation"));
        rejected=Buffer.byteLength(history);
        activeTurn=messages.slice(messages.findLastIndex(m=>m.role==="user"));
        console.error("CONTEXT REJECTION",limit);
        phase++;
        return rejectContext(res);
      }
      assert.ok(history.includes("native.inspection-groups.v1"),"prior read not compacted");
      assert.match(system,/"source_groups_sha256":"[a-f0-9]{64}"/);
      assert.ok(!history.includes("Historical documentation"));
      if(phase===3){
        reduced=Buffer.byteLength(history);
        assert.ok(reduced<rejected);
        if(large)assert.deepEqual(messages.slice(messages.findLastIndex(m=>m.role==="user")),activeTurn);
        assert.ok(history.includes("reversed bounds"));
        phase++;
        return send(read());
      }
      if(phase===4){
        assert.equal(JSON.parse(results.at(-1)).content,current);
        phase++;
        return send(call("edit_file",{path:"clamp.cjs",old_text:original,new_text:replacement}));
      }
      assert.equal(readFileSync(path,"utf8"),fixed);
      if(phase===5){
        phase++;
        return send(call("run_command",{executable:"node",arguments:["--test",...testFiles]}));
      }
      assert.equal(phase,6);
      const report=JSON.parse(results.at(-1));
      assert.equal(report.exit_code,0);
      assert.equal(report.reported_tests.passed,6);
      phase++;
      send({content:done});
    },
    async audit(db,calls,cli,scoped){
      if(restartPlan){
        assert.equal(phase,9);assert.equal(calls,10);
        const originals=db.prepare("select payload from messages where role='tool'").all();
        assert.ok(originals.some(row=>row.payload.includes("Historical documentation")),"saved inspection lost");
        const runs=db.prepare("select id,session_id,state from runs order by rowid").all();
        assert.deepEqual(runs.map(r=>r.state),["completed","failed","completed"]);
        assert.equal(new Set(runs.map(r=>r.session_id)).size,1);
        assert.equal(runs[1].id,interrupted);
        const retries=db.prepare("select payload from events where run_id=? and kind='agent.provider_context_retry'").all(interrupted);
        assert.deepEqual(retries.map(row=>JSON.parse(row.payload).max_input_tokens),[limit]);
        const ops=db.prepare("select id,run_id,tool,state,decision_actor from operations order by rowid").all();
        assert.deepEqual(ops.map(o=>[o.run_id,o.tool,o.state]),[[interrupted,"replace_file","succeeded"],
          [interrupted,"run_process","cancelled"],[runs[2].id,"run_process","succeeded"]]);
        assert.equal(ops[1].id,held);assert.ok(!ops[1].decision_actor);
        assert.notEqual(held,ops[2].id);assert.ok(ops[2].decision_actor);
        assert.equal(readFileSync(path,"utf8"),offline);
        const [usage]=await cli([...scoped,"usage",runs[0].session_id,"--diagnostics","--json"]);
        assert.deepEqual(usage.turns.map(t=>t.requests.length),[2,5,3]);
        assert.equal(usage.turns[1].failure_reason,"server_restart");
        const check=spawnSync(node,["--test",...testFiles],{cwd:root,encoding:"utf8",timeout:10000});
        assert.equal(check.status,0);assert.match(check.stdout,/pass 6/);
        console.error("CONTEXT JOURNAL PASS",JSON.stringify({interrupted,held,approved:ops[2].id,calls,rejected,reduced}));
        return;
      }
      assert.equal(phase,8);assert.equal(planCalls,1);
      assert.ok(priorRead);assert.equal(calls,9);
      const runs=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(runs.map(r=>r.state),["completed","completed","failed"]);
      assert.notEqual(runs[1].session_id,runs[2].session_id);
      const terminal=db.prepare("select kind from events where run_id=? and kind in ('budget.model_call.started','agent.provider_context_retry','run.failed') order by seq").all(runs[2].id);
      assert.deepEqual(terminal.map(e=>e.kind),["budget.model_call.started","run.failed"]);
      assert.equal(runs[0].session_id,runs[1].session_id);
      const [usage]=await cli([...scoped,"usage",runs[0].session_id,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[2,6]);
      const attempts=usage.turns[1].requests;
      assert.deepEqual(attempts.filter(r=>r.retry_reason).map(r=>r.retry_reason),["context_limit"]);
      assert.equal(attempts[1].retry_reason,"context_limit");
      const [failed]=await cli([...scoped,"usage",runs[2].session_id,"--diagnostics","--json"]);
      assert.deepEqual(failed.turns.map(t=>t.requests.length),[1]);
      assert.equal(failed.turns[0].requests[0].provider_error_code,"context_length_exceeded");
      const reads=db.prepare("select payload from messages where session_id=? and role='tool' order by seq")
        .all(runs[0].session_id).map(m=>JSON.parse(JSON.parse(m.payload).content))
        .filter(r=>r.path==="clamp.cjs"&&typeof r.content==="string");
      assert.deepEqual(reads.map(r=>r.content),[old,current]);
      const run=runs[1].id;
      const ops=db.prepare("select run_id,tool,state from operations order by rowid").all();
      assert.deepEqual(ops.map(o=>[o.run_id,o.state]),[[run,"succeeded"],[run,"succeeded"]]);
      assert.deepEqual(ops.map(o=>o.tool),["replace_file","run_process"]);
      const events=kind=>db.prepare("select payload from events where run_id=? and kind=? order by seq").all(run,kind).map(r=>JSON.parse(r.payload));
      assert.deepEqual(events("agent.provider_context_retry").map(e=>e.max_input_tokens),[limit]);
      const plan=events("agent.work_plan");
      assert.deepEqual(plan.map(p=>p.current),[1,2,3,4]);
      assert.deepEqual(plan.map(p=>p.revision),[1,2,3,4]);
      assert.ok(plan.every(p=>JSON.stringify(p.steps)===JSON.stringify(steps)));
      assert.equal(readFileSync(path,"utf8"),fixed);
      assert.equal(readFileSync(root+"/AGENTS.md","utf8"),guard);
      const check=spawnSync(node,["--test",...testFiles],{cwd:root,encoding:"utf8",timeout:10000});
      assert.equal(check.status,0);assert.match(check.stdout,/pass 6/);
      console.error("CONTEXT JOURNAL PASS",JSON.stringify({run,calls,rejected,reduced,ops,plan}));
    }
  };
}
export async function contextEdge(chromium,port,restart){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1480,height:940}});
    p.setDefaultTimeout(12000);
    const q=id=>p.locator("#"+id);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    const send=async prompt=>{await q("prompt").fill(prompt);await q("send").click();};
    await send("Inspect the clamp implementation and tell me the previous release marker. Leave the file alone.");
    await p.getByText(oldRead,{exact:true}).first().waitFor();
    await send("Start with a plan. Fix the same function so reversed bounds work, preserve the new release marker and run both test suites.");
    for(const name of ["Allow edit","Allow command"]){
      await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
      const button=p.getByRole("button",{name,exact:true});
      const section=button.locator("xpath=ancestor::section[@data-operation-id]");
      const text=await section.innerText();
      if(name==="Allow edit"){
        assert.ok(text.includes(code)&&!text.includes("PX-401"));
        assert.match(await section.locator("pre.before").textContent(),/CX-781/);
        assert.match(await q("work-plan").textContent(),/2 of 4/);
      }else{
        for(const file of testFiles)assert.ok(text.includes(file));
        assert.match(await q("work-plan").textContent(),/3 of 4/);
      }
      if(restart&&name==="Allow command"){
        const run=await q("runs").inputValue(),held=await section.getAttribute("data-operation-id");
        await restart();await p.reload();
        await q("run-failure").waitFor();
        assert.equal(await q("runs").inputValue(),run);
        assert.equal(await button.count(),0);
        await q("details-activity").click();
        await q("work-plan").locator("summary").filter({hasText:/Last plan · 3 of 4 · Run tests/}).waitFor({state:"attached"});
        await q("failure-review").click();
        await q("draft-follow-up").click();
        const draft=await q("prompt").inputValue();
        assert.match(draft,/Last plan .*3 of 4 · Run tests → Report results/);
        assert.doesNotMatch(draft,/PX-401|CX-781|clamp.test.cjs|OU-819/);
        await q("send").click();
        await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
        assert.notEqual(await section.getAttribute("data-operation-id"),held);
        for(const file of testFiles)assert.ok((await section.innerText()).includes(file));
      }
      await button.click();await button.waitFor({state:"hidden"});
    }
    for(const reload of [false,true]){
      if(reload)await p.reload();
      await p.getByText(done,{exact:true}).first().waitFor();
      if(restart)continue;
      await q("details-activity").click();
      await q("work-plan").locator("summary").filter({hasText:/4 of 4/}).waitFor({state:"attached"});
      assert.match(await q("history").textContent(),/Context limit reached/);
    }
    const session=await q("sessions").inputValue();
    if(restart){console.log("CONTEXT EDGE PASS",browser.version(),session,"restart");return;}
    await send("/new");
    await p.waitForFunction(id=>document.querySelector("#sessions").value&&document.querySelector("#sessions").value!==id,session);
    await send("No tools. What is twenty plus one?");
    await q("run-failure").getByText(/exceeded the model context limit/).waitFor({state:"attached"});
    await q("history").getByText(/Context limit · HTTP 400/).first().waitFor({state:"attached"});
    console.log("CONTEXT EDGE PASS",browser.version(),session);
  }finally{await browser.close();}
}

// A previous inspection becomes obsolete. Force a real context rejection
// after the next turn has published its plan but before it edits anything.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const code="CX-781",guard="Preserve the release marker "+code+".\n";
const oldRead="The previous marker is PX-401.",done="All six tests passed with the new marker preserved.";
const steps=["inspect","edit","test","report"];
const testFiles=["clamp.test.cjs","reversed.test.cjs"];
export function contextPeer(root,local,source,original,replacement,node){
  const path=root+"/clamp.cjs";
  const old=source+"// PX-401\n"+"// Historical documentation for the previous version.\n".repeat(62);
  const current=source+"// "+code+"\n",fixed=current.replace(original,replacement);
  writeFileSync(path,old,{flag:"wx"});
  local?.files.set("clamp.cjs",[old,current,fixed]);
  writeFileSync(root+"/AGENTS.md",guard,{flag:"wx"});
  local?.files.set("AGENTS.md",[guard]);
  const rejectContext=res=>{
    res.writeHead(400,{"Content-Type":"application/json"});
    res.end(JSON.stringify({error:{type:"context_length_exceeded",code:"context_length_exceeded",
      message:"The rendered chat input has 4421 tokens; this model profile allows at most 3072 input tokens",param:null}}));
  };
  let phase=0,priorRead=false,rejected,reduced,planCalls=0;
  return {
    respond(step,body,call,res,send){
      const messages=body.messages,system=messages[0].content;
      const tools=body.tools?.map(t=>t.function.name)??[];
      const results=messages.filter(m=>m.role==="tool").map(m=>m.content);
      const history=JSON.stringify(messages);
      console.error("CONTEXT STEP",step,phase,Buffer.byteLength(history));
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
        phase++;
        return rejectContext(res);
      }
      assert.ok(history.includes("native.inspection-groups.v1"),"prior read not compacted");
      assert.match(system,/"source_groups_sha256":"[a-f0-9]{64}"/);
      assert.ok(!history.includes("Historical documentation"));
      if(phase===3){
        reduced=Buffer.byteLength(history);
        assert.ok(reduced<rejected);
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
      assert.deepEqual(events("agent.provider_context_retry").map(e=>e.max_input_tokens),[3072]);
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
export async function contextEdge(chromium,port){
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
      await button.click();await button.waitFor({state:"hidden"});
    }
    for(const reload of [false,true]){
      if(reload)await p.reload();
      await p.getByText(done,{exact:true}).first().waitFor();
      await q("details-activity").click();
      await q("work-plan").locator("summary").filter({hasText:/4 of 4/}).waitFor({state:"attached"});
      assert.match(await q("history").textContent(),/Context limit reached/);
    }
    const session=await q("sessions").inputValue();
    await send("/new");
    await p.waitForFunction(id=>document.querySelector("#sessions").value&&document.querySelector("#sessions").value!==id,session);
    await send("No tools. What is twenty plus one?");
    await q("run-failure").getByText(/exceeded the model context limit/).waitFor({state:"attached"});
    await q("history").getByText(/Context limit · HTTP 400/).first().waitFor({state:"attached"});
    console.log("CONTEXT EDGE PASS",browser.version(),session);
  }finally{await browser.close();}
}

import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";

const port=45628,path="/preview",url="http://127.0.0.1:"+port+path,file="xmind-preview-test.cjs";
const args=[file,"127.0.0.1",String(port)];
const actions=["start","status","restart","stop"];
const prompts=[
  "Start the Node preview in "+file+" on 127.0.0.1:"+port+" and give me the /preview link.",
  "Is that same preview still responding after reload?",
  "Restart the preview and give me the link again.",
  "Stop the preview now."
];
const answers=["Preview started.","Preview still running.","Preview restarted.","Preview stopped."];

export function serverPeer(root,local,crash){
  const token=randomUUID();
  const source=`const http=require("node:http");
const server=http.createServer((req,res)=>{
  if(req.url!=="/preview"){res.writeHead(404);res.end();return;}
  res.setHeader("Content-Type","text/plain");
  res.end(JSON.stringify({token:"${token}",pid:process.pid}));
});
server.listen(Number(process.argv[3]),process.argv[2]);
`;
  writeFileSync(root+"/"+file,source,{flag:"wx"});
  local?.files.set(file,[source]);
  const ids=[],pids=[];
  const retired=pid=>assert.throws(()=>process.kill(pid,0),{code:"ESRCH"});
  const fetchPage=()=>fetch(url,{redirect:"error",signal:AbortSignal.timeout(2500),headers:{Connection:"close"}});
  return {
    async beforeRestart(db){
      const rows=db.prepare("select o.id,o.state,r.state as turn from operations o join runs r on o.run_id=r.id").all();
      assert.deepEqual(rows.map(r=>[r.id,r.state,r.turn]),[[ids[0],"executing","completed"]]);
      assert.deepEqual(await (await fetchPage()).json(),{pid:pids[0],token});
    },
    async verifyShutdown(){
      const began=performance.now();
      while(performance.now()-began<5000){
        try{process.kill(pids[0],0);}catch(e){if(e.code==="ESRCH")break;throw e;}
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      retired(pids[0]);
      await assert.rejects(fetchPage(),e=>e.cause?.code==="ECONNREFUSED");
      console.error("SERVER RETIRED",pids[0],Math.round(performance.now()-began));
    },
    async reply(step,body,call,previous){
      const index=Math.floor((step-1)/2),action=actions[index];
      assert.ok(action);
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(prompts[index]));
      if(step%2){
        assert.equal(readFileSync(root+"/"+file,"utf8"),source);
        return call("dev_server",index?{action,port}:{action,port,path,executable:"node",arguments:args});
      }
      const result=JSON.parse(previous());
      console.error("SERVER OBSERVED",action,result.state,result.error?.code,result.http_status);
      if(action==="stop"){
        assert.equal(result.state,"stopped");
        retired(pids[1]);
        await assert.rejects(fetchPage(),e=>e.cause?.code==="ECONNREFUSED");
        return {content:answers[index]};
      }
      assert.equal(result.state,"ready");
      assert.equal(result.url,url);
      assert.equal(result.http_status,200);
      const page=await fetchPage();
      assert.equal(page.status,200);
      const observed=await page.json();
      assert.equal(observed.token,token);
      assert.ok(Number.isSafeInteger(observed.pid)&&observed.pid>1);
      process.kill(observed.pid,0);
      if(action==="status"){
        assert.equal(result.operation_id,ids[0]);
        assert.equal(observed.pid,pids[0]);
      }else{
        if(index){
          assert.notEqual(result.operation_id,ids[0]);
          assert.notEqual(observed.pid,pids[0]);
          retired(pids[0]);
        }
        ids.push(result.operation_id);
        pids.push(observed.pid);
      }
      return {content:answers[index]+" ["+url+"]("+url+")"};
    },
    async audit(db,calls,cli,scoped){
      if(crash){
        assert.equal(calls,2);
        const runs=db.prepare("select id,state,session_id from runs order by rowid").all();
        assert.deepEqual(runs.map(r=>r.state),["completed","failed"]);
        assert.equal(runs[0].session_id,runs[1].session_id);
        const rows=db.prepare("select id,run_id,state,result from operations").all();
        assert.deepEqual(rows.map(r=>[r.id,r.run_id,r.state,JSON.parse(r.result).reason]),
          [[ids[0],runs[0].id,"uncertain","server_restart"]]);
        const failure=db.prepare("select payload from events where run_id=? and kind='run.failed'").get(runs[1].id);
        assert.equal(JSON.parse(failure.payload).reason,"no_server_in_session");
        await this.verifyShutdown();
        console.error("SERVER CRASH JOURNAL PASS",runs[0].session_id,ids[0]);
        return;
      }
      assert.equal(calls,8);
      const all=db.prepare("select id,session_id,state from runs order by rowid").all();
      const turns=all.filter(t=>t.session_id===all[0].session_id);
      assert.equal(all.length,5);
      assert.notEqual(all[1].session_id,turns[0].session_id);
      assert.equal(all[1].state,"failed");
      const denial=db.prepare("select payload from events where run_id=? and kind='run.failed'").get(all[1].id);
      assert.equal(JSON.parse(denial.payload).reason,"no_server_in_session");
      assert.deepEqual(turns.map(r=>r.state),actions.map(()=>"completed"));
      assert.equal(new Set(turns.map(t=>t.session_id)).size,1);
      const ops=db.prepare("select id,run_id,tool,arguments,decision_actor,result,state from operations order by rowid").all();
      assert.deepEqual(ops.map(o=>o.id),ids);
      ops.forEach((op,i)=>{
        const plan=JSON.parse(op.arguments),receipt=JSON.parse(op.result);
        assert.equal(op.run_id,turns[i*2].id);
        assert.equal(op.tool,"run_process");
        assert.equal(op.state,"succeeded");
        assert.ok(op.decision_actor);
        assert.equal(plan.server_action,actions[i*2]);
        assert.equal(plan.server_url,url);
        assert.equal(receipt.pid,pids[i]);
        assert.equal(receipt.termination,"cancelled");
        assert.equal(receipt.process_tree_retired,true);
        retired(receipt.pid);
      });
      const [usage]=await cli([...scoped,"usage",turns[0].session_id,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[2,2,2,2]);
      console.error("SERVER JOURNAL PASS",turns[0].session_id,JSON.stringify({ids,pids,states:ops.map(o=>o.state)}));
    }
  };
}

export async function serverEdge(chromium,uiPort,nodePath="/usr/bin/node",restart){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:940}});
    p.setDefaultTimeout(15000);
    await p.goto("http://127.0.0.1:"+uiPort+"/ui/");
    for(const [i,prompt] of prompts.entries()){
      await p.locator("#prompt").fill(prompt);
      await p.locator("#send").click();
      if(i===0||i===2){
        await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
        const button=p.getByRole("button",{name:"Allow command",exact:true});
        const section=button.locator("xpath=ancestor::section[@data-operation-id]");
        const text=await section.innerText();
        assert.ok(text.includes("Background server · "+actions[i]+" · requested address "+url));
        assert.deepEqual(JSON.parse(text.match(/Executable and literal argument vector\s*(\[[^\]]+\])/)[1]),[nodePath,...args]);
        const id=await section.getAttribute("data-operation-id");
        assert.match(id,/^[a-f0-9]{32}$/);
        await p.locator('section[data-operation-id="'+id+'"]').getByRole("button",{name:"Allow command",exact:true}).click();
      }
      const answer=p.getByText(answers[i],{exact:false}).first();
      await answer.waitFor();
      await p.reload();
      await answer.waitFor();
      if(i<3)await p.locator('a[href="'+url+'"]').first().waitFor();
      if(restart){
        const session=await p.locator("#sessions").inputValue();
        await restart();
        for(let j=0;j<2;j++){
          await p.reload();
          await answer.waitFor();
          assert.equal(await p.locator("#sessions").inputValue(),session);
          await p.locator("#history .completed-actions .process-interrupted").filter({hasText:"Server status unknown after restart"}).waitFor();
        }
        const draft=p.locator(".server-receipt").getByRole("button",{name:"Draft status check"});
        await p.locator("#prompt").fill("Keep this draft");
        await draft.click();
        assert.equal(await p.locator("#prompt").inputValue(),"Keep this draft");
        await p.locator("#prompt").fill("");
        await draft.click();
        assert.equal(await p.locator("#prompt").inputValue(),"/server status "+port);
        await p.locator("#send").click();
        await p.locator("#run-failure").getByText(/does not own a server/).waitFor({state:"attached"});
        console.log("SERVER CRASH EDGE PASS",browser.version(),session);
        return;
      }
      if(i===0){
        const sessions=p.locator("#sessions"),owner=await sessions.inputValue();
        await p.locator("#prompt").fill("/new");
        await p.locator("#send").click();
        await p.waitForFunction(old=>document.querySelector("#sessions").value&&document.querySelector("#sessions").value!==old,owner);
        await p.locator("#prompt").fill("/server stop "+port);
        await p.locator("#send").click();
        await p.locator("#run-failure").getByText(/does not own a server/).waitFor({state:"attached"});
        console.log("SERVER ISOLATION",await sessions.inputValue());
        await p.locator('.session-row[data-session-id="'+owner+'"] > button').click();
        await answer.waitFor();
      }
      console.log("SERVER EDGE",actions[i]);
    }
    console.log("SERVER EDGE PASS",browser.version(),await p.locator("#sessions").inputValue());
  }finally{await browser.close();}
}

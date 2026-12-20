// Loopback-only MCP fault injection. A completed write loses its reply.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {appendFileSync,existsSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
const serverId="releasehttp",name="save_release_note";
const notes=["Draft only","Approved once","Approved once","Approved once"];
export async function httpWritePeer(dbPath,tls){
  const bearer=randomBytes(32).toString("hex"),file=dbPath+".bearer",marker=dbPath+".writes";
  assert.ok(!existsSync(marker));
  let peer,error,port=0,restarted=false,disposed=false;
  const sent=[],methods=[];
  const tool={name,description:"Save a release note once.",inputSchema:{type:"object",properties:{note:{type:"string"}},required:["note"],additionalProperties:false}};
  async function start(){
    peer=createServer(tls,async(req,res)=>{
      try{
        assert.ok(req.headers.authorization==="Bearer "+bearer,"Bearer mismatch");
        assert.equal(req.method,"POST");
        assert.equal(req.url,"/mcp");
        let raw="";for await(const part of req)raw+=part;
        const {id,method,params}=JSON.parse(raw);
        assert.equal(req.headers["mcp-method"],method);
        assert.equal(req.headers["mcp-protocol-version"],"2026-07-28");
        methods.push(method);
        if(method==="tools/call"){
          assert.equal(params.name,name);
          assert.deepEqual(params.arguments,{note:notes[1]});
          assert.equal(typeof id,"string");
          sent.push(id);
          appendFileSync(marker,JSON.stringify({id,note:params.arguments.note})+"\n",{mode:0o600});
          req.socket.destroy();
          return;
        }
        const result=method==="server/discover"?{supportedVersions:["2026-07-28"],capabilities:{tools:{}}}:
          method==="tools/list"?{resultType:"complete",tools:[tool]}:null;
        assert.ok(result);
        res.writeHead(200,{"Content-Type":"application/json"});
        res.end(JSON.stringify({jsonrpc:"2.0",id,result}));
      }catch(e){error??=e;res.destroy();}
    });
    peer.listen(port,"127.0.0.1");await once(peer,"listening");
    port=peer.address().port;
  }
  const stop=()=>{peer.close();peer.closeAllConnections();};
  const verify=()=>{
    if(error)throw error;
    assert.equal(sent.length,1);
    assert.equal(readFileSync(marker,"utf8"),JSON.stringify({id:sent[0],note:notes[1]})+"\n");
  };
  await start();
  writeFileSync(file,bearer+"\n",{flag:"wx",mode:0o600});
  return {
    config:JSON.stringify({servers:[{id:serverId,enabled:true,revision:1,transport:"http",url:"https://127.0.0.1:"+port+"/mcp",bearer_file:file}]}),
    reply(step,body,call){
      if(error)throw error;
      assert.ok(step<=notes.length);
      if(step===2)assert.equal(existsSync(marker),false);
      if(step>=3){assert.ok(restarted);verify();}
      const aliases=body.tools.filter(t=>/^mcp_[a-f0-9]{48}$/.test(t.function.name));
      assert.equal(aliases.length,1);
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(notes[step-1]));
      return call(aliases[0].function.name,{note:notes[step-1]});
    },
    async restart(){
      verify();
      const closed=once(peer,"close");stop();await closed;await start();
      restarted=true;
    },
    dispose(){if(disposed)return;disposed=true;stop();if(existsSync(file))unlinkSync(file);},
    audit(db,calls){
      verify();
      assert.ok(restarted);
      assert.equal(calls,notes.length);
      const runs=db.prepare("select id,session_id,state from runs order by rowid").all();
      const ops=db.prepare("select id,run_id,tool,state,result,arguments,decision_actor from operations order by rowid").all();
      console.error("HTTP WRITE STATE",runs.map(r=>r.state).join(","),ops.map(o=>o.state).join(","));
      assert.deepEqual(runs.map(r=>r.state),["cancelled","failed","failed","failed"]);
      assert.equal(runs[1].session_id,runs[2].session_id);
      assert.notEqual(runs[1].session_id,runs[3].session_id);
      assert.deepEqual(ops.map(o=>o.state),["denied","uncertain","cancelled","cancelled"]);
      assert.deepEqual(JSON.parse(ops[2].result),{reason:"workspace_effect_uncertain",
        blocking_run_id:runs[1].id,blocking_operation_id:ops[1].id});
      assert.deepEqual(JSON.parse(ops[3].result),{reason:"workspace_effect_uncertain"});
      for(const op of ops.slice(2)){
        assert.ok(!op.decision_actor);
        assert.equal(db.prepare("select count(*) as n from events where run_id=? and kind in ('operation.awaiting_approval','operation.ready','operation.executing')").get(op.run_id).n,0);
      }
      ops.forEach((op,i)=>{
        assert.equal(op.tool,"mcp_tool");assert.equal(op.run_id,runs[i].id);
        const args=JSON.parse(op.arguments);
        assert.equal(args.server_config_id,"external-"+serverId);
        assert.equal(args.peer_tool,name);
        assert.deepEqual(JSON.parse(args.arguments_json),{note:notes[i]});
      });
      const receipt=JSON.parse(ops[1].result);
      assert.equal(receipt.request_id,sent[0]);
      assert.equal(receipt.reason,"mcp_dispatch_outcome_unknown");
      for(const path of [dbPath,dbPath+"-wal"])if(existsSync(path))assert.ok(!readFileSync(path).includes(bearer),"Credential leaked");
      console.error("HTTP WRITE JOURNAL PASS",JSON.stringify({runs,request:sent[0],methods}));
      unlinkSync(marker);
    }
  };
}

export async function httpWriteEdge(chromium,port,restart){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1500,height:940}});
    p.setDefaultTimeout(9000);
    const q=id=>p.locator("#"+id);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    const send=async text=>{await q("prompt").fill(text);await q("send").click();};
    let requestId,originalRun;
    const inspect=async()=>{
      await q("details-activity").click();
      const panel=q("operation-activity");
      await panel.waitFor();
      if(!await panel.evaluate(el=>el.open))await q("operation-activity-summary").click();
      await q("operations").getByText(/Check the target/).first().waitFor();
      const id=await q("operations").locator(".mcp-request-id").innerText();
      assert.match(id,/^xmind-[a-f0-9]{32}-[1-9][0-9]*$/);
      requestId??=id;
      assert.equal(id,requestId);
      assert.equal(await q("operations").getByRole("button",{name:"Resolve recorded MCP error"}).count(),0);
    };
    for(const [i,note] of notes.entries()){
      if(i===3){
        const before=await q("sessions").inputValue();
        await send("/new");
        await p.waitForFunction(id=>document.querySelector("#sessions").value!==id,before);
      }
      await send('@mcp:releasehttp Save a release note with the text "'+note+'" exactly once. Stop if denied.');
      if(i>=2){
        await q("run-failure").getByText(/blocked this action before it started.*external service/i).waitFor();
        assert.equal(await p.getByRole("button",{name:"Allow tool"}).count(),0);
        await q("details-activity").click();
        if(!await q("operation-activity").evaluate(el=>el.open))await q("operation-activity-summary").click();
        await q("operations").getByText(/blocked before approval/).first().waitFor();
        const inspectEarlier=q("operations").getByRole("button",{name:"Inspect earlier operation"});
        if(i===2){
          const blocked=await q("runs").inputValue();
          assert.notEqual(blocked,originalRun);
          await inspectEarlier.click();
          const back=q("operations").getByRole("button",{name:"Back to blocked action"});
          await back.waitFor();
          assert.equal(await q("runs").inputValue(),originalRun);
          await inspect();
          await back.click();
          await inspectEarlier.waitFor();
          assert.equal(await q("runs").inputValue(),blocked);
          console.log("HTTP WRITE REVIEW PASS",originalRun,blocked);
        }else{
          assert.equal(await inspectEarlier.count(),0);
          assert.ok(!(await q("operations").innerText()).includes(requestId));
        }
        continue;
      }
      await p.getByRole("button",{name:"Review pending action",exact:true}).first().click().catch(async error=>{console.error("WAIT",await q("status").innerText(),(await q("run-failure").innerText()).slice(0,300));throw error;});
      const button=p.getByRole("button",{name:i?"Allow tool":"Deny",exact:true});
      const section=button.locator("xpath=ancestor::section[@data-operation-id]");
      const text=await section.innerText();
      for(const value of [serverId,name,note])assert.ok(text.includes(value),value);
      const run=await q("runs").inputValue();
      await button.click();
      if(!i){
        await p.locator(".turn-denial").waitFor();
        await p.reload();await p.locator(".turn-denial").waitFor();
      }else{
        originalRun=run;
        await q("run-failure").waitFor();
        await inspect();
        await restart();
        await p.reload();
        await q("run-failure").waitFor();
        assert.equal(await q("runs").inputValue(),run);
        await inspect();
      }
    }
    console.log("HTTP WRITE EDGE PASS",browser.version(),requestId);
  }finally{await browser.close();}
}

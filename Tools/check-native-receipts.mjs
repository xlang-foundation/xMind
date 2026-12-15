// Billable with --start. Only run in an idle benchmark session. The default
// audit path reads the existing two turns, with no new model submission.
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
const {BackendClient}=createRequire(import.meta.url)('../extensions/vscode/client.js');
const [mode,port,workspace,session,prior,program,first,cancelled,claimed]=process.argv.slice(2);
const token=process.env.XMIND_AUTH_TOKEN;
assert.ok(token && /^[1-9][0-9]{0,4}$/.test(port) && Number(port)<=65535);
assert.ok(['--start','--audit'].includes(mode)&&/^[a-f0-9]{32}$/.test(session));
assert.ok(Number.isSafeInteger(Number(prior))&&Number(prior)>=0);
const origin='http://127.0.0.1:'+port;
const probe=new BackendClient(origin,()=>token);
const health=await probe.health(),ws=await probe.workspace();
assert.equal(realpathSync(ws.root),realpathSync(workspace));
const runs=await probe.runs(session);
const prompt='For a half-open interval [2, 5), how many integers does it contain? Reply with the count and the integers only. No tools or file changes.';
const follow='What is the count for [5, 5)? Answer with the number only. No tools or edits.';
const change='Now extend that same interval two units to the right. Give the new count and list its integers. No tools or edits.';
const history=await probe.history(session);
const count=text=>history.filter(m=>m.role==='user'&&m.data.content===text).length;
if(mode==='--audit'){
 assert.ok(program&&/^[a-f0-9]{32}$/.test(first));
 const cli=(...args)=>{
  const call=spawnSync(program,['--port',port,'--workspace',workspace,...args],{encoding:'utf8',timeout:15000});
  assert.equal(call.status,0);
  return call.stdout.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
 };
 function receipt(id,state){
  assert.match(id,/^inbox_[0-9a-f]{32}$/);
  const result=cli('inbox',session,id,'--json');
  assert.equal(result.length,1);
  const [{item,session_id,workspace_id}]=result;
  assert.equal(workspace_id,ws.workspace_id);
  assert.equal(session_id,session);
  assert.equal(item.request_id,id);
  assert.equal(item.state,state);
  return item.run_id;
 }
 assert.equal(receipt(cancelled,'cancelled'),undefined);
 const second=receipt(claimed,'claimed');
 assert.ok(second&&second!==first);
 assert.deepEqual(runs.slice(Number(prior),Number(prior)+2).map(r=>r.id),[first,second]);
 assert.deepEqual([count(prompt),count(follow),count(change)],[1,0,1]);
 const start=history.findIndex(m=>m.data.content===prompt);
 const messages=history.slice(start,start+4);
 assert.deepEqual(messages.map(m=>m.role),['user','assistant','user','assistant']);
 assert.equal(messages[2].data.content,change);
 for(const [i,id] of [first,second].entries()){
  const events=cli('watch',id,'--after','0','--jsonl','--diagnostics','--tool-receipts');
  assert.ok(events.every(e=>e.run_id===id&&e.session_id===session));
  assert.equal(events.at(-1).kind,'run.completed');
  assert.equal(events.filter(e=>e.kind==='budget.model_call.started').length,1);
  assert.ok(!events.some(e=>/^(tool|operation)\./.test(e.kind)));
  const usage=events.filter(e=>e.kind==='model.usage');
  assert.equal(usage.length,1);
  const answer=messages[i*2+1].data;
  assert.deepEqual(events.filter(e=>e.kind==='conversation.assistant').map(e=>e.payload.content),[answer.content]);
  assert.deepEqual(answer.content.match(/-?\d+/g)?.map(Number),[3+2*i,...Array.from({length:3+2*i},(_,n)=>n+2)]);
  assert.deepEqual(cli('watch',id,'--after',String(events.at(-1).seq),'--jsonl'),[]);
  console.log(id,events.length,answer.first_token_ms,answer.elapsed_ms,usage[0].payload);
 }
 console.log('Two completed turns, one cancelled input, no duplicate messages or tool calls');
}else{
 assert.equal(runs.length,Number(prior));
 assert.ok(!runs.some(r=>['running','queued','paused'].includes(r.state)));
 assert.ok(!(await probe.sessionInbox(session)).items.some(item=>item.state==='queued'));
 assert.deepEqual([count(prompt),count(follow),count(change)],[0,0,0]);
 assert.ok(health.session_inbox_dispatch&&health.inbox_receipts&&!health.local_connection_admission);
 const profile=await probe.providerProfiles(),model=(await probe.models()).default_model;
 assert.equal(profile.profiles.find(p=>p.id===profile.active)?.provider,'cantorserve');
 assert.equal(model,'gpt-oss-120b-4080x2');
 const binding={provider_profile_id:profile.active,expected_provider_revision:profile.revision};
 const records=new Map(),store={authority:ws.authority_id,get:k=>records.get(k),update:(k,v)=>v===undefined?records.delete(k):records.set(k,v)};
 const trace=[];
 function open(drop){
  const client=new BackendClient(origin,()=>token,async(url,init)=>{
   const path=new URL(url).pathname;
   const isTarget=path==='/v1/runs'||path.startsWith('/v1/runs/')||path.startsWith('/v1/sessions/'+session+'/inbox');
   if(!isTarget)return fetch(url,init);
   trace.push(init.method+' '+path);
   if(!drop)return fetch(url,init);
   return new Promise((resolve,reject)=>{
    const req=request(url,{method:init.method,headers:init.headers,signal:init.signal,agent:false},res=>{
     console.log('dropping',init.method,path,res.statusCode);
     res.destroy();
     reject(Error('Test connection dropped before response body'));
    });
    req.on('error',reject);req.end(init.body);
   });
  });
  client.bindTurnStore(ws.workspace_id,store);
  return client;
 }
 const a=open(true);await a.health();
 let runid,queueid;
 await assert.rejects(a.run(session,prompt,model,binding,undefined,[],undefined,true),e=>{
  runid=e.admissionId;return e.code==='unconfirmed_run'&&!!runid;
 });
 console.log('pending',runid);
 await assert.rejects(a.checkBeforeQueue(session,prompt),/Nothing was queued/);
 const b=open(false);await b.health();
 const run=await b.recoverSubmittedTurn(session,prompt,[],undefined,runid);
 assert.equal(run.id,runid);assert.equal(run.session_id,session);assert.equal(records.size,0);
 console.log('recovered',run.state);
 assert.ok(['queued','running'].includes(run.state));
 await assert.rejects(a.enqueueSessionInput(session,follow),e=>{
  queueid=e.admissionId;return e.code==='unconfirmed_queue'&&!!queueid;
 });
 console.log('pending',queueid);
 const c=open(false);await c.health();
 const item=await c.recoverQueuedInput(session,follow,[],queueid);
 assert.equal(item.id,queueid);assert.equal(item.session_id,session);assert.equal(records.size,0);
 console.log('queue',item.state);
 assert.equal(item.state,'queued');
 await c.cancelSessionInput(session,queueid,item);
 console.log(trace);
 assert.equal(trace.filter(x=>x.startsWith('POST ')).length,2);
 assert.equal((await c.runs(session)).length,runs.length+1);
 console.log('verified both original receipts');
 console.log('Queue once in Edge:',change);
}
await probe.closeConnection();

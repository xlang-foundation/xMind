// Actual process-code server, authenticated client and scoped native effects.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';import {setTimeout as delay} from 'node:timers/promises';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{BackendClient}=require('../../extensions/vscode/client.js');
const [executable,modules,stdlib]=process.argv.slice(2),root=await mkdtemp(join(tmpdir(),'xmind-coding-server-')),workspace=join(root,'workspace');
const auth=randomBytes(32).toString('hex'),key='synthetic-coding-server-not-live',marker='server-code-'+randomBytes(16).toString('hex')+'\n';
await mkdir(workspace);await writeFile(join(workspace,'input.txt'),marker);await writeFile(join(workspace,'AGENTS.md'),'CODING_SERVER_GUIDANCE\n');
const privateMarker='PRIVATE_DEPENDENCY_'+randomBytes(16).toString('hex');await mkdir(join(workspace,'node_modules'));await writeFile(join(workspace,'node_modules','AGENTS.md'),privateMarker);await writeFile(join(workspace,'node_modules','private.txt'),privateMarker);
const header='anchor.h',headerPath=join(workspace,header);
const beforeHeader='#pragma once\n\nnamespace exact_anchor {\ninline constexpr int count = 0;\n}  // namespace exact_anchor\n';
const afterHeader=beforeHeader.replace('count = 0','count = 7');
const badEdit={path:header,old_text:'inline constexpr int count = 0;\n}   // namespace exact_anchor',new_text:'inline constexpr int count = 7;\n}  // namespace exact_anchor'};
const exactEdit={path:header,old_text:'count = 0',new_text:'count = 7'};
const editPrompt='Update the count in anchor.h using an approved native edit.';
const mismatch={error:{code:'edit_literal_mismatch',message:'The supplied old_text did not match the expected number of exact occurrences. No edit was proposed or applied. Use a short, unique substring copied verbatim from the current file, including whitespace.'}};
await writeFile(headerPath,beforeHeader);

const call=(index,id,name,args)=>({index,id,type:'function',function:{name,arguments:JSON.stringify(args)}});
const send=(response,id,model,delta,finish)=>{
 response.writeHead(200,{'content-type':'text/event-stream'});
 response.end('data: '+JSON.stringify({id,model,choices:[{index:0,delta,finish_reason:finish}],usage:{prompt_tokens:7,completion_tokens:3,total_tokens:10}})+'\n\ndata: [DONE]\n\n');
};
let requests=0,editRequests=0,beforeEditRetry,deliveredEdit,failure,child,stdout='',stderr='',lastRemaining;
const provider=createServer((request,response)=>{let input='';request.on('data',b=>input+=b);request.on('end',async()=>{try{
 assert.equal(request.headers.authorization,'Bearer '+key);assert(!input.includes(key));assert(!input.includes(privateMarker));const body=JSON.parse(input);assert.equal(body.model,'coding-server-fixture');assert.equal(body.stream,true);assert.match(body.messages[0].content,/CODING_SERVER_GUIDANCE/);assert.match(body.messages[0].content,/Do not repeat an identical diagnostic command/);
 if(body.messages.some(message=>message.role==='user'&&message.content===editPrompt)){
  const phase=++editRequests;
  assert(phase<=3,'Literal edit recovery must use exactly three model requests');
  const toolResult=id=>body.messages.find(message=>message.role==='tool'&&message.tool_call_id===id)?.content;
  if(phase===1){
   send(response,'coding-server-edit-read',body.model,{role:'assistant',tool_calls:[call(0,'edit-read','read_file',{path:header}),call(1,'edit-mismatch','edit_file',badEdit)]},'tool_calls');
  }else{
   assert.equal(JSON.parse(toolResult('edit-read')).content,beforeHeader);
   assert.deepEqual(JSON.parse(toolResult('edit-mismatch')),mismatch);
   if(phase===2){
    await beforeEditRetry();
    send(response,'coding-server-edit-retry',body.model,{role:'assistant',tool_calls:[call(0,'edit-exact','edit_file',exactEdit)]},'tool_calls');
   }else{
    deliveredEdit=toolResult('edit-exact');
    assert.equal(JSON.parse(deliveredEdit).path,header);
    send(response,'coding-server-edit-final',body.model,{role:'assistant',content:'Literal edit complete.'},'stop');
   }
  }
  return;
 }
 assert.ok(++requests<=2);
 const budgetNotes=[...body.messages[0].content.matchAll(/remaining_active_ms=(\d+); inspection_calls_completed=(\d+)/g)];assert.equal(budgetNotes.length,1,'Each admitted coding window needs one backend budget snapshot');const remaining=Number(budgetNotes[0][1]);assert(remaining>0&&remaining<=600000);if(lastRemaining!==undefined)assert(remaining<lastRemaining,'A later model call must see the consumed budget');lastRemaining=remaining;assert.equal(Number(budgetNotes[0][2]),requests===1?0:4,'The snapshot must reflect actual completed native inspections');
 assert.deepEqual(body.tools.map(t=>t.function.name).sort(),['plan_tasks','revise_plan','inspect_plan','read_repository_instructions','list_skills','load_skill','delegate_tasks','read_file','list_files','search_files','find_files','glob_files','edit_file','create_file','apply_patch','restore_operation','run_process','wait_process','stop_process'].sort());
 if(requests===2){assert.equal(body.messages.length,9);assert.equal(body.messages[3].tool_call_id,'server-blocked');assert.equal(JSON.parse(body.messages[3].content).error.code,'access_denied');for(const [index,id]of [[4,'server-missing'],[5,'server-not-directory']]){assert.equal(body.messages[index].tool_call_id,id);assert.equal(JSON.parse(body.messages[index].content).error.code,'file_error');}assert.equal(body.messages[6].tool_call_id,'server-read');assert.equal(JSON.parse(body.messages[6].content).content,marker);assert.equal(body.messages[7].tool_call_id,'server-create');assert.ok(JSON.parse(body.messages[7].content).operation_id);assert.equal(body.messages[8].tool_call_id,'server-process');assert.equal(JSON.parse(body.messages[8].content).exit_code,0);}
 const delta=requests===1?{role:'assistant',tool_calls:[{index:0,id:'server-blocked',type:'function',function:{name:'list_files',arguments:JSON.stringify({path:'node_modules'})}},{index:1,id:'server-missing',type:'function',function:{name:'list_files',arguments:JSON.stringify({path:'missing-directory'})}},{index:2,id:'server-not-directory',type:'function',function:{name:'list_files',arguments:JSON.stringify({path:'input.txt'})}},{index:3,id:'server-read',type:'function',function:{name:'read_file',arguments:JSON.stringify({path:'input.txt'})}},{index:4,id:'server-create',type:'function',function:{name:'create_file',arguments:JSON.stringify({path:'created.txt',content:marker})}},{index:5,id:'server-process',type:'function',function:{name:'run_process',arguments:JSON.stringify({profile:'xlang3',arguments:['-B','-c',"from pathlib import Path; Path('command.txt').write_bytes(Path('created.txt').read_bytes())"],workdir:'.',timeout_ms:10000})}}]}:{role:'assistant',content:'Server coding complete.'};
 send(response,'coding-server-response',body.model,delta,requests===1?'tool_calls':'stop');
 }catch(error){failure=error;response.writeHead(500);response.end();}});});
await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
const processConfig=join(root,'processes.yaml');await writeFile(processConfig,'profiles:\n  - id: xlang3\n    executable: '+JSON.stringify(join(modules,'..','xlang3.exe'))+'\n    prefix_arguments: []\n    max_timeout_ms: 10000\n');
const env={...process.env,XMIND_AUTH_TOKEN:auth,XMIND_API_KEY:key},base=['serve','--modules',modules,'--stdlib',stdlib,'--port','0'];
try{
 for(const extra of [[],['--workspace',workspace],['--workspace',workspace,'--workspace-edits','unsupported']]){
  const invalid=join(root,'invalid.sqlite');const result=await promisify(execFile)(executable,[...base,'--db',invalid,'--agent-execution','process-code',...extra],{env,windowsHide:true,timeout:10000}).then(()=>null,error=>error);assert(result&&result.code!==0);await assert.rejects(stat(invalid),{code:'ENOENT'});
 }
 child=spawn(executable,[...base,'--db',join(root,'state.sqlite'),'--workspace',workspace,'--workspace-edits','approved','--agent-execution','process-code','--process-config',processConfig,'--model','coding-server-fixture','--model-endpoint',`http://127.0.0.1:${provider.address().port}`,'--model-tools','supported','--model-stream-usage','supported','--workers','1'],{env,windowsHide:true});
 child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);let origin;const start=Date.now();
 while(Date.now()-start<15000&&!origin){assert.equal(child.exitCode,null,stderr);origin=/listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(stdout)?.[1];if(!origin)await delay(20);}assert(origin,stderr);
 const client=new BackendClient(origin,()=>auth,(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(5000)}));const health=await client.health();assert.equal(health.agent_planning,true);assert.equal(health.file_edit_proposals,true);assert.equal(health.agent_delegation,true);
 const session=await client.createSession('Actual coding server entry'),run=await client.run(session.id,'Read the input and create the reviewed result.','coding-server-fixture');let actual,approved=new Set();const deadline=Date.now()+15000;
 while(Date.now()<deadline){actual=await client.status(run.id);if(!['queued','running'].includes(actual.state))break;if(approved.size<2){const pending=await client.sessionPermissions(session.id);if(pending.requests.length){assert.equal(pending.requests.length,1);await client.replySessionPermission(session.id,pending.requests[0].id,'allow');assert(!approved.has(pending.requests[0].id));approved.add(pending.requests[0].id);}}await delay(20);}
 if(failure)throw failure;assert.equal(actual.state,'completed',JSON.stringify(actual));assert.equal(approved.size,2);assert.equal(requests,2);assert.equal(await readFile(join(workspace,'created.txt'),'utf8'),marker);assert.equal(await readFile(join(workspace,'command.txt'),'utf8'),marker);
 const events=await client.events(run.id,0),worker=events.find(e=>e.kind==='worker.lease.admitted');assert(worker);assert.notEqual(worker.data.pid,child.pid);assert.equal(events.filter(e=>e.kind==='budget.segment.opened').length,1);assert.equal(events.filter(e=>e.kind==='budget.segment.closed').length,1);assert.equal(events.filter(e=>e.kind==='worker.file.effect_claimed').length,1);assert.equal(events.filter(e=>e.kind==='conversation.tool_turn').length,1);assert.equal((await client.operations(run.id,session.id)).length,2);
 assert.equal(events.filter(e=>e.kind==='worker.read.dispatching'&&e.data.call_id==='server-blocked').length,0);assert(events.some(e=>e.kind==='worker.read.returned'&&e.data.call_id==='server-blocked'&&e.data.success===false));
 const history=await client.history(session.id);assert.equal(history.length,9);assert.equal(history[2].data.tool_call_id,'server-blocked');assert.equal(JSON.parse(history[2].data.content).error.code,'access_denied');assert(!JSON.stringify(history).includes(privateMarker));for(const [index,id]of [[3,'server-missing'],[4,'server-not-directory']]){assert.equal(history[index].data.tool_call_id,id);assert.equal(JSON.parse(history[index].data.content).error.code,'file_error');assert(events.some(e=>e.kind==='worker.read.returned'&&e.data.call_id===id&&e.data.success===false));}assert.equal(history[5].data.tool_call_id,'server-read');assert.equal(history[6].data.tool_call_id,'server-create');assert.equal(history[7].data.tool_call_id,'server-process');assert.equal(history[8].data.content,'Server coding complete.');
 console.log('Unified process-code server verified actual child AgentRunner, authenticated public approval, one native creation, mixed canonical history and two controlled model windows.');

 const editSession=await client.createSession('Exact literal edit recovery');
 beforeEditRetry=async()=>{
  const runs=await client.runs(editSession.id);
  assert.equal(runs.length,1);
  assert.deepEqual(await client.operations(runs[0].id,editSession.id),[],'A mismatched literal must never create a native operation');
  assert.deepEqual((await client.sessionPermissions(editSession.id)).requests,[]);
  assert.equal(await readFile(headerPath,'utf8'),beforeHeader);
 };
 const editRun=await client.run(editSession.id,editPrompt,'coding-server-fixture');
 let editApproval,editStatus;
 const editDeadline=Date.now()+15000;
 while(Date.now()<editDeadline){
  if(failure)throw failure;
  editStatus=await client.status(editRun.id);
  if(!['queued','running'].includes(editStatus.state))break;
  if(!editApproval){
   const pending=(await client.sessionPermissions(editSession.id)).requests;
   if(pending.length){
    assert.equal(pending.length,1);
    assert.equal(editRequests,2,'Only the exact retry may ask for approval');
    const [proposal]=pending;
    assert.equal(proposal.run_id,editRun.id);
    assert.equal(proposal.tool,'replace_file');
    const plan=JSON.parse(proposal.arguments_json);
    assert.equal(plan.path,header);
    assert.equal(plan.before_content,beforeHeader);
    assert.equal(plan.after_content,afterHeader);
    assert.equal(plan.replaced_occurrences,1);
    assert.equal(await readFile(headerPath,'utf8'),beforeHeader,'A valid proposal must wait for its own controller approval');
    await client.replySessionPermission(editSession.id,proposal.id,'allow');
    editApproval=proposal.id;
   }
  }
  await delay(20);
 }
 if(failure)throw failure;
 assert.equal(editStatus?.state,'completed',JSON.stringify(editStatus));
 assert.equal(editRequests,3);
 assert(editApproval);
 assert.equal(await readFile(headerPath,'utf8'),afterHeader);
 assert.equal(JSON.parse(deliveredEdit).operation_id,editApproval);
 const editOperations=await client.operations(editRun.id,editSession.id);
 assert.deepEqual(editOperations.map(({id,state})=>({id,state})),[{id:editApproval,state:'succeeded'}]);
 const editEvents=await client.events(editRun.id,0);
 const returned=editEvents.filter(event=>event.kind==='worker.file.returned').map(({data})=>({id:data.call_id,success:data.success}));
 assert.deepEqual(returned,[{id:'edit-mismatch',success:false},{id:'edit-exact',success:true}]);
 const effects=editEvents.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>({id:data.call_id,operation:data.operation_id}));
 assert.deepEqual(effects,[{id:'edit-exact',operation:editApproval}]);
 const editHistory=await client.history(editSession.id);
 assert.equal(editHistory.length,7);
 assert.deepEqual(JSON.parse(editHistory.find(message=>message.data.tool_call_id==='edit-mismatch').data.content),mismatch);
 assert.equal(editHistory.find(message=>message.data.tool_call_id==='edit-exact').data.content,deliveredEdit);
 assert.equal(editHistory.at(-1).data.content,'Literal edit complete.');
 console.log('Process-code REST rejected a literal mismatch without an operation, then applied one scoped controller-approved exact edit.');
}finally{
 if(child&&child.exitCode===null){child.kill();await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Owned coding server exit unconfirmed')),5000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}
 provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve));
}

// Isolated POSIX owner with a synthetic timeout. A database argument opts
// into real CantorServe calls on a private backup. Append --edge for UI Send.
import {spawn,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {rm,writeFile} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
const [exe,sdk,ui,browser,workspace,source,mode]=process.argv.slice(2);
assert.ok(mode===undefined||(mode==='--edge'&&source));
let edge,page,webUrl;
process.umask(0o077);
assert.equal(basename(exe),source?'xmind-timeout-peer-live':'xmind-timeout-peer');
const fresh=()=>randomBytes(24).toString('hex');
const db=resolve('timeout-'+fresh()+'.sqlite'),token=fresh();
const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key'};
delete env.XMIND_API_KEY;
delete env.XMIND_MCP_CONFIG;
if(source){
 assert.ok(process.env.XMIND_CREDENTIAL_KEY_FILE);
 env.XMIND_CREDENTIAL_KEY_FILE=process.env.XMIND_CREDENTIAL_KEY_FILE;
 execFileSync('sqlite3',['-readonly',source,'.backup '+basename(db)]);
 const busy=execFileSync('sqlite3',[db,"SELECT (SELECT count(*) FROM session_inbox WHERE state='queued')+(SELECT count(*) FROM runs WHERE state IN ('queued','running','paused'))"],{encoding:'utf8'});
 if(busy.trim()!=='0'){await rm(db);throw Error('Use an idle source database');}
}else await writeFile(db+'.key',randomBytes(64),{mode:0o600,flag:'wx'});
const server=spawn(exe,['serve','--workspace',workspace,'--db',db,'--modules',sdk+'/modules','--stdlib',sdk+'/lib/python3.14',
 '--web-assets',ui,'--web-module-dir',browser,'--web-packages',sdk+'/lib/worldsense-site-packages',
 '--web-provider-base','https://serve.cantorai.com/v1','--port','0','--web-port','0'],{env,stdio:['ignore','pipe','ignore']});
const done=once(server,'close');
try{
 const port=await new Promise((ok,fail)=>{
  const timer=setTimeout(()=>fail(Error('Startup timeout')),15000);
  done.then(()=>{clearTimeout(timer);fail(Error('Server closed'));});
  let text='';
  server.stdout.on('data',chunk=>{
   text+=chunk;
   const match=text.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
   webUrl=text.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/)?.[1];
   if(match&&webUrl){clearTimeout(timer);ok(match[1]);}
  });
 });
 const cliAttempts=session=>{
  const cli=JSON.parse(execFileSync(exe,['--port',port,'--workspace',workspace,'usage',session,'--limits','--timing','--diagnostics','--json'],
    {env,encoding:'utf8',timeout:10000}));
  assert.equal(cli.turns.length,1);
  return cli.turns[0].requests;
 };
 const api=async(path,body)=>{
  const res=await fetch('http://127.0.0.1:'+port+'/v1/'+path,{method:body?'POST':'GET',body:JSON.stringify(body),
   signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});
  assert.ok(res.ok,path+' '+res.status);
  return res.json();
 };
 if(source){
  const profiles=await api('provider/profiles');
  const profile=profiles.profiles.find(p=>p.id===profiles.active);
  assert.equal(profile?.provider,'cantorserve','Use the primary database with an active CantorServe profile');
  const {id:session}=await api('sessions',{title:'Live recovery after a read'});
  let id;
  if(mode==='--edge'){
   const {chromium}=createRequire(import.meta.url)('playwright-core');
   edge=await chromium.launch({channel:'msedge',headless:true,args:['--use-mock-keychain']});
   page=await edge.newPage({viewport:{width:1500,height:950}});
   await page.goto(webUrl);
   await page.locator('#prompt').waitFor();
   await page.locator('.session-row[data-session-id="'+session+'"] .conversation-link').click();
   await page.waitForFunction(s=>document.querySelector('#sessions').value===s&&!document.querySelector('#send').disabled,session);
   assert.equal(await page.locator('#access-mode-trigger').innerText(),'Default');
   const prompt=page.locator('#prompt');
   assert.equal(await prompt.inputValue(),'');
   await prompt.fill('Review CMakeLists.txt. What languages does the project declare, and is the C++ standard required? Cite the relevant CMake lines. Read only, no edits or commands.');
   const accepted=page.waitForResponse(r=>new URL(r.url()).pathname==='/v1/runs'&&r.request().method()==='POST');
   await page.locator('#send').click();
   const response=await accepted;
   assert.ok(response.ok());
   id=(await response.json()).id;
   console.log('Edge',edge.version(),'session',session);
  }else{
   ({id}=await api('runs',{session_id:session,provider_profile_id:profile.id,
    expected_provider_revision:profiles.revision,model_id:profile.model,
    prompt:'Read lines 13 through 20 of CMakeLists.txt. What languages does the project declare, and is the C++ standard required? Cite the relevant CMake lines. Do not edit files or run commands.'}));
  }
  assert.match(id,/^[0-9a-f]{32}$/);
  console.log('Live CantorServe',profile.model,id);
  let state;
  for(let n=0;n<1240;n++){
   state=(await api('runs/'+id)).state;
   if(['completed','failed','cancelled'].includes(state))break;
   if(n%60===0)console.log(new Date().toISOString(),state);
   await delay(500);
  }
  const sql=query=>execFileSync('sqlite3',['-readonly',db,query],{encoding:'utf8'}).trim();
  console.log(state,sql("SELECT kind,count(*) FROM events WHERE run_id='"+id+"' AND kind IN ('budget.model_call.started','agent.read_answer_retry','tool.completed','tool.started','model.usage') GROUP BY kind"));
  assert.equal(state,'completed');
  assert.ok(JSON.stringify(await api('sessions/'+session+'/usage')).includes('read_answer_timeout'));
  assert.equal(sql("SELECT count(*) FROM events WHERE run_id='"+id+"' AND kind='tool.started'"),'1');
  assert.match(session,/^[0-9a-f]{32}$/);
  const answer=sql("SELECT json_extract(payload,'$.content') FROM messages WHERE session_id='"+session+"' AND role='assistant' ORDER BY seq DESC LIMIT 1");
  assert.ok(/CXX/.test(answer)&&/CMAKE_CXX_STANDARD_REQUIRED/.test(answer)&&/ON/.test(answer));
  if(page){
   assert.match(answer,/\bC\b/);
   const {checkEdgeUsage}=await import('../../Tools/check-edge-usage.mjs');
   const before=sql("SELECT count(*) FROM runs WHERE session_id='"+session+"'");
   assert.equal(before,'1');
   const attempts=cliAttempts(session);
   assert.equal(attempts.length,2);
   assert.equal(attempts[0].retry_reason,'read_answer_timeout');
   assert.equal(attempts[0].received_output,false);
   assert.equal(attempts[1].status,'completed');
   assert.ok(attempts[0].input==null&&attempts[0].output==null&&attempts[0].cache==null);
   await page.reload();
   await page.waitForFunction(run=>document.querySelector('#runs').value===run&&document.querySelector('#status').innerText==='completed',id);
   assert.ok((await page.locator('.message-body').last().innerText()).includes('CMAKE_CXX_STANDARD_REQUIRED'));
   const totals=await checkEdgeUsage(page,db,session);
   console.log('Edge journal check',totals);
   assert.equal(totals.Retries,1);
   assert.equal(totals.Requests,2);
   assert.equal(totals.Input,'≥'+attempts[1].input.toLocaleString('en-US'));
   assert.equal(totals.Output,'≥'+attempts[1].output.toLocaleString('en-US'));
   assert.equal(totals.modelMs,attempts[0].ms+attempts[1].ms);
   const detail=page.locator('#inspector-metrics details.turn-usage');
   assert.equal(sql("SELECT count(*) FROM runs WHERE session_id='"+session+"'"),before);
   assert.equal(sql("SELECT count(*) FROM events WHERE run_id='"+id+"' AND kind='tool.completed'"),'1');
   assert.match(await detail.innerText(),/No output after file read · Retried with tools disabled/);
   assert.equal(sql("SELECT count(*) FROM events WHERE run_id='"+id+"' AND kind='budget.model_call.started'"),'2');
  }
  console.log('Answer references CXX and CMAKE_CXX_STANDARD_REQUIRED ON.');
 }else{
 await api('provider/profiles',{id:'local',route_id:'openai.compatible',model:'recover',api_key:fresh(),activate:true,expected_revision:0});
 const binding={provider_profile_id:'local',expected_provider_revision:1};
 for(const direct of [false,true])for(const model of ['recover','partial','twice','action']){
  const {id:session}=await api('sessions',{title:model});
  if(model!=='recover')await api('sessions/'+session+'/model',{...binding,model_id:model,expected_revision:0});
  const {id}=await api('runs',{session_id:session,...binding,model_id:model,
   prompt:direct?'Review CMakeLists.txt. What project does this declare? Read only, no edits or commands.':
    'From the CMake file we just inspected, list the project languages and tell me whether the C++ standard is required. Do not edit files or run commands.'});
  assert.match(id,/^[0-9a-f]{32}$/);
  let state;
  for(let n=0;n<200;n++){
   state=(await api('runs/'+id)).state;
   if(['completed','failed','cancelled'].includes(state))break;
   await delay(40);
  }
  const rows=JSON.parse(execFileSync('sqlite3',['-readonly','-json',db,"SELECT kind FROM events WHERE run_id='"+id+"' ORDER BY seq"]));
  const count=kind=>rows.filter(row=>row.kind===kind).length;
  console.log(direct?'direct':'proposed',model,state,count('budget.model_call.started'),'calls',count('tool.started'),'tools',count('agent.read_answer_retry'),'retries');
  assert.equal(state,model==='recover'?'completed':'failed');
  assert.equal(count('tool.started'),1);
  assert.equal(count('tool.completed'),1);
  assert.equal(count('agent.read_answer_retry'),model==='partial'?0:1);
  assert.equal(count('budget.model_call.started'),(direct?1:2)+(model==='partial'?0:1));
  assert.equal(rows.findIndex(row=>row.kind==='tool.completed')<
    rows.findIndex(row=>row.kind==='budget.model_call.started'),direct);
  assert.equal(count('budget.model_call.finished'),count('budget.model_call.started'));
  const attempts=cliAttempts(session);
  assert.equal(attempts.length,count('budget.model_call.started'));
  const retry=attempts.filter(r=>r.retry_reason==='read_answer_timeout');
  assert.equal(retry.length,model==='partial'?0:1);
  if(retry.length){
   assert.equal(retry[0].status,'retried');
   assert.equal(retry[0].received_output,false);
   assert.equal(retry[0].failure,'provider_timeout');
   assert.equal(retry[0].timeout_kind,'deadline');
   assert.ok(retry[0].input==null&&retry[0].output==null&&retry[0].cache==null);
   assert.ok(JSON.stringify(await api('sessions/'+session+'/usage')).includes('read_answer_timeout'));
  }
 }
 }
}finally{
 if(edge)await edge.close().catch(()=>{});
 if(server.exitCode===null&&server.signalCode===null)server.kill();
 await done;
 for(const suffix of ['','-shm','-wal','-journal','.key','.backend-lock'])await rm(db+suffix,{force:true});
}

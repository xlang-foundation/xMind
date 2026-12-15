// Local POSIX integration test. Only the explicit crash modes launch a bounded test server.
// All state is disposable. No user credentials, provider calls or existing databases.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {createConnection,createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {join} from 'node:path';
import {realpathSync,unlinkSync,writeFileSync} from 'node:fs';

const [exe,root,assets,project,...flags]=process.argv.slice(2);
assert.ok(flags.every(flag=>['--hold','--executing','--completed','--model','--disabled'].includes(flag)));
const disabled=flags.includes('--disabled');
const model=flags.includes('--model');
const completed=flags.includes('--completed'),running=flags.includes('--executing');
assert.ok([completed,running,model,disabled].filter(Boolean).length<=1);
const [program,pkg,ui,workspace]=[exe,root,assets,project].map(p=>realpathSync(p));
const db=join(process.cwd(),'restart-'+randomUUID()+'.sqlite');
const secret=()=>randomBytes(32).toString('hex');
const probe=createServer();
probe.listen(0,'127.0.0.1');await once(probe,'listening');
const target=probe.address().port;
let server,closed,port,env;
async function boot(){
 env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.cwd(),LANG:'en_US.UTF-8',
   XMIND_AUTH_TOKEN:secret(),XMIND_CREDENTIAL_KEY_FILE:db+'.key'};
 server=spawn(program,['serve','--db',db,'--modules',join(pkg,'modules'),'--stdlib',join(pkg,'stdlib'),
  '--workspace',workspace,'--web-assets',ui,'--web-module-dir',join(pkg,'web'),'--web-packages',join(pkg,'packages'),
  '--port','0','--web-port','0',...(disabled?[]:['--web-commands','approved']),
  '--web-provider-base',model?'https://127.0.0.1:'+target+'/v1':'https://fixture.invalid/v1'],
  {env,stdio:['ignore','pipe','pipe']});
 closed=once(server,'close');server.stderr.resume();
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Server startup timeout')),15000);
  let text='';
  server.stdout.on('data',chunk=>{
   text+=chunk;
   const api=text.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
   const web=text.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/);
   if(api&&web){port=api[1];clearTimeout(timer);resolve(web[1]);}
  });
  closed.then(()=>{clearTimeout(timer);reject(Error('Server exited'));});
 });
 return url;
}
function call(args,expected=0,input,extra={}){
 const child=spawnSync(program,['--port',port,...args],{env:{...env,...extra},encoding:'utf8',
   input:input?JSON.stringify(input):'',timeout:15000});
 assert.ifError(child.error);
 assert.ok(!child.stdout.includes(env.XMIND_AUTH_TOKEN));
 assert.equal(child.status,expected,args[0]+' exit '+child.status);
 const output=child.stdout.trim();
 if(!output)return [];
 return args.includes('--jsonl')?output.split('\n').map(line=>JSON.parse(line)):[JSON.parse(output)];
}
const single=(...args)=>call(args)[0];
async function assertOffline(){
 const socket=createConnection({host:'127.0.0.1',port:target,timeout:2000});
 try{
  await new Promise((resolve,reject)=>{
   socket.once('connect',()=>reject(Error('Unexpected listener on the proposed port')));
   socket.once('timeout',()=>reject(Error('Port probe timed out')));
   socket.once('error',error=>error.code==='ECONNREFUSED'?resolve():reject(error));
  });
 }finally{socket.destroy();}
}
async function crashService(session_id){
 // Keep the root probe open for the in-flight case. The independent probe
 // proves which process is listening without requiring any workspace writes.
 const marker=randomUUID();
 const code="setTimeout(()=>process.exit(0),10000);require('node:http').createServer((q,r)=>{"+
  "if(q.url==='/probe')r.end('"+marker+":'+process.pid);"+(completed?"else r.end('ready');":"")+
  "}).listen("+target+",'127.0.0.1')";
 const prompt='/server start '+target+' / node -e '+JSON.stringify(code);
 const submit=(expected)=>call(['exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'],expected,
   {request_id:randomUUID(),session_id,prompt,workspace_revision:1});
 const inspect=async()=>{
  const reply=await fetch('http://127.0.0.1:'+target+'/probe',{redirect:'error',signal:AbortSignal.timeout(1000)});
  const value=await reply.text();
  assert.match(value,new RegExp('^'+marker+':[0-9]+$'));return value;
 };
 const {run_id,kind,payload:{operation_id}}=submit(4).at(-1);
 assert.equal(kind,'operation.awaiting_approval');
 const review=single('review',run_id,operation_id,'--json');
 const plan=JSON.parse(review.arguments_json);
 assert.deepEqual(plan.arguments,['-e',code]);assert.equal(plan.workdir,workspace);
 assert.equal(plan.executable,realpathSync(process.execPath));
 assert.equal(plan.server_url,'http://127.0.0.1:'+target+'/');
 call(['decide',run_id,operation_id,'--stdin','--json'],0,{review_id:review.review_id,decision:'allow'});
 let identity;
 for(let attempt=0;attempt<60;attempt++){
  try{identity=await inspect();break;}catch(e){if(e.cause?.code!=='ECONNREFUSED')throw e;}
  await delay(50);
 }
 assert.ok(identity);
 if(completed)call(['watch',run_id,'--after','0','--jsonl']);
 const prior=single('status',run_id,'--json').state;
 assert.equal(prior,completed?'completed':'running');
 assert.equal(single('operation',operation_id).state,'executing');
 console.log('Killing test backend with turn',prior,run_id,'service',operation_id);
 server.kill('SIGKILL');await closed;
 const url=await boot();
 const op=single('operation',operation_id);
 console.log('Recovered operation',op.state);
 assert.equal(op.state,'uncertain');
 assert.equal(JSON.parse(op.result_json).reason,'server_restart');
 assert.equal(single('status',run_id,'--json').state,completed?'completed':'failed');
 const history=single('events',run_id);
 const kinds=history.map(event=>event.kind);
 for(const kind of ['operation.executing','operation.uncertain',completed?'run.completed':'run.failed'])
  assert.equal(kinds.filter(value=>value===kind).length,1,kind);
 assert.equal(kinds.indexOf('operation.uncertain')>kinds.indexOf(completed?'run.completed':'run.failed'),completed);
 const replay=call(['watch',run_id,'--after','0','--jsonl'],completed?0:1);
 assert.equal(replay.at(-1).kind,completed?'run.completed':'run.failed');
 assert.deepEqual(call(['review',run_id,operation_id,'--json'],1),[]);
 assert.equal(await inspect(),identity);
 const duplicate=submit(1);
 assert.equal(duplicate.at(-1).kind,'run.failed');
 assert.deepEqual(single('operations',duplicate.at(-1).run_id),[]);
 assert.equal(await inspect(),identity);
 console.log('Original listener survived. Retry on occupied port failed before dispatch.');
 if(flags.includes('--hold')){
  console.log(url);await once(process.stdin,'data');process.stdin.pause();
 }
 for(let i=0;i<120;i++){
  try{await assertOffline();break;}catch{await delay(100);}
 }
 await assertOffline();
 server.kill('SIGTERM');await closed;await boot();
 assert.equal(single('operation',operation_id).state,'uncertain');
 assert.equal(single('operations',run_id).length,1);
 assert.deepEqual(single('events',run_id),history);
 console.log('Bounded listener exited. Second recovery retained one uncertain command.');
}
async function crashModel(session_id){
 // Pause at the TLS ClientHello. No trust overrides, HTTP request or inference.
 const sockets=new Set();
 let hello=false;
 probe.on('connection',socket=>{
  sockets.add(socket);
  socket.on('error',()=>socket.destroy());
  socket.once('data',data=>{hello=data[0]===22;});
 });
 const request_id=randomUUID();
 const child=spawn(program,['--port',port,'exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'],
   {env,stdio:['pipe','pipe','ignore']});
 const exited=once(child,'close');
 let output='';
 child.stdout.on('data',b=>output+=b);
 child.stdin.end(JSON.stringify({request_id,session_id,prompt:'Explain the purpose of this project.',workspace_revision:1}));
 try{
  for(let n=0;n<200&&!hello&&child.exitCode===null;n++)await delay(50);
  const [run]=single('runs',session_id);
  assert.ok(run,'model turn was not admitted');
  const before=single('events',run.id);
  console.log('Before interruption',before.map(e=>e.kind));
  assert.ok(hello,'expected a pending TLS handshake');
  assert.equal(run.state,'running');
  const started=before.find(e=>e.kind==='budget.model_call.started');
  assert.ok(started?.data.attempt_id);
  server.kill('SIGKILL');await closed;
  const [exit]=await exited;
  assert.notEqual(exit,0);
  const frames=output.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  assert.ok(frames.length&&frames.every(e=>e.run_id===run.id&&e.request_id===request_id));
  const cursor=frames.at(-1).seq;
  const url=await boot();
  const watch=after=>call(['watch',run.id,'--after',String(after),'--jsonl'],1);
  const tail=watch(cursor),all=single('events',run.id);
  console.log('After restart',tail.map(e=>e.kind),'journal',all.slice(-2).map(e=>e.kind));
  assert.deepEqual(all.slice(0,before.length),before);
  assert.equal(all.at(-1).kind,'run.failed');
  assert.equal(all.at(-1).data.reason,'server_restart');
  const interrupted=all.filter(e=>e.kind==='budget.model_call.interrupted');
  assert.equal(interrupted.length,1);
  assert.equal(interrupted[0].data.attempt_id,started.data.attempt_id);
  assert.equal(interrupted[0].data.was_started,true);
  // The journal can be ahead of the last complete frame on stdout.
  assert.deepEqual(tail.slice(-2).map(e=>e.kind),['progress','run.failed']);
  assert.deepEqual(tail.slice(-2).map(e=>e.payload),[{}, {state:'failed'}]);
  const diagnostic=call(['watch',run.id,'--after',String(cursor),'--jsonl','--diagnostics'],1);
  assert.deepEqual(diagnostic.map(e=>e.seq),tail.map(e=>e.seq));
  const durable=({observed_ms,...record})=>{
    assert.ok(Number.isSafeInteger(observed_ms)&&observed_ms>0);
    return record;
  };
  assert.deepEqual(diagnostic.slice(0,-2).map(durable),tail.slice(0,-2).map(durable));
  assert.deepEqual(diagnostic.slice(-2).map(e=>e.kind),['budget.model_call.interrupted','run.failed']);
  assert.deepEqual(diagnostic.slice(-2).map(e=>e.payload),[
    {attempt_id:started.data.attempt_id,was_started:true,reason:'server_restart'},
    {state:'failed',reason:'server_restart'}
  ]);
  assert.deepEqual([...frames,...tail].map(e=>e.seq),all.map(e=>e.seq));
  assert.deepEqual(watch(0).map(durable),[...frames,...tail].map(durable));
  assert.deepEqual(watch(all.at(-1).seq),[]);
  assert.deepEqual(single('operations',run.id),[]);
  assert.equal(single('status',run.id,'--json').state,'failed');
  const response=await fetch('http://127.0.0.1:'+port+'/v1/sessions/'+session_id+'/messages',{
    headers:{Authorization:'Bearer '+env.XMIND_AUTH_TOKEN},signal:AbortSignal.timeout(5000)});
  assert.equal(response.status,200);
  const {turn_metrics}=await response.json();
  assert.equal(turn_metrics.length,1);
  assert.equal(turn_metrics[0].requests.length,1);
  const request=turn_metrics[0].requests[0];
  assert.equal(request.status,'interrupted');
  for(const field of ['input','output','cache','total','ttft'])assert.ok(!Object.hasOwn(request,field));
  assert.equal(sockets.size,1);
  if(flags.includes('--hold')){
   console.log(url);await once(process.stdin,'data');process.stdin.pause();
   console.log('Additional connections during UI inspection:',sockets.size-1);
  }
  const observed=sockets.size;
  server.kill('SIGTERM');await closed;await boot();
  assert.deepEqual(single('events',run.id),all);
  assert.deepEqual(single('runs',session_id).map(r=>r.id),[run.id]);
  assert.equal(sockets.size,observed);
  console.log('One interrupted request, no new attempt or tool operation after restart.');
 }finally{
  for(const socket of sockets)socket.destroy();
  if(child.exitCode===null&&child.signalCode===null)child.kill();
  await exited;
 }
}
async function crashApproval(session_id){
 const request_id=randomUUID();
 const prompt='/server start '+target+' / node node_modules/serve/build/main.js cinema -l tcp://127.0.0.1:'+target+' --no-clipboard';
 const first=call(['exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'],4,
   {request_id,session_id,prompt,workspace_revision:1});
 const {seq,kind,run_id,payload:{operation_id}}=first.at(-1);
 assert.equal(kind,'operation.awaiting_approval');
 const review=['review',run_id,operation_id,'--json'];
 const {review_id}=single(...review);
 assert.match(review_id,/^[0-9a-f]{64}$/);
 console.log('Pending',run_id,operation_id,seq);
 const oldToken=env.XMIND_AUTH_TOKEN;
 await assertOffline();
 server.kill('SIGKILL');await closed;
 const url=await boot();
 assert.deepEqual(call(['capabilities','--json'],3,undefined,{XMIND_AUTH_TOKEN:oldToken}),[]);
 const watch=after=>call(['--workspace',workspace,'watch',run_id,'--after',String(after),'--jsonl','--stop-on-input'],1);
 const events=watch(seq);
 console.log('Restart',events.map(e=>e.kind));
 assert.equal(events.at(-1).kind,'run.failed');
 assert.equal(events.filter(e=>e.kind==='operation.cancelled'&&e.payload.operation_id===operation_id).length,1);
 assert.deepEqual(call(review,1),[]);
 assert.deepEqual(call(['decide',run_id,operation_id,'--stdin','--json'],1,{review_id,decision:'allow'}),[]);
 assert.equal(single('status',run_id,'--json').state,'failed');
 const operations=single('operations',run_id);
 assert.deepEqual(operations.map(o=>[o.id,o.state]),[[operation_id,'cancelled']]);
 const all=watch(0);
 assert.ok(all.every(e=>e.request_id===request_id&&e.session_id===session_id&&e.run_id===run_id));
 assert.deepEqual(all.map(e=>e.seq),[...first,...events].map(e=>e.seq));
 assert.equal(all.filter(e=>e.kind==='run.queued').length,1);
 assert.equal(all.some(e=>['operation.ready','operation.executing','operation.succeeded'].includes(e.kind)),false);
 assert.deepEqual(watch(events.at(-1).seq),[]);
 await assertOffline();
 console.log('Stale review rejected. Single admission, cancelled operation and no execution.');
 if(flags.includes('--hold')){
  console.log(url);
  await once(process.stdin,'data');process.stdin.pause();
 }
 // A new explicit turn with identical arguments cannot inherit the old review.
 const fresh=call(['exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'],4,
   {request_id:randomUUID(),session_id,prompt,workspace_revision:1}).at(-1);
 assert.equal(fresh.kind,'operation.awaiting_approval');
 assert.notEqual(fresh.run_id,run_id);
 assert.notEqual(fresh.payload.operation_id,operation_id);
 const ids=[fresh.run_id,fresh.payload.operation_id];
 const now=single('review',...ids,'--json');
 assert.notEqual(now.review_id,review_id);
 const decide=['decide',...ids,'--stdin','--json'];
 assert.deepEqual(call(decide,1,{review_id,decision:'allow'}),[]);
 assert.equal(single('operation',ids[1]).state,'awaiting_approval');
 assert.equal(call(decide,0,{review_id:now.review_id,decision:'deny'})[0].state,'denied');
 const result=call(['watch',ids[0],'--after',String(fresh.seq),'--jsonl'],130);
 assert.equal(result.at(-1).kind,'run.cancelled');
 assert.equal(single('operation',ids[1]).state,'denied');
 await assertOffline();
 console.log('Old token rejected. Same-session retry required a new review and respected denial.');
}
writeFileSync(db+'.key',randomBytes(64),{flag:'wx',mode:0o600});
try{
 await boot();
 const caps=single('capabilities','--json');
 assert.equal(caps.features.dev_servers===true,!disabled);
 call(['save-profile','fixture','openai.compatible','fixture-model','0','FIXTURE_KEY','--activate'],0,undefined,{FIXTURE_KEY:secret()});
 const {id:session_id}=single('create-session',model?'Interrupted model request':'Interrupted approval');
 if(disabled){
  for(const prompt of ['/server status '+target,'  /server\tstop '+target,'/SERVER start '+target+' / node private.js']){
   const rows=call(['exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'],1,
    {request_id:randomUUID(),session_id,prompt,workspace_revision:1});
   assert.equal(rows.at(-1).kind,'run.failed');
   assert.ok(!rows.some(r=>/^(budget\.model_call|model\.|operation\.|tool\.)/.test(r.kind)));
   assert.ok(!JSON.stringify(rows).includes('private.js'));
  }
  console.log('Disabled server commands stayed local with no inference or operation.');
 }else if(model)await crashModel(session_id);
 else{
  await new Promise(resolve=>probe.close(resolve));
  if(running||completed)await crashService(session_id);
  else await crashApproval(session_id);
 }
}finally{
 if(probe.listening)probe.close();
 if(server){server.kill('SIGTERM');await closed;}
 for(const suffix of ['','-shm','-wal','.key','.backend-lock']){
  try{unlinkSync(db+suffix);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
}

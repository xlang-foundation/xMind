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
assert.ok(flags.every(flag=>['--hold','--executing','--completed'].includes(flag)));
const completed=flags.includes('--completed'),running=flags.includes('--executing');
assert.ok(!(completed&&running));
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
  '--port','0','--web-port','0','--web-commands','approved','--web-provider-base','https://fixture.invalid/v1'],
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
 single('capabilities','--json');
 call(['save-profile','fixture','openai.compatible','fixture-model','0','FIXTURE_KEY','--activate'],0,undefined,{FIXTURE_KEY:secret()});
 const {id:session_id}=single('create-session','Interrupted approval');
 await new Promise(resolve=>probe.close(resolve));
 if(running||completed)await crashService(session_id);
 else await crashApproval(session_id);
}finally{
 if(probe.listening)probe.close();
 if(server){server.kill('SIGTERM');await closed;}
 for(const suffix of ['','-shm','-wal','.key','.backend-lock']){
  try{unlinkSync(db+suffix);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
}

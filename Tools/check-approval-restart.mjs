// Local POSIX integration test. The developer server command must never execute.
// All state is disposable. No user credentials, provider calls or existing databases.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {createConnection,createServer} from 'node:net';
import {join} from 'node:path';
import {realpathSync,unlinkSync,writeFileSync} from 'node:fs';

const [exe,root,assets,project,hold]=process.argv.slice(2);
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
writeFileSync(db+'.key',randomBytes(64),{flag:'wx',mode:0o600});
try{
 await boot();
 single('capabilities','--json');
 call(['save-profile','fixture','openai.compatible','fixture-model','0','FIXTURE_KEY','--activate'],0,undefined,{FIXTURE_KEY:secret()});
 const {id:session_id}=single('create-session','Interrupted approval');
 const request_id=randomUUID();
 const prompt='/server start '+target+' / node node_modules/serve/build/main.js cinema -l tcp://127.0.0.1:'+target+' --no-clipboard';
 await new Promise(resolve=>probe.close(resolve));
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
 if(hold==='--hold'){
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
}finally{
 if(probe.listening)probe.close();
 if(server){server.kill('SIGTERM');await closed;}
 for(const suffix of ['','-shm','-wal','.key','.backend-lock']){
  try{unlinkSync(db+suffix);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
}

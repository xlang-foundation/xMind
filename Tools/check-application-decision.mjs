// Local Vue fixture only. Requires an idle Default session and free loopback port 5174.
// node Tools/check-application-decision.mjs PROGRAM PORT SESSION WORKSPACE AJV
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {createRequire} from 'node:module';
import {get} from 'node:http';

const [program,port,session_id,workspace,ajv]=process.argv.slice(2);
const Ajv=createRequire(import.meta.url)(ajv);
const valid=new Ajv({strict:false}).compile(JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url))));
const root=realpathSync(workspace),dir=statSync(root,{bigint:true});
const workspace_id='posix-local-file-v1:'+dir.dev+':'+dir.ino;
const url='http://127.0.0.1:5174/';
const args=['node_modules/serve/build/main.js','cinema','-l','tcp://127.0.0.1:5174','--no-clipboard'];
const prompt='/server start 5174 / node '+args.join(' ');
function invoke(argv,expected,input){
 const {status,stdout,stderr,error}=spawnSync(program,['--port',port,...argv],
   {input:input?JSON.stringify(input):'',timeout:30000,encoding:'utf8'});
 assert.ifError(error);
 assert.equal(status,expected,argv[0]+' unexpected exit '+status);
 assert.ok(!(stdout+stderr).includes(process.env.XMIND_AUTH_TOKEN));
 if(expected===1){assert.equal(stdout,'');return;}
 return stdout.trim().split('\n').map(line=>JSON.parse(line));
}
const exec=(prompt,code)=>invoke(['exec','--workspace',root,'--stdin','--jsonl','--protocol','1'],code,
 {request_id:randomBytes(16).toString('hex'),session_id,prompt,workspace_revision:1});
const [caps]=invoke(['capabilities','--json'],0);
assert.ok(caps.json_commands.includes('review')&&caps.json_commands.includes('decide'));
// Each check opens a new socket, including the check after service shutdown.
// Only a refused connection establishes that the listener is gone.
function online(){
 return new Promise((resolve,reject)=>{
   const req=get(url,{agent:false,timeout:2500},res=>{
     const chunks=[];
     res.on('data',chunk=>chunks.push(chunk));
     res.on('error',reject);
     res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks)}));
   });
   req.on('timeout',()=>req.destroy(Error('Probe timeout')));
   req.on('error',error=>error.code==='ECONNREFUSED'?resolve(null):reject(error));
 });
}
for(const decision of ['deny','allow']){
 assert.ok(!await online());
 const records=exec(prompt,4);
 const {run_id,seq,kind,payload:{operation_id}}=records.at(-1);
 console.log({decision,run_id,operation_id});
 assert.ok(records.every(row=>valid(row)&&row.session_id===session_id&&row.run_id===run_id));
 assert.equal(kind,'operation.awaiting_approval');
 assert.ok(!await online());
 const inspect=['review',run_id,operation_id,'--json'];
 const [review]=invoke(inspect,0);
 assert.ok(review.workspace_id===workspace_id&&review.workspace_revision===1&&review.session_id===session_id&&
  review.tool==='run_process'&&review.expires_unix_ms>Date.now());
 const plan=JSON.parse(review.arguments_json);
 assert.ok(plan.server_action==='start'&&plan.server_url===url&&plan.workspace_id===workspace_id&&
  plan.target_workspace_id===workspace_id&&plan.workdir===root&&plan.executable===realpathSync(process.execPath)&&
  plan.profile_id==='development-server'&&plan.persistent===true&&plan.background===true);
 assert.deepEqual(plan.arguments,args);
 assert.deepEqual(plan.environment,[]);
 const submit=['decide',run_id,operation_id,'--stdin','--json'];
 const input={review_id:review.review_id,decision};
 invoke(['decide','foreign',operation_id,'--stdin','--json'],1,input);
 invoke(submit,1,{decision,review_id:'0'.repeat(64)});
 assert.deepEqual(invoke(inspect,0),[review]);
 assert.ok(!await online());
 const [receipt]=invoke(submit,0,input);
 assert.equal(receipt.state,decision==='deny'?'denied':'ready');
 invoke(submit,1,input);
 invoke(inspect,1);
 const tail=invoke(['watch',run_id,'--after',String(seq),'--jsonl'],decision==='deny'?130:0);
 assert.ok(tail.every(row=>valid(row)&&row.run_id===run_id&&row.seq>seq));
 assert.equal(tail.filter(row=>row.kind==='operation.'+receipt.state).length,1);
 assert.equal(tail.filter(row=>row.kind==='operation.executing').length,decision==='deny'?0:1);
 assert.equal(tail.at(-1).kind,decision==='deny'?'run.cancelled':'run.completed');
 console.log({state:receipt.state,outcome:tail.at(-1).kind});

 if(decision==='deny'){assert.ok(!await online());continue;}
 try{
   const page=await online();
   assert.equal(page?.status,200);
   assert.ok(page.body.equals(readFileSync(root+'/cinema/index.html')));
   console.log('HTTP 200, exact cinema HTML');
 }finally{
   assert.equal(exec('/server stop 5174',0).at(-1).kind,'run.completed');
 }
 assert.ok(!await online());
}
console.log('Reviewed both proposals. Stale, foreign and repeated decisions rejected. Site verified and stopped.');

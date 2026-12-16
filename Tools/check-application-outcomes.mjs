// Independent test oracle only. Production callers use the CLI without database access.
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {applicationStore} from './application-store-v1.mjs';
import assert from 'node:assert/strict';

const [program,port,workspace,database,completed]=process.argv.slice(2);
assert.ok(program && workspace && database && /^\d+$/.test(port) && completed && process.env.XMIND_AUTH_TOKEN,
 'Expected PROGRAM PORT WORKSPACE DATABASE COMPLETED_RUN and XMIND_AUTH_TOKEN');
const db=new DatabaseSync(database,{readOnly:true});
const call=(...args)=>{
 const res=spawnSync(program,['--port',port,'--workspace',workspace,...args,'--json'],{encoding:'utf8',timeout:12000});
 assert.equal(res.status,0);return JSON.parse(res.stdout);
};
const caps=call('capabilities');assert.ok(caps.json_commands.includes('outcomes'));
const recent=db.prepare("select distinct r.id,r.session_id,r.state from runs r join operations o on o.run_id=r.id where r.state='failed' or r.id=?").all(completed);
const counts=()=>db.prepare("select (select count(*) from runs) as runs,(select count(*) from operations) as operations,(select count(*) from events) as events").get(),before=counts();
assert.ok(recent.some(r=>r.id===completed && r.state==='completed'));
assert.ok(recent.some(r=>r.state==='failed'));
const require=createRequire(new URL('../extensions/vscode/package.json',import.meta.url));
const Ajv=require('ajv');
const validate=new Ajv({strict:false}).compile(require('../../doc/watch-v1.schema.json'));
const hostDb=new DatabaseSync(':memory:');
const open=()=>applicationStore(hostDb,{backend:'local',caller:'test',workspace,validate});
const connection={program,port:Number(port),token:process.env.XMIND_AUTH_TOKEN,stopOnInput:false};
let files=0,commands=0,recovered=0;
for(const run of recent){
 const result=call("outcomes",run.id);
 if(run.id.startsWith('app_')){
  // Get the original request identity from public history, never exec.
  const watch=spawnSync(program,['--port',port,'--workspace',workspace,'watch',run.id,'--after','0','--jsonl'],
   {encoding:'utf8',timeout:12000,maxBuffer:16777216});
  assert.equal(watch.status,run.state==='completed'?0:1);
  const first=JSON.parse(watch.stdout.split('\n',1)[0]);
  assert.ok(validate(first));
  const {request_id}=first;
  open().reserve({request_id,session_id:run.session_id,prompt:'Replay only'},{diagnostics:true,toolReceipts:true});
  await assert.rejects(open().outcomes(connection,request_id),/No terminal checkpoint/);
  const saved=await open().resume(connection,request_id);
  assert.equal(saved.terminal,'run.'+run.state);
  const usage=open().usage(request_id);
  assert.deepEqual(await open().outcomes(connection,request_id),result);
  assert.deepEqual(open().usage(request_id),usage);
  assert.deepEqual(open().state(request_id).checkpoint,saved.checkpoint);
  ++recovered;
 }
 const ops=db.prepare("select id,tool,state,result from operations where run_id=?").all(run.id);
 assert.equal(result.state,run.state);assert.equal(result.session_id,run.session_id);assert.equal(result.run_id,run.id);
 assert.equal(result.operations.length,ops.length);
 assert.equal(new Set(result.operations.map(o=>o.operation_id)).size,ops.length);
 for(const row of result.operations){
  const op=ops.find(o=>o.id===row.operation_id);assert.equal(row.tool,op.tool);assert.equal(row.state,op.state);
  if(op.state==='succeeded'&&['create_file','replace_file','patch_file'].includes(op.tool)){
   assert.equal(row.change?.path,JSON.parse(op.result).path);++files;
  }
  if(op.tool==='run_process'&&['failed','succeeded'].includes(op.state)){
   const {exit_code,termination,elapsed_ms}=JSON.parse(op.result);
   assert.deepEqual(row.process,{exit_code,termination,elapsed_ms});++commands;
  }
 }

}
hostDb.close();
assert.ok(files && commands && recovered);
assert.deepEqual(counts(),before);
console.log({checkedRuns:recent.length,recovered,files,commands,before});
db.close();

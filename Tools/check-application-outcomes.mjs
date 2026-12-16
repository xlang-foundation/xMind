// Independent test oracle only. Production callers use the CLI without database access.
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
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
let files=0,commands=0;
for(const run of recent){
 const result=call("outcomes",run.id);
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
assert.ok(files && commands);
assert.deepEqual(counts(),before);
console.log({checkedRuns:recent.length,files,commands,before});
db.close();

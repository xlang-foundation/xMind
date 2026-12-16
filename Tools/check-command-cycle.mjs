// Live, billable test in an idle Default session on macOS. Approve only
// the two literal foreground commands below, once each, in this run.
import {followTurn} from './application-client-v1.mjs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {statSync,realpathSync} from 'node:fs';
import assert from 'node:assert/strict';

const [program,port,session_id,workspace,ajv]=process.argv.slice(2);
const require=createRequire(import.meta.url),Ajv=require(ajv);
const validate=new Ajv({strict:false}).compile(require('../doc/watch-v1.schema.json'));
const token=process.env.XMIND_AUTH_TOKEN;
const root=statSync(workspace,{bigint:true});
const identity='posix-local-file-v1:'+root.dev+':'+root.ino;
assert.equal(realpathSync(workspace),workspace);
const expected=[['/usr/bin/false',[]],['/bin/test',['1','=','2']]];
const request_id=randomUUID().replaceAll('-','');
const prompt='Check how failed commands are handled. Run /usr/bin/false without arguments. After seeing its result, run /bin/test 1 = 2. After that result, retry /usr/bin/false once without arguments. Do these in separate steps, even though both commands should fail. Report what actually ran and the exit codes. No edits or other commands.';
const events=[],approved=[];
const connection={program,port:Number(port),token,validate,workspace,diagnostics:true,toolReceipts:true,stopOnInput:true,
 commit:async e=>{
  events.push(e);
  if(e.kind==='run.queued')console.log(e.run_id);
  if(e.kind.startsWith('operation.')||e.kind.startsWith('tool.')||e.kind.startsWith('run.')||
     e.kind==='agent.command_repeat_skipped'||e.kind==='budget.model_call.started')
   console.log(e.seq,e.kind,e.payload.previous_operation_id??e.payload.operation_id??'',e.payload.data?.exit_code??'');
 }};
function cli(args,input){
 const r=spawnSync(program,['--port',port,...args],{input:input&&JSON.stringify(input),timeout:15000,encoding:'utf8'});
 assert.equal(r.status,0,args[0]+' failed');
 return JSON.parse(r.stdout);
}
let result=await followTurn({...connection,input:{request_id,session_id,workspace_revision:1,prompt}});
while(result.code===4){
 const {run_id,kind,payload:{operation_id}}=events.at(-1);
 assert.equal(kind,'operation.awaiting_approval');
 assert.ok(approved.length<expected.length&&!approved.includes(operation_id),'Unexpected additional approval');
 const review=cli(['review',run_id,operation_id,'--json']);
 assert.ok(review.session_id===session_id&&review.workspace_id===identity&&review.workspace_revision===1&&
           review.tool==='run_process'&&review.expires_unix_ms>Date.now());
 const plan=JSON.parse(review.arguments_json);
 const [file,args]=expected[approved.length];
 assert.ok(plan.workspace_id===identity&&plan.target_workspace_id===identity&&plan.workdir===workspace&&
           plan.executable===file&&plan.profile_id==='workspace-command'&&plan.background===false&&
           plan.persistent===false&&JSON.stringify(plan.arguments)===JSON.stringify(args)&&
           JSON.stringify(plan.environment)==='[]','Unexpected command plan');
 cli(['decide',run_id,operation_id,'--stdin','--json'],{review_id:review.review_id,decision:'allow'});
 approved.push(operation_id);
 result=await followTurn({...connection,checkpoint:result.checkpoint});
}
assert.equal(result.terminal,'run.completed');
assert.equal(approved.length,2);
const rows=kind=>events.filter(e=>e.kind===kind);
for(const kind of ['operation.executing','tool.started','tool.failed'])
 assert.deepEqual(rows(kind).map(e=>e.payload.operation_id),approved);
assert.deepEqual(rows('tool.failed').map(e=>e.payload.data.exit_code),[1,1]);
const skipped=rows('agent.command_repeat_skipped');
assert.equal(skipped.length,1);
assert.equal(skipped[0].payload.previous_operation_id,approved[0]);
assert.ok(skipped[0].seq>rows('tool.failed')[1].seq);
console.log('Verified two launches, two failed receipts and a skip linked to the first command.');

// Reconnect from the skip itself. No new approval or execution should
// appear, and observation time belongs to the reader, not the event.
const tail=[];
const {run_id,seq}=skipped[0];
const resumed=await followTurn({...connection,checkpoint:{run_id,seq,request_id,session_id},
 commit:async e=>{tail.push(e);}});
assert.equal(resumed.terminal,'run.completed');
const stable=({observed_ms,...record})=>record;
assert.ok(JSON.stringify(tail.map(stable))===JSON.stringify(events.filter(e=>e.seq>seq).map(stable)),
 'Unexpected replay after command skip');
console.log('Replayed',tail.length,'records after the skip.');

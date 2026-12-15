// Billable only in start mode. Use the existing trusted cinema benchmark.
// Review the proposed file in the UI. This caller never approves an action.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,openSync,writeFileSync,fsyncSync,closeSync,realpathSync,lstatSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {followTurn} from './application-client-v1.mjs';

const [mode,program,api,workspace,session_id,ajv,journal]=process.argv.slice(2);
const token=process.env.XMIND_AUTH_TOKEN,port=Number(api);
assert.ok(token&&['start','recover'].includes(mode)&&journal);
assert.equal(realpathSync(workspace),workspace);
const Ajv=createRequire(import.meta.url)(ajv);
const validate=new Ajv({strict:false}).compile(JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url))));
const source=join(workspace,'cinema/名字 filter.mjs'),target=join(workspace,'cinema/filter.test.mjs');
assert.equal(realpathSync(source),source);
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const baseline=hash(source);
assert.equal(baseline,'80f2b930f58b312c93c06616676d75ec3694924905bdf8a2cb686709969528cb');
if(mode==='start'){
 assert.equal(lstatSync(target,{throwIfNoEntry:false}),undefined);
 const capabilities=spawnSync(program,['--port',api,'capabilities','--json'],{encoding:'utf8',timeout:10000});
 assert.equal(capabilities.status,0);
 const {jsonl_commands,schema_version}=JSON.parse(capabilities.stdout);
 assert.ok(schema_version===1&&['exec','watch'].every(c=>jsonl_commands.includes(c)));
 const input={request_id:randomUUID(),session_id,workspace_revision:1,
  prompt:'Add a small Node test suite in cinema/filter.test.mjs for the existing matchesName export in cinema/名字 filter.mjs. Use node:test and strict assertions. Cover mixed case, padded queries, a blank query, a missing substring and a null name. Only create the test file. I will run the tests.'};
 const fd=openSync(journal,'wx',0o600);
 try{writeFileSync(fd,JSON.stringify({input,workspace,baseline}));fsyncSync(fd);}finally{closeSync(fd);}
 const child=spawn(program,['--port',api,'exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'],
  {stdio:['pipe','pipe','ignore'],timeout:45000});
 const ended=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
 let discarded=false;
 child.stdout.once('data',()=>{discarded=true;child.kill();});
 child.stdin.on('error',()=>{});
 child.stdin.end(JSON.stringify(input));
 await ended;
 assert.ok(discarded,'No response observed. Recover from the journal before any other submission.');
 console.log('Dropped first CLI output before parsing or saving a run ID',input.request_id);
}else{
 const saved=JSON.parse(readFileSync(journal,'utf8'));
 assert.ok(saved.workspace===workspace&&saved.baseline===baseline&&saved.input.session_id===session_id);
 const recover={session_id,request_id:saved.input.request_id};
 const counts=new Map();
 const result=await followTurn({program,port,workspace,token,validate,recover,signal:AbortSignal.timeout(600000),
  commit:(record,checkpoint)=>{
   counts.set(record.kind,(counts.get(record.kind)??0)+1);
   if(['run.queued','operation.awaiting_approval','tool.completed','run.completed','run.failed'].includes(record.kind))
    console.log(record.kind,checkpoint.run_id,record.seq);
  }});
 console.log(result,Object.fromEntries(counts));
 assert.equal(result.terminal,'run.completed');
 for(const kind of ['run.queued','run.completed','operation.awaiting_approval','operation.ready',
  'operation.executing','operation.succeeded'])assert.equal(counts.get(kind),1,kind);
 assert.equal(hash(source),baseline);
 assert.equal(realpathSync(target),target);assert.ok(lstatSync(target).isFile());
 console.log('Generated file SHA-256',hash(target));
}

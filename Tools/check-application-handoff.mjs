// Live benchmark. Only start submits work. Use a private journal outside the workspace.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {openSync,writeFileSync,fsyncSync,closeSync,readFileSync,realpathSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {followTurn} from './application-client-v1.mjs';

const [mode,program,api,workspace,session_id,ajv,journal]=process.argv.slice(2);
assert.ok(['start','recover','pending','finish'].includes(mode));
const Ajv=createRequire(import.meta.url)(ajv);
const validate=new Ajv({strict:false}).compile(JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url))));
const options={program,port:Number(api),workspace,token:process.env.XMIND_AUTH_TOKEN,validate,
 stopOnInput:true,signal:AbortSignal.timeout(mode==='pending'?15000:300000)};
const file=join(workspace,'cinema/filter.invalid.test.mjs');
const source=join(workspace,'cinema/名字 filter.mjs');
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
assert.equal(realpathSync(source),source);
assert.equal(hash(source),'80f2b930f58b312c93c06616676d75ec3694924905bdf8a2cb686709969528cb');
const absent=()=>assert.equal(lstatSync(file,{throwIfNoEntry:false}),undefined);
function save(path,obj){
 const fd=openSync(path,'wx',0o600);
 try{writeFileSync(fd,JSON.stringify(obj));fsyncSync(fd);}finally{closeSync(fd);}
}
if(mode==='start'){
 absent();
 const input={session_id,request_id:randomUUID(),workspace_revision:1,
  prompt:'Add a small Node regression test file cinema/filter.invalid.test.mjs for matchesName in cinema/名字 filter.mjs. Use node:test and strict assertions to check that a null query, a numeric query and an undefined query each return false for Ada. Only create that file. I will run the tests.'};
 save(journal,{input,workspace});
 const result=await followTurn({...options,input,commit:()=>{}});
 console.log('Submission',result);
 assert.equal(result.code,4);absent();
}else{
 const saved=JSON.parse(readFileSync(journal));
 assert.equal(saved.workspace,workspace);assert.equal(saved.input.session_id,session_id);
 const recover={session_id,request_id:saved.input.request_id};
 const events=[];
 const commit=event=>events.push(event);
 const path=journal+'.cursor';
 if(mode==='recover'){
  absent();
  const result=await followTurn({...options,recover,commit});
  console.log('Recovered',result,events.at(-1)?.kind,events.at(-1)?.payload.operation_id);
  assert.equal(result.code,4);assert.equal(events.at(-1).kind,'operation.awaiting_approval');
  save(path,{checkpoint:result.checkpoint,operation_id:events.at(-1).payload.operation_id});absent();
 }else{
  const {checkpoint,operation_id}=JSON.parse(readFileSync(path));
  assert.equal(checkpoint.request_id,recover.request_id);assert.equal(checkpoint.session_id,session_id);
  const result=await followTurn({...options,checkpoint,commit});
  console.log(mode,result,events.map(e=>e.kind));
  if(mode==='pending'){
   assert.equal(result.code,4);assert.deepEqual(result.checkpoint,checkpoint);assert.equal(events.length,0);absent();
  }else{
   assert.equal(result.terminal,'run.completed');
   const replay=[];
   const again=await followTurn({...options,recover,commit:event=>replay.push(event)});
   assert.deepEqual(again.checkpoint,result.checkpoint);
   assert.deepEqual(replay.filter(e=>e.seq>checkpoint.seq).map(e=>e.seq),events.map(e=>e.seq));
   for(const kind of ['run.queued','operation.awaiting_approval','operation.ready','operation.executing','operation.succeeded','run.completed']){
    const rows=replay.filter(e=>e.kind===kind);
    assert.equal(rows.length,1,kind);
    if(kind.startsWith('operation.'))assert.equal(rows[0].payload.operation_id,operation_id);
   }
   assert.equal(realpathSync(file),file);
   console.log('Verified single operation',operation_id,'records',replay.length,'SHA-256',hash(file));
  }
 }
}

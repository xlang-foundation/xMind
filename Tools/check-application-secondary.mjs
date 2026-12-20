// Live Mac benchmark. Only start may submit. Use a new private journal
// outside the registered project and review any edit in the actual UI.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {closeSync,fsyncSync,openSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join,resolve,sep} from 'node:path';
import {followTurn,readTurnOutcomes} from './application-client-v1.mjs';
const [mode,program,api,workspace,session_id,journal,scenario='lookups']=process.argv.slice(2);
assert.ok(['start','recover','finish'].includes(mode));
assert.ok(['lookups','marker'].includes(scenario));
assert.equal(workspace,realpathSync(workspace));
assert.equal(resolve(journal),journal);
const parent=realpathSync(dirname(journal));
assert.ok(parent!==workspace&&!parent.startsWith(workspace+sep));
const require=createRequire(import.meta.url);
const Ajv=require('../extensions/vscode/node_modules/ajv');
const validate=new Ajv({strict:false}).compile(require('../doc/watch-v1.schema.json'));
const options={program,port:Number(api),workspace,token:process.env.XMIND_AUTH_TOKEN,validate,
  stopOnInput:mode!=='finish',signal:AbortSignal.timeout(600000)};
const path='tests/cpp/native_path_tests.cpp',file=join(workspace,path);
assert.equal(realpathSync(file),file);
const hash=()=>createHash('sha256').update(readFileSync(file)).digest('hex');
const before=scenario==='marker'?'fef2ddc60d019b43359945d6ced2c5d787b9697a29f277bbe17749e220114154':
  'e45986d83618c425694d17b69129eaf362ff84ab276adc032e7c3e43c0296b98';
function save(name,value){
  const fd=openSync(name,'wx',0o600);
  try{writeFileSync(fd,JSON.stringify(value));fsyncSync(fd);}finally{closeSync(fd);}
}
const events=[];
const commit=event=>events.push(event);
if(mode==='start'){
  assert.equal(hash(),before);
  const input={session_id,request_id:randomUUID(),workspace_revision:1,
    prompt:scenario==='marker'?
      'Edit only tests/cpp/native_path_tests.cpp to print missing-keys-recovery-passed on its own line immediately after the callable succeeds following both missing key lookups. Preserve every existing check. Do not run commands. Make one edit and stop.':
      'Extend tests/cpp/native_path_tests.cpp with a regression check for two consecutive missing dictionary keys. Check that both lookups are invalid and that the existing callable still returns zero afterward. Keep all existing tests. Edit only this file, without running any commands.'};
  save(journal,{input,workspace,scenario});
  // Deliberately discard the admission receipt. Recovery must use the journal alone.
  const submitted=await followTurn({...options,input,commit:()=>{}});
  console.log('Submission exited',submitted.code);
  assert.equal(submitted.code,4);
  assert.equal(hash(),before);
}else{
  const saved=JSON.parse(readFileSync(journal));
  assert.equal(saved.workspace,workspace);
  assert.equal(saved.scenario??'lookups',scenario);
  assert.equal(saved.input.session_id,session_id);
  const recover={session_id,request_id:saved.input.request_id};
  if(mode==='recover'){
    const result=await followTurn({...options,recover,commit});
    assert.equal(result.code,4);
    assert.equal(events.at(-1).kind,'operation.awaiting_approval');
    assert.equal(hash(),before);
    const operation_id=events.at(-1).payload.operation_id;
    assert.ok(operation_id);
    save(journal+'.pending',{checkpoint:result.checkpoint,operation_id});
    console.log('Pending',result.checkpoint.run_id,result.checkpoint.seq,operation_id);
  }else{
    const {checkpoint,operation_id}=JSON.parse(readFileSync(journal+'.pending'));
    assert.equal(checkpoint.request_id,recover.request_id);
    assert.equal(checkpoint.session_id,session_id);
    const result=await followTurn({...options,checkpoint,commit});
    assert.equal(result.terminal,'run.completed');
    const replay=[];
    const again=await followTurn({...options,recover,commit:e=>replay.push(e)});
    assert.deepEqual(again.checkpoint,result.checkpoint);
    assert.deepEqual(replay.filter(e=>e.seq>checkpoint.seq).map(e=>e.seq),events.map(e=>e.seq));
    for(const kind of ['run.queued','operation.awaiting_approval','operation.ready','operation.executing','operation.succeeded','run.completed']){
      const rows=replay.filter(e=>e.kind===kind);
      assert.equal(rows.length,1,kind);
      if(kind.startsWith('operation.'))assert.equal(rows[0].payload.operation_id,operation_id);
    }
    const {operations}=await readTurnOutcomes({...options,checkpoint,terminal:result.terminal});
    assert.equal(operations.length,1);
    assert.equal(operations[0].operation_id,operation_id);
    assert.equal(operations[0].change.path,path);
    assert.notEqual(hash(),before);
    console.log('Verified edit',operation_id,replay.length,'events',hash());
  }
}

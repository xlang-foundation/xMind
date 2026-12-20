import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {closeSync,openSync,unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {ledger} from './check-edge-usage.mjs';

// Synthetic events only. Run in the existing validation directory or guest.
function audit({failure={reason:'provider_http_error',status:503},statuses=[503],
                gap=false,state='failed',receipt=false,missingFirst=false}={}){
  const file='usage-'+randomUUID()+'.sqlite';
  closeSync(openSync(file,'wx',0o600));
  const db=new DatabaseSync(file);
  try{
    db.exec(`CREATE TABLE runs(id,state,session_id);
      CREATE TABLE run_status_clock(run_id,updated_ms);
      CREATE TABLE events(seq INTEGER PRIMARY KEY,run_id,kind,payload);
      INSERT INTO run_status_clock VALUES('r',500);`);
    db.prepare("INSERT INTO runs VALUES('r',?,'s')").run(state);
    const insert=db.prepare("INSERT INTO events(run_id,kind,payload) VALUES('r',?,?)");
    const emit=(kind,data={})=>insert.run(kind,JSON.stringify(data));
    emit('run.running',{started_ms:100});
    emit('budget.model_call.started',{attempt_id:'one',at_ms:101});
    emit('model.http_response',{status:200});
    if(!missingFirst)emit('model.usage',{prompt_tokens:10,completion_tokens:3,prompt_tokens_details:{cached_tokens:0}});
    emit('budget.model_call.finished',{attempt_id:'one',at_ms:201,first_token_ms:4});
    emit('budget.model_call.started',{attempt_id:'two',at_ms:210});
    for(const status of statuses)emit('model.http_response',{status});
    if(receipt)emit('model.usage',{prompt_tokens:12,completion_tokens:1});
    emit('budget.model_call.finished',{attempt_id:'two',at_ms:490});
    if(gap)emit('tool.started');
    emit('run.'+state,failure);
    return ledger(file,'s')[0].calls;
  }finally{db.close();unlinkSync(file)}
}
const stream={reason:'provider_protocol_error',protocol_error_code:'chat_stream_error'};
test('HTTP failure keeps a reported zero separate from missing usage',()=>{
  assert.deepEqual(audit(),[
    {input:10,output:3,cache:0,ms:100,first:4,labels:[]},
    {input:null,output:null,cache:null,ms:280,first:null,labels:['Failed','Provider HTTP error','HTTP 503']}
  ]);
});
test('stream failure keeps a real receipt when available',()=>{
  for(const receipt of [false,true]){
    const calls=audit({failure:stream,statuses:[200],receipt});
    assert.deepEqual(calls[1],{input:receipt?12:null,output:receipt?1:null,cache:null,
      ms:280,first:null,labels:['Failed','Provider stream error']});
  }
});
test('missing usage requires evidence from the same terminal attempt',()=>{
  for(const options of [{statuses:[]},{statuses:[503,503]},{statuses:[429]},
      {failure:{reason:'provider_http_error',status:200},statuses:[200]},
      {failure:stream},{failure:{...stream,protocol_error_code:'private'},statuses:[200]},
      {gap:true},{state:'completed'},{missingFirst:true},{failure:{reason:'provider_timeout'},gap:true}])
    assert.throws(()=>audit(options),assert.AssertionError);
  assert.deepEqual(audit({failure:{reason:'provider_timeout'},statuses:[]})[1].labels,['Failed','Provider timeout']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {closeSync,openSync,unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {ledger} from './check-edge-usage.mjs';

// Synthetic events only. Run in the existing validation directory or guest.
function audit({failure={reason:'provider_http_error',status:503},statuses=[503],interrupt,
                gap=false,state='failed',receipt=false,missingFirst=false,local}={}){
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
    if(local)emit('run.queued');
    emit('run.running',{started_ms:100});
    if(local){
      for(const kind of local)emit(kind);
      emit('conversation.assistant');emit('run.completed');
      return ledger(file,'s')[0].calls;
    }
    emit('budget.model_call.started',{attempt_id:'one',at_ms:101});
    emit('model.http_response',{status:200});
    if(!missingFirst)emit('model.usage',{prompt_tokens:10,completion_tokens:3,prompt_tokens_details:{cached_tokens:0}});
    emit('budget.model_call.finished',{attempt_id:'one',at_ms:201,first_token_ms:4});
    emit('budget.model_call.started',{attempt_id:'two',at_ms:210});
    for(const status of statuses)emit('model.http_response',{status});
    if(receipt)emit('model.usage',{prompt_tokens:12,completion_tokens:1});
    if(interrupt)emit('budget.model_call.interrupted',interrupt);
    else emit('budget.model_call.finished',{attempt_id:'two',at_ms:490});
    if(gap)emit('tool.started');
    emit('run.'+state,failure);
    return ledger(file,'s')[0].calls;
  }finally{db.close();unlinkSync(file)}
}
test('local clarification can load repository guidance once without any model calls',()=>{
  const guidance='agent.repository_instructions';
  for(const local of [[],[guidance]])assert.deepEqual(audit({state:'completed',local}),[]);
  for(const local of [[guidance,guidance],[guidance,'tool.started'],['model.http_response']])
    assert.throws(()=>audit({state:'completed',local}),assert.AssertionError);
});
const stream={reason:'provider_protocol_error',protocol_error_code:'chat_stream_error'};
test('restart never charges backend downtime to an interrupted request',()=>{
  const failure={reason:'server_restart'};
  const interrupt={...failure,attempt_id:'two',was_started:true};
  const options={failure,interrupt,statuses:[200]};
  const calls=audit(options);
  assert.equal(calls[0].ms,100);
  assert.deepEqual(calls[1],{input:null,output:null,cache:null,ms:null,first:null,labels:['Interrupted']});
  assert.equal(audit({...options,receipt:true})[1].input,12);
  for(const change of [{attempt_id:'one'},{was_started:false},{was_started:1},{reason:'unknown'}])
    assert.throws(()=>audit({...options,interrupt:{...interrupt,...change}}),assert.AssertionError);
  for(const change of [{gap:true},{failure:stream},{state:'completed'}])
    assert.throws(()=>audit({...options,...change}),assert.AssertionError);
});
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
test('local server receipts bind the approval and port to one activity',()=>{
  const file='server-'+randomUUID()+'.sqlite';
  closeSync(openSync(file,'wx',0o600));
  const db=new DatabaseSync(file);
  try{
    db.exec(`CREATE TABLE runs(id,state,session_id);
      CREATE TABLE run_status_clock(run_id,updated_ms);
      CREATE TABLE events(seq INTEGER PRIMARY KEY,run_id,kind,payload);
      CREATE TABLE operations(run_id,id,tool,state);
      INSERT INTO runs VALUES('r','completed','s');
      INSERT INTO run_status_clock VALUES('r',500);
      INSERT INTO operations VALUES('r','a','run_process','succeeded');`);
    const insert=db.prepare("INSERT INTO events(run_id,kind,payload) VALUES('r',?,?)");
    const emit=(kind,data={})=>insert.run(kind,JSON.stringify(data));
    const tool={name:'dev_server',activity_id:'a',operation_id:'a',arguments:{action:'start',port:5179}};
    emit('run.queued');emit('run.running',{started_ms:100});emit('tool.started',tool);
    for(const kind of ['awaiting_approval','ready','executing'])emit('operation.'+kind,{operation_id:'a'});
    emit('tool.completed',tool);emit('conversation.assistant');emit('run.completed');
    emit('operation.succeeded',{operation_id:'a'});
    const check=()=>ledger(file,'s');
    assert.deepEqual(check(),[{state:'completed',elapsed:400,retries:0,calls:[]}]);
    db.exec("CREATE TEMP TABLE original AS SELECT * FROM events");
    for(const sql of [
      "DELETE FROM events WHERE kind='operation.awaiting_approval'",
      "UPDATE operations SET state='failed'",
      "UPDATE events SET payload=json_set(payload,'$.operation_id','b') WHERE kind='operation.ready'",
      "UPDATE events SET payload=json_set(payload,'$.arguments.port',5180) WHERE kind='tool.completed'"]){
      db.exec(sql);
      assert.throws(check,assert.AssertionError);
      db.exec("UPDATE operations SET state='succeeded'; DELETE FROM events; INSERT INTO events SELECT * FROM original");
    }
    db.exec(`DELETE FROM operations; DELETE FROM events WHERE seq>2;
      UPDATE runs SET state='failed'`);
    tool.arguments.action='status';
    emit('tool.started',tool);emit('tool.failed',tool);emit('run.failed',{reason:'no_server_in_session',port:5179});
    assert.deepEqual(check(),[{state:'failed',elapsed:400,retries:0,calls:[]}]);
    emit('model.http_response',{status:503});
    assert.throws(check,assert.AssertionError);
  }finally{db.close();unlinkSync(file)}
});

test('transport failure belongs only to the adjacent last attempt, even without headers',()=>{
  const failure={reason:'provider_transport_error'};
  for(const statuses of [[],[200]])for(const receipt of [false,true]){
    const [first,last]=audit({failure,statuses,receipt});
    assert.deepEqual(first.labels,[]);
    assert.deepEqual(last.labels,['Failed','Provider connection failed']);
    assert.equal(last.input,receipt?12:null);
  }
  for(const change of [{state:'completed'},{gap:true},{missingFirst:true}])
    assert.throws(()=>audit({failure,statuses:[],...change}),assert.AssertionError);
});

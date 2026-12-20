// Read-only journal proof for the cleared Send, Queue and explicit Stop.
import {ledger} from './check-edge-usage.mjs';
import {DatabaseSync} from 'node:sqlite';
import {realpathSync,readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [file,session,workspace]=process.argv.slice(2);
assert.ok(file&&session);
const root=workspace?realpathSync(workspace):'/tmp/vue-benchmark';
const args=['node_modules/serve/build/main.js','--no-clipboard','--no-port-switching','-l','tcp://127.0.0.1:5179','packages/shared'];
const prompts=['/server start 5179 /package.json node '+args.join(' '),
  'Check only the root tsconfig.json. What is the TypeScript target? No edits or commands.',
  '/server stop 5179'];
const retry=!workspace&&existsSync('/check-restored-usage.mjs');
if(retry)prompts.splice(2,0,prompts[1]);
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const runs=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid');
  assert.deepEqual(runs.map(r=>r.state),['completed','failed',...(retry?['completed']:[]),'completed']);
  const messages=rows("SELECT json_extract(payload,'$.content') text FROM messages WHERE session_id=? AND role='user' ORDER BY seq");
  assert.equal(messages.length,prompts.length);
  messages.forEach((msg,i)=>assert.ok(msg.text===prompts[i],'unexpected prompt '+i));
  const queue=rows('SELECT run_id,content,state FROM session_inbox WHERE session_id=?');
  assert.equal(queue.length,1);
  assert.equal(queue[0].run_id,runs[1].id);
  assert.ok(queue[0].content===prompts[1]&&queue[0].state==='claimed');
  const scope=' WHERE run_id IN (SELECT id FROM runs WHERE session_id=?)';
  const ops=rows('SELECT * FROM operations'+scope);
  assert.equal(ops.length,1);
  const [op]=ops,input=JSON.parse(op.arguments),result=JSON.parse(op.result);
  assert.ok(op.run_id===runs[0].id&&op.tool==='run_process'&&op.state==='succeeded');
  assert.equal(input.workdir,root);
  assert.equal(input.executable,workspace?realpathSync(process.execPath):'/usr/bin/node');
  assert.deepEqual(input.arguments,args);
  assert.equal(result.process_tree_retired,true);
  const events=rows('SELECT seq,kind,run_id,payload FROM events'+scope+' ORDER BY seq');
  const get=kind=>events.filter(e=>e.kind===kind);
  assert.deepEqual(events.filter(e=>e.kind.startsWith('run.')).map(e=>[e.run_id,e.kind]),
    runs.flatMap(r=>['run.queued','run.running','run.'+r.state].map(k=>[r.id,k])));
  const lifecycle=events.filter(e=>e.kind.startsWith('operation.'));
  assert.deepEqual(lifecycle.map(e=>e.kind),['operation.awaiting_approval','operation.ready','operation.executing','operation.succeeded']);
  for(const e of lifecycle)assert.ok(e.run_id===op.run_id&&JSON.parse(e.payload).operation_id===op.id);
  assert.ok(lifecycle.at(-1).seq>get('run.running').at(-1).seq&&lifecycle.at(-1).seq<get('run.completed').at(-1).seq);
  for(const kind of ['tool.started','tool.completed']){
    const tools=get(kind);
    assert.deepEqual(tools.map(e=>e.run_id),runs.map(r=>r.id));
    const [start,...rest]=tools.map(e=>JSON.parse(e.payload));
    const stop=rest.pop();
    assert.equal(start.activity_id,op.id);
    for(const [tool,action] of [[start,'start'],[stop,'stop']]){
      assert.equal(tool.name,'dev_server');
      assert.deepEqual(tool.arguments,{action,port:5179});
    }
    for(const read of rest){
      assert.equal(read.name,'read_file');
      assert.equal(read.arguments.path,'tsconfig.json');
      if(kind==='tool.completed')assert.equal(read.data.content_sha256,createHash('sha256').update(readFileSync(root+'/tsconfig.json')).digest('hex'));
    }
  }
  for(const kind of ['budget.model_call.started','model.http_response','budget.model_call.finished'])
    assert.deepEqual(get(kind).map(e=>e.run_id),runs.slice(1,-1).map(r=>r.id),kind);
  const [header]=get('model.http_response');
  assert.ok(get('budget.model_call.started')[0].seq<header.seq&&
    header.seq<get('budget.model_call.finished')[0].seq);
  const receipt=JSON.parse(header.payload);
  assert.equal(receipt.status,503);
  if(!workspace)assert.deepEqual(Object.keys(receipt),['status'],'Guest peer never supplies a request ID');
  const failure=JSON.parse(get('run.failed')[0].payload);
  assert.equal(failure.reason,'provider_http_error');
  assert.equal(failure.status,503);
  const turns=ledger(file,session);
  assert.deepEqual(turns.map(t=>t.calls.length),retry?[0,1,1,0]:[0,1,0]);
  const [call]=turns[1].calls;
  assert.deepEqual(call.labels,['Failed','Provider HTTP error','HTTP 503']);
  assert.deepEqual([call.input,call.output,call.cache,call.first],[null,null,null,null]);
  assert.equal(turns[1].retries,0);
  if(retry){
    const [ok]=turns[2].calls;
    assert.deepEqual([ok.input,ok.output,ok.cache,turns[2].retries],[135,5,80,0]);
    const replies=get('conversation.assistant').filter(e=>e.run_id===runs[2].id);
    assert.equal(replies.length,1);
    const target=JSON.parse(readFileSync(root+'/tsconfig.json','utf8')).compilerOptions.target;
    assert.ok(JSON.parse(replies[0].payload).content.includes(target));
    assert.equal(JSON.parse(get('model.http_response')[1].payload).status,200);
    console.log('Verified manual resubmission, source answer and separate token counts');
  }
  console.log('One approved launch, one claimed follow-up, one 503, one stop and process retirement verified');
}finally{db.close();}

// Read-only check after a dropped Send and Queue response in the Edge fixture.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {ledger} from './check-edge-usage.mjs';
const [file,session,workspace]=process.argv.slice(2);
assert.ok(file&&session);
const prompts=[
  'Run node --check scripts/build.js once and report the exit code. Do not edit files.',
  'Did the syntax check pass? Answer from the previous result in one sentence. Do not use tools or run anything again.'
];
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const runs=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid');
  assert.deepEqual(runs.map(r=>r.state),['completed','completed']);
  const messages=rows("SELECT json_extract(payload,'$.content') content FROM messages WHERE role='user' AND session_id=? ORDER BY seq");
  assert.equal(messages.length,2);
  messages.forEach((m,i)=>assert.ok(m.content===prompts[i],'unexpected prompt '+i));
  const inbox=rows('SELECT id,run_id,content,state FROM session_inbox WHERE session_id=?');
  assert.equal(inbox.length,1);
  const [queued]=inbox;
  assert.equal(queued.run_id,runs[1].id);
  assert.ok(queued.content===prompts[1]&&queued.state==='claimed');
  const events=rows('SELECT run_id,kind,payload FROM events WHERE run_id IN (SELECT id FROM runs WHERE session_id=?) ORDER BY seq');
  assert.deepEqual(events.filter(e=>e.kind.startsWith('run.')).map(e=>[e.run_id,e.kind]),
    runs.flatMap(r=>['run.queued','run.running','run.completed'].map(k=>[r.id,k])));
  const ops=rows('SELECT * FROM operations WHERE run_id IN (SELECT id FROM runs WHERE session_id=?)');
  assert.equal(ops.length,1);
  const [op]=ops;
  assert.equal(op.run_id,runs[0].id);
  assert.equal(op.tool,'run_process');
  assert.equal(op.state,'succeeded');
  const input=JSON.parse(op.arguments),result=JSON.parse(op.result);
  assert.equal(input.executable,workspace ? realpathSync(process.execPath) : '/usr/bin/node');
  assert.deepEqual(input.arguments,['--check','scripts/build.js']);
  assert.equal(input.workdir,workspace ? realpathSync(workspace) : '/tmp/vue-benchmark');
  assert.equal(result.exit_code,0);
  assert.equal(result.process_tree_retired,true);
  assert.equal(result.output_artifact.state,'complete');
  assert.deepEqual(events.filter(e=>e.kind.startsWith('operation.')).map(e=>e.kind),
    ['operation.awaiting_approval','operation.ready','operation.executing','operation.succeeded']);
  for(const kind of ['tool.started','tool.completed']){
    const tools=events.filter(e=>e.kind===kind);
    assert.equal(tools.length,1);
    assert.equal(tools[0].run_id,runs[0].id);
    assert.equal(JSON.parse(tools[0].payload).operation_id,op.id);
  }
  console.log(JSON.stringify({session,run:runs[0].id,inbox:queued.id,followup:runs[1].id,operation:op.id}));
}finally{db.close()}
const turns=ledger(file,session);
assert.equal(turns.length,2);
for(const [index,turn] of turns.entries()){
  assert.ok(turn.calls.length>0);
  console.log('VUE USAGE '+(index+1)+' '+JSON.stringify(turn));
}

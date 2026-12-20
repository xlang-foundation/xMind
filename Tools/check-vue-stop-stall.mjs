// Audit a stalled real provider connection cancelled while a follow-up waits.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ledger} from './check-edge-usage.mjs';

const [file,session,workspace]=process.argv.slice(2);
const prompts=[
  'Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.',
  'Check the root tsconfig.json instead for moduleResolution. Quote that setting in one sentence. No edits or commands.'
];
const source=readFileSync(join(workspace,'tsconfig.json'));
const digest=createHash('sha256').update(source).digest('hex');
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const runs=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid');
  assert.deepEqual(runs.map(r=>r.state),['cancelled','completed']);
  const [first,last]=runs;
  const messages=rows("SELECT json_extract(payload,'$.content') content FROM messages WHERE session_id=? AND role='user' ORDER BY seq");
  assert.equal(messages.length,2);
  messages.forEach((row,i)=>assert.ok(row.content===prompts[i]));
  const inbox=rows('SELECT id,run_id,state,content,created_ms FROM session_inbox WHERE session_id=?');
  assert.equal(inbox.length,1);
  const [queued]=inbox;
  assert.ok(queued.state==='claimed'&&queued.run_id===last.id&&queued.content===prompts[1]);
  const events=rows('SELECT run_id,kind,payload FROM events WHERE run_id IN (SELECT id FROM runs WHERE session_id=?) ORDER BY seq');
  const of=k=>events.filter(e=>e.kind===k);
  const data=e=>JSON.parse(e.payload);
  assert.deepEqual(events.filter(e=>e.kind.startsWith('run.')).map(e=>[e.run_id,e.kind]),
    runs.flatMap(r=>['queued','running',r.state].map(k=>[r.id,'run.'+k])));
  const end=db.prepare('SELECT updated_ms FROM run_status_clock WHERE run_id=?').get(first.id).updated_ms;
  const starts=of('run.running').map(e=>data(e).started_ms);
  assert.ok(starts[0]<=queued.created_ms&&queued.created_ms<end&&end<=starts[1]);
  assert.equal(rows('SELECT id FROM operations WHERE run_id IN (SELECT id FROM runs WHERE session_id=?)').length,0);
  const reads=of('tool.started'),results=of('tool.completed');
  assert.equal(reads.filter(e=>e.run_id===first.id).length,1);
  assert.equal(results.length,reads.length);
  for(const [i,e] of reads.entries()){
    assert.equal(data(e).name,'read_file');
    assert.equal(data(e).arguments.path,'tsconfig.json');
    assert.equal(results[i].run_id,e.run_id);
    assert.equal(data(results[i]).activity_id,data(e).activity_id);
    assert.equal(data(results[i]).data.content_sha256,digest);
  }
  const stalled=events.slice(events.indexOf(results[0])+1,events.indexOf(of('run.cancelled')[0]));
  assert.deepEqual(stalled.filter(e=>e.kind==='model.http_response').map(e=>data(e).status),[200]);
  assert.equal(stalled.filter(e=>e.kind==='budget.model_call.started').length,1);
  assert.ok(!stalled.some(e=>['model.text','model.usage','agent.read_answer_retry'].includes(e.kind)));
  const answers=of('conversation.assistant');
  assert.deepEqual(answers.map(e=>e.run_id),[last.id]);
  assert.ok(data(answers[0]).content.includes(JSON.parse(source).compilerOptions.moduleResolution));
  const turns=ledger(file,session);
  assert.equal(turns[0].retries,0);
  const lost=turns[0].calls.at(-1);
  assert.deepEqual([lost.input,lost.output,lost.cache,lost.first],[null,null,null,null]);
  assert.ok(lost.ms<60000);
  assert.ok(turns[1].calls.some(c=>c.input>0&&c.output>0));
  console.log('VUE STOP-STALL',JSON.stringify({session,runs,queued:queued.id,reads:reads.length,digest,turns}));
}finally{db.close()}

// Read-only grading of the Edge stop/reload/queue exercise in a fresh session.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ledger} from './check-edge-usage.mjs';

const [file,session,workspace,mode,...extra]=process.argv.slice(2);
assert.ok(!extra.length&&(!mode||mode==='--restart'));
assert.ok(file&&session&&workspace,'Expected database, session ID and Vue workspace');
const prompts=[
  'Review the Vue TypeScript configuration and explain how the project checks types. Do not edit files or run commands.',
  'Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.',
  'Change the focus to module resolution. What is the exact moduleResolution value in that same file? Answer in one sentence, with no edits or commands.'
];
if(mode)prompts.push('In the same root tsconfig.json, which directory receives compiler output, and is strict mode enabled? Quote the two settings. Do not change files or run commands.');
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const runs=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid');
  assert.deepEqual(runs.map(r=>r.state),prompts.map((_,i)=>i?'completed':'cancelled'));
  const events=rows(`SELECT run_id,kind,payload FROM events
    WHERE run_id IN (SELECT id FROM runs WHERE session_id=?) ORDER BY seq`);
  const ofKind=k=>events.filter(e=>e.kind===k);
  const data=e=>JSON.parse(e.payload);
  assert.deepEqual(events.filter(e=>e.kind.startsWith('run.')).map(e=>[e.run_id,e.kind]),
    runs.flatMap(r=>['queued','running',r.state].map(k=>[r.id,'run.'+k])));
  const users=rows("SELECT payload FROM messages WHERE session_id=? AND role='user' ORDER BY seq");
  assert.equal(users.length,prompts.length);
  users.forEach((u,i)=>assert.ok(data(u).content===prompts[i],'Unexpected prompt '+(i+1)));
  const inbox=rows('SELECT run_id,state,created_ms,content FROM session_inbox WHERE session_id=?');
  assert.equal(inbox.length,1);
  const [queued]=inbox;
  assert.equal(queued.state,'claimed');
  assert.equal(queued.run_id,runs[2].id);
  assert.ok(queued.content===prompts[2]);
  const starts=ofKind('run.running').map(e=>data(e).started_ms);
  const secondEnd=db.prepare('SELECT updated_ms FROM run_status_clock WHERE run_id=?').get(runs[1].id);
  assert.ok(starts[1]<=queued.created_ms&&queued.created_ms<secondEnd.updated_ms&&secondEnd.updated_ms<=starts[2]);
  assert.equal(rows('SELECT id FROM operations WHERE run_id IN (SELECT id FROM runs WHERE session_id=?)').length,0);
  const reads=ofKind('tool.started');
  assert.ok(reads.some(e=>e.run_id===runs[1].id));
  for(const e of reads){
    assert.equal(data(e).name,'read_file');
    assert.equal(data(e).arguments.path,'tsconfig.json');
  }
  const source=readFileSync(join(workspace,'tsconfig.json'));
  const digest=createHash('sha256').update(source).digest('hex');
  const finished=ofKind('tool.completed');
  assert.equal(finished.length,reads.length);
  for(const [i,e] of finished.entries()){
    assert.equal(e.run_id,reads[i].run_id);
    assert.equal(data(e).name,'read_file');
    assert.ok(data(e).activity_id&&data(e).activity_id===data(reads[i]).activity_id);
    assert.equal(data(e).data.content_sha256,digest);
  }
  const answers=ofKind('conversation.assistant');
  assert.deepEqual(answers.map(e=>e.run_id),runs.slice(1).map(r=>r.id));
  const {compilerOptions:options}=JSON.parse(source);
  if(mode){
    assert.match(data(answers[2]).content,/"outDir"\s*:\s*"temp"/);
    assert.match(data(answers[2]).content,/"strict"\s*:\s*true\b/);
    assert.equal(options.outDir,'temp');
    assert.equal(options.strict,true);
  }
  for(const [index,field] of [[0,'target'],[0,'module'],[1,'moduleResolution']]){
    const expected=options[field];
    assert.match(expected,/^[a-z0-9]+$/i);
    assert.match(data(answers[index]).content,new RegExp('\\b'+expected+'\\b'));
  }
  const turns=ledger(file,session);
  assert.deepEqual(turns.map(t=>t.state),runs.map(r=>r.state));
  console.log(JSON.stringify({reads:reads.length,turns}));
}finally{db.close()}

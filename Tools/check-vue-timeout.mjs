// Read-only audit for the isolated live timeout peer. No model text is logged.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ledger} from './check-edge-usage.mjs';

const [file,session,workspace]=process.argv.slice(2);
const prompt='Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.';
const source=readFileSync(join(workspace,'tsconfig.json'));
const digest=createHash('sha256').update(source).digest('hex');
const db=new DatabaseSync(file,{readOnly:true});
try {
  db.exec('BEGIN');
  const runs=db.prepare('SELECT id,state FROM runs WHERE session_id=?').all(session);
  assert.equal(runs.length,1);
  const [{id,state}]=runs;
  const events=db.prepare('SELECT kind,payload FROM events WHERE run_id=? ORDER BY seq').all(id);
  console.log('VUE TIMEOUT TRACE',id,events.map(e=>e.kind).filter(k=>k!=='model.text').join(','));
  assert.equal(state,'completed');
  const messages=db.prepare("SELECT json_extract(payload,'$.content') content FROM messages WHERE role='user' AND session_id=?").all(session);
  assert.ok(messages.length===1 && messages[0].content===prompt);
  assert.equal(db.prepare('SELECT count(*) n FROM operations WHERE run_id=?').get(id).n,0);
  const one=kind=>{
    const matches=events.filter(e=>e.kind===kind);
    assert.equal(matches.length,1,kind);
    return JSON.parse(matches[0].payload);
  };
  const start=one('tool.started'),end=one('tool.completed');
  assert.equal(start.name,'read_file');
  assert.equal(start.arguments.path,'tsconfig.json');
  assert.ok(start.activity_id&&start.activity_id===end.activity_id);
  assert.equal(end.data.content_sha256,digest);
  const timeout=one('agent.read_answer_retry');
  const stall=process.argv[5]==='--stall'||existsSync('/provider-stall.mjs');
  if(stall){
    assert.equal(timeout.idle_ms,60000);
    assert.ok(timeout.elapsed_ms>=timeout.idle_ms&&timeout.elapsed_ms<timeout.deadline_ms);
    const between=events.slice(events.findIndex(e=>e.kind==='tool.completed')+1,
      events.findIndex(e=>e.kind==='agent.read_answer_retry'));
    assert.deepEqual(between.filter(e=>e.kind==='model.http_response').map(e=>JSON.parse(e.payload).status),[200]);
    assert.ok(!between.some(e=>e.kind==='model.text'));
    console.log('VUE STALL idle limit and elapsed ms',timeout.idle_ms,timeout.elapsed_ms);
  }
  assert.equal(timeout.timeout_kind,stall?'idle':'deadline');
  assert.equal(timeout.phase,'response_body');
  assert.equal(timeout.received_output,false);
  const answer=one('conversation.assistant').content;
  for(const field of ['target','module']) {
    const expected=JSON.parse(source).compilerOptions[field];
    assert.ok(answer.includes(expected)&&answer.includes(field),'Missing setting '+field);
  }
  const [turn]=ledger(file,session);
  assert.equal(turn.retries,1);
  const order=events.map(e=>e.kind).filter(k=>[
    'budget.model_call.started','model.usage','budget.model_call.finished',
    'tool.started','tool.completed','agent.read_answer_retry','conversation.assistant','run.completed'
  ].includes(k));
  const answered=['budget.model_call.started','model.usage','budget.model_call.finished'];
  const proposed=order[0]==='budget.model_call.started';
  assert.deepEqual(order,[
    ...(proposed?answered:[]),'tool.started','tool.completed',
    'budget.model_call.started','budget.model_call.finished','agent.read_answer_retry',
    ...answered,'conversation.assistant','run.completed'
  ]);
  assert.equal(turn.calls.length,proposed?3:2);
  const [lost,recovered]=turn.calls.slice(-2);
  assert.deepEqual([lost.input,lost.output,lost.cache,lost.first],[null,null,null,null]);
  assert.ok(recovered.input>0&&recovered.output>0);
  console.log('VUE TIMEOUT USAGE',JSON.stringify(turn));
  console.log('VUE TIMEOUT SOURCE',digest);
} finally {db.close()}

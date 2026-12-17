// Read-only check of one reviewed command followed by three queued questions.
// The middle item must be cancelled. Do not print prompts or output.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';

const [file,session,...extra]=process.argv.slice(2);
assert.ok(file&&session&&!extra.length,'Usage: node Tools/check-queue-command.mjs DATABASE SESSION');
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const turns=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid');
  const queue=rows('SELECT state,run_id,content,workspace_id,workspace_revision FROM session_inbox WHERE session_id=? ORDER BY rowid');
  const messages=rows("SELECT role,json_extract(payload,'$.content') AS content FROM messages WHERE session_id=? ORDER BY seq");
  assert.deepEqual(turns.map(t=>t.state),['completed','completed','completed']);
  assert.deepEqual(queue.map(q=>q.state),['claimed','cancelled','claimed']);
  assert.ok(queue[0].run_id===turns[1].id&&queue[1].run_id===null&&queue[2].run_id===turns[2].id);
  assert.ok(queue[0].workspace_id&&queue.every(q=>q.workspace_id===queue[0].workspace_id&&q.workspace_revision===queue[0].workspace_revision));
  assert.equal(new Set(queue.map(q=>q.content)).size,3);
  const prompts=messages.filter(m=>m.role==='user');
  assert.equal(prompts.length,3);
  assert.ok(prompts[1].content===queue[0].content&&prompts[2].content===queue[2].content);
  assert.ok(!prompts.some(p=>p.content===queue[1].content));
  const ops=rows(`SELECT run_id,tool,state,json_extract(result,'$.exit_code') AS code,
      json_extract(result,'$.process_tree_retired') AS retired FROM operations
      WHERE run_id IN (SELECT id FROM runs WHERE session_id=?)`);
  assert.equal(ops.length,1);
  const [op]=ops;
  assert.ok(op.run_id===turns[0].id&&op.tool==='run_process'&&op.state==='succeeded'&&op.retired===1&&Number.isInteger(op.code));
  const events=rows(`SELECT run_id,seq,kind,payload FROM events WHERE run_id IN
    (SELECT id FROM runs WHERE session_id=?) ORDER BY seq`);
  let last=0,requests=0,corrections=0;
  for(const [i,turn] of turns.entries()){
    const log=events.filter(e=>e.run_id===turn.id);
    const of=kind=>log.filter(e=>e.kind===kind);
    const one=kind=>{const found=of(kind);assert.equal(found.length,1,kind);return found[0].seq;};
    const begin=one('run.queued'),running=one('run.running'),end=one('run.completed');
    assert.ok(last<begin&&begin<running&&running<end);
    last=end;
    assert.equal(of('tool.started').length,i===0?1:0);
    const calls=of('budget.model_call.started').length;
    assert.ok(calls>0);
    assert.equal(of('budget.model_call.finished').length,calls);
    assert.equal(of('model.usage').length,calls);
    requests+=calls;
    if(i)continue;
    const review=one('operation.awaiting_approval'),dispatch=one('operation.executing');
    assert.ok(review<one('operation.ready')&&one('operation.ready')<dispatch&&dispatch<one('operation.succeeded'));
    corrections=of('agent.command_evidence_required').length;
    assert.ok(corrections<=1);
    if(corrections){
      const marker=one('agent.command_evidence_required');
      assert.ok(marker<review&&of('budget.model_call.started').some(e=>e.seq>marker&&e.seq<review));
      for(const event of of('model.text').filter(e=>e.seq<dispatch)){
        const value=JSON.parse(event.payload);
        assert.ok(value.pending===true&&value.text==='','Unverified claim visible before execution');
      }
    }
  }
  console.log(JSON.stringify({turns:turns.length,requests,corrections,executions:ops.length,exit:op.code,claimed:2,cancelled:1}));
}finally{db.close();}

// Read-only audit of the three-command negative-input benchmark in Edge.
// This checks execution and recovery separately from the model's final answer.
import {DatabaseSync} from 'node:sqlite';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const [database,workspace,run]=process.argv.slice(2);
assert.ok(database&&workspace&&/^[a-f0-9]{32}$/.test(run),
  'Supply the benchmark database, workspace and verification run ID');
const db=new DatabaseSync(database,{readOnly:true});
try{
  db.exec('BEGIN');
  const events=db.prepare(`SELECT seq,kind,payload FROM events WHERE run_id=? AND
    kind IN ('agent.model_call_limits','agent.incomplete_action_retry','agent.empty_stream',
    'operation.awaiting_approval','operation.succeeded','tool.completed','tool.failed')
    ORDER BY seq`).all(run).map(e=>({...e,data:JSON.parse(e.payload)}));
  const ofKind=kind=>events.filter(e=>e.kind===kind);
  const calls=ofKind('agent.model_call_limits');
  assert.equal(calls.length,5);
  const attempts=calls.map(e=>e.data.attempt_id);
  assert.ok(attempts.every(id=>/^[a-f0-9]{32}$/.test(id)));
  assert.equal(new Set(attempts).size,attempts.length);
  assert.deepEqual(calls.map(e=>e.data.response_format),['stream','stream','json','json','stream']);
  const between=(kind,i)=>ofKind(kind).filter(e=>calls[i].seq<e.seq&&e.seq<calls[i+1].seq);
  assert.equal(ofKind('agent.empty_stream').length,1);
  assert.equal(ofKind('agent.incomplete_action_retry').length,1);
  assert.equal(between('agent.empty_stream',1).length,1);
  const retries=between('agent.incomplete_action_retry',1);
  assert.equal(retries.length,1);
  assert.equal(retries[0].data.rejected_attempt,attempts[1]);
  assert.equal(retries[0].data.action_error,'empty');
  assert.equal(retries[0].data.retry_format,'json');
  assert.equal(between('agent.incomplete_action_retry',2).length,0);
  const rows=db.prepare('SELECT id,tool,state,arguments,result FROM operations WHERE run_id=?').all(run);
  assert.equal(rows.length,3);
  assert.equal(ofKind('operation.awaiting_approval').length,3);
  const seen=new Set();
  for(const [index,args,code] of [[0,['--self-test'],0],[2,[],2],[3,['one','two'],2]]){
    const approvals=between('operation.awaiting_approval',index);
    assert.equal(approvals.length,1);
    const id=approvals[0].data.operation_id;
    assert.ok(!seen.has(id));seen.add(id);
    const row=rows.find(r=>r.id===id);
    assert.equal(row?.tool,'run_process');
    assert.equal(row.state,'succeeded');
    const plan=JSON.parse(row.arguments),receipt=JSON.parse(row.result);
    assert.equal(plan.workdir,resolve(workspace));
    assert.equal(plan.executable,join(resolve(workspace),'rot13'));
    assert.deepEqual(plan.arguments,args);
    assert.equal(receipt.operation_id,id);
    assert.equal(receipt.termination,'exited');
    assert.equal(receipt.process_tree_retired,true);
    assert.equal(receipt.exit_code,code);
    assert.equal(receipt.stdout.byte_count,0);
    assert.equal(receipt.stderr.byte_count,receipt.stderr.retained_bytes);
    assert.equal(receipt.stderr.byte_count,Buffer.byteLength(receipt.stderr.data));
    if(code)assert.equal(receipt.stderr.data,'Usage: '+plan.executable+' <text>\n');
    else assert.equal(receipt.stderr.byte_count,0);
    const finished=between('operation.succeeded',index).filter(e=>e.data.operation_id===id);
    assert.equal(finished.length,1);
    const outcomes=between(code?'tool.failed':'tool.completed',index).filter(e=>e.data.operation_id===id);
    assert.equal(outcomes.length,1);
    assert.equal(outcomes[0].data.data.exit_code,code);
    assert.ok(approvals[0].seq<finished[0].seq&&finished[0].seq<outcomes[0].seq);
  }
  const state=db.prepare('SELECT state FROM runs WHERE id=?').get(run).state;
  console.log({commands:seen.size,requests:calls.length,state});
  assert.equal(state,'completed');
}finally{db.close();}

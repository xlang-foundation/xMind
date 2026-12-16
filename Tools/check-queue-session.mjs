// Read-only replay of the no-tools queue/cancel scenario. Each round starts a
// turn, queues two distinct follow-ups, cancels the first and finishes the other.
// Use a dedicated session. Never print prompts, credentials or response bodies.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

export function verifyQueueSession(db,session,rounds){
  assert.ok(session && Number.isSafeInteger(rounds) && rounds>0);
  const rows=sql=>db.prepare(sql).all(session);
  const runs=rows(`SELECT r.id,r.state,c.updated_ms AS end,e.seq,
      json_extract(e.payload,'$.started_ms') AS start
    FROM runs r LEFT JOIN run_status_clock c ON c.run_id=r.id
    LEFT JOIN events e ON e.run_id=r.id AND e.kind='run.running'
    WHERE r.session_id=? ORDER BY e.seq`);
  const items=rows(`SELECT id,content,state,run_id,created_ms,workspace_id,workspace_revision
    FROM session_inbox WHERE session_id=? ORDER BY created_ms,id`);
  const history=rows('SELECT role,payload FROM messages WHERE session_id=? ORDER BY seq');
  const count=rounds*2;
  assert.equal(runs.length,count);
  assert.equal(new Set(runs.map(r=>r.id)).size,count);
  assert.equal(items.length,count);
  assert.equal(new Set(items.map(i=>i.content)).size,count,'Use unique follow-up prompts');
  assert.equal(history.length,count*2);
  assert.equal(rows('SELECT count(*) AS n FROM operations WHERE run_id IN (SELECT id FROM runs WHERE session_id=?)')[0].n,0);
  const events=db.prepare(`SELECT seq,kind,payload FROM events WHERE run_id=? AND kind IN
    ('budget.model_call.started','budget.model_call.finished','model.usage','conversation.assistant',
     'run.completed','tool.started','agent.incomplete_action_retry','run.failed','run.cancelled') ORDER BY seq`);
  const totals={input:0,output:0,cache:0,total:0,modelMs:0,turnMs:0};
  const results=[];
  let last=0;
  for(const [i,r] of runs.entries()){
    assert.equal(r.state,'completed');
    assert.ok(r.seq>last && r.end>=r.start && r.start>0);
    const item=items[i],parent=runs[i-i%2];
    assert.ok(item.workspace_id && item.workspace_id===items[0].workspace_id &&
      item.workspace_revision===items[0].workspace_revision);
    assert.ok(item.created_ms>=parent.start && item.created_ms<=parent.end,'Queue outside active turn');
    const matches=history.filter(m=>m.role==='user'&&JSON.parse(m.payload).content===item.content);
    if(i%2===0){
      assert.ok(item.state==='cancelled' && item.run_id===null);
      assert.equal(matches.length,0,'Cancelled input entered history');
    }else{
      assert.ok(item.state==='claimed' && item.run_id===r.id);
      assert.equal(matches.length,1);
      assert.ok(matches[0]===history[i*2],'Wrong queued turn');
    }
    const log=events.all(r.id);
    assert.deepEqual(log.map(e=>e.kind),['budget.model_call.started','model.usage',
      'budget.model_call.finished','conversation.assistant','run.completed']);
    last=log.at(-1).seq;
    assert.ok(history[2*i].role==='user' && history[2*i+1].role==='assistant' &&
      history[2*i+1].payload===log[3].payload,'Saved answer differs from journal');
    const [start,usage,end,answer]=log.slice(0,4).map(e=>JSON.parse(e.payload));
    assert.ok(start.attempt_id && start.attempt_id===end.attempt_id && end.was_started===true);
    assert.ok(answer.content?.trim() && answer.model);
    const metrics={input:usage.prompt_tokens,output:usage.completion_tokens,
      cache:usage.prompt_tokens_details?.cached_tokens,total:usage.total_tokens,
      modelMs:answer.elapsed_ms,turnMs:r.end-r.start};
    for(const [k,v] of Object.entries(metrics)){
      assert.ok(Number.isSafeInteger(v) && v>=0,'Missing or invalid '+k);
      totals[k]+=v;
    }
    assert.deepEqual(answer.usage,usage);
    assert.ok(metrics.cache<=metrics.input && metrics.input+metrics.output===metrics.total);
    assert.ok(Number.isSafeInteger(answer.first_token_ms) && answer.first_token_ms>=0 &&
      answer.first_token_ms<=metrics.modelMs && metrics.modelMs<=metrics.turnMs);
    results.push({run:r.id,...metrics,firstTokenMs:answer.first_token_ms});
  }
  return {turns:count,requests:count,cancelledInputs:rounds,totals,results};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,session,rounds,...extra]=process.argv.slice(2);
  assert.ok(file && session && /^[1-9]\d*$/.test(rounds) && !extra.length,
    'Usage: node Tools/check-queue-session.mjs DATABASE SESSION ROUNDS');
  const db=new DatabaseSync(file,{readOnly:true});
  try {
    db.exec('BEGIN');
    console.log(JSON.stringify(verifyQueueSession(db,session,Number(rounds))));
  } finally { db.close(); }
}

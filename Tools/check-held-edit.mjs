// Verify a held edit, inspection with no tools and requeue through denial.
// Read journal metadata and compare snapshots without printing source or prompts.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [database,session,expected]=process.argv.slice(2);
assert.ok(database&&session&&/^[0-9a-f]{64}$/.test(expected),
  'Usage: node Tools/check-held-edit.mjs DATABASE SESSION BASELINE_SHA256');
const hash=s=>createHash('sha256').update(s).digest('hex');
const db=new DatabaseSync(database,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const turns=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid LIMIT 4');
  assert.deepEqual(turns.slice(0,3).map(t=>t.state),['failed','completed','cancelled']);
  assert.equal(turns.length,4);
  const items=rows('SELECT * FROM session_inbox WHERE session_id=? ORDER BY rowid');
  assert.deepEqual(items.map(i=>[i.state,i.prior_failure,i.run_id]),[
    ['cancelled',1,null],['claimed',0,turns[2].id]
  ]);
  const [held,requeued]=items;
  assert.ok(held.content===requeued.content&&held.workspace_id===requeued.workspace_id);
  assert.equal(JSON.parse(held.files_json).length,0);
  const files=JSON.parse(requeued.files_json);
  assert.equal(files.length,1);
  const prompts=rows("SELECT payload FROM messages WHERE session_id=? AND role='user' ORDER BY seq LIMIT 4")
    .map(row=>JSON.parse(row.payload));
  assert.equal(prompts.length,4);
  const path=files[0].path,footer='\n\nAttached workspace files:\n- '+path;
  assert.ok(prompts[2].content===requeued.content+footer);
  assert.ok(prompts[3].content.includes('The proposed edit was denied.'));
  for(const prompt of prompts.slice(1)){
    assert.ok(prompt.content.endsWith(footer)&&prompt.content.split(footer).length===2);
    assert.equal(prompt.files.length,1);
    const [file]=prompt.files;
    assert.ok(file.path===path&&file.folder_id===files[0].folder_id&&hash(file.content)===expected);
  }
  let previous=0;
  for(const [index,run] of turns.entries()){
    const events=db.prepare('SELECT seq,kind,payload FROM events WHERE run_id=? ORDER BY seq').all(run.id);
    const of=kind=>events.filter(e=>e.kind===kind).map(e=>JSON.parse(e.payload));
    assert.ok(events[0].seq>previous&&events[0].kind==='run.queued'&&of('run.queued').length===1);
    previous=events.at(-1).seq;
    if(index>=2){
      const read=of('tool.completed')[0];
      assert.ok(read.name==='read_file'&&read.arguments.path===path&&read.data.content_sha256===expected);
    }
    if(index===3)break;
    assert.equal(events.at(-1).kind,'run.'+run.state);
    const operations=db.prepare('SELECT * FROM operations WHERE run_id=?').all(run.id);
    if(index<2){
      assert.equal(operations.length,0);
      assert.equal(of('tool.started').length,0);
      assert.ok(items[index].created_ms>=of('run.running')[0].started_ms);
      assert.ok(items[index].created_ms<=of('budget.model_call.finished').at(-1).at_ms);
    }
    if(index===0){
      assert.equal(of('agent.empty_stream').length,1);
      assert.equal(of('agent.incomplete_action_retry').length,1);
      assert.equal(of('agent.empty_document').length,1);
      assert.equal(of('run.failed')[0].reason,'provider_incomplete_action');
    }
    if(index===2){
      assert.equal(operations.length,1);
      const [op]=operations,plan=JSON.parse(op.arguments);
      assert.ok(op.tool==='replace_file'&&op.state==='denied'&&op.workspace===held.workspace_id);
      assert.ok(plan.path===path&&hash(plan.before_content)===expected&&plan.before_sha256===expected);
      assert.deepEqual(events.filter(e=>e.kind.startsWith('operation.')).map(e=>[e.kind,JSON.parse(e.payload).operation_id]),
        [['operation.awaiting_approval',op.id],['operation.denied',op.id]]);
      assert.equal(of('run.cancelled')[0].reason,'permission_denied');
    }
    const starts=of('budget.model_call.started'),ends=of('budget.model_call.finished'),usage=of('model.usage');
    assert.equal(starts.length,index===0?2:1);
    assert.equal(ends.length,starts.length);
    assert.equal(usage.length,starts.length);
    const requests=usage.map((u,i)=>{
      assert.equal(starts[i].attempt_id,ends[i].attempt_id);
      const ms=ends[i].elapsed_ms??(ends[i].at_ms-starts[i].at_ms);
      const counts=[u.prompt_tokens,u.completion_tokens,u.prompt_tokens_details?.cached_tokens,ms];
      assert.ok(counts.every(v=>Number.isSafeInteger(v)&&v>=0)&&counts[2]<=counts[0]);
      return counts;
    });
    console.log(JSON.stringify({run:run.id,state:run.state,requests}));
  }
}finally{db.close();}

// Independent journal check for 30 consecutive local Send clicks in Edge.
// Timing must come from the browser. The journal alone cannot prove UI latency.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const [file,session]=process.argv.slice(2);
assert.ok(file&&session,'Expected SQLite file and benchmark session');
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const runs=db.prepare('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid').all(session);
  const prompts=db.prepare("SELECT json_extract(payload,'$.content') text FROM messages WHERE session_id=? AND role='user' ORDER BY seq").all(session);
  const actions=['start',...Array(30).fill('status'),'stop'];
  assert.equal(runs.length,actions.length);
  assert.equal(prompts.length,actions.length);
  const events=db.prepare('SELECT seq,kind,payload FROM events WHERE run_id=? ORDER BY seq');
  const effects=new Set();
  let last=0,retired;
  for(const [i,{id,state}] of runs.entries()){
    const action=actions[i];
    assert.equal(state,'completed');
    const args=i===0?' /package.json node node_modules/serve/build/main.js --no-clipboard --no-port-switching -l tcp://127.0.0.1:5179 packages/shared':'';
    assert.ok(prompts[i].text==='/server '+action+' 5179'+args,'Unexpected command '+i);
    const rows=events.all(id);
    // A background server's operation belongs to its start run and is
    // settled only during the stop turn.
    if(i===0){
      retired=rows.pop();
      assert.equal(retired.kind,'operation.succeeded');
      for(const r of [...rows.slice(3,6),retired])
        assert.equal(JSON.parse(r.payload).operation_id,JSON.parse(rows[2].payload).activity_id);
    }
    if(action==='stop')assert.ok(rows[2].seq<retired.seq&&retired.seq<rows.at(-3).seq);
    assert.ok(rows[0].seq>last,'Unexpected overlapping turns');
    last=rows.at(-1).seq;
    const approval=i===0?['operation.awaiting_approval','operation.ready','operation.executing']:[];
    assert.deepEqual(rows.map(r=>r.kind),['run.queued','run.running','tool.started',...approval,'tool.completed','conversation.assistant','run.completed']);
    const started=JSON.parse(rows[2].payload);
    const completed=JSON.parse(rows.at(-3).payload);
    assert.equal(started.name,'dev_server');
    assert.equal(completed.name,started.name);
    assert.equal(completed.activity_id,started.activity_id);
    assert.ok(started.activity_id&&!effects.has(started.activity_id));
    effects.add(started.activity_id);
    assert.deepEqual(started.arguments,{action,port:5179});
    assert.deepEqual(completed.arguments,started.arguments);
    const answer=JSON.parse(rows.at(-2).payload).content;
    const expected=action==='stop'?'Process ended on port 5179.':'HTTP 200 · [http://127.0.0.1:5179/package.json](http://127.0.0.1:5179/package.json)';
    assert.ok(answer.startsWith('**Local server** · '+expected),'Unexpected answer '+i);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM session_inbox WHERE session_id=?').get(session).n,0);
  console.log(JSON.stringify({session,first:runs[1].id,last:runs[30].id,completed:runs.length,uniqueActions:effects.size}));
}finally{db.close()}

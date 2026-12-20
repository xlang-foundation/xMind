// Grade a 30-turn conversation across a verified idle restart after turn 15.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ledger} from './check-edge-usage.mjs';

const [file,session,workspace,mode]=process.argv.slice(2);
assert.equal(mode,'--restart');
const source=readFileSync(join(workspace,'tsconfig.json'));
const hash=createHash('sha256').update(source).digest('hex');
const config=JSON.parse(source).compilerOptions;
const local=[
  '/server start 5179 /package.json node node_modules/serve/build/main.js --no-clipboard --no-port-switching -l tcp://127.0.0.1:5179 packages/shared',
  ...Array(11).fill('/server status 5179'),'/server stop 5179'
];
const prompts=[
  'Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.',
  ...local,
  'From your earlier answer, what was the target? Give only the value. No tools.',
  'Which module setting did you report before? Give only the value. No tools.',
  ...local,
  'Check only the root tsconfig.json for moduleResolution. Quote that setting in one sentence. No edits or commands.'
];
const db=new DatabaseSync(file,{readOnly:true});
try{
  db.exec('BEGIN');
  const runs=db.prepare('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid').all(session);
  console.log('VUE MIXED RUNS',JSON.stringify(runs.map(r=>[r.id,r.state])));
  const messages=db.prepare("SELECT json_extract(payload,'$.content') text FROM messages WHERE session_id=? AND role='user' ORDER BY seq").all(session);
  assert.equal(runs.length,30);
  assert.equal(messages.length,30);
  const verified=new Set(),effects=new Set();
  const events=db.prepare('SELECT seq,kind,payload FROM events WHERE run_id=? ORDER BY seq');
  let last=0,retired;
  for(const [i,{id,state}] of runs.entries()){
    assert.equal(state,'completed');
    assert.ok(prompts[i]===messages[i].text,'Unexpected user turn '+(i+1));
    const rows=events.all(id);
    const get=kind=>rows.filter(r=>r.kind===kind).map(r=>JSON.parse(r.payload));
    assert.ok(rows[0].seq>last);
    assert.equal(get('conversation.assistant').length,1);
    const answer=get('conversation.assistant')[0].content;
    const starts=get('tool.started'),ends=get('tool.completed');
    assert.equal(starts.length,ends.length);
    if(prompts[i].startsWith('/server ')){
      const action=prompts[i].split(' ')[1];
      const approval=action==='start'?['operation.awaiting_approval','operation.ready','operation.executing']:[];
      if(action==='start'){
        retired=rows.pop();
        assert.equal(retired.kind,'operation.succeeded');
        for(const row of [...rows.slice(3,6),retired])
          assert.equal(JSON.parse(row.payload).operation_id,starts[0].activity_id);
      }
      if(action==='stop')assert.ok(rows[2].seq<retired.seq&&retired.seq<rows.at(-3).seq);
      assert.deepEqual(rows.map(r=>r.kind),['run.queued','run.running','tool.started',...approval,
        'tool.completed','conversation.assistant','run.completed']);
      for(const tool of [starts[0],ends[0]]){
        assert.equal(tool.name,'dev_server');
        assert.deepEqual(tool.arguments,{action,port:5179});
        assert.equal(tool.activity_id,starts[0].activity_id);
      }
      assert.ok(starts[0].activity_id&&!effects.has(starts[0].activity_id));
      effects.add(starts[0].activity_id);
      const url='http://127.0.0.1:5179/package.json';
      const expected=action==='stop'?'Process ended on port 5179.':'HTTP 200 · ['+url+']('+url+')';
      assert.ok(answer.startsWith('**Local server** · '+expected));
      verified.add(id);
    }else{
      assert.equal(db.prepare('SELECT count(*) n FROM operations WHERE run_id=?').get(id).n,0);
      const read=i===0||i===29;
      assert.equal(starts.length,read?1:0);
      if(read){
        assert.equal(starts[0].name,'read_file');
        assert.equal(starts[0].arguments.path,'tsconfig.json');
        assert.equal(ends[0].data.content_sha256,hash);
      }
      const fields=i===0?['target','module']:[i===14?'target':i===15?'module':'moduleResolution'];
      for(const field of fields)assert.ok(answer.toLowerCase().includes(config[field]),'Wrong '+field);
    }
    last=rows.at(-1).seq;
  }
  assert.equal(verified.size,26);
  assert.equal(db.prepare('SELECT count(*) n FROM session_inbox WHERE session_id=?').get(session).n,0);
  const turns=ledger(file,session,verified);
  for(const [i,turn] of turns.entries()){
    if(verified.has(runs[i].id))assert.equal(turn.calls.length,0);
    else assert.ok(turn.calls.some(c=>c.input>0&&c.output>0));
  }
  console.log('VUE MIXED USAGE',JSON.stringify(turns));
}finally{db.close()}

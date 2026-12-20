// Verify an actual read-only web turn with no provider or tool overrides.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ledger} from './check-edge-usage.mjs';

const [file,session,workspace]=process.argv.slice(2);
const source=readFileSync(join(workspace,'tsconfig.json'));
const digest=createHash('sha256').update(source).digest('hex');
const db=new DatabaseSync(file,{readOnly:true});
try {
  const runs=db.prepare('SELECT id,state FROM runs WHERE session_id=?').all(session);
  assert.equal(runs.length,1);
  const [{id,state}]=runs;
  assert.equal(state,'completed');
  assert.equal(db.prepare('SELECT count(*) n FROM operations WHERE run_id=?').get(id).n,0);
  const events=db.prepare('SELECT kind,payload FROM events WHERE run_id=? ORDER BY seq').all(id);
  const payloads=kind=>events.filter(e=>e.kind===kind).map(e=>JSON.parse(e.payload));
  const reads=payloads('tool.started'),results=payloads('tool.completed');
  assert.equal(reads.length,1);
  assert.equal(results.length,1);
  assert.equal(reads[0].name,'read_file');
  assert.equal(reads[0].arguments.path,'tsconfig.json');
  assert.equal(results[0].data.content_sha256,digest);
  const answers=payloads('conversation.assistant');
  assert.equal(answers.length,1);
  for(const field of ['target','module']){
    assert.ok(answers[0].content.includes(JSON.parse(source).compilerOptions[field]));
  }
  const [turn]=ledger(file,session);
  assert.ok(turn.calls.some(c=>c.input>0&&c.output>0));
  console.log('VUE READONLY RUN',id,digest,JSON.stringify(turn));
}finally{db.close()}

// Copy one benchmark session from a read-only source into volatile memory.
// All fault injections run against the copy, with no writes to the source.
import {DatabaseSync} from 'node:sqlite';
import {verifyQueueSession} from './check-queue-session.mjs';
import assert from 'node:assert/strict';
const [file,sid,rounds,...extra]=process.argv.slice(2);
assert.ok(file&&sid&&/^[1-9]\d*$/.test(rounds)&&!extra.length,
  'Usage: node Tools/test-queue-session.mjs DATABASE SESSION ROUNDS');
const src=new DatabaseSync(file,{readOnly:true});
const db=new DatabaseSync(':memory:');

src.exec('BEGIN');
for(const table of ['runs','session_inbox','messages','run_status_clock','events','operations']){
  const clause=['runs','session_inbox','messages'].includes(table)?'session_id=?':'run_id in (select id from runs where session_id=?)';
  const fields=src.prepare('pragma table_info('+table+')').all().map(r=>'"'+r.name+'"');
  db.exec('create table '+table+'('+fields.join(',')+')');
  const insert=db.prepare('insert into '+table+' values ('+fields.map(()=>'?').join(',')+')');
  for(const row of src.prepare('select * from '+table+' where '+clause).all(sid))insert.run(...Object.values(row));
}
src.close();
const replay=()=>verifyQueueSession(db,sid,Number(rounds));
const original=replay();
const mutations={
duplicate:"insert into runs select * from runs limit 1",
leak:"update messages set payload=json_object('content',(select content from session_inbox where state='cancelled' limit 1)) where seq=(select min(seq) from messages)",
crossed:"update session_inbox set run_id='wrong' where state='claimed'",
stale:"update session_inbox set workspace_revision=workspace_revision+1 where state='claimed'",
missingCache:"update events set payload=json_remove(payload,'$.prompt_tokens_details') where kind='model.usage'",
extraCall:"insert into events select * from events where kind='budget.model_call.started' limit 1",
tool:"update events set kind='tool.started' where kind='model.http_first_body'"
};
for(const [name,sql] of Object.entries(mutations)){
  db.exec('BEGIN');db.exec(sql);assert.throws(replay,{code:'ERR_ASSERTION'});db.exec('ROLLBACK');
  console.log('rejected',name);
}
assert.deepEqual(replay(),original);db.close();

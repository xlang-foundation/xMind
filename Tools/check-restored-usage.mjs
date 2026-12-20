// Capture the scoped CLI report before the disposable Linux owner shuts down.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';

export function verifyUsage(port,token){
  const db=new DatabaseSync('/tmp/state.sqlite',{readOnly:true});
  const runs=db.prepare('SELECT id,session_id FROM runs ORDER BY rowid').all();
  db.close();
  assert.equal(runs.length,4);
  const session=runs[0].session_id;
  const cli=spawnSync('/xmind',['--port',port,'--workspace','/tmp/vue-benchmark','usage',session,'--diagnostics','--json'],
    {env:{...process.env,XMIND_AUTH_TOKEN:token},timeout:15000,encoding:'utf8'});
  assert.equal(cli.status,0,'Scoped CLI usage lookup failed');
  const {turns,summary,session_id}=JSON.parse(cli.stdout);
  assert.equal(session_id,session);
  assert.deepEqual(turns.map(t=>t.run_id),runs.map(r=>r.id));
  assert.deepEqual(turns.map(t=>t.requests.length),[0,1,1,0]);
  assert.deepEqual([summary.turns,summary.requests,summary.failed,summary.retries],[4,2,1,0]);
  const failed=turns[1].requests[0],ok=turns[2].requests[0];
  assert.deepEqual([failed.status,failed.http_status,failed.failure],['failed',503,'provider_http_error']);
  assert.equal(ok.status,'completed');
  for(const [key,n] of Object.entries({input:135,output:5,cache:80,total:140})){
    assert.equal(turns[1].summary[key].value,null);
    assert.equal(turns[2].summary[key].value,n);
    assert.equal(summary[key].value,n);
    assert.equal(summary[key].partial,true);
  }
  console.error('VUE CLI partial totals and original 503 verified');
}

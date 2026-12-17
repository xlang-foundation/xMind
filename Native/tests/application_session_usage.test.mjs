import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {applicationStore} from '../../Tools/application-store-v1.mjs';

const Ajv = createRequire(import.meta.url)('../../extensions/vscode/node_modules/ajv');
const validate = new Ajv({strict:false}).compile(JSON.parse(readFileSync(
  new URL('../../doc/watch-v1.schema.json', import.meta.url))));
const attempt_id = 'a'.repeat(32);
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const open = (caller='client') => applicationStore(db, {
    backend:'local', caller, workspace:process.cwd(), validate
  });
  const host = open();
  function save(request_id, rows, session_id='session', run_id=request_id) {
    host.reserve({request_id, session_id, prompt:'test'}, {diagnostics:true});
    rows.forEach(([kind,payload], i) => {
      const event = {schema_version:1, request_id, session_id, run_id, seq:i+1,
        observed_ms:i+1, kind, payload};
      assert.ok(validate(event), JSON.stringify(validate.errors));
      db.prepare('INSERT INTO host_events_v1 VALUES (?,?,?)').run(request_id,i+1,JSON.stringify(event));
    });
  }
  return {open,host,save};
}
const end = state => ['run.' + state, {state}];
const call = (input_tokens, cached_tokens, elapsed_ms=10, id=attempt_id) => [
  ['budget.model_call.started',{attempt_id:id}],
  ['model.usage',{input_tokens,output_tokens:4,...(cached_tokens==null ? {} : {cached_tokens})}],
  ['budget.model_call.finished',{attempt_id:id,...(elapsed_ms==null ? {} : {elapsed_ms})}]
];

test('session usage preserves retry, missing measurements and zero-request outcomes', t => {
  const {host,open,save} = fixture(t);
  save('one',[...call(12,6),['agent.incomplete_action_retry',{rejected_attempt:attempt_id,action_error:'empty'}],
    ...call(48,0,20,'b'.repeat(32)),end('completed')]);
  save('two',[...call(20,null,null),end('failed')]);
  save('three',[end('cancelled')]);
  const ids = ['one','two','three'];
  const report = host.sessionUsage('session',ids);
  assert.deepEqual(report,open().sessionUsage('session',[...ids,'one']));
  assert.equal(report.turns.length,3);
  assert.equal(report.turns[0].requests[0].status,'retried');
  assert.equal(report.request_count,3);
  assert.equal(report.recorded_retries,1);
  assert.equal(report.failed_turns,1);
  assert.equal(report.cancelled_turns,1);
  assert.equal(report.model_ms,30);
  assert.equal(report.model_ms_partial,true);
  assert.deepEqual(report.totals,{input:80,output:12,total:92,cache:6,cache_partial:true});
  assert.equal(report.cache_rate,0.1);
  assert.equal(report.cache_rate_requests,2);
  assert.equal(host.sessionUsage('session',['two']).cache_rate,null);
  assert.equal(host.sessionUsage('session',['three']).totals.input,null);
});

test('session usage rejects ambiguous scope and incomplete identities', t => {
  const {host,open,save} = fixture(t);
  save('one',[end('completed')]);
  save('alias',[end('completed')],'session','one');
  save('foreign',[end('completed')],'other');
  save('pending',[]);
  assert.throws(()=>host.sessionUsage('session',['one','alias']),/Duplicate run/);
  assert.throws(()=>host.sessionUsage('session',['foreign']),/session/);
  assert.throws(()=>host.sessionUsage('session',['pending']),/recorded/);
  assert.throws(()=>open('other').sessionUsage('session',['one']),/Unknown request/);
  save('large',[...call(Number.MAX_SAFE_INTEGER,0),end('completed')]);
  assert.throws(()=>host.sessionUsage('session',['large']),/safe integer/);
});

test('incomplete split input is a lower bound and is excluded from the weighted rate', t => {
  const {host,save} = fixture(t);
  const rows = call(2,21);
  rows[1][1].input_tokens_scope='uncached';
  save('split', [...rows,end('completed')]);
  save('zero', [...call(24,0),end('completed')]);
  save('live', [['budget.model_call.started',{attempt_id}]]);
  const report = host.sessionUsage('session',['split','zero','live']);
  assert.equal(report.turns[2].requests[0].status,'running');
  assert.equal(report.totals.input,47);
  assert.equal(report.totals.input_partial,true);
  assert.equal(report.totals.total,55);
  assert.equal(report.totals.total_partial,true);
  assert.equal(report.cache_rate,0);
  assert.equal(report.cache_rate_requests,1);
  assert.equal(report.totals.cache,21);
  assert.equal(report.totals.cache_partial,true);
});

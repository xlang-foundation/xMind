// Read-only parity check for an idle session, including mixed Edge and exec
// turns. Requires Node SQLite and the editor's test dependencies.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {applicationStore} from './application-store-v1.mjs';
import {readSessionUsage,readWatchIdentity} from './application-client-v1.mjs';
const require = createRequire(import.meta.url);
const Ajv = require('../extensions/vscode/node_modules/ajv');
const ajv = new Ajv({strict:false});
const validate = ajv.compile(require('../doc/watch-v1.schema.json'));
const validateUsage = ajv.compile(require('../doc/session-usage-v1.schema.json'));
const [program,port,workspace,session] = process.argv.slice(2);
const connection = {program,port:Number(port),workspace,token:process.env.XMIND_AUTH_TOKEN,
  diagnostics:true,validateUsage,signal:AbortSignal.timeout(120000)};
const ledger = await readSessionUsage(connection,session);
console.log(JSON.stringify(ledger.summary));
assert.ok(ledger.turns.length && ledger.turns.every(t =>
  ['completed','cancelled','failed'].includes(t.state)), 'Select a settled session');
const db = new DatabaseSync(':memory:');
try {
  const open = () => applicationStore(db,{workspace,backend:'local',caller:'parity',validate});
  const host = open();
  const ids = [];
  for (const {run_id,state} of ledger.turns) {
    const target = run_id.startsWith('app_')
      ? await readWatchIdentity({...connection,validate},{session_id:session,run_id})
      : {session_id:session,request_id:run_id,run_id};
    const result = await host.attach(connection,target);
    ids.push(target.request_id);
    assert.equal(result.terminal,'run.'+state);
  }
  const report = open().sessionUsage(session,ids);
  assert.deepEqual(report,host.sessionUsage(session,[...ids,...ids]));
  console.log('Watch',report.request_count,report.totals,report.model_ms,report.recorded_retries);
  const {summary} = ledger;
  assert.equal(report.request_count,summary.requests);
  assert.equal(report.failed_turns,summary.failed);
  assert.equal(report.cancelled_turns,summary.cancelled);
  assert.equal(report.recorded_retries,summary.retries);
  assert.equal(report.cache_rate_requests,summary.cache_rate_requests);
  if (summary.cache_rate_percent === null) assert.equal(report.cache_rate,null);
  else assert.ok(report.cache_rate !== null &&
    Math.abs(report.cache_rate*100-summary.cache_rate_percent)<1e-10);
  assert.equal(report.model_ms,summary.model_ms.value);
  assert.equal(report.model_ms_partial,summary.model_ms.partial);
  for (const [i,turn] of ledger.turns.entries()) {
    const local = report.turns[i];
    assert.equal(local.run_id,turn.run_id);
    const [last] = host.events(local.request_id,{after:local.seq-1,limit:1});
    assert.equal(last.seq,local.seq);
    assert.equal(local.failure_reason,last.kind==='run.failed' ? last.payload.reason : undefined);
    assert.equal(turn.failure_reason,local.failure_reason,'Usage/watch stop reason at turn '+(i+1));
    if (local.failure_reason) console.log('Failed turn',i+1,local.failure_reason);
    assert.equal(local.requests.length,turn.requests.length);
    assert.equal(local.model_ms,turn.summary.model_ms.value);
    assert.equal(local.model_ms_partial,turn.summary.model_ms.partial);
    assert.equal(local.recorded_retries,turn.summary.retries);
    for (const [j,r] of turn.requests.entries()) {
      const saved = local.requests[j];
      assert.equal(saved.status==='retried',r.kind==='retry','Retry position at turn '+(i+1)+' request '+(j+1));
      for (const key of ['input','output','cache','total','ttft','ms']) {
        const field = key==='ms' ? 'elapsed_ms' : key==='ttft' ? 'first_token_ms' : key;
        assert.equal(saved[field]??null,r[key]??null,'Turn '+(i+1)+' request '+(j+1)+' '+key);
      }
    }
  }
  for (const key of ['input','output','cache','total']) {
    assert.equal(report.totals[key],summary[key].value);
    assert.equal(!!report.totals[key+'_partial'],summary[key].partial);
  }
  assert.deepEqual(await readSessionUsage(connection,session),ledger);
  console.log('Matched request records, retries and aggregate counts. Session snapshot unchanged.');
} finally { db.close(); }

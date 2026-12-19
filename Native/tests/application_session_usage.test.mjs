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

test('usage accepts only public watch codes on failed turns',()=>{
  const schema=JSON.parse(readFileSync(new URL('../../doc/session-usage-v1.schema.json',import.meta.url)));
  const allowed=schema.definitions.turn.properties.failure_reason.enum;
  for(const reason of allowed){
    const event={schema_version:1,request_id:'test',session_id:'session',run_id:'test',
      seq:1,observed_ms:1,kind:'run.failed',payload:{state:'failed',reason}};
    assert.ok(validate(event),reason);
  }
  const check=new Ajv({strict:false}).compile({definitions:schema.definitions,$ref:'#/definitions/turn'});
  const empty={value:null,reported:0,partial:false};
  const summary={requests:0,retries:0,cache_rate_requests:0,cache_rate_percent:null,
    input:empty,output:empty,cache:empty,total:empty,model_ms:empty,elapsed_ms:empty};
  const row={run_id:'test',state:'failed',requests:[],summary,failure_reason:'repeated_read'};
  assert.ok(check(row));
  assert.ok(!check({...row,state:'completed'}));
  assert.ok(!check({...row,failure_reason:'PRIVATE'}));
});

test('reopened usage keeps a loop stop on the turn without blaming the last provider call', t => {
  const {host,open,save} = fixture(t);
  for(const reason of ['repeated_edit_conflict','repeated_read','repeated_command']){
    save(reason,[...call(12,0),['run.failed',{state:'failed',reason}]]);
    const saved=host.usage(reason);
    assert.equal(saved.failure_reason,reason);
    assert.equal(saved.requests[0].status,'finished');
    assert.equal(saved.requests[0].failure,undefined);
    assert.deepEqual(open().usage(reason),saved);
    const [turn]=open().sessionUsage('session',[reason]).turns;
    assert.equal(turn.failure_reason,reason);
    assert.throws(()=>open('unrelated').usage(reason),/Unknown request/);
  }
  for(const state of ['completed','cancelled','failed']){
    save(state,[end(state)]);
    assert.equal(Object.hasOwn(host.usage(state),'failure_reason'),false);
  }
});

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

test('rejected latency needs an adjacent matching attempt and a valid duration', t => {
  const {host,save} = fixture(t);
  for (const [key,latency,expected] of [['valid',8,8],['zero',0,0],['late',11,undefined],
      ['foreign',5,undefined],['gap',3,undefined],['original',4,2]]) {
    const rows = call(12,6);
    if (key==='original') rows[2][1].first_token_ms=2;
    if (key==='gap') rows.push(['progress',{}]);
    const timing = {rejected_attempt:key==='foreign'?'b'.repeat(32):attempt_id,first_token_ms:latency};
    save(key,[...rows,['agent.incomplete_action_retry',{...timing,action_error:'invalid_action'}],end('completed')]);
    save(key+'fail',[...rows,['run.failed',{...timing,state:'failed',reason:'provider_incomplete_action'}]]);
    for (const id of [key,key+'fail']) assert.equal(host.usage(id).requests[0].first_token_ms,expected);
  }
});

test('only an adjacent provider timeout supplies request details across a saved page boundary', t => {
  const {host,open,save}=fixture(t);
  const timeout={state:'failed',reason:'provider_timeout',phase:'response_body',response_format:'stream',
    timeout_kind:'deadline',idle_ms:60,deadline_ms:10,elapsed_ms:11,received_output:true,first_token_ms:0};
  const failed=['run.failed',timeout];
  const padding=Array.from({length:97},()=>['progress',{}]);
  save('page',[...padding,...call(12,0),failed]);
  const saved=host.usage('page');
  const [request]=saved.requests;
  assert.equal(request.status,'failed');
  assert.equal(request.failure,'provider_timeout');
  for(const field of ['phase','response_format','timeout_kind','idle_ms','deadline_ms','received_output','first_token_ms'])
    assert.equal(request[field],timeout[field],field);
  assert.equal(request.elapsed_ms,10);
  assert.equal(saved.model_ms,10);
  assert.deepEqual(open().sessionUsage('session',['page']).turns[0].requests,[request]);
  save('late',[...call(12,0),['progress',{}],failed]);
  assert.equal(host.usage('late').requests[0].status,'finished');
  assert.equal(host.usage('late').requests[0].timeout_kind,undefined);
  assert.equal(host.usage('late').failure_reason,'provider_timeout');
  for(const [id,extra] of [['noOutput',{received_output:false}],['lateToken',{first_token_ms:11}],
    ['invalidLatency',{elapsed_ms:1,first_token_ms:2}],['other',{reason:'provider_protocol_error'}]]){
    save(id,[...call(12,0),['run.failed',{...timeout,...extra}]]);
    const [row]=host.usage(id).requests;
    assert.equal(row.first_token_ms,undefined);
    if(id==='other')assert.equal(row.phase,undefined);
    if(id==='noOutput')assert.equal(row.received_output,false);
  }
});

test('read-answer timeout retries stay with the adjacent identified attempt across pages', t => {
  const {host,open,save}=fixture(t);
  const started=['budget.model_call.started',{attempt_id,at_ms:1000}];
  const finished=['budget.model_call.finished',{attempt_id,at_ms:301040}];
  const retry=(id=attempt_id,timeout_kind='deadline')=>['agent.read_answer_retry',{rejected_attempt:id,timeout_kind}];
  const padding=Array.from({length:98},()=>['progress',{}]);
  save('recovered',[started,...padding,finished,retry(),...call(12,0,50,'b'.repeat(32)),end('completed')]);
  const result=open().sessionUsage('session',['recovered']);
  assert.equal(result.recorded_retries,1);
  assert.equal(result.model_ms,300090);
  assert.equal(result.totals.input_partial,true);
  assert.equal(result.totals.cache,0);
  const [first,last]=result.turns[0].requests;
  assert.equal(first.status,'retried');
  assert.equal(first.retry_reason,'read_answer_timeout');
  assert.equal(first.failure,'provider_timeout');
  assert.equal(first.timeout_kind,'deadline');
  assert.equal(first.received_output,false);
  assert.equal(first.first_token_ms,undefined);
  assert.equal(last.status,'finished');
  assert.equal(last.timeout_kind,undefined);
  assert.deepEqual(host.usage('recovered').requests,[first,last]);
  save('idle',[started,finished,retry(attempt_id,'idle'),end('cancelled')]);
  assert.equal(host.usage('idle').requests[0].timeout_kind,'idle');
  for(const [id,events] of [
    ['foreign',[finished,retry('f'.repeat(32))]],
    ['late',[finished,['progress',{}],retry()]],
    ['unknown',[['budget.model_call.finished',{}],retry()]]
  ]){
    save(id,[started,...events,end('completed')]);
    assert.equal(host.usage(id).recorded_retries,0);
    assert.equal(host.usage(id).requests[0].failure,undefined);
  }
});

test('cancellation immediately after closing a call leaves the provider outcome unconfirmed', t => {
  const {host,save}=fixture(t);
  const closed=[['budget.model_call.started',{attempt_id,at_ms:10}],
    ['budget.model_call.finished',{attempt_id,at_ms:2979}]];
  save('stopped',[...closed,end('cancelled')]);
  const result=host.usage('stopped');
  assert.equal(result.requests[0].status,'unconfirmed');
  assert.equal(result.model_ms,2969);
  assert.equal(result.recorded_retries,0);
  save('later',[...closed,['progress',{}],end('cancelled')]);
  assert.equal(host.usage('later').requests[0].status,'finished');
});

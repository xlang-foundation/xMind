// Read-only integration check. Requires an idle session and the repository's
// editor test dependencies. No provider, SQLite or message-history access.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {isDeepStrictEqual} from 'node:util';
import {readSessionUsage,readTurnOutcomes} from './application-client-v1.mjs';
const require=createRequire(import.meta.url);
const Ajv=require('../extensions/vscode/node_modules/ajv');
const validate=new Ajv({strict:false}).compile(require('../doc/session-usage-v1.schema.json'));
const [program,port,workspace,session,mode,...extra]=process.argv.slice(2);
assert.ok((mode===undefined||mode==='--outcomes')&&!extra.length,'Unexpected verification option');
assert.ok(program&&workspace&&process.env.XMIND_AUTH_TOKEN&&/^\d+$/.test(port)&&/^[\w-]{1,128}$/.test(session||''));
function lookup(...args){
  const result=spawnSync(program,['--port',port,'--workspace',workspace,...args,'--json'],{
    input:'',encoding:'utf8',timeout:30000,maxBuffer:64*1024*1024
  });
  if(args[0]==='outcomes'&&result.status===3&&result.stderr.trim()==='workspace_denied'&&!result.stdout){
    return null;
  }
  assert.equal(result.status,0,'CLI lookup failed for '+args.join(' '));
  const lines=result.stdout.trimEnd().split('\n');
  assert.equal(lines.length,1);
  return JSON.parse(lines[0]);
}
const caps=lookup('capabilities');
assert.ok(caps.json_commands.includes('usage'));
const report=lookup('usage',session);
assert.ok(validate(report),'Usage snapshot failed schema validation');
assert.equal(report.session_id,session);
assert.equal(report.workspace_id,caps.workspace.workspace_id);
const {turns,summary}=report;
const fields=['http_status','provider_error_code','retry_at_ms','content_state'];
assert.ok(turns.every(t=>t.requests.every(r=>fields.every(key=>!Object.hasOwn(r,key)))));
if(caps.features?.usage_diagnostics===true){
  const extended=lookup('usage',session,'--diagnostics');
  assert.ok(validate(extended),'Diagnostic snapshot failed schema validation');
  const hosted=await readSessionUsage({program,port:Number(port),workspace,token:process.env.XMIND_AUTH_TOKEN,
    validateUsage:validate,diagnostics:true},session);
  assert.deepEqual(hosted,extended,'Host and CLI diagnostics differ');
  let count=0,empty=0;
  for(const turn of extended.turns)for(const row of turn.requests){
    if(Object.hasOwn(row,'content_state')){
      assert.equal(row.action_error,'empty');
      assert.ok(['stream','json'].includes(row.response_format));
      assert.ok(['empty','missing','null','whitespace'].includes(row.content_state));
      assert.ok((row.status==='retried'&&row.retry_reason==='incomplete_action')||
                (row.status==='failed'&&row.failure==='provider_incomplete_action'));
      assert.ok(!Object.hasOwn(row,'http_status'));
      // Only the shape is diagnostic. Compare original and retry formats,
      // timings and all reported usage against the standard snapshot below.
      delete row.content_state;
      empty++;
    }
    if(!Object.hasOwn(row,'http_status'))continue;
    assert.equal(turn.state,'failed');
    assert.equal(turn.failure_reason,'provider_http_error');
    assert.equal(row,turn.requests.at(-1));
    count++;
    for(const key of fields)delete row[key];
  }
  assert.deepEqual(extended,report,'Diagnostics changed the original idle snapshot');
  console.log('Verified HTTP diagnostics on',count,'requests and content states on',empty,'requests.');
}
if(caps.features?.usage_timing===true){
  const timed=lookup('usage',session,'--timing');
  assert.ok(validate(timed),'Timing snapshot failed schema validation');
  function checkTiming(summary,group){
    const readings=group.flatMap(t=>t.requests.map((r,i)=>({...r,run_id:t.run_id,request:i+1})))
      .filter(r=>Number.isSafeInteger(r.ttft)&&(r.ms===undefined||r.ttft<=r.ms));
    const paired=readings.filter(r=>Number.isSafeInteger(r.ms));
    const max=readings.reduce((best,r)=>!best||r.ttft>best.ttft?r:best,null);
    assert.deepEqual(summary.timing,{
      paired_requests:paired.length,
      to_first_token_ms:paired.length?paired.reduce((sum,r)=>sum+r.ttft,0):null,
      after_first_token_ms:paired.length?paired.reduce((sum,r)=>sum+r.ms-r.ttft,0):null,
      longest_wait:max?{run_id:max.run_id,request:max.request,ttft_ms:max.ttft}:null
    });
    delete summary.timing;
  }
  checkTiming(timed.summary,timed.turns);
  for(const turn of timed.turns)checkTiming(turn.summary,[turn]);
  assert.deepEqual(timed,report,'Timing changed the original idle snapshot');
  console.log('Verified timing across',turns.length,'turns.');
}
assert.ok(turns.every(t=>t.requests.every(r=>!Object.hasOwn(r,'limits'))));
if(caps.features?.usage_limits===true){
  const extended=lookup('usage',session,'--limits');
  assert.ok(validate(extended),'Extended snapshot failed schema validation');
  let recorded=0;
  for(const turn of extended.turns)for(const row of turn.requests){
    if(!row.limits)continue;
    const {first_output_ms,deadline_ms,remaining_ms,run_ms}=row.limits;
    assert.ok(first_output_ms===undefined||first_output_ms<=deadline_ms);
    assert.ok(deadline_ms<=remaining_ms&&remaining_ms<=run_ms);
    recorded++;
    delete row.limits;
  }
  assert.deepEqual(extended,report,'Usage changed between the two idle snapshots');
  console.log('Verified dispatch limits on',recorded,'of',summary.requests,'requests.');
}
assert.equal(new Set(turns.map(t=>t.run_id)).size,turns.length);
assert.equal(summary.turns,turns.length);
for(const state of ['failed','cancelled'])
  assert.equal(summary[state],turns.filter(t=>t.state===state).length);
function checkSum(metric,items,key){
  const rows=items.filter(r=>Number.isSafeInteger(r[key]));
  const value=rows.length?rows.reduce((n,r)=>n+BigInt(r[key]),0n):null;
  assert.equal(metric.value,value===null?null:Number(value));
  assert.equal(metric.reported,rows.length);
  assert.equal(metric.partial,rows.length!==items.length||rows.some(r=>r[key+'_partial']));
}
function verify(s,rows){
  assert.equal(s.requests,rows.length);
  assert.equal(s.retries,rows.filter(r=>r.kind==='retry').length);
  for(const field of ['input','output','cache','total'])checkSum(s[field],rows,field);
  checkSum(s.model_ms,rows,'ms');
  const paired=rows.filter(r=>!r.input_partial&&Number.isSafeInteger(r.input)&&Number.isSafeInteger(r.cache));
  const input=paired.reduce((sum,r)=>sum+r.input,0);
  const cache=paired.reduce((sum,r)=>sum+r.cache,0);
  assert.equal(s.cache_rate_requests,paired.length);
  assert.equal(s.cache_rate_percent,input?100*cache/input:null);
}
for(const turn of turns)verify(turn.summary,turn.requests);
verify(summary,turns.flatMap(t=>t.requests));
checkSum(summary.elapsed_ms,turns.map(t=>({ms:t.summary.elapsed_ms.value})),'ms');
console.log('Verified',summary.turns,'turns and',summary.requests,'requests with',summary.total.reported,'reported totals.');
if(mode==='--outcomes'){
  assert.ok(caps.json_commands.includes('outcomes') && turns.length>0);
  const connection={program,port:Number(port),workspace,token:process.env.XMIND_AUTH_TOKEN};
  const hosted=await readSessionUsage({...connection,validateUsage:validate},session);
  assert.ok(isDeepStrictEqual(hosted,report),'Host and CLI usage differ');
  const seen=new Set();
  const commands=[],denied=[];
  for(const {run_id,state} of turns){
    assert.ok(['completed','failed','cancelled'].includes(state),'Expected an idle session');
    const result=lookup('outcomes',run_id);
    if(result===null){denied.push(run_id);continue;}
    const host=await readTurnOutcomes({...connection,checkpoint:{session_id:session,run_id},terminal:'run.'+state});
    assert.ok(isDeepStrictEqual(host,result),'Host and CLI outcomes differ');
    for(const row of result.operations){
      assert.ok(!seen.has(row.operation_id),'Operation repeated across turns');
      seen.add(row.operation_id);
      if(!row.process)continue;
      const {exit_code,reported_tests:tests}=row.process;
      commands.push({exit_code,total:tests?.total??null,passed:tests?.passed??null,failed:tests?.failed??null});
    }
  }
  assert.ok(isDeepStrictEqual(lookup('usage',session),report),'Session changed during verification');
  console.log(JSON.stringify({verifiedTurns:turns.length-denied.length,denied,operations:seen.size,commands,failedTurns:summary.failed,retries:summary.retries,
    modelMs:summary.model_ms.value,turnMs:summary.elapsed_ms.value,input:summary.input.value,output:summary.output.value,cache:summary.cache.value,total:summary.total.value}));
  assert.equal(denied.length,0,'Incomplete outcome coverage due to workspace identity mismatch');
}

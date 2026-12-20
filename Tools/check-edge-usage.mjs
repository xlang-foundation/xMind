// For a trusted local benchmark with sequential calls, including provider failures.
// Pass an already connected Playwright Edge page. Read only outcome, timing and token
// fields from the journal. Do not use browser API responses as ground truth.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';

// Recognize settled, local-only server turns without granting an exemption
// to arbitrary tool activity or to a provider call with lost accounting.
function serverTurn(db,id,state){
  const events=db.prepare(`SELECT kind,json_extract(payload,'$.name') name,
    json_extract(payload,'$.arguments.action') action,json_extract(payload,'$.arguments.port') port,
    json_extract(payload,'$.activity_id') activity,json_extract(payload,'$.operation_id') operation,
    json_extract(payload,'$.reason') reason,json_extract(payload,'$.port') target
    FROM events WHERE run_id=? ORDER BY seq`).all(id);
  const start=events[2];
  if(start?.kind!=='tool.started'||start.name!=='dev_server')return false;
  const {action,port,activity}=start;
  assert.ok(activity&&Number.isInteger(port)&&port>=1024&&port<=65535);
  const failed=state==='failed',launch=action==='start';
  const expected=['run.queued','run.running','tool.started'];
  if(failed){
    assert.equal(action,'status');
    assert.equal(events.at(-1).reason,'no_server_in_session');
    assert.equal(events.at(-1).target,port);
    expected.push('tool.failed','run.failed');
  }else{
    assert.equal(state,'completed');
    assert.ok(['start','status','stop'].includes(action));
    if(launch)expected.push('operation.awaiting_approval','operation.ready','operation.executing');
    expected.push('tool.completed','conversation.assistant','run.completed');
    if(launch)expected.push('operation.succeeded');
  }
  assert.deepEqual(events.map(e=>e.kind),expected);
  for(const event of events){
    if(event.kind.startsWith('operation.'))assert.equal(event.operation,activity);
    if(!event.kind.startsWith('tool.'))continue;
    assert.equal(event.name,'dev_server');
    assert.equal(event.action,action);
    assert.equal(event.port,port);
    assert.equal(event.activity,activity);
    assert.equal(event.operation,activity);
  }
  const ops=db.prepare('SELECT id,tool,state FROM operations WHERE run_id=?').all(id);
  assert.equal(ops.length,launch?1:0);
  if(launch)assert.deepEqual({...ops[0]},{id:activity,tool:'run_process',state:'succeeded'});
  return true;
}

export function ledger(file,session,verifiedLocalRuns=new Set()){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('BEGIN');
    const runs=db.prepare('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid').all(session);
    assert.ok(runs.length);
    const events=db.prepare(`SELECT seq,kind,json_extract(payload,'$.attempt_id') attempt,
      json_type(payload,'$.was_started') was_started,json_extract(payload,'$.reason') reason,
      json_extract(payload,'$.rejected_attempt') rejected,json_extract(payload,'$.received_output') received,
      json_extract(payload,'$.at_ms') at_ms,json_extract(payload,'$.elapsed_ms') elapsed,
      json_extract(payload,'$.first_token_ms') first_ms,json_extract(payload,'$.prompt_tokens') input,
      json_extract(payload,'$.completion_tokens') output,
      json_extract(payload,'$.prompt_tokens_details.cached_tokens') cache
      FROM events WHERE run_id=? AND kind IN
      ('budget.model_call.started','model.usage','budget.model_call.finished','budget.model_call.interrupted',
       'agent.read_answer_retry') ORDER BY seq`);
    const clock=db.prepare(`SELECT c.updated_ms-json_extract(e.payload,'$.started_ms') elapsed,
      (SELECT count(*) FROM events WHERE run_id=c.run_id AND kind IN
       ('agent.incomplete_action_retry','agent.read_answer_retry','agent.command_evidence_required',
        'agent.browser_evidence_required','agent.provider_context_retry')) retries
      FROM run_status_clock c JOIN events e ON e.run_id=c.run_id
      WHERE c.run_id=? AND e.kind='run.running'`);
    // Journal sequence numbers are shared across sessions.
    const previous=db.prepare('SELECT max(seq) seq FROM events WHERE run_id=? AND seq<?');
    const emptyReply=db.prepare(`SELECT kind,json_extract(payload,'$.content_state') shape
      FROM events WHERE run_id=? AND seq>? AND seq<? AND kind IN ('agent.empty_stream','agent.empty_document')`);
    const outcome=db.prepare(`SELECT kind,json_extract(payload,'$.action_error') error,
      json_extract(payload,'$.first_token_ms') first_ms,json_extract(payload,'$.received_output') received,
      json_extract(payload,'$.elapsed_ms') elapsed,
      json_extract(payload,'$.reason') reason,json_extract(payload,'$.rejected_attempt') rejected,
      json_extract(payload,'$.status') status,json_extract(payload,'$.protocol_error_code') protocol
      FROM events WHERE run_id=? AND seq>? ORDER BY seq LIMIT 1`);
    const responses=db.prepare(`SELECT json_extract(payload,'$.status') status
      FROM events WHERE run_id=? AND seq>? AND seq<? AND kind='model.http_response'`);
    return runs.map(({id,state})=>{
      assert.ok(['completed','failed','cancelled'].includes(state),'Wait until all turns settle');
      const calls=[],rows=events.all(id);
      if(!rows.length&&!verifiedLocalRuns.has(id)&&!serverTurn(db,id,state)){
        // A local clarification can finish before provider dispatch.
        const kinds=db.prepare('SELECT kind FROM events WHERE run_id=? ORDER BY seq').all(id);
        const expected=['run.queued','run.running','conversation.assistant','run.completed'];
        if(kinds[2]?.kind==='agent.repository_instructions')expected.splice(2,0,'agent.repository_instructions');
        assert.deepEqual(kinds.map(e=>e.kind),expected,
          'Unexpected turn without model records');
      }
      for(let i=0;i<rows.length;){
        const start=rows[i++];
        assert.equal(start.kind,'budget.model_call.started');
        const usage=rows[i]?.kind==='model.usage'?rows[i++]:null;
        const end=rows[i++];
        const interrupted=end?.kind==='budget.model_call.interrupted';
        if(!interrupted)assert.equal(end?.kind,'budget.model_call.finished');
        assert.ok(start.attempt && start.attempt===end.attempt);
        const next=outcome.get(id,end.seq);
        const failure=next?.kind==='run.failed'?next.reason:null;
        const labels=[];
        if(interrupted){
          assert.equal(end.was_started,'true');
          assert.equal(end.reason,'server_restart');
          assert.equal(state,'failed');
          assert.equal(i,rows.length);
          assert.equal(failure,'server_restart');
          assert.equal(end.first_ms,null);
          assert.equal(end.elapsed,null);
          labels.push('Interrupted');
        }
        const transportFailure=failure==='provider_transport_error';
        if(transportFailure){
          assert.equal(state,'failed');
          assert.equal(i,rows.length,'Transport failure must end the last attempt');
          labels.push('Failed','Provider connection failed');
        }
        const providerFailure=failure==='provider_http_error'||failure==='provider_protocol_error';
        if(providerFailure){
          assert.equal(state,'failed');
          assert.equal(i,rows.length,'Failure must terminate the last attempt');
          const response=responses.all(id,start.seq,end.seq);
          assert.equal(response.length,1,'Require one HTTP response on the failed attempt');
          if(failure==='provider_http_error'){
            assert.ok(Number.isInteger(next.status)&&next.status>=400&&next.status<=599,'Invalid HTTP error status');
            assert.equal(response[0].status,next.status,'HTTP error status mismatch');
            labels.push('Failed','Provider HTTP error','HTTP '+next.status);
          }else{
            // Only the observed stream failure is independently verified here.
            // Never derive expected UI text from arbitrary provider strings.
            assert.ok(next.protocol==='chat_stream_error','Unverified protocol failure');
            assert.equal(response[0].status,200,'Expected successful HTTP transport');
            labels.push('Failed','Provider stream error');
          }
        }
        if(rows[i]?.kind==='agent.read_answer_retry'){
          const retry=rows[i++];
          assert.equal(previous.get(id,retry.seq).seq,end.seq,'Retry must follow the rejected attempt');
          assert.equal(retry.rejected,start.attempt);
          assert.equal(retry.received,0);
          assert.equal(end.first_ms,null);
          assert.equal(rows[i]?.kind,'budget.model_call.started');
        }else if(!usage)assert.ok(i===rows.length&&(state==='cancelled'||(state==='failed'&&
          (failure==='provider_timeout'||providerFailure||transportFailure||interrupted))),
          'Unexpected missing provider receipt');
        const {input,output,cache}=usage??{input:null,output:null,cache:null};
        if(!interrupted&&end.elapsed===null)assert.ok([start.at_ms,end.at_ms].every(Number.isSafeInteger));
        assert.ok(end.first_ms===null||(Number.isSafeInteger(end.first_ms)&&end.first_ms>=0));
        // Recovery wall time includes downtime and cannot time the provider.
        const ms=interrupted?null:end.elapsed??(end.at_ms-start.at_ms);
        if(!interrupted)assert.ok(Number.isSafeInteger(ms)&&ms>=0);
        if(usage){
          assert.ok([input,output].every(n=>Number.isSafeInteger(n)&&n>=0));
          assert.ok(cache===null||(Number.isSafeInteger(cache)&&cache>=0&&cache<=input));
        }
        let first=end.first_ms;
        const empty=emptyReply.all(id,start.seq,end.seq);
        assert.ok(empty.length<=1,'Ambiguous empty response');
        if(failure==='provider_timeout'){
          assert.equal(i,rows.length,'Timeout must terminate the last attempt');
          assert.equal(state,'failed');
          labels.push('Failed','Provider timeout');
          // A timeout after streaming has a real TTFT even if the provider
          // never sent a usage frame. Never attribute it to an earlier call.
          if(next.first_ms!==null){
            assert.equal(next.received,1);
            assert.ok(Number.isSafeInteger(next.elapsed)&&next.first_ms<=next.elapsed);
            if(first!==null)assert.equal(first,next.first_ms);
            first=next.first_ms;
          }
        }else if(next?.rejected===start.attempt&&['agent.incomplete_action_retry','run.failed'].includes(next.kind)){
          first??=next.first_ms;
        }
        assert.ok(first===null||(Number.isSafeInteger(first)&&first>=0));
        if(empty.length&&next?.error==='empty'){
          const {kind,shape}=empty[0];
          const shapes=new Map([['empty','empty string'],['null','null content'],['missing','no content field'],
            ['whitespace','whitespace only']]);
          assert.ok(shapes.has(shape),'Unknown empty content state');
          if(next.kind==='agent.incomplete_action_retry'){
            assert.equal(next.rejected,start.attempt);
            labels.push('Retried');
          }else{
            assert.equal(next.kind,'run.failed');
            assert.equal(next.reason,'provider_incomplete_action');
            labels.push('Failed');
          }
          labels.push((kind==='agent.empty_stream'?'Stream':'JSON response')+' returned '+shapes.get(shape));
        }
        calls.push({input,output,cache,ms,first,labels});
      }
      const times=clock.all(id);
      assert.equal(times.length,1,'Require a single execution interval');
      const [{elapsed,retries}]=times;
      assert.ok(Number.isSafeInteger(elapsed)&&elapsed>=0);
      return {state,calls,elapsed,retries};
    });
  }finally{db.close()}
}
const count=n=>n.toLocaleString('en-US');
const duration=ms=>ms===null?'—':ms<59995?(Math.round(ms/10)/100).toFixed(2)+'s':
  Math.floor(Math.round(ms/100)/600)+'m '+((Math.round(ms/100)%600)/10).toFixed(1)+'s';
const sum=(calls,key)=>calls.reduce((total,c)=>total+(c[key]??0),0);
function measured(calls,key,format=count){
  const reported=calls.filter(c=>c[key]!==null);
  if(!reported.length)return '—';
  return (reported.length<calls.length?'≥':'')+format(sum(reported,key));
}
const modelTime=calls=>measured(calls,'ms',duration);
const cells=calls=>[...['input','output','cache'].map(k=>measured(calls,k)),modelTime(calls)];

export async function checkEdgeUsage(page,file,session){
  return checkUsage(page,file,session,'#details-metrics');
}

// The installed editor uses a disclosure instead of the browser tab. Run
// the same independent checks on the actual webview, including older turns.
export async function checkEditorUsage(frame,file,session){
  return checkUsage(frame,file,session,'#editor-metrics:not([open]) > summary');
}

async function checkUsage(page,file,session,opener){
  const turns=ledger(file,session);
  assert.equal(await page.locator('#sessions').inputValue(),session);
  if(!await page.locator('#inspector-metrics').isVisible())await page.locator(opener).click();
  const panel=page.locator('#inspector-metrics');
  await panel.locator('.session-stat-grid').first().waitFor();
  const grid=await panel.locator('.session-stat-grid > div').evaluateAll(nodes=>
    Object.fromEntries(nodes.map(n=>[n.querySelector('dt').innerText,n.querySelector('dd').innerText])));
  const calls=turns.flatMap(t=>t.calls).map(c=>({...c,total:c.input===null?null:c.input+c.output}));
  const expected={Turns:turns.length,Requests:calls.length,
    Retries:turns.reduce((sum,t)=>sum+t.retries,0),
    'Failed turns':turns.filter(t=>t.state==='failed').length,
    'Cancelled turns':turns.filter(t=>t.state==='cancelled').length,
    Input:measured(calls,'input'),Output:measured(calls,'output'),'Total tokens':measured(calls,'total'),'Cached input':measured(calls,'cache')};
  for(const [key,n] of Object.entries(expected))assert.equal(grid[key],typeof n==='number'?count(n):n,key);
  const modelMs=calls.length&&calls.every(c=>c.ms!==null)?sum(calls,'ms'):null;
  assert.equal(grid['Model time'],modelTime(calls));
  const missing=calls.filter(c=>c.cache===null).length;
  if(missing&&calls.length>1){
    const zero=calls.filter(c=>c.cache===0).length;
    const note='Cache counts · '+count(calls.length-missing-zero)+' positive · '+count(zero)+' zero · '+count(missing)+' unavailable';
    assert.ok((await panel.innerText()).includes(note),note);
  }
  const wall=turns.reduce((sum,t)=>sum+t.elapsed,0);
  assert.equal(await panel.locator('.usage-wall').innerText(),'Total turn time '+duration(wall));
  const older=panel.locator('button.older-turns'),details=panel.locator('details.turn-usage');
  while(await details.count()<turns.length){
    const before=await details.count();
    await older.click();
    assert.ok(await details.count()>before);
  }
  assert.equal(await details.count(),turns.length);
  for(const [index,turn] of turns.entries()){
    const detail=details.nth(turns.length-index-1);
    if(!await detail.evaluate(d=>d.open))await detail.locator('summary').click();
    const table=detail.locator('table');
    if(!turn.calls.length){
      const summary=await detail.locator('summary').innerText();
      const label=turn.state==='completed'?'0 model requests':
        (turn.state==='failed'?'Failed':'Cancelled')+' · 0 requests';
      assert.ok(summary.includes('Turn '+(index+1)+' · '+label));
      assert.ok(summary.includes('Time '+duration(turn.elapsed)));
      assert.ok((await detail.innerText()).includes('No model request was recorded for this turn.'));
      assert.equal(await table.count(),0);
      continue;
    }
    const label='Turn '+(index+1)+' · '+turn.state+' · Elapsed '+duration(turn.elapsed)+' · Model '+modelTime(turn.calls);
    assert.ok((await detail.innerText()).includes(label),label);
    assert.equal(await table.getAttribute('aria-label'),'Requests for turn '+(index+1));
    const rows=await table.locator('tbody tr,tfoot tr').evaluateAll(nodes=>
      nodes.map(n=>Array.from(n.cells,c=>c.innerText)));
    assert.deepEqual(rows,[...turn.calls.map((c,i)=>[String(i+1),...cells([c])]),
      ['All',...cells(turn.calls)]],'Turn '+(index+1));
    const metadata=await detail.locator('.request-meta').allInnerTexts();
    assert.equal(metadata.length,turn.calls.length);
    turn.calls.forEach((c,i)=>{
      const fields=metadata[i].split(' · ');
      for(const field of ['TTFT '+duration(c.first),...c.labels])
        assert.ok(fields.includes(field),'Turn '+(index+1)+' request '+(i+1)+' missing '+field);
    });
  }
  return {...expected,modelMs,wallMs:wall};
}

// Sample while a foreground benchmark turn is awaiting provider output.
// The caller owns the Edge page and the submission. Never send or retry here.
export async function checkEdgeActivityClock(page,file,session,run){
  assert.equal(await page.locator('#sessions').inputValue(),session);
  assert.equal(await page.locator('#runs').inputValue(),run);
  const samples=await sampleActivityClock(page);
  assert.equal(await page.locator('#sessions').inputValue(),session);
  assert.equal(await page.locator('#runs').inputValue(),run);
  return verifyActivityClock(file,run,samples);
}

export function verifyActivityClock(file,run,samples){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    const rows=db.prepare(`SELECT kind,json_extract(payload,'$.started_ms') started,
        json_extract(payload,'$.at_ms') at_ms FROM events WHERE run_id=?
        AND kind IN ('run.running','budget.model_call.started') ORDER BY seq`).all(run);
    const [turn,...calls]=rows;
    assert.equal(turn?.kind,'run.running');
    assert.ok(Number.isSafeInteger(turn.started));
    assert.ok(calls.every(c=>c.kind==='budget.model_call.started'&&Number.isSafeInteger(c.at_ms)));
    let lastTick=0,prior=-1,maxGap=0,modelSamples=0;
    for(const sample of samples){
      assert.ok(sample.elapsed>=prior,'Elapsed time went backwards');
      assert.ok(Math.abs(sample.at-turn.started-1000*sample.elapsed)<=2000,'Turn clock drift');
      maxGap=Math.max(maxGap,sample.ms-lastTick);
      if(sample.elapsed!==prior){prior=sample.elapsed;lastTick=sample.ms;}
      if(sample.model===null||sample.request===null)continue;
      const call=calls[sample.request-1];
      assert.ok(call,'Unknown model request');
      assert.ok(Math.abs(sample.at-call.at_ms-1000*sample.model)<=2000,'Model clock drift');
      modelSamples++;
    }
    assert.ok(modelSamples>0,'No visible model timer');
    assert.ok(maxGap<=2000,'Elapsed time refresh exceeded two seconds');
    return {maxGapMs:Math.ceil(maxGap),modelSamples,first:samples[0].elapsed,last:samples.at(-1).elapsed};
  }finally{db.close()}
}

export async function sampleActivityClock(page){
  await page.locator('#details-activity').click();
  const clock=page.locator('.activity-now + .activity-time');
  await clock.waitFor({state:'visible'});
  return clock.evaluate(async node=>{
    const start=performance.now(),ticks=[];
    for(;;){
      const ms=performance.now()-start;
      if(!node.isConnected||!node.getClientRects().length)throw Error('Activity timer disappeared');
      const turn=node.innerText.match(/^Elapsed (\d+)s/);
      const call=document.querySelector('#model-call-clock');
      const model=call?.getClientRects().length&&call.innerText.match(/^Model call (\d+)s/);
      const request=node.innerText.match(/Request (\d+)/);
      if(!turn)throw Error('Missing elapsed time');
      ticks.push({ms,at:Date.now(),elapsed:Number(turn[1]),model:model?Number(model[1]):null,
                  request:request?Number(request[1]):null});
      if(ms>=15000)return ticks;
      await new Promise(resolve=>setTimeout(resolve,80));
    }
  });
}

// For a trusted local benchmark with sequential, fully metered model calls.
// Pass an already connected Playwright Edge page. Read only timing and token
// fields from the journal. Do not use browser API responses as ground truth.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';

function ledger(file,session){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('BEGIN');
    const runs=db.prepare('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid').all(session);
    assert.ok(runs.length);
    const events=db.prepare(`SELECT kind,json_extract(payload,'$.attempt_id') attempt,
      json_extract(payload,'$.at_ms') at_ms,json_extract(payload,'$.elapsed_ms') elapsed,
      json_extract(payload,'$.first_token_ms') first_ms,json_extract(payload,'$.prompt_tokens') input,
      json_extract(payload,'$.completion_tokens') output,
      json_extract(payload,'$.prompt_tokens_details.cached_tokens') cache
      FROM events WHERE run_id=? AND kind IN
      ('budget.model_call.started','model.usage','budget.model_call.finished') ORDER BY seq`);
    const clock=db.prepare(`SELECT c.updated_ms-json_extract(e.payload,'$.started_ms') elapsed,
      (SELECT count(*) FROM events WHERE run_id=c.run_id AND kind='agent.incomplete_action_retry') retries
      FROM run_status_clock c JOIN events e ON e.run_id=c.run_id
      WHERE c.run_id=? AND e.kind='run.running'`);
    return runs.map(({id,state})=>{
      assert.ok(['completed','failed','cancelled'].includes(state),'Wait until all turns settle');
      const calls=[],rows=events.all(id);
      assert.ok(rows.length && rows.length%3===0,'Require complete metered calls');
      for(let i=0;i<rows.length;i+=3){
        const [start,usage,end]=rows.slice(i,i+3);
        assert.deepEqual([start.kind,usage.kind,end.kind],
          ['budget.model_call.started','model.usage','budget.model_call.finished']);
        assert.ok(start.attempt && start.attempt===end.attempt);
        const {input,output,cache}=usage;
        if(end.elapsed===null)assert.ok([start.at_ms,end.at_ms].every(Number.isSafeInteger));
        assert.ok(end.first_ms===null||(Number.isSafeInteger(end.first_ms)&&end.first_ms>=0));
        const ms=end.elapsed??(end.at_ms-start.at_ms);
        assert.ok([input,output,cache,ms].every(n=>Number.isSafeInteger(n)&&n>=0));
        assert.ok(cache<=input);
        calls.push({input,output,cache,ms,first:end.first_ms});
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
const totals=calls=>calls.reduce((sum,c)=>{
  for(const k of Object.keys(sum))sum[k]+=c[k];
  return sum;
},{input:0,output:0,cache:0,ms:0});
const cells=c=>[count(c.input),count(c.output),count(c.cache),duration(c.ms)];

export async function checkEdgeUsage(page,file,session){
  const turns=ledger(file,session);
  assert.equal(await page.locator('#sessions').inputValue(),session);
  await page.locator('#details-metrics').click();
  const panel=page.locator('#inspector-metrics');
  await panel.locator('.session-stat-grid').first().waitFor();
  const grid=await panel.locator('.session-stat-grid > div').evaluateAll(nodes=>
    Object.fromEntries(nodes.map(n=>[n.querySelector('dt').innerText,n.querySelector('dd').innerText])));
  const calls=turns.flatMap(t=>t.calls),all=totals(calls);
  const expected={Turns:turns.length,Requests:calls.length,
    Retries:turns.reduce((sum,t)=>sum+t.retries,0),
    'Failed turns':turns.filter(t=>t.state==='failed').length,
    'Cancelled turns':turns.filter(t=>t.state==='cancelled').length,
    Input:all.input,Output:all.output,'Total tokens':all.input+all.output,'Cached input':all.cache};
  for(const [key,n] of Object.entries(expected))assert.equal(grid[key],count(n),key);
  assert.equal(grid['Model time'],duration(all.ms));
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
    const label='Turn '+(index+1)+' · '+turn.state+' · Elapsed '+duration(turn.elapsed)+' · Model '+duration(totals(turn.calls).ms);
    assert.ok((await detail.innerText()).includes(label),label);
    const table=detail.locator('table');
    assert.equal(await table.getAttribute('aria-label'),'Requests for turn '+(index+1));
    const rows=await table.locator('tbody tr,tfoot tr').evaluateAll(nodes=>
      nodes.map(n=>Array.from(n.cells,c=>c.innerText)));
    assert.deepEqual(rows,[...turn.calls.map((c,i)=>[String(i+1),...cells(c)]),
      ['All',...cells(totals(turn.calls))]],'Turn '+(index+1));
    const metadata=await detail.locator('.request-meta').allInnerTexts();
    assert.equal(metadata.length,turn.calls.length);
    turn.calls.forEach((c,i)=>assert.ok(metadata[i].split(' · ').includes('TTFT '+duration(c.first)),
      'First token timing for turn '+(index+1)+' request '+(i+1)));
  }
  return {...expected,modelMs:all.ms,wallMs:wall};
}

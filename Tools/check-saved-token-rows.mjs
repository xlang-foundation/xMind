// Read-only verifier for historical sequential OpenAI-compatible turns
// with complete usage and no budget clocks. Do not infer missing timings.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {checkTokenRows} from "./source-handoff.mjs";

const duration=ms=>ms===null?"—":ms<59995?(Math.round(ms/10)/100).toFixed(2)+"s":
  Math.floor(Math.round(ms/100)/600)+"m "+((Math.round(ms/100)%600)/10).toFixed(1)+"s";

function receipts(file,session){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec("BEGIN");
    assert.ok(db.prepare("SELECT id FROM sessions WHERE id=? AND id NOT IN (SELECT id FROM deleted_sessions)").get(session));
    const runs=db.prepare("SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid").all(session);
    assert.ok(runs.length);
    const events=db.prepare(`SELECT kind,json_extract(payload,'$.attempt_id') attempt,
      json_extract(payload,'$.status') status,json_extract(payload,'$.at_ms') clock,
      json_extract(payload,'$.prompt_tokens') input,json_extract(payload,'$.completion_tokens') output,
      json_extract(payload,'$.total_tokens') total,json_extract(payload,'$.prompt_tokens_details.cached_tokens') cache
      FROM events WHERE run_id=? AND kind IN ('budget.model_call.started','budget.model_call.finished',
      'budget.model_call.interrupted','model.http_response','model.usage') ORDER BY seq`);
    const timing=db.prepare(`SELECT json_extract(actual_assistant_json,'$.elapsed_ms') ms,
      json_extract(actual_assistant_json,'$.first_token_ms') first FROM agent_model_call_reservations
      WHERE root_run_id=? AND attempt_id=? AND state='finished'`);
    const seen=new Set();
    return runs.map(({id,state})=>{
      assert.ok(["completed","failed","cancelled"].includes(state));
      const rows=events.all(id),calls=[];
      assert.ok(rows.length>0&&rows.length%4===0);
      for(let i=0;i<rows.length;i+=4){
        const group=rows.slice(i,i+4);
        assert.deepEqual(group.map(r=>r.kind),["budget.model_call.started","model.http_response","model.usage","budget.model_call.finished"]);
        const [start,response,usage,end]=group;
        assert.equal(response.status,200);
        assert.ok(start.attempt&&start.attempt===end.attempt&&!seen.has(start.attempt));
        seen.add(start.attempt);
        assert.equal(start.clock,null);
        assert.equal(end.clock,null);
        const {input,output,total,cache}=usage;
        assert.ok([input,output,cache].every(n=>Number.isSafeInteger(n)&&n>=0));
        assert.ok(cache<=input&&total===input+output);
        const {ms,first}=timing.get(id,start.attempt);
        assert.ok(ms===null||(Number.isSafeInteger(ms)&&ms>=0));
        assert.ok(first===null||(Number.isSafeInteger(first)&&first>=0&&ms!==null&&first<=ms));
        calls.push({tokens:[input,output,cache],ms,first});
      }
      return calls;
    });
  }finally{db.close()}
}

export async function checkSavedTokenRows(page,file,session){
  assert.match(session,/^[0-9a-f]{32}$/);
  const turns=receipts(file,session);
  await page.locator("#session-filter").fill(session);
  await page.locator('.session-row[data-session-id="'+session+'"] .conversation-link').click();
  for(let pass=0;pass<2;pass++){
    if(pass)await page.reload();
    await page.waitForFunction(id=>document.querySelector("#sessions")?.value===id,session);
    await checkTokenRows(page,turns.map(rows=>rows.map(r=>r.tokens)));
    const panel=page.locator("#inspector-metrics");
    for(const [index,calls] of turns.entries()){
      const detail=panel.locator("details.turn-usage").nth(turns.length-index-1);
      const times=await detail.locator("tbody tr td:last-child").allInnerTexts();
      assert.deepEqual(times,calls.map(r=>duration(r.ms)));
      const labels=await detail.locator(".request-meta").allInnerTexts();
      assert.equal(labels.length,calls.length);
      calls.forEach((r,i)=>assert.ok(labels[i].split(" · ").includes("TTFT "+duration(r.first))));
    }
    assert.deepEqual(receipts(file,session),turns);
  }
  console.log("SAVED RECEIPTS PASS",turns.length,turns.flat().length,turns.flat().filter(r=>r.ms!==null).length);
}

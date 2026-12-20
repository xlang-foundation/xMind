// Real Vue source, disposable callers and a concurrent edit. Only xMind
// proposes and applies the two reviewed changes in the existing workspace.
import assert from "node:assert/strict";
import {closeSync,constants,fstatSync,openSync,readFileSync,realpathSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";
import {runInNewContext} from "node:vm";

// Numeric counts only, from the first 13 requests in a saved CantorServe
// session. Omit cache on requests 4 and 10 to test incomplete coverage.
const samples=[
  [[1176,87,0],[1707,49,0],[1902,50,1705],[2247,269,null],[2273,512,0],[2441,327,0]],
  [[2823,171,0],[3049,69,0],[3253,72,3047],[3395,60,null]],
  [[3736,186,3393],[4279,50,0],[4746,38,0]]
];

export async function checkTokenRows(page,turns){
  await page.locator("#details-metrics").click();
  const panel=page.locator("#inspector-metrics");
  const all=turns.flat(),paired=all.filter(r=>r[2]!==null);
  const sum=(rows,i)=>rows.reduce((n,r)=>n+(r[i]??0),0);
  const count=n=>n.toLocaleString("en-US");
  const totals=rows=>[0,1,2].map(i=>{
    const known=rows.filter(r=>r[i]!==null);
    if(!known.length)return "—";
    return (known.length===rows.length?"":"≥")+count(sum(known,i));
  });
  const grid=panel.locator(".session-stat-grid").first();
  await grid.waitFor();
  const stats=await grid.locator(":scope > div").evaluateAll(nodes=>
    Object.fromEntries(nodes.map(n=>[n.querySelector("dt").innerText,n.querySelector("dd").innerText])));
  assert.equal(stats.Requests,count(all.length));
  assert.equal(stats.Turns,count(turns.length));
  assert.deepEqual([stats.Input,stats.Output,stats["Cached input"]],totals(all));
  const knownTotals=all.map(([input,output])=>input===null||output===null?null:input+output);
  const reported=knownTotals.filter(n=>n!==null);
  assert.equal(stats["Total tokens"],reported.length?
    (reported.length===all.length?"":"≥")+count(reported.reduce((a,b)=>a+b,0)):"—");
  assert.equal(stats["Cache hit rate"],(100*sum(paired,2)/sum(paired,0)).toFixed(1)+"%");
  if(paired.length<all.length){
    const zero=paired.filter(r=>r[2]===0).length;
    const note="Cache counts · "+(paired.length-zero)+" positive · "+zero+" zero · "+(all.length-paired.length)+" unavailable";
    assert.ok((await panel.innerText()).includes(note),note);
    assert.ok((await panel.innerText()).includes("Cache rate based on "+paired.length+" of "+all.length+" requests."));
  }
  for(const [index,rows] of turns.entries()){
    const detail=panel.locator("details.turn-usage").nth(turns.length-index-1);
    if(!await detail.evaluate(el=>el.open))await detail.locator("summary").click();
    const table=detail.locator("table");
    assert.equal(await table.getAttribute("aria-label"),"Requests for turn "+(index+1));
    const cells=await table.locator("tbody tr,tfoot tr").evaluateAll(nodes=>
      nodes.map(n=>Array.from(n.cells,c=>c.innerText).slice(0,4)));
    assert.deepEqual(cells,[...rows.map((r,i)=>[String(i+1),...totals([r])]),["All",...totals(rows)]]);
  }
  console.log("EDGE TOKEN ROWS PASS",all.length,stats["Cached input"],stats["Cache hit rate"]);
}

const scope="packages/shared",vue=scope+"/src/makeMap.ts";
const lib=scope+"/xmind 数量.cjs",consumer=scope+"/xmind price.cjs",ignored=scope+"/xmind-preview.log";
const before="function xmindPreviewTotal(n) {\r\n  return n * 2;\r\n}\r\nmodule.exports = xmindPreviewTotal;\r\n";
const after=before.replace("* 2","* 3");
const caller="const xmindPreviewTotal = require('./xmind 数量.cjs');\r\nmodule.exports = n => xmindPreviewTotal(n) + 1;\r\n";
const note="// Preserve this concurrent edit.\r\n";
const updated=caller+note,final=updated.replace(" + 1"," + 2");
const prompts=[
  "Find the definition and uses of xmindPreviewTotal across packages. Inspect Vue's makeMap function too. Summarize what each does.",
  "Change the multiplier to three and the caller surcharge to two. Preserve other changes.",
  `Edit only "${consumer}". Keep the multiplier. Reread the caller and apply the remaining change without losing my comment. Inputs include 1..3999.`
];
const answers=["The helper doubles the count and its caller adds one. Vue checks membership using a map.",
  "The caller now adds two and the comment is preserved."];

export function sourcePeer(root,local){
  assert.equal(realpathSync(join(root,scope)),join(root,scope));
  for(const [path,...versions] of [[lib,before,after],[consumer,caller,updated,final],[ignored,"xmindPreviewTotal ignored-decoy"]]){
    writeFileSync(join(root,path),versions[0],{flag:"wx"});
    local?.files.set(path,versions);
  }
  const get=path=>readFileSync(join(root,path),"utf8");
  const original=get(vue);
  return {
    usage(step){
      const [input,output,cache]=samples.flat()[step-1];
      return {prompt_tokens:input,completion_tokens:output,total_tokens:input+output,
        ...(cache===null?{}:{prompt_tokens_details:{cached_tokens:cache}})};
    },
    reply(step,body,call,previous){
      const turn=step<=6?0:step<=10?1:2;
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(prompts[turn]));
      assert.ok(!JSON.stringify(body.messages).includes("ignored-decoy"));
      const result=()=>JSON.parse(previous());
      if(step===1)return call("search_files",{path:"packages",query:"xmindPreviewTotal",limit:1});
      if(step===2){
        const limited=result();
        assert.equal(limited.matches.length,1);
        assert.equal(limited.truncated,true);
        assert.deepEqual(limited.limits,["matches"]);
        return call("search_files",{path:"packages",query:"xmindPreviewTotal"});
      }
      if(step===3){
        const data=result();
        console.error("SOURCE SEARCH",data.scanned_files,data.ignored_entries,data.skipped_entries,data.limits);
        assert.equal(data.truncated,false);
        assert.ok(data.scanned_files>=500);
        assert.ok(data.ignored_entries>=1);
        assert.deepEqual(data.matches.map(m=>m.path+"@"+m.line).sort(),[lib+"@1",lib+"@4",consumer+"@1",consumer+"@2"].sort());
        return call("read_file",{path:vue,symbol:"makeMap",limit:2});
      }
      if(step===4){
        const page=result();
        assert.equal(page.declaration_hint,"makeMap");
        assert.match(page.content,/export function makeMap/);
        assert.equal(page.lines_read,2);
        assert.equal(page.has_more,true);
        assert.equal(page.next_offset,page.offset+2);
        return call("read_file",{path:vue,offset:page.next_offset});
      }
      if(step===5){
        assert.match(result().content,/return val => val in map/);
        return call("read_file",{path:lib,symbol:"xmindPreviewTotal"});
      }
      if(step===6){
        assert.equal(result().content,before);
        return {content:answers[0]};
      }
      if(step===7)return call("read_file",{path:lib});
      if(step===8){
        assert.equal(result().content,before);
        return call("edit_file",{path:lib,old_text:"n * 2",new_text:"n * 3"});
      }
      if(step===9){
        assert.equal(get(lib),after);
        return call("read_file",{path:consumer});
      }
      if(step===10||step===12){
        const expected=step===10?caller:updated;
        assert.equal(result().content,expected);
        assert.equal(get(consumer),expected);
        if(step===10){
          const fd=openSync(join(root,consumer),constants.O_RDWR|constants.O_APPEND|constants.O_NOFOLLOW);
          try{
            assert.equal(fstatSync(fd).nlink,1);
            assert.equal(readFileSync(fd,"utf8"),caller);
            writeFileSync(fd,note);
          }finally{closeSync(fd);}
        }
        return call("edit_file",{path:consumer,old_text:" + 1",new_text:" + 2"});
      }
      if(step===11){
        assert.equal(get(consumer),updated);
        return call("read_file",{path:consumer});
      }
      assert.equal(step,13);
      assert.equal(get(consumer),final);
      return {content:answers[1]};
    },
    async audit(db,calls,cli,scoped,{port,auth}){
      assert.equal(calls,13);
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["completed","failed","completed"]);
      assert.equal(new Set(turns.map(t=>t.session_id)).size,1);
      const reason=db.prepare("select payload from events where run_id=? and kind='run.failed'").get(turns[1].id);
      assert.equal(JSON.parse(reason.payload).reason,"file_version_conflict");
      const coverage=db.prepare("select payload from events where run_id=? and kind='tool.completed' order by seq")
        .all(turns[0].id).map(r=>JSON.parse(r.payload)).filter(e=>e.name==="search_files");
      assert.equal(coverage.length,2);
      assert.deepEqual(coverage.map(e=>e.data.limits),[["matches"],[]]);
      assert.ok(coverage[1].data.ignored_entries>0);
      assert.ok(!JSON.stringify(coverage).includes("xmindPreviewTotal"));
      const ops=db.prepare("select run_id,state,tool,arguments,decision_actor from operations order by rowid").all();
      assert.equal(ops.length,2);
      for(const [i,[path,prior,next]] of [[lib,before,after],[consumer,updated,final]].entries()){
        const op=ops[i],plan=JSON.parse(op.arguments);
        assert.equal(op.run_id,turns[i+1].id);
        assert.ok(op.decision_actor);
        assert.equal(op.tool,"replace_file");
        assert.equal(op.state,"succeeded");
        assert.deepEqual([plan.path,plan.before_content,plan.after_content],[path,prior,next]);
        assert.equal(get(path),next);
      }
      assert.equal(get(vue),original);
      // Evaluate only the byte-verified fixture, never arbitrary generated JS.
      const helper=runInNewContext(get(lib)+"\nmodule.exports",{module:{}});
      const price=runInNewContext(get(consumer)+"\nmodule.exports",{module:{},require:name=>{
        assert.equal(name,"./xmind 数量.cjs");return helper;
      }});
      assert.deepEqual([0,1,2,9,3999].map(n=>price(n)),[2,5,8,29,11999]);
      const [usage]=await cli([...scoped,"usage",turns[0].session_id,"--limits","--timing","--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[6,4,3]);
      assert.deepEqual(usage.turns.map(t=>t.requests.map(r=>[r.input,r.output,r.cache??null])),samples);
      assert.deepEqual(usage.summary.cache,{value:8145,reported:11,partial:true});
      assert.equal(usage.summary.cache_rate_requests,11);
      assert.ok(Math.abs(usage.summary.cache_rate_percent-100*8145/31385)<1e-9);
      assert.equal(usage.summary.total.value,38967);
      console.error("SOURCE CLI USAGE PASS");
      // The editor and browser ship this same client. Force a short page
      // so missing older requests cannot hide behind a full transcript.
      const require=createRequire(import.meta.url);
      const {BackendClient}=require(local?"../extensions/vscode/client.js":"/ui/client.js");
      const client=new BackendClient("http://127.0.0.1:"+port,()=>auth);
      const page=await client.historyPage(turns[0].session_id,2);
      assert.equal(page.has_more,true);
      assert.equal(page.turn_metrics.length,usage.turns.length);
      for(const [i,turn] of page.turn_metrics.entries()){
        const saved=usage.turns[i];
        assert.equal(turn.run_id,saved.run_id);
        assert.equal(turn.state,saved.state);
        assert.equal(turn.elapsed_ms,saved.summary.elapsed_ms.value);
        assert.deepEqual(turn.requests,saved.requests);
      }
      console.error("SOURCE PAGED USAGE PASS");
      const [caps]=await cli([...scoped,"capabilities","--json"]);
      assert.equal(caps.features.watch_search_coverage,true);
      const watch=(seq,extra=[])=>cli([...scoped,"watch",turns[0].id,"--after",String(seq),"--jsonl","--tool-receipts",...extra]);
      const searches=records=>records.filter(r=>r.kind==="tool.completed"&&r.payload.name==="search_files");
      const basic=searches(await watch(0));
      assert.equal(basic.length,2);
      for(const row of basic)assert.ok(Object.keys(row.payload.data??{}).every(k=>k==="elapsed_ms"));
      const detail=searches(await watch(0,["--search-coverage"]));
      assert.deepEqual(detail.map(r=>r.seq),basic.map(r=>r.seq));
      for(const [i,row] of detail.entries()){
        const expected={...basic[i].payload.data};
        for(const key of ["matches","scanned_files","truncated","ignored_entries","skipped_entries"])
          expected[key]=coverage[i].data[key];
        if(i===0)expected.limits=["matches"];
        assert.deepEqual(row.payload.data,expected);
      }
      const resumed=searches(await watch(detail[0].seq,["--search-coverage"]));
      assert.deepEqual(resumed.map(r=>r.payload),[detail[1].payload]);
      console.error("SOURCE SEARCH REPLAY PASS");
      console.error("SOURCE JOURNAL PASS",turns[0].session_id);
    }
  };
}

export async function sourceEdge(chromium,port,db){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:920}});
    p.setDefaultTimeout(12000);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    const send=async i=>{await p.locator("#prompt").fill(prompts[i]);await p.locator("#send").click();};
    const approve=async(path,prior,next)=>{
      await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
      const allow=p.getByRole("button",{name:"Allow edit",exact:true});
      const card=allow.locator("xpath=ancestor::section[@data-operation-id]");
      assert.ok((await card.innerText()).includes(path));
      assert.equal(await card.locator("pre.before").textContent(),prior);
      assert.equal(await card.locator("pre.after").textContent(),next);
      await allow.click();
    };
    const {sampleActivityClock,verifyActivityClock}=await import("./check-edge-usage.mjs");
    await send(0);
    await p.locator("#details-activity").click();
    const clock=p.locator(".activity-now + .activity-time");
    await clock.filter({hasText:/Request 2 .*Awaiting first output for [2-9]s/}).waitFor();
    const run=await p.locator("#runs").inputValue();
    const session=await p.locator("#sessions").inputValue();
    assert.ok(run&&session);
    const limits=async()=> (await p.locator("#model-call-clock").innerText()).split(" · ").filter(t=>t.includes("limit "));
    const initial=await limits();
    assert.ok(initial.some(t=>t.startsWith("Call limit ")));
    assert.ok(initial.some(t=>t.startsWith("Network idle limit ")));
    await p.reload();
    await p.waitForFunction(id=>document.querySelector("#runs")?.value===id,run);
    await clock.filter({hasText:/Request 2 .*Awaiting first output/}).waitFor({state:"attached"});
    const ticks=await sampleActivityClock(p);
    assert.equal(await p.locator("#runs").inputValue(),run);
    assert.equal(await p.locator("#sessions").inputValue(),session);
    assert.deepEqual(await limits(),initial);
    if(db)assert.equal(verifyActivityClock(db,run,ticks).modelSamples,ticks.length);
    assert.ok(ticks[0].model>=2,"Model clock restarted on reload");
    let maxGap=0;
    for(const key of ["model","elapsed"]){
      let previous=ticks[0][key],lastTick=0;
      for(const tick of ticks){
        assert.equal(tick.request,2);
        assert.ok(Number.isInteger(tick[key])&&tick[key]>=previous,"Clock moved backwards or disappeared");
        assert.ok(Math.abs((tick[key]-ticks[0][key])*1000-tick.ms)<2000,"Clock drift");
        maxGap=Math.max(maxGap,tick.ms-lastTick);
        if(tick[key]!==previous){previous=tick[key];lastTick=tick.ms;}
      }
    }
    assert.ok(maxGap<=2000,"Visible clock update exceeded two seconds");
    assert.equal(await p.locator(".activity-now").getAttribute("data-stalled"),"true");
    console.log("SOURCE CLOCK PASS",ticks[0].model,ticks.at(-1).model,Math.ceil(maxGap));
    await p.getByText(answers[0],{exact:true}).first().waitFor();
    await p.locator("#model-call-clock").waitFor({state:"hidden"});
    const checkCoverage=async()=>{
      await p.locator("#details-activity").click();
      const finished=p.locator("#activity-finished");
      await finished.waitFor();
      if(!await finished.evaluate(el=>el.open))await finished.locator(":scope > summary").click();
      const rows=p.locator(".activity-item").filter({hasText:"packages"});
      const partial=rows.filter({hasText:"Partial results (match limit)"});
      const full=rows.filter({hasText:/4 matches · [0-9]+ files · [0-9]+ ignored/});
      await partial.locator("summary").waitFor();
      await full.locator("summary").waitFor();
      assert.match(await partial.locator("summary").getAttribute("aria-label"),/Partial results \(match limit\)/);
      assert.doesNotMatch(await full.textContent(),/Partial results/);
      for(const row of [partial,full])assert.doesNotMatch(await row.textContent(),/xmindPreviewTotal|ignored-decoy/);
    };
    await checkCoverage();
    await p.reload();
    await checkCoverage();
    console.log("SOURCE COVERAGE RELOAD PASS");
    await send(1);
    await approve(lib,before,after);
    const conflict=p.locator("#run-failure").getByText(/The file changed or was busy/);
    await conflict.waitFor();
    await p.reload();
    await conflict.waitFor();
    await send(2);
    await approve(consumer,updated,final);
    const answer=p.getByText(answers[1],{exact:true}).first();
    await answer.waitFor();await p.reload();await answer.waitFor();
    await checkTokenRows(p,samples);
    console.log("SOURCE EDGE PASS",browser.version(),await p.locator("#sessions").inputValue());
  }finally{await browser.close();}
}

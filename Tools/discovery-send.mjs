// Hang or temporarily reject the initial catalogue. Chat and a later explicit refresh stay healthy.
import assert from "node:assert/strict";
const questions=["No tools. What is 17 plus 6?","No tools. Double the previous result."];
const answers=["The sum is 23.","Twice that is 46."];
const sampleSize=30;
for(let i=1;i<=sampleSize;i++){
  questions.push("No tools. Add "+i+" to 46 and give the sum.");
  answers.push("The result for "+i+" is "+(46+i)+".");
}

export function discoveryPeer(editor){
  let reads=0,closed=false;
  const prompts=editor?questions.slice(0,editor.delayCatalogue?3:2):questions;
  if(editor)Object.assign(editor,{prompts,replies:answers.slice(0,prompts.length),retry:Promise.withResolvers(),release:Promise.withResolvers()});
  return {
    usage(step){
      if(!editor?.delayCatalogue)return;
      return {prompt_tokens:100+step,completion_tokens:10,total_tokens:110+step,
        ...(step===3?{}:{prompt_tokens_details:{cached_tokens:step===1?20:0}})};
    },
    async models(res){
      if(++reads===1){
        res.once("close",()=>{closed=true;});
        if(editor?.delayCatalogue){
          editor.retryAt=Date.now()+12000;
          res.writeHead(503,{"Content-Type":"application/json","Retry-After":"12"});
          res.end(JSON.stringify({error:{message:"Temporary outage"}}));
        }
        return;
      }
      if(reads===2){
        assert.ok(closed);
        if(editor?.delayCatalogue)assert.ok(Date.now()>=editor.retryAt);
        res.writeHead(429,{"Content-Type":"application/json"});
        return res.end(JSON.stringify({error:{message:"Temporary limit"}}));
      }
      assert.equal(reads,3);
      assert.ok(closed);
      if(editor){
        if(editor.delayCatalogue)assert.ok(Date.now()>=editor.retryAt);
        editor.retry.resolve();
        await editor.release.promise;
      }
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({object:"list",data:["handoff-test","alternate-test"].map(id=>({id,object:"model"}))}));
    },
    reply(step,body){
      assert.equal(reads,step===1?1:3);
      if(editor?.delayCatalogue&&step===1)assert.ok(Date.now()<editor.retryAt);
      assert.equal(closed,step>=2||!!editor?.delayCatalogue);
      assert.equal(body.tools?.length??0,0);
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(questions[step-1]));
      if(step===2)assert.ok(body.messages.some(m=>m.role==="assistant"&&m.content.includes(answers[0])));
      return {content:answers[step-1]};
    },
    async audit(db,calls,cli,scoped){
      assert.equal(calls,prompts.length);
      assert.equal(reads,3);
      assert.ok(closed);
      const runs=db.prepare("SELECT id,session_id,state FROM runs ORDER BY rowid").all();
      assert.deepEqual(runs.map(r=>r.state),prompts.map(()=>"completed"));
      assert.equal(new Set(runs.map(r=>r.session_id)).size,1);
      assert.equal(new Set(runs.map(r=>r.id)).size,prompts.length);
      const messages=db.prepare("SELECT json_extract(payload,'$.content') content FROM messages WHERE role=? AND session_id=? ORDER BY seq");
      for(const [role,expected] of [["user",prompts],["assistant",answers.slice(0,prompts.length)]])
        assert.deepEqual(messages.all(role,runs[0].session_id).map(m=>m.content),expected);
      assert.equal(db.prepare("SELECT count(*) AS n FROM session_inbox").get().n,0);
      assert.equal(db.prepare("SELECT count(*) AS n FROM operations").get().n,0);
      if(editor?.delayCatalogue){
        const {session,recorded,totals}=editor.usage;
        assert.equal(session,runs[0].session_id);
        const [{summary,turns}]=await cli([...scoped,"usage",session,"--json"]);
        assert.deepEqual(turns.map(t=>t.run_id),runs.map(r=>r.id));
        const fields=r=>[r.input,r.output,r.cache,r.ms,r.ttft];
        assert.deepEqual(turns.map(t=>t.requests.map(fields)),
          recorded.map(t=>t.calls.map(c=>fields({...c,cache:c.cache??undefined,ttft:c.first??undefined}))));
        assert.deepEqual([summary.turns,summary.requests,summary.retries],[3,3,0]);
        assert.deepEqual([summary.input.value,summary.output.value,summary.total.value],[306,30,336]);
        assert.deepEqual(summary.cache,{value:20,reported:2,partial:true});
        assert.equal(summary.cache_rate_requests,2);
        assert.ok(Math.abs(summary.cache_rate_percent-100*20/203)<1e-9);
        assert.equal(summary.model_ms.value,totals.modelMs);
        assert.equal(summary.elapsed_ms.value,totals.wallMs);
        console.error("EDITOR CLI RECEIPTS PASS",session);
      }
      console.error("DISCOVERY SEND JOURNAL PASS",runs[0].session_id,runs.length,runs[editor?0:2].id,runs.at(-1).id);
    }
  };
}

export async function discoverySendEdge(chromium,port){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const page=await browser.newPage({viewport:{width:1520,height:920}});
    page.setDefaultTimeout(10000);
    const q=id=>page.locator("#"+id);
    const lookup=r=>r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/provider/profiles/models");
    const statuses=[];
    page.on("response",r=>{if(lookup(r))statuses.push(r.status());});
    const start=page.waitForRequest(r=>new URL(r.url()).pathname.endsWith("/provider/profiles/models"));
    await page.goto("http://127.0.0.1:"+port+"/ui/");
    await start;
    const began=Date.now(),model=await q("model").inputValue();
    assert.ok(model);
    const send=async i=>{
      await q("prompt").fill(questions[i]);
      await q("send").click();
      await page.getByText(answers[i],{exact:true}).first().waitFor();
      assert.equal(await q("model").inputValue(),model);
    };
    await send(0);
    assert.deepEqual(statuses,[]);
    console.log("CHAT DURING DISCOVERY",Date.now()-began,"ms");
    // One second view can join the live lookup. Further views must
    // surface the busy response without replaying a revision refresh.
    const openView=async()=>{
      const tab=await browser.newPage({viewport:{width:1520,height:920}});
      const requests=[];
      tab.on("request",r=>{
        if(r.method()==="POST"&&new URL(r.url()).pathname.endsWith("/provider/profiles/models"))requests.push(r);
      });
      const response=tab.waitForResponse(lookup,{timeout:38000});
      // A failed assertion may close the browser before the joined
      // lookup settles. Keep the original failure visible in that case.
      response.catch(()=>{});
      const started=tab.waitForRequest(r=>new URL(r.url()).pathname.endsWith("/provider/profiles/models"));
      await tab.goto("http://127.0.0.1:"+port+"/ui/");
      await started;
      return {tab,requests,response};
    };
    const joined=await openView(),extra=await openView();
    const conflict=await extra.response;
    assert.equal(conflict.status(),409);
    assert.equal((await conflict.json()).detail,"Model discovery already in progress for this profile");
    const busy=extra.tab.locator("#catalogue-timeout");
    await busy.filter({hasText:"already loading"}).waitFor({timeout:5000});
    assert.ok(await busy.getByRole("button",{name:"Retry model list"}).isEnabled());
    assert.ok(await extra.tab.locator("#send").isEnabled());
    assert.equal(await extra.tab.locator("#model").inputValue(),model);
    await page.waitForResponse(lookup,{timeout:35000});
    assert.equal((await joined.response).status(),504);
    assert.equal(joined.requests.length,1);
    assert.equal(extra.requests.length,1);
    await extra.tab.close();await joined.tab.close();
    console.log("SHARED LOOKUP BUSY PASS");
    const elapsed=Date.now()-began;
    assert.deepEqual(statuses,[504]);
    assert.ok(elapsed>=28000);
    assert.ok(await q("send").isEnabled());
    assert.equal(await q("model").inputValue(),model);
    assert.ok(await page.getByText(answers[0],{exact:true}).first().isVisible());
    const notice=q("catalogue-timeout");
    await notice.waitFor();
    assert.match(await notice.innerText(),/Model list timed out/);
    await q("prompt").fill(questions[1]);
    const limited=page.waitForResponse(lookup);
    await notice.getByRole("button",{name:"Retry model list"}).click();
    const rejected=await limited;
    assert.equal(rejected.status(),502);
    assert.equal((await rejected.json()).provider_status,429);
    await notice.filter({hasText:"HTTP 429"}).waitFor({timeout:4000});
    assert.ok(await notice.getByRole("button",{name:"Retry model list"}).isEnabled());
    assert.equal(await q("prompt").inputValue(),questions[1]);
    assert.equal(await q("model").inputValue(),model);
    assert.ok(await q("send").isEnabled());
    console.log("MANUAL CATALOGUE RETRY AFTER 429 PASS");
    // Hold the real retry response so a queued Send would deadlock here.
    const cdp=await page.context().newCDPSession(page);
    const paused=Promise.withResolvers();
    cdp.once("Fetch.requestPaused",event=>paused.resolve(event));
    await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*/provider/profiles/models",requestStage:"Response"}]});
    await notice.getByRole("button",{name:"Retry model list"}).click();
    const response=await Promise.race([paused.promise,page.waitForTimeout(8000).then(()=>{throw Error("No model list retry");})]);
    assert.equal(response.responseStatusCode,200);
    assert.equal(await q("prompt").inputValue(),questions[1]);
    assert.ok(await notice.getByRole("button",{name:"Fetching models…"}).isDisabled());
    assert.ok(await q("send").isEnabled());
    await q("send").click();
    await page.getByText(answers[1],{exact:true}).first().waitFor();
    assert.deepEqual(statuses,[504,502]);
    console.log("SEND DURING MODEL LIST RETRY PASS");
    await cdp.send("Fetch.continueRequest",{requestId:response.requestId});
    await notice.waitFor({state:"hidden"});
    await cdp.detach();
    assert.deepEqual(statuses,[504,502,200]);
    assert.ok((await q("model").locator("option").allTextContents()).includes("alternate-test"));
    assert.equal(await q("model").inputValue(),model);
    const times=[];
    for(let i=2;i<questions.length;i++){
      await page.waitForFunction(()=>document.querySelector("#send:enabled")?.textContent.trim()==="Send ↑");
      await q("prompt").fill(questions[i]);
      await page.evaluate(()=>{
        window.sendPending=false;
        document.addEventListener("click",()=>{
          const b=document.querySelector("#send");
          window.sendPending=b.disabled&&b.textContent==="Sending…";
        },{once:true});
      });
      const before=performance.now();
      if(i%5===2)await q("send").dblclick();
      else await q("send").click();
      await page.waitForFunction(()=>document.querySelector("#prompt").value==="");
      times.push(Math.ceil(performance.now()-before));
      assert.ok(await page.evaluate(()=>window.sendPending),"Pending state missing at click "+i);
      await page.getByText(answers[i],{exact:true}).first().waitFor();
      assert.equal(await q("model").inputValue(),model);
    }
    const sorted=[...times].sort((a,b)=>a-b);
    const p95=sorted[Math.ceil(times.length*.95)-1];
    console.log("MODEL SEND MS",JSON.stringify(times),"p95",p95);
    assert.ok(p95<=1000);
    console.log("DISCOVERY SEND EDGE PASS",browser.version(),elapsed,"ms");
  }finally{await browser.close();}
}

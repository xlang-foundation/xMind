// Hang only the initial catalogue. Chat and a later explicit refresh stay healthy.
import assert from "node:assert/strict";
const questions=["No tools. What is 17 plus 6?","No tools. Double the previous result."];
const answers=["The sum is 23.","Twice that is 46."];

export function discoveryPeer(){
  let reads=0,closed=false;
  return {
    models(res){
      if(++reads===1){
        res.once("close",()=>{closed=true;});
        return; // let the native deadline retire this connection
      }
      assert.equal(reads,2);
      assert.ok(closed);
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({object:"list",data:["handoff-test","alternate-test"].map(id=>({id,object:"model"}))}));
    },
    reply(step,body){
      assert.equal(reads,step);
      assert.equal(closed,step===2);
      assert.equal(body.tools?.length??0,0);
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(questions[step-1]));
      if(step===2)assert.ok(body.messages.some(m=>m.role==="assistant"&&m.content.includes(answers[0])));
      return {content:answers[step-1]};
    },
    audit(db,calls){
      assert.equal(calls,2);
      assert.equal(reads,2);
      assert.ok(closed);
      const runs=db.prepare("SELECT id,session_id,state FROM runs ORDER BY rowid").all();
      assert.deepEqual(runs.map(r=>r.state),["completed","completed"]);
      assert.equal(runs[0].session_id,runs[1].session_id);
      assert.equal(db.prepare("SELECT count(*) AS n FROM operations").get().n,0);
      console.error("DISCOVERY SEND JOURNAL PASS",JSON.stringify(runs));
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
    await page.waitForResponse(lookup,{timeout:35000});
    const elapsed=Date.now()-began;
    assert.deepEqual(statuses,[504]);
    assert.ok(elapsed>=28000);
    assert.ok(await q("send").isEnabled());
    assert.equal(await q("model").inputValue(),model);
    assert.ok(await page.getByText(answers[0],{exact:true}).first().isVisible());
    const notice=q("catalogue-timeout");
    await notice.waitFor();
    assert.match(await notice.innerText(),/Model list timed out/);
    await notice.getByRole("button",{name:"Open settings"}).click();
    await q("settings-save").click();
    await page.waitForFunction(()=>!document.querySelector("#provider-settings").open);
    assert.deepEqual(statuses,[504,200]);
    await notice.waitFor({state:"hidden"});
    assert.ok((await q("model").locator("option").allTextContents()).includes("alternate-test"));
    await send(1);
    console.log("DISCOVERY SEND EDGE PASS",browser.version(),elapsed,"ms");
  }finally{await browser.close();}
}

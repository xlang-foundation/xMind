// Playwright drives the shell and checks the result. Only xMind interacts with the shared page.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {once} from "node:events";
async function listen(server,port=0){
  server.listen(port,"127.0.0.1");
  await once(server,"listening");
  return server.address().port;
}

export async function browserFixture(chromium,attached,linux){
  const host=linux&&!!chromium;
  const marker=linux?.marker??randomUUID(),secret=randomUUID(),title="Preview "+marker.slice(0,8);
  let clicks=0,otherClicks=0;
  const site=createServer((req,res)=>{
    res.setHeader("Content-Type","text/html; charset=utf-8");
    if(req.url==="/other")return res.end('<title>Unselected tab</title><h1>'+secret+'</h1><button onclick="fetch(\'/wrong\')">Reveal</button>');
    if(req.url==="/wrong")otherClicks++;
    if(req.url==="/reveal"){
      clicks++;
      return res.end("<title>Build result</title><h1>Passed "+marker+"</h1>");
    }
    if(req.url==="/preview")return res.end('<title>'+title+'</title><h1>Build pending</h1><input placeholder="Build code"><button onclick="location.href=document.querySelector(&quot;input&quot;).value===&quot;Cedar 27&quot;?&quot;/reveal&quot;:&quot;/wrong&quot;">Reveal</button>');
    res.writeHead(404).end();
  });
  const base="http://127.0.0.1:"+(host?45630:await listen(site,linux?45630:0)),url=base+"/preview";
  const prompts=[attached?"Use the browser to read the build status in the shared tab.":"Use the browser to open "+url+" and read the build status.",
    "Type Cedar 27 in Build code and click Reveal in that tab and tell me the exact result shown on the page."];
  const answers=["The build is pending.","Passed "+marker];
  const expected=host?[...(attached?[]:[{action:"navigate",url}]),{action:"snapshot"},{action:"snapshot"},{action:"type",index:0,text:"Cedar 27"},{action:"snapshot"},{action:"click",index:1},{action:"snapshot"}]:[];
  const existing=linux&&!host&&attached?await (await import("./linux-browser-guest.mjs")).existing(base,title):null;
  let sibling,shared,external;
  return {
    dispose:async()=>{if(!host){site.close();site.closeAllConnections();}await existing?.close();await external?.close();},
    async reply(step,body,call,previous){
      const n=step-(attached?0:1);
      assert.ok(body.tools?.some(t=>t.function?.name==="browser_use")||n===8||n===2,"Browser tool missing at step "+step);
      assert.ok(n<=8);
      assert.ok(!JSON.stringify(body.messages).includes(secret));
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(prompts[n<=2?0:1]));
      const action=args=>{expected.push(args);return call("browser_use",args);};
      if(!n)return action({action:"navigate",url});
      if(n===3||n===1&&attached)return action({action:"snapshot"});
      const observation=JSON.parse(previous());
      assert.ok(!observation.error,observation.error?.code);
      if(n===5)assert.equal(observation.matches,true);
      if(n===1||n===5||n===7)return action({action:"snapshot"});
      if(n===8){
        assert.equal(observation.heading,"Passed "+marker);
        assert.equal(clicks,1);
        return {content:answers[1]};
      }
      assert.equal(observation.heading,"Build pending");
      assert.equal(clicks,0);
      if(n===2)return {content:answers[0]};
      if(n===4){
        const field=observation.controls.find(c=>c.placeholder==="Build code");
        assert.ok(Number.isInteger(field?.index));
        return action({action:"type",index:field.index,text:"Cedar 27"});
      }
      const link=observation.controls.find(c=>c.label==="Reveal");
      assert.ok(Number.isInteger(link?.index));
      return action({action:"click",index:link.index});
    },
    async audit(db,calls,cli,scoped){
      assert.equal(calls,attached?8:9);
      assert.equal(clicks,1);
      assert.equal(otherClicks,0);
      await existing?.check();
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["completed","completed","failed"]);
      assert.equal(turns[0].session_id,turns[1].session_id);
      assert.equal(turns[0].session_id,turns[2].session_id);
      const failure=db.prepare("select payload from events where kind='run.failed' and run_id=?").get(turns[2].id);
      assert.equal(JSON.parse(failure.payload).reason,"browser_tab_unavailable");
      const ops=db.prepare("select run_id,tool,state,decision_actor,arguments,result from operations order by rowid").all();
      assert.equal(ops.length,expected.length);
      ops.forEach((o,i)=>{
        assert.equal(o.run_id,turns[i<(attached?1:2)?0:1].id);
        assert.equal(o.tool,"mcp_tool");
        assert.equal(o.state,"succeeded");
        assert.ok(o.decision_actor&&!o.result.includes(secret));
        const plan=JSON.parse(o.arguments);
        assert.equal(plan.peer_tool,"browser_use");
        assert.deepEqual(JSON.parse(plan.arguments_json),expected[i]);
      });
      const [usage]=await cli([...scoped,"usage",turns[0].session_id,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[attached?2:3,6,0]);
      console.error("BROWSER JOURNAL PASS",turns[0].session_id,expected.map(a=>a.action).join(","));
    },
    async drive(port){
      const launch={channel:"msedge",headless:true,args:["--use-mock-keychain"]};
      const browser=await chromium.launch(launch);
      try{
        const p=await browser.newPage({viewport:{width:1520,height:940}});
        p.setDefaultTimeout(12000);
        await p.goto("http://127.0.0.1:"+port+"/ui/");
        const panel=p.locator(".browser-use"),status=panel.locator('[role="status"]');
        const settings=async()=>{
          await p.locator("#settings").click();
          if(!await panel.evaluate(el=>el.open))await panel.locator("summary").click();
        };
        const button=action=>panel.locator('[data-action="'+action+'"]');
        await p.waitForFunction(()=>document.querySelector("#sessions")?.value);
        await p.locator("#prompt").fill("/new");
        const initial=await p.locator("#sessions").inputValue();
        await p.locator("#send").click();
        await p.waitForFunction(old=>document.querySelector("#sessions").value&&document.querySelector("#sessions").value!==old,initial);
        await settings();
        if(attached){
          let debug=45631;
          if(!host){
            const probe=createServer();debug=await listen(probe);
            await new Promise(resolve=>probe.close(resolve));
            external=await chromium.launch({...launch,args:[...launch.args,"--remote-debugging-address=127.0.0.1","--remote-debugging-port="+debug]});
            const context=await external.newContext();
            shared=await context.newPage();sibling=await context.newPage();
            await shared.goto(url);await sibling.goto(base+"/other");await sibling.bringToFront();
          }
          await panel.locator('[name=mode]').selectOption("discover");
          await panel.locator('[name=port]').fill(String(debug));
          await button("discover").click();
          await panel.locator("fieldset:not([disabled])").waitFor();
          await panel.locator("[name=target]").selectOption({label:title});
          await button("select").click();
        }else{
          if(host)await panel.locator("[name=browser]").selectOption("chrome");
          await panel.locator("[name=headless]").check();
          await button("launch").click();
        }
        await status.filter({hasText:attached?"Connected · Existing":"Connected · Managed"}).waitFor();
        await p.locator("#settings-close").click();
        let index=0;
        for(const [i,prompt] of prompts.entries()){
          await p.locator("#prompt").fill(prompt);
          await p.locator("#send").click();
          for(const action of i?["snapshot","type","snapshot","click","snapshot"]:attached?["snapshot"]:["navigate","snapshot"]){
            await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
            const allow=p.getByRole("button",{name:"Allow tool",exact:true});
            const card=allow.locator("xpath=ancestor::section[@data-operation-id]");
            await card.getByText("Browser action · "+action,{exact:true}).waitFor();
            const literal=await card.getByText("Arguments",{exact:true}).locator("xpath=following-sibling::pre[1]").textContent();
            assert.equal(expected[index].action,action);
            assert.deepEqual(JSON.parse(literal),expected[index++]);
            const id=await card.getAttribute("data-operation-id");
            assert.match(id,/^[a-f0-9]{32}$/);
            const reviewed=p.locator('section[data-operation-id="'+id+'"]').getByRole("button",{name:"Allow tool",exact:true});
            await reviewed.click();
            await reviewed.waitFor({state:"hidden"});
            console.log("BROWSER APPROVED",action,id);
          }
          const answer=p.getByText(answers[i],{exact:true}).first();
          await answer.waitFor();await p.reload();await answer.waitFor();
        }
        await settings();
        await button("disconnect").click();
        await status.filter({hasText:"Disconnected"}).waitFor();
        await p.locator("#settings-close").click();
        await p.locator("#prompt").fill("Use the browser only. Read the heading in that tab again.");
        await p.locator("#send").click();
        const unavailable=p.locator("#run-failure").getByText(/No browser tab is shared/);
        await unavailable.waitFor({state:"attached"});
        await p.reload();
        await unavailable.waitFor({state:"attached"});
        console.log("BROWSER ACCESS REVOKED");
        if(attached&&!host){
          assert.equal(await shared.locator("h1").textContent(),answers[1]);
          assert.equal(await sibling.locator("h1").textContent(),secret);
          assert.equal(sibling.url(),base+"/other");
        }
        console.log("BROWSER EDGE PASS",browser.version(),attached?"existing":"managed",await p.locator("#sessions").inputValue());
      }finally{await browser.close();}
    }
  };
}

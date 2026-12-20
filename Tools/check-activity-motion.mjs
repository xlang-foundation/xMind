// Offline renderer replay. No backend connection or model requests.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {join,resolve} from "node:path";
const assets=resolve(process.argv[2]);
const {chromium}=createRequire(join(assets,"index.html"))("playwright-core");
const edge=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
try{
  const page=await edge.newPage({viewport:{width:1500,height:970},reducedMotion:"no-preference"});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  const html=readFileSync(join(assets,"index.html"),"utf8")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>tag.includes('src="/ui/layout.js"')?tag:"");
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(url.pathname==="/ui/")return route.fulfill({contentType:"text/html",body:html});
    if(/^\/ui\/(?:layout\.js|(?:layout|browser|chat|xterm)\.css)$/.test(url.pathname))
      return route.fulfill({path:join(assets,url.pathname.slice(4))});
    return route.abort();
  });
  await page.goto("http://127.0.0.1/ui/");
  assert.deepEqual(errors,[]);
  const send=data=>page.evaluate(data=>window.dispatchEvent(new MessageEvent("message",{source:window,origin:location.origin,data})),data);
  const run_id="root";
  let seq=0;
  const tool=(kind,data)=>send({type:"event",event:{run_id,kind,seq:++seq,data}});
  const stream=state=>send({type:"stream-state",run_id,state});
  await send({type:"runs",selected:run_id,runs:[{id:run_id,state:"running"}]});
  await page.locator("#details-activity").click({timeout:4000});
  const rows=page.locator("#activity-running .activity-item");
  const motion=()=>rows.evaluateAll(items=>Object.fromEntries(items.map(row=>[row.dataset.kind,
    getComputedStyle(row.querySelector("path:last-child")).animationName])));
  const quiet=async()=>assert.ok(Object.values(await motion()).every(name=>name==="none"));
  const tasks=[
    ["browser_use",{action:"upload",path:"SECRET.txt"}],
    ["browser_use",{action:"download",url:"https://example.org/?token=SECRET"}],
    ["browser_use",{action:"click",value:"SECRET"}],
    ["mcp_"+"c".repeat(48),{action:"upload",path:"SECRET"}],
    ["edit_file",{path:"src/app.vue",folder_id:"folder"}],
    ["run_command",{executable:"node",arguments:["SECRET"]}]
  ].map(([name,args],i)=>({activity_id:"a"+i,name,arguments:args,...(name==="edit_file"?{operation_id:"prepared"}:{})}));
  for(const task of tasks)await tool("tool.started",task);
  assert.equal(await rows.count(),tasks.length);
  assert.ok(await rows.first().isVisible());
  const expected={upload:"activity-rise",download:"activity-drop",browser:"activity-pointer",
    peer:"activity-exchange",write:"activity-pencil",command:"activity-caret"};
  assert.deepEqual(await motion(),expected);
  const text=await page.locator(".live-activity").textContent();
  for(const label of ["Upload file","Download file","Click control","MCP tool","app.vue","node"])assert.ok(text.includes(label),label);
  assert.doesNotMatch(text,/SECRET/);
  assert.equal(await page.locator("#activity-running").evaluate(el=>el.getAnimations({subtree:true}).length),tasks.length);
  await page.emulateMedia({reducedMotion:"reduce"});await quiet();
  await page.emulateMedia({reducedMotion:"no-preference"});
  await stream("retrying");await quiet();
  await stream("live");assert.deepEqual(await motion(),expected);
  await page.waitForFunction(count=>document.querySelectorAll('#activity-running [data-stalled=true]').length===count,
    tasks.length,{timeout:20000});
  await quiet();
  assert.match(await page.locator(".activity-now + .activity-time").innerText(),/No update/);
  assert.equal(await page.locator(".live-activity").evaluate(el=>el.getAnimations({subtree:true}).length),0);
  await send({type:"operations",operations:[{run_id,id:"prepared",tool:"replace_file",state:"awaiting_approval",
    arguments_json:JSON.stringify({path:"src/app.vue",folder_id:"folder",before_content:"SECRET",after_content:"SECRET2"})}]});
  await quiet();
  assert.match(await page.locator("#activity-now").innerText(),/approval/);
  await tool("operation.denied",{operation_id:"prepared"});
  for(const task of tasks)await tool(task.name==="edit_file"?"tool.failed":"tool.completed",
    task.name==="run_command"?{...task,data:{exit_code:0,elapsed_ms:258}}:task);
  await tool("run.completed",{});
  assert.equal(await rows.count(),0);
  const history=page.locator("#activity-finished");
  await history.locator(":scope > summary").click();
  assert.equal(await history.locator(".activity-item").count(),tasks.length);
  assert.match(await history.locator('[data-kind=write] summary').getAttribute("aria-label"),/denied/i);
  assert.match(await history.locator('[data-kind=command] summary').innerText(),/exit 0/i);
  assert.doesNotMatch(await history.textContent(),/SECRET/);
  assert.equal(await history.evaluate(el=>el.getAnimations({subtree:true}).length),0);
  assert.deepEqual(errors,[]);
  console.log("EDGE ACTIVITY REPLAY PASS",edge.version(),JSON.stringify(expected));
}finally{await edge.close();}

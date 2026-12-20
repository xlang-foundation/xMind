// Mac only. Use the isolated editor profile beside the benchmark, never a personal editor.
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {once} from "node:events";
import {constants,existsSync,lstatSync,readFileSync,realpathSync,unlinkSync,writeFileSync} from "node:fs";
import {writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";

export async function editorDiscovery(options){
  const {editor}=options;
  try{
    await launchEditor(options);
    if(editor.restartQueue){
      const {whileClosed}=await import("./editor-held-queue.mjs");
      await whileClosed(editor);
      await launchEditor(options,"-reopened");
    }
  }finally{editor.release.resolve();}
}

async function launchEditor({chromium,api,auth,root,prefix,editor},suffix=""){
  const d=process.cwd(),version=process.env.EDITOR_TEST_VERSION;
  assert.match(version,/^0\.1\.\d+$/);
  const profile=d+"/editor-profile",extensions=d+"/editor-extensions";
  const installed=extensions+"/agentflow-local.agentflow-"+version;
  for(const path of [profile,extensions,installed])assert.equal(realpathSync(path),path);
  for(const name of ["SingletonLock","package.json"])
    assert.equal(lstatSync(profile+"/"+name,{throwIfNoEntry:false}),undefined);
  const ready=prefix+suffix+".ready",finish=ready+".finish",pipe=prefix+suffix+".pipe",driver=prefix+suffix+".cjs";
  const boot=fileURLToPath(new URL("./open-vscode-ui.cjs",import.meta.url));
  const write=(path,data)=>writeFileSync(path,data,{flag:"wx",mode:0o600});
  const manifest=JSON.stringify({name:"xmind-check",publisher:"test",version:"0.0.1",engines:{vscode:"*"}});
  write(profile+"/package.json",manifest);
  let child,done,exited=false;
  try{
    write(driver,`exports.run=()=>require(${JSON.stringify(boot)}).run({afterOpen:async()=>{
      for(let i=0;i<800;i++){
        if(require("node:fs").existsSync(${JSON.stringify(finish)}))return;
        await new Promise(r=>setTimeout(r,100));
      }
      throw Error("Sidebar check expired");
    }});`);
    execFileSync("mkfifo",["-m","600",pipe]);
    const started=Date.now();
    child=spawn(d+"/Visual Studio Code.app/Contents/MacOS/Code",[
      "--user-data-dir="+profile,"--extensions-dir="+extensions,"--extensionDevelopmentPath="+profile,
      "--extensionTestsPath="+driver,"--disable-workspace-trust","--use-mock-keychain",
      "--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--disable-updates",
      "--skip-welcome","--skip-release-notes",root
    ],{stdio:"ignore",env:{...process.env,XMIND_UI_READY_FILE:ready,XMIND_UI_TOKEN_PIPE:pipe,
      XMIND_UI_BACKEND_ORIGIN:"http://127.0.0.1:"+api,XMIND_UI_INSTALLED_PATH:installed}});
    done=once(child,"exit").then(([status])=>{exited=true;return status;});
    const portFile=profile+"/DevToolsActivePort";
    for(let i=0;i<180&&!exited&&!existsSync(ready);i++){
      // Open nonblocking so a failed extension launch cannot strand the writer.
      if(existsSync(pipe)){
        try{await writeFile(pipe,auth,{flag:constants.O_WRONLY|constants.O_NONBLOCK});unlinkSync(pipe);}
        catch(error){if(error.code!=="ENXIO")throw error;}
      }
      await delay(100);
    }
    assert.ok(existsSync(ready),"Installed extension did not open");
    const status=JSON.parse(readFileSync(ready,"utf8"));
    assert.ok(status.installed&&status.opened&&status.version===version);
    assert.ok(lstatSync(portFile).mtimeMs>=started-100);
    const port=Number(readFileSync(portFile,"utf8").split("\n")[0]);
    assert.ok(port>0&&port<65536);
    await driveSidebar(chromium,port,editor,version,prefix+".sqlite");
  }finally{
    if(!editor.restartQueue)editor.release.resolve();
    if(child&&!exited){
      write(finish,"done");
      await Promise.race([done,delay(6500,null,{ref:false})]);
      if(!exited)child.kill();
      await done;
    }
    if(readFileSync(profile+"/package.json","utf8")===manifest)unlinkSync(profile+"/package.json");
    for(const path of [driver,pipe,finish])if(existsSync(path))unlinkSync(path);
  }
  assert.equal(await done,0);
}

export async function driveSidebar(chromium,port,editor,version,file){
  const code=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:5000});
  let frame;
  for(let i=0;i<80&&!frame;i++){
    for(const page of code.contexts()[0].pages())for(const f of page.frames())
      if(await f.locator("#catalogue-timeout").count().catch(()=>0))frame=f;
    if(!frame)await delay(100);
  }
  assert.ok(frame,"No xMind composer");
  if(editor.heldQueue)return (await import("./editor-held-queue.mjs")).driveHeldQueue(frame,editor,version);
  const q=id=>frame.locator("#"+id);
  const send=async i=>{
    await q("send").click({timeout:5000});
    await frame.getByText(editor.replies[i],{exact:true}).first().waitFor({timeout:9000});
    assert.equal(await q("model").inputValue(),"handoff-test");
  };
  await q("prompt").fill(editor.prompts[0],{timeout:5000});
  await send(0);
  console.log("EDITOR FIRST TURN PASS",version);
  await q("catalogue-timeout").waitFor({timeout:35000});
  await q("prompt").fill(editor.prompts[1]);
  const retry=q("catalogue-timeout").getByRole("button",{name:"Retry model list"});
  if(editor.delayCatalogue){
    assert.match(await q("catalogue-timeout").innerText(),/HTTP 503.*Retry after/);
    assert.ok(await retry.isDisabled());
    assert.ok(await q("send").isEnabled());
    assert.ok(Date.now()<editor.retryAt);
    await delay(editor.retryAt-Date.now());
    console.log("EDITOR RETRY DELAY PASS",version);
  }
  await retry.click({timeout:4000});
  await q("catalogue-timeout").filter({hasText:"HTTP 429"}).waitFor({timeout:5000});
  assert.ok(await retry.isEnabled());
  assert.equal(await q("prompt").inputValue(),editor.prompts[1]);
  assert.equal(await q("model").inputValue(),"handoff-test");
  assert.ok(await q("send").isEnabled());
  console.log("EDITOR RETRY AFTER 429 PASS",version);
  await retry.click({timeout:4000});
  await Promise.race([editor.retry.promise,delay(5000,null,{ref:false}).then(()=>{throw Error("Retry missing");})]);
  assert.equal(await q("prompt").inputValue(),editor.prompts[1]);
  assert.ok(await q("send").isEnabled());
  await send(1);
  editor.release.resolve();
  await q("catalogue-timeout").waitFor({state:"hidden",timeout:6000});
  assert.ok((await q("model").locator("option").allTextContents()).includes("alternate-test"));
  assert.equal(await q("model").inputValue(),"handoff-test");
  console.log("EDITOR MODEL RETRY PASS",version);
  if(!editor.delayCatalogue)return;
  await q("prompt").fill(editor.prompts[2]);
  await send(2);
  const {ledger,checkEditorUsage}=await import("./check-edge-usage.mjs");
  const session=await q("sessions").inputValue();
  assert.ok(session);
  const ready=q("inspector-metrics").locator("details.turn-usage").nth(2);
  await ready.waitFor({state:"attached",timeout:5000});
  const recorded=ledger(file,session);
  const calls=recorded.map(turn=>turn.calls.map(c=>[c.input,c.output,c.cache]));
  assert.deepEqual(calls,[[[101,10,20]],[[102,10,0]],[[103,10,null]]]);
  const totals=await checkEditorUsage(frame,file,session);
  await q("new").click({timeout:5000});
  await ready.waitFor({state:"detached",timeout:5000});
  assert.notEqual(await q("sessions").inputValue(),session);
  await q("sessions").selectOption(session,{timeout:5000});
  await ready.waitFor({state:"attached",timeout:5000});
  assert.deepEqual(await checkEditorUsage(frame,file,session),totals);
  editor.usage={session,recorded,totals};
  console.log("EDITOR USAGE REOPEN PASS",version,JSON.stringify(totals));
}

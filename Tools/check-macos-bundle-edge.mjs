import {desktopApproval} from "./desktop-approval-ui.mjs";
// Run from the private benchmark state directory. Never use a personal profile.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {once} from "node:events";
import {randomBytes} from "node:crypto";
import {existsSync,realpathSync,writeFileSync,unlinkSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {fileURLToPath} from "node:url";

const [folder,digest]=process.argv.slice(2);
assert.equal(process.platform,"darwin");
assert.match(digest,/^[0-9a-f]{64}$/);
const verify=()=>execFileSync(process.execPath,[fileURLToPath(new URL("./stage-macos-runtime.mjs",import.meta.url)),
  "verify",folder,digest],{stdio:"inherit"});
verify();
const {chromium}=createRequire(join(process.cwd(),"package.json"))("playwright-core");
const workspace=join(process.cwd(),"vue-benchmark");
assert.equal(realpathSync(workspace),workspace);
const token=randomBytes(32).toString("hex");
const db=join(process.cwd(),"mac-edge-"+randomBytes(12).toString("hex")+".sqlite");
assert.ok(!existsSync(db));
writeFileSync(db+".key",randomBytes(64),{flag:"wx",mode:0o600});
const owner=spawn(join(folder,"bin/xmind"),["serve","--db",db,"--port","0","--web-port","0",
  "--workspace",workspace,"--web-commands","approved","--web-provider-base","https://127.0.0.1:1/v1"],
  {env:{HOME:process.env.HOME,LANG:"en_US.UTF-8",PATH:"/usr/bin:/bin",TMPDIR:process.cwd(),
    XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+".key"},stdio:["ignore","pipe","inherit"]});
const closed=once(owner,"close");
let browser,store;
try{
  console.log("Journal",db);
  const [api,ui]=await new Promise((ok,fail)=>{
    let output="";
    const timeout=setTimeout(()=>fail(Error("Startup timeout")),15000);
    closed.then(()=>{clearTimeout(timeout);fail(Error("Unexpected shutdown"));},fail);
    owner.stdout.on("data",chunk=>{
      output+=chunk;
      const api=output.match(/Server listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      const ui=output.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/)?.[1];
      if(api&&ui){clearTimeout(timeout);ok([api,ui]);}
    });
  });
  const configured=await fetch(api+"/v1/provider/profiles",{method:"POST",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({id:"local",route_id:"openai.compatible",model:"offline",api_key:randomBytes(20).toString("hex"),
      activate:true,expected_revision:0}),signal:AbortSignal.timeout(5000)});
  assert.equal(configured.status,200);
  browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  const page=await browser.newPage({viewport:{width:1500,height:940}});
  page.setDefaultTimeout(12000);
  const q=id=>page.locator("#"+id);
  await page.goto(ui);
  await page.waitForFunction(w=>document.querySelector("#workspace-label")?.title===w,workspace);
  store=new DatabaseSync(db,{readOnly:true});
  console.log("MAC BUNDLE EDGE PASS",browser.version(),await desktopApproval(page,store));
}finally{
  await browser?.close();
  store?.close();
  if(owner.exitCode===null)owner.kill();
  await closed;
  unlinkSync(db+".key");
}
verify();

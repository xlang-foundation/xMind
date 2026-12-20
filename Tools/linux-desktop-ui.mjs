// Only in the diskless Linux guest. Drop privileges before starting X11 or any app.
import assert from "node:assert/strict";
import fs from "node:fs";
import {spawn,spawnSync} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
assert.equal(process.platform,"linux");
assert.equal(process.getuid(),0);
assert.equal(process.arch,"arm64");
assert.equal(process.ppid,1);
assert.match(fs.readFileSync("/proc/cmdline","utf8"),/rdinit=\/init -- \/web_ui/);
for(const p of ["/","/bin","/etc","/usr","/usr/bin","/lib","/node","/bin/busybox"])fs.chmodSync(p,0o755);
fs.chmodSync("/tmp",0o1777);
for(const p of ["/dev/shm","/tmp/.X11-unix","/tmp/.XIM-unix","/var/lib/xkb","/var/cache/fontconfig","/tmp/home","/tmp/run"]){
 fs.mkdirSync(p,{recursive:true});fs.chmodSync(p,p==="/dev/shm"||p.includes("unix")?0o1777:0o755);
 if(p.includes("home")||p.includes("run")||p.startsWith("/var/"))fs.chownSync(p,1000,1000);
}
fs.chmodSync("/tmp/run",0o700);
for(const n of ["sh","env","cat","ls","rm","mkdir","touch","pwd","readlink","uname","id","sed","grep","which","ps","tr","cut","basename","dirname","date","head","tail","chmod","ln","cp","mv"])if(!fs.existsSync("/bin/"+n))fs.symlinkSync("/bin/busybox","/bin/"+n);
if(!fs.existsSync("/usr/bin/env"))fs.symlinkSync("/bin/busybox","/usr/bin/env");
fs.writeFileSync("/etc/passwd","root:x:0:0:root:/root:/bin/sh\neditor:x:1000:1000:editor:/tmp/home:/bin/sh\n",{mode:0o644});
fs.writeFileSync("/etc/group","root:x:0:\neditor:x:1000:\n",{mode:0o644});
fs.writeFileSync("/etc/hosts","127.0.0.1 localhost\n");
fs.writeFileSync("/etc/machine-id","ed15884e51c741689aef1ee0575bad6c\n");
fs.chownSync("/xmind_desktop_mcp",0,0);fs.chmodSync("/xmind_desktop_mcp",0o755);fs.chownSync("/usr/share/glib-2.0/schemas",1000,1000);
function assign(path){
 const stat=fs.lstatSync(path);
 if(stat.isSymbolicLink())return;
 fs.chownSync(path,1000,1000);
 if(stat.isDirectory())for(const name of fs.readdirSync(path))assign(path+"/"+name);
}
for(const path of ["/ui","/web","/stdlib","/packages","/xmind","/package.json","/node","/node_modules"])assign(path);
for(const name of fs.readdirSync("/lib"))if(!fs.lstatSync("/lib/"+name).isDirectory())assign("/lib/"+name);
for(const name of fs.readdirSync("/"))if(/\.(so|mjs|cjs)$/.test(name))assign("/"+name);
fs.mkdirSync("/etc/ssl/certs",{recursive:true});assign("/etc/ssl/certs");
fs.symlinkSync("/node","/usr/bin/node");
process.setgroups([]);process.setgid(1000);process.setuid(1000);
assert.equal(process.getuid(),1000);
Object.assign(process.env,{DISPLAY:":95",HOME:"/tmp/home",XDG_RUNTIME_DIR:"/tmp/run",USER:"editor",SHELL:"/bin/sh",PATH:"/usr/bin:/bin",LANG:"C.UTF-8"});
const run=(exe,args)=>spawn(exe,args,{stdio:["ignore",2,2]});
const display=run("/usr/bin/Xvfb",[":95","-screen","0","1440x900x24","-nolisten","tcp","-extension","GLX"]);
display.on("error",e=>console.error(e.message));
for(let i=0;i<50&&!fs.existsSync("/tmp/.X11-unix/X95")&&display.exitCode===null;i++)await delay(100);
await delay(250);
assert.equal(display.exitCode,null);
assert.ok(fs.existsSync("/tmp/.X11-unix/X95"));
console.error("X DISPLAY READY");
Object.assign(process.env,{GSETTINGS_BACKEND:'memory',GTK_A11Y:'always',GTK_MODULES:'',NO_AT_BRIDGE:'0',LANG:'C',GDK_BACKEND:'x11'});
function call(cmd,...args){
 const p=spawnSync(cmd,args,{encoding:"utf8",timeout:6000,stdio:["ignore","pipe",2]});
 if(p.status!==0)throw Error(cmd+" failed "+p.status+" "+p.error);
 return p.stdout.trim()
}
call("glib-compile-schemas","/usr/share/glib-2.0/schemas");
process.env.DBUS_SESSION_BUS_ADDRESS=call("dbus-daemon","--session","--fork","--print-address=1");
function accessibilityBus(){
 return call("dbus-send","--session","--print-reply","--dest=org.freedesktop.DBus","/org/freedesktop/DBus",
  "org.freedesktop.DBus.NameHasOwner","string:org.a11y.Bus");
}
assert.match(accessibilityBus(),/boolean false/);
import {once} from "node:events";
import {randomBytes} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {desktopApproval} from "./desktop-approval-ui.mjs";
const {chromium}=await import("playwright-core");
const workspace="/tmp/vue-benchmark";
fs.mkdirSync(workspace);
fs.copyFileSync("/package.json",workspace+"/package.json");
const token=randomBytes(32).toString("hex");
const db="/tmp/state.sqlite";
fs.writeFileSync(db+".key",randomBytes(64),{flag:"wx",mode:0o600});
const owner=spawn("/xmind",["serve","--db",db,"--modules","/","--stdlib","/stdlib","--port","0","--web-port","0",
 "--web-assets","/ui","--web-module-dir","/web","--web-packages","/packages",
 "--workspace",workspace,"--web-commands","approved","--web-provider-base","https://127.0.0.1:1/v1"],
 {env:{...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+".key"},stdio:["ignore","pipe",2]});
const closed=once(owner,"close");
let browser,store;
try{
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
  browser=await chromium.launch({executablePath:"/usr/lib/chromium/chromium-headless-shell",headless:true});
  const page=await browser.newPage({viewport:{width:1500,height:940}});
  page.setDefaultTimeout(12000);
  const q=id=>page.locator("#"+id);
  await page.goto(ui);
  await page.waitForFunction(w=>document.querySelector("#workspace-label")?.title===w,workspace);
  store=new DatabaseSync(db,{readOnly:true});
  const session=await desktopApproval(page,store,true,()=>{
    assert.match(accessibilityBus(),/boolean false/);
    console.error("DENIAL LEFT ACCESSIBILITY BUS INACTIVE");
  });
  assert.match(accessibilityBus(),/boolean true/);
  assert.ok(fs.readFileSync(workspace+"/package.json").equals(fs.readFileSync("/package.json")));
  console.error("LINUX DESKTOP UI PASS",browser.version(),session);
}catch(error){
  if(store)console.error("UI events",store.prepare("select kind,json_extract(payload,'$.reason') reason from events order by seq desc limit 12").all());
  throw error;
}finally{
  await browser?.close();
  store?.close();
  if(owner.exitCode===null)owner.kill();
  await closed;
  display.kill();
}

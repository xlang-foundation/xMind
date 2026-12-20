// Only in the diskless Linux guest. Drop privileges before starting X11 or any app.
import assert from "node:assert/strict";
import fs from "node:fs";
import {spawn,spawnSync} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
assert.equal(process.platform,"linux");
assert.equal(process.getuid(),0);
assert.equal(process.arch,"arm64");
assert.equal(process.ppid,1);
const {version,sha,delayCatalogue,heldQueue,restartQueue,reviewQueue,changedInput,existingInput,stopReview}=JSON.parse(fs.readFileSync("/editor-pin","utf8"));
assert.match(version,/^\d+\.\d+\.\d+$/);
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
const app="/VSCode-linux-arm64";
fs.chownSync(app+"/chrome-sandbox",0,0);fs.chmodSync(app+"/chrome-sandbox",0o4755);
function assign(path){
 const stat=fs.lstatSync(path);
 if(stat.isSymbolicLink())return;
 fs.chownSync(path,1000,1000);
 if(stat.isDirectory())for(const name of fs.readdirSync(path))assign(path+"/"+name);
}
for(const path of ["/ui","/web","/stdlib","/packages","/xmind","/package.json","/node","/node_modules","/outage.key","/outage.crt"])assign(path);
for(const name of fs.readdirSync("/lib"))if(!fs.lstatSync("/lib/"+name).isDirectory())assign("/lib/"+name);
for(const name of fs.readdirSync("/"))if(/\.(so|mjs|cjs)$/.test(name))assign("/"+name);
fs.mkdirSync("/etc/ssl/certs",{recursive:true});assign("/etc/ssl/certs");
fs.symlinkSync("/node","/usr/bin/node");
assign("/client.vsix");
if(fs.existsSync("/previous-pin")){assign("/previous-pin");assign("/previous.vsix");}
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

import {randomBytes} from "node:crypto";
import {once} from "node:events";
const {chromium}=await import("playwright-core");
const {handoff}=await import("./linux-handoff-guest.mjs");
const {driveSidebar}=await import("./editor-discovery.mjs");
const workspace="/tmp/vue-benchmark",editor={delayCatalogue,heldQueue,restartQueue,reviewQueue,changedInput,existingInput,stopReview};
fs.mkdirSync(workspace);
fs.copyFileSync("/package.json",workspace+"/package.json");
fs.writeFileSync("/tmp/state.key",randomBytes(64),{mode:0o600,flag:"wx"});
const fixture=await handoff(workspace,undefined,"/xmind",editor);
const server=spawn("/xmind",["serve","--db","/tmp/state.sqlite","--modules","/","--stdlib","/stdlib",
 "--workspace",workspace,"--workspace-edits","approved","--web-commands","approved","--port","0","--web-port","56385",
 "--web-assets","/ui","--web-module-dir","/web","--web-packages","/packages","--web-provider-base",fixture.base],
 {env:{...process.env,XMIND_AUTH_TOKEN:fixture.auth,XMIND_CREDENTIAL_KEY_FILE:"/tmp/state.key"},stdio:["ignore","pipe",2]});
let output="",code,finished;
server.stdout.on("data",bytes=>{output+=bytes;});
try{
 await fixture.configure(server);
 const port=Number(output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
 assert.ok(port);
 console.error("NATIVE EDITOR API READY");

 const {verifyInstalled}=await import("./verify-installed-client.mjs");
 const previous=fs.existsSync("/previous-pin")?JSON.parse(fs.readFileSync("/previous-pin","utf8")):null;
 const id="agentflow-local.agentflow";
 function cli(...args){
  const result=spawnSync(app+"/code",[app+"/resources/app/out/cli.js","--user-data-dir=/tmp/home/data",
   "--extensions-dir=/tmp/extensions",...args],{timeout:15000,env:{...process.env,ELECTRON_RUN_AS_NODE:"1"},
   encoding:"utf8",stdio:["ignore","pipe",2]});
  assert.equal(result.status,0,result.stdout);
  return result.stdout;
 }
 function versions(){
  return cli("--list-extensions","--show-versions").split(/\r?\n/).filter(s=>s.startsWith(id+"@"));
 }
 async function install(archive,pin){
  assert.match(pin.version,/^\d+\.\d+\.\d+$/);
  cli("--install-extension",archive,"--force");
  assert.deepEqual(versions(),[id+"@"+pin.version]);
  const path="/tmp/extensions/"+id+"-"+pin.version;
  const verified=await verifyInstalled(archive,pin.sha,path);
  assert.equal(verified.target,"linux-arm64");
  assert.equal(verified.version,pin.version);
  console.error("INSTALLED FILES PASS",JSON.stringify(verified));
  return path;
 }
 assert.deepEqual(versions(),[]);
 if(previous)await install("/previous.vsix",previous);
 const installed=await install("/client.vsix",{version,sha});
 fs.mkdirSync("/tmp/driver");
 fs.writeFileSync("/tmp/driver/package.json",JSON.stringify({name:"xmind-check",publisher:"test",version:"0.0.1",engines:{vscode:"*"}}));
 fs.writeFileSync("/tmp/driver.cjs",`exports.run=()=>require('/open-vscode-ui.cjs').run({afterOpen:async()=>{
  for(let i=0;i<650;i++){
   if(require('node:fs').existsSync('/tmp/finish'))return;
   await new Promise(r=>setTimeout(r,100));
  }
  throw Error('Sidebar test deadline');
 }});`);
 async function launchEditor(){
  const pipe="/tmp/test.pipe";
  assert.equal(spawnSync("/bin/busybox",["mkfifo","-m","600",pipe]).status,0);
  const env={...process.env,XMIND_UI_BACKEND_ORIGIN:"http://127.0.0.1:"+port,XMIND_UI_READY_FILE:"/tmp/ready",
    XMIND_UI_TOKEN_PIPE:pipe,XMIND_UI_INSTALLED_PATH:installed};
  code=spawn(app+"/code",["--disable-gpu","--ozone-platform=x11","--disable-dev-shm-usage","--password-store=basic",
   "--user-data-dir=/tmp/home/data","--extensions-dir=/tmp/extensions","--extensionDevelopmentPath=/tmp/driver",
   "--extensionTestsPath=/tmp/driver.cjs","--disable-workspace-trust","--disable-updates","--skip-welcome","--skip-release-notes",
   "--remote-debugging-address=127.0.0.1","--remote-debugging-port=9230",workspace],{stdio:["ignore",2,2],env});
  finished=once(code,"exit");
  for(let i=0;i<180&&code.exitCode===null&&!fs.existsSync("/tmp/ready");i++){
   if(fs.existsSync(pipe))try{
    fs.writeFileSync(pipe,fixture.auth,{flag:fs.constants.O_WRONLY|fs.constants.O_NONBLOCK});
    fs.unlinkSync(pipe);
   }catch(error){if(error.code!=="ENXIO")throw error;}
   await delay(100);
  }
  assert.ok(fs.existsSync("/tmp/ready"),"Linux sidebar did not open");
  const status=JSON.parse(fs.readFileSync("/tmp/ready","utf8"));
  assert.ok(status.opened&&status.installed&&status.version===version);
  console.error("LINUX SIDEBAR OPEN",status.version);
  await driveSidebar(chromium,9230,editor,status.version,"/tmp/state.sqlite");
  fs.writeFileSync("/tmp/finish","done");
  assert.deepEqual(await finished,[0,null]);
 }
 await launchEditor();
 if(restartQueue){
  fs.unlinkSync("/tmp/finish");
  fs.unlinkSync("/tmp/ready");
  const {whileClosed}=await import("./editor-held-queue.mjs");
  await whileClosed(editor);
  await launchEditor();
 }
 if(previous){
  await install("/previous.vsix",previous);
  console.error("EDITOR ROLLBACK PASS",previous.version);
 }
 cli("--uninstall-extension",id);
 assert.deepEqual(versions(),[]);
 assert.ok(fs.readFileSync(workspace+"/package.json").equals(fs.readFileSync("/package.json")));
 console.error("EDITOR UNINSTALL PASS");
 await fixture.close();
 console.error("LINUX SIDEBAR PASS");
} catch(e){throw fixture.failure??e;}
finally{
 editor.release.resolve();
 if(code&&code.exitCode===null)code.kill();
 fixture.dispose();
 server.kill();
 display.kill();
}

// Only imported by the diskless ARM64 guest. No host files or network devices.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {chmodSync,chownSync,lstatSync,mkdirSync,readdirSync,readFileSync,symlinkSync} from "node:fs";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";

export function prepare(){
  assert.equal(process.platform,"linux");
  assert.equal(process.getuid(),0);
  assert.ok(readFileSync("/proc/cmdline","utf8").includes("rdinit=/init -- /web_ui"));
  // Some archived runtime libraries are mode 0700. Make the test user
  // their owner inside this image, preserving all permission bits.
  function assign(path){
    const stat=lstatSync(path);
    if(stat.isSymbolicLink())return;
    chownSync(path,1000,1000);
    if(stat.isDirectory())for(const name of readdirSync(path))assign(path+"/"+name);
  }
  for(const path of ["/ui","/web","/stdlib","/packages","/xmind","/package.json","/node","/outage.key","/outage.crt"])
    assign(path);
  for(const name of readdirSync("/lib"))if(!lstatSync("/lib/"+name).isDirectory())assign("/lib/"+name);
  for(const name of readdirSync("/"))if(name.endsWith(".so")||name.endsWith(".mjs"))assign("/"+name);
  chmodSync("/",0o755);
  chmodSync("/tmp",0o1777);
  mkdirSync("/dev/shm",{recursive:true});chmodSync("/dev/shm",0o1777);
  mkdirSync("/etc/ssl/certs",{recursive:true});assign("/etc/ssl/certs");
  symlinkSync("/usr/lib/chromium/chromium-headless-shell","/usr/bin/chromium");
  symlinkSync("/node","/usr/bin/node");
  process.setgroups([]);process.setgid(1000);process.setuid(1000);
  process.env.HOME="/tmp";
  assert.equal(process.getuid(),1000);
}

export async function existing(base,title){
  const child=spawn("/usr/bin/chromium",["--headless=new","--remote-debugging-port=45631",
    "--remote-debugging-address=127.0.0.1","--user-data-dir=/tmp/attached",base+"/preview"],
    {stdio:["ignore","ignore","inherit"]});
  const ended=once(child,"exit");
  const get=async(path,method="GET")=>{
    const r=await fetch("http://127.0.0.1:45631/json/"+path,{method,signal:AbortSignal.timeout(2000)});
    assert.ok(r.ok);return r.json();
  };
  for(let i=0;i<80;i++){
    assert.equal(child.exitCode,null);
    if((await get("list").catch(()=>[])).some(t=>t.title===title))break;
    await delay(100);
  }
  const report=(await get("list")).find(t=>t.title===title);
  assert.ok(report);
  const sibling=await get("new?"+encodeURIComponent(base+"/other"),"PUT");
  for(let i=0;i<50;i++){
    if((await get("list")).some(t=>t.id===sibling.id&&t.title==="Unselected tab"))break;
    await delay(100);
  }
  assert.ok((await get("list")).some(t=>t.id===sibling.id&&t.title==="Unselected tab"));
  return {
    async check(){
      const pages=await get("list");
      assert.equal(pages.filter(t=>t.url===base+"/popup"&&t.title==="Unshared report").length,1);
      assert.ok(pages.some(t=>t.id===sibling.id&&t.url===base+"/other"));
      assert.ok(pages.some(t=>t.id===report.id&&t.url===base+"/reveal"));
      console.error("EXISTING TABS PASS");
    },
    async close(){child.kill();await ended;}
  };
}

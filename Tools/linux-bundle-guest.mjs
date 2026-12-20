// Only the diskless application_bundle guest has the staged image below.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {existsSync,readFileSync,readdirSync,renameSync,symlinkSync,unlinkSync,writeFileSync} from "node:fs";

assert.equal(process.platform,"linux");
assert.equal(process.cwd(),"/tmp");
assert.equal(process.ppid,1);
assert.ok(!existsSync("/lib/libxlang3_runtime.so"));
assert.ok(!process.env.LD_LIBRARY_PATH);
for(const name of ["xlang_sqlite3","xlang_json","xlang__ssl","xlang__hashlib","xlang__blake2","pydantic_core._pydantic_core"]){
  renameSync("/"+name+".x3pkg.so","stage/modules/"+name+".x3pkg.so");
}
function inventory(root,dir="",files={}){
  for(const entry of readdirSync(root+"/"+dir,{withFileTypes:true})){
    const name=dir+entry.name;
    if(name==="manifest.json")continue;
    if(entry.isDirectory())inventory(root,name+"/",files);
    else{
      assert.ok(entry.isFile(),name);
      files[name]=createHash("sha256").update(readFileSync(root+"/"+name)).digest("hex");
    }
  }
  return files;
}
const files=inventory("stage"),target="xMind Linux 安装";
const manifest=JSON.stringify({schema:1,platform:"linux",arch:process.arch,qualification:"development",files});
writeFileSync("stage/manifest.json",manifest,{flag:"wx"});
renameSync("stage",target);
symlinkSync(target+"/bin/xmind","xmind");
const env={HOME:"/tmp",PATH:"/tmp",LANG:"C.UTF-8"};
const probe=spawnSync("xmind",["--help"],{env,encoding:"utf8"});
assert.equal(probe.status,0,probe.error?.message||probe.stderr);
// A redirected component must fail before creating a database, even if
// its destination still contains the complete original assets.
renameSync(target+"/assets","detached-assets");
symlinkSync("../detached-assets",target+"/assets");
const redirected=spawnSync("xmind",["serve","--db","reject.sqlite","--port","0",
  "--web-port","0","--workspace","/tmp/vue-benchmark"],{env,encoding:"utf8",timeout:5000});
assert.equal(redirected.status,1);
assert.match(redirected.stderr,/Missing or redirected package component: assets/);
assert.ok(!existsSync("reject.sqlite"));
unlinkSync(target+"/assets");
renameSync("detached-assets",target+"/assets");
// stdout carries the Edge bridge in web mode.
console.error("LINUX BUNDLE redirected assets rejected before database creation");
if(process.argv[2]==="--bundle-web"){
  await import("/linux-web-guest.mjs");
}else{
  const run=spawnSync("/node",["/Native/tests/application_cli_contract.mjs","xmind","--bundled","/tmp/vue-benchmark"],
    {stdio:"inherit",env,timeout:180000});
  assert.equal(run.status,0,run.error?.message);
}
assert.equal(readFileSync(target+"/manifest.json","utf8"),manifest);
assert.deepEqual(inventory(target),files);
console.error("LINUX BUNDLE PASS "+Object.keys(files).length+" files unchanged");

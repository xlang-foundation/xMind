// Runs only inside the diskless graphical guest under the unprivileged UID.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {DatabaseSync} from "node:sqlite";
import fs from "node:fs";

export async function upgrade({boot,configure,exercise,db,secret,workspace,program}){
 assert.equal(process.platform,"linux");
 assert.equal(process.ppid,1);
 assert.equal(process.getuid(),1000);
 assert.ok(!fs.existsSync("/lib/libxlang3_runtime.so")&&!process.env.LD_LIBRARY_PATH);
 const input="/tmp/input",bin="/tmp/home/bin",old="/tmp/home/Previous",current="/tmp/home/xMind 雪";
 fs.mkdirSync(bin,{mode:0o700});
 function manage(error,...args){
  const p=spawnSync("/node",["/stage-linux-runtime.mjs",...args],{encoding:"utf8",timeout:15000});
  assert.ifError(p.error);
  assert.equal(p.status,error?1:0,p.stderr);
  if(error)assert.match(p.stderr,error);
  return p.stdout.trim();
 }
 const first=manage(null,"stage",input,old);
 manage(null,"activate",bin,old,first);
 const key=fs.readFileSync(db+".key");
 const note="Before upgrade 雪";
 let session,credential,previousToken;
 function inspect(runs){
  assert.ok(fs.readFileSync(db+".key").equals(key));
  for(const ext of ["","-wal","-journal"])
   if(fs.existsSync(db+ext))assert.ok(!fs.readFileSync(db+ext).includes(secret));
  const store=new DatabaseSync(db,{readOnly:true});
  try{
   assert.equal(store.prepare("pragma integrity_check").get().integrity_check,"ok");
   assert.equal(store.prepare("pragma foreign_key_check").all().length,0);
   const rows=store.prepare("select protection,ciphertext from credentials").all();
   assert.equal(rows.length,1);
   credential??=rows[0];
   assert.deepEqual(rows[0],credential);
   assert.equal(store.prepare("select count(*) n from runs").get().n,runs);
  }finally{store.close();}
  assert.ok(fs.readFileSync(workspace+"/package.json").equals(fs.readFileSync("/package.json")));
 }
 async function restored({cli,ui,api,token}){
  const stale=await fetch(api+"/v1/sessions",{headers:{Authorization:"Bearer "+previousToken}});
  assert.equal(stale.status,401);
  previousToken=token;
  const history=cli("history",session);
  assert.ok(JSON.stringify(history).includes(note));
  const profile=await fetch(api+"/v1/provider/profiles",{headers:{Authorization:"Bearer "+token}});
  assert.equal(profile.status,200);
  const data=await profile.json();
  assert.equal(data.active,"local");
  assert.ok(!JSON.stringify(data).includes(secret));
  assert.equal((await fetch(ui)).status,200);
 }
 await boot(async ctx=>{
  previousToken=ctx.token;
  session=ctx.cli("create-session","Previous conversation").id;
  ctx.cli("append-message",session,note);
  await configure(ctx);
 });
 inspect(0);
 console.error("LINUX PREVIOUS INSTALL PASS");
 fs.copyFileSync("/xmind",input+"/bin/xmind");
 manage(/Missing desktop peer/,"stage",input,"/tmp/missing");
 fs.copyFileSync("/xmind_desktop_mcp",input+"/bin/xmind_desktop_mcp");
 const second=manage(null,"stage",input,current);
 const peer=current+"/bin/xmind_desktop_mcp";
 manage(/Manifest digest mismatch/,"activate",bin,current,"0".repeat(64),old);
 fs.chmodSync(peer,0o777);
 manage(/Unsafe package ownership or permissions/,"activate",bin,current,second,old);
 fs.chmodSync(peer,0o755);
 fs.appendFileSync(peer,"altered");
 manage(/Desktop peer does not match/,"activate",bin,current,second,old);
 fs.copyFileSync("/xmind_desktop_mcp",peer);
 fs.chmodSync(peer,0o755);
 fs.renameSync(peer,peer+".original");
 fs.symlinkSync(peer+".original",peer);
 manage(/Expected a regular file/,"activate",bin,current,second,old);
 fs.unlinkSync(peer);
 fs.renameSync(peer+".original",peer);
 assert.equal(fs.readlinkSync(program),old+"/bin/xmind");
 manage(null,"activate",bin,current,second,old);
 manage(/differs from the specified/,"deactivate",bin,old);
 assert.equal(fs.readlinkSync(program),current+"/bin/xmind");
 await boot(async ctx=>{await restored(ctx);await exercise(ctx);});
 inspect(2);
 manage(null,"activate",bin,old,first,current);
 await boot(restored);
 inspect(2);
 console.error("LINUX ROLLBACK PASS");
 manage(null,"activate",bin,current,second,old);
 await boot(restored);
 manage(null,"deactivate",bin,current);
 assert.equal(fs.lstatSync(program,{throwIfNoEntry:false}),undefined);
 inspect(2);
 manage(null,"verify",old,first);
 manage(null,"verify",current,second);
 console.error("LINUX REINSTALL AND LAUNCHER REMOVAL PASS",first,second);
}

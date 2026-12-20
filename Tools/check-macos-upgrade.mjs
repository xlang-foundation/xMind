// Run from a private build directory outside the workspace. No model calls.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {lstatSync,readlinkSync,readFileSync,realpathSync,rmSync,writeFileSync,existsSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync,backup} from 'node:sqlite';
import {BackendClient} from '../extensions/vscode/client.js';

assert.equal(process.platform,'darwin');
const [previous,current,workspace]=process.argv.slice(2,5).map(p=>realpathSync(p));
const [oldHash,newHash]=process.argv.slice(5);
const directory=realpathSync(process.cwd()),launcher=join(directory,'xmind');
assert.equal(statSync(directory).mode&0o077,0,'Run in a private build directory');
const manager=fileURLToPath(new URL('stage-macos-runtime.mjs',import.meta.url));
const manage=(ok,mode,...args)=>{
 const result=spawnSync(process.execPath,[manager,mode,directory,...args],{encoding:'utf8',timeout:30000});
 assert.ifError(result.error);
 assert.equal(result.status,ok===true?0:1,ok===true?result.stderr:'Unexpected launcher change');
 if(ok!==true)assert.match(result.stderr,ok);
};
let installed;
function switchTo(root,hash){
 manage(true,'activate',root,hash,...(installed?[installed]:[]));
 installed=root;
 assert.equal(readlinkSync(launcher),join(root,'bin/xmind'));
}
function uninstall(){
 if(installed){
  manage(true,'deactivate',installed);
  installed=undefined;
  assert.equal(existsSync(launcher),false);
 }
}
const scheme='macos-keyfile-aes256-hmac-v';
for(const [root,version] of [[previous,1],[current,2]]){
 const bytes=readFileSync(join(root,'bin/xmind'));
 assert.ok(bytes.includes('XMIND_CREDENTIAL_KEY_FILE')&&bytes.includes(scheme+version));
 if(version===1)assert.ok(!bytes.includes(scheme+'2'));
}
process.umask(0o077);
const db=join(process.cwd(),'package-upgrade-'+randomUUID()+'.sqlite');
const key=db+'.key',material=randomBytes(64),secret=randomBytes(32).toString('hex');
const snapshot=db+'.before',probe=db+'.probe';
async function saveCopy(destination){
 const store=new DatabaseSync(db,{readOnly:true});
 try{
  assert.ok(!existsSync(destination));
  await backup(store,destination);
  writeFileSync(destination+'.key',readFileSync(key),{flag:'wx',mode:0o600});
  return store.prepare('PRAGMA user_version').get().user_version;
 }finally{store.close();}
}
const title='Upgrade test 雪',note='Saved before upgrade 雪',later='Saved after upgrade';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const baseline=digest(readFileSync(join(workspace,'package.json')));
let sid,access,lastToken,legacy,modern;
function safe(text){
 assert.ok(!text.includes(secret)&&!text.includes(lastToken),'Unexpected credential in output');
}
function inspect(){
 assert.equal(statSync(key).mode&0o777,0o600);
 assert.ok(readFileSync(key).equals(material));
 for(const suffix of ['','-wal','-journal'])if(existsSync(db+suffix))safe(readFileSync(db+suffix));
 const store=new DatabaseSync(db,{readOnly:true});
 try{
  assert.equal(store.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(store.prepare('PRAGMA foreign_key_check').all().length,0);
  assert.equal(store.prepare('SELECT COUNT(*) AS n FROM runs').get().n,0);
  const rows=store.prepare('SELECT protection,ciphertext FROM credentials').all();
  assert.equal(rows.length,modern?2:1);
  const hashes=rows.map(row=>[row.protection,digest(row.ciphertext)]);
  legacy??=hashes[0][1];
  assert.ok(hashes.some(([type,hash])=>type===scheme+'1'&&hash===legacy));
  if(modern){
   if(modern===true)modern=hashes.find(([type])=>type===scheme+'2')?.[1];
   assert.ok(modern&&hashes.some(([type,hash])=>type===scheme+'2'&&hash===modern));
  }
 }finally{store.close();}
}
async function boot(root,phase,check,database=db){
 assert.equal(root,installed);
 const executable=launcher,token=randomBytes(32).toString('hex'),old=lastToken;
 lastToken=token;
 const env={PATH:'/usr/bin:/bin',HOME:process.env.HOME,TMPDIR:process.cwd(),LANG:'en_US.UTF-8',
   XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:database+'.key'};
 const paths=root===previous?['--modules',join(root,'modules'),'--stdlib',join(root,'stdlib'),
   '--web-assets',join(root,'assets'),'--web-module-dir',join(root,'web'),'--web-packages',join(root,'packages')]:[];
 const child=spawn(executable,['serve','--db',database,...paths,'--workspace',workspace,
   '--port','0','--web-port','0','--web-provider-base','https://serve.cantorai.com/v1'],{env,stdio:['ignore','pipe','pipe']});
 let timer,text='',errors='';
 const closed=new Promise(resolve=>child.once('close',resolve));
 child.stderr.on('data',part=>errors+=part);
 try{
  const [origin,ui]=await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Startup timed out')),15000);
   child.once('error',reject);
   closed.then(()=>reject(Error('Server exited during '+phase+
     (errors.includes('Database schema requires a newer xMind runtime')?' (newer schema)':''))));
   child.stdout.on('data',part=>{
    text+=part;
    const api=text.match(/Server listening on (http:\/\/127\.0\.0\.1:\d+)/);
    const browser=text.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/);
    if(api&&browser)resolve([api[1],browser[1]]);
   });
  });
  clearTimeout(timer);
  const cli=(...args)=>{
   const result=spawnSync(executable,['--port',new URL(origin).port,...args],{env,timeout:10000,encoding:'utf8'});
   safe(result.stdout+result.stderr);
   assert.equal(result.status,0,'CLI '+args[0]+' failed');
   return JSON.parse(result.stdout);
  };
  const help=spawnSync('xmind',['--help'],{env:{...env,PATH:directory+':'+env.PATH},encoding:'utf8',timeout:5000});
  assert.equal(help.status,0);
  assert.equal(help.stdout.includes('outcomes RUN --json'),root===current);
  const page=await fetch(ui,{signal:AbortSignal.timeout(5000)});
  assert.equal(page.status,200);safe(await page.text());
  if(old){
   const denied=await fetch(origin+'/v1/sessions',{headers:{Authorization:'Bearer '+old},signal:AbortSignal.timeout(5000)});
   assert.equal(denied.status,401);
  }
  const client=new BackendClient(origin,()=>token);
  await check(client,cli);
 }finally{
  clearTimeout(timer);
  if(child.pid&&child.exitCode===null&&child.signalCode===null)child.kill();
  const stop=setTimeout(()=>child.kill('SIGKILL'),5000);
  await closed;clearTimeout(stop);
  safe(errors);safe(text);
 }
 inspect();
 assert.equal(digest(readFileSync(join(workspace,'package.json'))),baseline);
 console.log(phase,'passed');
}
async function verify(client,cli,updated,active='legacy'){
 const sessions=cli('sessions','--json');
 assert.equal(sessions.length,1);
 assert.equal(sessions[0].id,sid);assert.equal(sessions[0].title,title);
 assert.deepEqual(await client.sessions(),sessions);
 const history=cli('history',sid);
 assert.deepEqual(history,await client.history(sid));
 assert.ok(JSON.stringify(history).includes(note));
 assert.equal(JSON.stringify(history).includes(later),updated);
 assert.deepEqual(await client.sessionAccess(sid),access);
 const profiles=await client.providerProfiles();
 safe(JSON.stringify(profiles));
 assert.equal(profiles.active,active);
 return profiles;
}
writeFileSync(key,material,{mode:0o600,flag:'wx'});
try{
 const marker=randomUUID();
 writeFileSync(launcher,marker,{flag:'wx',mode:0o600});
 try{
  manage(/EEXIST/,'activate',previous,oldHash);
  manage(/differs from the specified/,'activate',current,newHash,previous);
  manage(/differs from the specified/,'deactivate',previous);
 }finally{
  assert.ok(lstatSync(launcher).isFile());
  assert.equal(readFileSync(launcher,'utf8'),marker);
  rmSync(launcher);
 }
 switchTo(previous,oldHash);
 manage(/Unexpected package manifest digest/,'activate',current,'0'.repeat(64),previous);
 manage(/EEXIST/,'activate',current,newHash);
 manage(/nonempty package paths/,'activate','',newHash,previous);
 manage(/differs from the specified/,'deactivate',current);
 assert.equal(readlinkSync(launcher),join(previous,'bin/xmind'));
 await boot(previous,'Pre-upgrade',async(client,cli)=>{
  sid=cli('create-session',title).id;
  cli('append-message',sid,note);
  const initial=await client.sessionAccess(sid);
  assert.equal(initial.mode,'default');
  access=await client.sessionAccess(sid,{mode:'full',workspace_id:initial.workspace_id,expected_revision:initial.revision});
  await client.saveProviderProfile('legacy','openai.compatible','fixture-model',secret,0,true);
  await verify(client,cli,false);
 });
 const before=await saveCopy(snapshot),priorAccess=access;
 switchTo(current,newHash);
 await boot(current,'Upgrade',async(client,cli)=>{
  const profiles=await verify(client,cli,false);
  assert.equal(profiles.profiles[0].provider,'cantorserve');
  const selected=await client.selectProviderProfile('legacy',profiles.revision);
  assert.equal(selected.revision,profiles.revision+1);
  cli('append-message',sid,later);
  access=await client.sessionAccess(sid,{mode:'default',workspace_id:access.workspace_id,expected_revision:access.revision});
  await client.saveProviderProfile('modern','openai.compatible','fixture-second',secret,selected.revision,true);
  modern=true;
 });
 const after=await saveCopy(probe);
 console.log('Database schema',before,'to',after);
 switchTo(previous,oldHash);
 if(after>before){
  // Never point the older executable at the original migrated journal.
  await assert.rejects(boot(previous,'Compatibility probe',()=>assert.fail('Older runtime opened a newer schema'),probe),
    /Server exited during Compatibility probe \(newer schema\)/);
  const upgraded=digest(readFileSync(db)),currentAccess=access;
  access=priorAccess;
  await boot(previous,'Snapshot rollback',async(client,cli)=>{
   const profiles=await verify(client,cli,false);
   assert.deepEqual(profiles.profiles.map(p=>p.id),['legacy']);
   await client.selectProviderProfile('legacy',profiles.revision);
   await client.sessionAccess(sid,{mode:'default',workspace_id:access.workspace_id,expected_revision:access.revision});
  },snapshot);
  access=currentAccess;
  assert.equal(digest(readFileSync(db)),upgraded);
 }else await boot(previous,'Rollback',async(client,cli)=>{
  const profiles=await verify(client,cli,true,'modern');
  assert.ok(profiles.profiles.some(p=>p.id==='modern'));
  await assert.rejects(client.selectProviderProfile('modern',profiles.revision),{status:400});
  assert.deepEqual(await client.providerProfiles(),profiles);
  await client.selectProviderProfile('legacy',profiles.revision);
 });
 uninstall();
 inspect();
 switchTo(current,newHash);
 await boot(current,'Reinstall',async(client,cli)=>{
  const profiles=await verify(client,cli,true,after>before?'modern':'legacy');
  const saved=await client.selectProviderProfile('modern',profiles.revision);
  assert.equal(saved.active,'modern');
  await verify(client,cli,true,'modern');
 });
 uninstall();
 inspect();
 console.log('Launcher removal preserved credentials and database integrity');
}finally{
 uninstall();
 for(const path of [snapshot,probe,db])
  for(const suffix of ['','-wal','-shm','.backend-lock','-journal','.key'])rmSync(path+suffix,{force:true});
}

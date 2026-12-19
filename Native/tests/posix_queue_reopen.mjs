// Run in an existing private build directory. Input is a completed SQLite
// backup captured while one live Edge turn has one queued follow-up.
// Never open the live database as a server or print the queued text.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {copyFile,constants,rm,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import editor from '../../extensions/vscode/client.js';

const [exe,sdk,ui,browser,backup,original,other]=process.argv.slice(2);
assert.ok(other&&process.env.XMIND_CREDENTIAL_KEY_FILE);
process.umask(0o077);
const db=resolve('queue-reopen-'+randomBytes(16).toString('hex')+'.sqlite');
const token=randomBytes(32).toString('hex');
const env={...process.env,XMIND_AUTH_TOKEN:token};
delete env.XMIND_API_KEY;
delete env.XMIND_MCP_CONFIG;
const sql=query=>execFileSync('sqlite3',['-readonly','-json',db,query],{encoding:'utf8'}).trim();
const rows=query=>JSON.parse(sql(query)||'[]');
const identity=async path=>{
 const s=await stat(path,{bigint:true});
 return 'posix-local-file-v1:'+s.dev+':'+s.ino;
};
const scope=await identity(original),alternate=await identity(other);
assert.notEqual(scope,alternate);
await copyFile(backup,db,constants.COPYFILE_EXCL);
try{
 // Initialise the copy's WAL companions before querying through a reader.
 assert.equal(execFileSync('sqlite3',[db,'PRAGMA quick_check'],{encoding:'utf8'}).trim(),'ok');
 const queued=rows("SELECT id,session_id,workspace_id,workspace_revision FROM session_inbox WHERE state='queued'");
 assert.equal(queued.length,1);
 const {id,session_id:session,workspace_id,workspace_revision}=queued[0];
 assert.equal(workspace_id,scope);
 assert.ok(workspace_revision>0);
 assert.match(id,/^[A-Za-z0-9_-]+$/);
 assert.match(session,/^[A-Za-z0-9_-]+$/);
 const active=rows("SELECT id,session_id FROM runs WHERE state IN ('queued','running','paused')");
 assert.equal(active.length,1);
 assert.equal(active[0].session_id,session);
 assert.match(active[0].id,/^[A-Za-z0-9_-]+$/);
 const history=()=>rows("SELECT id FROM runs ORDER BY id");
 const before=history();
 const verify=state=>{
  assert.deepEqual(rows("SELECT state,run_id FROM session_inbox WHERE id='"+id+"'"),[{state,run_id:null}]);
  assert.equal(rows("SELECT 1 FROM messages m JOIN session_inbox i ON m.session_id=i.session_id WHERE i.id='"+id+"' AND m.role='user' AND json_extract(m.payload,'$.content')=i.content").length,0);
  assert.ok(JSON.stringify(history())===JSON.stringify(before),'Unexpected run admitted');
 };
 verify('queued');
 const launch=async(root,check)=>{
  const server=spawn(exe,['serve','--db',db,'--modules',sdk+'/modules','--stdlib',sdk+'/lib/python3.14',
   '--workspace',root,'--web-assets',ui,'--web-module-dir',browser,'--web-packages',sdk+'/lib/worldsense-site-packages',
   '--web-port','0','--port','0','--workspace-edits','approved','--web-commands','approved'],{env,stdio:['ignore','pipe','ignore']});
  const done=once(server,'close');
  try{
   const port=await new Promise((ok,fail)=>{
    const timer=setTimeout(()=>fail(Error('Startup timed out')),20000);
    let output='';
    done.then(()=>{clearTimeout(timer);fail(Error('Server exited'));});
    server.stdout.on('data',chunk=>{
     output+=chunk;
     const match=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
     if(match&&output.includes('Browser listening')){clearTimeout(timer);ok(match[1]);}
    });
   });
   const client=new editor.BackendClient('http://127.0.0.1:'+port,()=>token);
   await client.health();
   assert.equal((await client.workspace()).workspace_id,await identity(root));
   await check(client);
  }finally{
   if(server.exitCode===null&&server.signalCode===null)server.kill();
   await done;
  }
 };
 const receipt='/v1/sessions/'+session+'/inbox/'+id;
 await launch(other,async client=>{
  const checkHold=async()=>{
   const item=(await client.sessionInbox(session)).items.find(row=>row.id===id);
   assert.equal(item?.hold_reason,'workspace_changed');
   assert.equal(item.workspace_id,scope);
   assert.equal(item.workspace_revision,workspace_revision);
   assert.equal((await client.request(receipt)).hold_reason,'workspace_changed');
   verify('queued');
   return item;
  };
  await checkHold();
  await delay(1500);
  const item=await checkHold();
  const interrupted=rows("SELECT state FROM runs WHERE id='"+active[0].id+"'")[0].state;
  assert.ok(['failed','cancelled'].includes(interrupted));
  console.log('Different root held the original queue item',id,'interrupted run',interrupted,
   'prior failure flag',rows("SELECT prior_failure FROM session_inbox WHERE id='"+id+"'")[0].prior_failure);
  await client.cancelSessionInput(session,id,item);
  assert.equal((await client.request(receipt)).state,'cancelled');
  verify('cancelled');
 });
 await launch(original,async client=>{
  assert.equal((await client.request(receipt)).state,'cancelled');
  assert.ok(!(await client.sessionInbox(session)).items.some(row=>row.id===id));
  await delay(1500);
  verify('cancelled');
 });
 console.log('Cancelled receipt persisted across return to original root. No new runs or queued user message.');
}finally{
 for(const suffix of ['','-wal','-shm','-journal','.backend-lock'])await rm(db+suffix,{force:true});
}

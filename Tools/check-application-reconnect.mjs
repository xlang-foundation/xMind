// Live, billable test. Start once, then resume in another process with the
// same private journal, workspace, authenticated backend and benchmark session.
import {followTurn} from './application-client-v1.mjs';
import {createRequire} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,openSync,writeFileSync,fsyncSync,closeSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

const [mode,program,api,workspace,session_id,ajv,journal,editorRun]=process.argv.slice(2);
const Ajv=createRequire(import.meta.url)(ajv);
const validate=new Ajv({strict:false}).compile(JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url))));
const token=process.env.XMIND_AUTH_TOKEN,port=Number(api);
const options={program,port,token,validate,workspace};
const hash=value=>createHash('sha256').update(value).digest('hex');
const digest=r=>hash(JSON.stringify([r.seq,r.kind,r.payload]));
const moduleHash=hash(readFileSync(workspace+'/cinema/名字 filter.mjs'));
const prompt='Read cinema/名字 filter.mjs in this project. What does matchesName return for these calls in order? ("Jackie Chan","  CHAN  "), ("Rebecca Zhu","chan"), ("Ada","   "), (null,"Ada"). Reply with just a JSON array of four booleans. Do not modify anything or run commands.';
function status(id){
 const result=spawnSync(program,['--port',api,'status',id,'--json'],{encoding:'utf8',timeout:10000});
 assert.equal(result.status,0);
 const saved=JSON.parse(result.stdout);
 assert.ok(saved.id===id&&saved.session_id===session_id);
 return saved.state;
}
function save(fd,value){
 writeFileSync(fd,JSON.stringify(value)+'\n');fsyncSync(fd);
}
async function start(){
 const input={request_id:randomUUID(),session_id,workspace_revision:1,prompt};
 const fd=openSync(journal,'wx',0o600);
 const detach=new Error('Deliberate observer detach');
 let checkpoint;
 try{
  save(fd,{workspace,input,moduleHash});
  await followTurn({...options,workspace,input,commit:async(record,next)=>{
   save(fd,{checkpoint:next,digest:digest(record)});
   if(record.kind==='budget.model_call.started'){checkpoint=next;throw detach;}
  }});
  throw Error('No model request observed');
 }catch(error){if(error!==detach)throw error;}
 finally{closeSync(fd);}
 const state=status(checkpoint.run_id);
 console.log({checkpoint,state});assert.equal(state,'running');
}
async function resume(){
 const [header,...saved]=readFileSync(journal,'utf8').trimEnd().split('\n').map(line=>JSON.parse(line));
 assert.ok(header.workspace===workspace&&header.input.session_id===session_id&&
   header.input.prompt===prompt&&header.moduleHash===moduleHash);
 const {checkpoint}=saved.at(-1);
 assert.equal(checkpoint.request_id,header.input.request_id);
 const hashes=saved.map(r=>r.digest);
 const result=await followTurn({...options,checkpoint,commit:async record=>{hashes.push(digest(record));}});
 console.log(result);
 assert.equal(result.code,0);assert.equal(result.terminal,'run.completed');
 assert.equal(status(checkpoint.run_id),'completed');
 const replay=[],usage=[];let requests=0,answer,terminals=0;
 // Reconstruct the entire turn using only the pre-admission journal header.
 const recover={request_id:header.input.request_id,session_id:header.input.session_id};
 const again=await followTurn({...options,recover,commit:async record=>{
  replay.push(digest(record));
  if(record.kind==='budget.model_call.started')requests++;
  if(record.kind==='conversation.assistant')answer=record.payload.content;
  if(record.kind==='model.usage')usage.push(record.payload);
  if(record.kind==='run.completed')terminals++;
 }});
 assert.deepEqual(again,result);assert.deepEqual(replay,hashes);
 assert.equal(terminals,1);assert.ok(requests>0&&usage.length>0);
 console.log({records:hashes.length,digest:hash(hashes.join('')),requests,usage:JSON.stringify(usage)});
 assert.equal(hash(readFileSync(workspace+'/cinema/名字 filter.mjs')),moduleHash);
 assert.deepEqual(JSON.parse(answer),[true,false,true,false]);
 console.log('Recovered response, usage, status and replay verified');
}
// A turn sent by the editor uses its run ID as the watch request ID.
// Observe it without ever calling exec, even if its first replay is interrupted.
async function checkEditor(){
 const [header,...saved]=readFileSync(journal,'utf8').trimEnd().split('\n').map(line=>JSON.parse(line));
 assert.equal(header.workspace,workspace);
 assert.equal(header.input.session_id,session_id);
 assert.equal(header.moduleHash,moduleHash);
 assert.match(editorRun,/^[a-zA-Z0-9_-]{1,128}$/);
 assert.notEqual(editorRun,saved.at(-1).checkpoint.run_id);
 assert.equal(status(editorRun),'completed');
 const checkpoint={request_id:editorRun,run_id:editorRun,session_id,seq:0};
 const hashes=[],usage=[];
 let answer,requests=0,reads=0;
 const result=await followTurn({...options,checkpoint,commit:async record=>{
  hashes.push(digest(record));
  if(record.kind==='conversation.assistant')answer=record.payload.content;
  if(record.kind==='budget.model_call.started')requests++;
  if(record.kind==='model.usage')usage.push(record.payload);
  if(record.kind==='tool.started')reads++;
 }});
 assert.equal(result.code,0);
 assert.equal(result.terminal,'run.completed');
 const replay=[];
 const again=await followTurn({...options,checkpoint,commit:async record=>{replay.push(digest(record));}});
 assert.deepEqual(again,result);
 assert.deepEqual(replay,hashes);
 console.log({editorRun,records:hashes.length,digest:hash(hashes.join('')),requests,toolStarts:reads,usage:JSON.stringify(usage)});
 assert.ok(requests>0&&usage.length>0);
 assert.equal(hash(readFileSync(workspace+'/cinema/名字 filter.mjs')),moduleHash);
 assert.deepEqual(JSON.parse(answer),[false,true,false]);
}
try{
 assert.ok(token&&['start','resume','editor'].includes(mode));
 if(mode==='editor')await checkEditor();
 else await (mode==='start'?start():resume());
}catch(error){
 console.error('Reconnect check failed',mode,error.name,error.code??'',error.stack?.split('\n').find(s=>s.includes('at ')&&s.includes('reconnect.mjs:'))?.trim());
 process.exitCode=1;
}

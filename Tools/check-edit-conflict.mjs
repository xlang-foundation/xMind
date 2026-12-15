// Live, billable race against the native direct agent. Use a dedicated idle
// benchmark session. Never authorize a proposal or overwrite an existing file.
import {followTurn} from './application-client-v1.mjs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {openSync,readFileSync,writeSync,closeSync,statSync,fstatSync,unlinkSync,renameSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [program,api,workspace,session_id,ajv,mode]=process.argv.slice(2);
const require=createRequire(import.meta.url),Ajv=require(ajv);
const validate=new Ajv({strict:false}).compile(require('../doc/watch-v1.schema.json'));
const request_id=randomUUID().replaceAll('-','');
const name='race_'+request_id.slice(0,10)+'.cpp',target=join(workspace,name);
assert.ok(mode===undefined||mode==='--case-alias'||mode==='--replace-alias');
const alias='R'+name.slice(1);
const instruction=mode ? ' In edit_file use the same filename with only the first letter capitalized (uppercase R). Use the first read.' : '';
const prompt='Read '+name+' and change the return value of sample_count from 3 to 4 using a focused edit. Leave the comment alone. No commands.'+instruction;
const before='// revision one\nint sample_count() { return 3; }\n';
const concurrent=before.replace('one','two');
const fd=openSync(target,'wx+',0o600);
const original=fstatSync(fd,{bigint:true});
let expected=original;
function verify(text){
 const now=lstatSync(target,{bigint:true});
 assert.ok(now.isFile()&&now.dev===expected.dev&&now.ino===expected.ino&&now.nlink===1n);
 assert.ok(readFileSync(target,'utf8')===text,'Unexpected file contents. Keep for manual inspection.');
}
let changed=false;
const rows=[];
try{
 if(mode){
  const alternate=statSync(join(workspace,alias),{bigint:true});
  assert.ok(alternate.dev===original.dev&&alternate.ino===original.ino,'Requires case-insensitive storage');
  console.log('Check recorded edit path for',alias);
 }
 assert.equal(writeSync(fd,before),Buffer.byteLength(before));
 console.log('fixture',name,request_id);
 const result=await followTurn({program,port:Number(api),workspace,token:process.env.XMIND_AUTH_TOKEN,
  input:{request_id,session_id,workspace_revision:1,prompt},validate,diagnostics:true,toolReceipts:true,stopOnInput:true,
  commit:async event=>{
   const {seq,kind,payload}=event;
   if(kind==='run.queued')console.log('run',event.run_id);
   if(kind.startsWith('tool.')||kind.startsWith('operation.')||kind==='run.failed')
    console.log(seq,kind,payload.name??payload.tool??'',payload.reason??'',payload.operation_id??'');
   rows.push(event);
   if(!changed&&kind==='tool.completed'&&payload.name==='read_file'){
    verify(before);
    if(mode==='--replace-alias'){
     const temp=target+'.save';
     const save=openSync(temp,'wx+',0o600);
     try{
      assert.equal(writeSync(save,concurrent),Buffer.byteLength(concurrent));
      const replacement=fstatSync(save,{bigint:true});
      assert.notEqual(replacement.ino,original.ino);
      verify(before);
      renameSync(temp,target);
      expected=replacement;
      console.log('replaced original inode by rename');
     }finally{closeSync(save);}
    }else assert.equal(writeSync(fd,'two',before.indexOf('one'),'utf8'),3);
    verify(concurrent);
    changed=true;
    console.log('changed unrelated comment after read');
   }
  }});
 console.log('exit',result.code,result.terminal);
 assert.ok(changed);
 verify(concurrent);
 assert.equal(result.code,1);
 assert.equal(result.terminal,'run.failed');
 assert.equal(rows.at(-1).payload.reason,'file_version_conflict');
 assert.deepEqual(rows.filter(e=>e.kind==='tool.started').map(e=>e.payload.name),['read_file','edit_file']);
 assert.equal(rows.filter(e=>e.kind==='tool.failed'&&e.payload.name==='edit_file').length,1);
 assert.equal(rows.filter(e=>e.kind==='budget.model_call.started').length,1);
 assert.ok(!rows.some(e=>e.kind.startsWith('operation.')));
 verify(concurrent);unlinkSync(target);
 console.log('Concurrent bytes retained, zero approvals and no repeated actions. Removed owned fixture.');
}finally{closeSync(fd);}

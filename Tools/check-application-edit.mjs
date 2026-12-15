// Live, billable Vue fixture. Read the proposal privately, then type "allow REVIEW_ID" or "deny REVIEW_ID".
// node Tools/check-application-edit.mjs PROGRAM PORT SESSION WORKSPACE AJV [--page] [REQUEST RUN AFTER_SHA256]
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,realpathSync,statSync,lstatSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createInterface} from 'node:readline';
import {once} from 'node:events';

const args=process.argv.slice(2),page=args[5]==='--page';
if(page)args.splice(5,1);
const [program,port,session_id,workspace,ajv,prior,completed,approvedHash]=args;
const Ajv=createRequire(import.meta.url)(ajv);
const valid=new Ajv({strict:false}).compile(JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url))));
const root=realpathSync(workspace),dir=statSync(root,{bigint:true});
const workspace_id='posix-local-file-v1:'+dir.dev+':'+dir.ino;
const path=page?'cinema/index.html':'cinema/名字 filter.mjs',file=root+'/'+path;
const digest=value=>createHash('sha256').update(value).digest('hex');
const read=()=>{
 assert.ok(realpathSync(file)===file&&lstatSync(file).isFile()&&lstatSync(file).size<4096);
 return readFileSync(file,'utf8');
};
if(args.length!==5&&args.length!==8)throw Error('Expected either a new turn or all three replay fields');
if(prior!==undefined)assert.ok(/^[a-f0-9]{32}$/.test(prior)&&/^app_[a-f0-9]{64}$/.test(completed)&&digest(read())===approvedHash);
const before=read(),request_id=prior??randomBytes(16).toString('hex');
const input={request_id,session_id,workspace_revision:1,
 prompt:page?'Read cinema/index.html and connect its search box to the existing named export matchesName(name, query) from "./名字 filter.mjs". Use an inline module script and pass the original search value. Keep the gender filter, count, links and page layout working. Only change cinema/index.html. No commands or services. Report briefly when done.':'Improve matchesName in cinema/名字 filter.mjs. Ignore surrounding whitespace in the query and treat a whitespace-only query as matching every name. Preserve case-insensitive substring matching and the existing export. Edit just this file, no commands or services. Report the change briefly.'};
const exec=['exec','--workspace',root,'--stdin','--jsonl','--protocol','1'];
let run=completed,seq=0;
async function invoke(args,code,input,stream=false,onRecord){
 const child=spawn(program,['--port',port,...args],{stdio:['pipe','pipe','pipe']});
 const done=once(child,'close'),records=[];
 let document="";
 child.stderr.resume();
 child.stdin.end(input?JSON.stringify(input):'');
 for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
   assert.ok(!line.includes(process.env.XMIND_AUTH_TOKEN)&&!line.includes('\x1b'));
   if(!stream){document+=line+"\n";continue;}
   const row=JSON.parse(line);
   {
     if(!run){run=row.run_id;console.log({request_id,run});}
     assert.ok(valid(row)&&row.session_id===session_id&&row.request_id===request_id&&row.run_id===run&&row.seq>seq);
     seq=row.seq;
   }
   records.push(row);
   if(onRecord)await onRecord(row);
 }
 const [status]=await done;
 assert.equal(status,typeof code==="function"?code():code,args[0]+' returned '+status);
 return stream?records:[JSON.parse(document)];
}
const [caps]=await invoke(['capabilities','--json'],0);
assert.ok(['review','decide','status'].every(x=>caps.json_commands.includes(x))&&['exec','watch'].every(x=>caps.jsonl_commands.includes(x)));
let combined,code,allowed,expected=before;
const approvals=new Set();
if(prior){
 const [saved]=await invoke(['status',run,'--json'],0);
 assert.ok(saved.id===run&&saved.session_id===session_id&&saved.state==='completed');
 combined=await invoke(['watch',run,'--after','0','--jsonl'],0,undefined,true);
 code=0;allowed=true;expected=before;
}else{
 const first=await invoke(exec,4,input,true);
 async function reviewPending(pending){
  if(pending.kind!=='operation.awaiting_approval')return;
  assert.ok(allowed!==false&&approvals.size<(page?4:1));
  const op=pending.payload.operation_id;
  assert.ok(!approvals.has(op));approvals.add(op);
  const before=expected;
  const [review]=await invoke(['review',run,op,'--json'],0);
  assert.ok(review.workspace_id===workspace_id&&review.workspace_revision===1&&review.session_id===session_id&&
   review.tool==='replace_file'&&review.expires_unix_ms>Date.now());
  const plan=JSON.parse(review.arguments_json);
  assert.ok(plan.workspace_id===workspace_id&&plan.target_workspace_id===workspace_id&&plan.folder_id===workspace_id&&
   plan.workspace_revision===1&&plan.path===path&&plan.before_content===before&&read()===before&&plan.before_sha256===digest(before)&&
   plan.after_content!==before&&plan.after_content.length<4096&&digest(plan.after_content)===plan.after_sha256);
  console.log(JSON.stringify({path,op,review_id:review.review_id,before,after:plan.after_content}));
  const choice=createInterface({input:process.stdin,terminal:false});
  const timer=setTimeout(()=>choice.close(),Math.max(1,review.expires_unix_ms-Date.now()));
  let answer;
  try{for await(const line of choice){answer=line;break;}}
  finally{clearTimeout(timer);choice.close();process.stdin.pause();}
  const {review_id}=review;
  assert.ok(answer==='allow '+review_id||answer==='deny '+review_id);
  const decision=answer.split(' ')[0];allowed=decision==='allow';
  assert.ok(read()===before&&Date.now()<review.expires_unix_ms);
  const [receipt]=await invoke(['decide',run,op,'--stdin','--json'],0,{review_id,decision});
  assert.equal(receipt.state,allowed?'ready':'denied');
  expected=allowed?plan.after_content:before;
 }
 assert.equal(first.at(-1).kind,'operation.awaiting_approval');
 await reviewPending(first.at(-1));
 const tail=await invoke(['watch',run,'--after',String(seq),'--jsonl'],()=>allowed?0:130,undefined,true,reviewPending);
 combined=first.concat(tail);
 code=allowed?0:130;
}
const [status]=await invoke(['status',run,'--json'],0);
assert.ok(status.id===run&&status.session_id===session_id&&status.state===(allowed?'completed':'cancelled'));
assert.equal(combined.at(-1).kind,'run.'+status.state);
const count=kind=>combined.filter(row=>row.kind===kind).length;
const planned=combined.filter(row=>row.kind==='operation.awaiting_approval').map(row=>row.payload.operation_id);
assert.ok(planned.length>0&&planned.length<=(page?4:1)&&new Set(planned).size===planned.length);
if(!prior)assert.deepEqual([...approvals],planned);
for(const kind of ['operation.executing','operation.succeeded']){
 assert.deepEqual(combined.filter(row=>row.kind===kind).map(row=>row.payload.operation_id),allowed?planned:planned.slice(0,-1));
}

assert.ok(read()===expected);
seq=0;
const replay=await invoke(exec,code,input,true);
const fingerprint=rows=>digest(JSON.stringify(rows.map(({seq,kind,payload})=>[seq,kind,payload])));
assert.ok(fingerprint(replay)===fingerprint(combined)&&read()===expected);
console.log({state:status.state,records:combined.length,seq,sha256:digest(expected),
 requests:count('budget.model_call.started'),usage:combined.filter(r=>r.kind==='model.usage').map(r=>r.payload)});
console.log('Edit and replay verified');

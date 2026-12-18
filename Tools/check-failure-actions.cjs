// Read-only replay of the retained Mac benchmark failures. Run from the
// checkout with XMIND_AUTH_TOKEN set for the matching loopback API.
const [port,workspaceDb,indexHtml]=process.argv.slice(2);
if(!/^[1-9][0-9]{0,4}$/.test(port)||Number(port)>65535||!workspaceDb||!indexHtml||!process.env.XMIND_AUTH_TOKEN)
 throw Error('Supply API port, benchmark database, UI index.html and XMIND_AUTH_TOKEN');
const assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{DatabaseSync}=require('node:sqlite');
const {JSDOM}=require('../extensions/vscode/node_modules/jsdom');
const db=new DatabaseSync(workspaceDb,{readOnly:true});
const root='http://127.0.0.1:'+port;
const counts=()=>db.prepare('SELECT (select count(*) from runs) AS runs,(select count(*) from operations) AS actions,(select count(*) from events) AS events').get();
const before=counts();
const get=async (route,expected=200)=>{
 const res=await fetch(root+route,{headers:{Authorization:'Bearer '+process.env.XMIND_AUTH_TOKEN},redirect:'error',signal:AbortSignal.timeout(5000)});
 assert.equal(res.status,expected);return res.json();
};
const duration='cacb9ff873fc461ba3655cac4965a7b0';
const cases=[
 [duration,['Edited duration_test.cpp','Command · exit 1','Command · exit 0','Command · exit 0']],
 ['64c533d1e5d1cba2411fa5b5589fc0d3',['Edited intervals.hpp']],
 ['e10aa63786f849d39b04ef27f3794add',['Edited intervals.mk']],
 ['app_0da48a84fb0821b9bc373103636e9fa9c27d9a5afd4678a20f9d2235038c620c',['Command · exit 1','Command · exit 1']],
 ['494155d23b0815fded7b0c3cf8fc0913',['Command · exit 0']],
 ['3c3252d88418b05f781e0e552beb98bb',['Command · timed out']]
];
(async()=>{
const dom=new JSDOM(readFileSync(indexHtml,'utf8'),{runScripts:'outside-only',url:'http://127.0.0.1:52337/ui/'});
const w=dom.window,d=w.document,posted=[],errors=[];
w.addEventListener('error',e=>{errors.push(e.message);e.preventDefault()});
let lookup,copy;
w.xMindView={postMessage:m=>{
 if(m.type==='failed-prompt')lookup=m;
 else if(m.type==='copy')copy=m.text;
 else posted.push(m.type);
}};w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
const send=data=>w.dispatchEvent(new w.MessageEvent('message',{source:w,origin:w.location.origin,data}));
try{
 for(const src of ['extensions/vscode/patch-review.js','extensions/vscode/media/chat.js','views/browser/layout.js'])w.eval(readFileSync(src,'utf8'));
 const runs=db.prepare("SELECT DISTINCT r.id FROM runs r JOIN operations o ON o.run_id=r.id WHERE r.state='failed'").all();
 for(const {id} of runs)if(!cases.some(([known])=>known===id))cases.push([id]);
 let reports=0,verified=0;
 for(const [id,expected] of cases){
  const route='/v1/runs/'+id;
  const run=await get(route),operations=await get(route+'/operations');
  assert.equal(run.state,'failed');assert.equal(run.id,id);
  const event=db.prepare("select seq,kind,run_id,payload from events where run_id=? and kind='run.failed'").get(id);
  event.data=JSON.parse(event.payload);
  const session=run.session_id;
  const deleted=db.prepare('SELECT 1 FROM deleted_sessions WHERE id=?').get(session);
  if(deleted)await get('/v1/sessions/'+session+'/messages?limit=40',404);
  send({type:'history',history:[]});
  send({type:'reset-run'});send({type:'runs',selected:id,runs:[run]});
  send({type:'event',event});send({type:'operations',operations});
  const list=d.getElementById('failure-actions');
  const labels=[...list.querySelectorAll('bdi')].map(el=>el.textContent);
  if(expected)assert.deepEqual(labels,expected);
  const saved=db.prepare("SELECT id,state,tool,result FROM operations WHERE run_id=?").all(id);
  assert.equal(labels.length,saved.length);
  assert.equal(copy,undefined);
  d.getElementById('copy-recovery-report').click();
  const lines=copy.split('\n');
  const order=[...list.querySelectorAll('p')].find(p=>/^(All test reports predate|Test reports before)/.test(p.textContent));
  const steps=2+Number(!!d.getElementById('turn-deadline-note')?.textContent)+Number(!!order);
  assert.equal(lines.length,labels.length+steps);
  if(order)assert.equal(lines[steps-1],order.textContent);
  if(id==='8a681c6b329f45419d2e765c0a04cb39'){
   assert.equal(order?.textContent,'Test reports before the latest edit · 1 of 2');
   assert.equal(lines.filter(line=>line.includes('CTest reported 1 test')).length,2);
  }
  for(const [i,op] of operations.entries()){
   const row=saved.find(it=>it.id===op.id);
   assert.ok(row);
   assert.ok(lines[i+steps].startsWith((i+1)+'. '+labels[i]));
   if(row.state==='succeeded'&&['create_file','replace_file'].includes(row.tool)){
    assert.equal(labels[i],(row.tool==='create_file'?'Created ':'Edited ')+JSON.parse(row.result).path);
    verified++;
   }else if(['succeeded','failed'].includes(row.state)&&row.tool==='run_process'){
    const result=JSON.parse(row.result);
    const exit=result.termination==='exited'?'exit '+result.exit_code:result.termination.replace('_',' ');
    assert.ok(labels[i].startsWith('Command · '+exit));
    assert.ok(lines[i+steps].endsWith(' · '+result.elapsed_ms+' ms'));
    verified++;
   }
  }
  reports++;
  if(id===duration){
   assert.match(copy,/Model request timed out/);
   assert.match(copy,/1 file change recorded · 2 commands exited 0 · 1 command exited nonzero/);
   assert.match(copy,/exit 1 · Compiler · 450 ms/);
   assert.match(copy,/exit 0 · Compiler · 277 ms/);
   assert.match(copy,/exit 0 · First argument repeats the program name · 70 ms/);
   assert.doesNotMatch(copy,/duplicate symbol|\/Users\/|g\+\+|#include/);
   const history=d.querySelector('#operations').textContent;
   assert.match(history,/First argument repeats the program name/);
   assert.match(history,/can access files outside this workspace/);
   assert.doesNotMatch(history,/before approval|before allowing it/);
  }
  copy=undefined;
  for(const [i,button] of [...list.querySelectorAll('li button')].entries()){
   d.getElementById('details-files').click();
   button.click();assert.equal(d.getElementById('inspector-activity').hidden,false);
   assert.equal(d.activeElement.dataset.operationId,operations[i].id);
  }
  assert.equal(d.getElementById('edit-failed-prompt'),null);
  if(expected)console.log(id.slice(0,12),event.data.reason,expected,deleted?'deleted session':'history pending');
 }
 console.log('Checked',reports,'local reports and',verified,'file and process receipts');
 const failed=db.prepare(`SELECT r.id,r.session_id,m.seq,json_extract(m.payload,'$.content') AS content
   FROM runs r JOIN task_messages t ON t.run_id=r.id JOIN messages m ON t.message_seq=m.seq
   WHERE r.state='failed' AND m.role='user' AND m.session_id=r.session_id AND m.execution_run_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM deleted_sessions d WHERE d.id=r.session_id)
   ORDER BY r.session_id,m.seq DESC`).all();
 assert.ok(failed.length>0);
 const {BackendClient,SessionHistoryPager}=require(process.cwd()+'/extensions/vscode/client.js');
 const pager=new SessionHistoryPager(new BackendClient(root,()=>process.env.XMIND_AUTH_TOKEN));
 let session,turns,history,older=0;
 for(const saved of failed){
  const id=saved.id;
  if(session!==saved.session_id){
   session=saved.session_id;
   const snapshot=await pager.select(session);
   turns=snapshot.turnMetrics;history=snapshot.history;
   send({type:'sessions',selected:session,workspace_id:'benchmark',sessions:[{id:session,title:'Benchmark'}]});
   send({type:'history',history,turnMetrics:turns});
  }
  const turn=turns.find(t=>t.run_id===id);
  assert.equal(turn.session_id,session);assert.equal(turn.first,saved.seq);
  send({type:'reset-run'});send({type:'runs',selected:id,runs:[{id,state:'failed'}]});
  const event=db.prepare("select seq,kind,run_id,payload from events where run_id=? and kind='run.failed'").get(id);
  send({type:'event',event:{...event,data:JSON.parse(event.payload)}});
  const edit=d.getElementById('edit-failed-prompt'),prompt=d.getElementById('prompt');
  assert.ok(edit);
  prompt.value='Keep this draft';edit.click();assert.equal(prompt.value,'Keep this draft');
  assert.equal(lookup,undefined);
  prompt.value='';edit.click();
  if(saved.seq<history[0].seq){
   assert.ok(lookup);assert.equal(lookup.first,saved.seq);assert.equal(lookup.run_id,id);
   await pager.failedPrompt(lookup,session,id,send,()=>true);
   assert.equal(pager.snapshot().history,history);older++;lookup=undefined;
  }
  assert.equal(lookup,undefined);
  assert.ok(prompt.value===saved.content.replace(/\r\n?/g,'\n'),'Saved prompt did not match');
  assert.equal(d.activeElement,prompt);
  prompt.value='';
 }
 await new Promise(resolve=>setImmediate(resolve));
 console.log('Restored',failed.length,'prompts with',older,'direct lookups outside the current page');
 assert.equal(copy,undefined);assert.deepEqual(errors,[]);assert.deepEqual(posted,['ready']);
 assert.deepEqual(counts(),before);console.log('Unchanged',before,'host messages',posted);
}finally{w.close();db.close();}
})().catch(e=>{console.error('Replay failed',e.name,e.code??'',e.stack?.match(/check-failure-actions[.]cjs:\d+:\d+/g));process.exitCode=1});

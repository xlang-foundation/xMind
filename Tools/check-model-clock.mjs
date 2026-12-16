// Replay model lifecycle events from an existing benchmark database.
// No live service, provider credentials, prompt text or tool arguments required.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const [database,html,...runs]=process.argv.slice(2);
assert.ok(database&&html&&runs.length,'Supply database, UI index.html and one or more completed run IDs');
const require=createRequire(new URL('../extensions/vscode/package.json',import.meta.url));
const {JSDOM}=require('jsdom');
const db=new DatabaseSync(database,{readOnly:true});
const events=db.prepare(`SELECT seq,kind,payload FROM events WHERE run_id=? AND kind IN (
 'run.running','budget.model_call.started','agent.model_call_limits','model.http_first_body','agent.incomplete_action_retry',
 'budget.model_call.finished','budget.model_call.interrupted',
 'run.completed','run.failed','run.cancelled') ORDER BY seq`);
try{
 for(const id of runs){
  assert.match(id,/^(?:[0-9a-f]{32}|app_[0-9a-f]{64})$/);
  const dom=new JSDOM(readFileSync(html,'utf8'),{runScripts:'outside-only',url:'http://localhost/ui/'});
  const win=dom.window,doc=win.document,posted=[];
  try{
   let time=Date.now(),start,limits,terminal,calls=0;
   const ticks=new Set(),errors=[];
   win.addEventListener('error',e=>{errors.push(e.message);e.preventDefault();});
   win.Date.now=()=>time;
   win.setInterval=fn=>{ticks.add(fn);return fn;};
   win.clearInterval=fn=>ticks.delete(fn);
   win.xMindView={postMessage:msg=>posted.push(msg.type)};
   win.TextDecoder=TextDecoder;win.TextEncoder=TextEncoder;
   for(const file of ['extensions/vscode/patch-review.js','extensions/vscode/media/chat.js','views/browser/layout.js'])
    win.eval(readFileSync(new URL('../'+file,import.meta.url),'utf8'));
   const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
   const clock=doc.querySelector('#inspector-activity #model-call-clock');
   assert.ok(clock);
   send({type:'runs',selected:id,runs:[{id,state:'running'}]});
   for(const {seq,kind,payload} of events.all(id)){
    const data=JSON.parse(payload);
    if(kind==='run.running')time=data.started_ms;
    if(kind==='budget.model_call.started'){
     start=time=data.at_ms;limits=undefined;calls++;
    }
    if(kind==='agent.model_call_limits')limits=data;
    if(kind==='budget.model_call.finished'){
     time=data.at_ms;
     for(const tick of ticks)tick();
     const elapsed=Math.floor((time-start)/1000);
     const expected='Model call '+elapsed+'s'+(limits?
      ' · Call limit '+limits.deadline_ms/1000+'s · Network idle limit '+limits.idle_ms/1000+'s'+
      // Only lifecycle events are replayed. No traffic or text is simulated.
      (time-start>=limits.deadline_ms?' · Waiting for backend status':
       time-start>=limits.idle_ms?' · Network traffic can continue between updates.':''):'');
     assert.equal(clock.hidden,false);
     assert.equal(clock.textContent,expected);
     console.log(id,calls,expected);
    }
    send({type:'event',event:{run_id:id,seq,kind,data}});
    if(limits?.response_format && (kind==='agent.model_call_limits'||kind==='model.http_first_body')){
     const json=limits.response_format==='json';
     assert.ok(json||limits.response_format==='stream');
     const expected=kind==='agent.model_call_limits'?
      (json?'Waiting for complete reply…':'Waiting for model…'):
      (json?'Receiving complete reply…':'Waiting for first token…');
     assert.equal(doc.getElementById('activity-now').textContent,expected);
     assert.equal(doc.getElementById('turn-progress-text').textContent,expected);
    }
    if(kind==='budget.model_call.finished'||kind==='budget.model_call.interrupted')assert.equal(clock.hidden,true);
    if(['run.failed','run.completed','run.cancelled'].includes(kind)){
     terminal=kind;assert.equal(clock.hidden,true);
     if(data.reason==='provider_timeout'){
      const card=doc.getElementById('run-failure');
      assert.equal(card.hidden,false);
      assert.match(card.textContent,data.timeout_kind==='idle'?/stopped making progress/:/timed out|time limit/);
     }
    }
   }
   assert.deepEqual(errors,[]);
   assert.ok(calls&&terminal);
   assert.ok(!posted.some(type=>['send','cancel','decide'].includes(type)));
   console.log(terminal);
  }finally{win.close();}
 }
}finally{db.close();}

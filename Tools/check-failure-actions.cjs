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
const get=async route=>{
 const res=await fetch(root+route,{headers:{Authorization:'Bearer '+process.env.XMIND_AUTH_TOKEN},redirect:'error',signal:AbortSignal.timeout(5000)});
 assert.equal(res.status,200);return res.json();
};
const cases=[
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
w.xMindView={postMessage:m=>posted.push(m.type)};w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
const send=data=>w.dispatchEvent(new w.MessageEvent('message',{source:w,origin:w.location.origin,data}));
try{
 for(const src of ['extensions/vscode/patch-review.js','extensions/vscode/media/chat.js','views/browser/layout.js'])w.eval(readFileSync(src,'utf8'));
 for(const [id,expected] of cases){
  const route='/v1/runs/'+id;
  const run=await get(route),operations=await get(route+'/operations');
  assert.equal(run.state,'failed');assert.equal(run.id,id);
  const event=db.prepare("select seq,kind,run_id,payload from events where run_id=? and kind='run.failed'").get(id);
  event.data=JSON.parse(event.payload);
  send({type:'reset-run'});send({type:'runs',selected:id,runs:[run]});
  send({type:'event',event});send({type:'operations',operations});
  const list=d.getElementById('failure-actions');
  assert.deepEqual([...list.querySelectorAll('bdi')].map(el=>el.textContent),expected);
  for(const [i,button] of [...list.querySelectorAll('button')].entries()){
   d.getElementById('details-files').click();
   button.click();assert.equal(d.getElementById('inspector-activity').hidden,false);
   assert.equal(d.activeElement.dataset.operationId,operations[i].id);
  }
  console.log(id.slice(0,12),event.data.reason,expected);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(posted,['ready']);
 assert.deepEqual(counts(),before);console.log('Unchanged',before,'host messages',posted);
}finally{w.close();db.close();}
})().catch(e=>{console.error('Replay failed',e.name,e.code??'');process.exitCode=1});

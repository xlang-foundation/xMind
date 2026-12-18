// For reviewed benchmark files only. Node VM and JSDOM are test tools, not a sandbox.
// node --experimental-vm-modules Tools/check-cinema-page.mjs WORKSPACE JSDOM HTML_SHA256 MODULE_SHA256 [--reset [--live-count]]
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {SourceTextModule,SyntheticModule} from 'node:vm';
import {setImmediate} from 'node:timers/promises';

const [workspace,jsdom,htmlHash,moduleHash,mode,liveCount,...extra]=process.argv.slice(2);
assert.ok(!extra.length&&(mode===undefined||mode==='--reset'));
assert.ok(liveCount===undefined||(mode==='--reset'&&liveCount==='--live-count'));
const {JSDOM}=createRequire(import.meta.url)(jsdom);
const read=name=>readFileSync(resolve(workspace,'cinema',name));
function reviewed(name,hash){
 const bytes=read(name);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
 return bytes.toString('utf8');
}
const html=reviewed('index.html',htmlHash);
const source=reviewed('名字 filter.mjs',moduleHash);
const data=JSON.parse(read('stars.json'));
assert.equal(data.length,1593);
assert.equal(new Set(data.map(r=>r.pageid)).size,data.length);
assert.ok(data.every(r=>Number.isSafeInteger(r.pageid)&&r.pageid>0&&r.source==='https://en.wikipedia.org/?curid='+r.pageid));
const dom=new JSDOM(html,{url:'http://127.0.0.1:5173/',runScripts:'outside-only'});
try{
 const {document}=dom.window,context=dom.getInternalVMContext();
 const countRegion=document.querySelector('#count');
 const [script]=document.scripts;
 assert.equal(document.scripts.length,1);
 assert.ok(script.type==='module'&&!script.src,'Expected the inline module');
 const original=new SourceTextModule(source,{context});
 await original.link(()=>{throw Error('Unexpected import in search module');});
 await original.evaluate();
 const queries=[];
 const instrumented=new SyntheticModule(['matchesName'],function(){
   this.setExport('matchesName',(name,query)=>{
     queries.push(query);
     return original.namespace.matchesName(name,query);
   });
 },{context});
 const home=new SourceTextModule(script.textContent,{context});
 let imports=0,requests=0;
 await home.link(specifier=>{
   assert.equal(decodeURIComponent(specifier),'./名字 filter.mjs');
   imports++;return instrumented;
 });
 assert.equal(imports,1);
 dom.window.fetch=async path=>{
   assert.equal(new URL(path,document.baseURI).href,'http://127.0.0.1:5173/stars.json');
   requests++;return {ok:true,json:async()=>structuredClone(data)};
 };
 await home.evaluate({timeout:5000});
 await setImmediate();
 assert.equal(requests,1);
 const search=document.querySelector('input'),filter=document.querySelector('#filter');
 assert.ok(search&&filter);
 function verify(expected){
   const male=expected.filter(r=>r.gender==='male').length;
   const female=expected.filter(r=>r.gender==='female').length;
   const counts='Total: '+expected.length+(mode==='--reset'?', Male: '+male+', Female: '+female:'');
   const count=document.querySelector('#count');
   assert.equal(count.textContent,counts);
   if(liveCount){
     assert.equal(count,countRegion,'Keep the original live region mounted while updating its text');
     assert.equal(count.getAttribute('aria-live'),'polite');
     assert.equal(count.getAttribute('aria-atomic'),'true');
   }
   const actual=[...document.querySelectorAll('#list li a')].map(a=>[a.textContent,a.getAttribute('href')]);
   assert.deepEqual(actual,expected.map(r=>[r.name,r.source]));
   if(mode!=='--reset')return;
   const visible=el=>{
     for(;el;el=el.parentElement){
       const css=dom.window.getComputedStyle(el);
       if(el.hidden||css.display==='none'||css.visibility==='hidden')return false;
     }
     return true;
   };
   const buttons=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Reset filters'&&visible(b));
   const message=[...document.querySelectorAll('body *:not(script)')].some(el=>
     [...el.childNodes].some(n=>n.nodeType===3&&n.textContent.includes('No matching actors'))&&visible(el));
   assert.equal(message,expected.length===0,'Empty-state message visibility');
   assert.equal(buttons.length,expected.length===0?1:0,'Reset button visibility');
   return buttons[0];
 }
 if(mode==='--reset')verify(data);
 const cases=[['  ChAn  ','all'],['  ChAn  ','female'],['  ChAn  ','male'],['zzzzqqq','all'],['    ','female'],['','all']];
 for(const [term,gender] of cases){
   filter.value=gender;
   filter.dispatchEvent(new dom.window.Event('change'));
   queries.length=0;
   search.value=term;
   search.dispatchEvent(new dom.window.Event('input'));
   assert.ok(queries.length>0&&queries.every(x=>x===term),'Search must pass the original input to the imported function');
   const expected=data.filter(r=>(gender==='all'||r.gender===gender)&&r.name.toLowerCase().includes(term.trim().toLowerCase()));
   verify(expected);
   console.log(JSON.stringify({term,gender,results:expected.length,calls:queries.length}));
 }
 if(mode==='--reset'){
   for(const action of ['escape','reset','reset']){
     filter.value='female';
     filter.dispatchEvent(new dom.window.Event('change'));
     search.value='ZzzNonexistent';
     search.dispatchEvent(new dom.window.Event('input'));
     const button=verify([]);
     if(action==='escape'){
       search.focus();
       search.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     }else{
       button.focus();
       button.click();
     }
     assert.equal(search.value,'');
     assert.equal(filter.value,action==='escape'?'female':'all');
     assert.equal(document.activeElement,search);
     verify(action==='escape'?data.filter(r=>r.gender==='female'):data);
   }
   assert.equal(requests,1);
   console.log('Escape, repeated reset, focus, counts and source links passed');
 }
}finally{dom.window.close();}

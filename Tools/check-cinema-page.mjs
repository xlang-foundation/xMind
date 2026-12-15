// For reviewed benchmark files only. Node VM and JSDOM are test tools, not a sandbox.
// node --experimental-vm-modules Tools/check-cinema-page.mjs WORKSPACE JSDOM HTML_SHA256 MODULE_SHA256
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {SourceTextModule,SyntheticModule} from 'node:vm';
import {setImmediate} from 'node:timers/promises';

const [workspace,jsdom,htmlHash,moduleHash]=process.argv.slice(2);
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
const dom=new JSDOM(html,{url:'http://127.0.0.1:5173/',runScripts:'outside-only'});
try{
 const {document}=dom.window,context=dom.getInternalVMContext();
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
 const cases=[['  ChAn  ','all'],['  ChAn  ','female'],['  ChAn  ','male'],['zzzzqqq','all'],['    ','female'],['','all']];
 for(const [term,gender] of cases){
   filter.value=gender;
   filter.dispatchEvent(new dom.window.Event('change'));
   queries.length=0;
   search.value=term;
   search.dispatchEvent(new dom.window.Event('input'));
   assert.ok(queries.length>0&&queries.every(x=>x===term),'Search must pass the original input to the imported function');
   const expected=data.filter(r=>(gender==='all'||r.gender===gender)&&r.name.toLowerCase().includes(term.trim().toLowerCase()));
   assert.equal(document.querySelector('#count').textContent,'Total: '+expected.length);
   const actual=[...document.querySelectorAll('#list li a')].map(a=>[a.textContent,a.getAttribute('href')]);
   assert.deepEqual(actual,expected.map(r=>[r.name,r.source]));
   console.log(JSON.stringify({term,gender,results:expected.length,calls:queries.length}));
 }
}finally{dom.window.close();}

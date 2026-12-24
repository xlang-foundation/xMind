'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('../../../extensions/vscode/node_modules/jsdom');
const source=require('node:fs').readFileSync(require.resolve('../../../Native/src/browser_dom.hpp'),'utf8').split('R"JS(')[1].split(')JS"')[0];
test('shared tab activation checks the observed button and dispatches once without a pointer',()=>{
 const {window:w}=new JSDOM('<button aria-label="Submit">Submit</button><input type="number" value="2" aria-label="Count">',{runScripts:'outside-only'});
 try{
  const button=w.document.querySelector('button'),run=w.eval(source);
  w.Element.prototype.getClientRects=w.Range.prototype.getClientRects=()=>[{}];
  w.Element.prototype.scrollIntoView=()=>{};
  w.document.elementFromPoint=()=>button;
  w.scrollBy=({top})=>{w.scrollY+=top;};
  let clicks=0;button.onclick=()=>clicks++;
  const page=run({action:'snapshot',start:0});
  assert.equal(page.controls[1].number,2);
  const click={action:'click',index:page.controls[0].index,activateButton:true};
  assert.equal(run(click).dispatched,'click');
  w.document.elementFromPoint=()=>w.document.body;
  assert.ok(run(click).error);
  w.document.elementFromPoint=()=>button;
  button.setAttribute('aria-label','Other');
  assert.ok(run(click).error);
  assert.equal(clicks,1);
  assert.equal(run({action:'scroll',delta:120}).to,120);
 }finally{w.close();}
});

test('snapshot includes bounded visible results beyond the primary landmark',()=>{
 const {window:w}=new JSDOM('<main>Page</main><div id="host"></div><table><tr><td>Ready</td></tr></table><output aria-hidden="true">private</output>',{runScripts:'outside-only'});
 try{
  w.Element.prototype.getClientRects=w.Range.prototype.getClientRects=()=>[{}];
  w.document.querySelector('#host').attachShadow({mode:'open'}).innerHTML='<div role="status">Completed</div><pre>'+ 'x'.repeat(5000)+'</pre>';
  const page=w.eval(source)({action:'snapshot',start:0});
  assert.match(page.text,/Ready/);assert.match(page.text,/Completed/);
  assert.doesNotMatch(page.text,/private/);assert.ok(page.text.length<2050);
 }finally{w.close();}
});

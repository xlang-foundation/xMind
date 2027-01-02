'use strict';
// DOM renderer contracts use labeled fixtures. No fixture is inserted into the
// interactive preview, and these tests do not claim live model execution.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
// For the installed-client check, use the verified VSIX files throughout.
const installed=process.env.XMIND_TEST_RENDERER_ROOT;
const clientRoot=installed?fs.realpathSync(installed):path.resolve(__dirname,'..');
const {html}=require(path.join(clientRoot,'webview.js'));
const reviewSource=()=>installed
 ?fs.readFileSync(path.join(clientRoot,'browser-runtime/assets/patch-review.js'),'utf8')
 :require('../scripts/review-asset.cjs')().toString();
function renderer({batchFrames=false}={}){
  const dom=new JSDOM(html('fixture-nonce',{source:'https://fixture',css:'fixture.css',marked:'marked.js',purify:'purify.js',script:'chat.js'}),{runScripts:'outside-only'}),posted=[];
  // JSDOM has no native dialog methods. Model only that browser platform API;
  // the production handlers and messages remain under test.
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new dom.window.Event('close'));};
  const callbackErrors=[];
  dom.window.addEventListener('error',event=>{callbackErrors.push(event.error?.message??event.message);event.preventDefault();});
  const closeWindow=dom.window.close.bind(dom.window);
  dom.window.close=()=>{closeWindow();assert.deepEqual(callbackErrors,[],'Renderer event callbacks must not fail silently');};
  const frames=new Map();let frameId=0;
  dom.window.requestAnimationFrame=callback=>{frames.set(++frameId,callback);return frameId;};dom.window.cancelAnimationFrame=id=>frames.delete(id);
  const paint=()=>{const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(0);};
  dom.window.acquireVsCodeApi=()=>({postMessage:message=>posted.push(message)});
  dom.window.TextDecoder=TextDecoder;
  dom.window.TextEncoder=TextEncoder;
  for(const file of ['patch-review.js','node_modules/marked/lib/marked.umd.js','node_modules/dompurify/dist/purify.min.js','media/chat.js']) dom.window.eval(fs.readFileSync(path.join(clientRoot,file),'utf8'));
  return {dom,posted,paint,pendingFrames:()=>frames.size,send:data=>{dom.window.dispatchEvent(new dom.window.MessageEvent('message',{data}));if(!batchFrames)paint();}};
}

test('conversation turns show right-side prompts, collapsed activity and the final answer with no user heading',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  const history=[{id:'msg_1',role:'user',data:{content:'Build the project'}},{id:'msg_2',role:'assistant',data:{content:'Inspecting files',tool_calls:[{name:'read_file'}]}},{id:'msg_3',role:'tool',data:{content:'Verbose result'}},{id:'msg_4',role:'assistant',data:{content:'Build complete'}}];
  r.send({type:'history',history});assert.equal(doc.querySelector('#history>.user h4'),null);assert.equal(doc.querySelectorAll('#history>.assistant').length,1);assert.match(doc.querySelector('#history>.assistant .message-body').textContent,/Build complete/);
  const activity=doc.querySelector('.turn-activity');assert.equal(activity.open,false);assert.equal(activity.querySelectorAll('.message').length,2);assert.equal(doc.querySelector('#run-activity').open,false);
  activity.open=true;r.send({type:'transcript',history:[...history,{id:'msg_5',role:'user',data:{content:'Next feature'}}]});assert.equal(doc.querySelector('.turn-activity').open,true,'transcript updates retain explicit expansion');assert.equal(r.posted.length,1,'only readiness is posted; inspecting history executes nothing');
  r.send({type:'status',text:'running'});assert.equal(doc.getElementById('turn-progress').hidden,false);r.send({type:'event',event:{kind:'model.text',data:{text:'intermediate'}}});assert.equal(doc.querySelector('#live .streaming').hidden,true);r.send({type:'event',event:{kind:'model.tool_delta',data:{}}});r.send({type:'event',event:{kind:'model.done',data:{}}});assert.equal(doc.querySelector('#live article').hidden,true);r.send({type:'status',text:'completed'});assert.equal(doc.getElementById('turn-progress').hidden,true);
 }finally{r.dom.window.close();}
});
test('assistant paragraphs and inline code preserve spaces inside quoted source',()=>{
 const r=renderer(),w=r.dom.window,d=w.document;
 try{
  const css=d.createElement('style');
  css.textContent=fs.readFileSync(path.join(clientRoot,'media/chat.css'),'utf8');
  d.head.append(css);
  const line="assert.equal(matchesName('Jackie Chan', '  CHAN  '), true);";
  r.send({type:'history',history:[{id:'quoted',role:'assistant',data:{content:line+'\n\n`'+line+'`\n\n~~~\n'+line+'\n~~~'}}]});
  for(const selector of ['p','code']){
   const el=d.querySelector('#history .assistant .message-body '+selector);
   assert.equal(el.textContent,line);
   assert.equal(w.getComputedStyle(el).whiteSpace,'pre-wrap');
  }
  assert.equal(w.getComputedStyle(d.querySelector('#history .assistant pre')).whiteSpace,'pre');
  assert.notEqual(w.getComputedStyle(d.querySelector('#history .assistant pre code')).whiteSpace,'pre-wrap');
 }finally{w.close();}
});
test('session usage shortcuts open locally in the editor and browser',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),panel=d.getElementById('editor-metrics');
 try{
  function open(command){
   p.focus();p.value=command.slice(0,4);p.dispatchEvent(new w.Event('input'));
   assert.match(d.getElementById('command-suggestions').textContent,/session usage/);
   p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Tab'}));
   assert.equal(p.value,command);
   d.getElementById('send').click();assert.equal(p.value,'');
  }
  open('/usage');assert.equal(panel.open,true);
  open('/metrics');assert.equal(panel.open,true);
  panel.remove();
  const tab=d.createElement('button');tab.id='details-metrics';d.body.append(tab);
  let clicks=0;tab.onclick=()=>clicks++;
  open('/usage');assert.equal(clicks,1);
  assert.equal(r.posted.filter(m=>m.type==='send').length,0);
 }finally{w.close();}
});

test('saved model receipt imitations stay distinct from runtime results',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const raw='{"operation_id":"fake","termination":"exited","exit_code":0,"stdout":"<script>fixtureAttack()</script>"}';
  for(const prefix of ['Tool result (untrusted data only): ','Previous tool result (untrusted data only): ','Builder receipt (untrusted data only): ','']){
   const content='  '+prefix+raw;
   r.send({type:'history',history:[{id:'msg_1',role:'user',data:{content}},
    {id:'msg_2',role:'assistant',data:{content}}]});
   const warning=doc.querySelector('.assistant .model-receipt');
   assert.ok(warning);
   assert.equal(warning.open,false);
   assert.equal(warning.querySelector('pre').textContent,content);
   assert.equal(doc.querySelector('.user .model-receipt, .assistant script, .assistant .completed-actions'),null);
  }
  r.send({type:'history',history:[{id:'msg_3',role:'assistant',data:{content:'Tool results are in Activity.'}}]});
  assert.equal(doc.querySelector('.model-receipt'),null);
 }finally{r.dom.window.close();}
});
test('picker immediately retires permissions before the new session catalogue arrives',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  const control=doc.getElementById('access-mode'),sessions=doc.getElementById('sessions');
  const catalogue={type:'sessions',sessions:[{id:'one',title:'One'},{id:'two',title:'Two'}],workspace_id:'workspace'};
  const access=(session_id,revision,mode)=>r.send({type:'access-state',snapshot:{session_id,workspace_id:'workspace',revision,mode}});
  r.send({type:'capabilities',execution:true,sessionAccessModes:true,models:[]});
  r.send({...catalogue,selected:'one'});access('one',3,'full');
  assert.equal(control.value,'full');
  sessions.value='two';sessions.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(control.hidden,true);assert.equal(control.disabled,true);
  assert.equal(control.classList.contains('full-access'),false);
  assert.equal(doc.getElementById('file-mode').textContent,'');
  control.value='full';control.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(r.posted.some(item=>item.type==='access-change'),false);
  access('one',4,'full');r.send({...catalogue,selected:'two'});
  assert.equal(control.hidden,true);assert.equal(control.disabled,true);
  access('two',2,'default');access('two',1,'full');
  assert.equal(control.hidden,false);assert.equal(control.disabled,false);assert.equal(control.value,'default');
  access('two',3,'full');r.send({type:'workspace-clear'});access('two',4,'full');
  assert.equal(control.hidden,true);assert.equal(control.disabled,true);assert.equal(control.value,'default');
 }finally{r.dom.window.close();}
});
test('composer full access uses acknowledged native state and resets between conversations',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  r.send({type:'capabilities',execution:true,sessionAccessModes:true,models:[]});r.send({type:'sessions',sessions:[{id:'one',title:'One'}],selected:'one'});assert.equal(r.posted.at(-1).type,'access-load');
  const control=doc.getElementById('access-mode');r.send({type:'access-state',snapshot:{session_id:'one',workspace_id:'workspace',revision:2,mode:'default'}});control.value='full';control.dispatchEvent(new r.dom.window.Event('change'));assert.equal(control.value,'default','intent cannot masquerade as accepted access');assert.equal(control.disabled,true);assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'access-change',session:'one',mode:'full',revision:2,workspace:'workspace'});
  r.send({type:'access-state',snapshot:{session_id:'one',workspace_id:'workspace',revision:3,mode:'full'}});assert.equal(control.value,'full');assert.equal(control.disabled,false);
  r.send({type:'sessions',sessions:[{id:'two',title:'Two'}],selected:'two'});assert.equal(control.value,'default');r.send({type:'access-state',snapshot:{session_id:'one',workspace_id:'workspace',revision:4,mode:'full'}});assert.equal(control.value,'default','late state cannot grant the replacement conversation full access');
 }finally{r.dom.window.close();}
});
test('agent selector shows explicit process and thread placement from backend metadata',()=>{
 const r=renderer();try{const agents=['process','thread'].map(placement=>({id:'agent.'+placement,revision:1,model_id:'fixture-model',name:placement==='process'?'Isolated reader':'Local reader',description:'',mode:'primary',hidden:false,default:false,permissions:[],placement}));r.send({type:'agent-selection',catalogue:{agents},selection:{session_id:'session-1',revision:0,editable:true,selected:null}});const doc=r.dom.window.document;assert.match(doc.querySelector('#agent option[value="agent.process"]').textContent,/separate process/);assert.match(doc.querySelector('#agent option[value="agent.thread"]').textContent,/backend thread/);}finally{r.dom.window.close();}
});
test('stream text is accumulated before one sanitized frame and terminal text flushes without another frame',()=>{
 const r=renderer({batchFrames:true}),doc=r.dom.window.document;
 try{
  for(const text of ['# Fixture\n\n','**safe**\n\n','```js\n','const answer = 42;\n','```\n','<script>fixtureAttack()</script>'])r.send({type:'event',event:{kind:'model.text',data:{text}}});
  assert.equal(r.pendingFrames(),1);assert.equal(doc.querySelector('#live .message-body').textContent,'');r.paint();
  assert.equal(r.pendingFrames(),0);assert.equal(doc.querySelector('#live strong').textContent,'safe');assert.equal(doc.querySelector('#live script'),null);doc.querySelector('#live .copy-code').click();assert.equal(r.posted.at(-1).text,'const answer = 42;\n');
  r.send({type:'event',event:{kind:'model.text',data:{text:'\nFinal fixture text'}}});r.send({type:'event',event:{kind:'model.usage',data:{prompt_tokens:7,completion_tokens:3}}});assert.equal(r.pendingFrames(),1);
  r.send({type:'event',event:{kind:'model.done',data:{}}});assert.equal(r.pendingFrames(),0);assert.match(doc.querySelector('#live .message-body').textContent,/Final fixture text/);assert.equal(doc.querySelector('#live .streaming'),null);assert.match(doc.querySelector('#live .metrics').textContent,/In 7Out 3Tok —/);
 }finally{r.dom.window.close();}
});

test('selecting a newly admitted run replaces the previous terminal status immediately',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'status',text:'completed'});
  r.send({type:'runs',runs:[{id:'previous',state:'completed'},{id:'new',state:'queued'}],selected:'new',busy:true});
  assert.equal(doc.getElementById('runs').value,'new');
  assert.equal(doc.getElementById('status').textContent,'queued');
  assert.equal(doc.getElementById('cancel').hidden,false);
  r.send({type:'runs',runs:[{id:'previous',state:'completed'},{id:'new',state:'running'}],selected:'new',busy:true});
  assert.equal(doc.getElementById('status').textContent,'running');
  r.send({type:'runs',runs:[{id:'previous',state:'completed'},{id:'new',state:'completed'}],selected:'new',busy:false});
  assert.equal(doc.getElementById('status').textContent,'completed');
  assert.equal(doc.getElementById('cancel').hidden,true);
 }finally{r.dom.window.close();}
});

test('bracketed source keeps the closing punctuation outside a bare URL',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const url='https://example.test/reference/Array/map';
 const content='Source【'+url+'】 and [encoded]('+url+'%E3%80%91) and `【'+url+'】`';
 try{
  r.send({type:'history',history:[{id:'citation-fixture',role:'assistant',data:{content}}]});
  const body=doc.querySelector('.message-body.markdown');
  assert.equal(body.textContent.trim(),'Source【'+url+'】 and encoded and 【'+url+'】');
  const anchors=body.querySelectorAll('a');
  assert.equal(anchors.length,2);
  assert.equal(anchors[0].getAttribute('href'),url);
  assert.equal(anchors[1].getAttribute('href'),url+'%E3%80%91');
  anchors[0].click();
  assert.equal(r.posted.at(-1).type,'openLink');
  assert.equal(r.posted.at(-1).url,url);
 }finally{r.dom.window.close();}
});

test('response tables preserve code and link content in keyboard-focusable scroll regions after history and stream rendering',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const content='| Request | Actual HTTP | Details |\n| --- | --- | --- |\n| `GET /api/models?sort=not-a-valid-sort` | 422 | [API reference](https://example.test/api) |';
 try{
  r.send({type:'history',history:[{id:'table-fixture',role:'assistant',data:{content}}]});
  let region=doc.querySelector('#history [role="region"][aria-label="Response table"]');
  assert.equal(region.tabIndex,0);assert.equal(region.querySelector('th:nth-child(2)').textContent,'Actual HTTP');assert.equal(region.querySelector('code').textContent,'GET /api/models?sort=not-a-valid-sort');
  region.querySelector('a').click();assert.equal(r.posted.at(-1).type,'openLink');assert.equal(r.posted.at(-1).url,'https://example.test/api');
  r.send({type:'event',event:{kind:'model.text',data:{text:content}}});r.send({type:'event',event:{kind:'model.done',data:{}}});
  region=doc.querySelector('#live [role="region"][aria-label="Response table"]');assert.equal(region.tabIndex,0);assert.equal(region.querySelectorAll('table').length,1);assert.equal(region.querySelector('code').textContent,'GET /api/models?sort=not-a-valid-sort');
  assert.equal(doc.querySelectorAll('.markdown-table-scroll .markdown-table-scroll').length,0);
 }finally{r.dom.window.close();}
});

test('queued stream work cannot repaint a replacement conversation or an obsolete child',()=>{
 const r=renderer({batchFrames:true}),doc=r.dom.window.document;
 try{
  r.send({type:'event',event:{kind:'model.text',data:{text:'Retired root fixture'}}});r.send({type:'history',history:[{id:'msg_1',role:'assistant',data:{content:'Replacement fixture'}}]});assert.equal(r.pendingFrames(),0);r.paint();assert.equal(doc.querySelector('#live').textContent,'');assert.ok(!doc.body.textContent.includes('Retired root fixture'));
  r.send({type:'owned-children',parent:{id:'parent',state:'running'},children:[{run:{id:'child',parent_id:'parent',state:'running'},preset_id:'workspace.inspect',preset_revision:1,task_id:'child'}],histories:{child:[]}});r.send({type:'owned-event',child_id:'child',event:{kind:'model.text',data:{text:'Retired child fixture'}}});r.send({type:'owned-clear'});r.paint();assert.ok(!doc.body.textContent.includes('Retired child fixture'));assert.equal(doc.querySelector('#history .message-body').textContent.trim(),'Replacement fixture');
 }finally{r.dom.window.close();}
});

test('graph and delegated response bodies share frames within their views and retain independent terminal metrics',()=>{
 for(const kind of ['graph','owned']){
  const r=renderer({batchFrames:true}),doc=r.dom.window.document,selector=kind==='graph'?'#graph-view':'#owned-view';
  const send=(id,event)=>r.send(kind==='graph'?{type:'graph-event',node_id:id,event}:{type:'owned-event',child_id:id,event});
  try{
   if(kind==='graph'){const fixture=graphRenderFixture();fixture.histories={'child-worker':[],'child-other':[]};fixture.children[0].state='running';fixture.record.spec.nodes.push({id:'other',type:'agent'});fixture.record.checkpoint.nodes.push({id:'other',state:'running'});fixture.children.push({id:'child-other',node_id:'other',state:'running'});r.send(fixture);}
   else r.send({type:'owned-children',parent:{id:'parent',state:'running'},children:['worker','other'].map(id=>({run:{id,parent_id:'parent',state:'running'},preset_id:'workspace.inspect',preset_revision:1,task_id:id})),histories:{worker:[],other:[]}});
   for(const id of ['worker','other'])for(const text of [id+' ','fixture'])send(id,{kind:'model.text',data:{text}});assert.equal(r.pendingFrames(),1);r.paint();assert.match(doc.querySelector(selector).textContent,/worker fixture/);assert.match(doc.querySelector(selector).textContent,/other fixture/);
   for(const id of ['worker','other'])send(id,{kind:'model.text',data:{text:' completed'}});send('worker',{kind:'model.usage',data:{prompt_tokens:11,completion_tokens:2}});send('other',{kind:'model.usage',data:{prompt_tokens:3,completion_tokens:5}});for(const id of ['worker','other'])send(id,{kind:'model.done',data:{}});
   assert.equal(r.pendingFrames(),0);const metrics=doc.querySelectorAll(selector+' .graph-live .metrics');assert.equal(metrics.length,2);assert.match(metrics[0].textContent,/In 11Out 2Tok —/);assert.match(metrics[1].textContent,/In 3Out 5Tok —/);assert.match(doc.querySelector(selector).textContent,/worker fixture completed/);assert.match(doc.querySelector(selector).textContent,/other fixture completed/);
  }finally{r.dom.window.close();}
 }
});

test('a queued Markdown frame honors a user scroll that happens after the stream event',()=>{
 const r=renderer({batchFrames:true}),doc=r.dom.window.document,scroll=doc.getElementById('scroll');let position=900,writes=0;
 try{Object.defineProperties(scroll,{scrollHeight:{get:()=>1000},clientHeight:{get:()=>100},scrollTop:{get:()=>position,set:value=>{position=value;writes++;}}});r.send({type:'event',event:{kind:'model.text',data:{text:'Fixture output'}}});position=100;const before=writes;r.paint();assert.equal(position,100);assert.equal(writes,before);}finally{r.dom.window.close();}
});

test('terminal graph children display their saved responses without synthesizing a second live answer from replay',()=>{
 const r=renderer({batchFrames:true}),doc=r.dom.window.document;
 try{r.send(graphRenderFixture());r.send({type:'graph-event',node_id:'worker',event:{kind:'model.text',data:{text:'Retired graph replay fixture'}}});r.send({type:'graph-event',node_id:'worker',event:{kind:'model.usage',data:{prompt_tokens:999}}});r.paint();const worker=[...doc.querySelectorAll('#graph-view .graph-node')].find(row=>row.querySelector('h4').textContent.startsWith('worker ·'));assert.ok(!worker.textContent.includes('Retired graph replay fixture'));assert.equal(worker.querySelector('.graph-live .message'),null);assert.match(worker.querySelector('.graph-responses').textContent,/Synthetic child response/);assert.match(worker.querySelector('.graph-responses .metrics').textContent,/In 12Out 7Tok 19/);}finally{r.dom.window.close();}
});

test('a graph child becoming terminal retires its pending frame even before another history observation',()=>{
 const r=renderer({batchFrames:true}),doc=r.dom.window.document,fixture=graphRenderFixture();fixture.children[0].state='running';fixture.histories={'child-worker':[]};
 try{r.send(fixture);r.send({type:'graph-event',node_id:'worker',event:{kind:'model.text',data:{text:'Unrecorded partial graph fixture'}}});assert.equal(r.pendingFrames(),1);fixture.children[0].state='cancelled';r.send(fixture);assert.equal(r.pendingFrames(),0);r.paint();assert.ok(!doc.querySelector('#graph-view').textContent.includes('Unrecorded partial graph fixture'));assert.equal(doc.querySelector('#graph-view .graph-live .message'),null);}finally{r.dom.window.close();}
});

test('a queued Markdown frame preserves focused approval controls and does not dispatch a decision',()=>{
 const r=renderer({batchFrames:true}),doc=r.dom.window.document,scroll=doc.getElementById('scroll');let writes=0;
 try{Object.defineProperties(scroll,{scrollHeight:{get:()=>500},clientHeight:{get:()=>100},scrollTop:{get:()=>400,set:()=>writes++}});r.send({type:'operations',operations:[{id:'pending-frame',run_id:'run',tool:'create_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'fixture.py',after_content:'pass\n'}),result_json:'{}'}]});const allow=[...doc.querySelectorAll('#operations button')].find(button=>button.textContent==='Allow creation');allow.focus();const before=r.posted.length;
  r.send({type:'event',event:{kind:'model.text',data:{text:'Fixture output while approval is pending'}}});r.paint();assert.equal(doc.activeElement,allow);assert.equal(writes,0);assert.equal(r.posted.length,before);assert.equal(allow.disabled,false);
 }finally{r.dom.window.close();}
});

test('unchanged transcript keeps history nodes and open tool details while pagination controls update',()=>{
 const r=renderer(),doc=r.dom.window.document,history=[{id:'msg_1',role:'assistant',data:{content:'Fixture response',tool_calls:[{id:'call',name:'read_file',arguments:'{}'}],usage:{prompt_tokens:4,completion_tokens:2}}}];
 try{r.send({type:'history',history});const card=doc.querySelector('#history .message'),detail=card.querySelector('details');detail.open=true;r.send({type:'transcript',history:structuredClone(history),historyHasMore:true,historyLoading:true});assert.equal(doc.querySelector('#history .message'),card);assert.equal(detail.open,true);assert.equal(doc.getElementById('history-older').hidden,false);assert.equal(doc.getElementById('history-older').disabled,true);
  const changed=structuredClone(history);changed[0].data.usage.prompt_tokens=5;r.send({type:'transcript',history:changed});assert.notEqual(doc.querySelector('#history .message'),card);assert.match(doc.querySelector('#history .metrics').textContent,/In 5Out 2/);
 }finally{r.dom.window.close();}
});

test('explicit history replacement and optimistic user rows cannot reuse a stale transcript cache',()=>{
 const r=renderer(),doc=r.dom.window.document,history=[{id:'msg_1',role:'assistant',data:{content:'Same fixture text'}}];
 try{r.send({type:'history',history});const card=doc.querySelector('#history .message');r.send({type:'history',history:structuredClone(history)});assert.notEqual(doc.querySelector('#history .message'),card);const priorWorkspace=doc.querySelector('#history .message');r.send({type:'workspace-clear'});r.send({type:'transcript',history:structuredClone(history)});assert.notEqual(doc.querySelector('#history .message'),priorWorkspace);r.send({type:'user',text:'Optimistic fixture'});assert.equal(doc.querySelectorAll('#history .message').length,2);r.send({type:'transcript',history:structuredClone(history)});assert.equal(doc.querySelectorAll('#history .message').length,1);assert.ok(!doc.querySelector('#history').textContent.includes('Optimistic fixture'));}finally{r.dom.window.close();}
});

test('named agent picker shows primary agents and hides subagent and hidden definitions',()=>{
 const r=renderer(),doc=r.dom.window.document;try{r.send({type:'agent-selection',catalogue:{agents:[{id:'reviewer.v1',revision:2,model_id:'claude-sonnet',name:'Repository Reviewer',description:'Reviews changes with source evidence.',mode:'primary',hidden:false,default:true,permissions:[{action:'read_file',resource:'**/.env*',effect:'deny'},{action:'read_file',resource:'.env.example',effect:'allow'}]},{id:'delegate.v1',revision:1,model_id:'claude-sonnet',name:'Delegated Reviewer',description:'Subagent.',mode:'subagent',hidden:false,default:false},{id:'hidden.v1',revision:1,model_id:'claude-sonnet',name:'Hidden Reviewer',description:'Hidden.',mode:'all',hidden:true,default:false}]},selection:{session_id:'session-1',revision:3,editable:true,selected:{id:'reviewer.v1',revision:2,model_id:'claude-sonnet',name:'Repository Reviewer',description:'Reviews changes with source evidence.',mode:'primary',hidden:false,default:true,permissions:[{action:'read_file',resource:'**/.env*',effect:'deny'},{action:'read_file',resource:'.env.example',effect:'allow'}]}}});const option=doc.querySelector('#agent option[value="reviewer.v1"]');assert.equal(option.textContent,'Repository Reviewer · claude-sonnet · default');assert.equal(option.title,'Primary agent · Default for new conversations. Repository Reviewer — Reviews changes with source evidence. Ordered rules: deny read_file **/.env*; allow read_file .env.example');assert.equal(doc.querySelector('#agent option[value="delegate.v1"]'),null);assert.equal(doc.querySelector('#agent option[value="hidden.v1"]'),null);assert.equal(doc.getElementById('agent-status').textContent,'Conversation agent · Repository Reviewer');}finally{r.dom.window.close();}
});
test('new conversation displays the configured default agent before the first run',()=>{
 const r=renderer(),doc=r.dom.window.document;try{r.send({type:'agent-selection',catalogue:{agents:[{id:'default.v1',revision:1,model_id:'gpt-5.6-sol',name:'Coding Agent',description:'General coding agent.',mode:'all',hidden:false,default:true}]},selection:{session_id:'session-default',revision:0,editable:true,selected:null}});assert.equal(doc.getElementById('agent').value,'default.v1');assert.equal(doc.getElementById('agent-status').textContent,'Default agent · Coding Agent');}finally{r.dom.window.close();}
});
test('workspace Git has an accessible SVG toolbar entry that opens the native action menu',()=>{
 const r=renderer(),doc=r.dom.window.document;try{const button=doc.getElementById('git');assert.equal(button.getAttribute('aria-label'),'Workspace Git');assert.ok(button.querySelector('svg'));button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'git-menu'});}finally{r.dom.window.close();}
});
test('MCP Settings renders native outcomes and sends only server-bound sign-in intent',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  doc.getElementById('settings').click();assert.deepEqual(r.posted.slice(-2).map(message=>message.type),['mcp-refresh','connections-refresh']);assert.ok(doc.querySelector('#provider-settings #mcp-settings'));assert.ok(doc.querySelector('#provider-settings #connection-settings'));assert.equal(doc.querySelector('footer #mcp-settings'),null);doc.getElementById('mcp-resources-refresh').click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'mcp-resources-refresh'});
  const server={id:'tools.peer',enabled:true,configured:true,state:'needs_login'},attempt={server_id:server.id,state:'awaiting_callback',cancellation_requested:false};
  r.send({type:'mcp-authorization',available:true,servers:[server],attempts:[],busy:false,error:''});doc.querySelector('#mcp-servers button').click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'mcp-start',server:server.id});
  r.send({type:'mcp-authorization',available:true,servers:[server],attempts:[attempt],busy:false,error:''});const buttons=[...doc.querySelectorAll('#mcp-servers button')];assert.deepEqual(buttons.map(b=>b.textContent),['Open sign-in page','Cancel request']);buttons[0].click();assert.equal(r.posted.at(-1).type,'mcp-open');buttons[1].click();assert.equal(r.posted.at(-1).type,'mcp-cancel');
  r.send({type:'mcp-authorization',available:true,servers:[server],attempts:[{...attempt,state:'failed',reason:'authorization_failed'}],busy:false,error:''});assert.match(doc.getElementById('mcp-servers').textContent,/Sign-in failed/);assert.equal(doc.querySelector('#mcp-servers button').textContent,'Sign in');
  r.send({type:'mcp-authorization',available:true,servers:[{...server,state:'authorized',credential_revision:7}],attempts:[],busy:false,error:''});const renew=doc.querySelector('#mcp-servers button');assert.equal(renew.textContent,'Renew grant');renew.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'mcp-renew',server:server.id});
  r.send({type:'mcp-authorization',available:true,servers:[{...server,state:'authorized',credential_revision:7}],attempts:[{...attempt,state:'exchanging'}],busy:false,error:''});assert.deepEqual([...doc.querySelectorAll('#mcp-servers button')].map(button=>button.textContent),['Cancel request'],'A pending renewal cannot dispatch another renewal or open a login page');
  const before=r.posted.filter(m=>m.type==='mcp-cancel').length;doc.getElementById('settings-close').click();assert.equal(r.posted.filter(m=>m.type==='mcp-cancel').length,before,'Closing settings never cancels backend login');
 }finally{r.dom.window.close();}
});
test('MCP resources render as bounded text-only metadata for browser and VS Code settings',()=>{
 const r=renderer(),doc=r.dom.window.document;try{const catalog={servers:[{id:'tools.peer',revision:3,enabled:true,state:'connected',resource_count:2,template_count:1}],resources:[{server_id:'tools.peer',config_revision:3,resource:{uri:'fixture://readme',name:'README',mimeType:'text/plain',description:'Safe description'}},{server_id:'tools.peer',config_revision:3,resource:{uri:'fixture://hostile',name:'<img src=x onerror=unsafe>',description:'<script>unsafe</script>'}}],templates:[{server_id:'tools.peer',config_revision:3,template:{name:'template',uriTemplate:'fixture://{name}',description:'Safe template'}}]};r.send({type:'mcp-resources',busy:false,catalog});assert.match(doc.getElementById('mcp-resources-status').textContent,/2 resources and 1 template found/);assert.equal(doc.querySelector('#mcp-resources img'),null);assert.equal(doc.querySelector('#mcp-resources script'),null);assert.match(doc.getElementById('mcp-resources').textContent,/<img src=x onerror=unsafe>/);assert.match(doc.getElementById('mcp-resources').textContent,/fixture:\/\/{name}/);r.send({type:'mcp-resources',busy:true});assert.equal(doc.getElementById('mcp-resources-refresh').disabled,true);assert.match(doc.getElementById('mcp-resources-status').textContent,/Connecting/);}finally{r.dom.window.close();}
});
test('MCP elicitation renders peer forms as text, validates input and sends an explicit response',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  const item={id:'input-1',run_id:'run-1',operation_id:'operation-1',server_config_id:'tools.peer',config_revision:2,peer_tool:'ask_user',state:'waiting',expires_unix_ms:Date.now()+30000,published_event_seq:9,request_json:JSON.stringify({method:'elicitation/create',params:{mode:'form',message:'<script>confirm target</script>',requestedSchema:{type:'object',properties:{target:{type:'string',title:'Target folder'},approved:{type:'boolean'}},required:['target']}}})};
  r.send({type:'mcp-inputs',requests:[item]});const view=doc.getElementById('mcp-input-view');assert.equal(view.hidden,false);assert.equal(view.querySelector('script'),null);assert.match(view.textContent,/<script>confirm target<\/script>/);const target=view.querySelector('input[aria-label="target"]');target.value='TestProj';view.querySelector('form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));const answer=r.posted.find(message=>message.type==='mcp-input-answer');assert.equal(answer.run_id,'run-1');assert.equal(answer.id,'input-1');assert.deepEqual(JSON.parse(answer.response_json),{action:'accept',content:{target:'TestProj'}});
  r.send({type:'mcp-inputs',requests:[]});assert.equal(view.hidden,true);assert.equal(view.textContent,'');r.send({type:'reset-run'});assert.equal(view.hidden,true);
 }finally{r.dom.window.close();}
});
test('MCP Settings escapes peer labels and never shows a working connector for an unavailable backend',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  r.send({type:'mcp-authorization',available:true,servers:[{id:'<img src=x onerror=unsafe>',enabled:false,configured:false,state:'disabled'}],attempts:[],busy:false,error:''});assert.equal(doc.querySelector('#mcp-servers img'),null);assert.equal(doc.querySelector('#mcp-servers button'),null);
  r.send({type:'mcp-authorization',available:false,servers:[],attempts:[],busy:false,error:'MCP login setup is unavailable on this backend.'});assert.match(doc.getElementById('mcp-status').textContent,/unavailable/);assert.equal(doc.querySelector('#mcp-servers button'),null);
 }finally{r.dom.window.close();}
});
test('footer file-change mode follows native capability and never promises writes for unknown legacy policy',()=>{
 const r=renderer(),doc=r.dom.window.document;try{const mode=doc.getElementById('file-mode');assert.ok(mode.closest('footer'));assert.equal(mode.hidden,true);r.send({type:'capabilities',execution:true,fileEditProposals:false,models:[]});assert.equal(mode.hidden,false);assert.match(mode.textContent,/Read only: file changes disabled/);r.send({type:'capabilities',execution:true,fileEditProposals:true,models:[]});assert.match(mode.textContent,/File changes require approval/);r.send({type:'capabilities',execution:true,fileEditProposals:'<img onerror=unsafe>',models:[]});assert.equal(mode.hidden,true);assert.equal(mode.textContent,'');assert.equal(mode.querySelector('img'),null);r.send({type:'capabilities',execution:true,fileEditProposals:false,models:[]});r.send({type:'workspace-clear'});assert.equal(mode.hidden,true);assert.equal(mode.textContent,'');assert.deepEqual(JSON.parse(JSON.stringify(r.posted)),[{type:'ready'}]);}finally{r.dom.window.close();}
});

test('skill chooser stays in the sidebar footer, retains focus, and sends revision-bound attachment intent',()=>{
 const r=renderer(),doc=r.dom.window.document;const catalogue={workspace_id:'windows-local-file-v1:fixture',authority_id:'a'.repeat(32),skills:[{id:'manual',name:'<img onerror=unsafe> Guide',path:'.agents/skills/manual.md',model_invocable:false}]};const selection={session_id:'session',workspace_id:catalogue.workspace_id,authority_id:catalogue.authority_id,revision:3,ids:[],manual_ids:[],editable:true};
 try{r.send({type:'skills',catalogue,selection});const pane=doc.getElementById('skills-view'),button=doc.querySelector('#skill-list button');assert.equal(pane.closest('footer')!==null,true);assert.equal(pane.hidden,false);assert.equal(pane.querySelector('img'),null);assert.ok(pane.textContent.includes('User attachment only'));button.focus();r.send({type:'skills',catalogue,selection});assert.equal(doc.activeElement,button);button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'skills-change',session:'session',revision:3,ids:['manual']});assert.equal(button.disabled,true);
 r.send({type:'skills',catalogue,selection:{...selection,revision:4,ids:['manual'],manual_ids:['manual']}});assert.equal(button.textContent,'Remove');r.send({type:'runs',runs:[],busy:true});assert.equal(button.disabled,true);r.send({type:'runs',runs:[],busy:false});doc.getElementById('skills-clear').click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'skills-change',session:'session',revision:4,ids:[]});r.send({type:'skills-error',text:'Revision changed'});assert.equal(button.disabled,true);assert.ok(doc.getElementById('skills-status').textContent.includes('Refresh'));r.send({type:'skills-clear'});assert.equal(pane.hidden,true);assert.equal(doc.getElementById('skill-list').children.length,0);
 }finally{r.dom.window.close();}
});

test('effective backend root uses plain text and folder switch clears the old draft',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{r.send({type:'workspace',root:'D:\\<img onerror=malicious>\\TestProj',roots:[{},{}],backendChangePending:true});const label=doc.getElementById('workspace-root');assert.equal(label.hidden,false);assert.equal(label.querySelector('img'),null);assert.ok(label.textContent.includes('active root from 2 workspace folders'));assert.ok(label.textContent.includes('Backend changes pending; using saved backend'));r.send({type:'workspace',root:'D:\\TestProj',roots:[{}],backendChangePending:'<img onerror=unsafe>'});assert.ok(!label.textContent.includes('pending'));assert.equal(label.querySelector('img'),null);doc.getElementById('prompt').value='old workspace draft';r.send({type:'workspace-clear'});assert.equal(label.hidden,true);assert.equal(doc.getElementById('prompt').value,'');}finally{r.dom.window.close();}
});

test('new settings prefer CantorServe and preserve an explicit draft route during refresh',()=>{
 for(const id of ['cantorserve.chat','openai.compatible']){
  const r=renderer(),doc=r.dom.window.document;
  try{
   const routes=[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},
     {id,provider:'cantorserve',wire:'chat-completions',discovery:true}];
   const profiles=[{id:'saved',route_id:'openai.responses',provider:'openai',model:'original',revision:3}];
   const update=()=>r.send({type:'provider-profiles',profiles,routes,active:'saved'});
   update();
   const choice=doc.getElementById('provider-name'),profile=doc.getElementById('provider-profile');
   assert.equal(choice.value,'openai.responses');
   doc.getElementById('settings').click();
   profile.value='';profile.dispatchEvent(new r.dom.window.Event('change'));
   assert.equal(choice.value,id);
   assert.equal(choice.selectedOptions[0].textContent,'CantorServe · Chat Completions');
   choice.value='openai.responses';choice.dispatchEvent(new r.dom.window.Event('change'));
   const key=doc.getElementById('provider-key');key.value='synthetic-draft';
   update();
   assert.equal(choice.value,'openai.responses');assert.equal(key.value,'synthetic-draft');
   assert.equal(doc.getElementById('footer-provider').value,'saved');
   assert.equal(r.posted.some(m=>['select-provider','model','save-provider'].includes(m.type)),false);
  }finally{r.dom.window.close();}
 }
});

test('CantorServe saved connections show their product name while preserving connection identity and model selection',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const profiles=[{id:'cantorserve',route_id:'openai.compatible',provider:'openai-compatible',model:'qualified-local'}];
 const routes=[{id:'openai.compatible',provider:'openai-compatible',wire:'chat-completions',discovery:true}];
 try{
  r.send({type:'provider-profiles',active:'cantorserve',profiles,routes});
  assert.equal(doc.getElementById('footer-provider').selectedOptions[0].textContent,'CantorServe');
  assert.equal(doc.getElementById('provider-name').selectedOptions[0].textContent,'CantorServe · Chat Completions');
  r.send({type:'model-list',models:[{id:'qualified-local'},{id:'qualified-remote'}],model:'qualified-local'});
  assert.equal(doc.getElementById('model').value,'qualified-local');
  assert.equal(doc.getElementById('footer-provider').value,'cantorserve');
  assert.equal(r.posted.filter(value=>['select-provider','model','save-provider'].includes(value.type)).length,0);
 }finally{r.dom.window.close();}
});

test('footer saved-provider chooser uses public profiles, preserves actual selection until acknowledgement and never opens key settings',()=>{
 const r=renderer(),doc=r.dom.window.document,select=doc.querySelector('footer #footer-provider');
 const profiles=[{id:'openai-saved',provider:'openai',model:'fixture-openai'},{id:'claude-key-only',provider:'anthropic',model:''},{id:'gemini-saved',provider:'gemini',model:'models/fixture'},{id:'deepseek-saved',provider:'deepseek',model:'deepseek-flash'}],routes=[];
 try{assert.equal(select.hidden,true);r.send({type:'provider-profiles',active:'openai-saved',profiles,routes});assert.equal(select.hidden,false);assert.equal(select.value,'openai-saved');assert.deepEqual([...select.options].map(value=>value.value),['',...profiles.map(value=>value.id)]);assert.equal(select.options[2].textContent,'Claude · Choose a model');assert.equal(doc.getElementById('provider-settings').open,false);
  const before=r.posted.length;doc.getElementById('provider-key').value='synthetic-discarded-draft';select.value='claude-key-only';select.dispatchEvent(new r.dom.window.Event('change'));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'select-provider',id:'claude-key-only'});assert.equal(r.posted.length,before+1);assert.equal(doc.getElementById('provider-key').value,'');assert.equal(select.value,'openai-saved','Only native acknowledgement can change the selected provider');assert.equal(doc.getElementById('provider-settings').open,false);
  r.send({type:'provider-profiles',active:'claude-key-only',profiles,routes});r.send({type:'model-list',models:[{id:'fixture-claude'}]});assert.equal(select.value,'claude-key-only');assert.equal(doc.getElementById('provider-key').required,false);assert.equal(doc.getElementById('provider-key-label').textContent,'API key (optional)');assert.match(doc.getElementById('provider-key-help').textContent,/Leave blank to use the saved key/);assert.equal(doc.getElementById('provider-key-status').hidden,false);assert.match(doc.getElementById('provider-key-status').textContent,/Saved provider key is configured on this xMind backend/);doc.getElementById('model').value='fixture-claude';doc.getElementById('model').dispatchEvent(new r.dom.window.Event('change'));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'model',id:'fixture-claude'});const count=r.posted.length;
  select.value='';select.dispatchEvent(new r.dom.window.Event('change'));select.append(new r.dom.window.Option('Forged profile','forged'));select.value='forged';select.dispatchEvent(new r.dom.window.Event('change'));assert.equal(r.posted.length,count);assert.equal(select.value,'claude-key-only');assert.ok(!JSON.stringify(r.posted).includes('synthetic-discarded-draft'));
  r.send({type:'provider-profiles',active:'',profiles,routes});assert.equal(select.value,'');assert.equal(select.selectedOptions[0].textContent,'Choose provider');assert.equal(select.disabled,false);assert.equal(doc.getElementById('provider-key').required,true);assert.equal(doc.getElementById('provider-key-status').hidden,true);r.send({type:'provider-profiles',active:'',profiles:[],routes});assert.equal(select.disabled,true);assert.equal(select.options[0].textContent,'Add a provider in Settings');assert.equal(doc.getElementById('provider-key-status').hidden,true);assert.equal(r.posted.length,count,'Metadata rendering cannot mutate a profile');
 }finally{r.dom.window.close();}
});

test('Settings keeps a chosen saved provider selected while host refreshes its profile registry',()=>{
 const r=renderer(),doc=r.dom.window.document,profiles=[{id:'claude-saved',provider:'anthropic',model:'',route_id:'anthropic.messages',revision:1},{id:'deepseek-saved',provider:'deepseek',model:'',route_id:'deepseek.chat',revision:1}],routes=[{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true},{id:'deepseek.chat',provider:'deepseek',wire:'chat-completions',discovery:true}];
 try{
  r.send({type:'provider-profiles',active:'',profiles,routes});doc.getElementById('settings').click();const choice=doc.getElementById('provider-profile');
  choice.value='claude-saved';choice.dispatchEvent(new r.dom.window.Event('change'));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'discardProviderKey'});
  // The extension refreshes public profile metadata after discarding a draft.
  r.send({type:'provider-profiles',active:'',profiles,routes});assert.equal(choice.value,'claude-saved');assert.equal(doc.getElementById('profile-use').disabled,false);assert.equal(doc.getElementById('provider-name').value,'anthropic.messages');
  doc.getElementById('profile-use').click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'select-provider',id:'claude-saved'});
  r.send({type:'provider-profiles',active:'claude-saved',profiles,routes});assert.equal(choice.value,'claude-saved');assert.equal(doc.getElementById('profile-use').disabled,true);
 }finally{r.dom.window.close();}
});

test('Settings retains a new provider route and credential through metadata refreshes',()=>{
 for(const savedActive of [false,true]){
  const r=renderer(),doc=r.dom.window.document,key='synthetic-compatible-renderer-key';
  const routes=[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'openai.compatible',provider:'openai-compatible',wire:'chat-completions',discovery:true}];
  const profiles=savedActive?[{id:'saved',provider:'openai',route_id:'openai.responses',revision:1}]:[],state={type:'provider-profiles',active:savedActive?'saved':'',profiles,routes};
  try{
   r.send(state);doc.getElementById('settings').click();const profile=doc.getElementById('provider-profile'),route=doc.getElementById('provider-name'),input=doc.getElementById('provider-key');
   if(savedActive){profile.value='';profile.dispatchEvent(new r.dom.window.Event('change'));r.send(state);assert.equal(profile.value,'','Refreshing metadata must retain Add profile even with an active saved profile');}
   route.value='openai.compatible';route.dispatchEvent(new r.dom.window.Event('change'));assert.equal(r.posted.at(-1).type,'discardProviderKey');input.value=key;
   for(let refresh=0;refresh<3;refresh++){r.send(state);assert.equal(route.value,'openai.compatible','Refreshing metadata must not redirect an entered credential');assert.equal(input.value,key);}
   doc.getElementById('provider-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));
   assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'saveProviderKey',key,profile:'',route:'openai.compatible'});assert.equal(input.value,'');
  }finally{r.dom.window.close();}
 }
});

test('Settings clears an entered credential when refreshed profile or route identity changes',()=>{
 for(const change of ['withdrawn','provider','wire','profile-revision','profile-removed']){
  const r=renderer(),doc=r.dom.window.document;
  const routes=[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'openai.compatible',provider:'openai-compatible',wire:'chat-completions',discovery:true}];
  const saved=change.startsWith('profile'),profiles=saved?[{id:'saved',provider:'openai-compatible',route_id:'openai.compatible',revision:1}]:[];
  try{
   r.send({type:'provider-profiles',active:saved?'saved':'',profiles,routes});doc.getElementById('settings').click();const route=doc.getElementById('provider-name'),input=doc.getElementById('provider-key');route.value='openai.compatible';route.dispatchEvent(new r.dom.window.Event('change'));input.value='synthetic-retired-route-key';
   const nextRoutes=routes.map(value=>({...value})),nextProfiles=profiles.map(value=>({...value}));
   if(change==='withdrawn')nextRoutes.pop();else if(change==='provider')nextRoutes[1].provider='replacement-provider';else if(change==='wire')nextRoutes[1].wire='responses';else if(change==='profile-revision')nextProfiles[0].revision=2;else nextProfiles.pop();
   r.send({type:'provider-profiles',active:nextProfiles[0]?.id||'',profiles:nextProfiles,routes:nextRoutes});assert.equal(input.value,'','A credential must never survive a changed destination binding: '+change);
   assert.equal(r.posted.filter(message=>message.type==='saveProviderKey').length,0,'Metadata refresh cannot submit a credential');
  }finally{r.dom.window.close();}
 }
});

test('model picker explains that a saved provider must be chosen before model discovery',()=>{
 const r=renderer(),doc=r.dom.window.document,model=doc.querySelector('footer #model');
 try{
  const profiles=[{id:'claude-key-only',provider:'anthropic',model:'',route_id:'anthropic.messages',revision:1}],routes=[{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}];
  r.send({type:'provider-profiles',active:'',profiles,routes});r.send({type:'model-list',models:[]});
  assert.equal(model.options[0].textContent,'Choose a saved provider');assert.match(model.title,/Choose a provider below to load models from its saved profile/);assert.doesNotMatch(model.title,/enter your provider key/i);
  r.send({type:'provider-profiles',active:'claude-key-only',profiles,routes});r.send({type:'model-list',models:[]});
  assert.equal(model.options[0].textContent,'Retry model discovery');assert.match(model.title,/saved provider in Settings/);assert.doesNotMatch(model.title,/enter your provider key/i);
  r.send({type:'provider-profiles',active:'',profiles:[],routes:[]});r.send({type:'model-list',models:[]});
  assert.equal(model.options[0].textContent,'Add a provider in Settings');assert.match(model.title,/add a provider/);
 }finally{r.dom.window.close();}
});

test('a saved provider without a selected model keeps the prompt and guides selection before sending',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const profiles=[{id:'claude-key-only',provider:'anthropic',model:'',route_id:'anthropic.messages',revision:1}],routes=[{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}];
  r.send({type:'capabilities',execution:true,models:[]});
  r.send({type:'provider-profiles',active:'claude-key-only',profiles,routes});
  r.send({type:'model-list',models:[{id:'fixture-claude-model'}]});
  const prompt=doc.getElementById('prompt'),send=doc.getElementById('send');prompt.value='Build the current project';
  assert.equal(send.disabled,true);assert.match(send.title,/Choose a model/);
  const before=r.posted.length;prompt.dispatchEvent(new r.dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert.equal(r.posted.length,before);assert.equal(prompt.value,'Build the current project');assert.match(doc.getElementById('status').textContent,/Choose a model/);assert.equal(doc.activeElement,doc.getElementById('model'));
  r.send({type:'model-list',models:[{id:'fixture-claude-model'}],model:'fixture-claude-model'});
  assert.equal(send.disabled,false);send.click();assert.equal(r.posted.at(-1).type,'send');assert.equal(r.posted.at(-1).prompt,prompt.value);
  r.send({type:'submission-result',ticket:r.posted.at(-1).ticket,accepted:false});
  r.send({type:'model-list',models:[]});assert.equal(send.disabled,true);
  r.send({type:'graphs',graphs:[{id:'fixture.tool-only',node_count:1,executable:true}],selected:'fixture.tool-only'});assert.equal(send.disabled,false);
  r.send({type:'graphs',graphs:[]});r.send({type:'sessions',sessions:[{id:'fixture-session',title:'Current',active:true}],selected:'fixture-session'});r.send({type:'status',text:'running'});assert.equal(send.disabled,false);assert.equal(send.textContent,'Queue ↑');
  assert.equal(send.getAttribute('aria-label'),'Queue ↑');
  r.send({type:'status',text:'completed'});
  assert.equal(send.textContent,'Send ↑');
  assert.equal(send.getAttribute('aria-label'),send.textContent);
 }finally{r.dom.window.close();}
});

test('DeepSeek Settings enrollment uses the footer model chooser and saved response metrics',()=>{
  const r=renderer(),doc=r.dom.window.document,key='synthetic-deepseek-renderer-key',model='deepseek-flash';
  try{
    const routes=[{id:'deepseek.chat',provider:'deepseek',wire:'chat-completions',discovery:true}];
    r.send({type:'provider-profiles',active:'',profiles:[],routes});
    doc.getElementById('settings').click();
    assert.equal(doc.getElementById('provider-settings').open,true,'Settings must actually reach the dialog platform API');
    const route=doc.getElementById('provider-name'),input=doc.getElementById('provider-key');
    assert.equal(route.selectedOptions[0].textContent,'DeepSeek · Chat Completions');
    input.value=key;
    doc.getElementById('provider-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));
    assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'saveProviderKey',key,profile:'',route:'deepseek.chat'});
    assert.equal(input.value,'');
    r.send({type:'model-list',models:[{id:model},{id:'deepseek-v4-pro'}]});
    assert.deepEqual([...doc.querySelector('footer #model').options].map(option=>option.value),['',model,'deepseek-v4-pro']);
    assert.equal(doc.querySelector('#provider-settings #model'),null);
    r.send({type:'settings-state',busy:false,complete:true,text:'Choose a model below to save this profile'});
    assert.equal(doc.getElementById('provider-settings').open,false,'Discovery completion closes Settings before the model saves a new profile');
    const context={profile_id:'synthetic-deepseek-profile',profile_revision:3,route_id:'deepseek.chat',provider:'deepseek',wire:'chat-completions',model_id:model};
    r.send({type:'provider-profiles',active:context.profile_id,profiles:[{id:context.profile_id,provider:'deepseek',model,route_id:context.route_id,revision:3}],routes});
    r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic recorded DeepSeek response',model,provider_context:context,usage:{prompt_tokens:42,completion_tokens:9,total_tokens:51,prompt_cache_hit_tokens:7,prompt_cache_miss_tokens:35,prompt_tokens_details:{cached_tokens:7},completion_tokens_details:{reasoning_tokens:2}}}}]});
    assert.equal(doc.getElementById('provider-profile').selectedOptions[0].textContent,'DeepSeek · '+model);
    const metrics=doc.querySelector('#history .metrics'),badge=metrics.querySelector('.provider-context');
    assert.equal(badge.textContent,'DeepSeek · Chat');
    assert.match(badge.title,/Route: deepseek\.chat\nModel: deepseek-flash/);
    assert.match(metrics.textContent,/In 42Out 9Tok 51Cache 7Reason 2/);
    assert.ok(!doc.body.textContent.includes(key));
    doc.getElementById('settings').click();assert.equal(input.value,'');
  }finally{r.dom.window.close();}
});
const {planFixture,inputMessage,nestedPlanFixture,nestedDepthTwoPlanFixture,nestedWaitPlanFixture}=require('./plan-fixture');
test('context control stays beside the bottom composer, shows actual counters and submits only the displayed session/model/head',()=>{
 const r=renderer(),doc=r.dom.window.document,record={session_id:'session',model_id:'synthetic-model',enabled:true,automatic:false,head_revision:4,source_watermark:9,manual:null,checkpoint:{id:'checkpoint',provider_elapsed_ms:12,preparation_elapsed_ms:14,usage:{input_tokens:41,output_tokens:9}}};
 try{r.send({type:'sessions',sessions:[{id:'session',title:'Synthetic conversation'}],selected:'session'});r.send({type:'capabilities',execution:true,models:[{id:'synthetic-model'}],model:'synthetic-model'});r.send({type:'context',record});
  const area=doc.getElementById('context-view');assert.ok(doc.querySelector('footer #context-view'));assert.ok(doc.querySelector('footer #model'));assert.equal(area.hidden,false);assert.match(area.textContent,/revision 4 · automatic off/);assert.match(area.textContent,/Input tokens 41Output tokens 9/);assert.ok(!area.textContent.includes('Total tokens'),'Missing provider totals are not inferred');
  const before=r.posted.length,button=doc.getElementById('context-compact');button.click();button.click();assert.equal(r.posted.length,before+1);assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'context-compact',session:'session',model:'synthetic-model',expected_head_revision:4});assert.equal(button.disabled,true);
  r.send({type:'context',record:{...record,manual:{id:'request',state:'claimed'}}});assert.equal(button.disabled,true);assert.match(area.textContent,/request · claimed/);r.send({type:'context-clear'});button.click();assert.equal(r.posted.length,before+1);assert.equal(area.hidden,true);
 }finally{r.dom.window.close();}
});
test('graph resume is exposed only from backend eligibility and removed selection cannot act on the old closed owner',()=>{
 const r=renderer(),doc=r.dom.window.document,record={run:{id:'root',session_id:'session',state:'paused',graph_root:true},graph_id:'synthetic-graph',graph_revision:1,checkpoint_revision:7,checkpoint:{nodes:[]},spec:{nodes:[]},context:{enabled:true,resumable:false,remaining_active_ms:1200}};
 try{r.send({type:'runs',runs:[record.run],selected:'root',busy:true});r.send({type:'graph',record,children:[],histories:{}});const button=doc.getElementById('graph-resume');assert.equal(button.hidden,true);assert.match(doc.getElementById('graph-clock').textContent,/1.200s/);
  record.context.resumable=true;r.send({type:'graph',record,children:[],histories:{}});assert.equal(button.hidden,false);button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'graph-resume',root:'root',revision:7});const before=r.posted.length;
  r.send({type:'runs',runs:[{id:'other',state:'completed'}],selected:'other',busy:false});button.click();assert.equal(r.posted.length,before);assert.equal(doc.getElementById('graph-view').hidden,true);
 }finally{r.dom.window.close();}
});
test('Agent plan renders actual dependencies/correlations/held response metrics safely inside the existing sidebar',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture();try{
  r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'plan',record});
  const area=doc.getElementById('plan-view');assert.equal(area.hidden,false);assert.match(area.textContent,/revision 2/);assert.match(area.textContent,/read → gate · success/);assert.match(area.textContent,/call-second/);assert.match(area.textContent,/attempt-second/);assert.match(area.textContent,/held parent continuations 1/);
  assert.equal(area.querySelectorAll('script').length,0);assert.ok(area.textContent.includes('<script>fixtureAttack()</script>'));assert.equal(area.querySelectorAll('.metrics').length,2);assert.match(area.querySelector('.plan-call .metrics').textContent,/Input tokens 7Output tokens 3/);assert.ok(!area.querySelector('.plan-call .metrics').textContent.includes('Total'),'Missing held-response total is not inferred');assert.ok(doc.querySelector('footer #model'));assert.equal(doc.querySelector('#plan-view #model'),null);assert.equal(doc.getElementById('plan-resume').hidden,true);assert.equal(r.posted.length,1,'Plan observation cannot submit actions');
  const child={run:{id:'coding-child',parent_id:record.run.id,state:'completed'},kind:'dynamic_agent',node_label:'code',preset_id:'workspace.coding',preset_revision:1};r.send({type:'owned-children',parent:record.run,children:[child],histories:{'coding-child':[{role:'assistant',data:{content:'Synthetic observed coding response',usage:{prompt_tokens:19,completion_tokens:5}}}]}});
  const owned=doc.getElementById('owned-view');assert.match(owned.textContent,/Coding agent · effects require their own approval/);assert.ok(!owned.textContent.includes('Read-only investigation'));assert.match(owned.querySelector('.metrics').textContent,/In 19Out 5Tok —/);
 }finally{r.dom.window.close();}
});
test('nested dynamic plans render under their admitting parent agent with actual owner state and metrics',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture();record.nested_plans.push(nestedPlanFixture(record));const ownerRun={id:'leaf-read',session_id:record.run.session_id,state:'running',parent_id:record.run.id,node_id:'node-read',graph_root:false};try{r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'owned-children',parent:record.run,children:[{run:ownerRun,kind:'dynamic_agent',plan_id:record.plan.id,node_label:'read',preset_id:'workspace.inspect',preset_revision:1}],histories:{'leaf-read':[{role:'assistant',data:{content:'Outer agent inspected the source.',usage:{prompt_tokens:21,completion_tokens:6}}}]}});r.send({type:'plan',record});const parent=[...doc.querySelectorAll('.plan-node')].find(item=>item.dataset.node==='read');const nested=parent.querySelector('.nested-plan');assert.ok(nested);assert.match(nested.textContent,/Nested plan · active · revision 1/);assert.match(nested.textContent,/Owner leaf-read · run running/);assert.match(nested.textContent,/inner · agent · pending/);assert.match(nested.textContent,/plan-nested/);assert.match(nested.querySelector('.nested-call-metrics').textContent,/Input tokens 13Output tokens 4/);assert.match(nested.querySelector('.nested-owner-history').textContent,/Outer agent inspected the source/);assert.match(nested.querySelector('.nested-owner-history .metrics').textContent,/In 21Out 6/);
  const owner=record.nested_plans[0];owner.plan.state_sequence++;owner.plan.ready=[];owner.plan.claimed=['inner'];owner.plan.nodes[0].state='claimed';owner.plan.nodes[0].child_run_id='inner-leaf';owner.plan.nodes[0].child_state='completed';const innerRun={id:'inner-leaf',session_id:record.run.session_id,state:'completed',parent_id:record.run.id,node_id:'nested-node-inner',graph_root:false};r.send({type:'owned-children',parent:record.run,children:[{run:ownerRun,kind:'dynamic_agent',plan_id:record.plan.id,node_label:'read',preset_id:'workspace.inspect',preset_revision:1},{run:innerRun,kind:'dynamic_agent',plan_id:owner.plan.id,node_label:'inner',preset_id:'workspace.inspect',preset_revision:1}],histories:{'leaf-read':[{role:'assistant',data:{content:'Outer agent inspected the source.',usage:{prompt_tokens:21,completion_tokens:6}}}],'inner-leaf':[{role:'assistant',data:{content:'Nested agent read the module.',usage:{prompt_tokens:34,completion_tokens:8}}}]}});record.nested_plans.push(nestedDepthTwoPlanFixture(record));r.send({type:'plan',record});assert.match(parent.textContent,/Nested plan · active · revision 1/);assert.match(parent.textContent,/inner · agent · claimed \/ completed/);assert.match(parent.querySelectorAll('.nested-owner-history')[1].textContent,/Nested agent read the module/);assert.match(parent.querySelectorAll('.nested-owner-history')[1].querySelector('.metrics').textContent,/In 34Out 8/);assert.equal(parent.querySelectorAll('.nested-plan').length,2);const deepest=parent.querySelectorAll('.nested-plan')[1];assert.match(deepest.textContent,/Owner inner-leaf · run running/);assert.match(deepest.textContent,/deep · agent · pending/);assert.match(deepest.querySelector('.nested-call-metrics').textContent,/Input tokens 5Output tokens 2/);
 }finally{r.dom.window.close();}
});
test('nested question refresh preserves only the same draft and pending submission',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture(),nested=nestedWaitPlanFixture(record);
 record.nested_plans.push(nested);
 try{
  const refresh=()=>r.send({type:'plan',record});
  const current=()=>doc.querySelector('.nested-plan .plan-input');
  r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});refresh();
  const form=current(),input=form.querySelector('textarea');
  form.closest('details').open=true;input.value='Keep this answer';input.focus();
  const submit=()=>form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));
  nested.plan.state_sequence++;refresh();
  assert.equal(current(),form);assert.ok(form.closest('details').open);assert.equal(doc.activeElement,input);
  submit();assert.equal(r.posted.at(-1).expected_state_sequence,9);
  const count=r.posted.length;refresh();submit();assert.equal(r.posted.length,count);
  r.send({type:'error',text:'Background read failed'});assert.ok(form.querySelector('button').disabled);
  const action={...r.posted.at(-1)};delete action.input_json;
  r.send({type:'error',text:'Stale',action:{...action,published_event_seq:50}});assert.ok(form.querySelector('button').disabled);
  r.send({type:'error',text:'Rejected',action});
  assert.equal(form.querySelector('button').disabled,false);
  nested.questions[0].published_event_seq++;refresh();
  assert.equal(current().querySelector('textarea').value,'');submit();assert.equal(r.posted.length,count);
 }finally{r.dom.window.close();}
});

test('nested human questions render an answer form bound to the nested plan revision',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture();record.nested_plans.push(nestedWaitPlanFixture(record));try{r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'plan',record});const form=doc.querySelector('.nested-plan .plan-input');assert.ok(form);form.querySelector('textarea').value='Nested answer';form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'plan-input',root:record.run.id,plan_id:'plan-nested',request:'nested-question',backend_node_id:'nested-node-ask',definition_revision:1,published_event_seq:51,input_json:'{"answer":"Nested answer"}',expected_revision:1,expected_state_sequence:8});}finally{r.dom.window.close();}
});
test('read-only and MCP plan tool nodes render their arguments and real approval status',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture(),definition={id:'read-bytes',type:'tool',tool:'read_file',arguments_json:' {"path":"README.md"} ',depends_on:[{task:'read',require:'success'}]};
 const runtime={...definition,backend_node_id:'node-read-bytes',definition_revision:2,state:'settled',protected:true,effect_state:'none',claim_revision:2,claim_id:'tool-claim',child_run_id:'tool-child',child_state:'completed',outcome_json:'{"content":"actual bytes"}',settled_event_seq:25};
 record.plan.nodes.push(runtime);record.revisions[1].spec.nodes.push(definition);
 try{r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'plan',record});const task=[...doc.querySelectorAll('.plan-node')].find(item=>item.dataset.node==='read-bytes');
  assert.match(task.textContent,/Read-only workspace tool · read_file · no model call/);assert.equal(task.querySelector('pre').textContent,definition.arguments_json);assert.ok(!/Input tokens|Output tokens|First token/.test(task.textContent));
  const child={run:{id:'tool-child',parent_id:record.run.id,state:'completed'},kind:'dynamic_tool',node_label:'read-bytes',preset_id:'',preset_revision:0};r.send({type:'owned-children',parent:record.run,children:[child],histories:{'tool-child':[{role:'assistant',data:{content:'Observed README bytes'}}]}});
  const mcpDefinition={id:'remote-write',type:'tool',tool:'mcp_0123456789abcdef0123456789abcdef0123456789abcdef',arguments_json:' {"path":"remote"} ',depends_on:[]},mcpRuntime={...mcpDefinition,backend_node_id:'node-remote-write',definition_revision:2,state:'pending',protected:false,effect_state:'none'};record.plan.nodes.push(mcpRuntime);record.revisions[1].spec.nodes.push(mcpDefinition);r.send({type:'plan',record});const mcpTask=[...doc.querySelectorAll('.plan-node')].find(item=>item.dataset.node==='remote-write');assert.match(mcpTask.textContent,/MCP action .* controller approval required/);assert.equal(mcpTask.querySelector('pre').textContent,mcpDefinition.arguments_json);
  const owned=doc.getElementById('owned-view');assert.match(owned.textContent,/Dynamic tool · model-free/);assert.match(owned.textContent,/deterministic tool claim/);assert.match(owned.textContent,/Observed README bytes/);assert.ok(!/Input tokens|Output tokens|First token/.test(owned.textContent));
 }finally{r.dom.window.close();}
});
test('human answer keeps raw numeric lexemes and draft across observations, binds current identities/CAS and rejects detached form sends',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture();try{
  r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'plan',record});const form=doc.querySelector('.plan-input'),input=form.querySelector('textarea'),raw='{"quantity":1.00000000000000000001,"answer":"<img src=x onerror=fixtureAttack()>"}';form.querySelector('select').value='json';input.value=raw;
  record.plan.state_sequence++;r.send({type:'plan',record});assert.equal(doc.querySelector('.plan-input'),form);assert.equal(input.value,raw);
  form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),inputMessage(record,raw));assert.equal(form.querySelector('button').disabled,true);
  r.send({type:'error',text:'Refresh failed'});assert.ok(form.querySelector('button').disabled);
  const action={...r.posted.at(-1)};delete action.input_json;
  r.send({type:'error',action:{...action,request:'another'},text:'Rejected'});assert.ok(form.querySelector('button').disabled);
  r.send({type:'error',action,text:'Strict backend rejected this input'});assert.equal(form.querySelector('button').disabled,false);assert.equal(input.value,raw);input.value='[]';const count=r.posted.length;form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.equal(r.posted.length,count);assert.match(form.textContent,/JSON object/);
  r.send({type:'reset-run'});input.value=raw;form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.equal(r.posted.length,count);assert.equal(doc.getElementById('plan-view').hidden,true);
 }finally{r.dom.window.close();}
});
test('dynamic human questions use written answers by default and safely encode actual characters without granting operation approval',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture();try{
  r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'plan',record});const form=doc.querySelector('.plan-input'),format=form.querySelector('select'),input=form.querySelector('textarea');assert.equal(format.value,'text');assert.equal(input.placeholder,'Write your answer…');
  const written='Please use "the reviewed change".\n雪 <script>fixtureAttack()</script> \\ keep the exact answer.';input.value=written;form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));const sent=JSON.parse(JSON.stringify(r.posted.at(-1)));assert.deepEqual(sent,inputMessage(record,JSON.stringify({answer:written})));assert.equal(JSON.parse(sent.input_json).answer,written);assert.equal(doc.querySelector('#plan-view script'),null);assert.ok(!r.posted.some(message=>message.type==='decide'));assert.equal(input.value,written);
 }finally{r.dom.window.close();}
});
test('human-only completed frontier exposes explicit resume only for an enabled ready paused owner and preserves unanswered controls separately',()=>{
 const r=renderer(),doc=r.dom.window.document,record=planFixture({answer:true});try{
  r.send({type:'runs',runs:[record.run],selected:record.run.id,busy:true});r.send({type:'plan',record});assert.equal(doc.querySelector('.plan-input'),null);const resume=doc.getElementById('plan-resume');assert.equal(resume.hidden,false);assert.equal(resume.disabled,false);resume.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'plan-resume',root:record.run.id,plan_id:record.plan.id,expected_revision:2,expected_state_sequence:18});
  record.enabled=false;r.send({type:'plan',record});assert.equal(resume.hidden,true);const count=r.posted.length;resume.click();assert.equal(r.posted.length,count);assert.match(doc.getElementById('plan-view').textContent,/retained for inspection/);
 }finally{r.dom.window.close();}
});
test('Agent investigations retain independent metrics and terminal replay does not synthesize a graph or another answer',()=>{
 const r=renderer(),doc=r.dom.window.document,parent={id:'parent',state:'completed'},children=['left','right'].map((id,index)=>({run:{id,parent_id:'parent',state:index?'failed':'completed'},kind:'delegated_leaf',batch_id:'batch',task_id:id,preset_id:'workspace.inspect',preset_revision:1}));
 try{r.send({type:'owned-children',parent,children,histories:{left:[{role:'assistant',data:{content:'Synthetic left response',usage:{prompt_tokens:12,completion_tokens:5}}}],right:[{role:'assistant',data:{content:'Synthetic right failure response',usage:{prompt_tokens:4,completion_tokens:2,total_tokens:6}}}]}});
 const area=doc.getElementById('owned-view');assert.equal(area.hidden,false);assert.match(area.textContent,/left · completed/);assert.match(area.textContent,/right · failed/);assert.equal(area.querySelectorAll('.metrics').length,2);assert.match(area.querySelectorAll('.metrics')[0].textContent,/In 12Out 5Tok —/);assert.match(area.querySelectorAll('.metrics')[1].textContent,/In 4Out 2Tok 6/);assert.ok(!area.textContent.includes('In 16'),'Child usage must not become an invented aggregate');assert.equal(doc.getElementById('graph-view').hidden,true);assert.equal(doc.getElementById('workflow').value,'');
 r.send({type:'owned-event',child_id:'left',event:{seq:1,run_id:'left',kind:'model.text',data:{text:'Synthetic replay text'}}});assert.equal(area.querySelectorAll('.streaming').length,0);assert.ok(!area.textContent.includes('Synthetic replay text'));
 r.send({type:'owned-clear'});assert.equal(area.hidden,true);assert.equal(area.textContent,'');}finally{r.dom.window.close();}
});
test('run inspector uses selected historical provider context independently of the current model',()=>{
  const r=renderer(),context={profile_id:'historical-profile',profile_revision:1,route_id:'openai.responses',provider:'openai',wire:'responses',model_id:'historical-model'};
  r.send({type:'runs',runs:[{id:'failed-run',state:'failed',provider_context:context}],selected:'failed-run',busy:false});const area=r.dom.window.document.getElementById('run-context');
  assert.equal(area.hidden,false);assert.match(area.textContent,/Admitted profile:OpenAI · Responseshistorical-model/);assert.match(area.querySelector('.provider-context').title,/historical-profile\nProfile version: 1/);
  r.send({type:'capabilities',execution:true,models:[{id:'current-model'}],model:'current-model'});assert.ok(!area.textContent.includes('current-model'));assert.equal(area.querySelector('.metrics'),null,'Admission context must not invent response metrics');
  r.send({type:'runs',runs:[{id:'legacy-run',state:'completed'},{id:'failed-run',state:'failed',provider_context:context}],selected:'legacy-run',busy:false});assert.equal(area.hidden,true);assert.equal(area.textContent,'');
  r.send({type:'runs',runs:[{id:'failed-run',state:'failed',provider_context:context}],selected:'failed-run',busy:false});r.send({type:'reset-run'});assert.equal(area.hidden,true);assert.equal(area.textContent,'');r.dom.window.close();
});
test('run inspector suppresses malformed or secret-bearing provider metadata',()=>{
  const r=renderer(),context={profile_id:'fixture',profile_revision:1,route_id:'openai.responses',provider:'openai',wire:'responses',model_id:'fixture-model'};
  for(const invalid of [{...context,api_key:'synthetic-private-key'},{...context,profile_revision:0},{...context,model_id:'<script>fixtureAttack()</script>'}]){
    r.send({type:'runs',runs:[{id:'fixture-run',state:'cancelled',provider_context:invalid}],selected:'fixture-run',busy:false});const area=r.dom.window.document.getElementById('run-context');assert.equal(area.hidden,true);assert.equal(area.textContent,'');
  }r.dom.window.close();
});
test('same-provider profiles stay distinct across Settings and the footer without changing selection',()=>{
 const r=renderer(),doc=r.dom.window.document,settings=doc.getElementById('provider-profile'),footer=doc.getElementById('footer-provider');
 const make=id=>({id,provider:'cantorserve',model:'same-model',route_id:'openai.compatible',revision:1});
 const a=make('openai-compatible-11aa22bb-1234-4000-8000-111111111111'),b=make('cantorserve-66cc77dd-1234-4000-8000-222222222222');
 const render=profiles=>r.send({type:'provider-profiles',active:a.id,profiles,
   routes:[{id:'openai.compatible',provider:'cantorserve',wire:'chat-completions',discovery:true}]});
 const labels=(select,id)=>[...select.options].find(option=>option.value===id).textContent;
 try{
  render([a,b]);
  for(const [profile,tag] of [[a,'11aa22bb'],[b,'66cc77dd']]){
   assert.equal(labels(footer,profile.id),'CantorServe · '+tag);
   assert.equal(labels(settings,profile.id),'CantorServe · '+tag+' · same-model');
  }
  const dialog=doc.getElementById('provider-settings');
  dialog.showModal=()=>{dialog.open=true;};
  doc.getElementById('settings').click();
  doc.getElementById('provider-key').value='discard-this-draft';
  settings.value=b.id;settings.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(doc.getElementById('provider-key').value,'');
  render([b,a]);assert.equal(settings.value,b.id);assert.equal(footer.value,a.id);
  doc.getElementById('settings-save').click();
  const lookup=r.posted.at(-1);
  assert.equal(lookup.type,'saveProviderKey');assert.equal(lookup.profile,b.id);
  assert.equal(lookup.key,'');
  assert.ok(!r.posted.some(m=>m.type==='select-provider'));
  const collision=make('cantorserve-11aa22bb-1234-4000-8000-333333333333');
  render([a,b,collision,make('66cc77dd')]);
  for(const select of [settings,footer]){
   const values=[...select.options].map(o=>o.textContent);
   assert.equal(new Set(values).size,values.length);
   assert.ok(labels(select,a.id).includes(a.id));
   assert.ok(labels(select,b.id).includes(b.id));
  }
 }finally{r.dom.window.close();}
});

test('profile Settings offers saved and new providers and keeps discovered models in the footer',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  r.send({type:'provider-profiles',active:'saved-openai',profiles:[{id:'saved-openai',provider:'openai',model:'fixture-openai',route_id:'openai.responses'}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]});
  assert.equal(doc.getElementById('profile-controls').hidden,false);assert.equal(doc.getElementById('profile-use').disabled,true);const profiles=doc.getElementById('provider-profile');profiles.value='';profiles.dispatchEvent(new r.dom.window.Event('change'));const route=doc.getElementById('provider-name');route.value='anthropic.messages';route.dispatchEvent(new r.dom.window.Event('change'));doc.getElementById('provider-key').value='synthetic-ui-profile-key';doc.getElementById('provider-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));
  assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'saveProviderKey',key:'synthetic-ui-profile-key',profile:'',route:'anthropic.messages'});assert.equal(doc.getElementById('provider-key').value,'');assert.ok(doc.querySelector('footer #model'));assert.equal(doc.querySelector('#provider-settings #model'),null);
 }finally{r.dom.window.close();}
});

test('closing Settings keeps the saved discovered footer list and sends no model or profile mutation',()=>{
 const r=renderer(),doc=r.dom.window.document,dialog=doc.getElementById('provider-settings');
 try{dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new r.dom.window.Event('close'));};r.send({type:'provider-profiles',active:'saved',profiles:[{id:'saved',provider:'openai',model:'discovered-0',route_id:'openai.responses'}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]});r.send({type:'model-list',models:Array.from({length:135},(_,n)=>({id:'discovered-'+n})),model:'discovered-0'});
  doc.getElementById('settings').click();doc.getElementById('provider-key').value='synthetic-discard-only';doc.getElementById('settings-close').click();assert.equal(dialog.open,false);assert.equal(doc.getElementById('provider-key').value,'');assert.equal(doc.querySelector('footer #model').options.length,136);assert.equal(doc.querySelector('footer #model').value,'discovered-0');assert.equal(r.posted.at(-1).type,'discardProviderKey');assert.ok(!r.posted.some(message=>message.type==='model'||message.type==='select-provider'||message.key==='synthetic-discard-only'));
 }finally{r.dom.window.close();}
});
test('OpenRouter appears in Settings when advertised by the native backend',()=>{
 const r=renderer(),doc=r.dom.window.document,key='synthetic-openrouter-renderer-key';
 try{
  const routes=[{id:'openrouter.chat',provider:'openrouter',wire:'chat-completions',discovery:true}];
  r.send({type:'provider-profiles',active:'',profiles:[],routes});
  doc.getElementById('settings').click();
  const route=doc.getElementById('provider-name'),input=doc.getElementById('provider-key');
  assert.deepEqual([...route.options].map(option=>[option.value,option.textContent]),[['openrouter.chat','OpenRouter · Chat Completions']]);
  input.value=key;doc.getElementById('provider-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));
  assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'saveProviderKey',key,profile:'',route:'openrouter.chat'});
  assert.equal(input.value,'');assert.ok(!doc.body.textContent.includes(key));
 }finally{r.dom.window.close();}
});
test('GenerateContent labels depend on advertised routes and keep model choice in the footer',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  r.send({type:'provider-profiles',active:'saved-openai',profiles:[{id:'saved-openai',provider:'openai',model:'fixture-openai',route_id:'openai.responses'}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]});assert.equal([...doc.getElementById('provider-name').options].some(option=>option.textContent.includes('GenerateContent')),false);
  r.send({type:'provider-profiles',active:'saved-gemini',profiles:[{id:'saved-gemini',provider:'gemini',model:'fixture-gemini-model',route_id:'fixture.custom-gemini'}],routes:[{id:'fixture.custom-gemini',provider:'gemini',wire:'gemini-generate-content',discovery:true},{id:'fixture.unknown',provider:'gemini',wire:'unrecognized-wire',discovery:true}]});
  assert.equal(doc.getElementById('provider-profile').selectedOptions[0].textContent,'Gemini · fixture-gemini-model');assert.deepEqual([...doc.getElementById('provider-name').options].map(option=>[option.value,option.textContent]),[['fixture.custom-gemini','Gemini · GenerateContent']]);
  r.send({type:'provider-wire',wire:'gemini-generate-content'});assert.equal(doc.getElementById('provider-mode').textContent,'Gemini GenerateContent');assert.equal(doc.getElementById('provider-mode').hidden,false);r.send({type:'model-list',models:[{id:'fixture-discovered-gemini'}],model:'fixture-discovered-gemini'});assert.equal(doc.querySelector('footer #model').value,'fixture-discovered-gemini');assert.equal(doc.querySelector('#provider-settings #model'),null);
  for(const wire of ['gemini_generate_content',['gemini-generate-content'],{wire:'gemini-generate-content'}]){r.send({type:'provider-wire',wire});assert.equal(doc.getElementById('provider-mode').hidden,true);assert.equal(doc.getElementById('provider-mode').textContent,'');}assert.equal(r.posted.length,1,'Metadata must not submit keys, profiles, runs or selections');
 }finally{r.dom.window.close();}
});
test('advertised Gemini Settings clears the draft key and uses the footer for full discovered model resources',()=>{
 const r=renderer(),doc=r.dom.window.document,key='synthetic-gemini-renderer-key',model='models/fixture-gemini',routes=[{id:'openai.chat',provider:'openai',wire:'chat-completions',discovery:true},{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true},{id:'gemini.generate-content',provider:'gemini',wire:'gemini-generate-content',discovery:true}];
 try{
  r.send({type:'provider-profiles',active:'',profiles:[],routes});const dialog=doc.getElementById('provider-settings'),route=doc.getElementById('provider-name'),input=doc.getElementById('provider-key'),footer=doc.querySelector('footer #model');
  // jsdom omits native dialog methods; only open/close are host fixtures here.
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new r.dom.window.Event('close'));};doc.getElementById('settings').click();assert.equal(dialog.open,true);assert.equal(input.type,'password');
  assert.deepEqual([...route.options].map(option=>option.value),routes.map(value=>value.id));route.value='gemini.generate-content';route.dispatchEvent(new r.dom.window.Event('change'));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'discardProviderKey'});
  input.value=key;doc.getElementById('provider-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'saveProviderKey',key,profile:'',route:'gemini.generate-content'});assert.equal(input.value,'');assert.equal(doc.getElementById('settings-save').disabled,true);assert.ok(!doc.body.textContent.includes(key));
  r.send({type:'model-list',models:[{id:model},{id:'models/fixture-gemini-next'}]});r.send({type:'settings-state',busy:false,complete:true,text:'Choose a model below to save this profile'});assert.equal(dialog.open,false);assert.equal(input.value,'');assert.equal(doc.querySelectorAll('select#model').length,1);assert.equal(dialog.querySelector('#model'),null,'Settings must not create a popup model picker');assert.deepEqual([...footer.options].map(option=>option.value),['',model,'models/fixture-gemini-next']);
  footer.value=model;footer.dispatchEvent(new r.dom.window.Event('change'));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'model',id:model});
  const context={profile_id:'saved-gemini',profile_revision:1,route_id:'gemini.generate-content',provider:'gemini',wire:'gemini-generate-content',model_id:model};r.send({type:'provider-profiles',active:context.profile_id,profiles:[{id:context.profile_id,route_id:context.route_id,provider:'gemini',model,revision:1}],routes});r.send({type:'provider-wire',wire:context.wire});r.send({type:'model-list',models:[{id:model},{id:'models/fixture-gemini-next'}],model});
  assert.equal(footer.value,model);assert.equal(doc.getElementById('provider-mode').textContent,'Gemini GenerateContent');assert.equal(doc.getElementById('provider-profile').selectedOptions[0].textContent,'Gemini · '+model);assert.deepEqual([...route.options].map(option=>option.value),['gemini.generate-content']);
  r.send({type:'history',history:[{role:'assistant',data:{content:'Recorded synthetic Gemini Settings fixture',model,provider_context:context,usage:{promptTokenCount:21,candidatesTokenCount:8,prompt_tokens:21,completion_tokens:8,prompt_tokens_details:{cached_tokens:1},completion_tokens_details:{reasoning_tokens:2}}}}]});const metrics=doc.querySelector('#history .metrics');assert.match(metrics.textContent,/In 21Out 8Tok —Cache 1Reason 2/);assert.equal(metrics.querySelector('.provider-context').textContent,'Gemini · GC');assert.match(metrics.querySelector('.provider-context').title,/Route: gemini\.generate-content\nModel: models\/fixture-gemini/);assert.ok(!metrics.textContent.includes('Tok 29'),'Missing totals must not be estimated');assert.ok(!doc.body.textContent.includes(key));
  doc.getElementById('settings').click();assert.equal(input.value,'','Reopening a saved encrypted profile cannot expose its key');input.value='synthetic-abandoned-gemini-key';doc.getElementById('settings-close').click();assert.equal(input.value,'');assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'discardProviderKey'});
 }finally{r.dom.window.close();}
});

test('recorded GenerateContent response and run context retain their native identity and supplied metrics',()=>{
 const r=renderer(),doc=r.dom.window.document,context={profile_id:'historical-gemini',profile_revision:2,route_id:'fixture.custom-gemini',provider:'gemini',wire:'gemini-generate-content',model_id:'fixture-historical-gemini'};try{
  r.send({type:'provider-wire',wire:'responses'});r.send({type:'capabilities',execution:true,models:[{id:'current-openai'}],model:'current-openai'});r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic recorded Gemini response',provider_context:context,usage:{prompt_tokens:12,completion_tokens:5,prompt_tokens_details:{cached_tokens:2},completion_tokens_details:{reasoning_tokens:3}}}}]});
  const metrics=doc.querySelector('#history .metrics'),badge=metrics.querySelector('.provider-context');assert.equal(badge.textContent,'Gemini · GC');assert.match(badge.title,/historical-gemini\nProfile version: 2/);assert.match(badge.title,/Route: fixture.custom-gemini/);assert.match(metrics.textContent,/In 12Out 5Tok —Cache 2Reason 3/);assert.ok(!metrics.textContent.includes('current-openai'));
  r.send({type:'runs',runs:[{id:'fixture-gemini-run',state:'failed',provider_context:context}],selected:'fixture-gemini-run',busy:false});const run=doc.getElementById('run-context');assert.equal(run.hidden,false);assert.equal(run.querySelector('.provider-context').textContent,'Gemini · GenerateContent');assert.ok(run.textContent.includes('fixture-historical-gemini'));assert.equal(run.querySelector('.metrics'),null);
  for(const invalid of [{...context,api_key:'synthetic-private-key'},{...context,wire:'gemini_generate_content'},{...context,wire:['gemini-generate-content']}]){r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic response',provider_context:invalid}}]});r.send({type:'runs',runs:[{id:'fixture-gemini-run',state:'failed',provider_context:invalid}],selected:'fixture-gemini-run',busy:false});assert.equal(doc.querySelector('#history .provider-context'),null);assert.equal(run.hidden,true);assert.ok(!doc.body.textContent.includes('synthetic-private-key'));}
  r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic custom provider response',provider_context:{...context,provider:'google'}}}]});assert.equal(doc.querySelector('#history .provider-context').textContent,'google · GC','Arbitrary supplied provider identities must not be renamed into a default family');
 }finally{r.dom.window.close();}
});

const processProposalFixture=()=>({id:'fixture-command',tool:'run_process',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,
  arguments_json:JSON.stringify({profile_id:'fixture-profile',profile_revision:2,executable:'C:/fixture/tool.exe',executable_id:'opaque-fixture-backend-executable-binding',arguments:['space argument','<script>fixtureAttack()</script>','trailing\\'],workdir:'src',directory_id:'fixture-directory',timeout_ms:120000,output_limit:65536}),result_json:'{}'});
test('a dropped decision requires a matching read-only check and a new explicit click',()=>{
 const r=renderer(),doc=r.dom.window.document,item={...processProposalFixture(),run_id:'run'};
 try{
  const render=operation=>r.send({type:'operations',operations:[operation]});
  const button=label=>[...doc.querySelectorAll('#operations button')].find(b=>b.textContent===label);
  const failure=action=>r.send({type:'error',action,text:'Unavailable'});
  const decisions=()=>r.posted.filter(m=>m.type==='decide');
  render(item);
  button('Allow command').click();
  failure({type:'decide',id:'other'});
  assert.equal(button('Check approval'),undefined);
  failure({type:'decide',id:item.id});
  render(item);
  assert.ok(button('Deny').disabled);
  button('Check approval').click();
  const check=r.posted.at(-1);
  assert.equal(check.type,'check-decision');
  assert.equal(check.id,item.id);
  assert.ok(check.ticket);
  assert.equal(check.decision,undefined);
  failure(check);
  assert.ok(!button('Check approval').disabled);
  button('Check approval').click();
  const fresh=r.posted.at(-1);
  assert.notEqual(fresh.ticket,check.ticket);
  const confirm=(ticket,run_id='run')=>r.send({type:'approval-pending',run_id,id:item.id,ticket});
  confirm(check.ticket);confirm(fresh.ticket,'other');
  assert.ok(button('Allow command').disabled);
  confirm(fresh.ticket);
  assert.equal(button('Check approval'),undefined);
  assert.equal(decisions().length,1);
  assert.ok(!button('Deny').disabled);
  button('Deny').click();
  assert.equal(decisions().length,2);
  assert.equal(decisions()[1].decision,'deny');
  failure({type:'decide',id:item.id});
  button('Check approval').click();
  const stale=r.posted.at(-1);
  render({...item,state:'denied'});
  confirm(stale.ticket);
  assert.equal(button('Allow command'),undefined);
  assert.equal(button('Check approval'),undefined);
 }finally{r.dom.window.close();}
});
test('editor distinguishes CLI sessions and keeps original titles and selection identities',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const sessions=['abcdefgh1','abcdefgh2','12345678abcd'].map(id=>({id,title:'CLI session'}));
  sessions[1].active=true;
  r.send({type:'sessions',sessions,selected:sessions[1].id});
  const picker=doc.getElementById('sessions');
  assert.deepEqual([...picker.options].map(o=>o.textContent),
    ['CLI session · abcdefgh1','● Running · CLI session · abcdefgh2','CLI session · 12345678']);
  assert.equal(picker.value,'abcdefgh2');
  assert.equal(picker.selectedOptions[0].dataset.sessionTitle,'CLI session');
  picker.value='12345678abcd';picker.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(r.posted.at(-1).id,'12345678abcd');
 }finally{r.dom.window.close();}
});
test('active conversation label preserves its original title for rename',()=>{
 const r=renderer(),doc=r.dom.window.document,dialog=doc.getElementById('rename-dialog');dialog.showModal=()=>{dialog.open=true;};try{r.send({type:'sessions',sessions:[{id:'active',title:'Build task',active:true},{id:'idle',title:'Review task',active:false}],selected:'active'});const option=doc.querySelector('#sessions option[value="active"]');assert.equal(option.textContent,'● Running · Build task');assert.equal(option.title,'A run is active in this conversation');r.send({type:'capabilities',execution:false,renameSessions:true,models:[]});doc.getElementById('rename').click();assert.equal(doc.getElementById('conversation-title').value,'Build task');}finally{r.dom.window.close();}
});
test('session removal control is visible only with backend support and disabled for active conversations',()=>{
 const r=renderer(),doc=r.dom.window.document,remove=doc.getElementById('delete-session');try{r.send({type:'sessions',sessions:[{id:'idle',title:'Idle conversation'}],selected:'idle'});r.send({type:'capabilities',execution:false,sessionDeletion:true,models:[]});assert.equal(remove.hidden,false);assert.equal(remove.disabled,false);remove.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'delete-session',id:'idle'});r.send({type:'session-delete-result',id:'idle',success:false,text:'fixture conflict'});assert.match(doc.getElementById('status').textContent,/fixture conflict/);r.send({type:'sessions',sessions:[{id:'active',title:'Working',active:true}],selected:'active'});assert.equal(remove.disabled,true);r.send({type:'capabilities',execution:false,sessionDeletion:false,models:[]});assert.equal(remove.hidden,true);}
 finally{r.dom.window.close();}
});
test('conversation rename keeps expected title and draft through conflicts, and cancels when selection changes',()=>{
  const r=renderer(),doc=r.dom.window.document,dialog=doc.getElementById('rename-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new r.dom.window.Event('close'));};
  r.send({type:'sessions',sessions:[{id:'first',title:'<script>fixture title</script>'},{id:'second',title:'Other'}],selected:'first'});assert.equal(doc.getElementById('rename').hidden,true);
  r.send({type:'capabilities',execution:false,renameSessions:true,models:[]});assert.equal(doc.getElementById('rename').disabled,false);doc.getElementById('prompt').value='Keep composer draft';doc.getElementById('rename').click();assert.equal(dialog.open,true);
  const title=doc.getElementById('conversation-title');assert.equal(title.value,'<script>fixture title</script>');title.value='Renamed fixture';r.send({type:'sessions',sessions:[{id:'first',title:'Changed elsewhere'},{id:'second',title:'Other'}],selected:'first'});
  doc.getElementById('rename-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'rename-session',id:'first',title:'Renamed fixture',expected_title:'<script>fixture title</script>'});
  r.send({type:'rename-result',id:'first',success:false,text:'Title changed'});assert.equal(dialog.open,true);assert.equal(title.value,'Renamed fixture');assert.equal(doc.getElementById('rename-save').disabled,false);
  const sessions=doc.getElementById('sessions');sessions.value='second';sessions.dispatchEvent(new r.dom.window.Event('change'));assert.equal(dialog.open,false);assert.equal(title.value,'');r.send({type:'rename-result',id:'first',success:true});
  assert.equal(doc.getElementById('prompt').value,'','The first draft stays out of the second conversation');
  sessions.value='first';sessions.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(doc.getElementById('prompt').value,'Keep composer draft');
  const sent=r.posted.length;doc.getElementById('rename').click();doc.getElementById('rename-cancel').click();assert.equal(r.posted.length,sent);r.send({type:'capabilities',execution:false,models:[]});assert.equal(doc.getElementById('rename').hidden,true);r.dom.window.close();
});
test('fork history and metric scope remain visible across paging and clear on session changes',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const sessions=[{id:'root',title:'Original'},{id:'child',title:'Renamed',parent_id:'root',fork:{session_id:'root',boundary_type:'before',message_id:'msg_5808'}}];
 const select=selected=>r.send({type:'sessions',sessions,selected});
 const history=historyHasMore=>r.send({type:'history',history:[{id:'msg_9001',seq:9001,role:'user',data:{content:'Earlier prompt'}}],turnMetrics:[],historyHasMore});
 select('child');history(true);
 const note=doc.getElementById('fork-context'),panel=doc.getElementById('inspector-metrics');
 assert.equal(note.hidden,false);assert.match(note.textContent,/Fork.*earlier messages.*[/]new/);
 assert.match(panel.textContent,/Only turns run in this fork/);
 assert.match(doc.querySelector('.message-fork').title,/unloaded/);
 history(false);assert.equal(note.hidden,false);
 select('root');history(false);assert.equal(note.hidden,true);assert.doesNotMatch(panel.textContent,/this fork/);
 select('child');assert.equal(note.hidden,false);
 r.send({type:'workspace-clear'});assert.equal(note.hidden,true);assert.doesNotMatch(panel.textContent,/this fork/);
 r.dom.window.close();
});
test('saved transcript exposes a bounded fork-before control only when the backend supports it',()=>{
 const r=renderer(),doc=r.dom.window.document;r.send({type:'sessions',sessions:[{id:'saved',title:'Saved'}],selected:'saved'});r.send({type:'capabilities',execution:false,forkSessions:true,models:[]});
 r.send({type:'history',history:[{id:'msg_7',seq:7,role:'assistant',data:{content:'Persisted answer'}},{role:'assistant',data:{content:'Unidentified message'}},{id:'bad-id',role:'user',data:{content:'Malformed identity'}}]});
 const buttons=[...doc.querySelectorAll('.message-fork')];assert.equal(buttons.length,1);assert.equal(buttons[0].textContent,'Fork');assert.equal(buttons[0].getAttribute('aria-label'),'Fork before this message into a new session');assert.ok(buttons[0].querySelector('svg'));assert.equal(buttons[0].parentElement.className,'message-footer');buttons[0].click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'fork-session',id:'saved',before:'msg_7'});
 r.send({type:'runs',runs:[{id:'active',state:'running'}],selected:'active',busy:true});assert.equal(buttons[0].disabled,true);r.send({type:'fork-result',id:'saved',before:'msg_7',success:false,text:'Run active'});assert.equal(doc.getElementById('status').textContent,'Run active');
 r.send({type:'capabilities',execution:false,models:[]});assert.equal(buttons[0].disabled,true);r.dom.window.close();
});
test('footer displays only a recognized backend-reported provider wire',()=>{
  const r=renderer(),label=r.dom.window.document.getElementById('provider-mode');r.send({type:'provider-wire',wire:'responses'});assert.equal(label.textContent,'Responses');assert.equal(label.hidden,false);r.send({type:'provider-wire',wire:'chat-completions'});assert.equal(label.textContent,'Chat Completions');r.send({type:'provider-wire',wire:'<script>fixtureAttack()</script>'});assert.equal(label.hidden,true);assert.equal(label.textContent,'');
});
const processOutcomeFixture=()=>{
  const output='<script>fixtureAttack()</script>\u001b[31m\nfixture stdout';
  return {operation_id:'fixture-command',profile_id:'fixture-profile',pid:123,exit_code:7,termination:'exited',elapsed_ms:1500,
    stdout:{encoding:'utf-8',data:output,byte_count:90,retained_bytes:Buffer.byteLength(output)},
    stderr:{encoding:'hex',data:'ff00fe0a',byte_count:4,retained_bytes:4},truncated:true,process_tree_retired:true,independently_verified:false};
};
test('signal termination requires an explicit matching POSIX receipt',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [signal,expected] of [[6,'Signal 6 · status 134'],[undefined,'Exited · exit 134'],[9,'Exited · exit 134'],['6','Exited · exit 134']]){
   const result={...processOutcomeFixture(),exit_code:134,termination_signal:signal};
   r.send({type:'operations',operations:[{...processProposalFixture(),state:'succeeded',result_json:JSON.stringify(result)}]});
   assert.equal(doc.querySelector('.process-result strong').textContent,expected);
  }
 }finally{r.dom.window.close();}
});
test('completed command cards page through full SQLite output and visibly escape control bytes',()=>{
 const r=renderer(),doc=r.dom.window.document,base=processOutcomeFixture(),result={...base,stdout:{...base.stdout,byte_count:100},output_artifact:{operation_id:'fixture-command',stdout_bytes:100,stderr_bytes:4,state:'complete'}},operation={...processProposalFixture(),state:'succeeded',result_json:JSON.stringify(result)};
 try{r.send({type:'operations',operations:[operation]});const buttons=[...doc.querySelectorAll('.process-artifact button')];assert.deepEqual(buttons.map(button=>button.textContent),['Previous page','Load full stdout','Next page']);assert.equal(buttons[2].hidden,true);buttons[1].click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'process-output',id:operation.id,channel:'stdout',after:0});
  const page={operation_id:operation.id,run_id:'run',state:'complete',channel:'stdout',encoding:'hex',data:'1b5b33316d',offset:0,total_bytes:100,next_offset:5,complete:true};r.send({type:'process-output-page',id:operation.id,channel:'stdout',page});const widget=doc.querySelector('.process-artifact');assert.equal(widget.querySelector('pre').textContent,'\\u001b[31m');assert.match(widget.textContent,/Bytes 0–5 of 100 · UTF-8; controls escaped/);assert.equal(widget.querySelector('script'),null);const next=widget.querySelectorAll('button')[2];assert.equal(next.hidden,false);next.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'process-output',id:operation.id,channel:'stdout',after:5});
  r.send({type:'process-output-error',id:operation.id,channel:'stdout',text:'Synthetic page failure'});assert.match(widget.textContent,/Could not load saved output/);
 }finally{r.dom.window.close();}
});
const processOutputFixture=(data,offset=0,channel='stdout',id='fixture-stream')=>({type:'event',event:{kind:'process.output',data:{operation_id:id,profile_id:'fixture-profile',channel,encoding:'hex',offset,retained_bytes:data.length/2,data}}});

test('both native run paths explain stream failures without copying provider text',()=>{
 const r=renderer(),doc=r.dom.window.document,card=doc.getElementById('run-failure');
 try{
  for(const reason of ['provider_protocol_error','model_protocol_error']){
   for(const [protocol_error_code,expected] of [
    ['chat_provider_error_event',/stream error or an invalid response/],
    ['chat_event_invalid',/invalid event/],['chat_stream_error',/error in the response stream/],
    ['chat_action_unavailable',/The model requested an unavailable action/],
    ['chat_action_fields_invalid',/The proposed action included unexpected fields/],
    ['chat_action_field_ambiguous',/The proposed action included an unknown or ambiguous field/],
    ['chat_action_arguments_invalid',/The proposed action used an unexpected argument list/],
    ['chat_tool_truncated',/cut off a tool call/],['chat_tool_invalid',/invalid tool call/],
    ['chat_quota_exhausted',/insufficient quota/],
    ['chat_concurrency_limit',/concurrency limit/],
    ['chat_authentication',/rejected the API key/],
    ['chat_model_unavailable',/model is unavailable/],
    ['chat_context_limit',/model context limit/],
    ['chat_upstream_protocol_error',/protocol error/],['chat_rate_limit',/rate limit/]]){
    r.send({type:'event',event:{kind:'run.failed',data:{reason,protocol_error_code,message:'private provider text'}}});
    assert.match(card.textContent,expected);assert.equal(card.querySelector('pre').textContent,protocol_error_code);
    assert.doesNotMatch(card.textContent,/private provider text/);
   }
   r.send({type:'event',event:{kind:'run.failed',data:{reason,protocol_error_code:'private provider text'}}});
   assert.equal(card.querySelector('details'),null);assert.doesNotMatch(card.textContent,/private provider text/);
  }
 }finally{r.dom.window.close();}
});
test('model protocol failure shows only recognized diagnostics and preserves conversation context',()=>{
  const r=renderer(),doc=r.dom.window.document,card=doc.getElementById('run-failure');
  doc.getElementById('prompt').value='Keep unsent request';
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'model_protocol_error',protocol_error_code:'responses_arguments_mismatch',message:'private fixture provider body'}}});
  r.send({type:'transcript',history:[]});assert.equal(card.hidden,false);assert.match(card.textContent,/model response could not be validated/);assert.match(card.textContent,/Review the recorded tool outcomes/);assert.equal(card.querySelector('pre').textContent,'responses_arguments_mismatch');assert.equal(card.querySelector('.metrics'),null);assert.equal(doc.querySelector('#history .assistant'),null);assert.equal(doc.getElementById('prompt').value,'Keep unsent request');assert.ok(!card.textContent.includes('private fixture provider body'));
  for(const protocol_error_code of ['private-fixture-key','<script>fixtureAttack()</script>','responses_arguments_mismatch private-fixture-key',null,{}]){
    r.send({type:'event',event:{kind:'run.failed',data:{reason:'model_protocol_error',protocol_error_code}}});assert.equal(card.querySelector('details'),null);assert.ok(!card.textContent.includes('private-fixture-key'));assert.equal(card.querySelector('script'),null);
  }
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'model_protocol_error',protocol_error_code:'model_response_invalid'}}});assert.equal(card.querySelector('pre').textContent,'model_response_invalid');
  for(const protocol_error_code of ['chat_provider_error_event','chat_tool_finish_reason_mismatch','chat_tool_arguments_not_object','model_turn_incomplete']){
    r.send({type:'event',event:{kind:'run.failed',data:{reason:'model_protocol_error',protocol_error_code,message:'private fixture provider body'}}});assert.equal(card.querySelector('pre').textContent,protocol_error_code);assert.ok(!card.textContent.includes('private fixture provider body'));
    if(protocol_error_code==='chat_provider_error_event')assert.match(card.textContent,/provider returned a stream error or an invalid response/);
  }
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'agent_error',protocol_error_code:'responses_arguments_mismatch'}}});assert.equal(card.querySelector('details'),null);r.send({type:'reset-run'});assert.equal(card.hidden,true);r.dom.window.close();
});
test('expired approval explains the unsaved edit and restores a draft without replay',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='expired-edit',session_id='review';
 const turn={run_id,session_id,state:'failed',first:7,last:7,requests:[]};
 const text='Correct the helper comment only.';
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:session_id}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'history',turnMetrics:[turn],history:[{seq:7,id:'msg_7',role:'user',data:{content:text}}]});
  const item={id:'edit1',run_id,state:'expired',tool:'replace_file',expires_unix_ms:1,
    arguments_json:JSON.stringify({path:'src/helper.ts',before_content:'// old',after_content:'// revised'})};
  r.send({type:'operations',operations:[item]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'permission_expired'}}});
  const card=doc.getElementById('run-failure');
  assert.match(card.textContent,/new proposal/i);
  assert.match(card.textContent,/File change · expired before execution/);
  assert.doesNotMatch(card.textContent,/revised/);
  const before=r.posted.length;
  doc.getElementById('edit-failed-prompt').click();
  assert.equal(doc.getElementById('prompt').value,text);
  assert.equal(r.posted.length,before);
  assert.ok(![...doc.querySelectorAll('#operations button')].some(b=>/^Allow|^Deny/.test(b.textContent)));
 }finally{r.dom.window.close();}
});

test('restoring an HTTP failure respects retry time without sending or holding unrelated drafts',()=>{
 const r=renderer(),win=r.dom.window,q=id=>win.document.getElementById(id);
 const run_id='waiting',session_id='saved',prompt=q('prompt'),send=()=>q('send');
 const fill=text=>{prompt.value=text;prompt.dispatchEvent(new win.Event('input'));};
 const recover=(status,retry_at_ms,provider_error_code)=>{
  fill('');
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_http_error',status,retry_at_ms,provider_error_code}}});
  q('edit-failed-prompt').click();
  assert.equal(prompt.value,'Build');
 };
 try{
  r.send({type:'capabilities',execution:true,models:[]});
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'model-list',models:[{id:'one'},{id:'two'}],model:'one'});
  r.send({type:'transcript',history:[{seq:1,id:'msg_1',role:'user',data:{content:'Build'}}],
    turnMetrics:[{run_id,session_id,state:'failed',first:1,last:1,requests:[]}]});
  const until=Date.now()+60000;
  for(const status of [429,503]){
   recover(status,until);
   assert.ok(send().disabled&&!q('retry-draft-wait').hidden);
   prompt.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
   assert.ok(!r.posted.some(m=>m.type==='send'));
   for(const text of ['Build\nOnly remaining steps','Build only the tests','  Build  ','\tBuild\tplease','Build\u3000测试']){
    fill(text);
    assert.ok(send().disabled&&!q('retry-draft-wait').hidden);
    prompt.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(prompt.value,text);
    assert.ok(!r.posted.some(m=>m.type==='send'));
   }
   fill('Buildkite status');assert.ok(!send().disabled&&q('retry-draft-wait').hidden);
   fill('Build');assert.ok(send().disabled);
   q('model').value='two';q('model').onchange();assert.ok(!send().disabled);
   q('model').value='one';q('model').onchange();assert.ok(send().disabled);
  }
  for(const args of [[503,1],[503,'PRIVATE'],[502,until],[429,until,'insufficient_quota']]){
   recover(...args);assert.ok(!send().disabled&&q('retry-draft-wait').hidden);
  }
 }finally{win.close();}
});

test('older failed prompt fetch preserves new edits and ignores late or mismatched replies',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 const run_id='old',session_id='saved',first=7;
 const edit=()=>doc.getElementById('edit-failed-prompt');
 const request=()=>{edit().click();assert.ok(edit().disabled);const message=r.posted.at(-1);assert.equal(message.type,'failed-prompt');return message;};
 const answer=(message,fields={})=>r.send({...message,type:'failed-prompt-result',text:'Original 雪',...fields});
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:session_id}]});
  r.send({type:'history',history:[{seq:90,id:'msg_90',role:'user',data:{content:'Different prompt'}}],
    turnMetrics:[{run_id,session_id,state:'failed',first,last:9,requests:[]}],historyHasMore:true});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'server_restart'}}});
  const one=request();assert.equal(one.first,first);
  prompt.value='Keep this';prompt.dispatchEvent(new r.dom.window.Event('input'));answer(one);
  assert.equal(prompt.value,'Keep this');prompt.value='';
  const two=request();answer(one);assert.ok(edit().disabled);
  answer(two,{run_id:'different'});assert.equal(prompt.value,'');assert.ok(!edit().disabled);
  answer(request());assert.equal(prompt.value,'Original 雪');assert.equal(doc.activeElement,prompt);
  prompt.value='';answer(request(),{text:'Original 雪\n\nAttached workspace files:\n- a.mk',files:[{path:'a.mk'}]});
  assert.equal(prompt.value,'Original 雪');
  prompt.value='';const late=request();r.send({type:'reset-run'});answer(late);assert.equal(prompt.value,'');
  assert.ok(!r.posted.some(m=>m.type==='send'));
 }finally{r.dom.window.close();}
});
for(const order of ['history-first','failure-first'])test('edit a failed prompt without resending or changing another draft '+order,()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 const run_id='failure',session_id='original',text='Review 雪\n  keep the indentation';
 const select=(id=run_id)=>r.send({type:'runs',selected:id,runs:[{id,state:'failed'}]});
 const session=(id=session_id,workspace_id='root')=>r.send({type:'sessions',selected:id,workspace_id,sessions:[{id,title:id}]});
 const message={id:'msg_5',seq:5,role:'user',data:{content:text,provider_context:'PRIVATE'}};
 const turn={run_id,session_id,first:5,last:6,state:'failed',requests:[]};
 const show=(turnMetrics=[turn],first=message)=>r.send({type:'transcript',turnMetrics,history:[
   first,{id:'msg_6',seq:6,role:'assistant',data:{content:'Do not copy me'}},
   {id:'msg_7',seq:7,role:'user',data:{content:'Later question'}}]});
 const fail=()=>r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_timeout'}}});
 const edit=()=>doc.getElementById('edit-failed-prompt');
 try{
  session();select();
  r.send({type:'operations',operations:[{...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify(processOutcomeFixture())}]});
  if(order==='history-first')show();
  fail();
  const actions=doc.getElementById('failure-actions'),review=actions.querySelector('li button');
  assert.ok(review);
  if(order==='failure-first')show();
  // A bottom-following transcript must keep the same content below Review.
  assert.equal(edit().nextElementSibling,actions);
  assert.equal(actions.querySelector('li button'),review);
  const count=r.posted.length;
  review.click();
  assert.equal(doc.activeElement.dataset.operationId,'fixture-command');
  prompt.value='draft';edit().click();assert.equal(prompt.value,'draft');
  prompt.value='';r.send({type:'prompt-files',files:[{path:'x',folder_id:'root'}]});
  edit().click();assert.equal(prompt.value,'');
  r.send({type:'prompt-files',files:[]});edit().click();
  assert.equal(prompt.value,text);assert.equal(doc.activeElement,prompt);
  assert.equal(r.posted.length,count);
  prompt.value='';
  for(const turns of [[],[turn,turn],[{...turn,state:'completed'}],[{...turn,session_id:'other'}],[{...turn,run_id:'other'}]]){
   show(turns);assert.equal(edit(),null);
  }
  show([turn],{...message,role:'assistant'});assert.equal(edit(),null);
  show();const stale=edit();select('other');stale.click();assert.equal(prompt.value,'');
  select();fail();const old=edit();session(session_id,'different');old.click();assert.equal(prompt.value,'');
  assert.equal(edit(),null);
 }finally{r.dom.window.close();}
});
for(const order of ['transcript-first','operations-first'])test('completed reply links recorded effects without trusting model claims '+order,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='completed-run',session_id='session';
 const session=(id=session_id,workspace_id='fixture-root')=>r.send({type:'sessions',selected:id,workspace_id,sessions:[{id,title:id}]});
 const select=(id=run_id,state='completed')=>r.send({type:'runs',selected:id,runs:[{id,state}]});
 const plan={workspace_id:'fixture-root',folder_id:'folder',workspace_revision:2,target_workspace_id:'folder',path:'intervals.mk',
  file_id:'file',before_content:'PRIVATE',after_content:'SECRET',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
 const edit={id:'edit',run_id,workspace_id:plan.workspace_id,tool:'replace_file',state:'succeeded',expires_unix_ms:0,
  arguments_json:JSON.stringify(plan),result_json:JSON.stringify({path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256})};
 const cmd={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify(processOutcomeFixture())};
 const actions=(items=[edit,cmd,{...edit,id:'other',run_id:'elsewhere'}])=>r.send({type:'operations',operations:items});
 const turn={run_id,session_id,state:'completed',first:5,last:6,requests:[{input:10,output:1,cache:0}]};
 const show=(turnMetrics=[turn])=>r.send({type:'transcript',turnMetrics,history:[
   {id:'msg_5',seq:5,role:'user',data:{content:'Edit the file and run tests.'}},
   {id:'msg_6',seq:6,role:'assistant',data:{content:'No edit needed. All tests passed.'}},
   {id:'msg_7',seq:7,role:'user',data:{content:'Next'}},
   {id:'msg_8',seq:8,role:'assistant',data:{content:'Other reply'}}]});
 const record=()=>doc.querySelector('#history .completed-actions');
 try{
  session();select();
  if(order==='transcript-first'){show();actions();}else{actions();show();}
  const panel=record();
  assert.ok(panel);assert.equal(panel.parentElement,doc.querySelector('#history .assistant'));
  assert.deepEqual([...panel.querySelectorAll('bdi')].map(x=>x.textContent),['Edited intervals.mk','Command · exit 7 · 3 arguments']);
  assert.doesNotMatch(panel.textContent,/PRIVATE|SECRET|fixtureAttack|stdout|script/);
  const button=panel.querySelector('button'),sent=r.posted.length;
  actions();show();assert.equal(record().querySelector('button'),button);
  button.click();assert.equal(doc.activeElement.dataset.operationId,'edit');assert.equal(r.posted.length,sent);
  const picker=doc.getElementById('runs');
  picker.selectedIndex=-1;picker.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(record(),null);assert.equal(r.posted.at(-1).type,'select-run');
  select('elsewhere');assert.equal(record(),null);button.click();assert.equal(r.posted.length,sent+1);
  select();assert.ok(record());actions([]);assert.equal(record(),null);actions();
  assert.match(record().textContent,/1 nonzero exit/);
  assert.doesNotMatch(record().textContent,/failed command/);
  const rerun={...cmd,id:'rerun',result_json:JSON.stringify({...processOutcomeFixture(),operation_id:'rerun',exit_code:0})};
  const withPlan=patch=>({...rerun,arguments_json:JSON.stringify({...JSON.parse(cmd.arguments_json),...patch})});
  const retried=()=>record().querySelector('.command-rerun');
  actions([cmd,edit,withPlan({timeout_ms:30000})]);
  assert.match(retried().textContent,/Same command after edit · exit 7 → 0/);
  assert.match(record().textContent,/1 nonzero exit/);
  assert.doesNotMatch(record().textContent,/fixtureAttack|PRIVATE|SECRET/);
  for(const patch of [{arguments:['other']},{profile_revision:3},{environment:[{name:'KEY',value:'PRIVATE'}]},
    {directory_id:'elsewhere'},{executable_id:'new'},{background:true},{timeout_ms:-1}]){
    actions([cmd,edit,withPlan(patch)]);assert.equal(retried(),null);
  }
  for(const items of [[cmd,rerun],[cmd,edit,{...rerun,workspace_id:'other'}],[cmd,edit,rerun,{...edit,id:'later'}],
    [cmd,{...edit,state:'uncertain'},rerun],[cmd,edit,{...rerun,state:'failed'}]]){
    actions(items);assert.equal(retried(),null);
  }
  actions([{...cmd,state:'failed'}]);
  assert.match(record().textContent,/1 failed command/);
  assert.doesNotMatch(record().textContent,/nonzero exit/);
  const interrupted={...cmd,state:'uncertain',result_json:JSON.stringify({reason:'server_restart'}),
    arguments_json:JSON.stringify({...JSON.parse(cmd.arguments_json),profile_id:'development-server',
      persistent:true,background:true,server_url:'http://127.0.0.1:5173/PRIVATE'})};
  actions([interrupted]);
  assert.match(record().textContent,/Server status unknown after restart/);
  assert.match(record().textContent,/earlier HTTP result/);
  assert.doesNotMatch(record().textContent,/PRIVATE/);
  actions([{...interrupted,arguments_json:cmd.arguments_json}]);
  assert.doesNotMatch(record().textContent,/Server status unknown/);
  actions([{...interrupted,result_json:'{}'}]);
  assert.doesNotMatch(record().textContent,/Server status unknown/);
  actions([{...interrupted,state:'executing'}]);
  assert.doesNotMatch(record().textContent,/Server status unknown/);
  const withArgs=args=>({...cmd,arguments_json:JSON.stringify({...JSON.parse(cmd.arguments_json),arguments:args})});
  for(const [args,expected] of [[[],'No arguments'],[[''],'1 argument'],[['PRIVATE','SECRET'],'2 arguments']]){
   actions([withArgs(args)]);
   assert.equal(record().querySelector('.argument-count').textContent,' · '+expected);
   assert.doesNotMatch(record().textContent,/PRIVATE|SECRET/);
  }
  for(const args of [[null],Array(65).fill('SECRET')]){
   actions([withArgs(args)]);
   assert.equal(record().querySelector('.argument-count'),null);
  }
  const result=processOutcomeFixture();
  result.stdout.byte_count=result.stdout.retained_bytes;result.truncated=false;
  const checked={...cmd,result_json:JSON.stringify(result),reported_tests:{
    runner:'Vitest',total:462,passed:461,failed:1,skipped:0,todo:0,raw:'PRIVATE'}};
  actions([edit,checked]);
  assert.match(record().textContent,/Vitest reported 462 tests · 461 passed · 1 failed/);
  assert.doesNotMatch(record().textContent,/PRIVATE|SECRET|fixtureAttack/);
  actions([{...checked,result_json:JSON.stringify({...result,termination:'timed_out'})}]);
  assert.match(record().textContent,/1 interrupted command/);
  assert.doesNotMatch(record().textContent,/reported|failed command/);
  const many=[edit,{...edit,id:'second'},{...edit,id:'third'}];
  actions([...many,checked]);
  assert.match(record().querySelector('summary').textContent,/1 failed command/);
  const zero={...checked,result_json:JSON.stringify({...result,exit_code:0})};
  actions([...many,zero]);
  assert.match(record().querySelector('summary').textContent,/1 command with failing tests/);
  const skipped={...zero,reported_tests:{...zero.reported_tests,failed:0,skipped:1}};
  actions([...many,skipped]);
  assert.match(record().querySelector('summary').textContent,/1 command with skipped or todo tests/);
  assert.doesNotMatch(record().textContent,/failed command|failing tests/);
  actions([...many,{...skipped,reported_tests:{...skipped.reported_tests,total:1}}]);
  assert.doesNotMatch(record().textContent,/reported|skipped|PRIVATE/);
  actions();
  for(const bad of [[turn,turn],[{...turn,session_id:'wrong'}],[{...turn,last:7}],[{...turn,state:'failed'}],[{...turn,first:9}]]){
   show(bad);assert.equal(record(),null);
  }
  const liveResult=()=>doc.getElementById('turn-result');
  const running=()=>select(run_id,'running');
  running();actions([edit,cmd]);
  assert.match(liveResult().textContent,/Edited intervals\.mk.*Command · exit 7/);
  assert.doesNotMatch(liveResult().textContent,/PRIVATE|SECRET/);
  actions([edit,{...edit,id:'second'}]);
  assert.equal(liveResult().textContent,'2 file changes · See Activity');
  actions([{...edit,result_json:'{}'}]);assert.equal(liveResult().hidden,true);
  select();
  actions([]);
  if(order==='operations-first'){actions([checked]);running();}else{running();actions([checked]);}
  assert.equal(liveResult()?.hidden,false);
  assert.match(liveResult().textContent,/Command · exit 7 · Vitest reported 462 tests · 461 passed · 1 failed/);
  assert.doesNotMatch(liveResult().textContent,/PRIVATE|SECRET|fixtureAttack|stdout/);
  actions([checked,{...zero,id:'next',result_json:JSON.stringify({...result,operation_id:'next',exit_code:0})}]);
  assert.match(liveResult().textContent,/2 commands.*1 failed command.*1 with failing tests/);
  const passed=(id,n)=>({...zero,id,result_json:JSON.stringify({...result,operation_id:id,exit_code:0}),
    reported_tests:{...zero.reported_tests,passed:n,total:n,failed:0}});
  actions([edit,passed('general',5)]);
  assert.doesNotMatch(liveResult().textContent,/latest edit/);
  actions([passed('general',5),edit]);
  assert.match(liveResult().textContent,/All test reports predate the latest edit.*5 passed/);
  actions([passed('general',5),edit,passed('after',6)]);
  assert.match(liveResult().textContent,/Test reports before the latest edit · 1 of 2/);
  actions([passed('general',5),{...edit,result_json:'{}'}]);
  assert.doesNotMatch(liveResult().textContent,/latest edit/);
  actions([passed('general',5),passed('frame',7)]);
  assert.match(liveResult().textContent,/2 commands exited 0/);
  assert.match(liveResult().textContent,/5\/5 tests passed/);
  assert.match(liveResult().textContent,/7\/7 tests passed/);
  assert.doesNotMatch(liveResult().textContent,/12|SECRET|PRIVATE/);
  actions([passed('empty',0),skipped]);
  assert.match(liveResult().textContent,/0 tests reported/);
  assert.match(liveResult().textContent,/1 with skipped or todo tests/);
  actions([passed('empty',0)]);
  assert.match(liveResult().textContent,/exit 0 · Vitest reported 0 tests · No tests ran/);
  assert.doesNotMatch(liveResult().textContent,/passed|failed/);
  actions([0,1,2,3].map(n=>passed('batch'+n,n)));
  assert.match(liveResult().textContent,/4 test reports · 1 with no tests run/);
  actions([1,2,3,4].map(n=>passed('pass'+n,n)));
  assert.equal(liveResult().textContent,'4 commands exited 0 · 4 test reports · See Activity');
  actions([cmd,{...cmd,id:'second',result_json:JSON.stringify({...result,operation_id:'second',exit_code:1})}]);
  assert.match(liveResult().textContent,/2 commands.*2 nonzero exits/);
  const summary=doc.getElementById('operation-activity-summary');
  assert.equal(summary.getAttribute('aria-label'),summary.textContent);
  assert.match(summary.textContent,/2 nonzero exits/);
  assert.doesNotMatch(liveResult().textContent,/failed command/);
  actions([{...checked,result_json:JSON.stringify({...result,operation_id:'wrong'})}]);
  assert.equal(liveResult().hidden,true);
  actions([{...checked,state:'executing'}]);assert.equal(liveResult().textContent,'');
  actions([cmd]);assert.match(liveResult().textContent,/exit 7/);assert.doesNotMatch(liveResult().textContent,/reported/);
  actions([skipped]);assert.match(liveResult().textContent,/1 skipped/);
  select('elsewhere','running');assert.equal(liveResult().textContent,'');
  running();assert.equal(liveResult().hidden,false);
  select();assert.equal(liveResult().textContent,'');
  show();assert.ok(record());
  actions([passed('earlier',90),edit]);
  assert.match(record().textContent,/All test reports predate the latest edit/);
  actions([edit,passed('earlier',90)]);
  assert.doesNotMatch(record().textContent,/latest edit/);
  session(session_id,'other-workspace');assert.equal(record(),null);
 }finally{r.dom.window.close();}
});
test('failed turn controls wait for the matching conversation selection',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document,run_id='failed',session_id='second';
 const sessions=['first','second'].map(id=>({id,title:id}));
 try{
  r.send({type:'sessions',selected:'first',sessions});
  const picker=doc.getElementById('sessions');
  picker.value=session_id;picker.dispatchEvent(new win.Event('change'));
  const {selectionTicket}=r.posted.at(-1);
  r.send({type:'sessions',selected:session_id,sessions});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'transcript',turnMetrics:[{run_id,session_id,first:5,last:5,state:'failed',requests:[]}],
    history:[{id:'msg_5',seq:5,role:'user',data:{content:'Build it'}}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_timeout'}}});
  r.send({type:'operations',operations:[{...processProposalFixture(),run_id,state:'succeeded',
    result_json:JSON.stringify({...processOutcomeFixture(),exit_code:1})}]});
  const edit=doc.getElementById('edit-failed-prompt'),draft=doc.getElementById('draft-follow-up');
  assert.ok(edit.disabled && draft.disabled);
  r.send({type:'selection-result',id:session_id,selectionTicket:'stale',ready:true});
  assert.ok(edit.disabled && draft.disabled);
  r.send({type:'selection-result',id:session_id,selectionTicket,ready:true});
  assert.ok(!edit.disabled && !draft.disabled);
  edit.click();assert.equal(doc.getElementById('prompt').value,'Build it');
  assert.ok(!r.posted.some(m=>m.type==='send'));
 }finally{r.dom.window.close();}
});
test('timeout follow-up uses confirmed outcomes only and never sends or overwrites',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 const run_id='failure',session_id='saved',text='Fix the build and test it.';
 const turn={run_id,session_id,first:5,last:5,state:'failed',requests:[]};
 const history=(content=text,files=[],extra=[])=>r.send({type:'transcript',turnMetrics:[turn],
   history:[{id:'msg_5',seq:5,role:'user',data:{content,files,provider_context:'PRIVATE'}},...extra]});
 const button=()=>doc.getElementById('draft-follow-up');
 const cmd={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify({...processOutcomeFixture(),exit_code:1})};
 const actions=(item=cmd)=>r.send({type:'operations',operations:[item]});
 try{
  r.send({type:'sessions',selected:session_id,workspace_id:'root',sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  const fail=reason=>r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason}}});
  fail('provider_timeout');actions();assert.equal(button(),null);
  history();const stale=button();assert.ok(stale);
  prompt.value='keep me';stale.click();assert.equal(prompt.value,'keep me');prompt.value='';
  actions({...cmd,state:'executing'});stale.click();assert.equal(prompt.value,'');assert.equal(button(),null);
  actions();history('/server stop 5173');assert.equal(button(),null);
  history(text,[{path:'secret'}]);assert.equal(button(),null);
  history(text,[],[{id:'msg_6',seq:6,role:'user',data:{content:'Newer'}}]);assert.equal(button(),null);
  history();const n=r.posted.length;button().click();
  assert.equal(r.posted.length,n);assert.equal(doc.activeElement,prompt);
  assert.match(prompt.value,/1 command exited nonzero/);assert.ok(prompt.value.endsWith(text));
  assert.doesNotMatch(prompt.value,/PRIVATE|fixture|SECRET/);
  const draft=prompt.value,prior=draft.replace('1 command exited nonzero','3 file changes recorded');
  prompt.value='';history(prior.replace(text,prior));button().click();
  assert.equal(prompt.value,draft,'Repeated recovery must refresh the counts without nesting prompts');
  const custom=prior.replace('3 file changes recorded','Keep my changes to the build');
  prompt.value='';history(custom);button().click();
  assert.ok(prompt.value.endsWith(custom),'User edits to a recovery header must survive');
  history();
  fail('provider_http_error');assert.equal(button(),null);
  const http=status=>r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_http_error',status}}});
  prompt.value='';http(503);
  const before=r.posted.length;
  button().click();assert.equal(prompt.value,draft);assert.equal(r.posted.length,before);
  for(const status of [408,500,502,504]){
    prompt.value='';http(status);button().click();
    assert.equal(prompt.value,draft);assert.equal(r.posted.length,before);
  }
  prompt.value='';fail('provider_transport_error');button().click();
  assert.equal(prompt.value,draft);assert.equal(r.posted.length,before);
  for(const status of [400,401,403,404,429,501,'504']){http(status);assert.equal(button(),null);}
  prompt.value='';fail('provider_incomplete_action');assert.ok(button());
  const old=button();r.send({type:'operations',operations:[]});assert.equal(button(),null);
  old.click();assert.equal(prompt.value,'');
  actions();const switched=button();assert.ok(switched);
  r.send({type:'sessions',selected:session_id,workspace_id:'other',sessions:[{id:session_id,title:'Saved'}]});
  switched.click();assert.equal(prompt.value,'');
 }finally{r.dom.window.close();}
});
test('timeout recovery keeps test chronology and refreshes cancelled and empty test summaries',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='failure',session_id='saved',text='Fix the build and test it.';
 const prompt=doc.getElementById('prompt');
 const turn={run_id,session_id,first:5,last:5,state:'failed',requests:[]};
 const history=content=>r.send({type:'transcript',turnMetrics:[turn],history:[{id:'msg_5',seq:5,role:'user',data:{content}}]});
 const plan={workspace_id:'fixture-root',folder_id:'folder',workspace_revision:2,target_workspace_id:'folder',path:'intervals.mk',
  file_id:'file',before_content:'PRIVATE',after_content:'SECRET',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
 const edit={id:'edit',run_id,workspace_id:plan.workspace_id,tool:'replace_file',state:'succeeded',expires_unix_ms:0,
  arguments_json:JSON.stringify(plan),result_json:JSON.stringify({path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256})};
 const result=processOutcomeFixture();
 result.stdout.byte_count=result.stdout.retained_bytes;result.truncated=false;
 const report=(id,passed,cancelled)=>({...processProposalFixture(),id,run_id,state:'succeeded',
  result_json:JSON.stringify({...result,operation_id:id,exit_code:0}),
  reported_tests:{runner:'Node',total:passed+cancelled,passed,failed:0,skipped:0,todo:0,cancelled,raw:'PRIVATE'}});
 const passed=report('pass',2,0),empty=report('empty',0,0),cancelled=report('cancelled',0,2);
 try{
  r.send({type:'sessions',selected:session_id,workspace_id:'fixture-root',sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_timeout'}}});
  let previous=text;
  for(const [operations,notice] of [[[passed,edit],'All test reports predate the latest edit'],
    [[empty,edit,cancelled],'Test reports before the latest edit · 1 of 2'],[[edit,passed],'']]){
   prompt.value='';history(previous);r.send({type:'operations',operations});
   doc.getElementById('copy-recovery-report').click();
   const copy=r.posted.at(-1).text;
   const n=r.posted.length;doc.getElementById('draft-follow-up').click();
   assert.equal(r.posted.length,n);
   for(const value of [copy,prompt.value]){
    if(notice)assert.ok(value.includes(notice),value);
    else assert.doesNotMatch(value,/predate|before the latest edit|cancelled tests|no tests run/);
   }
   if(operations.includes(empty))assert.match(prompt.value,/no tests run.*cancelled tests/);
   assert.equal(prompt.value.split('Original request').length,2);
   assert.ok(prompt.value.endsWith(text));assert.doesNotMatch(prompt.value,/PRIVATE|SECRET|intervals.mk/);
   previous=prompt.value;
  }
 }finally{r.dom.window.close();}
});
test('recovery distinguishes old commands, an untested build and a later command without replay',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='failure',session_id='saved';
 const prompt=doc.getElementById('prompt'),original='Fix the program and run the tests.';
 const turn={run_id,session_id,first:5,last:5,state:'failed',requests:[]};
 const plan={workspace_id:'fixture-root',folder_id:'folder',workspace_revision:2,target_workspace_id:'folder',path:'private.cpp',
  file_id:'file',before_content:'PRIVATE',after_content:'SECRET',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
 const edit={id:'edit',run_id,workspace_id:plan.workspace_id,tool:'replace_file',state:'succeeded',expires_unix_ms:0,
  arguments_json:JSON.stringify(plan),result_json:JSON.stringify({path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256})};
 const command=(id,executable,exit_code=0)=>{
  const base=processProposalFixture();
  return {...base,id,run_id,state:'succeeded',arguments_json:JSON.stringify({...JSON.parse(base.arguments_json),executable}),
    result_json:JSON.stringify({...processOutcomeFixture(),operation_id:id,exit_code})};
 };
 const compiler=command('build','/usr/bin/g++'),run=command('run','/work/PRIVATE');
 const stale='No command exit recorded after the latest edit in this turn.';
 const built='Compiler exited 0 after the latest edit. No later command exit recorded in this turn.';
 try{
  r.send({type:'sessions',selected:session_id,workspace_id:'fixture-root',sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_incomplete_action',action_error:'empty'}}});
  let previous=original;
  for(const [operations,notice] of [[[edit],stale],[[compiler,run,edit],stale],[[edit,compiler],built],
    [[edit,command('cl','C:/tools/CL.EXE')],built],[[edit,compiler,run],''],[[edit,command('failed','clang++',1)],''],
    [[edit,{...compiler,run_id:'other'}],stale],[[run],'']]){
   prompt.value='';
   r.send({type:'transcript',turnMetrics:[turn],history:[{id:'msg_5',seq:5,role:'user',data:{content:previous}}]});
   r.send({type:'operations',operations});
   assert.equal(doc.querySelector('#failure-notice span').textContent,operations.includes(edit)?
     'Empty final reply · 1 file change recorded':'Incomplete model reply');
   assert.equal(doc.querySelector('#run-failure h4').textContent,operations.includes(edit)?
     'Run failed after 1 file change':'Selected run failed');
   doc.getElementById('copy-recovery-report').click();
   const copy=r.posted.at(-1).text,n=r.posted.length;
   doc.getElementById('draft-follow-up').click();
   assert.equal(r.posted.length,n);
   for(const value of [copy,prompt.value,doc.getElementById('failure-actions').textContent]){
    assert.equal(value.includes(stale),notice===stale,value);
    assert.equal(value.includes(built),notice===built,value);
   }
   assert.equal(prompt.value.split('Original request').length,2);
   assert.ok(prompt.value.endsWith(original));
   assert.doesNotMatch(prompt.value,/PRIVATE|SECRET|private.cpp|g\+\+|fixture/);
   previous=prompt.value;
  }
 }finally{r.dom.window.close();}
});
test('local recovery report binds process receipts, keeps drafts and never resends',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='failed-run';
 try{
  const select=id=>r.send({type:'runs',selected:id,runs:[{id,state:'failed'}]});
  const cmd=(id,code,ms,exe,argv=[])=>{
   const item=processProposalFixture(),plan={...JSON.parse(item.arguments_json),executable:exe,arguments:argv};
   return {...item,id,run_id,state:'succeeded',arguments_json:JSON.stringify(plan),
    result_json:JSON.stringify({...processOutcomeFixture(),operation_id:id,exit_code:code,elapsed_ms:ms})};
  };
  const failed=cmd('bad',1,450,'/usr/bin/g++',['PRIVATE']),built=cmd('built',0,277,'/usr/bin/g++');
  const ran=cmd('ran',0,70,'/private/SECRET',['./SECRET','PRIVATE']);
  const show=rows=>r.send({type:'operations',operations:rows});
  select(run_id);show([failed,built,ran,{...ran,id:'other',run_id:'foreign'}]);
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_timeout',phase:'response_body'}}});
  const panel=doc.getElementById('failure-actions'),copy=()=>doc.getElementById('copy-recovery-report');
  assert.match(panel.textContent,/2 commands exited 0/);
  assert.match(panel.textContent,/1 command exited nonzero/);
  assert.match(panel.textContent,/Compiler · 450 ms/);
  assert.match(panel.textContent,/First argument repeats the program name/);
  const saved=doc.querySelector('[data-operation-id="ran"] .process-proposal');
  assert.match(saved.textContent,/First argument repeats the program name/);
  assert.doesNotMatch(saved.textContent,/before approval|before allowing it/);
  const draft=doc.getElementById('prompt');draft.value='Keep this draft';
  const first=copy(),before=r.posted.length;first.click();
  assert.equal(r.posted.length,before+1);assert.equal(r.posted.at(-1).type,'copy');
  const report=r.posted.at(-1).text;
  assert.match(report,/model request timed out while reading the response body/i);
  assert.match(report,/Command · exit 1.*1 argument.*450 ms/);
  assert.match(report,/Command · exit 0.*No arguments.*277 ms/);
  assert.match(report,/Command · exit 0.*70 ms/);
  assert.doesNotMatch(report,/SECRET|PRIVATE|fixtureAttack|unrelated|tests passed/);
  assert.equal(draft.value,'Keep this draft');
  show([failed,built,cmd('ran',0,90,'/private/SECRET')]);
  first.click();assert.equal(r.posted.length,before+1);
  assert.match(panel.textContent,/90 ms/);assert.doesNotMatch(panel.textContent,/First argument repeats/);
  show([{...ran,state:'uncertain'},{...built,id:'wrong'}, {...failed,state:'executing'}]);
  assert.match(panel.textContent,/Check unresolved outcomes/);
  assert.doesNotMatch(panel.textContent,/exited 0|450 ms|277 ms|70 ms/);
  const mismatch={...built,result_json:JSON.stringify({...JSON.parse(built.result_json),profile_id:'foreign'})};
  show([mismatch,{...failed,state:'ready'},{...ran,state:'expired'}]);
  assert.match(panel.textContent,/Command · outcome unavailable/);
  assert.match(panel.textContent,/Command · ready/);assert.match(panel.textContent,/Command · expired/);
  assert.doesNotMatch(panel.textContent,/exit 0|277 ms/);
  const stale=copy();select('other');stale.click();assert.equal(r.posted.length,before+1);
 }finally{r.dom.window.close();}
});
for(const order of ['failure-first','operations-first'])test('failed run shows only its saved changes and command results '+order,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='failed-run';
 const select=id=>r.send({type:'runs',selected:id,runs:[{id,state:'failed'}]});
 const fail=()=>r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_timeout'}}});
 const plan={workspace_id:'fixture-root',folder_id:'fixture-folder',workspace_revision:2,target_workspace_id:'fixture-folder',
  path:'src/app.cpp',file_id:'fixture-file',before_content:'PRIVATE',after_content:'SECRET',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
 const receipt={path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256};
 const edit={id:'edit',run_id,workspace_id:plan.workspace_id,tool:'replace_file',state:'succeeded',expires_unix_ms:0,
  arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt)};
 const cmd={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify(processOutcomeFixture())};
 const operations=[edit,cmd,{...cmd,id:'other',run_id:'different'},{...cmd,id:'uncertain',state:'uncertain'},
  {...cmd,id:'wrong-receipt'},{...edit,id:'mismatch',result_json:JSON.stringify({...receipt,path:'SECRET'})}];
 const show=()=>r.send({type:'operations',operations});
 try{
  select(run_id);
  if(order==='failure-first'){fail();show();}else{show();fail();}
  const section=doc.getElementById('failure-actions');
  assert.equal(section.hidden,false);
  assert.deepEqual([...section.querySelectorAll('bdi')].map(n=>n.textContent),
   ['Edited src/app.cpp','Command · exit 7','Command · outcome uncertain','Command · outcome unavailable','File change · receipt unavailable']);
  assert.doesNotMatch(section.textContent,/PRIVATE|SECRET|fixtureAttack|stdout|script/);
  const review=section.querySelectorAll('button')[1],before=r.posted.length;
  show();r.send({type:'transcript',history:[]});
  assert.equal(section.querySelectorAll('button')[1],review);
  assert.equal(review.getAttribute('aria-label'),'Review action 2 · Command · exit 7');
  review.click();
  assert.equal(doc.activeElement.dataset.operationId,cmd.id);
  assert.equal(doc.getElementById('operation-activity').open,true);
  assert.equal(doc.getElementById('run-activity').open,true);
  assert.equal(r.posted.length,before);
  operations[1]={...cmd,result_json:JSON.stringify({...processOutcomeFixture(),termination:'timed_out'})};
  show();assert.match(section.textContent,/Command · timed out/);
  assert.doesNotMatch(section.textContent,/exit 7/);
  select('new');fail();
  assert.equal(doc.getElementById('run-failure').hidden,true);
  assert.equal(doc.getElementById('failure-actions'),null);
  review.click();assert.equal(r.posted.length,before);
 }finally{r.dom.window.close();}
});

test('pinned failure summary uses safe status labels and replaces stale causes',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const show=data=>{
  r.send({type:'event',event:{kind:'run.failed',data}});
  return doc.querySelector('#failure-notice [role=status]').textContent;
 };
 try{
  const http=(status,provider_error_code)=>show({reason:'provider_http_error',status,provider_error_code,message:'private'});
  assert.equal(http(503,'model_unavailable'),'Model unavailable · HTTP 503');
  assert.equal(http(503,'private'),'Service unavailable · HTTP 503');
  assert.equal(http(429,'insufficient_quota'),'Quota exhausted · HTTP 429');
  assert.equal(http(429,'concurrency_limit_exceeded'),'Concurrency limit · HTTP 429');
  assert.equal(http(403,'invalid_api_key'),'Provider error · HTTP 403');
  assert.equal(http('503 private','private'),'Selected run failed');
  assert.equal(show({reason:'provider_timeout'}),'Model request timed out');
  assert.equal(show({reason:'process_effect_uncertain'}),'Command outcome unknown');
  assert.equal(show({reason:'private'}),'Selected run failed');
 }finally{r.dom.window.close();}
});
test('failure review stays outside transcript scrolling and navigates without replay',()=>{
 const r=renderer(),doc=r.dom.window.document,initialPosts=r.posted.length;
 try{
  const notice=doc.getElementById('failure-notice'),button=doc.getElementById('failure-review');
  assert.ok(notice&&button,'Failed runs need a review control outside long command output');
  assert.equal(notice.hidden,true);assert.equal(doc.getElementById('scroll').contains(notice),false);
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'process_effect_uncertain'}}});
  r.send({type:'transcript',history:[]});assert.equal(notice.hidden,false);
  const card=doc.getElementById('run-failure'),scrolls=[];card.scrollIntoView=options=>scrolls.push(options);
  button.click();assert.deepEqual(JSON.parse(JSON.stringify(scrolls)),[{block:'start',behavior:'auto'}]);
  assert.equal(r.posted.length,initialPosts);assert.equal(card.hidden,false);
  r.send({type:'reset-run'});assert.equal(notice.hidden,true);assert.equal(card.hidden,true);
 }finally{r.dom.window.close();}
});

for(const [reason,explanation] of [
 ['agent_timeout',/run reached its time limit/],
 ['server_restart',/backend restarted before this turn finished.*Pending approvals were cancelled.*may have changed files or started services/],
 ['deadline',/A time limit was reached before this run completed/],
 ['dispatch_error',/worker request failed before this run could finish/],
 ['workspace_effect_uncertain',/earlier operation has an uncertain outcome.*blocked this action before it started/],
 ['process_timeout_uncertain',/command timed out.*process group stopped.*changes may remain.*Activity.*before acknowledging/i],
 ['process_effect_uncertain',/command ended without a confirmed outcome/]
])test(`recorded ${reason} explains why coding stopped without replaying commands`,()=>{
 const r=renderer(),doc=r.dom.window.document,initialPosts=r.posted.length;
 try{
  doc.getElementById('prompt').value='Keep my draft';
  r.send({type:'event',event:{kind:'run.failed',data:{reason,message:'private command payload'}}});
  r.send({type:'transcript',history:[]});
  const card=doc.getElementById('run-failure');assert.equal(card.hidden,false);
  assert.match(card.textContent,explanation);assert.match(card.textContent,/Review the recorded/);
  if(reason==='process_effect_uncertain'){
   assert.match(card.textContent,/may already have changed files or started a service/);
   assert.match(card.textContent,/before running it again/);
   assert.ok(!card.textContent.includes('timed out'));
  }
  assert.equal(doc.getElementById('prompt').value,'Keep my draft');
  assert.equal(card.querySelector('button'),null);assert.equal(card.querySelector('.metrics'),null);
  assert.equal(doc.querySelector('#history .assistant'),null);
  assert.ok(!card.textContent.includes('private command payload'));assert.equal(r.posted.length,initialPosts);
 }finally{r.dom.window.close();}
});

for(const reason of ['execution_budget_exhausted','model_turn_limit'])test(`execution limit ${reason} explains saved work and follow-up without replay`,()=>{
 const r=renderer(),doc=r.dom.window.document,initialPosts=r.posted.length;
 try{
  doc.getElementById('prompt').value='Keep my draft';
  r.send({type:'event',event:{kind:'run.failed',data:{reason,message:'private backend diagnostic'}}});r.send({type:'transcript',history:[]});
  const card=doc.getElementById('run-failure');assert.equal(card.hidden,false);assert.match(card.textContent,/reached its (execution budget|model turn limit)/);assert.match(card.textContent,/Completed edits and command results remain saved/);assert.match(card.textContent,/follow-up prompt/);assert.match(card.textContent,/Review the recorded outcomes/);
  assert.equal(doc.getElementById('prompt').value,'Keep my draft');assert.equal(card.querySelector('button'),null);assert.equal(doc.querySelector('#history .assistant'),null);assert.ok(!card.textContent.includes('private backend diagnostic'));assert.equal(r.posted.length,initialPosts);
 }finally{r.dom.window.close();}
});

test('repository guidance failures distinguish a stale proposal from an unreadable source',()=>{
 const r=renderer(),card=r.dom.window.document.getElementById('run-failure');
 try{
  for(const [reason,expected] of [['git_checkout_changed',/Git checkout changed/],['repository_guidance_changed',/AGENTS.md changed/],['repository_guidance_unavailable',/AGENTS.md.*16 KiB/]]){
   r.send({type:'event',event:{kind:'run.failed',data:{reason}}});
   assert.match(card.textContent,expected);
  }
 }finally{r.dom.window.close();}
});
test('changed or unavailable skills point users to attachment recovery',()=>{
 const r=renderer(),card=r.dom.window.document.getElementById('run-failure');
 try{
  for(const [reason,expected] of [['skill_guidance_changed',/guide changed/],['skill_guidance_unavailable',/repair or remove/]]){
   r.send({type:'event',event:{kind:'run.failed',data:{reason}}});
   assert.match(card.textContent,expected);assert.match(card.textContent,/refresh Skills/i);
  }
 }finally{r.dom.window.close();}
});
test('provider failures remain visible through transcript refresh without invented replies or metrics',()=>{
  const r=renderer(),doc=r.dom.window.document,failure={type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:400,message:'<script>fixtureAttack()</script> private body'}}};
  r.send(failure);r.send(failure);r.send({type:'transcript',history:[]});
  const card=doc.getElementById('run-failure');assert.equal(card.hidden,false);assert.match(card.textContent,/HTTP 400/);assert.equal(card.querySelectorAll('h4').length,1);
  assert.equal(card.querySelector('.metrics'),null);assert.equal(doc.querySelector('#history .assistant'),null);assert.equal(doc.getElementById('empty').hidden,true);
  assert.ok(!card.textContent.includes('private body'));assert.ok(!card.textContent.includes('API key'));assert.equal(card.querySelector('script'),null);
  r.send({type:'reset-run'});assert.equal(card.hidden,true);r.send(failure);r.send({type:'history',history:[]});assert.equal(card.hidden,true);
  r.send(failure);r.send({type:'user',text:'Fixture next request'});assert.equal(card.hidden,true);
  r.dom.window.close();
});
test('incompatible provider history and unavailable saved context explain recovery without fabricating a reply',()=>{
  const r=renderer(),doc=r.dom.window.document;
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'incompatible_provider_history',message:'private-fixture-history'}}});
  r.send({type:'transcript',history:[]});
  const card=doc.getElementById('run-failure');assert.equal(card.hidden,false);assert.match(card.textContent,/before contacting the provider/);assert.match(card.textContent,/saved provider key was not the cause/);assert.match(card.textContent,/Start a new conversation/);assert.match(card.textContent,/recorded history is preserved/);
  assert.ok(!card.textContent.includes('private-fixture-history'));assert.equal(card.querySelector('.metrics'),null);assert.equal(doc.querySelector('#history .assistant'),null);
  for(const reason of ['context_unavailable','context_binding_changed']){
    r.send({type:'event',event:{kind:'run.failed',data:{reason,message:'private-fixture-history'}}});r.send({type:'transcript',history:[]});
    assert.match(card.textContent,/saved model context/);assert.match(card.textContent,/Start a new conversation/);assert.match(card.textContent,/recorded history is preserved/);assert.ok(!card.textContent.includes('private-fixture-history'));assert.equal(card.querySelector('.metrics'),null);assert.equal(doc.querySelector('#history .assistant'),null);
  }
  r.send({type:'reset-run'});assert.equal(card.hidden,true);
});
test('unknown failure reasons remain safe and DOM callback exceptions invalidate the fixture',()=>{
  const r=renderer(),doc=r.dom.window.document;r.send({type:'event',event:{kind:'run.failed',data:{reason:'<img onerror=fixtureAttack()>',status:'401'}}});
  const card=doc.getElementById('run-failure');assert.match(card.textContent,/Execution failed/);assert.ok(!card.textContent.includes('401'));assert.equal(card.querySelector('img'),null);
  r.dom.window.close();
  const broken=renderer();broken.dom.window.document.getElementById('provider-settings').showModal=()=>{throw new Error('Synthetic callback failure');};broken.dom.window.document.getElementById('settings').click();
  assert.throws(()=>broken.dom.window.close(),/Renderer event callbacks must not fail silently/,'An actual DOM callback exception must invalidate the fixture instead of becoming a green test');
});
test('transport failures distinguish connection reset without exposing exception text',()=>{
  const r=renderer(),doc=r.dom.window.document;
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_transport_error',native_error:12030,message:'private-fixture-key'}}});
  const card=doc.getElementById('run-failure');assert.match(card.textContent,/connection was reset/);assert.match(card.textContent,/12030/);assert.ok(!card.textContent.includes('private-fixture-key'));
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_transport_error',native_error:'private-fixture-key'}}});
  assert.ok(!card.textContent.includes('private-fixture-key'));assert.match(card.textContent,/connection to the model provider failed/i);
});
test('provider retry guidance distinguishes causes and preserves absolute time across replay',()=>{
  const r=renderer(),card=r.dom.window.document.getElementById('run-failure');
  const show=(status,provider_error_code,retry_at_ms)=> {
    r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status,provider_error_code,retry_at_ms}}});
    return card.textContent;
  };
  const time=Date.UTC(2032,2,4,5,6,7);
  assert.match(show(429,'rate_limit_exceeded',time),/rate limit/);
  assert.ok(card.textContent.includes(new Date(time).toLocaleString()));
  const original=card.textContent;
  assert.equal(show(429,'rate_limit_exceeded',time),original);
  const concurrent=show(429,'concurrency_limit_exceeded',time);
  assert.match(concurrent,/concurrency limit.*Wait for another request.*Retry after.*No automatic retry.*HTTP 429\nCode: concurrency_limit_exceeded/);
  assert.doesNotMatch(concurrent,/quota|rate limit/);
  assert.doesNotMatch(show(503,'concurrency_limit_exceeded',time),/concurrency/);
  assert.match(show(503,undefined,time),/service unavailable/i);
  assert.ok(card.textContent.includes('Retry after'));
  assert.match(show(429,undefined),/Check provider limits/);
  assert.doesNotMatch(card.textContent,/quota is exhausted|Retry after/);
  for(const bad of ['private-value',-1,1.5,Number.MAX_SAFE_INTEGER])
    assert.doesNotMatch(show(503,undefined,bad),/Retry after|Invalid Date|private-value/);
  assert.match(show(401,undefined,time),/authentication/i);
  assert.doesNotMatch(card.textContent,/Retry after/);
  assert.match(show(403),/permission/i);
  assert.doesNotMatch(show(429,'insufficient_quota',time),/Retry after/);
  const run_id='a'.repeat(32),binding={attempt_id:'b'.repeat(32),generation:'c'.repeat(32)};
  const send=(kind,data)=>r.send({type:'event',event:{kind,data,run_id}});
  send('worker.model.provider_error',{...binding,status:429,code:'rate_limit_exceeded',retry_at_ms:time});
  send('run.failed',{reason:'provider_failure'});
  assert.equal(card.textContent,original);
  send('worker.model.provider_error',{...binding,status:429,code:'concurrency_limit_exceeded',retry_at_ms:time});
  send('run.failed',{reason:'provider_failure'});
  assert.equal(card.textContent,concurrent);
  send('worker.model.dispatching',{...binding,attempt_id:'d'.repeat(32)});
  send('run.failed',{reason:'provider_failure'});
  assert.doesNotMatch(card.textContent,/Retry after|rate limit/);
  r.dom.window.close();
});
test('recorded provider identifiers render without raw error messages or unknown fields',()=>{
  const r=renderer(),doc=r.dom.window.document;
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:400,provider_error_type:'invalid_request_error',provider_error_code:'unsupported_parameter',provider_error_param:'n',message:'private-fixture-key'}}});
  const card=doc.getElementById('run-failure');assert.match(card.textContent,/Type: invalid_request_error/);assert.match(card.textContent,/Code: unsupported_parameter/);assert.match(card.textContent,/Parameter: n/);assert.ok(!card.textContent.includes('private-fixture-key'));
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:400,provider_error_type:'private-fixture-key',provider_error_code:'<script>fixtureAttack()</script>',provider_error_param:'private-fixture-key'}}});
  assert.equal(card.querySelector('details'),null);assert.ok(!card.textContent.includes('private-fixture-key'));assert.equal(card.querySelector('script'),null);
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:404,provider_error_code:'NOT_FOUND',message:'private provider response'}}});
  assert.match(card.textContent,/could not find the selected model or endpoint \(HTTP 404\)/i);assert.match(card.textContent,/Code: NOT_FOUND/);assert.ok(!card.textContent.includes('private provider response'));
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:404,message:'private provider response'}}});
  assert.match(card.textContent,/could not find the selected model or endpoint \(HTTP 404\)/i);assert.ok(!card.textContent.includes('private provider response'));
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:429,provider_error_code:'insufficient_quota',message:'private provider response'}}});
  assert.match(card.textContent,/quota is exhausted \(HTTP 429\)/);assert.match(card.textContent,/provider account quota or budget/);assert.ok(!card.textContent.includes('private provider response'));
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status:429,provider_error_code:'rate_limit_exceeded'}}});assert.match(card.textContent,/returned HTTP 429/);assert.ok(!card.textContent.includes('quota is exhausted'));
});
test('a direct HTTP 501 failure explains an explicitly unsupported capability',()=>{
  const r=renderer(),card=r.dom.window.document.getElementById('run-failure');
  const failed=(status,provider_error_code)=>r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status,provider_error_code,message:'private provider body'}}});
  const message=/The model provider rejected a capability required for this run/;
  try{
    failed(501,'unsupported_capability');assert.match(card.textContent,/HTTP 501/);assert.match(card.textContent,message);
    assert.doesNotMatch(card.textContent,/private provider body/);
    for(const code of [undefined,'unknown_capability']){
      failed(501,code);assert.match(card.textContent,/returned HTTP 501/);assert.doesNotMatch(card.textContent,message);
    }
    failed(400,'unsupported_capability');assert.doesNotMatch(card.textContent,message);
  }finally{r.dom.window.close();}
});

test('durable command output renders independent channels without executing markup or controls',()=>{
  const r=renderer(),doc=r.dom.window.document,text='<script>fixtureAttack()</script>\u001b[31m\nfixture output',initialMessages=r.posted.length;
  r.send(processOutputFixture(Buffer.from(text).toString('hex')));r.send(processOutputFixture('ff00fe',0,'stderr'));
  const card=doc.querySelector('.process-stream');assert.ok(card.textContent.includes('Captured command output · fixture-profile'));
  assert.ok(card.textContent.includes('<script>fixtureAttack()</script>\\u001b[31m'));assert.ok(card.textContent.includes('ff00fe'));assert.equal(card.querySelector('script'),null);assert.equal(r.dom.window.fixtureAttack,undefined);assert.equal(r.posted.length,initialMessages);
  assert.ok(!card.textContent.includes('Exited'));assert.ok(!card.textContent.includes('PID '));
});
test('observed byte counts never replace preview bytes or expose untrusted output',()=>{
  const r=renderer(),doc=r.dom.window.document;
  try{
    const emit=(output_bytes,profile_id='fixture-profile',operation_id='fixture-stream')=>r.send({
      type:'event',event:{kind:'process.progress',data:{profile_id,operation_id,output_bytes,text:'PRIVATE'}}});
    emit(91000);assert.equal(doc.querySelector('.process-stream'),null);
    r.send(processOutputFixture('4142'));
    const card=doc.querySelector('.process-stream');
    for(const value of [0,2,-1,3.4,'4000',Number.MAX_SAFE_INTEGER+1])emit(value);
    emit(50100,'other');emit(50200,'fixture-profile','wrong');
    assert.equal(card.dataset.outputBytes,undefined);
    emit(42000);emit(42000);emit(41000);
    assert.equal(card.dataset.outputBytes,'42000');
    emit(85000);
    assert.match(card.textContent,/85,000 bytes observed/);
    assert.doesNotMatch(card.textContent,/PRIVATE|42,000/);
    assert.equal(card.querySelector('pre').textContent,'AB');
  }finally{r.dom.window.close();}
});
test('output replay preserves fragmented Unicode and ignores only exact duplicate bytes',()=>{
  const r=renderer(),doc=r.dom.window.document;r.send(processOutputFixture('f09f'));assert.equal(doc.querySelector('.process-stream pre').textContent,'f09f');
  r.send(processOutputFixture('f09f'));r.send(processOutputFixture('8c8d',2));assert.equal(doc.querySelector('.process-stream pre').textContent,'🌍');
  assert.ok(doc.querySelector('.process-stream summary').textContent.includes('4 retained bytes'));
  r.send(processOutputFixture('4142',0));assert.ok(doc.querySelector('.process-stream').textContent.includes('Output sequence incomplete'));assert.equal(doc.querySelector('.process-stream pre').textContent,'🌍');
});
test('gaps, malformed bytes and capture overflow never invent output',()=>{
  const r=renderer(),doc=r.dom.window.document;r.send(processOutputFixture('not hex'));assert.equal(doc.querySelector('.process-stream'),null);
  r.send(processOutputFixture('41',5));assert.equal(doc.querySelector('.process-stream pre').textContent,'');assert.ok(doc.querySelector('.process-stream').textContent.includes('Output sequence incomplete'));
  r.send({type:'reset-run'});for(let i=0;i<16;i++)r.send(processOutputFixture('41'.repeat(4096),i*4096));
  assert.equal(doc.querySelector('.process-stream pre').textContent.length,65536);r.send(processOutputFixture('42',0,'stderr'));assert.ok(doc.querySelector('.process-stream').textContent.includes('Output sequence incomplete'));assert.equal(doc.querySelectorAll('.process-stream pre')[1].textContent,'');
});
test('recorded output survives transcript refresh and clears on run or conversation change',()=>{
  const r=renderer(),doc=r.dom.window.document;r.send(processOutputFixture('4142'));r.send({type:'transcript',preserveLive:true,history:[]});assert.equal(doc.querySelector('.process-stream pre').textContent,'AB');assert.equal(doc.getElementById('empty').hidden,true);
  r.send({type:'reset-run'});assert.equal(doc.querySelector('.process-stream'),null);r.send(processOutputFixture('43'));r.send({type:'history',history:[]});assert.equal(doc.querySelector('.process-stream'),null);assert.equal(doc.getElementById('empty').hidden,false);
  r.send(processOutputFixture('44'));r.send({type:'user',text:'New fixture request'});assert.equal(doc.querySelector('.process-stream'),null);
  r.dom.window.close();
});
test('the sidebar bounds command stream cards and leaves excess output in recorded activity',()=>{
  const r=renderer(),doc=r.dom.window.document;for(let i=0;i<65;i++)r.send(processOutputFixture('41',0,'stdout','fixture-stream-'+i));assert.equal(doc.querySelectorAll('.process-stream').length,64);assert.ok(doc.getElementById('process-stream-limit').textContent.includes('recorded command results'));
  r.send({type:'reset-run'});assert.equal(doc.getElementById('process-stream-limit'),null);
});

test('command review highlights broad CTest filters and preserves exact argv across platforms',()=>{
 const r=renderer(),doc=r.dom.window.document,item=processProposalFixture();
 try{
  for(const [exe,args,notice] of [
    ['/bin/ctest',['-R','one|two'],'extra tests'],
    ['ctest',['-R','^one|two$'],'extra tests'],
    ['ctest',['--tests-regex=one'],'extra tests'],
    ['ctest',['-R=^one$'],''],
    ['C:\\Tools\\CTest.exe',['--tests-regex','^one.*$'],'extra tests'],
    ['ctest',['--tests-regex','^(one_1|two-2)$'],''],
    ['ctest',['-R','^one$'],''],
    ['ctest',['-R','^one$','--rerun-failed'],'saved failure list'],
    ['ctest',['-R','^one$','-R','<script>'],'extra tests'],
    ['ctest',['-R'],'extra tests'],
    ['ctest',['-R','^one$','\u202e\u007f\u2066\u200b','\\u202e','测试'],''],
    ['myctest',['-R','one|two'],'']
  ]){
   const plan={...JSON.parse(item.arguments_json),executable:exe,arguments:args,workdir:'src\u202eX'};
   r.send({type:'operations',operations:[{...item,arguments_json:JSON.stringify(plan)}]});
   const section=doc.querySelector('.process-proposal'),warning=section.querySelector('.warning');
   if(notice)assert.ok(warning?.textContent.includes(notice),args.join(' '));else assert.equal(warning,null);
   assert.deepEqual(JSON.parse(section.querySelector('.process-argv').textContent),[exe,...args]);
   assert.doesNotMatch(section.textContent,/[\u202e\u007f\u2066\u200b]/);
   assert.match(section.textContent,/src\\u202eX/);
   assert.equal(section.querySelector('script'),null);
  }
 }finally{r.dom.window.close();}
});
test('invalid command details disable approval but retain denial',()=>{
 const r=renderer(),doc=r.dom.window.document,item=processProposalFixture();
 try{
  for(const patch of [{workdir:''},{profile_id:''},{executable:''},{arguments:['one\0two']},{arguments:[null]}]){
   const plan={...JSON.parse(item.arguments_json),...patch};
   r.send({type:'operations',operations:[{...item,arguments_json:JSON.stringify(plan)}]});
   const button=text=>[...doc.querySelectorAll('button')].find(b=>b.textContent===text);
   assert.equal(button('Allow command').disabled,true);
   assert.equal(button('Deny').disabled,false);
  }
 }finally{r.dom.window.close();}
});
test('command approval flags a repeated program without changing literal arguments',()=>{
 const r=renderer(),doc=r.dom.window.document,item=processProposalFixture();
 try{
  for(const [exe,first,warn] of [['/work/helper','./helper',true],['C:\\work\\helper.exe','.\\helper.exe',true],
    ['/work/helper','/work/helper',true],['/work/helper','helper',true],['/work/helper','different/helper',false],
    ['/work/helper','',false],['/work/helper','3661',false]]){
   const plan={...JSON.parse(item.arguments_json),executable:exe,arguments:[first,'input']};
   r.send({type:'operations',operations:[{...item,arguments_json:JSON.stringify(plan)}]});
   const section=doc.querySelector('.process-proposal');
   assert.equal(section.textContent.includes('First argument repeats the program name'),warn);
   assert.equal(section.textContent.includes('before approval'),warn);
   assert.deepEqual(JSON.parse(section.querySelector('.process-argv').textContent),[exe,first,'input']);
  }
 }finally{r.dom.window.close();}
});
test('extended foreground build reviews require a POSIX build command and bounded timeout',()=>{
 const r=renderer(),doc=r.dom.window.document,op=processProposalFixture();
 const base={...JSON.parse(op.arguments_json),profile_id:'workspace-command',background:false,persistent:false,
  executable:'/usr/bin/cmake',executable_id:'posix-local-executable-v1:1:2:fixture',arguments:['--build','build'],timeout_ms:1200000};
 try{
  for(const [allowed,changes] of [[true,{}],[true,{executable:'/usr/bin/ninja',arguments:[]}],
   [false,{timeout_ms:1200001}],[false,{arguments:['-E','env']}],[false,{executable:'/usr/bin/ctest'}],
   [false,{executable:'/bin/sh'}],[false,{background:true}],[false,{persistent:true}],
   [false,{executable_id:'other'}],[false,{profile_id:'custom'}]]){
   op.arguments_json=JSON.stringify({...base,...changes});
   r.send({type:'operations',operations:[op]});
   const button=[...doc.querySelectorAll('#operations button')].find(b=>b.textContent==='Allow command');
   assert.equal(button.disabled,!allowed,JSON.stringify(changes));
   if(allowed)assert.ok(doc.querySelector('.process-proposal').textContent.includes('Timeout '+(1200).toLocaleString()+'s'));
  }
 }finally{r.dom.window.close();}
});
test('command review shows the xlang3 library path as text without exposing unrelated environment values',()=>{
 const r=renderer(),doc=r.dom.window.document,op=processProposalFixture(),plan=JSON.parse(op.arguments_json);
 try{
  plan.profile_id='workspace-command';plan.executable='/usr/bin/ctest';
  plan.environment=[{name:'XLANG3_PYTHON_LIB',value:'/SDK folder/<script>bad()</script>\nlib'},{name:'PRIVATE',value:'never display'}];
  op.arguments_json=JSON.stringify(plan);
  r.send({type:'operations',operations:[op]});
  const view=doc.querySelector('.process-proposal');
  assert.ok(view.textContent.includes('XLANG3_PYTHON_LIB=/SDK folder/<script>bad()</script>\\u000alib'));
  assert.doesNotMatch(view.textContent,/never display/);
  assert.equal(view.querySelector('script'),null);
 }finally{r.dom.window.close();}
});
test('command approval reviews literal arguments before sending only a decision ID',()=>{
  const r=renderer(),doc=r.dom.window.document,operation=processProposalFixture();r.send({type:'operations',operations:[operation]});
  const section=doc.querySelector('#operations .operation'),payload=JSON.parse(operation.arguments_json);
  assert.equal(section.querySelector('.process-argv').textContent,JSON.stringify([payload.executable,...payload.arguments],null,2));
  assert.match(section.textContent,/Profile fixture-profile · revision 2/);assert.match(section.textContent,/Directory: src/);assert.match(section.textContent,/Timeout 120s/);assert.match(section.textContent,/65,536 bytes/);
  assert.equal(section.querySelectorAll('script').length,0);
  assert.ok(section.textContent.includes('Executable binding'));assert.ok(section.textContent.includes('opaque-fixture-backend-executable-binding'));
  const allow=[...section.querySelectorAll('button')].find(button=>button.textContent==='Allow command');allow.click();
  assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'decide',id:operation.id,decision:'allow'}));assert.ok([...section.querySelectorAll('button')].every(button=>button.disabled));r.dom.window.close();
});
test('approval displays bound guidance hashes and rejects malformed source metadata',()=>{
  const r=renderer(),doc=r.dom.window.document,operation=processProposalFixture(),plan=JSON.parse(operation.arguments_json);
  const source={path:'src/<script>fixtureAttack()</script>\u001bAGENTS.md',workspace_id:'fixture-root',file_id:'fixture-file',content_sha256:'a'.repeat(64),byte_count:17};
  plan.repository_guidance={version:1,directory:'src',sources:[source]};operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});
  const detail=doc.querySelector('.guidance-binding');assert.ok(detail);assert.ok(detail.textContent.includes(source.content_sha256));assert.ok(detail.textContent.includes('17 bytes'));assert.ok(detail.textContent.includes('\\u001b'));assert.equal(detail.querySelector('script'),null);assert.equal(r.dom.window.fixtureAttack,undefined);
  let allow=[...doc.querySelectorAll('#operations button')].find(x=>x.textContent==='Allow command');assert.equal(allow.disabled,false);assert.ok(detail.textContent.includes('a new approval'));
  for(const bad of [{...source,content_sha256:'not-a-hash'},{...source,byte_count:16385},{...source,file_id:''},null]){plan.repository_guidance.sources=[bad];operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});allow=[...doc.querySelectorAll('#operations button')].find(x=>x.textContent==='Allow command');assert.equal(allow.disabled,true);assert.ok(doc.querySelector('#operations').textContent.includes('binding is malformed'));}
  plan.repository_guidance.sources=[];operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});assert.ok(doc.querySelector('.guidance-binding').textContent.includes('No AGENTS.md sources'));allow=[...doc.querySelectorAll('#operations button')].find(x=>x.textContent==='Allow command');assert.equal(allow.disabled,false);r.dom.window.close();
});

test('file, command and MCP approvals render active skill bindings and fail closed for malformed snapshots',()=>{
  const r=renderer(),doc=r.dom.window.document;
  const skill={id:'Review <script>fixtureAttack()</script>\u001b',path:'.agents/skills/review/SKILL.md',workspace_id:'fixture-root',file_id:'fixture-skill-file',content_sha256:'b'.repeat(64),byte_count:37};
  for(const tool of ['replace_file','create_file','run_process','mcp_tool']){
    const operation=tool==='run_process'?processProposalFixture():{id:'fixture-'+tool,tool,state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,result_json:'{}'};
    const plan=tool==='run_process'?JSON.parse(operation.arguments_json):tool==='mcp_tool'?{server_config_id:'fixture-server',peer_tool:'fixture.write',config_revision:2,arguments_json:'{"body":"fixture"}'}:{path:'file.cpp',before_exists:tool!=='create_file',before_content:tool==='create_file'?'':'old',after_content:'new'};
    const field=tool==='mcp_tool'?'instructions':'repository_guidance',label=tool==='run_process'?'Allow command':tool==='replace_file'?'Allow edit':tool==='create_file'?'Allow creation':'Allow tool';
    const guidance={version:1,directory:'.',sources:[],skills:[skill]};plan[field]=guidance;operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});
    const detail=doc.querySelector('.guidance-binding');assert.ok(detail);assert.match(detail.textContent,/Repository and skill guidance/);assert.ok(detail.textContent.includes(skill.content_sha256));assert.ok(detail.textContent.includes('37 bytes'));assert.ok(detail.textContent.includes('\\u001b'));assert.equal(detail.querySelector('script'),null);assert.equal(r.dom.window.fixtureAttack,undefined);assert.equal([...doc.querySelectorAll('#operations button')].find(button=>button.textContent===label).disabled,false);
    for(const bad of [null,{...skill,id:''},{...skill,id:'x'.repeat(257)},{...skill,workspace_id:'other-root'},{...skill,content_sha256:'invalid'},{...skill,byte_count:16385}]){
      guidance.skills=[bad];operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});const buttons=[...doc.querySelectorAll('#operations button')];assert.equal(buttons.find(button=>button.textContent===label).disabled,true);assert.equal(buttons.find(button=>button.textContent==='Deny').disabled,false);assert.ok(doc.querySelector('#operations').textContent.includes('binding is malformed'));
    }
    for(const skills of [{},Array(9).fill(skill)]){guidance.skills=skills;operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});assert.equal([...doc.querySelectorAll('#operations button')].find(button=>button.textContent===label).disabled,true);}
    guidance.skills=[skill];operation.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[operation]});[...doc.querySelectorAll('#operations button')].find(button=>button.textContent===label).click();assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'decide',id:operation.id,decision:'allow'}));
    r.send({type:'operations',operations:[{...operation,state:'uncertain'}]});assert.ok(![...doc.querySelectorAll('#operations button')].some(button=>button.textContent===label||button.textContent==='Deny'));assert.ok(doc.querySelector('.guidance-binding').textContent.includes(skill.content_sha256));
  }
  r.dom.window.close();
});

test('approval polling preserves inspected nodes, focus and pending decisions while changed bindings replace the card',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const source={id:'fixture-guide',path:'.agents/skills/fixture/SKILL.md',workspace_id:'fixture-root',file_id:'fixture-file',content_sha256:'a'.repeat(64),byte_count:17},guidance={version:1,directory:'.',sources:[],skills:[source]};
  for(const tool of ['create_file','replace_file','run_process','mcp_tool']){
   const item=tool==='run_process'?processProposalFixture():{id:'stable-'+tool,tool,state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,result_json:'{}'};
   const plan=tool==='run_process'?JSON.parse(item.arguments_json):tool==='mcp_tool'?{server_config_id:'fixture-peer',peer_tool:'fixture.write',config_revision:1,arguments_json:'{}'}:{path:'fixture.txt',before_content:'',after_content:'fixture'};
   plan[tool==='mcp_tool'?'instructions':'repository_guidance']=guidance;item.arguments_json=JSON.stringify(plan);
   r.send({type:'operations',operations:[item]});const card=doc.querySelector('#operations .operation'),detail=card.querySelector('.guidance-binding'),allow=[...card.querySelectorAll('button')].find(button=>button.textContent.startsWith('Allow'));
   detail.open=true;allow.focus();const observer=new r.dom.window.MutationObserver(()=>{});observer.observe(doc.getElementById('operations'),{childList:true,subtree:true});
   for(let i=0;i<5;i++)r.send({type:'operations',operations:[JSON.parse(JSON.stringify(item))]});
   assert.equal(observer.takeRecords().length,0,'Unchanged polls must not detach approval controls');assert.equal(doc.querySelector('#operations .operation'),card);assert.equal(detail.open,true);assert.equal(doc.activeElement,allow);
   const sibling={id:'stable-neighbor',tool:'create_file',workspace_id:'fixture-root',state:'cancelled',expires_unix_ms:item.expires_unix_ms,arguments_json:'{"path":"neighbor.txt","after_content":"fixture"}',result_json:'{}'};
   r.send({type:'operations',operations:[item,sibling]});r.send({type:'operations',operations:[item,{...sibling,state:'failed'}]});assert.equal(doc.querySelector('#operations .operation'),card);assert.equal(detail.open,true);assert.equal(doc.activeElement,allow);assert.equal(card.querySelectorAll('.guidance-binding').length,1);
   allow.click();const posted=r.posted.length;assert.equal(allow.disabled,true);r.send({type:'operations',operations:[item,sibling]});assert.equal(allow.disabled,true,'Polling must not reenable an in-flight decision');allow.click();assert.equal(r.posted.length,posted);assert.equal(r.posted.at(-1).id,item.id);
   const field=tool==='mcp_tool'?'instructions':'repository_guidance',changed={...plan,[field]:{...guidance,skills:[{...source,content_sha256:'b'.repeat(64)}]}};r.send({type:'operations',operations:[{...item,arguments_json:JSON.stringify(changed)},sibling]});const replacement=doc.querySelector('#operations .operation');assert.notEqual(replacement,card);assert.equal(card.isConnected,false);assert.ok(replacement.textContent.includes('b'.repeat(64)));
   const now=r.dom.window.Date.now;r.dom.window.Date.now=()=>item.expires_unix_ms+1;try{r.send({type:'operations',operations:[{...item,arguments_json:JSON.stringify(changed)},sibling]});assert.equal(doc.querySelector('#operations .operation'),replacement);assert.ok([...replacement.querySelectorAll('button')].every(button=>button.disabled));}finally{r.dom.window.Date.now=now;}
   observer.disconnect();r.send({type:'operations',operations:[]});assert.equal(doc.querySelectorAll('#operations .operation').length,0);
  }
  const uncertain={id:'stable-inspection',tool:'replace_file',state:'uncertain',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:'{"path":"fixture.txt","before_content":"old","after_content":"new"}',result_json:'{}'};
  r.send({type:'operations',operations:[uncertain]});r.send({type:'edit-inspection',id:uncertain.id,inspection:{match:'different',observed_unix_ms:1,same_file:true,observed:{path:'fixture.txt',size:7,content_sha256:'c'.repeat(64)}}});const inspection=doc.querySelector('.edit-inspection');r.send({type:'operations',operations:[uncertain]});assert.equal(doc.querySelector('.edit-inspection'),inspection);assert.match(inspection.textContent,/Differs from the recorded states/);
 }finally{r.dom.window.close();}
});

test('approval countdown expires without a refresh and rejects clicks between ticks',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick,cleared=false;
  win.Date.now=()=>now;
  win.setInterval=(fn,ms)=>{assert.equal(ms,1000);tick=fn;return 777;};
  win.clearInterval=id=>{if(id===777)cleared=true;};
  const cmd={...processProposalFixture(),expires_unix_ms:now+61500};
  const edit={id:'second',tool:'create_file',state:'awaiting_approval',workspace_id:'fixture-root',
   expires_unix_ms:now+500,arguments_json:'{"path":"hello.py","before_content":"","after_content":"hello"}',result_json:'{}'};
  r.send({type:'operations',operations:[cmd,edit]});
  const timers=doc.querySelectorAll('#operations [role=timer]');
  assert.equal(timers.length,2);assert.match(timers[0].textContent,/1m 02s/);assert.match(timers[1].textContent,/1s/);
  const buttons=[...doc.querySelectorAll('#operations button')],posted=r.posted.length;
  const allow=buttons.find(b=>b.textContent==='Allow command');allow.focus();
  now+=510;buttons.find(b=>b.textContent==='Allow creation').click();
  assert.equal(r.posted.length,posted);tick();
  assert.equal(doc.activeElement,allow);assert.equal(allow.disabled,false);
  assert.match(timers[1].textContent,/expired/i);assert.equal(cleared,false);
  now=cmd.expires_unix_ms;tick();
  assert.equal(allow.disabled,true);assert.equal(cleared,true);
  assert.equal(doc.getElementById('approval-notice').hidden,true);
  assert.match(timers[0].textContent,/expired/i);
 }finally{win.close();}
});

test('malformed or expired command proposals cannot be allowed',()=>{
  const r=renderer(),doc=r.dom.window.document,operation=processProposalFixture();
  r.send({type:'operations',operations:[{...operation,arguments_json:'{"profile_id":"fixture-profile"}'}]});
  let buttons=[...doc.querySelectorAll('#operations button')];assert.ok(buttons.find(button=>button.textContent==='Allow command').disabled);assert.ok(!buttons.find(button=>button.textContent==='Deny').disabled);
  assert.match(doc.querySelector('#operations').textContent,/details are unavailable/);
  for(const binding of [undefined,'',null,'contains\0NUL','x'.repeat(513)]){
    const plan=JSON.parse(operation.arguments_json);plan.executable_id=binding;r.send({type:'operations',operations:[{...operation,arguments_json:JSON.stringify(plan)}]});
    buttons=[...doc.querySelectorAll('#operations button')];assert.ok(buttons.find(button=>button.textContent==='Allow command').disabled);assert.ok(!buttons.find(button=>button.textContent==='Deny').disabled);
  }
  r.send({type:'operations',operations:[{...operation,expires_unix_ms:Date.now()-1000}]});buttons=[...doc.querySelectorAll('#operations button')];assert.ok(buttons.every(button=>button.disabled));r.dom.window.close();
});

test('runner counts stay separate from the actual exit code and omit unknown fields',()=>{
  const r=renderer(),doc=r.dom.window.document,op=processProposalFixture(),result=processOutcomeFixture();
  result.stdout.byte_count=result.stdout.retained_bytes;result.truncated=false;
  const counts={runner:'Vitest',total:3,passed:2,failed:0,skipped:1,todo:0,raw:'PRIVATE'};
  const show=reported_tests=>{
    r.send({type:'operations',operations:[{...op,state:'succeeded',result_json:JSON.stringify(result),reported_tests}]});
    return doc.querySelector('.process-result').textContent;
  };
  try{
    assert.match(show({...counts,runner:'CTest'}),/exit 7.*CTest reported 3 tests · 2 passed · 0 failed · 1 skipped/);
    assert.match(show({...counts,runner:'Rust',total:1,passed:0}),/1 skipped · No pass or fail result/);
    assert.match(show({...counts,runner:'Node',passed:0,todo:2}),/2 todo · No pass or fail result/);
    assert.match(show({...counts,runner:'Rust'}),/exit 7.*Rust reported 3 tests · 2 passed · 0 failed · 1 skipped/);
    assert.match(show({...counts,runner:'Node'}),/exit 7.*Node reported 3 tests · 2 passed · 0 failed/);
    assert.match(show({...counts,runner:'Node',skipped:0,cancelled:1}),/exit 7.*2 passed · 0 failed · 1 cancelled/);
    for(const cancelled of [1,-1,'1',null])
      assert.doesNotMatch(show({...counts,runner:'Node',cancelled}),/reported/);
    assert.match(show(counts),/exit 7.*Vitest reported 3 tests · 2 passed · 0 failed · 1 skipped/);
    assert.doesNotMatch(show(counts),/PRIVATE/);
    for(const bad of [{runner:'PRIVATE'},{total:4},{passed:2.1},{failed:-1},{total:'3'}])
      assert.doesNotMatch(show({...counts,...bad}),/reported|PRIVATE/);
    result.truncated=true;
    assert.doesNotMatch(show(counts),/reported/);
  }finally{r.dom.window.close();}
});

test('command results preserve separate escaped output, hex bytes and actual exit metrics',()=>{
  const r=renderer(),doc=r.dom.window.document,operation=processProposalFixture(),result=processOutcomeFixture();
  r.send({type:'operations',operations:[{...operation,state:'succeeded',result_json:JSON.stringify(result)}]});const view=doc.querySelector('.process-result');
  assert.match(view.textContent,/Exited · exit 7/);assert.match(view.textContent,/PID 123/);assert.match(view.textContent,/1.50s/);
  assert.equal(view.querySelector('.process-stdout').textContent,'<script>fixtureAttack()</script>\\u001b[31m\nfixture stdout');assert.equal(view.querySelector('.process-stderr').textContent,'ff00fe0a');
  assert.match(view.textContent,/stderr · 4 bytes · 4 retained · hex/);assert.match(view.textContent,/capture limit/);assert.match(view.textContent,/not been independently verified/);
  assert.equal(view.querySelectorAll('script').length,0);assert.equal(doc.querySelectorAll('#operations button').length,0);
  r.send({type:'history',history:[{role:'tool',data:{content:JSON.stringify(result),tool_call_id:'fixture-call'}}]});
  assert.ok(doc.querySelector('#history .process-result'));assert.match(doc.querySelector('#history .tool summary').textContent,/Command result/);assert.equal(doc.querySelector('#history .turn-activity').open,false);r.dom.window.close();
});

test('encoded command preview is local, strict and reversible without executing markup',()=>{
 const r=renderer(),doc=r.dom.window.document,result=processOutcomeFixture();
 try{
  const data='d6d0cec41b3c623e';
  result.stderr={encoding:'hex',data,retained_bytes:8,byte_count:8};
  r.send({type:'operations',operations:[{...processProposalFixture(),state:'succeeded',result_json:JSON.stringify(result)}]});
  const before=r.posted.length,view=doc.querySelector('.process-result'),preview=view.querySelector('.process-stderr');
  const select=view.querySelector('select[aria-label="View stderr as"]');
  const choose=value=>{select.value=value;select.dispatchEvent(new r.dom.window.Event('change'));};
  assert.equal(preview.textContent,data);
  choose('gb18030');assert.equal(preview.textContent,'中文\\u001b<b>');assert.equal(preview.childElementCount,0);
  choose('hex');assert.equal(preview.textContent,data);
  assert.equal(r.posted.length,before);
  const invalid=processOutcomeFixture();
  r.send({type:'history',history:[{role:'tool',data:{content:JSON.stringify(invalid),tool_call_id:'fixture-call'}}]});
  const other=doc.querySelector('#history .process-result select');
  other.value='gb18030';other.dispatchEvent(new r.dom.window.Event('change'));
  assert.match(doc.querySelector('#history .process-result').textContent,/Cannot decode/);
  assert.equal(doc.querySelector('#history .process-stderr').textContent,'ff00fe0a');
 }finally{r.dom.window.close();}
});
test('uncertain commands remain blocked and malformed outcomes retain raw evidence',()=>{
  const r=renderer(),doc=r.dom.window.document,operation=processProposalFixture(),result={...processOutcomeFixture(),termination:'cancelled',exit_code:1};
  r.send({type:'operations',operations:[{...operation,state:'uncertain',result_json:JSON.stringify(result)}]});
  assert.match(doc.querySelector('#operations').textContent,/Cancelled · exit 1/);assert.match(doc.querySelector('#operations').textContent,/through this profile are blocked/);assert.match(doc.querySelector('#operations').textContent,/will not retry/);assert.equal(doc.querySelectorAll('#operations button').length,0);
  const malformed={...result,stderr:{encoding:'hex',data:'not valid hex'}};r.send({type:'history',history:[{role:'tool',data:{content:JSON.stringify(malformed)}}]});
  assert.equal(doc.querySelectorAll('#history .process-result').length,0);assert.equal(doc.querySelector('#history pre').textContent,JSON.stringify(malformed));r.dom.window.close();
});

test('a lost persistent server shows the address without claiming liveness or workspace quarantine',()=>{
 const r=renderer(),doc=r.dom.window.document,op=processProposalFixture();
 try{
  const plan={...JSON.parse(op.arguments_json),profile_id:'development-server',background:true,persistent:true,
    timeout_ms:28800000,server_action:'start',server_url:'http://127.0.0.1:5174/'};
  r.send({type:'operations',operations:[{...op,state:'uncertain',arguments_json:JSON.stringify(plan),
    result_json:JSON.stringify({reason:'server_restart'})}]});
  const card=doc.querySelector('#operations .operation');
  assert.match(card.textContent,/127\.0\.0\.1:5174/);
  assert.match(card.textContent,/lost control.*may still be running.*owns the requested port/);
  assert.doesNotMatch(card.textContent,/Use \/server status|through this profile are blocked/);
  assert.equal(card.querySelector('button'),null);
 }finally{r.dom.window.close();}
});

test('command output metrics require exact encoded retained bytes and safe drained counts',()=>{
  const r=renderer(),doc=r.dom.window.document,result=processOutcomeFixture();result.stdout={encoding:'utf-8',data:'🌍\0',byte_count:5,retained_bytes:5};
  r.send({type:'history',history:[{role:'tool',data:{content:JSON.stringify(result)}}]});assert.equal(doc.querySelector('.process-stdout').textContent,'🌍\\u0000');assert.ok(doc.querySelector('.process-result').textContent.includes('5 bytes · 5 retained'));
  for(const patch of [{retained_bytes:3},{byte_count:4},{byte_count:-1},{byte_count:undefined},{retained_bytes:undefined},{byte_count:Number.MAX_SAFE_INTEGER+1}]){
    const malformed={...result,stdout:{...result.stdout,...patch}};r.send({type:'history',history:[{role:'tool',data:{content:JSON.stringify(malformed)}}]});
    assert.equal(doc.querySelector('.process-result'),null);assert.equal(doc.querySelector('#history pre').textContent,JSON.stringify(malformed));
  }
  const malformed={...result,stderr:{...result.stderr,retained_bytes:3}};r.send({type:'history',history:[{role:'tool',data:{content:JSON.stringify(malformed)}}]});assert.equal(doc.querySelector('.process-result'),null);assert.equal(doc.querySelector('#history pre').textContent,JSON.stringify(malformed));r.dom.window.close();
});
test('pending approval remains reachable without streamed activity moving review or granting permission',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const operation={id:'pending-create',run_id:'older-run',tool:'create_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'hello.py',before_content:'',after_content:'print("Hello")\n'}),result_json:'{}'};
  const scroll=doc.getElementById('scroll');let position=400,writes=0;
  Object.defineProperties(scroll,{scrollHeight:{get:()=>500},clientHeight:{get:()=>100},scrollTop:{get:()=>position,set:value=>{writes++;position=value;}}});
  r.send({type:'operations',operations:[operation]});
  const notice=doc.getElementById('approval-notice'),card=doc.querySelector('#operations .operation'),allow=[...card.querySelectorAll('button')].find(b=>b.textContent==='Allow creation');
  assert.equal(notice.closest('main'),null);assert.equal(notice.hidden,false);assert.equal(doc.getElementById('approval-count').textContent,'1 approval awaiting review');assert.match(card.querySelector('h4').textContent,/run older-run/);
  doc.getElementById('events').closest('details').open=true;allow.focus();const initial=r.posted.length;
  for(let seq=1;seq<=30;seq++)r.send({type:'event',event:{kind:'model.tool_delta',seq,data:{arguments:'fixture streamed activity'}}});
  r.send({type:'status',text:'running'});r.send({type:'operations',operations:[{...operation}]});
  assert.equal(writes,0,'Pending review must not be pushed to the end of the activity log');assert.equal(doc.activeElement,allow);assert.equal(doc.querySelector('#operations .operation'),card);assert.equal(r.posted.length,initial);
  let target;card.scrollIntoView=options=>{target={card,options};};doc.getElementById('approval-review').click();assert.equal(target.card,card);assert.equal(target.options.block,'start');assert.equal(r.posted.length,initial,'Review navigation cannot approve or dispatch an operation');assert.equal(allow.disabled,false);
 }finally{r.dom.window.close();}
});

test('approval notice follows current unexpired backend proposals and retires on run or workspace changes',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const item={id:'pending',tool:'create_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:'{"path":"hello.py","before_content":"","after_content":"hello"}',result_json:'{}'};
  const notice=doc.getElementById('approval-notice');assert.equal(notice.hidden,true);
  r.send({type:'operations',operations:[item,{...item,id:'second'},{...item,id:'expired',expires_unix_ms:1},{...item,id:'uncertain',state:'uncertain'}]});assert.equal(doc.getElementById('approval-count').textContent,'2 approvals awaiting review');
  const now=r.dom.window.Date.now;r.dom.window.Date.now=()=>item.expires_unix_ms+1;
  try{const posted=r.posted.length;doc.getElementById('approval-review').click();assert.equal(notice.hidden,true);assert.equal(r.posted.length,posted);}finally{r.dom.window.Date.now=now;}
  for(const type of ['reset-run','workspace-clear']){r.send({type:'operations',operations:[item]});assert.equal(notice.hidden,false);r.send({type});assert.equal(notice.hidden,true);assert.equal(doc.querySelectorAll('#operations button').length,0);}
  r.send({type:'operations',operations:[item]});r.send({type:'operations',operations:[{...item,state:'succeeded'}]});assert.equal(notice.hidden,true);
 }finally{r.dom.window.close();}
});

test('completed tool activity collapses without losing receipts and approvals remain reachable',()=>{
 const r=renderer(),doc=r.dom.window.document,initialMessages=r.posted.length;
 try{
  const operation={id:'activity-file',tool:'create_file',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:'{"path":"new.cpp","before_content":"","after_content":"reviewed source"}',result_json:'{}'};
  const activity=doc.getElementById('operation-activity');
  r.send({type:'status',text:'running'});r.send({type:'operations',operations:[operation]});
  assert.equal(activity.hidden,false);assert.equal(activity.open,false);assert.match(activity.querySelector('summary').textContent,/review needed/);
  activity.open=false;let scrolled=false;doc.querySelector('#operations .operation').scrollIntoView=()=>{scrolled=true;};
  doc.getElementById('approval-review').click();assert.equal(activity.open,true);assert.equal(scrolled,true);
  r.send(processOutputFixture('6f6b'));assert.equal(doc.getElementById('process-streams').closest('#operation-activity'),activity);assert.match(activity.textContent,/ok/);
  const completed={...operation,state:'succeeded'};r.send({type:'operations',operations:[completed]});assert.equal(activity.open,true);
  r.send({type:'status',text:'completed'});assert.equal(activity.open,true);assert.equal(doc.querySelector('#operations .after').textContent,'reviewed source');assert.ok([...doc.querySelectorAll('#operations summary')].some(summary=>summary.textContent==='Outcome'));
  activity.open=true;r.send({type:'operations',operations:[completed]});r.send({type:'status',text:'completed'});assert.equal(activity.open,true,'unchanged polls preserve explicit inspection');
  activity.open=false;r.send({type:'operations',operations:[{...operation,state:'uncertain'}]});assert.equal(activity.open,false);assert.match(doc.getElementById('operations').textContent,/Creation is uncertain/);
  r.send({type:'reset-run'});assert.equal(activity.hidden,true);assert.equal(r.posted.length,initialMessages,'expanding activity never dispatches effects');
 }finally{r.dom.window.close();}
});

test('new-file review distinguishes absence, previews exact content and never retries uncertainty',()=>{
  const r=renderer(),doc=r.dom.window.document;const operation={id:'fixture-create',tool:'create_file',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'new.cpp',parent_id:'fixture-parent',before_exists:false,before_content:'',after_content:'actual proposed source\n'}),result_json:'{}'};
  r.send({type:'operations',operations:[operation]});assert.equal(doc.querySelector('#operations .after').textContent,'actual proposed source\n');assert.match(doc.querySelector('#operations').textContent,/New file/);
  const controls=[...doc.querySelectorAll('#operations button')];controls.find(button=>button.textContent==='Compare changes').click();assert.equal(r.posted.at(-1).type,'review');assert.equal(r.posted.at(-1).id,operation.id);
  controls.find(button=>button.textContent==='Allow creation').click();assert.equal(r.posted.at(-1).type,'decide');assert.equal(r.posted.at(-1).decision,'allow');
  r.send({type:'operations',operations:[{...operation,state:'uncertain'}]});assert.equal(doc.querySelectorAll('#operations button').length,0);assert.match(doc.querySelector('#operations').textContent,/Creation is uncertain/);
  r.send({type:'operations',operations:[{...operation,state:'succeeded'}]});assert.doesNotMatch(doc.querySelector('#operations').textContent,/backend must still verify/);
  assert.deepEqual([...doc.querySelectorAll('#operations button')].map(b=>b.textContent),['Copy After snapshot']);r.dom.window.close();
});

test('external MCP review shows exact tool, resource and prompt targets before approval',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=plan=>{
   r.send({type:'operations',operations:[{id:'peer',tool:'mcp_tool',state:'awaiting_approval',workspace_id:'root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify(plan),result_json:'{}'}]});
   return doc.querySelector('#operations .operation');
  };
  const base={server_config_id:'reports',config_revision:3,arguments_json:'{"id":9007199254740993,"path":"<report>"}'};
  for(const [identity,expected] of [
    [{peer_tool:'write'},'External tool: reports / write'],
    [{kind:'resource',peer_name:'summary',resource_uri:'file:///reports/current'},'External resource: reports / summary'],
    [{kind:'prompt',peer_name:'describe'},'External prompt: reports / describe']
  ]){
   const card=show({...base,...identity}),allow=[...card.querySelectorAll('button')].find(b=>b.textContent==='Allow tool');
   assert.equal(allow.disabled,false);
   const visible=[...card.children].filter(el=>el.tagName!=='DETAILS').map(el=>el.textContent).join('\n');
   for(const text of [expected,'configuration 3',identity.resource_uri,base.arguments_json,'beyond this workspace'].filter(Boolean)){
    assert.ok(visible.includes(text)&&visible.indexOf(text)<visible.indexOf('Allow tool'),text);
   }
   assert.equal(card.querySelector('report'),null);
  }
  for(const invalid of [{peer_tool:''},{peer_tool:'write\u202etxt'},{server_config_id:null},{config_revision:0},{kind:'resource',peer_name:'r'},{kind:'prompt',peer_name:'p'},{kind:'unknown'},...['{','null','[]',42].map(arguments_json=>({arguments_json}))]){
   const card=show({...base,peer_tool:'write',...invalid});
   const button=name=>[...card.querySelectorAll('button')].find(b=>b.textContent===name);
   assert.equal(button('Allow tool').disabled,true,JSON.stringify(invalid));
   assert.equal(button('Deny').disabled,false);
  }
  const card=show({...base,kind:'resource',peer_name:'report'});
  assert.equal([...card.querySelectorAll('button')].find(b=>b.textContent==='Allow tool').disabled,true);
  [...card.querySelectorAll('button')].find(b=>b.textContent==='Deny').click();
  assert.equal(r.posted.at(-1).decision,'deny');
 }finally{r.dom.window.close();}
});

test('external MCP approval names the server and tool and uncertainty never offers replay',()=>{
  const r=renderer(),doc=r.dom.window.document;
  const operation={id:'fixture-mcp',tool:'mcp_tool',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({server_config_id:'<fixture-server>',peer_tool:'fixture.write',config_revision:2,arguments_json:'{"body":"fixture"}'}),result_json:'{}'};
  r.send({type:'operations',operations:[operation]});
  assert.match(doc.querySelector('#operations').textContent,/External tool: <fixture-server> \/ fixture.write/);
  assert.equal(doc.querySelectorAll('#operations fixture-server').length,0);
  const allow=[...doc.querySelectorAll('#operations button')].find(button=>button.textContent==='Allow tool');assert.ok(allow);allow.click();
  assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'decide',id:operation.id,decision:'allow'}));
  r.send({type:'operations',operations:[{...operation,state:'uncertain'}]});
  assert.equal(doc.querySelectorAll('#operations button').length,0);assert.match(doc.querySelector('#operations').textContent,/on this configured server remain blocked/);
  r.send({type:'operations',operations:[{...operation,state:'succeeded'}]});assert.match(doc.querySelector('#operations').textContent,/not independently verified/);r.dom.window.close();
});
test('run detail selector preserves conversation history and blocks submission while another run is active',()=>{
  const r=renderer(),doc=r.dom.window.document;
  r.send({type:'capabilities',execution:true,models:[{id:'fixture-model'}],model:'fixture-model'});
  r.send({type:'history',history:[{role:'assistant',data:{content:'Existing fixture history'}}]});
  r.send({type:'runs',runs:[{id:'older',state:'failed'},{id:'latest',state:'running'}],selected:'older',busy:true});
  r.send({type:'status',text:'failed'});
  r.send({type:'capabilities',execution:true,models:[{id:'fixture-model'}],model:'fixture-model'});
  assert.equal(doc.querySelector('#run-picker').hidden,false);assert.equal(doc.querySelector('#runs').value,'older');assert.equal(doc.querySelector('#send').disabled,true);
  doc.querySelector('#prompt').value='Must not submit while another run is active';doc.querySelector('#prompt').dispatchEvent(new r.dom.window.KeyboardEvent('keydown',{key:'Enter'}));assert.ok(!r.posted.some(message=>message.type==='send'));
  doc.querySelector('#runs').value='latest';doc.querySelector('#runs').dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'select-run',id:'latest'}));
  r.send({type:'event',event:{kind:'model.text',data:{text:'Selected fixture stream'}}});r.send({type:'reset-run'});
  assert.equal(doc.querySelector('#live').childElementCount,0);assert.equal(doc.querySelector('#history .message-body').textContent.trim(),'Existing fixture history');
  r.send({type:'runs',runs:[{id:'older',state:'failed'},{id:'latest',state:'completed'}],selected:'older',busy:false});assert.equal(doc.querySelector('#send').disabled,false);
  r.dom.window.close();
});
test('uncertain edit inspection renders escaped observations and never offers an effect approval',()=>{
  const r=renderer();const operation={id:'fixture-uncertain',tool:'replace_file',state:'uncertain',workspace_id:'fixture-root',expires_unix_ms:Date.now(),arguments_json:'{}',result_json:'{}'};
  r.send({type:'operations',operations:[operation]});
  const doc=r.dom.window.document,buttons=[...doc.querySelectorAll('#operations button')];assert.equal(buttons.length,1);assert.equal(buttons[0].textContent,'Inspect actual file');buttons[0].click();
  assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'inspect-edit',id:operation.id}));
  const inspection={match:'after',same_file:true,observed_unix_ms:Date.now(),observed:{path:'<script>fixtureAttack()</script>',size:3,content_sha256:'b'.repeat(64)}};
  r.send({type:'edit-inspection',id:operation.id,inspection});
  assert.match(doc.querySelector('.edit-inspection').textContent,/Matches recorded after state/);
  assert.match(doc.querySelector('.edit-inspection').textContent,/outcome remains uncertain/);
  assert.match(doc.querySelector('.edit-inspection pre').textContent,/<script>fixtureAttack/);assert.equal(doc.querySelectorAll('#operations script').length,0);
  r.send({type:'operations',operations:[]});r.send({type:'edit-inspection',id:operation.id,inspection});assert.equal(doc.querySelectorAll('.edit-inspection').length,0);r.dom.window.close();
});
test('desktop receipts require matching request, operation and configuration before showing permission state',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const plan={server_config_id:'xmind-desktop',config_revision:1,peer_tool:'desktop_use',arguments_json:'{"action":"status"}'};
  const value={accessibility:false,bound:false,input_enabled:false};
  function show(changes={},data=value){
   const response={id:'call',jsonrpc:'2.0',result:{isError:false,content:[{type:'text',text:JSON.stringify(data)}]}};
   const receipt={operation_id:'op',request_id:'call',acknowledged_by_peer:true,server_config_id:'xmind-desktop',
     config_revision:1,response_json:JSON.stringify(response),...changes};
   r.send({type:'operations',operations:[{id:'op',run_id:'run',tool:'mcp_tool',state:'succeeded',
     arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt),expires_unix_ms:Date.now()+60000}]});
   return doc.querySelector('#operations .operation').textContent;
  }
  assert.match(show(),/Accessibility unavailable · No document bound · Typing disabled/);
  assert.match(show({},{...value,accessibility:true,bound:true}),/Accessibility available · Document bound · Typing disabled/);
  for(const change of [{operation_id:'other'},{request_id:'other'},{config_revision:2},{server_config_id:'other'},{acknowledged_by_peer:false}])
   assert.doesNotMatch(show(change),/Typing disabled/);
  assert.doesNotMatch(show({},{...value,accessibility:'false'}),/Typing disabled/);
  assert.doesNotMatch(show({},{...value,input_enabled:true}),/Typing disabled/);
  plan.arguments_json=JSON.stringify({action:'inspect',document:'Test.txt'});
  assert.match(show({},{available:false,reason:'accessibility_denied'}),/Accessibility unavailable/);
  assert.match(show({},{available:false,reason:'session_unavailable'}),/Desktop session locked or unavailable/);
  assert.doesNotMatch(show({request_id:'other'},{available:false,reason:'session_unavailable'}),/Desktop session locked/);
  assert.match(show({},{application:'TextEdit',document:'Test.txt',empty:true}),/Focused document is empty/);
  assert.match(show({},{application:'Mousepad',document:'Test.txt',empty:true}),/Focused document is empty/);
  assert.doesNotMatch(show({},{application:'Untrusted',document:'Test.txt',empty:true}),/Focused document is empty/);
  assert.doesNotMatch(show({},{application:'TextEdit',document:'other.txt',empty:true}),/Focused document is empty/);
 }finally{r.dom.window.close();}
});
test('desktop approval names the exact check and rejects mixed input proposals',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [args,label,valid] of [
   [{action:'status'},'Check desktop accessibility',true],
   [{action:'inspect',document:'Example file.txt'},'Inspect focused document · Example file.txt',true],
   [{action:'inspect',document:'../outside.txt'},'Desktop check unavailable',false],
   [{action:'status',text:'unexpected'},'Desktop check unavailable',false],
   [{action:'insert'},'Desktop check unavailable',false]]){
   const plan={server_config_id:'xmind-desktop',config_revision:1,peer_tool:'desktop_use',arguments_json:JSON.stringify(args)};
   r.send({type:'operations',operations:[{id:'desktop',run_id:'run',tool:'mcp_tool',state:'awaiting_approval',
    arguments_json:JSON.stringify(plan),result_json:'{}',expires_unix_ms:Date.now()+60000}]});
   const card=doc.querySelector('#operations .operation');
   assert.ok(card.textContent.includes(label));
   assert.equal([...card.querySelectorAll('button')].find(b=>b.textContent==='Allow tool').disabled,!valid);
   assert.equal([...card.querySelectorAll('button')].find(b=>b.textContent==='Deny').disabled,false);
  }
 }finally{r.dom.window.close();}
});
test('unknown MCP outcomes show only a valid xMind request ID for server log lookup',()=>{
 const r=renderer(),doc=r.dom.window.document,id='xmind-'+'ab'.repeat(16)+'-4';
 try{
  for(const request_id of [id,id+' SECRET','SECRET',null,[id],id.replace(/-4$/,'-0')]){
   const operation={id:'lost',run_id:'run',workspace_id:'fixture-root',tool:'mcp_tool',state:'uncertain',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify({reason:'mcp_dispatch_outcome_unknown',request_id})};
   r.send({type:'operations',operations:[operation]});
   assert.equal(doc.querySelector('#operations .mcp-request-id')?.textContent,request_id===id?id:undefined);
   assert.doesNotMatch(doc.querySelector('#operations').textContent,/SECRET|Resolve recorded MCP error/);
  }
 }finally{r.dom.window.close();}
});
test('recorded MCP errors require a review note and acknowledgment while lost or mismatched replies remain blocked',()=>{
 const r=renderer(),doc=r.dom.window.document,receipt={reason:'mcp_peer_reported_tool_error',request_id:'request',response_json:JSON.stringify({jsonrpc:'2.0',id:'request',result:{isError:true,content:[{type:'text',text:'Browser startup failed'}]}})},operation={id:'mcp-review',run_id:'run',workspace_id:'fixture-root',tool:'mcp_tool',state:'uncertain',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify(receipt)};
 try{r.send({type:'operations',operations:[operation]});const button=[...doc.querySelectorAll('#operations button')].find(x=>x.textContent==='Resolve recorded MCP error'),note=doc.querySelector('textarea[aria-label="MCP error review note"]'),ack=doc.querySelector('#operations input[type="checkbox"]');assert.ok(button&&note&&ack);assert.equal(button.disabled,true);note.value='Reviewed browser startup error.';note.dispatchEvent(new r.dom.window.Event('input'));assert.equal(button.disabled,true);ack.checked=true;ack.dispatchEvent(new r.dom.window.Event('change'));assert.equal(button.disabled,false);button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'reconcile-mcp-error',id:operation.id,note:note.value});
  for(const changed of [{...receipt,reason:'mcp_dispatch_outcome_unknown'},{...receipt,response_json:JSON.stringify({jsonrpc:'2.0',id:'wrong',result:{isError:true,content:[]}})}]){r.send({type:'operations',operations:[{...operation,result_json:JSON.stringify(changed)}]});assert.equal(doc.querySelector('textarea[aria-label="MCP error review note"]'),null);}
 }finally{r.dom.window.close();}
});
const timedOutProcess=()=>{
 const result={...processOutcomeFixture(),termination:'timed_out',
  output_artifact:{operation_id:'fixture-command',stdout_bytes:90,stderr_bytes:4,state:'complete'}};
 return {...processProposalFixture(),run_id:'run',state:'uncertain',result_json:JSON.stringify(result)};
};
test('reviewed commands keep the actual termination and a receipt-bound review notice',()=>{
 const r=renderer(),doc=r.dom.window.document,op=timedOutProcess();
 const reconciliation={actor:'PRIVATE',note:'PRIVATE inspection details',acknowledges_possible_side_effects:true,reconciled_unix_ms:1000};
 const show=(patch,state='failed')=>{
  const result={...JSON.parse(op.result_json),reconciliation,...patch};
  r.send({type:'operations',operations:[{...op,state,result_json:JSON.stringify(result)}]});
  return doc.querySelector('#operations .command-reviewed');
 };
 try{
  for(const termination of ['cancelled','timed_out']){
   const notice=show({termination});
   assert.match(notice.textContent,/hold for this command was released/);
   const summary=doc.querySelector('#operation-activity-summary');
   assert.equal(summary.textContent,'Tools and changes · 1 · reviewed');
   assert.equal(summary.getAttribute('aria-label'),summary.textContent);
   assert.doesNotMatch(notice.textContent,/PRIVATE/);
   assert.ok(doc.querySelector('#operations h4').textContent.includes(termination.replace('_',' ')));
  }
  assert.equal(show({},'uncertain'),null);
  assert.match(doc.querySelector('#operation-activity-summary').textContent,/review needed/);
  for(const patch of [{operation_id:'wrong'},{profile_id:'other'},{termination:'exited'},{output_artifact:undefined},
    {reconciliation:{...reconciliation,acknowledges_possible_side_effects:false}},{reconciliation:undefined}]){
   assert.equal(show(patch),null);
   assert.match(doc.querySelector('#operation-activity-summary').textContent,/review needed/);
  }
 }finally{r.dom.window.close();}
});
test('uncertain command stages use bound fixed labels without enabling reconciliation',()=>{
 const r=renderer(),doc=r.dom.window.document,operation=timedOutProcess();
 try{
  const receipt={operation_id:operation.id,profile_id:JSON.parse(operation.arguments_json).profile_id,
   reason:'process_effect_uncertain',failure_stage:'output_capture',message:'PRIVATE'};
  const show=patch=>{
   r.send({type:'operations',operations:[{...operation,result_json:JSON.stringify({...receipt,...patch})}]});
   assert.equal(doc.querySelector('#operations textarea[aria-label="Process reconciliation note"]'),null);
   const labels=[...doc.querySelectorAll('#operations .inspection-note')].map(x=>x.textContent).join(' ');
   assert.match(labels,/remain uncertain/);
   assert.doesNotMatch(labels,/PRIVATE/);
   return labels;
  };
  assert.match(show({}),/output capture stopped/);
  assert.match(show({failure_stage:'supervision'}),/lost contact/);
  assert.match(show({failure_stage:'retirement'}),/processes stopped/);
  for(const patch of [{operation_id:'other'},{profile_id:'wrong'},{reason:'other'},{failure_stage:'PRIVATE'}])
   assert.doesNotMatch(show(patch),/output capture stopped|lost contact|processes stopped/);
 }finally{r.dom.window.close();}
});
test('inspect earlier operation binds a single read-only jump to the same run, workspace and operation',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const runs=selected=>r.send({type:'runs',runs:['first','later'].map(id=>({id,state:'failed'})),selected,busy:false});
 const render=(...operations)=>r.send({type:'operations',operations});
 const source={...processProposalFixture(),id:'blocked',run_id:'later',state:'cancelled',decision_actor:''};
 const target={...processProposalFixture(),id:'held',run_id:'first',state:'uncertain',result_json:'{"reason":"server_restart"}'};
 const record=(patch={})=>({...source,result_json:JSON.stringify({reason:'workspace_effect_uncertain',blocking_run_id:'first',blocking_operation_id:'held',...patch})});
 const button=()=>doc.querySelector('.inspect-blocker');
 try{
  runs('later');
  for(const invalid of [{blocking_operation_id:null},{blocking_operation_id:'blocked'},{blocking_run_id:'other'}]){
   render(record(invalid));assert.equal(button(),null);
  }
  render(record());
  const stale=button();
  render();stale.click();
  assert.equal(r.posted.filter(m=>m.type==='select-run').length,0);
  for(const patch of [{workspace_id:'different'},{state:'awaiting_approval'},{}]){
   runs('later');render(record());const start=r.posted.length;button().click();
   assert.deepEqual(r.posted.slice(start).map(m=>[m.type,m.id]),[['select-run','first']]);
   runs('first');render();render({...target,...patch});
   const section=doc.querySelector('[data-operation-id="held"]');
   assert.equal(doc.activeElement===section,!Object.keys(patch).length);
   assert.ok(!r.posted.some(m=>['decide','reconcile-process','restore-operation','send'].includes(m.type)));
  }
  const back=doc.querySelector('.return-blocked');
  back.click();
  assert.equal(r.posted.at(-1).type,'select-run');
  assert.equal(r.posted.at(-1).id,'later');
  runs('later');render(record());
  assert.equal(doc.activeElement,doc.querySelector('[data-operation-id="blocked"]'));
  assert.equal(doc.querySelector('.return-blocked'),null);
  button().click();
  doc.getElementById('runs').onchange();
  runs('first');render(target);
  assert.notEqual(doc.activeElement,doc.querySelector('[data-operation-id="held"]'));
 }finally{r.dom.window.close();}
});
test('blocked operations explain the missing approval and distinguish ordinary cancellation',()=>{
 const r=renderer(),panel=r.dom.window.document.querySelector('#operations');
 try{
  for(const tool of ['run_process','create_file','replace_file','patch_file','mcp_tool']){
   const item={...processProposalFixture(),tool,state:'cancelled',decision_actor:'',
    result_json:JSON.stringify({reason:'workspace_effect_uncertain',message:'PRIVATE'})};
   const show=patch=>r.send({type:'operations',operations:[{...item,...patch}]});
   show({});
   assert.match(panel.querySelector('h4').textContent,/blocked before approval/);
   const note=panel.querySelector('.blocked-effect').textContent;
   assert.match(note,tool==='run_process'?/command did not run/:tool==='mcp_tool'?/MCP tool was not called/:/file change was not applied/);
   assert.doesNotMatch(note,/PRIVATE/);
   assert.match(panel.textContent,/Controller: Approval not requested/);
   assert.doesNotMatch(panel.textContent,/Awaiting decision/);
   for(const patch of [{decision_actor:'owner'},{result_json:'{}'},{result_json:'bad'},{state:'uncertain'}]){
    show(patch);
    assert.equal(panel.querySelector('.blocked-effect'),null);
    assert.doesNotMatch(panel.textContent,/Awaiting decision/);
   }
   show({state:'awaiting_approval',result_json:'{}'});
   assert.match(panel.textContent,/Controller: Awaiting decision/);
  }
 }finally{r.dom.window.close();}
});
test('restart review binds a distinct stop and output loss decision to a nonpersistent command',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const operation={...timedOutProcess(),result_json:JSON.stringify({reason:'server_restart'})};
  const send=(background,persistent)=>r.send({type:'operations',operations:[{...operation,arguments_json:JSON.stringify({profile_id:'build',background,persistent})}]});
  for(const args of [[true,true],[false,true],[undefined,false],[true,undefined]]){
   send(...args);assert.equal(doc.querySelector('#operations textarea[aria-label="Restart review note"]'),null);
  }
  send(false,false);
  assert.ok(doc.querySelector('#operations textarea[aria-label="Restart review note"]'));
  send(true,false);
  const card=doc.querySelector('#operations .operation'),note=card.querySelector('textarea[aria-label="Restart review note"]');
  const button=[...card.querySelectorAll('button')].find(x=>x.textContent==='Record failed command and release block');
  const ack=card.querySelector('input[type="checkbox"]');
  assert.ok(button.disabled);note.value='Checked processes and workspace.';note.dispatchEvent(new r.dom.window.Event('input'));
  assert.ok(button.disabled);ack.checked=true;ack.dispatchEvent(new r.dom.window.Event('change'));button.click();
  assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'review-lost-process',id:operation.id,note:note.value,checkedStop:true});
  assert.ok(button.disabled);
 }finally{r.dom.window.close();}
});
test('restart without a command receipt explains the missing release control',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const operation={...timedOutProcess(),result_json:JSON.stringify({reason:'server_restart'})};
  r.send({type:'operations',operations:[operation]});
  assert.match(doc.querySelector('.command-restart').textContent,/restarted.*processes stopped.*workspace changes.*verified stop and complete output/);
  assert.equal(doc.querySelector('#operations textarea[aria-label="Process reconciliation note"]'),null);
  r.send({type:'operations',operations:[timedOutProcess()]});
  assert.equal(doc.querySelector('.command-restart'),null);
 }finally{r.dom.window.close();}
});
test('uncertain process review cannot release quarantine with mismatched or incomplete evidence',()=>{
 const r=renderer(),doc=r.dom.window.document,operation=timedOutProcess(),receipt=JSON.parse(operation.result_json);
 try{
  for(const patch of [{operation_id:'other'},{profile_id:'other'},{process_tree_retired:false},
    {output_artifact:{...receipt.output_artifact,operation_id:'other'}},
    {output_artifact:{...receipt.output_artifact,stdout_bytes:91}},
    {output_artifact:{...receipt.output_artifact,state:'incomplete'}}]){
   r.send({type:'operations',operations:[{...operation,result_json:JSON.stringify({...receipt,...patch})}]});
   assert.equal(doc.querySelector('#operations textarea[aria-label="Process reconciliation note"]'),null);
   assert.match(doc.querySelector('#operations').textContent,/remain uncertain/);
  }
  assert.ok(!r.posted.some(event=>event.type==='reconcile-process'));
 }finally{r.dom.window.close();}
});
test('retired uncertain processes require an explicit side-effect acknowledgment and UTF-8 bounded audit note before reconciliation',()=>{
 const r=renderer(),doc=r.dom.window.document,operation=timedOutProcess();
 try{r.send({type:'operations',operations:[operation]});const card=doc.querySelector('#operations .operation'),button=[...card.querySelectorAll('button')].find(item=>item.textContent==='Acknowledge and release workspace quarantine'),note=card.querySelector('textarea[aria-label="Process reconciliation note"]'),ack=card.querySelector('input[type="checkbox"]');assert.ok(button&&note&&ack);assert.equal(button.disabled,true);note.value='Inspected workspace and output.';note.dispatchEvent(new r.dom.window.Event('input'));assert.equal(button.disabled,true);ack.checked=true;ack.dispatchEvent(new r.dom.window.Event('change'));assert.equal(button.disabled,false);
  for(const value of ['é'.repeat(513),'short','Audit note with\nnewline']){note.value=value;note.dispatchEvent(new r.dom.window.Event('input'));assert.equal(button.disabled,true,'Invalid audit note must disable submission');}
  for(const value of ['é'.repeat(512),'已检查工作区及输出']){note.value=value;note.dispatchEvent(new r.dom.window.Event('input'));assert.equal(button.disabled,false,'Valid UTF-8 note must be accepted');}
  button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'reconcile-process',id:operation.id,note:'已检查工作区及输出'});
 }finally{r.dom.window.close();}
});
test('acknowledged A2A operations expose cancellation only after an active peer state and render its acknowledgement',()=>{
 const r=renderer(),doc=r.dom.window.document,operation={id:'a2a-operation',run_id:'run',workspace_id:'fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})};try{r.send({type:'operations',operations:[operation]});assert.equal(doc.querySelector('#operations button.a2a-cancel'),null);const inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'};r.send({type:'a2a-task-inspection',id:operation.id,inspection});const cancel=doc.querySelector('#operations button.a2a-cancel');assert.equal(cancel.textContent,'Cancel remote task');cancel.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'cancel-a2a-task',id:operation.id});const cancellation={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_CANCELED'}},cancel_state:'acknowledged',requested_unix_ms:Date.now()};r.send({type:'a2a-task-cancellation',id:operation.id,cancellation});assert.match(doc.querySelector('#operations .operation').textContent,/Remote cancellation acknowledged/);assert.equal(doc.querySelector('#operations button.a2a-cancel'),null);assert.equal(doc.querySelectorAll('#operations script').length,0);const reload=renderer();reload.send({type:'operations',operations:[operation]});reload.send({type:'a2a-task-inspection',id:operation.id,inspection:{...inspection,cancel_state:'outcome_unknown'}});assert.match(reload.dom.window.document.querySelector('#operations .operation').textContent,/will not send it again/);assert.equal(reload.dom.window.document.querySelector('#operations button.a2a-cancel'),null);reload.dom.window.close();}finally{r.dom.window.close();}
});
test('remote A2A artifacts are an explicit read-only fetch and render as escaped task data',()=>{
 const r=renderer(),doc=r.dom.window.document,operation={id:'a2a-artifacts-operation',run_id:'run',workspace_id:'fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})};try{r.send({type:'operations',operations:[operation]});const buttons=[...doc.querySelectorAll('#operations button.a2a-inspect')];assert.deepEqual(buttons.map(button=>button.textContent),['Refresh remote task','Fetch remote artifacts']);buttons[1].click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'inspect-a2a-task',id:operation.id,includeArtifacts:true});const inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',artifacts:[{parts:[{text:'<script>fixtureAttack()</script>'}]}]},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'};r.send({type:'a2a-task-inspection',id:operation.id,inspection});const snapshot=doc.querySelector('.a2a-task-inspection pre');assert.match(snapshot.textContent,/<script>fixtureAttack/);assert.equal(doc.querySelectorAll('#operations script').length,0);}finally{r.dom.window.close();}
});
test('uncertain A2A sends with an observed task ID expose inspection and explicit stream resubscription',()=>{
 const r=renderer(),doc=r.dom.window.document,operation={id:'a2a-uncertain-operation',run_id:'run',workspace_id:'fixture-root',tool:'a2a_delegate',state:'uncertain',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify({reason:'a2a_dispatch_outcome_unknown',agent_id:'research.peer',task_id:'remote-task',context_id:'remote-context'})};try{r.send({type:'operations',operations:[operation]});const card=doc.querySelector('#operations .operation');assert.match(card.textContent,/final acknowledgement is unknown/);assert.equal(card.querySelector('button.a2a-inspect').textContent,'Inspect known remote task');assert.equal(card.querySelector('button.a2a-cancel'),null);assert.equal(card.querySelector('button.a2a-follow-up'),null);const reconnect=card.querySelector('button.a2a-resubscribe');assert.equal(reconnect.textContent,'Resume remote task stream');reconnect.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'resubscribe-a2a-task',id:operation.id});const subscription={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',subscription_id:'sub-1',subscription_state:'closed',events:[{statusUpdate:{taskId:'remote-task',final:true}}]};r.send({type:'a2a-task-resubscription',id:operation.id,subscription});const resumedCard=doc.querySelector('#operations .operation');assert.match(resumedCard.textContent,/Resubscribed remote events · 1/);assert.match(resumedCard.textContent,/do not replay the delegation/);const inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'};r.send({type:'a2a-task-inspection',id:operation.id,inspection});assert.match(doc.querySelector('#operations .operation').textContent,/original send remains uncertain/);}finally{r.dom.window.close();}
});
test('A2A input-required tasks expose a sequenced reply form and quarantine uncertain follow-ups',()=>{
 const r=renderer(),doc=r.dom.window.document,operation={id:'a2a-follow-operation',run_id:'run',workspace_id:'fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})};try{r.send({type:'operations',operations:[operation]});const inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_INPUT_REQUIRED'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted',follow_up_sequence:0,follow_up_state:'none'};r.send({type:'a2a-task-inspection',id:operation.id,inspection});const input=doc.querySelector('#operations textarea.a2a-follow-up-input'),send=doc.querySelector('#operations button.a2a-follow-up');assert.ok(input&&send);input.value='Please provide the missing detail';send.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'follow-up-a2a-task',id:operation.id,sequence:1,message:'Please provide the missing detail'});const uncertain={...inspection,follow_up_state:'outcome_unknown'};r.send({type:'a2a-task-inspection',id:operation.id,inspection:uncertain});assert.equal(doc.querySelector('#operations button.a2a-follow-up'),null);assert.match(doc.querySelector('#operations').textContent,/will not replay it/);}finally{r.dom.window.close();}
});
test('streamed A2A task events show peer, state, task and sequence in selected run activity',()=>{
 const r=renderer(),events=r.dom.window.document.getElementById('events');try{r.send({type:'event',event:{seq:7,run_id:'run',kind:'a2a.task_event',data:{activity_id:'run:turn:0',call_id:'tool-call',name:'a2a_delegate_peer',data:{operation_id:'a2a-operation',agent_id:'research.peer',event_sequence:2,event:{statusUpdate:{taskId:'remote-task',status:{state:'TASK_STATE_WORKING'}}}}}}});assert.match(events.textContent,/A2A task update · research\.peer · TASK_STATE_WORKING · remote-task · event 2/);assert.match(events.textContent,/"operation_id":"a2a-operation"/);assert.equal(events.querySelector('script'),null);}finally{r.dom.window.close();}
});
test('authority history replay is explained in selected run activity',()=>{
 const r=renderer(),events=r.dom.window.document.getElementById('events');try{r.send({type:'event',event:{seq:7,run_id:'run',kind:'context.history_reprojected',data:{reason:'authority_changed',groups:2,messages:2}}});assert.match(events.textContent,/Conversation context refreshed for the current backend\. Recorded history is preserved\./);assert.equal(events.querySelector('script'),null);}finally{r.dom.window.close();}
});
test('model history projection explains the selected model without inventing response metrics',()=>{
 const r=renderer(),events=r.dom.window.document.getElementById('events');try{r.send({type:'event',event:{seq:8,run_id:'run',kind:'context.history_reprojected',data:{reason:'model_changed',groups:2,messages:2}}});assert.match(events.textContent,/Conversation context refreshed for the selected model\. Recorded history is preserved\./);assert.doesNotMatch(events.textContent,/input_tokens|output_tokens/);}finally{r.dom.window.close();}
});
test('provider history projection reports a context update without inventing a model response',()=>{
 const r=renderer(),events=r.dom.window.document.getElementById('events');try{r.send({type:'event',event:{seq:9,run_id:'run',kind:'context.history_reprojected',data:{reason:'provider_changed',groups:2,messages:2}}});assert.match(events.textContent,/Conversation context refreshed for the selected provider\. Recorded history is preserved\./);assert.doesNotMatch(events.textContent,/input_tokens|output_tokens/);}finally{r.dom.window.close();}
});
test('run activity skips streamed token deltas and remains bounded for long tool sessions',()=>{
 const r=renderer(),events=r.dom.window.document.getElementById('events');try{
  r.send({type:'event',event:{seq:1,run_id:'run',kind:'run.running',data:{}}});
  for(let i=0;i<250;i++)for(const kind of ['model.reasoning','model.text','model.tool_delta','process.output'])r.send({type:'event',event:{seq:i+2,run_id:'run',kind,data:{text:'large streamed token fixture'}}});
  assert.match(events.textContent,/"kind":"run\.running"/);assert.doesNotMatch(events.textContent,/large streamed token fixture/);
  for(let i=0;i<300;i++)r.send({type:'event',event:{seq:1002+i,run_id:'run',kind:'tool.completed',data:{name:'fixture_tool',index:i}}});
  const lines=events.textContent.trim().split('\n');assert.ok(lines.length<=240);assert.doesNotMatch(events.textContent,/"seq":1002/);assert.match(events.textContent,/"seq":1301/);
 }finally{r.dom.window.close();}
});
test('graph event activity skips streamed deltas and shares the bounded run log',()=>{
 const r=renderer(),events=r.dom.window.document.getElementById('events');try{
  for(let i=0;i<250;i++)r.send({type:'graph-event',node_id:'fixture-node',event:{seq:i+1,run_id:'run',kind:'model.text',data:{text:'large graph token fixture'}}});
  for(let i=0;i<300;i++)r.send({type:'graph-event',node_id:'fixture-node',event:{seq:1001+i,run_id:'run',kind:'tool.completed',data:{name:'fixture_tool',index:i}}});
  const lines=events.textContent.trim().split('\n');assert.ok(lines.length<=240);assert.doesNotMatch(events.textContent,/large graph token fixture/);assert.doesNotMatch(events.textContent,/"seq":1001/);assert.match(events.textContent,/"seq":1300/);
 }finally{r.dom.window.close();}
});
test('durable response profile badges use recorded identities and reject malformed metadata',()=>{
  const r=renderer(),context={profile_id:'saved-profile',profile_revision:2,route_id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',model_id:'fixture-claude'};
  const show=value=>r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic renderer response',provider_context:value}}]});show(context);
  const doc=r.dom.window.document;assert.equal(doc.querySelector('.provider-context').textContent,'Claude · Msgs');assert.match(doc.querySelector('.provider-context').title,/saved-profile\nProfile version: 2/);assert.match(doc.querySelector('.metrics').textContent,/In —Out —Tok —/);
  for(const bad of [{...context,api_key:'synthetic-private-key'},{...context,profile_revision:0},{...context,profile_id:'<img onerror=fixtureAttack()>'},{...context,wire:'unknown'}]){show(bad);assert.equal(doc.querySelector('.provider-context'),null);assert.ok(!doc.body.textContent.includes('synthetic-private-key'));}
  show(undefined);assert.equal(doc.querySelector('.provider-context'),null,'Old history cannot invent a current profile');r.dom.window.close();
});
test('history renders Markdown/code, copies plain code and shows exact provider usage',()=>{
  const r=renderer();r.send({type:'history',history:[{role:'assistant',data:{content:'## Fixture heading\n\n**Fixture bold**\n\n```js\nx < y\n```',model:'synthetic-renderer-fixture',usage:{prompt_tokens:12,completion_tokens:6,total_tokens:18},elapsed_ms:1500}}]});
  const doc=r.dom.window.document;assert.equal(doc.querySelector('.markdown h2').textContent,'Fixture heading');assert.equal(doc.querySelector('.markdown strong').textContent,'Fixture bold');
  assert.match(doc.querySelector('.metrics').textContent,/In 12Out 6Tok 18/);assert.match(doc.querySelector('.metrics').textContent,/1.50s/);
  doc.querySelector('.copy-code').click();assert.equal(r.posted.at(-1).type,'copy');assert.equal(r.posted.at(-1).text,'x < y\n');r.dom.window.close();
});
test('history paging control requests an older page and updates after transcript prepend',()=>{
 const r=renderer(),doc=r.dom.window.document,button=doc.getElementById('history-older'),scroll=doc.getElementById('scroll');let scrollTop=0;Object.defineProperty(scroll,'scrollHeight',{get:()=>200+doc.querySelectorAll('#history .message').length*100});Object.defineProperty(scroll,'clientHeight',{value:200});Object.defineProperty(scroll,'scrollTop',{get:()=>scrollTop,set:value=>scrollTop=value});try{
  r.send({type:'history',history:[3,4].map(seq=>({id:`msg_${seq}`,role:'user',data:{content:`Message ${seq}`}})),historyHasMore:true});assert.equal(button.hidden,false);button.click();assert.equal(button.disabled,true);assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'history-older'});
  r.send({type:'history-older-failed'});assert.equal(button.disabled,false);assert.equal(button.textContent,'Retry loading older messages');
  button.click();assert.equal(button.disabled,true);assert.equal(r.posted.at(-1).type,'history-older');
  scroll.scrollTop=50;r.send({type:'transcript',history:[1,2,3,4].map(seq=>({id:`msg_${seq}`,role:'user',data:{content:`Message ${seq}`}})),historyHasMore:false,preserveOlder:true,preserveLive:true});assert.equal(button.hidden,true);assert.equal(button.disabled,false);assert.equal(scroll.scrollTop,250,'The same visible transcript item stays at the same viewport position');assert.deepEqual([...doc.querySelectorAll('#history .message-body')].map(item=>item.textContent.trim()),['Message 1','Message 2','Message 3','Message 4']);
 }finally{r.dom.window.close();}
});
test('user prompts preserve literal paths, shell syntax and whitespace through history and transcript',()=>{
  const r=renderer(),doc=r.dom.window.document;
  try{
    const content='Run packages/reactivity/__tests__/gc.spec.ts and C:\\project\\__init__.py\n  # check **/*.ts && echo <file>\n<img src=x onerror=bad()>';
    const history=[{id:'prompt',role:'user',data:{content}},{id:'answer',role:'assistant',data:{content:'**Result**'}}];
    for(const type of ['history','transcript']){
      r.send({type,history});
      const body=doc.querySelector('#history .user .message-body');
      assert.equal(body.textContent,content);
      assert.equal(body.childElementCount,0);
      assert.equal(doc.querySelector('#history .assistant .message-body strong').textContent,'Result');
    }
  }finally{r.dom.window.close();}
});
test('streaming and saved answers keep double underscores in bare paths',()=>{
  const r=renderer({batchFrames:true}),doc=r.dom.window.document;
  try{
    const paths='packages/shared/__tests__/normalizeProp.spec.ts and C:\\src\\__init__.py and __mocks__/index.js';
    const content='__Result__ '+paths+' and `__tests__`';
    for(const text of [content.slice(0,28),content.slice(28)])r.send({type:'event',event:{kind:'model.text',data:{text}}});
    r.paint();
    function check(selector){
      const body=doc.querySelector(selector+' .message-body');
      assert.equal(body.textContent.trim(),'Result '+paths+' and __tests__');
      assert.equal(body.querySelector('strong').textContent,'Result');
      assert.equal(body.querySelector('code').textContent,'__tests__');
    }
    check('#live');
    r.send({type:'history',history:[{role:'assistant',data:{content}}]});
    check('#history');
  }finally{r.dom.window.close();}
});
test('streaming and restored Markdown distinguish package versions from email addresses',()=>{
  const r=renderer({batchFrames:true}),doc=r.dom.window.document;
  try{
    const content='**tool@12.21.0** @scope/pkg@2.4.1-rc.3 and dev@example.org [contact](mailto:dev@example.org)';
    for(const text of [content.slice(0,10),content.slice(10)]){
      r.send({type:'event',event:{kind:'model.text',data:{text}}});r.paint();
    }
    function check(selector){
      const body=doc.querySelector(selector+' .message-body');
      assert.equal(body.querySelector('strong').textContent,'tool@12.21.0');
      assert.ok(body.textContent.includes('@scope/pkg@2.4.1-rc.3'));
      assert.deepEqual([...body.querySelectorAll('a')].map(a=>a.getAttribute('href')),
        ['mailto:dev@example.org','mailto:dev@example.org']);
    }
    check('#live');
    r.send({type:'history',history:[{role:'assistant',data:{content}}]});
    check('#history');
  }finally{r.dom.window.close();}
});
test('streaming and restored Markdown preserve generic types and inert HTML source',()=>{
  const r=renderer({batchFrames:true}),doc=r.dom.window.document;
  try{
    const source='const identity = <T extends unknown>(x: T): T => x';
    const content='**Example** '+source+' and Array<Item> <img src=x onerror=bad()>';
    for(const text of [content.slice(0,30),content.slice(30)])r.send({type:'event',event:{kind:'model.text',data:{text}}});
    r.paint();
    function check(selector){
      const body=doc.querySelector(selector+' .message-body');
      assert.equal(body.querySelector('strong').textContent,'Example');
      assert.ok(body.textContent.includes(source+' and Array<Item> <img src=x onerror=bad()>'));
      assert.equal(body.querySelector('img,t,item'),null);
    }
    check('#live');
    r.send({type:'history',history:[{role:'assistant',data:{content}}]});
    check('#history');
  }finally{r.dom.window.close();}
});
test('unknown historical usage stays unavailable and malicious Markdown is sanitized',()=>{
  const r=renderer();r.send({type:'history',history:[{role:'assistant',data:{content:'<script>fixtureAttack()</script><img src="https://fixture.invalid" onerror="fixtureAttack()"><iframe src="https://fixture.invalid"></iframe>[fixture](javascript:fixtureAttack())'}}]});
  const card=r.dom.window.document.querySelector('.message');assert.equal(card.querySelectorAll('script,iframe,[onerror]').length,0);assert.equal(card.querySelectorAll('a[href^="javascript:"]').length,0);
  assert.equal(card.querySelector('.metrics').textContent,'In —Out —Tok —');r.dom.window.close();
});
test('editor context appends to an existing question as plain draft text without submitting',()=>{
 const r=renderer(),doc=r.dom.window.document;try{r.send({type:'workspace',root:'D:\\Repo',roots:[]});doc.getElementById('prompt').value='Explain this code';r.send({type:'append-context',root:'D:\\Repo',text:'Synthetic editor context <script>fixtureAttack()</script>'});assert.equal(doc.getElementById('prompt').value,'Explain this code\n\nSynthetic editor context <script>fixtureAttack()</script>');assert.equal(doc.querySelectorAll('#prompt script').length,0);assert.equal(doc.activeElement,doc.getElementById('prompt'));assert.ok(!r.posted.some(m=>m.type==='send'));}finally{r.dom.window.close();}
});
test('foreign workspace, cleared root, invalid and oversized editor context cannot replace the draft',()=>{
 const r=renderer(),doc=r.dom.window.document;try{r.send({type:'workspace',root:'D:\\Repo',roots:[]});doc.getElementById('prompt').value='Preserve my draft';for(const message of [{root:'D:\\Elsewhere',text:'Foreign'},{root:'D:\\Repo',text:42},{root:'D:\\Repo',text:'x'.repeat(49153)}]){r.send({type:'append-context',...message});assert.equal(doc.getElementById('prompt').value,'Preserve my draft');}r.send({type:'workspace-clear'});r.send({type:'append-context',root:'D:\\Repo',text:'Late'});assert.equal(doc.getElementById('prompt').value,'');r.send({type:'workspace',root:'D:\\Repo',roots:[]});const large='x'.repeat(262140);doc.getElementById('prompt').value=large;r.send({type:'append-context',root:'D:\\Repo',text:'More context'});assert.equal(doc.getElementById('prompt').value,large);assert.match(doc.getElementById('status').textContent,/draft is too large/);}finally{r.dom.window.close();}
});
test('file creation approval discloses parent directory effects as escaped paths',()=>{
 const r=renderer(),doc=r.dom.window.document;
 r.send({type:'operations',operations:[{id:'nested-create',tool:'create_file',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'src/deep/file.ts',before_content:'',after_content:'new file',create_directories:['src','src/<script>fixtureAttack()</script>']}),result_json:'{}'}]});
 assert.match(doc.getElementById('operations').textContent,/also creates these missing parent folders/);assert.deepEqual([...doc.querySelectorAll('#operations li')].map(e=>e.textContent),['src','src/<script>fixtureAttack()</script>']);assert.equal(doc.querySelectorAll('#operations script').length,0);assert.ok([...doc.querySelectorAll('#operations button')].some(e=>e.textContent==='Allow creation'));r.dom.window.close();
});
test('provider failure codes render actionable messages and exact failed-response usage',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const messages={responses_server_error:/provider reported a server error/,responses_output_token_limit:/reached its output token limit/,responses_content_filter:/content filter/,responses_rate_limit:/reported a rate limit/,anthropic_overloaded_error:/Claude API is temporarily overloaded/,anthropic_rate_limit_error:/Claude API reported a rate limit/,anthropic_server_error:/Claude API reported a server error/,anthropic_stream_error:/Claude stream ended with an error/};
 for(const [code,expected] of Object.entries(messages)){
  r.send({type:'reset-run'});r.send({type:'event',event:{kind:'model.usage',data:{prompt_tokens:17,completion_tokens:8,total_tokens:25}}});r.send({type:'event',event:{kind:'run.failed',data:{reason:'model_protocol_error',protocol_error_code:code,private:'DO_NOT_ECHO'}}});
  assert.match(doc.getElementById('run-failure').textContent,expected);assert.ok(doc.getElementById('run-failure').textContent.includes(code));assert.match(doc.querySelector('#live .metrics').textContent,/In 17Out 8Tok 25/);assert.ok(!doc.getElementById('run-failure').textContent.includes('DO_NOT_ECHO'));
 }
 r.dom.window.close();
});
test('live token badges use model usage events and reset when the persisted transcript arrives',()=>{
  const r=renderer();r.send({type:'event',event:{kind:'model.text',data:{text:'Synthetic renderer fixture'}}});r.send({type:'event',event:{kind:'model.usage',data:{prompt_tokens:8,completion_tokens:0,total_tokens:8}}});
  assert.equal(r.dom.window.document.querySelector('#live .metrics').textContent,'In 8Out 0Tok 8');
  r.send({type:'transcript',history:[{role:'assistant',data:{content:'Synthetic renderer fixture',usage:{prompt_tokens:8,completion_tokens:0,total_tokens:8}}}]});
  assert.equal(r.dom.window.document.querySelector('#live').childElementCount,0);assert.equal(r.dom.window.document.querySelectorAll('#history .message').length,1);r.dom.window.close();
});
test('tool-turn checkpoint starts a new live response and history refresh preserves its received prefix',()=>{
  const r=renderer();r.send({type:'event',event:{kind:'model.text',data:{text:'First fixture response'}}});r.send({type:'event',event:{kind:'conversation.tool_turn',data:{}}});
  r.send({type:'event',event:{kind:'model.text',data:{text:'Second fixture prefix'}}});r.send({type:'transcript',preserveLive:true,history:[{role:'assistant',data:{content:'First fixture response'}}]});
  assert.equal(r.dom.window.document.querySelector('#live .message-body').textContent.trim(),'Second fixture prefix');assert.equal(r.dom.window.document.querySelectorAll('#history .message').length,1);r.dom.window.close();
});
test('bottom model selector exposes only backend-advertised IDs and sends the selected ID',()=>{
  const r=renderer();r.send({type:'capabilities',execution:true,model:'synthetic-catalogue-a',models:[{id:'synthetic-catalogue-a'},{id:'synthetic-catalogue-b'}]});
  const selector=r.dom.window.document.querySelector('footer #model');assert.ok(selector);assert.equal(selector.disabled,false);assert.deepEqual([...selector.options].map(option=>option.value),['','synthetic-catalogue-a','synthetic-catalogue-b']);
  selector.value='synthetic-catalogue-b';selector.dispatchEvent(new r.dom.window.Event('change'));assert.equal(r.posted.at(-1).type,'model');assert.equal(r.posted.at(-1).id,'synthetic-catalogue-b');r.dom.window.close();
});
test('provider cache/reasoning counts and backend first-token time render without derived estimates',()=>{
  const r=renderer();r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic metrics fixture',usage:{prompt_tokens:12,completion_tokens:6,total_tokens:18,prompt_tokens_details:{cached_tokens:4},completion_tokens_details:{reasoning_tokens:2}},first_token_ms:200,elapsed_ms:1250}}]});
  const metrics=r.dom.window.document.querySelector('.metrics'),text=metrics.textContent;assert.match(text,/Cache 4/);assert.match(text,/Reason 2/);assert.match(text,/TTFT 0.20s/);assert.match(text,/Time 1.25s/);assert.equal(metrics.querySelector('[aria-label="Time to first token: 0.20s"] svg'),null);assert.ok(metrics.querySelector('[aria-label="Cached input tokens: 4"] svg'));assert.equal(r.dom.window.document.querySelector('#history .assistant>h4'),null);r.dom.window.close();
});
test('Claude usage events and persisted metadata keep uncached input, cache writes and reads distinct',()=>{
  const r=renderer(),doc=r.dom.window.document,usage={input_tokens:2,output_tokens:5,cache_creation_input_tokens:13,cache_read_input_tokens:21,prompt_tokens:2,completion_tokens:5,input_tokens_scope:'uncached',prompt_tokens_details:{cached_tokens:21}};
  try{
    r.send({type:'event',event:{kind:'model.text',data:{text:'Synthetic Claude metrics fixture'}}});r.send({type:'event',event:{kind:'model.usage',data:usage}});
    const live=doc.querySelector('#live .metrics');assert.deepEqual([...live.children].map(el=>el.textContent),['In* 2','Out 5','Tok —','CW 13','Cache 21']);assert.match(live.title,/excludes cache writes and reads/);
    const context={profile_id:'fixture-claude',profile_revision:2,route_id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',model_id:'fixture-recorded-claude'};
    r.send({type:'transcript',history:[{role:'assistant',data:{content:'Synthetic Claude metrics fixture',usage,model:context.model_id,provider_context:context,first_token_ms:125,elapsed_ms:1100}}]});
    assert.equal(doc.getElementById('live').childElementCount,0);const recorded=doc.querySelector('#history .metrics');assert.deepEqual([...recorded.children].map(el=>el.textContent),['In* 2','Out 5','Tok —','CW 13','Cache 21','fixture-recorded-claude','Claude · Msgs','TTFT 0.13s','Time 1.10s']);assert.ok(!recorded.textContent.includes('Tok 41'),'Cache accounting must not invent a total');assert.match(recorded.querySelector('.provider-context').title,/fixture-claude\nProfile version: 2/);
  }finally{r.dom.window.close();}
});
test('zero Claude counters remain visible while absent input and output stay unavailable',()=>{
  const r=renderer(),doc=r.dom.window.document;try{
    r.send({type:'event',event:{kind:'model.usage',data:{prompt_tokens:0,completion_tokens:0,input_tokens_scope:'uncached',cache_creation_input_tokens:0,prompt_tokens_details:{cached_tokens:0}}}});
    assert.deepEqual([...doc.querySelector('#live .metrics').children].map(el=>el.textContent),['In* 0','Out 0','Tok —','CW 0','Cache 0']);
    r.send({type:'transcript',history:[{role:'assistant',data:{content:'Synthetic absent input/output fixture',usage:{cache_creation_input_tokens:0,cache_read_input_tokens:0,prompt_tokens_details:{cached_tokens:0}}}}]});
    assert.deepEqual([...doc.querySelector('#history .metrics').children].map(el=>el.textContent),['In —','Out —','Tok —','CW 0','Cache 0']);
    r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic raw-only fixture',usage:{input_tokens:9,output_tokens:4,cache_read_input_tokens:8,input_tokens_scope:'uncached'}}}]});
    assert.deepEqual([...doc.querySelector('#history .metrics').children].map(el=>el.textContent),['In* —','Out —','Tok —'],'The view consumes normalized counters without computing or translating missing ones');
  }finally{r.dom.window.close();}
});
test('cache-write badges require supplied safe nonnegative integer counts',()=>{
  const r=renderer(),doc=r.dom.window.document;try{
    for(const cache_creation_input_tokens of [undefined,null,-1,0.5,'12',true,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,{},[]]){
      const usage={prompt_tokens:3,completion_tokens:1,input_tokens_scope:'uncached',cache_creation_input_tokens,prompt_tokens_details:{cached_tokens:0}};
      r.send({type:'event',event:{kind:'model.usage',data:usage}});assert.deepEqual([...doc.querySelector('#live .metrics').children].map(el=>el.textContent),['In* 3','Out 1','Tok —','Cache 0']);
      r.send({type:'transcript',history:[{role:'assistant',data:{content:'Synthetic invalid cache-write fixture',usage}}]});assert.deepEqual([...doc.querySelector('#history .metrics').children].map(el=>el.textContent),['In* 3','Out 1','Tok —','Cache 0']);
    }
  }finally{r.dom.window.close();}
});
test('stream and saved badges preserve Gemini counts and prefer normalized zeros',()=>{
  const r=renderer(),doc=r.dom.window.document;try{
    const usage={promptTokenCount:21,candidatesTokenCount:8,totalTokenCount:32,cachedContentTokenCount:7,thoughtsTokenCount:3};
    r.send({type:'event',event:{kind:'model.usage',data:usage}});
    assert.deepEqual([...doc.querySelector('#live .metrics').children].map(el=>el.textContent),['In 21','Out 8','Tok 32','Cache 7','Reason 3']);
    r.send({type:'history',history:[{role:'assistant',data:{content:'fixture',usage:{...usage,prompt_tokens:0,completion_tokens:0,total_tokens:0,cached_tokens:0,completion_tokens_details:{reasoning_tokens:0}}}}]});
    assert.deepEqual([...doc.querySelector('#history .metrics').children].map(el=>el.textContent),['In 0','Out 0','Tok 0','Cache 0','Reason 0']);
  }finally{r.dom.window.close();}
});
test('common provider metrics retain input semantics unless native usage marks uncached input',()=>{
  const r=renderer(),doc=r.dom.window.document;try{
    for(const input_tokens_scope of [undefined,'all','UNCACHED',['uncached'],{scope:'uncached'}]){
      r.send({type:'history',history:[{role:'assistant',data:{content:'Synthetic common metrics fixture',usage:{prompt_tokens:12,completion_tokens:6,total_tokens:31,input_tokens_scope,prompt_tokens_details:{cached_tokens:0},completion_tokens_details:{reasoning_tokens:0}},first_token_ms:200,elapsed_ms:1250}}]});
      assert.deepEqual([...doc.querySelector('#history .metrics').children].map(el=>el.textContent),['In 12','Out 6','Tok 31','Cache 0','Reason 0','TTFT 0.20s','Time 1.25s']);
    }
  }finally{r.dom.window.close();}
});

test('review isolates changed lines and refuses incomplete file snapshots',t=>{
 const r=renderer(),doc=r.dom.window.document;
 t.after(()=>r.dom.window.close());
 const show=(tool,plan)=>{
   const item={id:'inspect-'+tool,tool,state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify(plan),agent_permission_request:{grantable:true,action:tool,resource:'recipe.mk'}};
   r.send({type:'operations',operations:[item]});
   return doc.querySelector('#operations .operation');
 };
 const block='int hours;\nint minutes;\nint seconds;\n';
 const overlap=(before_content,after_content)=>show('replace_file',{path:'time.cpp',before_content,after_content}).querySelector('.file-delta').textContent;
 const shellWarning=(before_content,after_content,path='tests.sh')=>
   show('replace_file',{path,before_content,after_content}).querySelector('.file-delta .warning')?.textContent;
 assert.match(shellWarning('set -e\n','set +e\n'),/disable exit on error/);
 assert.match(shellWarning('set -e\n','set +o errexit # intentional\r\n','check.bash'),/unexpected failures/);
 assert.equal(shellWarning('set +e\n','set +e\ncheck\n'),undefined);
 assert.equal(shellWarning('','set +e\n','test.cpp'),undefined);
 assert.equal(shellWarning('','# set +e\necho set +e\nset +example\n'),undefined);
 const nonportable='  local size=$(stat -c%s "$file")\n';
 assert.match(shellWarning('',nonportable),/macOS stat/);
 assert.match(shellWarning('','stat --format=%s file\n'),/GNU stat/);
 assert.equal(shellWarning(nonportable,nonportable+'echo ok\n'),undefined);
 assert.equal(shellWarning('','# '+nonportable+'stat -f %z file\n'),undefined);
 assert.equal(shellWarning('',nonportable,'notes.txt'),undefined);
 assert.match(overlap('  assert(valid);\nassert(parsed == expected);\n','  assert(valid);\n// assert removed\n'),/Assertion lines decreased from 2 to 1/);
 assert.match(overlap('  EXPECT_EQ(a, b);\n',''),/Assertion lines decreased from 1 to 0/);
 assert.doesNotMatch(overlap('assert(a);\n','assert(b);\n'),/Assertion lines/);
 assert.doesNotMatch(overlap('// assert(previous);\nassertion();\n',''),/Assertion lines/);
 assert.match(overlap('old\n'+block,'new\n'+block+block),/Lines 2–4 repeat at line 5/);
 assert.match(overlap(block+'old\n',block+block+'new\n'),/Lines 1–3 repeat at line 4/);
 assert.doesNotMatch(overlap('old\n'+block,'new\n'+block),/repeat/);
 assert.doesNotMatch(overlap('old\n}\n','new\n}\n}\n'),/repeat/);
 const before='same\n\tbad <script>\r\nend\n',after='same\n\tgood <img>\nend\n';
 const section=show('replace_file',{path:'recipe.mk',before_content:before,after_content:after});
 const delta=section.querySelector('.file-delta');
 assert.ok(delta);assert.match(delta.textContent,/Line 2/);
 assert.ok(delta.textContent.includes('- \tbad <script>\\r\n+ \tgood <img>'));
 assert.doesNotMatch(delta.textContent,/same|end/);
 assert.equal(delta.querySelector('script,img'),null);
 assert.equal(section.querySelector('pre.before').textContent,before);
 assert.equal(section.querySelector('pre.after').textContent,after);
 const exact=(before_content,after_content)=>show('replace_file',{path:'recipe.mk',before_content,after_content})
   .querySelector('.file-delta details pre')?.textContent;
 assert.equal(exact('\tcmd\r\n','        cmd\\r\n'),
   '- 1 "\\tcmd\\r\\n"\n+ 1 "        cmd\\\\r\\n"');
 assert.equal(exact('a\n','a \n'),'- 1 "a\\n"\n+ 1 "a \\n"');
 assert.equal(exact('x\n','x\u202e<img>\u200b\n'),'- 1 "x\\n"\n+ 1 "x\\u202e<img>\\u200b\\n"');
 assert.equal(exact('a\n','a\n\tb\n'),'+ 2 "\\tb\\n"');
 assert.equal(exact('a\nb\n','b\n'),'- 1 "a\\n"');
 assert.equal(exact('a\n','\t'.repeat(4097)),undefined);
 const gap='preserved source\n'.repeat(14);
 const separate=overlap('head\n123\n'+gap+'id(123)\n','head\n"sample"\n'+gap+'id("sample")\n');
 assert.ok(separate.includes('Line 2\n- 123\n+ "sample"\nLine 17\n- id(123)\n+ id("sample")'));
 assert.doesNotMatch(separate,/preserved source/);
 const near=overlap('head\nold\nunchanged\nold\n','head\nnew\nunchanged\nnew\n');
 assert.match(near,/2 changed lines/);
 assert.ok(near.includes('Line 2\n- old\n+ new\nLine 4\n- old\n+ new'));
 assert.doesNotMatch(near,/unchanged/);
 assert.ok(overlap('first\nsecond\n','one\ntwo\n').includes('- first\n- second\n+ one\n+ two'));
 assert.match(overlap('a\nb\n','a\nadd\nb\n'),/0 lines → 1 line/);
 assert.doesNotMatch(overlap('original\n'.repeat(13),'changed\n'.repeat(13)),/^- original/m);
 const large=show('replace_file',{path:'parser.cpp',before_content:'prefix\n'+'before\n'.repeat(4)+'suffix\n',
   after_content:'prefix\n'+'after\n'.repeat(22)+'<img>\u202e\nsuffix\n'});
 const comparison=large.querySelector('.file-delta > details');
 assert.equal(comparison.querySelector('summary').textContent,'Compare changed range');
 assert.equal(comparison.querySelector('pre'),null);
 comparison.open=true;
 for(let i=0;i<2;i++)comparison.dispatchEvent(new r.dom.window.Event('toggle'));
 assert.equal(comparison.querySelectorAll('pre').length,2);
 assert.equal(comparison.querySelector('pre').textContent,'- before\n'.repeat(4)+'+ after\n'.repeat(22)+'+ <img>\u202e');
 assert.equal(comparison.querySelector('img'),null);
 assert.ok(comparison.querySelector(':scope > details pre').textContent.includes('+ 24 "<img>\\u202e\\n"'));
 assert.match(overlap('old\n','new\n'.repeat(512)),/complete Before and After/);
 assert.doesNotMatch(overlap('old\n'+gap+'tail','new\n'+gap+'extra\ntail2'),/Line 16\n/);
 assert.doesNotMatch(overlap('old\n'+gap+'tail','x'.repeat(4096)+'\n'+gap+'tail2'),/xxxxx/);
 assert.match(show('replace_file',{path:'x',before_content:'x\n',after_content:'x'}).querySelector('.file-delta').textContent,/No newline/);
 for(const [tool,plan] of [['replace_file',{path:'a',after_content:'b'}],['create_file',{path:'b',after_content:5}],['replace_file',{path:'',before_content:'x',after_content:'x'}]]){
   const bad=show(tool,plan),buttons=[...bad.querySelectorAll('button')];
   assert.match(bad.textContent,/incomplete/i);
   assert.equal(buttons.find(b=>b.textContent==='Deny').disabled,false);
   assert.ok(buttons.filter(b=>/^(Allow|Always allow)/.test(b.textContent)).every(b=>b.disabled));
 }
});

test('cancelled command explains a matched final denial outside collapsed activity',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const turn={run_id:'external',first:7,last:9,state:'cancelled',requests:[]};
 const call={id:'call',name:'run_command',arguments:'{}'};
 const error={code:'permission_denied',message:'The user denied this operation. It was not executed.'};
 const show=(t=turn,id='call',data={error},calls=[call])=>{
  r.send({type:'transcript',history:[
   {seq:7,role:'user',data:{content:'Test'}},
   {seq:8,role:'assistant',data:{tool_calls:calls}},
   {seq:9,role:'tool',data:{tool_call_id:id,content:JSON.stringify(data)}}],turnMetrics:[t]});
  return doc.querySelector('#history > .turn-denial')?.textContent;
 };
 try{
  assert.equal(show(),'Permission denied. The proposed command did not run.');
  assert.equal(show({...turn,state:'completed'}),undefined);
  assert.equal(show(turn,'other'),undefined);
  assert.equal(show(turn,'call',{error,exit_code:0}),undefined);
  assert.equal(show(turn,'call',{error:{...error,message:'unverified'}}),undefined);
  assert.equal(show(turn,'call',{error},[call,call]),undefined);
  assert.equal(show({...turn,first:8}),undefined);
  assert.equal(show(turn,'call',{error},[{...call,name:'patch_file'}]),'Permission denied. The proposed operation did not run.');
 }finally{r.dom.window.close();}
});

test('denied file review drafts only the selected cancelled request and safe diagnostics',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document,prompt=doc.getElementById('prompt');
 const run_id='declined',session_id='review',turn={run_id,session_id,state:'cancelled',first:7,last:9,requests:[]};
 const history=turnMetrics=>r.send({type:'history',history:[{seq:7,id:'msg_7',role:'user',data:{content:'Fix the cleanup 雪'}}],turnMetrics});
 const item={id:'old-edit',run_id,tool:'replace_file',state:'denied',workspace_id:'fixture-root',expires_unix_ms:1,
    arguments_json:JSON.stringify({path:'PRIVATE.ts',before_content:'',after_content:'const PRIVATE: string;'})};
 const show=()=>r.send({type:'operations',operations:[item]});
 const revision=()=>[...doc.querySelectorAll('#operations button')].find(b=>b.textContent==='Draft revision');
 try{
  win.eval(reviewSource());
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:session_id}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'cancelled'}]});
  show();history([turn]);show();
  assert.ok(revision());assert.equal(revision().disabled,false);
  prompt.value='Keep this';revision().click();assert.equal(prompt.value,'Keep this');prompt.value='';
  history([turn,turn]);revision().click();assert.equal(prompt.value,'');
  history([{...turn,session_id:'other'}]);revision().click();assert.equal(prompt.value,'');
  history([turn]);const n=r.posted.length;revision().click();
  assert.match(prompt.value,/^Fix the cleanup 雪\n\nThe proposed edit was denied\./);assert.match(prompt.value,/Missing initializer/);
  assert.match(prompt.value,/Review feedback: $/);
  assert.doesNotMatch(prompt.value,/PRIVATE/);assert.equal(r.posted.length,n);
  const firstDraft=prompt.value;
  const another=firstDraft+'Keep both input cases. 雪';
  for(const [content,expected] of [
   [firstDraft.trimEnd(),firstDraft],
   [another,another+'\n\nAdditional review feedback: '],
   [another+'\n\nAdditional review feedback: ',another+'\n\nAdditional review feedback: '],
   [firstDraft.replace('Missing initializer','Other diagnostic')+'Earlier feedback',null],
  ]){
   prompt.value='';
   r.send({type:'history',history:[{seq:7,id:'msg_7',role:'user',data:{content}}],turnMetrics:[turn]});
   const before=r.posted.length;
   revision().click();
   if(expected)assert.equal(prompt.value,expected);
   else assert.ok(prompt.value.startsWith(content+'\n\nThe proposed edit was denied.')&&prompt.value.includes('Missing initializer'));
   assert.equal(r.posted.length,before);
  }
  for(const text of ['Read lines 213-232 of src/a.ts. Only edit this file. Make one edit and stop.','  /server start 8888 / node app.js']){
   prompt.value='';
   r.send({type:'history',history:[{seq:7,id:'msg_7',role:'user',data:{content:text}}],turnMetrics:[turn]});
   const before=r.posted.length;
   revision().click();
   assert.ok(prompt.value.startsWith((text.includes('/server')?'Original request:\n':'')+text+'\n\n'));
   assert.equal(r.posted.length,before);
  }
  const suffix='\n\nAttached workspace files:\n- src/名字.cpp\n- intervals.mk';
  const files=[{path:'src/名字.cpp',content:'PRIVATE'},{path:'intervals.mk'}];
  for(const [content,refs,expected] of [
   ['Check'+suffix,files,'Check'],
   ['Quote'+suffix+suffix,files,'Quote'+suffix],
   ['Quote'+suffix,undefined,'Quote'+suffix],
   ['Unmatched'+suffix,files.slice(1),'Unmatched'+suffix]
  ]){
   prompt.value='';
   r.send({type:'history',history:[{seq:7,id:'msg_7',role:'user',data:{content,files:refs}}],turnMetrics:[turn]});
   revision().click();
   assert.equal(prompt.value.split('\n\nThe proposed edit was denied.')[0],expected);
   assert.equal(doc.getElementById('prompt-files').textContent,'');
  }
  prompt.value='';
  const older={type:'transcript',history:[{seq:101,id:'msg_101',role:'user',data:{content:'Wrong request'}}],turnMetrics:[turn],historyHasMore:true};
  r.send(older);
  const lookup=()=>{
   const before=r.posted.length;revision().click();
   const request=r.posted.at(-1);
   assert.equal(r.posted.length,before+1);
   assert.equal(request.type,'failed-prompt');assert.equal(request.revision,true);
   assert.equal(request.run_id,run_id);assert.equal(request.first,7);
   assert.equal(doc.querySelector('.draft-revision').disabled,true);
   return request;
  };
  const answer=request=>r.send({...request,type:'failed-prompt-result',text:'Fix older 雪'+suffix,files});
  const first=lookup();
  prompt.value='My new draft';prompt.dispatchEvent(new win.Event('input'));answer(first);
  assert.equal(prompt.value,'My new draft');prompt.value='';
  const second=lookup();answer({...second,run_id:'wrong'});assert.equal(prompt.value,'');
  const third=lookup();r.send({...older,history:[...older.history,{seq:102,id:'msg_102',role:'assistant',data:{content:'New response'}}]});
  answer(third);assert.match(prompt.value,/^Fix older 雪\n\nThe proposed edit was denied\./);
  assert.match(prompt.value,/Missing initializer/);assert.doesNotMatch(prompt.value,/Wrong request|PRIVATE|Attached workspace/);
  assert.equal(doc.getElementById('prompt-files').textContent,'');
  prompt.value='';const removed=lookup();r.send({type:'operations',operations:[]});answer(removed);
  assert.equal(prompt.value,'');show();
  assert.ok(!r.posted.some(m=>m.type==='send'));
  const stale=revision();prompt.value='';r.send({type:'operations',operations:[]});stale.click();assert.equal(prompt.value,'');
 }finally{win.close();}
});

test('bundled file review detects new JS and TypeScript syntax errors without executing the proposal',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  win.eval(reviewSource());
  let n=0;
  function check(path,before_content,after_content,tool='replace_file'){
   r.send({type:'operations',operations:[{id:'check-'+(++n),tool,state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,
     arguments_json:JSON.stringify({path,before_content,after_content})}]});
   return doc.querySelector('#operations .syntax-review')?.textContent;
  }
  const good='function addSub(link: Link) {}';
  const bad="const registry: typeof FinalizationRegistry !== 'undefined' ? null : null";
  assert.match(check('dep.ts',good,good+'\n'+bad),/New TypeScript syntax error.*line 2/);
  assert.match(check('app.js','', 'globalThis.didRun=true;\nconst x = ;','create_file'),/JavaScript syntax error.*line 2/);
  assert.equal(win.didRun,undefined);
  assert.match(check('app.tsx','', 'const el = <div/>; globalThis.didRun=true;','create_file'),/Syntax parsed/);
  assert.equal(win.didRun,undefined);
  assert.match(check('app.ts',bad,bad+';'),/original.*also/i);
  assert.match(check('app.ts',bad,good),/Syntax parsed/);
  const suppressed='// @ts-ignore testing runtime behavior\n{ const n:number="n"; }\n';
  assert.match(check('app.ts',good,suppressed.repeat(4)),/4 more @ts-ignore/);
  assert.match(check('app.js','','// @ts-nocheck\nconst x=1;','create_file'),/1 more @ts-nocheck/);
  assert.match(check('app.ts',suppressed,suppressed+good),/Syntax parsed/);
  assert.match(check('app.ts',suppressed,good),/Syntax parsed/);
  assert.match(check('app.ts','','const s = "// @ts-ignore";'),/Syntax parsed/);
  assert.match(check('app.ts','','// @ts-expect-error negative test\nconst v:number = "v"'),/Syntax parsed/);
  assert.match(check('app.ts','',suppressed+bad),/New TypeScript syntax error/);
  assert.equal(check('app.cpp','',bad),undefined);
  assert.match(check('app.ts','',bad.repeat(5000)),/too large/);
  assert.equal(r.posted.filter(x=>x.type==='decide').length,0);
 }finally{win.close();}
});

test('pending file comparison sends only an operation ID and remains separate from approval',()=>{
  const r=renderer();r.send({type:'operations',operations:[{id:'fixture-edit',tool:'replace_file',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'file.cpp',before_content:'old',after_content:'new'})}]});
  const buttons=[...r.dom.window.document.querySelectorAll('#operations button')];
  const compare=buttons.find(button=>button.textContent==='Compare changes');assert.ok(compare);compare.click();
  assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'review',id:'fixture-edit'}));
  assert.ok(!buttons.find(button=>button.textContent==='Allow edit').disabled);r.dom.window.close();
});

test('restore controls identify each inverse and ignore detached and duplicate clicks',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [action,label] of [['add','Delete created file'],['delete','Recreate deleted file'],['move','Move back and restore contents']]){
   const id='patch-0',plan={workspace_id:'root',folder_id:'folder',workspace_revision:2,target_workspace_id:'folder',
    patch_id:'patch',patch_index:0,patch_file_count:1,action,path:'src/<old>.cpp',parent_id:'parent',file_id:'file',
    before_exists:action!=='add',after_exists:action!=='delete',before_content:action==='add'?'':'old',after_content:action==='delete'?'':'new',
    before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64),create_directories:[]};
   if(action==='move')Object.assign(plan,{destination_path:'src/new.cpp',destination_parent_id:'parent'});
   const receipt={operation_id:id,action,state:'succeeded',path:plan.destination_path||plan.path,source_path:plan.path,file_id:plan.file_id,
    before_sha256:plan.before_sha256,after_sha256:plan.after_sha256,removed_sha256:plan.before_sha256};
   const op={id,run_id:'run',workspace_id:'root',tool:'patch_file',state:'succeeded',expires_unix_ms:0,arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt)};
   const show=()=>{r.send({type:'operations',operations:[op]});return doc.querySelector('.operation-restore');};
   const old=show(),count=r.posted.length;
   r.send({type:'operations',operations:[]});const button=show();old.click();assert.equal(r.posted.length,count);
   assert.equal(button.textContent,label);
   const effect=doc.querySelector('.restore-effect');
   assert.ok(effect.textContent.includes(plan.path));assert.equal(effect.querySelector('old'),null);
   assert.match(effect.textContent,/Full Access/);
   if(action==='move')assert.ok(effect.textContent.indexOf(plan.destination_path)>=0&&effect.textContent.indexOf(plan.destination_path)<effect.textContent.indexOf(plan.path));
   button.click();button.click();assert.equal(r.posted.length,count+1);assert.equal(r.posted.at(-1).type,'restore-operation');
  }
 }finally{r.dom.window.close();}
});

test('completed file operations start a native restore run directly',()=>{
 const r=renderer(),doc=r.dom.window.document,id='completed-edit',plan={workspace_id:'fixture-root',folder_id:'fixture-folder',workspace_revision:2,target_workspace_id:'fixture-folder',path:'src/app.cpp',file_id:'fixture-file',before_content:'old\n',after_content:'new\n',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)},receipt={path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256};
 try{const saved={type:'operations',operations:[{id,run_id:'fixture-run',workspace_id:'fixture-root',tool:'replace_file',state:'succeeded',expires_unix_ms:0,arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt)}]};
  r.send(saved);r.send(saved);const button=doc.querySelector('.operation-restore');assert.ok(button);assert.equal(button.disabled,false);assert.equal(button.textContent,'Restore previous contents');assert.match(doc.querySelector('.restore-effect').textContent,/src\/app.cpp/);button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'restore-operation',id});
  r.send({type:'error',text:'Unrelated',action:{type:'restore-operation',id:'other'}});assert.equal(button.disabled,true);
  r.send({type:'error',text:'Restore unavailable',action:{type:'restore-operation',id}});assert.equal(button.disabled,false);
  assert.equal(doc.querySelector('.restore-error').textContent,'Restore unavailable');button.click();assert.equal(doc.querySelector('.restore-error'),null);
  r.send({type:'operations',operations:[{id:'uncertain',run_id:'fixture-run',workspace_id:'fixture-root',tool:'replace_file',state:'uncertain',expires_unix_ms:0,arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt)}]});assert.equal(doc.querySelector('.operation-restore'),null);
 }finally{r.dom.window.close();}
});

test('session read approvals offer an exact-scope reusable grant only when native metadata allows it',()=>{
  const r=renderer(),doc=r.dom.window.document,operation={id:'fixture-read',run_id:'fixture-run',tool:'read_file',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:'{"path":"src/main.cpp"}',agent_permission_request:{grantable:true,action:'read_file',resource:'src/main.cpp',grant_id:'grant_fixture'}};
  r.send({type:'operations',operations:[operation]});let buttons=[...doc.querySelectorAll('#operations button')];const grant=buttons.find(button=>button.textContent==='Always allow this resource in this conversation');assert.ok(grant);assert.match(doc.querySelector('#operations').textContent,/read_file on src\/main\.cpp/);grant.click();assert.equal(JSON.stringify(r.posted.at(-1)),JSON.stringify({type:'decide',id:'fixture-read',decision:'allow',grantResource:true}));
  r.send({type:'operations',operations:[{...operation,agent_permission_request:{grantable:false,action:'read_file',resource:'src/main.cpp'}}]});buttons=[...doc.querySelectorAll('#operations button')];assert.ok(!buttons.some(button=>button.textContent==='Always allow this resource in this conversation'));r.dom.window.close();
});
test('conversation permission dialog lists saved scopes and sends revision-bound revocation requests',()=>{
  const r=renderer(),doc=r.dom.window.document;try{r.send({type:'sessions',sessions:[{id:'session-a',title:'Project'}],selected:'session-a'});doc.getElementById('permission-grants').click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'permission-grants-load',session:'session-a'});
    const grant={id:'grant_a',workspace_id:'workspace-a',action:'read_file',resource:'src/main.cpp',policy_binding:'policy-a',created_unix_ms:1234};r.send({type:'permission-grants',snapshot:{session_id:'session-a',revision:7,grants:[grant]}});const revoke=doc.querySelector('#permission-grants-list button');assert.equal(revoke.textContent,'Revoke');revoke.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'permission-grant-revoke',session:'session-a',id:'grant_a',revision:7});r.send({type:'permission-grants',snapshot:{session_id:'session-a',revision:8,grants:[]}});assert.match(doc.getElementById('permission-grants-status').textContent,/No reusable approvals/);
  }finally{r.dom.window.close();}
});

test('top-right settings dialog clears key input and leaves model selection in the footer',()=>{
  const r=renderer(),doc=r.dom.window.document,dialog=doc.getElementById('provider-settings');
  // jsdom has no dialog implementation; emulate only these native DOM methods.
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new r.dom.window.Event('close'));};
  assert.ok(doc.querySelector('header #settings'));assert.equal(doc.querySelector('footer #configureModel'),null);
  doc.getElementById('settings').click();assert.equal(dialog.open,true);assert.equal(doc.getElementById('provider-key').type,'password');doc.getElementById('provider-key').value='synthetic-ui-key';
  doc.getElementById('provider-form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.equal(r.posted.at(-1).type,'saveProviderKey');assert.equal(r.posted.at(-1).key,'synthetic-ui-key');assert.equal(doc.getElementById('provider-key').value,'');
  r.send({type:'model-list',models:[{id:'fixture-returned-model'}]});r.send({type:'settings-state',complete:true,busy:false,text:'Models fetched'});assert.equal(dialog.open,false);assert.equal(doc.getElementById('model').disabled,false);assert.equal(doc.getElementById('send').disabled,true);assert.equal(r.posted.filter(m=>m.type==='model').length,0);
  const model=doc.getElementById('model');model.value='fixture-returned-model';model.dispatchEvent(new r.dom.window.Event('change'));assert.equal(r.posted.at(-1).id,'fixture-returned-model');r.dom.window.close();
});
function graphRenderFixture(){return {type:'graph',record:{run:{id:'fixture-root',state:'paused'},graph_id:'fixture.flow',graph_revision:2,checkpoint_revision:4,spec:{nodes:[{id:'answer',type:'human',prompt:'Choose input <script>fixtureAttack()</script>'},{id:'worker',type:'agent'}]},checkpoint:{nodes:[{id:'answer',state:'waiting_human'},{id:'worker',state:'completed'}]}},children:[{id:'child-worker',parent_id:'fixture-root',node_id:'worker',state:'completed'}],histories:{'child-worker':[{role:'assistant',data:{content:'**Synthetic child response**',model:'fixture-model',usage:{prompt_tokens:12,completion_tokens:7,total_tokens:19},elapsed_ms:1400}}]}};}
test('background errors cannot release pending graph input or provider settings',()=>{
 const r=renderer(),doc=r.dom.window.document,fixture=graphRenderFixture();
 try{
  r.send(fixture);
  const form=doc.querySelector('.graph-input'),submit=form.querySelector('button'),save=doc.getElementById('settings-save');
  const send=()=>form.dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));
  const dialog=doc.getElementById('provider-settings');dialog.open=true;save.disabled=true;
  doc.getElementById('settings-status').textContent='Fetching models…';
  send();const count=r.posted.length;
  const failure={type:'error',text:'Refresh failed'};
  r.send(failure);
  assert.ok(save.disabled&&submit.disabled);
  assert.equal(doc.getElementById('settings-status').textContent,'Fetching models…');
  r.send(fixture);send();assert.equal(r.posted.length,count);
  const action={type:'graph-input',root:'fixture-root',owner:'fixture-root',node:'answer',revision:4,owner_revision:4};
  for(const mismatch of [{owner:'other'},{node:'other'},{revision:3},{owner_revision:3},{root:'other'}]){
   r.send({...failure,action:{...action,...mismatch}});assert.ok(submit.disabled);
  }
  r.send({...failure,action});assert.equal(submit.disabled,false);assert.ok(save.disabled);
  r.send({...failure,action:{type:'saveProviderKey'}});assert.equal(save.disabled,false);
 }finally{r.dom.window.close();}
});

test('graph human form preserves a draft across checkpoints and sends raw input with the displayed revision',()=>{
 const r=renderer(),doc=r.dom.window.document,fixture=graphRenderFixture();r.send(fixture);const input=doc.querySelector('.graph-input textarea');input.value='{"path":"left.txt","path":"right.txt"}';fixture.record.checkpoint_revision=5;r.send(fixture);assert.equal(doc.querySelector('.graph-input textarea'),input);assert.equal(input.value,'{"path":"left.txt","path":"right.txt"}');
 doc.querySelector('.graph-input').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.equal(r.posted.at(-1).type,'graph-input');assert.equal(r.posted.at(-1).root,'fixture-root');assert.equal(r.posted.at(-1).owner,'fixture-root');assert.equal(r.posted.at(-1).node,'answer');assert.equal(r.posted.at(-1).revision,5);assert.equal(r.posted.at(-1).input_json,input.value);assert.equal(doc.querySelector('#graph-view script'),null);
 const nested=JSON.parse(JSON.stringify(fixture.record));nested.run.id='nested-child';nested.run.parent_id='fixture-root';nested.checkpoint_revision=99;fixture.graphs=[{record:nested,path:['invoke']}];r.send(fixture);assert.equal(doc.querySelectorAll('.graph-input').length,1,'A nested wait with the same node name must not submit to the root');assert.match(doc.getElementById('graph-view').textContent,/Answer submission is unavailable/);fixture.treeInput=true;r.send(fixture);assert.equal(doc.querySelectorAll('.graph-input').length,2);const nestedInput=doc.querySelector('textarea[aria-label="JSON input for invoke/answer"]');nestedInput.value='{"path":"nested.txt"}';nestedInput.closest('form').dispatchEvent(new r.dom.window.Event('submit',{cancelable:true}));assert.equal(r.posted.at(-1).owner,'nested-child');assert.equal(r.posted.at(-1).owner_revision,99);assert.equal(r.posted.at(-1).revision,5);assert.equal(r.posted.at(-1).root,'fixture-root');assert.equal(input.value,'{"path":"left.txt","path":"right.txt"}');nested.run.state='completed';nested.checkpoint.nodes[0]={id:'answer',state:'completed',output:{accepted:true}};
 fixture.record.run.state='completed';fixture.record.checkpoint.nodes[0]={id:'answer',state:'completed',output:{accepted:true}};r.send(fixture);assert.equal(doc.querySelector('.graph-input'),null);r.send({type:'graph-clear'});assert.equal(doc.getElementById('graph-view').hidden,true);r.dom.window.close();
});
test('graph child responses retain actual supplied per-response metrics independently of the root transcript',()=>{
 const r=renderer(),doc=r.dom.window.document,fixture=graphRenderFixture();fixture.children[0].state='running';fixture.record.checkpoint.nodes.find(node=>node.id==='worker').state='running';r.send(fixture);const worker=[...doc.querySelectorAll('.graph-node')].find(row=>row.querySelector('h4').textContent.startsWith('worker ·')),child=worker.querySelector('.graph-responses');assert.ok(child.textContent.includes('Synthetic child response'));assert.ok(child.textContent.includes('In 12'));assert.ok(child.textContent.includes('Out 7'));assert.equal(doc.getElementById('history').children.length,0);assert.equal(doc.getElementById('live').children.length,0);
 r.send({type:'graph-event',node_id:'worker',event:{run_id:'child-worker',kind:'model.text',data:{text:'Synthetic next turn'}}});r.send({type:'graph-event',node_id:'worker',event:{run_id:'child-worker',kind:'model.usage',data:{prompt_tokens:9,completion_tokens:3,total_tokens:12}}});assert.ok(worker.querySelector('.graph-live').textContent.includes('In 9'));assert.equal(doc.getElementById('live').children.length,0);r.dom.window.close();
});
test('footer workflow chooser enables a real advertised tool graph on a model-free backend',()=>{
 const r=renderer(),doc=r.dom.window.document;r.send({type:'capabilities',execution:false,models:[]});r.send({type:'graphs',graphs:[{id:'fixture.read',revision:1,node_count:1,executable:true},{id:'fixture.unavailable',revision:1,node_count:1,executable:false}],selected:'fixture.read'});assert.equal(doc.querySelector('footer #workflow').value,'fixture.read');assert.equal(doc.getElementById('send').disabled,false);assert.equal(doc.querySelector('#workflow option[value="fixture.unavailable"]').disabled,true);doc.getElementById('prompt').value='Actual task intent';doc.getElementById('send').click();assert.equal(r.posted.at(-1).type,'send');assert.equal(r.posted.at(-1).prompt,'Actual task intent');r.dom.window.close();
});
test('composer stages workspace file references safely and clears them only after accepted input or workspace reset',()=>{
 const r=renderer(),doc=r.dom.window.document;try{const button=doc.getElementById('attach-files');assert.equal(button.closest('.composer-bar')!==null,true);button.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'attach-files',files:[]});r.send({type:'prompt-files',files:[{path:'src/<img onerror=unsafe>.cpp',folder_id:'registered-folder'}]});const staged=doc.getElementById('prompt-files');assert.equal(staged.hidden,false);assert.equal(staged.querySelector('img'),null);assert.ok(staged.textContent.includes('src/<img onerror=unsafe>.cpp'));staged.querySelector('button').click();assert.equal(staged.hidden,true);assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'prompt-files-change',files:[]});r.send({type:'prompt-files',files:[{path:'README.md',folder_id:'registered-folder'}]});r.send({type:'user',text:'Inspect this',files:[{path:'README.md'}]});assert.ok(doc.querySelector('#history .message-files').textContent.includes('README.md'));r.send({type:'prompt-files',files:[{path:'README.md',folder_id:'registered-folder'}]});r.send({type:'workspace-clear'});assert.equal(staged.hidden,true);assert.equal(staged.textContent,'');}finally{r.dom.window.close();}
});
test('graph join summary keeps full observed outputs expandable without fabricated aggregate metrics',()=>{
 const r=renderer(),doc=r.dom.window.document;r.send({type:'transcript',history:[{role:'assistant',data:{source:'graph_join',graph_id:'fixture.read',content:'Raw joined JSON text',nodes:[{id:'read',state:'completed',output:{content:'Observed fixture bytes'}}]}}]});const card=doc.querySelector('#history .message');assert.ok(card.textContent.includes('Completed graph fixture.read.'));assert.equal(card.querySelector('.metrics'),null);assert.equal(card.querySelector('details').open,false);assert.ok(card.querySelector('pre').textContent.includes('Observed fixture bytes'));assert.equal(card.querySelector('.markdown'),null);r.dom.window.close();
});
test('Activity distinguishes stale edit receipts from uncertain or unrelated failures',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const item={...patchFixture('add'),tool:'replace_file',arguments_json:JSON.stringify({path:'src/a.js',before_content:'a',after_content:'b'})};
  for(const [state,reason,show] of [['failed','stale_edit_precondition',true],
    ['failed','creation_precondition_failed',false],['uncertain','stale_edit_precondition',false]]){
   r.send({type:'operations',operations:[{...item,state,result_json:JSON.stringify({reason,message:'PRIVATE'})}]});
   const note=doc.querySelector('#operations .file-conflict');
   assert.equal(!!note,show);
   if(show){
    assert.match(note.textContent,/Edit stopped.*not applied.*Review the current file/);
    assert.doesNotMatch(note.textContent,/PRIVATE|Creation stopped/);
   }
  }
 }finally{r.dom.window.close();}
});
test('creation conflicts show guidance only for a confirmed failed attempt',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const item={...patchFixture('add'),tool:'create_file',arguments_json:JSON.stringify({path:'new.js',after_content:'export {}'})};
  for(const [state,reason,show] of [['failed','creation_precondition_failed',true],
    ['failed','removal_precondition_failed',false],['uncertain','creation_precondition_failed',false]]){
   r.send({type:'operations',operations:[{...item,state,result_json:JSON.stringify({reason,message:'PRIVATE'})}]});
   const note=doc.querySelector('.operation .file-conflict');
   assert.equal(!!note,show);
   if(show){
    assert.match(note.textContent,/Creation stopped.*parent folder/);
    assert.doesNotMatch(note.textContent,/PRIVATE/);
   }
  }
 }finally{r.dom.window.close();}
});
test('interrupted deletions distinguish verified recovery from unresolved side effects',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const item=patchFixture('delete'),plan=JSON.parse(item.arguments_json);
  plan.patch_id='ab1234';plan.posix_removal_version=1;
  item.id=plan.patch_id+'-0';item.arguments_json=JSON.stringify(plan);
  const render=(state,receipt)=>{
   r.send({type:'operations',operations:[{...item,state,result_json:JSON.stringify(receipt)}]});
   return doc.querySelector('.operation').textContent;
  };
  assert.match(render('failed',{reason:'removal_precondition_failed'}),/Deletion stopped.*parent folder/);
  assert.doesNotMatch(render('uncertain',{reason:'removal_precondition_failed'}),/Deletion stopped/);
  const evidence={reason:'server_restart',rollback:'original_verified',reconciled_unix_ms:12345};
  const unresolved=render('uncertain',evidence);
  assert.match(unresolved,/Deletion unresolved/);
  assert.match(unresolved,/\.xmind-restore-ab1234/);
  assert.doesNotMatch(unresolved,/verified the original/);
  assert.doesNotMatch(render('failed',{reason:'server_restart'}),/verified the original/);
  const verified=render('failed',evidence);
  assert.match(verified,/verified the original file at its saved path during restart/);
  assert.doesNotMatch(verified,/Deletion unresolved|\.xmind-restore-/);
  assert.equal(doc.querySelectorAll('.operation-restore').length,0);
 }finally{r.dom.window.close();}
});
function patchFixture(action,index=0,count=1){
 const plan={patch_id:'fixture-patch',patch_index:index,patch_file_count:count,action,path:'source.txt',parent_id:'synthetic-parent',file_id:'synthetic-file',before_exists:action!=='add',after_exists:action!=='delete',before_content:action==='add'?'':'before\n',after_content:action==='delete'?'':'after\n',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
 if(action==='add'||action==='move')plan.create_directories=['new-parent'];if(action==='move'){plan.destination_path='new-parent/moved.txt';plan.destination_parent_id='synthetic-destination-parent';}
 return {id:'fixture-patch-'+index,run_id:'synthetic-run',workspace_id:'synthetic-workspace',tool:'patch_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify(plan)};
}
test('patch review shows actual action, absent snapshots, move destination and non-atomic batch before any decision',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  const actions=['add','update','delete','move'],items=actions.map((action,index)=>patchFixture(action,index,4));
  const manifest=items.map(item=>{const plan=JSON.parse(item.arguments_json);return {operation_id:item.id,action:plan.action,path:plan.path,...(plan.destination_path?{destination_path:plan.destination_path}:{})};});
  for(const item of items){const plan=JSON.parse(item.arguments_json);plan.patch_files=manifest;item.arguments_json=JSON.stringify(plan);}
  r.send({type:'operations',operations:items});const body=doc.getElementById('operations')||doc.getElementById('scroll');
  for(const label of ['Allow patch creation','Allow patch edit','Allow deletion','Allow move'])assert.ok([...body.querySelectorAll('button')].some(button=>button.textContent===label&&!button.disabled));
   for(const item of items){const card=[...body.querySelectorAll('.operation')].find(section=>section.textContent.includes(item.id));const actions=card.querySelector('.operation-actions'),snapshot=card.querySelector('pre.before');assert.ok(actions,'file decisions have a dedicated action row');assert.ok(snapshot,'the actual before snapshot remains available');assert.ok(actions.compareDocumentPosition(snapshot)&card.ownerDocument.defaultView.Node.DOCUMENT_POSITION_FOLLOWING,'review actions appear before long file snapshots');}
  assert.match(body.textContent,/Before · absent/);assert.match(body.textContent,/After · absent/);assert.match(body.textContent,/source.txt → new-parent\/moved.txt/);assert.match(body.textContent,/not atomic/);assert.match(body.textContent,/new-parent/);assert.ok(!r.posted.some(message=>message.type==='decide'));
  const compare=[...body.querySelectorAll('button')].find(button=>button.textContent==='Compare changes');compare.click();assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'review',id:items[0].id});assert.ok(!r.posted.some(message=>message.type==='decide'));
 }finally{r.dom.window.close();}
});
test('malformed patch identity, missing batch manifest, absence, hashes and destinations disable Allow and comparison but preserve Deny',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  for(const change of [plan=>plan.patch_index=1,plan=>plan.patch_file_count=2,plan=>plan.before_exists=true,plan=>plan.before_content='unexpected',plan=>plan.after_sha256='invalid',plan=>plan.path='../outside']){
   const item=patchFixture('add'),plan=JSON.parse(item.arguments_json);change(plan);item.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[item]});
   const buttons=[...doc.querySelectorAll('#scroll button')];assert.ok(buttons.find(button=>button.textContent==='Allow patch')?.disabled);assert.ok(buttons.find(button=>button.textContent==='Compare changes')?.disabled);assert.equal(buttons.find(button=>button.textContent==='Deny')?.disabled,false);
  }
  const item=patchFixture('move'),plan=JSON.parse(item.arguments_json);plan.destination_path='source.txt';item.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[item]});assert.match(doc.getElementById('scroll').textContent,/malformed/);assert.ok(!r.posted.some(message=>message.type==='decide'||message.type==='review'));
 }finally{r.dom.window.close();}
});

test('patch move review discloses both guidance scopes and rejects unbound scope metadata',()=>{
 const r=renderer(),doc=r.dom.window.document;try{
  const item=patchFixture('move'),plan=JSON.parse(item.arguments_json);plan.repository_guidance={version:1,directory:'src',scope_directories:['src','dest'],sources:[]};item.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[item]});assert.match(doc.getElementById('scroll').textContent,/Source scope: src/);assert.match(doc.getElementById('scroll').textContent,/Destination scope: dest/);assert.ok([...doc.querySelectorAll('#scroll button')].some(button=>button.textContent==='Allow move'&&!button.disabled));
  plan.repository_guidance.scope_directories=['foreign','dest'];item.arguments_json=JSON.stringify(plan);r.send({type:'operations',operations:[item]});assert.ok([...doc.querySelectorAll('#scroll button')].find(button=>button.textContent==='Allow move').disabled);assert.ok(!r.posted.some(message=>message.type==='decide'));
 }finally{r.dom.window.close();}
});


test('attached-folder approvals bind repository and skill guidance to the captured target folder',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const tool of ['replace_file','create_file','patch_file','run_process']){
   const item=tool==='run_process'?processProposalFixture():tool==='patch_file'?patchFixture('update'):{id:'attached-'+tool,tool,state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,result_json:'{}',arguments_json:JSON.stringify({path:'file.cpp',before_exists:tool!=='create_file',before_content:tool==='create_file'?'':'old',after_content:'new'})};
   item.workspace_id='fixture-root';const plan={...JSON.parse(item.arguments_json),workspace_id:item.workspace_id,workspace_revision:2,folder_id:'fixture-extra',target_workspace_id:'fixture-extra'};
   const source={path:'AGENTS.md',workspace_id:'fixture-extra',file_id:'fixture-guide',content_sha256:'a'.repeat(64),byte_count:40};plan.repository_guidance={version:1,directory:'.',sources:[source],skills:[{...source,id:'fixture-skill',path:'.agents/skills/fixture/SKILL.md'}]};
   const render=value=>{item.arguments_json=JSON.stringify(value);r.send({type:'operations',operations:[item]});return [...doc.querySelectorAll('#operations button')];};
   let buttons=render(plan);assert.equal(buttons.find(b=>b.textContent.startsWith('Allow')).disabled,false,tool+' must allow the selected attached-folder binding');if(tool!=='run_process')assert.equal(buttons.find(b=>b.textContent==='Compare changes').disabled,false);
   const invalid=[{...plan,workspace_id:'other-owner'},{...plan,folder_id:'other-folder'},{...plan,target_workspace_id:''},{...plan,workspace_revision:0},{...plan,target_workspace_id:undefined},{...plan,repository_guidance:{...plan.repository_guidance,sources:[{...source,workspace_id:'fixture-root'}]}},{...plan,repository_guidance:{...plan.repository_guidance,skills:[{...plan.repository_guidance.skills[0],workspace_id:'other-folder'}]}}];
   for(const bad of invalid){buttons=render(bad);assert.equal(buttons.find(b=>b.textContent.startsWith('Allow')).disabled,true,tool+' must reject mismatched target guidance');assert.equal(buttons.find(b=>b.textContent==='Deny').disabled,false);}
  }
 }finally{r.dom.window.close();}
});


test('nested graph rows keep repeated node IDs and descendant streams separate',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const spec={nodes:[{id:'worker',type:'agent'}]},record={run:{id:'root',state:'running'},graph_id:'parent',graph_revision:1,checkpoint_revision:1,spec:{nodes:[{id:'call',type:'graph'},{id:'other',type:'graph'}]},checkpoint:{nodes:[{id:'call',state:'running'},{id:'other',state:'completed'}]}},nested=(id,state)=>({run:{id,state},graph_id:id,graph_revision:1,spec,checkpoint:{nodes:[{id:'worker',state}]}});
  r.send({type:'graph',record,graphs:[{record:nested('child','running'),path:['call']},{record:nested('sibling','completed'),path:['other']}],children:[{id:'child',parent_id:'root',node_id:'call',state:'running'},{id:'sibling',parent_id:'root',node_id:'other',state:'completed'},{id:'agent',parent_id:'child',node_id:'worker',state:'running'},{id:'sibling-agent',parent_id:'sibling',node_id:'worker',state:'completed'}],histories:{agent:[],'sibling-agent':[{role:'assistant',data:{content:'Saved sibling response',usage:{prompt_tokens:9,completion_tokens:3}}}]}});
  r.send({type:'graph-event',node_id:'call/worker',event:{kind:'model.text',data:{text:'Live nested response'}}});
  const rows=[...doc.querySelectorAll('#graph-view .graph-node')],find=label=>rows.find(row=>row.querySelector('h4').textContent.startsWith(label+' ·'));
  assert.equal(rows.length,4);assert.match(find('call/worker').textContent,/Live nested response/);assert.ok(!find('call').textContent.includes('Live nested response'));assert.match(find('other/worker').textContent,/Saved sibling response/);assert.ok(!find('other/worker').textContent.includes('Live nested response'));assert.match(find('other/worker').querySelector('.metrics').textContent,/In 9Out 3/);
 }finally{r.dom.window.close();}
});

test('worker provider failures show the last recorded HTTP status for the same run without replay',()=>{
 const r=renderer(),doc=r.dom.window.document,run='1'.repeat(32),initialPosts=r.posted.length;
 try{
  doc.getElementById('prompt').value='Keep my unsent benchmark request';
  for(const status of [503,501]){
   r.send({type:'event',event:{run_id:run,kind:'model.http_response',data:{status,request_id:'private-fixture-key',message:'<script>fixtureAttack()</script>'}}});
   r.send({type:'event',event:{run_id:run,kind:'run.failed',data:{reason:'provider_failure',message:'private provider payload'}}});
   r.send({type:'transcript',history:[]});
   const card=doc.getElementById('run-failure');assert.equal(card.hidden,false);assert.match(card.textContent,new RegExp('Last recorded provider response: HTTP '+status));
   assert.ok(!card.textContent.includes('private-fixture-key'));assert.ok(!card.textContent.includes('private provider payload'));assert.equal(card.querySelector('script'),null);assert.equal(card.querySelector('.metrics'),null);assert.equal(doc.querySelector('#history .assistant'),null);
  }
  assert.equal(doc.getElementById('prompt').value,'Keep my unsent benchmark request');assert.equal(r.posted.length,initialPosts);
 }finally{r.dom.window.close();}
});
test('failed HTTP requests show recorded attempt time only for matching ordered receipts',()=>{
 const r=renderer(),run_id='a'.repeat(32),attempt_id='b'.repeat(32),start=Date.UTC(2026,11,19);
 const event=(seq,kind,data)=>r.send({type:'event',event:{run_id,seq,kind,data}});
 const failure=(status=503,seq=5)=>{
  event(seq,'run.failed',{reason:'provider_http_error',status});
  return r.dom.window.document.getElementById('run-failure').textContent;
 };
 const replay=(finish={},responseSeq=2)=>{
  r.send({type:'reset-run'});
  event(1,'budget.model_call.started',{attempt_id,at_ms:start});
  event(responseSeq,'model.http_response',{status:503,request_id:'private-provider-id'});
  event(3,'budget.model_call.finished',{attempt_id,at_ms:start+30101,was_started:true,...finish});
 };
 try{
  replay();
  assert.match(failure(),/Model request took 30\.10s · Finished 2026-12-19 00:00:30\.101 UTC/);
  const notice=()=>r.dom.window.document.querySelector('#failure-notice span').textContent;
  assert.equal(notice(),'Service unavailable · HTTP 503 · Request 30.10s');
  assert.doesNotMatch(failure(),/private-provider-id/);
  assert.doesNotMatch(failure(429),/Model request took/);
  assert.equal(notice(),'Provider error · HTTP 429');
  assert.doesNotMatch(failure(503,2),/Model request took/);
  event(6,'budget.model_call.started',{attempt_id:'c'.repeat(32),at_ms:start+40000});
  assert.doesNotMatch(failure(503,7),/Model request took/);
  for(const finish of [{was_started:false},{attempt_id:'d'.repeat(32)},{at_ms:start-1},{at_ms:'123'},{at_ms:1e15}]){
   replay(finish);assert.doesNotMatch(failure(),/Model request took/);
  }
  replay({},4);assert.doesNotMatch(failure(),/Model request took/);
  replay({at_ms:start});assert.match(failure(),/Model request took 0\.00s/);
 }finally{r.dom.window.close();}
});
test('support references come only from the ordered final provider header',()=>{
 const r=renderer(),run_id='1'.repeat(32),attempt_id='2'.repeat(32),id='a'.repeat(32);
 const emit=(seq,kind,data)=>r.send({type:'event',event:{run_id,seq,kind,data}});
 function failed(request_id,additional,status=503){
  r.send({type:'reset-run'});
  emit(1,'budget.model_call.started',{attempt_id,at_ms:1000});
  emit(2,'model.http_response',{status:503,request_id});
  if(additional)emit(3,...additional);
  emit(4,'budget.model_call.finished',{attempt_id,at_ms:1100,was_started:true});
  emit(5,'run.failed',{reason:'provider_http_error',status,request_id:id});
  const card=r.dom.window.document.getElementById('run-failure');
  const diagnostics=card.querySelector('details pre');
  if(diagnostics)assert.equal(diagnostics.parentElement.open,false);
  return card.textContent;
 }
 try{
  for(const ref of [id,'req_'+id,'ABCDEF12-abcd-1234-5678-abcdef123456'])
   assert.ok(failed(ref).includes('Provider request ID: '+ref));
  failed(id);
  const detail=r.dom.window.document.querySelector('#run-failure details');
  const copy=detail.querySelector('button');
  assert.equal(copy.textContent,'Copy diagnostics');
  const safe='HTTP 503\nFinished UTC: 1970-01-01T00:00:01.100Z\nDuration: 100 ms\nProvider request ID: '+id;
  assert.equal(detail.querySelector('pre').textContent,safe);
  detail.querySelector('pre').textContent+=' PRIVATE';
  copy.click();
  assert.equal(r.posted.at(-1).type,'copy');
  assert.equal(r.posted.at(-1).text,safe);
  r.send({type:'copy-result',ticket:r.posted.at(-1).ticket,success:true});
  assert.equal(copy.textContent,'Copied');
  failed('Bearer '+id);
  const before=r.posted.length;
  copy.click();assert.equal(r.posted.length,before);
  r.dom.window.document.querySelector('#run-failure details button').click();
  assert.equal(r.posted.at(-1).text,safe.split('\nProvider request ID')[0]);
  for(const ref of [undefined,null,[id],id+'x','Bearer '+id,'<script>',id+'\n'])
   assert.doesNotMatch(failed(ref),/Provider request ID/);
  assert.doesNotMatch(failed(id,null,429),/Provider request ID/);
  assert.doesNotMatch(failed(id,['model.http_response',{status:503}]),/Provider request ID/);
  assert.doesNotMatch(failed(id,['budget.model_call.started',{attempt_id:'3'.repeat(32),at_ms:1050}]),/Provider request ID/);
  const worker=['worker.model.provider_error',{attempt_id,generation:'4'.repeat(32),status:503,code:'model_unavailable',request_id:'b'.repeat(32)}];
  assert.ok(failed(id,worker).includes('Provider request ID: '+id));
  assert.doesNotMatch(failed(undefined,worker),/Provider request ID/);
 }finally{r.dom.window.close();}
});
test('worker provider HTTP observations do not cross runs, newer responses or history resets',()=>{
 const r=renderer(),doc=r.dom.window.document,first='1'.repeat(32),second='2'.repeat(32),missing='3'.repeat(32);
 const response=(run_id,status)=>r.send({type:'event',event:{run_id,kind:'model.http_response',data:{status}}});
 const failed=(run_id=first,reason='provider_failure')=>{r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason}}});return doc.getElementById('run-failure').textContent;};
 try{
  response(first,503);response(second,501);assert.match(failed(first),/Last recorded provider response: HTTP 503/);assert.match(failed(second),/Last recorded provider response: HTTP 501/);assert.ok(!failed(missing).includes('Last recorded provider response'));
  response(first,200);assert.ok(!failed().includes('Last recorded provider response'));
  for(const status of ['503',null,{},99,600]){response(first,503);response(first,status);assert.ok(!failed().includes('Last recorded provider response'));}
  response(first,503);assert.ok(!failed(first,'agent_error').includes('Last recorded provider response'));
  for(const reset of [{type:'workspace-clear'},{type:'reset-run'},{type:'history',history:[]},{type:'user',text:'A fresh benchmark turn'}]){response(first,503);r.send(reset);assert.ok(!failed().includes('Last recorded provider response'));}
  for(const run_id of [undefined,'',null,'private-fixture-key']){response(run_id,503);assert.ok(!failed(run_id).includes('Last recorded provider response'));}
 }finally{r.dom.window.close();}
});
test('late provider diagnostics cannot replace the current attempt or worker generation',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='1'.repeat(32);
 const event=(seq,kind,data)=>r.send({type:'event',event:{seq,kind,run_id,data}});
 const previous={attempt_id:'2'.repeat(32),generation:'3'.repeat(32)};
 const current={attempt_id:'4'.repeat(32),generation:'5'.repeat(32)};
 const failed=(reason='provider_failure')=>{
  event(20,'run.failed',{reason});
  return doc.getElementById('run-failure').textContent;
 };
 try{
  event(1,'worker.model.dispatching',previous);
  event(2,'worker.model.provider_error',{...previous,status:503});
  event(3,'budget.model_call.started',{attempt_id:current.attempt_id});
  assert.doesNotMatch(failed(),/503/);
  event(4,'worker.model.dispatching',current);
  event(5,'model.http_response',{status:400});
  event(6,'worker.model.provider_error',{...current,status:400,code:'context_length_exceeded'});
  event(7,'worker.model.provider_error',{...current,generation:previous.generation,status:503});
  event(8,'worker.model.provider_error',{...previous,status:429,code:'insufficient_quota'});
  event(9,'worker.model.request_timeout',{...previous,source:'deadline',phase:'response_headers'});
  event(2,'model.http_response',{status:503});
  assert.match(failed(),/context limit/);
  assert.doesNotMatch(failed('deadline'),/waiting for response headers/);
  event(10,'model.http_response',{status:200});
  assert.doesNotMatch(failed(),/context limit|503|429/);
 }finally{r.dom.window.close();}
});

test('a recorded worker context limit identifies the failed model request',()=>{
 const r=renderer(),doc=r.dom.window.document,run='1'.repeat(32),otherRun='2'.repeat(32);
 const response=(run_id,status)=>r.send({type:'event',event:{run_id,kind:'model.http_response',data:{status}}});
 const diagnostic=(run_id=run,extra={})=>r.send({type:'event',event:{run_id,kind:'worker.model.provider_error',data:{status:400,code:'context_length_exceeded',attempt_id:'3'.repeat(32),generation:'4'.repeat(32),...extra}}});
 const failed=(run_id=run,reason='provider_failure')=>{
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason}}});
  return doc.getElementById('run-failure').textContent;
 };
 const message=/The model rejected this request because it exceeds the context limit/;
 try{
  response(run,400);response(otherRun,400);
  diagnostic(otherRun);assert.doesNotMatch(failed(),message);
  diagnostic(run,{status:429});assert.doesNotMatch(failed(),message);
  diagnostic(run,{code:'private provider code'});assert.doesNotMatch(failed(),message);
  diagnostic(run,{attempt_id:'',generation:'unchecked'});assert.doesNotMatch(failed(),message);
  diagnostic(run,{message:'private provider body',request_id:'private request ID'});
  const shown=failed();assert.match(shown,message);assert.match(shown,/Last recorded provider response: HTTP 400/);
  assert.doesNotMatch(shown,/private provider body|private request ID/);
  assert.doesNotMatch(failed(run,'deadline'),message);
  response(run,503);assert.doesNotMatch(failed(),message);
  response(run,400);assert.doesNotMatch(failed(),message);
  diagnostic();r.send({type:'history',history:[]});assert.doesNotMatch(failed(),message);
  // The typed failure also supplies the status when no request-ID event exists.
  diagnostic();const withoutHeaders=failed();
  assert.match(withoutHeaders,message);assert.match(withoutHeaders,/Last recorded provider response: HTTP 400/);
 }finally{r.dom.window.close();}
});

test('a worker capability rejection stays with the same run and model attempt',()=>{
  const r=renderer(),doc=r.dom.window.document,run='1'.repeat(32),otherRun='2'.repeat(32),initialPosts=r.posted.length;
  const binding={attempt_id:'3'.repeat(32),generation:'4'.repeat(32)};
  const event=(kind,data,run_id=run)=>r.send({type:'event',event:{kind,run_id,data}});
  const diagnostic=(data={},run_id=run)=>event('worker.model.provider_error',{...binding,status:501,code:'unsupported_capability',...data},run_id);
  const failed=(reason='provider_failure')=>{
    event('run.failed',{reason,message:'private provider body'});
    return doc.getElementById('run-failure').textContent;
  };
  const message=/The model provider rejected a capability required for this run/;
  try{
    diagnostic({},otherRun);assert.doesNotMatch(failed(),message);
    event('model.http_response',{status:501});
    for(const invalid of [{code:'unknown_capability'},{status:400},{attempt_id:'invalid'},{generation:''}]){
      diagnostic(invalid);const generic=failed();
      assert.match(generic,/Last recorded provider response: HTTP 501/);assert.doesNotMatch(generic,message);
    }
    // Restoring the typed record is sufficient even with no HTTP header observation.
    r.send({type:'history',history:[]});diagnostic();
    assert.doesNotMatch(failed('deadline'),message);
    const shown=failed();assert.match(shown,message);assert.match(shown,/Last recorded provider response: HTTP 501/);
    assert.doesNotMatch(shown,/private provider body|[34]{32}/);
    event('model.http_response',{status:501});assert.doesNotMatch(failed(),message);
    diagnostic();event('model.http_response',{status:200});assert.doesNotMatch(failed(),message);
    diagnostic();event('worker.model.dispatching',{...binding,attempt_id:'5'.repeat(32)});
    assert.doesNotMatch(failed(),/required for this run|Last recorded provider response/);
    assert.equal(doc.querySelector('#history .assistant'),null);assert.equal(r.posted.length,initialPosts);
  }finally{r.dom.window.close();}
});

test('model timeout review guidance follows matching operation snapshots',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='1'.repeat(32);
 try{
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'worker.model.request_timeout',data:{
   attempt_id:'2'.repeat(32),generation:'3'.repeat(32),phase:'request_send',source:'native_operation'}}});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'deadline'}}});
  const card=doc.getElementById('run-failure');
  const cmd={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify(processOutcomeFixture())};
  r.send({type:'operations',operations:[{...cmd,run_id:'another'}]});
  assert.doesNotMatch(card.textContent,/Review the recorded/);
  r.send({type:'operations',operations:[cmd]});
  assert.match(card.textContent,/Review the recorded actions/);
 }finally{r.dom.window.close();}
});

test('recorded worker request timeouts explain live and restored deadline failures',()=>{
 const phases=[
  ['request_send','The model request timed out while xMind was sending it.'],
  ['response_headers','The model request timed out while waiting for response headers.'],
  ['response_body','The model request timed out while waiting for response data.']
 ];
 const cases=[
  [{},'The model request timed out before it completed.'],
  ...phases.flatMap(([phase,message])=>['native_operation','deadline'].map(source=>[{phase,source},message]))
 ];
 for(const restored of [false,true])for(const [details,message] of cases){
  const r=renderer(),doc=r.dom.window.document,run='1'.repeat(32),initialPosts=r.posted.length;
  const history=[{id:'msg_1',role:'user',data:{content:'Build the project'}}];
  try{
   r.send(restored?{type:'history',history}:{type:'user',text:'Build the project'});
   doc.getElementById('prompt').value='Keep my unsent follow-up';
   const card=doc.getElementById('run-failure');
   r.send({type:'event',event:{run_id:run,kind:'worker.model.request_timeout',data:{attempt_id:'2'.repeat(32),generation:'3'.repeat(32),...details}}});
   assert.equal(card.hidden,true);
   r.send({type:'event',event:{run_id:run,kind:'run.failed',data:{reason:'deadline'}}});
   r.send({type:'transcript',history});
   assert.equal(card.hidden,false);
   assert.ok(card.textContent.includes(message),message);
   assert.doesNotMatch(card.textContent,/Review the recorded|A time limit was reached|[23]{32}|native_operation|request_send|response_headers|response_body/);
   assert.equal(doc.getElementById('prompt').value,'Keep my unsent follow-up');
   assert.equal(doc.querySelector('#history .assistant'),null);
   assert.equal(r.posted.length,initialPosts);
  }finally{r.dom.window.close();}
 }
});

test('request timeout diagnostics stay scoped to valid current deadline records',()=>{
 const r=renderer(),doc=r.dom.window.document,run='1'.repeat(32),otherRun='2'.repeat(32);
 const timeout=(run_id=run,extra={})=>r.send({type:'event',event:{run_id,kind:'worker.model.request_timeout',data:{attempt_id:'3'.repeat(32),generation:'4'.repeat(32),...extra}}});
 const failure=(run_id=run,reason='deadline')=>{
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason}}});
  return doc.getElementById('run-failure').textContent;
 };
 const neutral=/A time limit was reached before this run completed/;
 const requestTimeout=/The model request timed out/;
 const generic=/The model request timed out before it completed/;
 const headers={phase:'response_headers',source:'native_operation'};
 try{
  r.send({type:'event',event:{run_id:run,kind:'worker.model.uncertain',data:{failure_code:'deadline',attempt_id:'3'.repeat(32),generation:'4'.repeat(32)}}});
  assert.match(failure(),neutral);
  timeout(otherRun,headers);assert.match(failure(),neutral);
  timeout('invalid-run',headers);assert.match(failure('invalid-run'),neutral);
  timeout(run,{...headers,attempt_id:''});assert.match(failure(),neutral);
  timeout(run,{...headers,generation:'invalid'});assert.match(failure(),neutral);
  for(const fields of [{phase:headers.phase},{source:headers.source},{...headers,phase:'constructor'},
   {...headers,source:'private source message'},{...headers,phase:['response_headers']}]){
   timeout(run,fields);const shown=failure();
   assert.match(shown,generic);assert.doesNotMatch(shown,/constructor|private source message|while waiting/);
  }
  timeout(run,headers);assert.doesNotMatch(failure(run,'provider_failure'),requestTimeout);
  assert.match(failure(),/timed out while waiting for response headers/);
  r.send({type:'event',event:{run_id:run,kind:'model.http_response',data:{status:200}}});
  assert.match(failure(),neutral);
  timeout(run,headers);
  r.send({type:'event',event:{run_id:run,kind:'worker.model.dispatching',data:{attempt_id:'5'.repeat(32),generation:'4'.repeat(32)}}});
  assert.match(failure(),neutral);
  timeout(run,headers);r.send({type:'reset-run'});assert.match(failure(),neutral);
  timeout(run,headers);r.send({type:'history',history:[]});assert.match(failure(),neutral);
 }finally{r.dom.window.close();}
});

test('a checked local page stays visible when the agent has no final message',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const url='http://127.0.0.1:5173/example';
  const show=(overrides={},id='one')=>r.send({type:'history',history:[
   {role:'assistant',data:{tool_calls:[{id:'one',name:'dev_server',arguments:JSON.stringify({action:'status',port:5173})}]}},
   {role:'tool',data:{tool_call_id:id,content:JSON.stringify({url,http_status:200,state:'ready',port:5173,...overrides})}}
  ]});
  for(const invalid of [{http_status:404},{state:'starting'},{url:'http://127.0.0.1:5173@evil.test/'},{port:8080},{url:'http://127.0.0.1:5173/../foo'}]){
   show(invalid);assert.equal(doc.querySelector('.server-receipt'),null);
  }
  show({},'unrelated');assert.equal(doc.querySelector('.server-receipt'),null);
  show();const link=doc.querySelector('#history>.server-receipt a');assert.equal(link.href,url);
  link.click();assert.equal(r.posted.at(-1).type,'openLink');assert.equal(r.posted.at(-1).url,url);
  const check=()=>doc.querySelector('.server-receipt button'),prompt=doc.querySelector('#prompt');
  const stale=check();show();stale.click();assert.equal(prompt.value,'');
  prompt.value='Keep my draft';check().click();assert.equal(prompt.value,'Keep my draft');
  prompt.value='';check().click();
  assert.equal(prompt.value,'/server status 5173');
  assert.equal(doc.activeElement,prompt);
  assert.equal(r.posted.some(m=>m.type==='send'),false);
 }finally{r.dom.window.close();}
});

test('CantorServe distinguishes missing cache usage from a measured zero',()=>{
  const r=renderer();
  try{
    for(const cached_tokens of [undefined,0,5]){
      const usage={prompt_tokens:10,completion_tokens:2,total_tokens:12,prompt_tokens_details:{cached_tokens}};
      r.send({type:'history',history:[{role:'assistant',data:{content:'Usage test',provider_context:{provider:'cantorserve'},usage}}]});
      const metrics=r.dom.window.document.querySelector('#history .metrics');
      assert.deepEqual([...metrics.children].slice(0,4).map(el=>el.textContent),['In 10','Out 2','Tok 12','Cache '+(cached_tokens??'—')]);
      if(cached_tokens===undefined)assert.match(metrics.children[3].title,/did not report cached input tokens/);
    }
  }finally{r.dom.window.close();}
});

test('POSIX invalid and incomplete responses explain the failure without exposing raw provider data',()=>{
  const r=renderer();
  try{
    for(const [reason,expected] of [['provider_protocol_error',/empty or invalid response/],['provider_incomplete_action',/even after a retry/]]){
      r.send({type:'event',event:{kind:'run.failed',data:{reason,message:'private fixture provider body'}}});
      const card=r.dom.window.document.getElementById('run-failure');
      assert.match(card.textContent,expected);
      assert.doesNotMatch(card.textContent,/private fixture provider body|Execution failed\. Inspect/);
    }
  }finally{r.dom.window.close();}
});

test('split cache counters keep lower bounds out of the hit rate and preserve inclusive totals',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Test'}}],
    turnMetrics:[{first:1,last:1,state:'completed',requests:[
      {input:36,uncached:2,cache_write:13,cache:21,output:5},
      {input:23,uncached:2,input_partial:true,cache:21,output:3},
      {input:100,cache:80,output:1}]}]});
  for(const root of [doc.getElementById('history'),doc.getElementById('inspector-metrics')]){
    const rows=root.querySelectorAll('tbody tr');
    assert.equal(rows[0].cells[1].textContent,'36');
    assert.equal(rows[1].cells[1].textContent,'≥23');
    assert.equal(rows[2].cells[1].textContent,'100');
    assert.match(root.textContent,/Uncached 2 · Cache write 13 · Cache read 21/);
    assert.match(root.textContent,/Uncached 2 · Cache write — · Cache read 21/);
    assert.ok(root.textContent.includes('≥159')&&root.textContent.includes('≥168'));
    assert.ok(root.textContent.includes('74.3%')&&root.textContent.includes('2 of 3 requests'));
  }
  const rows=doc.querySelectorAll('#history tbody tr');
  assert.equal(rows[0].cells[4].textContent,'41');
  assert.equal(rows[1].cells[4].textContent,'≥26');
 }finally{r.dom.window.close();}
});

test('saved turn labels distinguish replies and matched results without trusting prose or tool output',()=>{
 const r=renderer(),doc=r.dom.window.document,session_id='saved';
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Saved'}]});
  const history=[];
  function add(role,data){
   const seq=history.length+1;
   history.push({role,id:'msg_'+seq,seq,data:{content:'I ran the command successfully',...data}});
  }
  function turn(...names){
   const first=history.length+1,requests=[];
   add('user');
   for(const name of names){
    const id='id'+history.length;
    add('assistant',{content:'',tool_calls:[{id,name,arguments:'{}'}]});
    add('tool',{tool_call_id:id,content:'{"error":"PRIVATE"}'});
    requests.push({kind:'tool',status:'completed'});
   }
   add('assistant');requests.push({kind:'reply',status:'completed'});
   return {first,last:history.length,session_id,run_id:'run'+first,state:'completed',requests};
  }
  const turns=[turn(),turn('find_program'),turn('find_program','run_command'),turn('run_command')];
  const show=(turnMetrics,expected)=>{
   r.send({type:'transcript',history,turnMetrics});
   for(const root of [doc.getElementById('inspector-metrics'),doc.getElementById('history')])
    assert.deepEqual([...root.querySelectorAll('.turn-tool-summary')].map(el=>el.textContent),root.id==='inspector-metrics'?[...expected].reverse():expected);
  };
  show(turns,['Direct reply','1 lookup result','1 lookup result · 1 command result','1 command result']);
  history[4].data.tool_call_id='wrong';
  show([{...turns[0],session_id:'other'},turns[1],turns[2],turns[2],{...turns[3],state:'failed'}],[]);
  show([{...turns[0],toolSummary:'PRIVATE',requests:[{},...turns[0].requests]}],[]);
 }finally{r.dom.window.close();}
});
test('saved failures stay visible on their own activity without replaying or trusting tool text',()=>{
 const r=renderer(),doc=r.dom.window.document,session_id='saved';
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Saved'}]});
  const history=['user','tool','tool','user','tool','user'].map((role,i)=>({
    id:'msg_'+(i+1),seq:i+1,role,data:{content:role==='tool'?'PRIVATE TOOL DATA':'Check'}}));
  const failure='provider_incomplete_action';
  const fail=action_error=>({status:'failed',failure,action_error});
  const turns=[[1,3,'invalid_action'],[4,5,'empty'],[6,6,'PRIVATE CODE']].map(([first,last,error])=>({
    first,last,session_id,run_id:'run'+first,state:'failed',failure_reason:failure,
    requests:[{status:'retried',action_error:'empty'},fail(error)]}));
  const show=turnMetrics=>r.send({type:'transcript',history,turnMetrics});
  const labels=()=>[...doc.querySelectorAll('#history .turn-activity > summary')].map(el=>el.textContent);
  show(turns);
  assert.deepEqual(labels(),['Activity · 2 tool results in chat · The final proposal was malformed. xMind skipped it.',
    'Activity · 1 tool result in chat · The model returned an empty final reply.']);
  assert.equal(doc.querySelector('.turn-stop').textContent,'The model returned an empty or incomplete reply.');
  const before=r.posted.length;
  doc.querySelector('.turn-activity > summary').click();
  show([...turns.slice(0,1),{...turns[1],requests:[fail('empty'),{status:'completed'}]},turns[2]]);
  assert.equal(doc.querySelector('.turn-activity').open,true);
  assert.match(labels()[1],/empty or incomplete reply/);
  for(const [error,reason] of [['invalid_sequence','Invalid action sequence'],['invalid_block','Invalid action block'],
       ['invalid_edit','Invalid edit'],['missing_field','Missing action field'],['missing_plan','Missing required plan']]){
    show([{...turns[0],requests:[{status:'retried',action_error:'empty'},fail(error)]},...turns.slice(1)]);
    assert.equal(labels()[0],'Activity · 2 tool results in chat · '+reason+'. xMind skipped this proposal.');
  }
  show([{...turns[0],session_id:'elsewhere'},turns[1],turns[1],{...turns[2],state:'completed'}]);
  assert.deepEqual(labels(),['Activity','Activity']);
  assert.equal(doc.querySelector('.turn-stop'),null);
  assert.equal(r.posted.length,before);
 }finally{r.dom.window.close();}
});
test('every public stop code has a fixed explanation even without a model request',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const reasons=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../doc/session-usage-v1.schema.json'),'utf8'))
    .definitions.turn.properties.failure_reason.enum;
  for(const reason of reasons){
   r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
     turnMetrics:[{first:7,last:7,state:'failed',failure_reason:reason,message:'PRIVATE',requests:[]}]});
   const body=doc.querySelector('#inspector-metrics .turn-usage .usage-body');
   assert.ok(body.children.length>=2,reason);
   if(reason==='server_browser_disabled')assert.match(body.textContent,/unavailable during this turn/);
   if(reason==='port_in_use')assert.match(body.textContent,/port was already in use/);
   if(reason==='already_started_use_status')assert.match(body.textContent,/server was already running/);
   assert.doesNotMatch(body.textContent,/PRIVATE/);
   assert.ok(!body.textContent.includes(reason),reason);
   r.send({type:'event',event:{kind:'run.failed',data:{reason,message:'PRIVATE'}}});
   const card=doc.getElementById('run-failure');
   assert.doesNotMatch(card.textContent,/Execution failed\. Inspect|PRIVATE/,reason);
  }
 }finally{r.dom.window.close();}
});

test('turn stop explanations survive history refresh without blaming a completed request',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=(failure_reason,state='failed',requests=[{kind:'tool',status:'completed'}])=>
   r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
     turnMetrics:[{first:7,last:7,state,failure_reason,requests}]});
  for(const [code,phrase] of [['repeated_read','same unchanged page'],['repeated_edit_conflict','same edit'],['repeated_command','same command'],['provider_incomplete_action','incomplete reply']]){
   show(code);
   for(const root of [doc.getElementById('history'),doc.getElementById('inspector-metrics')]){
    assert.ok(root.querySelector('.turn-usage .usage-body').textContent.includes(phrase));
    assert.ok(!root.querySelector('.request-meta').textContent.includes(phrase));
   }
  }
  show('requested_source_unavailable','failed',[]);
  assert.match(doc.getElementById('inspector-metrics').textContent,/requested source file/);
  show('attachment_required','failed',[]);
  assert.match(doc.getElementById('inspector-metrics').textContent,/No file was attached/);
  for(const reason of ['PRIVATE','constructor',['repeated_read'],undefined]){
   show(reason);
   assert.doesNotMatch(doc.body.textContent,/PRIVATE|constructor|same unchanged page/);
  }
  show('repeated_read','completed');
  assert.doesNotMatch(doc.body.textContent,/same unchanged page/);
 }finally{r.dom.window.close();}
});

test('request limits stay on the correct attempt through retries in both metrics views',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const limits={idle_ms:90000,deadline_ms:300000,run_ms:600000,remaining_ms:510000};
  r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
    turnMetrics:[{first:7,last:7,state:'failed',requests:[
      {status:'retried',kind:'retry',limits:{...limits,first_output_ms:180000}},
      {status:'completed',limits:{...limits,remaining_ms:1}},
      {status:'completed',limits:{...limits,idle_ms:'PRIVATE'}},
      {status:'completed'},
      {status:'failed',failure:'provider_timeout',timeout_kind:'idle',idle_ms:90000,deadline_ms:10000,
       limits:{...limits,remaining_ms:10000,deadline_ms:10000}},
      {status:'continued',failure:'provider_timeout',phase:'response_body',received_output:true,ttft:0},
      {status:'continued'},
      {status:'completed',limits:{...limits,run_ms:1800000,remaining_ms:1710000}},
      {status:'completed',limits:{...limits,run_ms:3600001}},
      {status:'completed',limits:{...limits,run_ms:1800000,remaining_ms:1710000,deadline_ms:900001}},
      {status:'completed',limits:{...limits,run_ms:2700000,remaining_ms:2600000,deadline_ms:900000}}]}]});
  for(const root of [doc.getElementById('history'),doc.getElementById('inspector-metrics')]){
   const rows=root.querySelectorAll('.request-meta');
   assert.ok(rows[0].textContent.includes('First output limit 3m 0.0s · Idle limit 1m 30.0s · Call limit 5m 0.0s · Run limit 10m 0.0s · Remaining at dispatch 8m 30.0s'));
   for(const i of [1,2,3])assert.doesNotMatch(rows[i].textContent,/limit|PRIVATE|dispatch/);
   assert.equal(rows[4].textContent.split('Call limit').length,2);
   assert.match(rows[5].textContent,/Continued · Provider timeout.*Reading response · Partial output/);
   assert.doesNotMatch(rows[6].textContent,/timeout|Partial output/);
   assert.match(rows[7].textContent,/Run limit 30m 0.0s · Remaining at dispatch 28m 30.0s/);
   for(const i of [8,9])assert.doesNotMatch(rows[i].textContent,/limit|dispatch/);
   assert.match(rows[10].textContent,/Call limit 15m 0.0s · Run limit 45m 0.0s/);
   assert.ok(rows[4].textContent.includes('Call limit 10.00s · Run limit 10m 0.0s · Remaining at dispatch 10.00s'));
  }
 }finally{r.dom.window.close();}
});

test('plan retries retain their transport and reason on reload',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const requests=['json','stream'].map(retry_format=>({status:'retried',kind:'retry',
   action_error:'missing_plan',retry_reason:'incomplete_action',retry_format,ms:500}));
  r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Plan first'}}],
    turnMetrics:[{first:7,last:7,state:'failed',requests}]});
  for(const selector of ['#history .request-meta','#inspector-metrics .request-meta']){
   const rows=doc.querySelectorAll(selector);
   assert.match(rows[0].textContent,/Missing required plan · JSON retry/);
   assert.match(rows[1].textContent,/Missing required plan · Streaming retry/);
  }
 }finally{r.dom.window.close();}
});

test('long metrics keep complete totals and reveal older reports without rendering intervening requests',()=>{
 const r=renderer(),doc=r.dom.window.document,panel=doc.getElementById('inspector-metrics');
 const rows=()=>[...panel.querySelectorAll('details.turn-usage')];
 const more=()=>panel.querySelector('.older-turns');
 const turns=Array.from({length:115},(_,i)=>({first:i+1,last:i+1,state:'completed',session_id:'one',
   requests:[{status:'completed',input:1,output:2,cache:i===4?null:0,ms:1000,ttft:i===1?999:1}]}));
 const show=turnMetrics=>r.send({type:'history',history:[],turnMetrics});
 try{
  show(turns);
  assert.equal(rows().length,50);
  assert.equal(panel.querySelectorAll('table').length,50);
  assert.match(panel.textContent,/Turns115Requests115/);
  assert.match(panel.textContent,/Total tokens345/);
  const jump=panel.querySelector('.request-timing button'),oldMore=more();
  jump.click();
  assert.equal(rows().length,51);
  assert.equal(doc.activeElement.closest('details').dataset.turn,'2');
  panel.querySelector('.usage-gaps button').click();
  assert.equal(doc.activeElement.closest('details').dataset.turn,'5');
  assert.deepEqual(rows().slice(-2).map(d=>d.dataset.turn),['5','2']);
  more().click();assert.equal(rows().length,102);
  show(turns);
  assert.equal(rows().length,102);
  assert.deepEqual(rows().filter(d=>d.open).map(d=>d.dataset.turn),['5','2']);
  more().click();assert.equal(more(),null);
  assert.deepEqual(rows().map(d=>Number(d.dataset.turn)),turns.map(t=>t.first).reverse());
  show(turns.map(t=>({...t,session_id:'two'})));
  jump.click();oldMore.click();
  assert.equal(rows().length,50);assert.ok(rows().every(d=>!d.open));
  assert.equal(panel.querySelectorAll('table').length,50);
 }finally{r.dom.window.close();}
});

test('session timing pairs recorded durations and jumps to the slowest request across turns',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const message={type:'history',history:[{role:'user',seq:7,data:{content:'Check'}},{role:'user',seq:9,data:{content:'Again'}}],
    turnMetrics:[{first:7,last:7,state:'completed',requests:[
      {status:'retried',kind:'retry',ms:1000,ttft:0},
      {status:'completed',kind:'reply',ms:216904,ttft:214002}]},
      {first:9,last:9,state:'cancelled',requests:[{status:'unconfirmed',ms:21350}]}]};
  r.send(message);
  const panel=doc.getElementById('inspector-metrics');
  const split=panel.querySelector('.request-timing');
  assert.deepEqual([...split.querySelectorAll('dd')].map(el=>el.textContent),['3m 34.0s','3.90s']);
  assert.match(split.textContent,/2 of 3 requests/);
  const jump=split.querySelector('.timing-jump');
  assert.match(jump.textContent,/3m 34.0s · Turn 1 \/ #2/);
  jump.click();
  const turns=panel.querySelectorAll('details.turn-usage');
  assert.equal(turns[0].open,false);
  assert.equal(turns[1].open,true);
  assert.equal(doc.activeElement,turns[1].querySelectorAll('.request-meta')[1]);
  assert.equal(doc.querySelector('#history tfoot td:nth-last-child(2)').textContent,'3m 34.0s');
  assert.ok(!r.posted.some(item=>item.type==='select-run'));
 }finally{r.dom.window.close();}
});

test('missing or impossible first-token times do not invent latency or negative generation time',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
    turnMetrics:[{first:7,last:7,state:'failed',requests:[{ms:123,ttft:124},{ms:77},{ttft:-1}]}]});
  const split=doc.querySelector('#inspector-metrics .request-timing');
  assert.match(split.textContent,/0 of 3 requests/);
  assert.equal(split.querySelector('button,dd'),null);
  assert.equal(doc.querySelector('#history tbody tr td:nth-last-child(2)').textContent,'—');
  assert.equal(doc.querySelector('#history tfoot td:nth-last-child(2)').textContent,'—');
 }finally{r.dom.window.close();}
});

test('rejected streams keep measured latency distinct from unknown on reload',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
    turnMetrics:[{first:7,last:7,state:'completed',requests:[
      {status:'retried',kind:'retry',action_error:'invalid_edit',retry_reason:'incomplete_action',retry_format:'stream',ttft:1250,ms:2200},
      {status:'retried',kind:'retry',action_error:'empty',retry_reason:'incomplete_action',retry_format:'json',ms:500},
      {status:'completed',kind:'reply',ttft:0,ms:800}]}]});
  const rows=doc.getElementById('history').querySelectorAll('tbody tr');
  const meta=doc.getElementById('inspector-metrics').querySelectorAll('.request-meta');
  assert.equal(doc.querySelector('#history tfoot td:nth-last-child(2)').textContent,'≥1.25s');
  for(const [i,expected] of ['1.25s','—','0.00s'].entries()){
   assert.equal(rows[i].querySelectorAll('td')[4].textContent,expected);
   assert.ok(meta[i].textContent.includes('TTFT '+expected));
  }
 }finally{r.dom.window.close();}
});

test('request details distinguish timeout evidence and partial cache coverage across both views',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=last=>r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
   turnMetrics:[{first:7,last:7,state:'failed',requests:[
    {input:8,cache:2,status:'completed',phase:'response_headers',failure:'provider_timeout'},
    {input:4,cache:0,status:'retried',kind:'retry'},
    {input:3,cache:4,status:'failed',...last}]}]});
  const roots=[doc.getElementById('history'),doc.getElementById('inspector-metrics')];
  show({failure:'provider_timeout',timeout_kind:'idle',idle_ms:60000,deadline_ms:300000,
    phase:'response_headers',response_format:'json',received_output:false});
  for(const root of roots){
   const rows=root.querySelectorAll('.request-meta');
   assert.doesNotMatch(rows[0].textContent,/Waiting for headers/);
   assert.match(rows[2].textContent,/Idle limit 1m 0.0s · Call limit 5m 0.0s · JSON response · Waiting for headers · No model output/);
   assert.match(root.textContent,/Cache rate based on 2 of 3 requests/);
   assert.match(root.textContent,/16\.7%/);
   assert.match(root.textContent,/≥2/);
  }
  for(const [status,code,label] of [[429,'insufficient_quota','Quota exhausted'],[429,'rate_limit_exceeded','Rate limited'],
    [429,'concurrency_limit_exceeded','Concurrency limit'],
    [503,'model_unavailable','Model unavailable'],[503,'service_unavailable','Service unavailable'],[400,'context_length_exceeded','Context limit'],
    [401,'invalid_api_key','Invalid API key'],[404,'model_not_found','Model not found'],[501,'unsupported_capability','Unsupported capability']]){
   show({failure:'provider_http_error',http_status:status,provider_error_code:code});
   for(const root of roots)assert.ok(root.textContent.includes('HTTP '+status+' · '+label));
  }
  const retry=1900000000001,local=new Date(1900000001000).toLocaleString();
  for(const http_status of [429,503]){
   show({failure:'provider_http_error',http_status,retry_at_ms:retry});
   for(const root of roots){
    const rows=root.querySelectorAll('.request-meta');
    assert.ok(rows[2].textContent.includes('Retry after '+local+' (local time)'));
    assert.doesNotMatch(rows[0].textContent+rows[1].textContent,/Retry after/);
   }
  }
  for(const fields of [{http_status:401},{provider_error_code:'insufficient_quota',http_status:429},
    {retry_at_ms:'PRIVATE'},{retry_at_ms:0},{retry_at_ms:253402300800000},{retry_at_ms:1.5}]){
   show({failure:'provider_http_error',http_status:503,retry_at_ms:retry,...fields});
   for(const root of roots)assert.doesNotMatch(root.textContent,/Retry after|Invalid Date|PRIVATE/);
  }
  show({failure:'provider_http_error',http_status:503,provider_error_code:'insufficient_quota'});
  for(const root of roots)assert.doesNotMatch(root.textContent,/Quota exhausted|Model unavailable/);
  show({failure:'provider_timeout',phase:'PRIVATE',response_format:'PRIVATE',received_output:'false',idle_ms:60000});
  for(const root of roots)assert.doesNotMatch(root.textContent,/PRIVATE|No model output|Idle limit|JSON response|Quota exhausted/);
 }finally{r.dom.window.close();}
});

test('command correction counts the rejected draft exactly once in both metrics views',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  // Sanitized counters from the live five-request command recovery.
  const requests=[['tool',4851,82],['tool',5079,62],['retry',5096,237],['tool',4483,103],['reply',4172,128]]
   .map(([kind,input,output])=>({kind,status:kind==='retry'?'retried':'completed',input,output,cache:0}));
  const history=[{role:'user',seq:1,data:{content:'Check'}},
   {role:'assistant',seq:8,data:{content:'Done',usage:{prompt_tokens:4172,completion_tokens:128}}}];
  const message={type:'history',history,turnMetrics:[{first:1,last:8,state:'completed',requests}]};
  r.send(message);r.send(message);
  const turn=doc.querySelector('#history .turn-usage'),panel=doc.querySelector('#editor-metrics > #inspector-metrics');
  turn.querySelector('summary').click();
  assert.deepEqual([...turn.querySelectorAll('.turn-counts span')].slice(0,4).map(el=>el.textContent),
   ['In 23,681','Out 612','Cache 0','Total 24,293']);
  for(const root of [turn,panel]){
   const rows=root.querySelectorAll('.request-meta');
   assert.equal(rows.length,5);
   assert.match(rows[2].textContent,/Retried/);
   assert.equal([...rows].filter(row=>row.textContent.includes('Retried')).length,1);
  }
  const totals=Object.fromEntries([...panel.querySelectorAll('dt')].map(el=>[el.textContent,el.nextElementSibling.textContent]));
  assert.equal(totals.Retries,'1');assert.match(panel.textContent,/24,293/);
 }finally{r.dom.window.close();}
});

test('turn totals include retries, preserve reported cache zero and expand per request',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const panel=doc.querySelector('#editor-metrics > #inspector-metrics');assert.ok(panel);
  const history=[{role:'user',seq:292,data:{content:'Check CLI'}},{role:'assistant',seq:295,data:{content:'Passed',elapsed_ms:31985,usage:{prompt_tokens:4705,completion_tokens:48}}}];
  const turnMetrics=[{first:292,last:295,state:'completed',requests:[{kind:'retry',input:5039,output:183,cache:4744},{kind:'tool',input:5093,output:181,cache:0,ms:44262},{kind:'reply',input:4705,output:48,cache:0,ms:31985}]}];
  r.send({type:'history',history,turnMetrics});
  const detail=doc.querySelector('#history .turn-usage');assert.ok(detail);assert.equal(detail.open,false);
  assert.deepEqual([...detail.querySelectorAll('.turn-counts span')].map(n=>n.textContent),['In 14,837','Out 412','Cache 4,744','Total 15,249','Model ≥1m 16.2s']);
  detail.querySelector('summary').click();assert.ok(detail.open);assert.equal(detail.querySelectorAll('tbody tr').length,3);
  assert.equal(detail.querySelector('tbody tr:last-child td:nth-child(4)').textContent,'0');
  assert.match(panel.textContent,/15,249/);assert.match(panel.textContent,/32.0%/);
  turnMetrics[0].elapsed_ms=121000;
  r.send({type:'transcript',history,turnMetrics});assert.ok(doc.querySelector('#history .turn-usage').open);
  assert.match(panel.textContent,/2m 1.0s/);
  r.send({type:'history',history:[]});assert.ok(!panel.textContent.includes('15,249'));
 }finally{r.dom.window.close();}
});

test('timeout distinguishes interrupted model output from silence without exposing provider text',()=>{
 const r=renderer();
 try{
   const failure=data=>{
     r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_timeout',message:'SECRET',...data}}});
     const text=r.dom.window.document.getElementById('run-failure').textContent;
     assert.doesNotMatch(text,/SECRET/);
     return text;
   };
   assert.match(failure({timeout_kind:'deadline',received_output:true,deadline_ms:300000}),/time limit \(300s\).*partial output/);
   assert.match(failure({timeout_kind:'idle',received_output:false,idle_ms:60000}),/stopped making progress \(60s\).*No model output/);
   assert.match(failure({timeout_kind:'idle',idle_ms:60000,phase:'response_headers',response_format:'json',received_output:false}),
     /waiting for response headers.*single JSON response.*No model output/);
   assert.match(failure({phase:'response_body',received_output:true}),/reading the response body.*partial output/);
   assert.match(failure({phase:'request_send'}),/sending the request/);
   assert.doesNotMatch(failure({phase:'SECRET',response_format:['json']}),/single JSON|headers/);
   assert.doesNotMatch(failure({}),/No model output|partial output/);
 }finally{r.dom.window.close();}
});

test('read-only skill review hides attachments and keeps shortcuts local',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt');
 try{
  r.send({type:'skills',readOnly:true,catalogue:{skills:[{id:'manual',name:'Review',model_invocable:true}]}});
  assert.equal(d.querySelector('#skill-list button').hidden,true);
  assert.match(d.getElementById('skills-status').textContent,/cannot attach/);
  p.focus();p.value='/skills manual';p.dispatchEvent(new w.Event('input'));
  assert.match(d.getElementById('command-suggestions').textContent,/Read only/);
  d.getElementById('send').click();assert.equal(p.value,'');
  assert.ok(d.getElementById('skills-view').open);
  assert.ok(!r.posted.some(m=>['send','skills-change'].includes(m.type)));
 }finally{r.dom.window.close();}
});
test('skill shortcuts only inspect the current catalogue and never attach or send',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),list=d.getElementById('command-suggestions');
 const type=value=>{p.value=value;p.dispatchEvent(new w.Event('input'));};
 const enter=()=>p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
 const skills=[{id:'review.v2',name:'<img>Review',model_invocable:false},{id:'other',name:'Other',model_invocable:true}];
 try{
  p.focus();type('/ski');
  r.send({type:'command-options',ticket:r.posted.at(-1).ticket,commands:[{id:'SKILLS',description:'shadow'}]});
  assert.equal(list.querySelectorAll('[role=option]').length,0);
  r.send({type:'skills',catalogue:{skills},selection:{ids:['other'],editable:true}});
  assert.match(list.textContent,/Review workspace guides/);assert.doesNotMatch(list.textContent,/shadow/);
  type('/skills ');assert.match(list.textContent,/Other · Attached/);
  type('/skills rev');assert.equal(list.querySelectorAll('[role=option]').length,1);assert.equal(list.querySelector('img'),null);
  enter();assert.equal(p.value,'/skills review.v2');assert.equal(d.getElementById('skills-view').open,false);
  r.send({type:'skills-clear'});enter();assert.equal(p.value,'/skills review.v2');assert.match(d.getElementById('status').textContent,/unavailable/);
  r.send({type:'skills',catalogue:{skills},selection:{ids:[],editable:true}});
  enter();assert.equal(p.value,'');assert.ok(d.getElementById('skills-view').open);
  assert.equal(d.activeElement,d.querySelector('.skill-row'));
  assert.equal(r.posted.some(m=>['send','skills-change','skills-refresh'].includes(m.type)),false);
 }finally{w.close();}
});
test('MCP shortcut opens settings without peer calls or model submission',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt');
 try{
  const advanced=d.createElement('details');d.getElementById('provider-settings').append(advanced);
  advanced.append(d.getElementById('mcp-settings'));
  let keyFocus=0;d.getElementById('provider-key').addEventListener('focus',()=>keyFocus++);
  p.focus();p.value='/mc';p.dispatchEvent(new w.Event('input'));
  r.send({type:'command-options',ticket:r.posted.at(-1).ticket,commands:[{id:'MCP',description:'shadow'}]});
  const options=d.querySelectorAll('#command-suggestions [role=option]');assert.equal(options.length,1);
  options[0].click();assert.equal(p.value,'/mcp');assert.equal(d.getElementById('provider-settings').open,false);
  const count=r.posted.length;
  d.getElementById('send').click();assert.equal(advanced.open,true);assert.equal(keyFocus,0);
  assert.equal(d.activeElement,d.getElementById('mcp-settings'));
  assert.equal(p.value,'');assert.deepEqual(r.posted.slice(count).map(m=>m.type),['mcp-refresh','connections-refresh']);
 }finally{w.close();}
});
test('local help lists only available actions, rejects shadowing and inserts without sending',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),guide=d.getElementById('command-help');
 const type=value=>{p.value=value;p.dispatchEvent(new w.Event('input'));};
 const enter=()=>p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
 try{
  p.focus();type('/he');const old=r.posted.at(-1).ticket;
  r.send({type:'command-options',ticket:old,commands:[{id:'HELP',description:'spoof'}]});
  assert.doesNotMatch(d.getElementById('command-suggestions').textContent,/spoof/);
  enter();assert.equal(p.value,'/help');assert.equal(guide.open,false);
  enter();assert.ok(guide.open);
  const ticket=r.posted.at(-1).ticket;
  r.send({type:'command-options',ticket:old,servers:true,checks:true});
  assert.doesNotMatch(guide.textContent,/server check/);
  r.send({type:'command-options',ticket,servers:true,commands:[{id:'Metrics',description:'spoof'},{id:'build',description:'<img>build'},{id:'build'}]});
  assert.match(guide.textContent,/server status 5173/);assert.doesNotMatch(guide.textContent,/spoof|server input|server check/);
  assert.equal(guide.querySelector('img'),null);
  const buttons=[...guide.querySelectorAll('button')];
  assert.equal(buttons.filter(b=>b.textContent==='/build').length,1);
  buttons.find(b=>b.textContent==='/server status').click();
  assert.equal(p.value,'/server status ');assert.equal(guide.open,false);
  type('/help');d.getElementById('send').click();assert.equal(guide.open,true);
  r.send({type:'workspace-clear'});assert.equal(guide.open,false);
  assert.equal(r.posted.filter(m=>m.type==='send').length,0);
 }finally{w.close();}
});
test('slash menu filters, inserts without sending and ignores a stale response or IME Enter',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),list=d.getElementById('command-suggestions');
 const type=value=>{p.value=value;p.dispatchEvent(new w.Event('input'));};
 const press=(key,extra={})=>p.dispatchEvent(new w.KeyboardEvent('keydown',{key,cancelable:true,...extra}));
 try{
  p.focus();type('/');const ticket=r.posted.at(-1).ticket;assert.equal(r.posted.at(-1).type,'discover-commands');
  press('Enter');assert.equal(p.value,'/');
  r.send({type:'command-options',ticket,servers:true,commands:[{id:'server'},{id:'review/security',description:'<img onerror=bad>'},{id:'review/security'},{id:'bad space'}]});
  assert.deepEqual([...list.querySelectorAll('[role=option] strong')].map(el=>el.textContent),
    ['/metrics','/usage','/server','/help','/new','/mcp','/review/security']);
  assert.equal(list.querySelector('img'),null);
  type('/ser');press('Enter');assert.equal(p.value,'/server ');assert.equal(list.querySelectorAll('[role=option]').length,4);
  press('ArrowDown');press('Tab');assert.equal(p.value,'/server status ');assert.equal(list.hidden,true);
  press('Enter',{isComposing:true});assert.equal(r.posted.some(m=>m.type==='send'),false);
  type('/');const next=r.posted.at(-1).ticket;press('Escape');r.send({type:'command-options',ticket:next,servers:true});assert.equal(list.hidden,true);
  type('/rev');r.send({type:'command-options',ticket:r.posted.at(-1).ticket,commands:[{id:'review/security'}]});
  list.querySelector('[role=option]').click();assert.equal(p.value,'/review/security ');assert.equal(list.hidden,true);
  assert.equal(r.posted.some(m=>m.type==='send'),false);
  type('/server ');r.send({type:'command-options',ticket:r.posted.at(-1).ticket,servers:true,checks:true});
  assert.equal(list.querySelectorAll('[role=option]').length,6);
  r.send({type:'workspace-clear'});assert.equal(list.hidden,true);
 }finally{w.close();}
});

test('busy commands wait for a fresh Send while escaped prompts and receipt checks stay available',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),button=()=>d.getElementById('send');
 const type=text=>{p.value=text;p.dispatchEvent(new w.Event('input'));};
 const enter=()=>p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
 const sends=()=>r.posted.filter(m=>m.type==='send');
 try{
  r.send({type:'sessions',selected:'current',sessions:[{id:'current',title:'Current'}]});
  r.send({type:'capabilities',execution:true,models:[{id:'model'}],model:'model'});
  r.send({type:'status',text:'running'});
  for(const command of ['/server status 5173','/review/security src']){
   type(command);assert.equal(button().disabled,true);
   assert.match(button().title,/finish/i);
   assert.equal(d.getElementById('command-wait').hidden,false);
   button().click();enter();assert.equal(p.value,command);assert.equal(sends().length,0);
  }
  type('//review/security src');assert.equal(button().textContent,'Queue ↑');
  assert.equal(d.getElementById('command-wait').hidden,true);
  r.send({type:'status',text:'completed'});
  r.send({type:'runs',selected:'old',busy:true,runs:[{id:'old',state:'completed'},{id:'other',state:'running'}]});
  type('/server status 5173');enter();assert.ok(button().disabled);assert.equal(sends().length,0);
  r.send({type:'runs',selected:'old',busy:false,runs:[{id:'old',state:'completed'}]});
  assert.equal(button().textContent,'Send ↑');assert.equal(sends().length,0);
  assert.equal(d.getElementById('command-wait').hidden,true);
  enter();assert.equal(sends().length,1);
  const checkRun='b'.repeat(32);
  r.send({type:'submission-result',ticket:sends()[0].ticket,accepted:false,checkRun});
  r.send({type:'status',text:'running'});
  assert.equal(button().textContent,'Check run');enter();
  assert.equal(sends().length,2);assert.equal(sends()[1].checkRun,checkRun);
 }finally{w.close();}
});

test('browser panel shortcuts open locally, never submit or queue a model prompt',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),send=d.getElementById('send');
 try{
  let opened=0;
  const tab=d.createElement('button');tab.id='details-metrics';tab.textContent='Metrics';tab.onclick=()=>opened++;d.body.append(tab);
  r.send({type:'status',text:'running'});
  p.focus();p.value='/met';p.dispatchEvent(new w.Event('input'));
  r.send({type:'command-options',ticket:r.posted.at(-1).ticket,commands:[{id:'metrics',description:'untrusted override'}]});
  const suggestions=d.getElementById('command-suggestions');assert.doesNotMatch(suggestions.textContent,/untrusted/);
  p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));assert.equal(opened,0);
  assert.equal(p.value,'/metrics');assert.equal(send.textContent,'Open →');
  send.click();assert.equal(opened,1);assert.equal(p.value,'');
  assert.equal(r.posted.filter(m=>m.type==='send').length,0);
 }finally{w.close();}
});

test('Send waits for its own acknowledgement and preserves subsequent typing and attachments',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 const type=text=>{prompt.value=text;prompt.dispatchEvent(new r.dom.window.Event('input'));};
 const sends=()=>r.posted.filter(m=>m.type==='send');
 try{
  r.send({type:'capabilities',execution:true,models:[]});
  const a={folder_id:'root',path:'one.cpp'},b={folder_id:'root',path:'two.cpp'};
  r.send({type:'prompt-files',files:[a]});type('First');button.click();button.click();
  prompt.dispatchEvent(new r.dom.window.KeyboardEvent('keydown',{key:'Enter'}));
  assert.equal(sends().length,1);const ticket=sends()[0].ticket;assert.ok(ticket);
  r.send({type:'error',text:'Other operation failed'});
  r.send({type:'submission-result',ticket:'stale',accepted:true});
  assert.equal(button.disabled,true);assert.equal(prompt.value,'First');
  type('Next');r.send({type:'prompt-files',files:[a,b]});
  r.send({type:'user',text:'Earlier queued task'});r.send({type:'queued-input'});
  r.send({type:'submission-result',ticket,accepted:true});
  assert.equal(prompt.value,'Next');assert.equal(doc.getElementById('prompt-files').textContent,'two.cpp×');
 }finally{r.dom.window.close();}
});

test('Rejected submissions keep the draft and a later accepted retry clears it exactly once',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 try{
  r.send({type:'capabilities',execution:true,models:[]});prompt.value='Run tests';button.click();
  const first=r.posted.at(-1).ticket;r.send({type:'submission-result',ticket:first,accepted:false});
  assert.equal(button.disabled,false);assert.equal(prompt.value,'Run tests');button.click();
  const second=r.posted.at(-1).ticket;assert.notEqual(first,second);
  r.send({type:'submission-result',ticket:first,accepted:true});assert.equal(prompt.value,'Run tests');
  r.send({type:'submission-result',ticket:second,accepted:true});assert.equal(prompt.value,'');
 }finally{r.dom.window.close();}
});

test('local server failures identify the corrective action and ignore untrusted output',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'server_commands_disabled',message:'PRIVATE'}}});
  assert.match(doc.getElementById('run-failure').textContent,/--web-commands approved/);
  assert.doesNotMatch(doc.getElementById('run-failure').textContent,/PRIVATE/);
  for(const [reason,pattern] of [['server_invalid_command',/Invalid \/server command.*1024 to 65535.*No action ran/],
   ['server_command_restricted',/conflicts with the tool or command restrictions.*No action ran/],
   ['server_browser_disabled',/no browser check available.*\/server status 5173/],
   ['no_server_in_session',/does not own a server on port 5173.*If another conversation.*\/server start 5173 \/path PROGRAM/],
   ['server_not_ready',/\/server status 5173/],['already_started_use_status',/\/server status 5173/],
   ['server_stop_unconfirmed',/\/server status 5173/],
   ['server_http_error',/HTTP 404/],['browser_check_failed',/browser check failed/]]){
   r.send({type:'event',event:{kind:'run.failed',data:{reason,port:5173,status:404,message:'PRIVATE'}}});
   const card=doc.getElementById('run-failure');
   assert.equal(card.hidden,false);assert.match(card.textContent,pattern);assert.doesNotMatch(card.textContent,/PRIVATE/);
  }
 }finally{r.dom.window.close();}
});

test('server recovery suggestions only interpolate validated local ports',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const port of [undefined,1023,65536,5173.5,'5173 PRIVATE']){
   r.send({type:'event',event:{kind:'run.failed',data:{reason:'server_not_ready',port}}});
   const card=doc.getElementById('run-failure');
   assert.match(card.textContent,/\/server status PORT/);
   assert.doesNotMatch(card.textContent,/PRIVATE|1023|65536|5173/);
  }
 }finally{r.dom.window.close();}
});

test('pending adapter output stays out of chat and a disconnected composer retains the draft',()=>{
 const r=renderer(),doc=r.dom.window.document,button=doc.getElementById('send'),prompt=doc.getElementById('prompt');
 try{
  r.send({type:'capabilities',execution:true,models:[]});prompt.value='Check file';button.click();
  const ticket=r.posted.at(-1).ticket;
  r.send({type:'submission-disconnected'});assert.equal(button.disabled,false);
  r.send({type:'submission-result',accepted:true,ticket});assert.equal(prompt.value,'Check file');
  r.send({type:'event',event:{kind:'model.text',data:{pending:true,text:'ACTION PRIVATE'}}});
  assert.doesNotMatch(doc.getElementById('live').textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('Stop cannot move to a queued successor between press and release',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const select=id=>r.send({type:'runs',selected:id,busy:true,runs:[{id,state:'running'}]});
 try{
  select('first');
  const stop=doc.getElementById('cancel');
  stop.focus();
  select('first');
  assert.equal(doc.activeElement,stop);
  stop.dispatchEvent(new r.dom.window.MouseEvent('mousedown',{bubbles:true}));
  select('second');
  stop.click();
  assert.equal(r.posted.filter(m=>m.type==='cancel').length,0);
  const next=doc.getElementById('cancel');
  assert.notEqual(next,stop);
  assert.match(next.title,/second/);
  next.click();
  assert.deepEqual(structuredClone(r.posted.filter(m=>m.type==='cancel')),[{type:'cancel',run_id:'second'}]);
 }finally{r.dom.window.close();}
});

test('queued prompts stay scoped to the selected conversation and explain Stop',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const select=selected=>r.send({type:'sessions',sessions:[{id:'saved',title:'Current'},{id:'other',title:'Other'}],selected});
 const queued={type:'inbox',items:[{id:'q',session_id:'saved',state:'queued',content:'Sensitive prompt'}]};
 try{
  select('saved');
  r.send({type:'runs',selected:'first',busy:true,runs:[{id:'first',state:'running'}]});
  r.send(queued);
  const pane=doc.getElementById('inbox-status'),stop=doc.getElementById('cancel');
  assert.match(pane.textContent,/Stop targets only the selected run.*may start/);
  assert.equal(doc.getElementById(stop.getAttribute('aria-describedby')),pane.firstChild);
  const picker=doc.getElementById('sessions');
  picker.value='other';picker.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(doc.getElementById('cancel').hidden,true);
  stop.click();
  assert.equal(r.posted.filter(m=>m.type==='cancel').length,0);
  select('other');
  assert.equal(pane.textContent,'');
  r.send(queued);
  assert.equal(pane.hidden,true);
  assert.equal(pane.textContent,'');
  assert.equal(stop.hasAttribute('aria-describedby'),false);
  select('saved');r.send(queued);r.send({type:'workspace-clear'});
  assert.equal(pane.textContent,'');
  assert.equal(doc.getElementById('cancel').hidden,true);
  stop.click();
  assert.equal(r.posted.filter(m=>m.type==='cancel').length,0);
 }finally{r.dom.window.close();}
});

test('Stop is immediate, bound to the selected run, and cannot be retargeted by a stale event',()=>{
 const r=renderer(),doc=r.dom.window.document;let button=doc.getElementById('cancel');
 const runs=(id,state)=>r.send({type:'runs',selected:id,busy:state==='running',runs:[{id,state}]});
 try{
  runs('one','running');button.click();button.click();
  assert.deepEqual(structuredClone(r.posted.filter(m=>m.type==='cancel')),[{type:'cancel',run_id:'one'}]);
  r.send({type:'status',text:'running'});r.send({type:'event',event:{kind:'model.text',data:{text:'unrelated'}}});
  assert.equal(button.disabled,true);assert.equal(button.textContent,'Cancelling…');
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Cancelling…');
  assert.equal(doc.getElementById('operation-activity').inert,true);
  runs('two','running');button=doc.getElementById('cancel');assert.equal(button.disabled,false);button.click();
  r.send({type:'cancel-error',run_id:'one'});assert.equal(button.disabled,true);
  r.send({type:'cancel-error',run_id:'two'});assert.equal(button.disabled,false);
  assert.match(doc.getElementById('status').textContent,/not confirmed/);
  assert.equal(doc.getElementById('operation-activity').inert,false);
  const warning=doc.getElementById('stop-unconfirmed');
  runs('two','running');
  assert.equal(warning.hidden,false);assert.equal(warning.dataset.runId,'two');
  assert.match(warning.textContent,/not confirmed/);
  button.click();assert.equal(warning.hidden,true);
  r.send({type:'submission-disconnected'});assert.equal(warning.hidden,false);
  runs('three','running');assert.equal(warning.hidden,true);
  r.send({type:'cancel-error',run_id:'two'});assert.equal(warning.hidden,true);
  doc.getElementById('cancel').click();
  r.send({type:'cancel-error',run_id:'three'});assert.equal(warning.hidden,false);
  runs('three','cancelled');assert.equal(warning.hidden,true);assert.equal(doc.getElementById('cancel').hidden,true);
  assert.equal(doc.getElementById('status').textContent,'cancelled');
 }finally{r.dom.window.close();}
});

test('command titles distinguish dispatch success from the process exit and match receipt identity',()=>{
 const r=renderer(),doc=r.dom.window.document,operation=processProposalFixture();
 try{
  for(const [changes,title] of [[{},'exit 7'],[{termination:'cancelled',exit_code:137},'cancelled'],[{termination:'timed_out'},'timed out'],[{exit_code:0},'succeeded'],[{operation_id:'another'},'outcome unavailable']]){
   const result={...processOutcomeFixture(),...changes};
   r.send({type:'operations',operations:[{...operation,state:'succeeded',result_json:JSON.stringify(result)}]});
   assert.ok(doc.querySelector('#operations h4').textContent.startsWith('Command · '+title));
   const summary=doc.getElementById('operation-activity-summary').textContent;
   assert.equal(summary.includes('1 nonzero exit'),title==='exit 7');
   assert.equal(doc.getElementById('operation-activity-summary').getAttribute('aria-label'),summary);
   assert.equal(summary.includes('review needed'),['timed out','cancelled','outcome unavailable'].includes(title));
   assert.equal(!!doc.querySelector('#operations .process-result'),result.operation_id===operation.id);
  }
  for(const result_json of [undefined,'','null','{']){
   r.send({type:'operations',operations:[{...operation,state:'succeeded',result_json}]});
   assert.match(doc.querySelector('#operations h4').textContent,/outcome unavailable/);
  }
  const timeout=JSON.stringify({...processOutcomeFixture(),termination:'timed_out',exit_code:137});
  for(const [state,label] of [['failed','timed out'],['uncertain','uncertain']]){
   r.send({type:'operations',operations:[{...operation,state,result_json:timeout}]});
   assert.ok(doc.querySelector('#operations h4').textContent.startsWith('Command · '+label));
  }
 }finally{r.dom.window.close();}
});

test('only a confirmed held cancellation can restore full text to an empty draft without sending',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const select=selected=>r.send({type:'sessions',sessions:[{id:'saved',title:'Current'},{id:'other',title:'Other'}],selected});
  select('saved');
  const prompt=doc.getElementById('prompt'),notice=doc.getElementById('inbox-claims');
  const item={id:'q',session_id:'saved',state:'queued',hold_reason:'previous_turn_failed',content:'<b>draft</b> '+'source '.repeat(45)+'名字',files:[{path:'example.js'}]};
  const cancel=()=>{
   r.send({type:'inbox',items:[item]});doc.querySelector('.inbox-cancel').click();
   const {ticket}=r.posted.at(-1);r.send({type:'inbox',items:[]});
   return {type:'queued-input-cancelled',id:'q',ticket,session:'saved',heldText:item.content};
  };
  const result=cancel();
  r.send({...result,session:'other'});r.send({...result,ticket:'stale'});assert.equal(notice.hidden,true);
  r.send(result);r.send(result);
  assert.equal(notice.children.length,1);assert.equal(notice.querySelector('b'),null);
  const edit=notice.querySelector('button'),count=r.posted.length;
  prompt.value='current draft';edit.click();assert.equal(prompt.value,'current draft');
  prompt.value='';edit.click();assert.equal(prompt.value,item.content);
  assert.equal(r.posted.length,count);assert.equal(notice.hidden,true);
  prompt.value='';item.content='/new';r.send(cancel());notice.querySelector('button').click();assert.equal(prompt.value,'//new');
  prompt.value='';r.send(cancel());const stale=notice.querySelector('button');select('other');stale.click();
  assert.equal(notice.hidden,true);assert.equal(prompt.value,'');
 }finally{r.dom.window.close();}
});
test('a claimed queue cancellation offers only inspection of the exact run across refreshes',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const select=selected=>r.send({type:'sessions',sessions:[{id:'saved',title:'Current'},{id:'other',title:'Other'}],selected});
  select('saved');
  const item={id:'q',session_id:'saved',state:'queued',content:'Example'};
  r.send({type:'inbox',items:[item]});
  doc.querySelector('.inbox-cancel').click();
  const {ticket}=r.posted.at(-1);
  const settled={type:'inbox-cancel-settled',id:'q',ticket,session:'saved',claimedRunId:'claimed-run'};
  r.send({type:'inbox',items:[]});
  const notice=()=>doc.querySelector('#inbox-claims');
  r.send({...settled,ticket:'stale'});r.send({...settled,session:'other'});
  assert.ok(notice()?.hidden);
  r.send(settled);r.send({type:'status',text:'Ready'});r.send({type:'inbox',items:[]});
  assert.equal(notice().hidden,false);
  assert.match(notice().textContent,/claimed-run/);
  assert.equal(r.posted.some(m=>m.type==='cancel'),false);
  notice().querySelector('button').click();
  assert.equal(r.posted.at(-1).type,'select-run');assert.equal(r.posted.at(-1).id,'claimed-run');
  notice().querySelectorAll('button')[1].click();assert.equal(notice().hidden,true);
  r.send({type:'inbox',items:[item]});doc.querySelector('.inbox-cancel').click();
  const second=r.posted.at(-1).ticket;
  r.send({type:'inbox',items:[{...item,state:'claimed',run_id:'new-run'}]});
  assert.match(notice().textContent,/new-run/);
  r.send({...settled,ticket:second,claimedRunId:'new-run'});
  assert.equal(notice().childElementCount,1);
  select('other');r.send(settled);assert.equal(notice().hidden,true);
  assert.equal(notice().textContent,'');
 }finally{r.dom.window.close();}
});

test('long queued prompts distinguish shared prefixes and preserve the chosen row at handoff',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const prefix='中'.repeat(179)+'🎬'+'<script>no()</script>';
  const items=['one','two','three'].map(id=>({id,session_id:'saved',state:'queued',content:prefix+id}));
  const send=items=>r.send({type:'inbox',items});
  send(items);
  const rows=()=>[...doc.querySelectorAll('#inbox-status .inbox-row')];
  const middle=rows()[1],button=middle.querySelector('button'),details=middle.querySelector('details');
  assert.ok(details);
  assert.match(button.getAttribute('aria-label'),/Cancel queued prompt 2 of 3/);
  assert.equal(middle.querySelector('script'),null);
  assert.equal(details.querySelector('pre').textContent,items[1].content);
  assert.match(details.querySelector('summary').textContent,/two/);
  assert.equal(doc.getElementById(button.getAttribute('aria-describedby')),details.querySelector('summary'));
  details.open=true;details.querySelector('summary').focus();
  send(items);send(items.slice(1));
  assert.equal(doc.activeElement,details.querySelector('summary'));
  assert.equal(details.open,true);
  assert.equal(rows()[0],middle);
  assert.match(button.getAttribute('aria-label'),/Cancel queued prompt 1 of 2/);
  button.click();button.click();
  const sent=r.posted.filter(m=>m.type==='cancel-inbox');
  assert.equal(sent.length,1);assert.equal(sent[0].id,'two');assert.equal(sent[0].expectedSession,'saved');
  send(items.slice(1));assert.ok(button.disabled);
  assert.match(button.getAttribute('aria-label'),/Cancelling queued prompt 1 of 2/);
  send([items[2]]);
  assert.equal(rows().length,1);assert.equal(rows()[0].dataset.id,'three');
  assert.equal(doc.contains(details),false);
 }finally{r.dom.window.close();}
});

test('queue cancellation stays pending through snapshots and can retry after a failed read',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const snapshot={type:'inbox',items:[{id:'q',session_id:'saved',state:'queued',content:'Example'}]};
  r.send(snapshot);
  const cancel=doc.querySelector('.inbox-cancel');cancel.click();
  const first=r.posted.at(-1);
  assert.equal(first.expectedSession,'saved');assert.ok(first.ticket);
  r.send(snapshot);cancel.click();
  assert.ok(cancel.disabled);assert.equal(r.posted.at(-1),first);
  const settle=()=>r.send({type:'inbox-cancel-settled',id:'q',ticket:first.ticket});
  settle();assert.ok(!cancel.disabled);cancel.click();
  assert.notEqual(r.posted.at(-1).ticket,first.ticket);
  settle();assert.ok(cancel.disabled);
  r.send({type:'submission-disconnected'});assert.ok(!cancel.disabled);
 }finally{r.dom.window.close();}
});

test('held queue explains the workspace risk and leaves cancellation available',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const items=['workspace_changed','workspace_unverified','earlier_prompt'].map((hold_reason,i)=>({id:'q'+i,state:'queued',hold_reason,content:'<img src=x>',files:[{}]}));
  r.send({type:'inbox',items});
  const pane=doc.querySelector('#inbox-status');
  assert.equal(pane.querySelectorAll('.inbox-hold').length,3);
  assert.match(pane.textContent,/Workspace changed/);
  assert.match(pane.textContent,/Cannot verify/);
  assert.match(pane.textContent,/earlier held prompt/);
  assert.match(pane.textContent,/1 file/);
  assert.equal(pane.querySelector('img'),null);
  pane.querySelector('.inbox-cancel').click();
  assert.equal(r.posted.at(-1).type,'cancel-inbox');
  assert.equal(r.posted.at(-1).id,'q0');
  r.send({type:'inbox',items:[]});
  assert.equal(pane.hidden,true);
 }finally{r.dom.window.close();}
});

test('queued handoff keeps session approvals visible without labelling the new turn as blocked',()=>{
 const r=renderer(),doc=r.dom.window.document,progress=()=>doc.getElementById('turn-progress-text').textContent;
 const select=id=>r.send({type:'runs',selected:id,busy:true,runs:[{id,state:'running'}]});
 const old={...processProposalFixture(),run_id:'old'};
 try{
  select('old');r.send({type:'operations',operations:[old]});
  assert.equal(progress(),'Waiting for approval…');
  select('new');r.send({type:'operations',operations:[old]});
  assert.equal(progress(),'Working…');
  assert.ok(doc.getElementById('operations').children.length);
  r.send({type:'event',event:{kind:'budget.model_call.started',run_id:'new',data:{}}});
  assert.equal(progress(),'Waiting for model…');
  r.send({type:'operations',operations:[{...old,run_id:'new'}]});
  assert.equal(progress(),'Waiting for approval…');
  r.send({type:'operations',operations:[]});
  assert.equal(progress(),'Working…');
 }finally{r.dom.window.close();}
});

test('refreshing the run picker publishes one complete list and never falls back to an unrelated run',()=>{
 const r=renderer(),picker=r.dom.window.document.getElementById('runs');
 try{
  const runs=[{id:'old',state:'completed'},{id:'current',state:'running'}];
  const observer=new r.dom.window.MutationObserver(()=>{});
  observer.observe(picker,{childList:true});
  r.send({type:'runs',runs,selected:'current',busy:true});
  assert.equal(observer.takeRecords().length,1);
  assert.equal(picker.value,'current');
  r.send({type:'runs',runs:runs.slice(0,1),selected:'current',busy:true});
  assert.equal(picker.selectedIndex,-1);
  observer.disconnect();
 }finally{r.dom.window.close();}
});

test('unavailable requested source explains the stopped read without exposing file contents',()=>{
 const r=renderer();
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'requested_source_unavailable',message:'private source'}}});
  const card=r.dom.window.document.getElementById('run-failure');
  assert.match(card.textContent,/could not read the requested source file/);
  assert.doesNotMatch(card.textContent,/private source/);
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'attachment_required',message:'private source'}}});
  assert.match(card.textContent,/No file was attached.*Attach.*No model request/);
  assert.doesNotMatch(card.textContent,/private source/);
 }finally{r.dom.window.close();}
});

test('small host clock skew defers the model timer without losing the attempt or its limits',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}]});
  const emit=(seq,kind,data)=>r.send({type:'event',event:{seq,kind,run_id:'a',data}});
  const attempt_id='a'.repeat(32),clock=doc.getElementById('model-call-clock');
  emit(1,'run.running',{started_ms:now+337});
  emit(2,'budget.model_call.started',{attempt_id,at_ms:now+341});
  emit(3,'agent.model_call_limits',{attempt_id,idle_ms:10000,deadline_ms:30000,remaining_ms:31000,run_ms:600000});
  assert.equal(clock.hidden,true);
  now+=340;tick();assert.equal(clock.hidden,true);
  now+=1001;tick();
  assert.match(clock.textContent,/Model call 1s .*Call limit 30s/);
  assert.match(doc.getElementById('turn-clock').textContent,/^Elapsed 1s/);
  emit(4,'budget.model_call.finished',{attempt_id});
  emit(5,'budget.model_call.started',{attempt_id:'b'.repeat(32),at_ms:now+1001});
  now+=2000;tick();assert.equal(clock.hidden,true);
  emit(6,'budget.model_call.started',{attempt_id:'c'.repeat(32),at_ms:now+500});
  emit(7,'budget.model_call.interrupted',{attempt_id:'c'.repeat(32)});
  now+=2000;tick();assert.equal(clock.hidden,true);
 }finally{win.close();}
});
test('live model clock uses only matching backend times, never infers a timeout and resets on retry',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const run=id=>r.send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const event=(seq,kind,data={},run_id='a')=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const first='a'.repeat(32),next='b'.repeat(32);
  const limits={attempt_id:first,idle_ms:10000,deadline_ms:30000,remaining_ms:31000,run_ms:600000,private:'SECRET'};
  const clock=doc.getElementById('model-call-clock');
  assert.equal(clock.closest('[role=status]'),null);
  run('a');event(1,'run.running',{started_ms:10000});
  event(2,'budget.model_call.started',{attempt_id:first,at_ms:now+1});
  assert.equal(clock.hidden,true);
  event(3,'budget.model_call.started',{attempt_id:first,at_ms:80000});
  event(4,'agent.model_call_limits',{...limits,attempt_id:next});
  event(5,'agent.model_call_limits',{...limits,deadline_ms:32000});
  assert.equal(clock.textContent,'Model call 20s');
  event(6,'agent.model_call_limits',{...limits,first_output_ms:21000});
  assert.equal(clock.textContent,'Model call 20s · First output limit 21s · Call limit 30s · Network idle limit 10s · Turn remaining ≈ 11s');
  now+=1000;tick();assert.match(clock.textContent,/Waiting for backend status/);
  event(7,'model.reasoning',{text:'SECRET'});
  assert.equal(clock.textContent,'Model call 21s · Call limit 30s · Network idle limit 10s · Turn remaining ≈ 10s');
  event(8,'budget.model_call.finished',{attempt_id:next});
  event(9,'budget.model_call.finished',{attempt_id:first},'other');
  now+=10000;run('a');tick();
  assert.match(clock.textContent,/Model call 31s .*Waiting for backend status/);
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Thinking…');
  assert.doesNotMatch(clock.textContent,/SECRET|failed|timed out/i);
  assert.equal(r.posted.filter(m=>['send','cancel'].includes(m.type)).length,0);
  event(9,'budget.model_call.finished',{attempt_id:first});assert.equal(clock.hidden,true);
  event(10,'budget.model_call.started',{attempt_id:next,at_ms:now});
  event(11,'agent.model_call_limits',{...limits,response_format:'json'});tick();
  const phase=()=>doc.getElementById('turn-progress-text').textContent;
  assert.equal(phase(),'Waiting for model…');
  event(12,'agent.model_call_limits',{...limits,attempt_id:next,response_format:'json'});
  assert.equal(phase(),'Waiting for complete reply…');
  event(13,'model.http_response',{status:200});assert.equal(phase(),'Receiving complete reply…');
  assert.equal(clock.textContent,'Model call 0s · Call limit 30s · Network idle limit 10s · Turn remaining ≈ 31s');
  now+=9999;tick();assert.doesNotMatch(clock.textContent,/between updates/);
  now+=1;tick();assert.match(clock.textContent,/Network traffic can continue between updates/);
  assert.equal(phase(),'Receiving complete reply…');
  assert.equal(r.posted.filter(m=>['send','cancel'].includes(m.type)).length,0);
  event(14,'model.http_first_body',{});tick();assert.doesNotMatch(clock.textContent,/between updates/);
  event(15,'budget.model_call.interrupted',{attempt_id:next});assert.equal(clock.hidden,true);
  event(16,'budget.model_call.started',{attempt_id:next,at_ms:now});
  event(17,'run.failed');tick();assert.equal(clock.hidden,true);
  event(18,'budget.model_call.started',{attempt_id:next,at_ms:now});
  run('b');assert.equal(clock.hidden,true);assert.equal(clock.textContent,'');
 }finally{win.close();}
});

test('comment-only traffic expires without extending output, asserting a timeout or retrying',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const attempt_id='a'.repeat(32),run_id='sample';
  const event=(seq,kind,data)=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const clock=doc.getElementById('model-call-clock'),turn=doc.getElementById('turn-clock');
  const active=()=>clock.hasAttribute('data-provider-traffic');
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'running'}]});
  event(1,'budget.model_call.started',{attempt_id,at_ms:now});
  event(2,'agent.model_call_limits',{attempt_id,idle_ms:60000,deadline_ms:300000,remaining_ms:400000,run_ms:600000});
  now+=5000;
  event(3,'model.http_first_body',{});
  now+=25000;
  event(4,'agent.provider_traffic',{attempt_id,at_ms:now-1000,sse_comment:true,raw:'PRIVATE'});
  assert.match(turn.textContent,/First token pending for 30s · Provider signal received 1s ago/);
  assert.match(clock.textContent,/About 270s to call limit/);
  assert.equal(active(),true);
  r.send({type:'stream-state',run_id,state:'retrying'});tick();
  assert.equal(active(),false);assert.doesNotMatch(turn.textContent,/Provider signal|First token pending/);
  assert.doesNotMatch(clock.textContent,/About/);
  r.send({type:'stream-state',run_id,state:'live'});tick();assert.equal(active(),true);
  now+=59000;tick();assert.equal(active(),false);
  assert.match(clock.textContent,/Provider signal received 60s ago · Waiting for backend status/);
  assert.match(turn.textContent,/No update for 84s/);
  assert.doesNotMatch(clock.textContent,/About/);
  event(5,'agent.provider_traffic',{attempt_id,at_ms:now,sse_comment:'PRIVATE'});
  assert.match(turn.textContent,/First token pending for 89s · Provider data received 0s ago/);
  assert.match(clock.textContent,/About 211s to call limit/);
  now+=211000;event(6,'agent.provider_traffic',{attempt_id,at_ms:now,sse_comment:true});
  assert.equal(active(),false);assert.match(clock.textContent,/Waiting for backend status/);
  assert.doesNotMatch(clock.textContent,/timed out|failed|PRIVATE/i);
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Waiting for first token…');
  assert.equal(r.posted.filter(m=>['send','cancel'].includes(m.type)).length,0);
 }finally{win.close();}
});

test('provider traffic belongs to one attempt and cannot renew visible model progress',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const attempt_id='f'.repeat(32),event=(seq,kind,data,run_id='a')=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const clock=doc.getElementById('model-call-clock'),turn=doc.getElementById('turn-clock');
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}]});
  event(1,'budget.model_call.started',{attempt_id,at_ms:now});
  event(2,'agent.model_call_limits',{attempt_id,idle_ms:60000,first_output_ms:120001,deadline_ms:300000,remaining_ms:400000,run_ms:600000});
  event(3,'model.http_first_body',{});
  now+=41000;
  const traffic={attempt_id,at_ms:now-3000,private:'SECRET'};
  event(4,'agent.provider_traffic',traffic,'b');
  event(5,'agent.provider_traffic',{...traffic,attempt_id:'b'.repeat(32)});
  event(6,'agent.provider_traffic',{...traffic,at_ms:now+100});
  event(7,'agent.provider_traffic',{...traffic,at_ms:90000});
  tick();assert.doesNotMatch(clock.textContent,/Provider data/);
  assert.equal(clock.hasAttribute('data-provider-traffic'),false);
  event(8,'agent.provider_traffic',traffic);
  event(9,'agent.provider_traffic',{...traffic,at_ms:now-7000});
  tick();assert.match(clock.textContent,/Provider data received 3s ago/);
  assert.equal(clock.hasAttribute('data-provider-traffic'),true);
  assert.match(turn.textContent,/First token pending for 41s · Provider data received 3s ago/);
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Waiting for first token…');
  assert.doesNotMatch(doc.body.textContent,/SECRET/);
  now+=2000;tick();assert.match(clock.textContent,/received 5s ago/);
  assert.match(turn.textContent,/First token pending for 43s · Provider data received 5s ago/);
  assert.match(clock.textContent,/About 78s to first output limit/);
  event(10,'model.text',{text:'OK'});tick();assert.doesNotMatch(clock.textContent,/Provider data/);
  assert.equal(clock.hasAttribute('data-provider-traffic'),false);
  assert.doesNotMatch(turn.textContent,/Provider data/);
  assert.match(clock.textContent,/About 257s to call limit/);
  assert.doesNotMatch(clock.textContent,/first output/);
  event(11,'budget.model_call.finished',{attempt_id});assert.equal(clock.hidden,true);
 }finally{win.close();}
});

test('stream health keeps unrelated submissions pending while inspecting a different turn',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const runs=id=>r.send({type:'runs',selected:'saved',busy:true,runs:[{id:'saved',state:'completed'},{id,state:'running'}]});
  const state=(run_id,state)=>r.send({type:'stream-state',run_id,state});
  runs('active');
  const settings=doc.getElementById('provider-settings'),save=doc.getElementById('settings-save');
  const button=doc.getElementById('show-active-turn');
  settings.open=true;save.disabled=true;
  state('active','polling');runs('active');
  assert.match(button.textContent,/Checking saved progress/);
  assert.ok(save.disabled);assert.equal(doc.getElementById('turn-progress').hidden,true);
  state('active','live');assert.equal(button.textContent,'Show active turn →');
  state('active','interrupted');runs('other');state('active','polling');
  assert.equal(button.textContent,'Show active turn →');assert.ok(save.disabled);
  button.click();assert.equal(r.posted.at(-1).id,'other');
 }finally{r.dom.window.close();}
});

test('stream health hides the progress dot until the selected run resumes',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const run=id=>r.send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const state=(run_id,state)=>r.send({type:'stream-state',run_id,state});
  const dot=doc.querySelector('#turn-progress .progress-dot'),label=doc.getElementById('turn-progress-text');
  run('a');state('b','interrupted');assert.equal(dot.hidden,false);
  state('a','retrying');assert.ok(dot.hidden&&label.hidden);
  run('a');state('a','polling');state('a','SECRET');
  const notice=doc.getElementById('turn-connection');
  assert.match(notice.textContent,/saved progress/i);assert.ok(dot.hidden);
  r.send({type:'event',event:{seq:1,kind:'model.text',run_id:'a',data:{}}});
  state('a','live');assert.ok(notice.hidden&&!dot.hidden&&!label.hidden);
  assert.equal(label.textContent,'Writing response…');
  state('a','interrupted');run('b');assert.ok(notice.hidden&&!dot.hidden);
 }finally{r.dom.window.close();}
});

test('only the next confirmed retry identifies its rejected request in live progress',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  const run='d'.repeat(32),first='a'.repeat(32),second='b'.repeat(32),third='c'.repeat(32);
  const emit=(seq,kind,data)=>r.send({type:'event',event:{seq,kind,run_id:run,data}});
  const start=(seq,id)=>emit(seq,'budget.model_call.started',{attempt_id:id,at_ms:win.Date.now()-1000});
  const finish=(seq,id)=>emit(seq,'budget.model_call.finished',{attempt_id:id});
  const retry=(seq,id)=>emit(seq,'agent.incomplete_action_retry',{rejected_attempt:id,action_error:'empty',retry_format:'json',text:'PRIVATE'});
  const clock=()=>doc.getElementById('turn-clock').textContent;
  const model=()=>doc.getElementById('model-call-clock').textContent;
  r.send({type:'runs',selected:run,runs:[{id:run,state:'running'}]});
  start(1,first);finish(2,first);retry(3,first);start(4,second);
  assert.match(clock(),/Request 2 · Retrying after an empty reply/);
  assert.match(model(),/Retrying after an empty reply/);
  assert.doesNotMatch(clock()+model(),/PRIVATE/);
  finish(500,first);emit(6,'model.http_response',{status:200});
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Receiving complete reply…');
  assert.match(clock(),/Retrying/);
  finish(7,second);retry(8,first);start(9,third);
  assert.match(clock(),/Request 3/);
  assert.doesNotMatch(clock()+model(),/Retrying/);
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Waiting for model…');
  finish(10,third);
  emit(11,'agent.read_answer_retry',{rejected_attempt:third,timeout_kind:'deadline',text:'PRIVATE'});
  start(12,'e'.repeat(32));
  assert.match(clock(),/Request 4 · Retrying from the saved file read · Tools disabled/);
  assert.match(model(),/Tools disabled/);
  assert.doesNotMatch(clock()+model(),/PRIVATE/);
 }finally{win.close();}
});

test('inline progress survives polling and restores elapsed time without replaying private text',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=90000,tick;
  win.Date.now=()=>now;win.setInterval=(fn,ms)=>{assert.ok(ms<=2000);tick=fn;return 1;};win.clearInterval=()=>{tick=undefined;};
  const run=(id,state)=>r.send({type:'runs',selected:id,runs:[{id,state}]});
  const event=(seq,kind,data={},run_id='a')=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const label=()=>doc.getElementById('turn-progress-text').textContent;
  run('a','running');event(1,'run.running',{started_ms:30000});event(2,'budget.model_call.started');
  event(3,'model.http_response',{status:200});event(4,'model.http_first_body');
  run('a','running');r.send({type:'status',text:'running'});
  assert.equal(label(),'Waiting for first token…');
  const clock=doc.getElementById('turn-clock');
  assert.equal(clock.closest('[role=status]'),null);
  now+=4000;event(4,'model.http_first_body');event(5,'model.reasoning',{text:'SECRET'},'old');tick();
  assert.equal(clock.textContent,'Elapsed 64s · Last update 4s ago');
  event(5,'model.reasoning',{text:'SECRET'});assert.equal(label(),'Thinking…');
  event(6,'model.tool_delta',{arguments:'SECRET'});assert.equal(label(),'Preparing tools…');
  event(7,'tool.started',{name:'read_file'});assert.equal(label(),'Running tool…');
  event(8,'tool.completed');event(9,'budget.model_call.started');
  event(10,'model.text',{pending:true,text:'SECRET'});assert.equal(label(),'Receiving model output…');
  assert.doesNotMatch(doc.getElementById('turn-progress').textContent,/SECRET/);
  run('b','running');assert.equal(label(),'Working…');assert.match(clock.textContent,/Observed 0s/);
  event(11,'run.running',{started_ms:now+200},'b');tick();assert.match(clock.textContent,/Observed 0s/);
  event(12,'agent.incomplete_action_retry',{retry_format:'json'},'b');
  event(13,'budget.model_call.started',{},'b');assert.equal(label(),'Waiting for complete reply…');
  event(14,'model.http_response',{status:200},'b');assert.equal(label(),'Receiving complete reply…');
  event(15,'budget.model_call.finished',{},'b');
  event(16,'budget.model_call.started',{},'b');assert.equal(label(),'Waiting for model…');
  event(17,'agent.incomplete_action_retry',{retry_format:'stream'},'b');
  event(18,'budget.model_call.started',{},'b');assert.equal(label(),'Waiting for model…');
  let sequence=19;
  for(const [draft,expected] of [['create','Drafting a new file…'],['command','Drafting a command…'],
    ['edit','Drafting an edit…'],['tool','Drafting a tool request…'],['SECRET','Receiving model output…']]){
    event(sequence++,'model.text',{pending:true,draft,text:'SECRET'},'b');
    assert.equal(label(),expected);
    assert.doesNotMatch(doc.getElementById('turn-progress').textContent,/SECRET/);
  }
  run('b','completed');assert.equal(clock.hidden,true);assert.equal(tick,undefined);
 }finally{win.close();}
});

test('history remains readable as inert text when Markdown assets fail',()=>{
  for(const library of ['marked','DOMPurify']){
    const r=renderer();
    try{
      r.dom.window[library]=undefined;
      const content='<img src=x onerror=alert(1)> **answer**';
      r.send({type:'history',history:[{role:'user',data:{content:'Read this'}},{role:'assistant',data:{content}}]});
      const history=r.dom.window.document.querySelector('#history');
      assert.equal(history.querySelector('.assistant .message-body')?.textContent,content);
      assert.equal(history.querySelector('img'),null);
    }finally{r.dom.window.close();}
  }
});

test('an accepted editor prompt binds the turn clock before initial status polling',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  win.Date.now=()=>90000;
  r.send({type:'runs',selected:'new',runs:[{id:'new',state:'queued'}],busy:true});
  r.send({type:'user',text:'Check the source'});
  r.send({type:'event',event:{run_id:'new',seq:1,kind:'run.running',data:{started_ms:84000}}});
  r.send({type:'event',event:{run_id:'new',seq:2,kind:'budget.model_call.started',data:{}}});
  r.send({type:'status',text:'running'});
  assert.match(doc.getElementById('turn-clock').textContent,/Elapsed 6s/);
  assert.equal(doc.getElementById('turn-progress-text').textContent,'Waiting for model…');
  const second={type:'event',event:{run_id:'new',seq:3,kind:'budget.model_call.started',data:{}}};
  r.send(second);r.send(second);
  assert.match(doc.getElementById('turn-clock').textContent,/Elapsed 6s · Request 2 ·/);
  r.send({type:'runs',selected:'other',runs:[{id:'other',state:'running'}],busy:true});
  assert.doesNotMatch(doc.getElementById('turn-clock').textContent,/Request/);
 }finally{win.close();}
});

test('missing queue keeps the prompt and explains how to reconnect',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session'}],selected:'s'});
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  const prompt=doc.getElementById('prompt');
  prompt.value='Inspect source';prompt.dispatchEvent(new win.Event('input'));
  doc.getElementById('send').click();
  const sent=r.posted.at(-1);assert.equal(sent.type,'send');
  r.send({type:'submission-result',ticket:sent.ticket,accepted:false,rejection:'queue_missing'});
  const notice=doc.getElementById('submission-notice');
  assert.equal(prompt.value,'Inspect source');assert.ok(!notice.hidden);
  assert.match(notice.textContent,/draft is kept.*reconnect.*check the conversation/i);
  assert.equal(r.posted.filter(m=>m.type==='send').length,1);
 }finally{win.close();}
});

for(const queued of [false,true])test('Login credentials stay out of '+(queued?'Queue':'Send')+' and the corrected draft can be submitted',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 const notice=doc.getElementById('submission-notice');
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session'}],selected:'s'});
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  if(queued)r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  for(const text of ['example\n用户demo密码Fixture-123，可以ssh connect','Connect to demo password: Fixture-123',
     'ssh://demo:Fixture-123@example','https://demo:Fixture-123@example','服务器 密码：Fixture-123']){
   prompt.value=text;prompt.dispatchEvent(new win.Event('input'));button.click();
   assert.equal(prompt.value,text);assert.equal(notice.hidden,false);assert.match(notice.textContent,/Possible password/);
   assert.doesNotMatch(notice.textContent,/Fixture-123/);assert.doesNotMatch(JSON.stringify(r.posted),/Fixture-123/);
  }
  prompt.value='Use SSH alias example without a password. 不使用密码登录';prompt.dispatchEvent(new win.Event('input'));
  assert.ok(notice.hidden);button.click();assert.equal(r.posted.at(-1).type,'send');
  assert.equal(r.posted.at(-1).prompt,prompt.value);
 }finally{win.close();}
});
for(const queued of [false,true])test('undo after a lost '+(queued?'Queue':'Send')+' acknowledgement checks the original ID without replacing a newer draft',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 const edit=text=>{prompt.value=text;prompt.dispatchEvent(new win.Event('input'));};
 const notice=doc.getElementById('submission-notice'),key=queued?'checkQueue':'checkRun',id='b'.repeat(32);
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session'}],selected:'s'});
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  if(queued)r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  edit('Inspect source');button.click();
  const sent=r.posted.at(-1);assert.equal(sent.type,'send');
  edit('Updated prompt');
  r.send({type:'submission-result',ticket:sent.ticket,accepted:false,[key]:id});
  assert.equal(prompt.value,'Updated prompt');assert.ok(notice.hidden);
  assert.doesNotMatch(button.textContent,/Check/);
  edit('Inspect source');
  assert.equal(button.textContent,queued?'Check queue':'Check run');assert.ok(!notice.hidden);
  button.click();const check=r.posted.at(-1);assert.equal(check[key],id);
  edit('Keep my changes');
  r.send({type:'submission-result',ticket:check.ticket,accepted:true});
  assert.equal(prompt.value,'Keep my changes');assert.ok(notice.hidden);
  edit('Inspect source');assert.doesNotMatch(button.textContent,/Check/);
 }finally{win.close();}
});

test('receipt lookup keeps a reattached path but clears the original uninterrupted attachment',()=>{
 const r=renderer(),doc=r.dom.window.document,button=doc.getElementById('send'),prompt=doc.getElementById('prompt');
 const files=paths=>r.send({type:'prompt-files',files:paths.map(path=>({path,folder_id:'root'})),revision:1});
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session'}],selected:'s'});
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  files(['keep.cpp','old.cpp']);prompt.value='Review';button.click();
  r.send({type:'submission-result',ticket:r.posted.at(-1).ticket,accepted:false,checkRun:'a'.repeat(32)});
  doc.querySelector('[aria-label="Remove keep.cpp"]').click();
  files(['old.cpp','keep.cpp','next.cpp']);
  button.click();const check=r.posted.at(-1);
  assert.equal(check.files.map(f=>f.path).join(','),'keep.cpp,old.cpp');
  r.send({type:'submission-result',ticket:check.ticket,accepted:true});
  assert.equal(r.posted.at(-1).type,'prompt-files-change');
  assert.equal(r.posted.at(-1).files.map(f=>f.path).join(','),'keep.cpp,next.cpp');
 }finally{r.dom.window.close();}
});

test('an unconfirmed Send checks its original ID even after the session becomes busy',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 try{
  const sessions=[{id:'s',title:'Session'},{id:'other',title:'Other'}],id='f'.repeat(32);
  const select=selected=>r.send({type:'sessions',sessions,selected});
  select('s');
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  prompt.value='Inspect the source';button.click();
  const sent=r.posted.at(-1);assert.equal(sent.type,'send');
  r.send({type:'submission-result',ticket:sent.ticket,accepted:false,checkRun:id});
  r.send({type:'runs',selected:id,runs:[{id,state:'running'}],busy:true});
  assert.equal(button.textContent,'Check run');
  select('other');assert.notEqual(button.textContent,'Check run');
  select('s');assert.equal(prompt.value,'Inspect the source');
  assert.equal(button.textContent,'Check run');
  button.click();const check=r.posted.at(-1);
  assert.equal(check.checkRun,id);assert.equal(button.textContent,'Checking…');assert.ok(button.disabled);
  r.send({type:'submission-result',ticket:check.ticket,accepted:false});
  assert.equal(button.textContent,'Check run');assert.equal(prompt.value,'Inspect the source');
  button.click();r.send({type:'submission-result',ticket:r.posted.at(-1).ticket,accepted:true});
  assert.equal(prompt.value,'');assert.notEqual(button.textContent,'Check run');
 }finally{r.dom.window.close();}
});

test('a missing queue acknowledgement stays visible beside the draft across status polls',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session',active:true}],selected:'s'});
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  prompt.value='Follow up';doc.getElementById('send').click();
  const ticket=r.posted.at(-1).ticket;
  r.send({type:'submission-result',ticket,accepted:false});
  r.send({type:'status',text:'running'});
  const note=doc.getElementById('submission-notice');
  assert.ok(note&&!note.hidden);assert.match(note.textContent,/queue/i);
  assert.equal(prompt.value,'Follow up');
  doc.getElementById('send').click();
  const retry=r.posted.at(-1).ticket;
  r.send({type:'submission-result',ticket:retry,accepted:true});
  assert.equal(note.hidden,true);assert.equal(prompt.value,'');
 }finally{r.dom.window.close();}
});

test('polling preserves focused cancellation and run menu entries across unchanged snapshots',()=>{
 const r=renderer(),doc=r.dom.window.document,picker=doc.getElementById('runs');
 try{
  const runs={type:'runs',runs:[{id:'old',state:'completed'},{id:'now',state:'running'}],selected:'now',busy:true};
  const first={id:'one',state:'queued',content:'One'},second={id:'two',state:'queued',content:'Two'};
  const inbox=items=>r.send({type:'inbox',items});
  r.send(runs);inbox([first,second]);
  const option=picker.options[1],cancel=doc.querySelectorAll('.inbox-cancel')[1];
  cancel.focus();r.send(structuredClone(runs));inbox([first,second]);
  assert.equal(doc.activeElement,cancel);assert.equal(picker.options[1],option);
  inbox([{...first,state:'claimed'},second]);
  assert.equal(doc.activeElement,cancel);assert.equal(doc.querySelector('.inbox-cancel'),cancel);
  inbox([{...second,hold_reason:'workspace_changed'}]);
  assert.match(doc.querySelector('.inbox-hold').textContent,/Workspace changed/);
  inbox([{...second,hold_reason:'previous_turn_failed'}]);
  assert.match(doc.querySelector('.inbox-hold').textContent,/earlier turn failed.*cancel this prompt.*resend/);
  const heading=doc.getElementById('inbox-summary');
  assert.match(heading.textContent,/1 queued prompt · On hold/);
  assert.doesNotMatch(heading.textContent,/may start/);
  inbox([{...second,hold_reason:'previous_turn_failed'},{...first,hold_reason:'earlier_prompt'}]);
  assert.match(heading.textContent,/2 queued prompts · On hold/);
  inbox([second]);
  assert.match(heading.textContent,/Queued prompts may start next/);
  assert.equal(doc.querySelector('.inbox-hold'),null);
  inbox([{...second,hold_reason:'provider_key_unavailable'}]);
  assert.match(doc.querySelector('.inbox-hold').textContent,/Cannot unlock the saved provider key.*retry automatically/);
  assert.equal(doc.activeElement,cancel);
  cancel.click();assert.equal(r.posted.at(-1).id,'two');
  inbox([]);assert.equal(doc.querySelector('.inbox-cancel'),null);
  r.send({...runs,selected:'old'});assert.equal(picker.value,'old');
 }finally{r.dom.window.close();}
});

for(const accepted of [false,true])test('drafts isolate late submission receipts across conversations, accepted='+accepted,()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 const select=(id,workspace_id='w')=>r.send({type:'sessions',selected:id,workspace_id,sessions:['a','b'].map(id=>({id,title:id}))});
 const type=text=>{prompt.value=text;prompt.dispatchEvent(new r.dom.window.Event('input'));};
 try{
  r.send({type:'capabilities',execution:true,models:[]});select('a');
  type('Original');r.send({type:'prompt-files',files:[{path:'a.cpp',folder_id:'root'}]});
  doc.getElementById('send').click();
  const sent=r.posted.at(-1);assert.equal(sent.expectedSession,'a');
  select('b');assert.equal(prompt.value,'');assert.equal(doc.getElementById('prompt-files').hidden,true);
  type('Only B');r.send({type:'submission-result',ticket:sent.ticket,accepted});
  assert.equal(prompt.value,'Only B');assert.equal(doc.getElementById('submission-notice').hidden,true);
  select('a');assert.equal(prompt.value,accepted?'':'Original');
  assert.equal(doc.getElementById('prompt-files').hidden,accepted);
  assert.equal(doc.getElementById('submission-notice').hidden,accepted);
  select('b');assert.equal(prompt.value,'Only B');
  select('b','other');assert.equal(prompt.value,'');
  select('b');assert.equal(prompt.value,'Only B');
  r.send({type:'workspace-clear'});select('b');assert.equal(prompt.value,'');
 }finally{r.dom.window.close();}
});

test('the composer changes before delayed history or session metadata arrives',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt'),picker=doc.getElementById('sessions');
 try{
  const sessions=['first','second'].map(id=>({id,title:id}));
  r.send({type:'sessions',workspace_id:'root',sessions,selected:'first'});
  prompt.value='First draft';
  picker.value='second';picker.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(prompt.value,'');
  prompt.value='Typed during restore';
  r.send({type:'sessions',workspace_id:'root',sessions,selected:'second'});
  assert.equal(prompt.value,'Typed during restore');
  picker.value='first';picker.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(prompt.value,'First draft');
 }finally{r.dom.window.close();}
});

test('a turn started by another client is reachable from the composer without disturbing history',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const sessions=selected=>r.send({type:'sessions',selected,sessions:[{id:'a',title:'One'},{id:'b',title:'Two'}]});
  sessions('a');
  const runs=(selected,state='running')=>r.send({type:'runs',selected,busy:state!=='completed',
   runs:[{id:'old',state:'completed'},{id:'external',state}]});
  const prompt=doc.getElementById('prompt');prompt.value='Unsent follow-up';
  runs('old');
  const jump=doc.getElementById('show-active-turn');
  assert.ok(jump&&!jump.hidden);
  assert.equal(doc.getElementById('runs').value,'old');
  const count=r.posted.length;
  jump.click();
  assert.deepEqual(JSON.parse(JSON.stringify(r.posted.slice(count))),[{type:'select-run',id:'external'}]);
  assert.equal(prompt.value,'Unsent follow-up');
  runs('external');assert.equal(jump.hidden,true);
  runs('old','paused');assert.equal(jump.hidden,false);
  runs('old','completed');assert.equal(jump.hidden,true);
  runs('old','queued');assert.equal(jump.hidden,false);
  sessions('b');assert.equal(jump.hidden,true);
  const before=r.posted.length;jump.click();assert.equal(r.posted.length,before);
 }finally{r.dom.window.close();}
});

test('empty reply detail is scoped to the terminal empty action and accepts only known field states',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=(content_state,action_error='empty')=>{
   r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_incomplete_action',action_error,content_state}}});
   return doc.getElementById('run-failure').textContent;
  };
  for(const [state,expected] of [['missing','omitted the content field'],['null','null content'],['empty','an empty string'],['whitespace','only whitespace']])
   assert.ok(show(state).includes(expected),state);
  for(const state of ['PRIVATE',['empty'],null,undefined,{}])
   assert.equal(show(state),show(undefined));
  assert.doesNotMatch(show('whitespace','output_limit'),/whitespace/);
 }finally{r.dom.window.close();}
});

test('failed replies distinguish empty text, truncation and invalid actions without echoing provider fields',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [action_error,expected] of [
   ['empty',/no usable text.*Output tokens/i],['output_limit',/output limit.*smaller/i],
   ['invalid_sequence',/Invalid action sequence/],['missing_field',/Missing action field/],['missing_plan',/required plan after a retry.*stopped/],
   ['invalid_action',/Invalid action\./],['invalid_block',/Invalid action block/],
   ['PRIVATE',/empty or incomplete/],[['empty'],/empty or incomplete/]
  ]){
   r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_incomplete_action',action_error,message:'PRIVATE'}}});
   const card=doc.getElementById('run-failure');
   assert.match(card.textContent,expected);
   assert.doesNotMatch(card.textContent,/PRIVATE|No tools ran|No files changed/);
  }
 }finally{r.dom.window.close();}
});

test('plan recovery does not expose rejected prose',()=>{
 const r=renderer(),doc=r.dom.window.document,run='a'.repeat(32);
 try{
  r.send({type:'runs',selected:run,busy:true,runs:[{id:run,state:'running'}]});
  r.send({type:'event',event:{kind:'agent.incomplete_action_retry',seq:1,run_id:run,
   data:{action_error:'missing_plan',text:'PRIVATE'}}});
  const notice=doc.getElementById('turn-recovery');
  assert.match(notice.textContent,/required plan.*before starting work/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('malformed action recovery explains the rejected format without exposing the proposal',()=>{
 const r=renderer(),doc=r.dom.window.document,run='a'.repeat(32);
 try{
  r.send({type:'runs',selected:run,busy:true,runs:[{id:run,state:'running'}]});
  const data={action_error:'invalid_action',text:'PRIVATE',message:'PRIVATE'};
  r.send({type:'event',event:{kind:'agent.incomplete_action_retry',seq:1,run_id:run,data}});
  const notice=doc.getElementById('turn-recovery');
  assert.match(notice.textContent,/invalid action format.*did not run/i);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  for(const [seq,shape,pattern] of [[2,'trailing_content',/extra content/],[3,'syntax',/malformed JSON/],[4,'PRIVATE',/invalid proposal/],
      [5,'command_arguments',/argument strings.*No command/],[6,'command_sequence',/extra text.*No command/],[7,'edit_entry_removed',/program entry point/],[8,'edit_multiple',/repeated markers/]]){
    r.send({type:'event',event:{seq,run_id:run,kind:'agent.invalid_proposal',data:{shape,text:'PRIVATE'}}});
    assert.match(notice.textContent,pattern);assert.doesNotMatch(notice.textContent,/PRIVATE/);
  }
  r.send({type:'event',event:{seq:9,run_id:run,kind:'agent.incomplete_action_retry',data:{action_error:'invalid_edit'}}});
  assert.match(notice.textContent,/repeated markers.*correction was requested/);
  r.send({type:'event',event:{kind:'agent.invalid_proposal',seq:10,run_id:run,data:{shape:'command_sequence',text:'PRIVATE'}}});
  r.send({type:'event',event:{kind:'agent.incomplete_action_retry',seq:11,run_id:run,data:{action_error:'invalid_block'}}});
  assert.match(notice.textContent,/extra text.*No command.*correction was requested/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  r.send({type:'event',event:{kind:'agent.invalid_proposal',seq:12,run_id:run,data:{shape:'rebuild_required',text:'PRIVATE'}}});
  assert.match(notice.textContent,/skipped.*executable.*source changed.*Rebuild/i);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  for(const [seq,shape,pattern] of [[13,'edit_anchors',/verify all changes/],[14,'edit_block_limit',/the edit block limit/],[15,'build_failed',/build failed.*Rebuild/],[16,'edit_anchor_missing',/did not match/],[17,'edit_anchor_ambiguous',/matched more than once/],[18,'edit_anchor_partial',/inside a line/],[19,'edit_anchor_order',/out of order/],[20,'command_envelope',/unsupported JSON command format.*No command/],[21,'edit_file_object',/raw file JSON.*did not apply/],[22,'command_json',/invalid JSON.*No command/],[23,'command_list',/at most 64 arguments.*No command/],[24,'command_chain',/chained commands.*No command ran/]]){
    r.send({type:'event',event:{seq,run_id:run,kind:'agent.invalid_proposal',data:{shape,text:'PRIVATE'}}});
    assert.match(notice.textContent,pattern);assert.doesNotMatch(notice.textContent,/PRIVATE/);
  }
  r.send({type:'event',event:{seq:25,run_id:run,kind:'agent.invalid_proposal',data:{shape:'command_scope_mismatch',text:'PRIVATE'}}});
  assert.match(notice.textContent,/requested command sequence or arguments.*No new command ran/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  r.send({type:'event',event:{seq:26,run_id:run,kind:'agent.invalid_proposal',data:{shape:'unexpected_arguments',text:'PRIVATE'}}});
  assert.match(notice.textContent,/extra arguments.*No command ran/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  for(const [seq,shape,pattern] of [[27,'create_end',/END_CREATE/],[29,'create_sequence',/duplicate/]]){
    r.send({type:'event',event:{seq,run_id:run,kind:'agent.invalid_proposal',data:{shape,text:'PRIVATE'}}});
    r.send({type:'event',event:{seq:seq+1,run_id:run,kind:'agent.incomplete_action_retry',data:{action_error:'invalid_block'}}});
    assert.match(notice.textContent,pattern);assert.match(notice.textContent,/correction was requested/);
    assert.doesNotMatch(notice.textContent,/PRIVATE/);
  }
  r.send({type:'event',event:{kind:'operation.awaiting_approval',seq:31,run_id:run,data:{}}});
  assert.match(notice.textContent,/^Earlier attempt · The new file list/);
  r.send({type:'event',event:{kind:'run.failed',seq:32,run_id:run,data:{...data,reason:'provider_incomplete_action'}}});
  const card=doc.getElementById('run-failure');
  assert.match(card.textContent,/Invalid action\. .*malformed proposal after a retry.*skipped it/);assert.doesNotMatch(card.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('malformed edit recovery and terminal status omit rejected text',()=>{
 const r=renderer(),doc=r.dom.window.document,run='a'.repeat(32);
 try{
  r.send({type:'runs',selected:run,busy:true,runs:[{id:run,state:'running'}]});
  const data={action_error:'invalid_edit',text:'PRIVATE',message:'PRIVATE'};
  r.send({type:'event',event:{kind:'agent.incomplete_action_retry',seq:1,run_id:run,data}});
  const notice=doc.getElementById('turn-recovery');
  assert.match(notice.textContent,/proposed edit had an invalid format/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  r.send({type:'event',event:{kind:'run.failed',seq:2,run_id:run,data:{...data,reason:'provider_incomplete_action'}}});
  const card=doc.getElementById('run-failure');
  assert.match(card.textContent,/skipped that edit/);assert.doesNotMatch(card.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('editor explains recovery on the selected CLI turn and ignores stale and foreign notices',()=>{
 const r=renderer(),doc=r.dom.window.document,run='app_'+'a'.repeat(64),other='b'.repeat(32);
 const select=(selected,state='running')=>r.send({type:'runs',selected,busy:state==='running',runs:[{id:selected,state}]});
 const emit=(kind,seq,run_id=run)=>r.send({type:'event',event:{kind,seq,run_id,data:{text:'PRIVATE'}}});
 try{
  select(run);emit('agent.incomplete_action_retry',1,other);
  const notice=doc.getElementById('turn-recovery');
  assert.ok(notice?.hidden);
  emit('agent.test_evidence_restored',1);
  assert.match(notice.textContent,/recorded CTest failure/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  emit('agent.incomplete_action_retry',2);
  assert.equal(notice.hidden,false);assert.match(notice.textContent,/Incomplete reply skipped/);
  emit('budget.model_call.started',3);select(run,'completed');
  assert.match(notice.textContent,/without executing/);
  r.send({type:'event',event:{kind:'agent.file_continuation',seq:4,run_id:run,data:{timeout_kind:'deadline',text:'PRIVATE'}}});
  assert.match(notice.textContent,/timed out.*not been written/);assert.doesNotMatch(notice.textContent,/PRIVATE/);
  emit('agent.file_continuation',6);emit('agent.provider_context_retry',5);
  assert.match(notice.textContent,/output limit/);
  assert.match(notice.textContent,/rest of the file/);
  emit('agent.provider_context_retry',7);assert.match(notice.textContent,/less context/);
  emit('agent.browser_evidence_required',8);assert.match(notice.textContent,/browser check/);
  emit('agent.command_repeat_skipped',9);assert.match(notice.textContent,/Skipped a duplicate command/);
  assert.doesNotMatch(notice.textContent,/success/);
  const skipped=(seq,previous_exit_code)=>r.send({type:'event',event:{seq,kind:'agent.command_repeat_skipped',run_id:run,data:{previous_exit_code,text:'PRIVATE'}}});
  skipped(10,2);assert.match(notice.textContent,/Previous exit code 2/);
  skipped(11,0);assert.match(notice.textContent,/Previous exit code 0/);
  skipped(12,'PRIVATE');assert.doesNotMatch(notice.textContent,/exit code|success/);
  emit('agent.command_evidence_required',13);assert.match(notice.textContent,/Checking the reply against command results/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  emit('agent.command_report_corrected',14);assert.match(notice.textContent,/could not confirm/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  const edited=(seq,name,skipped,run_id=run)=>r.send({type:'event',event:{seq,run_id,kind:'tool.completed',
    data:{name,data:{skipped,new_text:'PRIVATE'}}}});
  edited(15,'edit_file','duplicate_edit',other);
  edited(16,'run_command','duplicate_edit');
  edited(17,'edit_file','PRIVATE');
  assert.match(notice.textContent,/could not confirm/);
  edited(18,'edit_file','duplicate_edit');
  assert.match(notice.textContent,/Skipped a duplicate edit/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  emit('agent.command_repeat_skipped',17);assert.match(notice.textContent,/duplicate edit/);
  const conflict=(seq,failure_code,name='edit_file',run_id=run)=>r.send({type:'event',
    event:{seq,run_id,kind:'tool.failed',data:{name,data:{failure_code,message:'PRIVATE'}}}});
  conflict(19,'too_few_matches');
  assert.match(notice.textContent,/fewer places.*not applied/);
  conflict(20,'too_many_matches','read_file');
  conflict(21,'too_many_matches','edit_file',other);
  conflict(22,'PRIVATE');
  conflict(18,'file_version_conflict');
  assert.match(notice.textContent,/fewer places/);
  conflict(23,'too_many_matches');assert.match(notice.textContent,/more places/);
  conflict(24,'file_version_conflict');assert.match(notice.textContent,/changed after it was read/);
  conflict(25,'invalid_arguments');assert.match(notice.textContent,/invalid arguments.*not applied/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  select(other);assert.equal(notice.hidden,true);assert.equal(notice.textContent,'');
  emit('agent.incomplete_action_retry',9);assert.equal(notice.hidden,true);
  select(run,'completed');emit('agent.incomplete_action_retry',2);assert.equal(notice.hidden,false);
  r.send({type:'reset-run'});assert.equal(notice.hidden,true);
 }finally{r.dom.window.close();}
});

test('CLI run IDs retain timeout evidence only for canonical application identities',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const run_id of ['app_'+'a'.repeat(63),'app_'+'z'.repeat(64),'app_'+'a'.repeat(64)]){
   r.send({type:'event',event:{run_id,kind:'worker.model.request_timeout',data:{attempt_id:'3'.repeat(32),generation:'4'.repeat(32),phase:'response_headers',source:'native_operation'}}});
   r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'deadline'}}});
   assert.equal(doc.getElementById('run-failure').textContent.includes('waiting for response headers'),run_id==='app_'+'a'.repeat(64));
  }
 }finally{r.dom.window.close();}
});

test('confirmed provider failures retain usage and expose only recognized reasons in both metrics views',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const panel=doc.querySelector('#editor-metrics > #inspector-metrics');assert.ok(panel);
  for(const [failure,label,action_error] of [['provider_incomplete_action','Incomplete reply'],
      ['provider_incomplete_action','Invalid action','invalid_action'],['provider_incomplete_action','Empty reply','empty'],
      ['provider_incomplete_action','Incomplete reply','PRIVATE'],['provider_timeout','Provider timeout','invalid_action'],
      ['provider_http_error','Provider HTTP error'],['provider_protocol_error','Invalid provider response'],['provider_transport_error','Provider connection failed'],['PRIVATE','']]){
   const requests=[{kind:'retry',status:'retried',input:1459,output:41,cache:0},
     {kind:'attempt',status:'failed',failure,action_error,input:1570,output:39,cache:0,ms:26964}];
   r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Check'}}],
     turnMetrics:[{first:1,last:1,state:'failed',requests}]});
   for(const root of [panel,doc.getElementById('history')]){
    const rows=root.querySelectorAll('.request-meta');
    assert.match(rows[0].textContent,/Retried/);
    assert.ok(rows[1].textContent.includes('Failed · '+label));
    assert.doesNotMatch(root.textContent,/PRIVATE|Unconfirmed/);
    assert.equal(root.querySelector('tbody tr:last-child th').title,'Failed');
    assert.match(root.textContent,/3,109/);
   }
  }
 }finally{r.dom.window.close();}
});

test('stream failure metrics identify the provider signal without exposing raw details',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [code,text] of [['chat_stream_error','Provider stream error'],
     ['chat_quota_exhausted','Quota exhausted'],['PRIVATE','Invalid provider response']]){
   const failure='provider_protocol_error';
   const requests=[{kind:'attempt',status:'failed',failure,protocol_error_code:code,message:'PRIVATE',ms:163536}];
   r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Check'}}],
     turnMetrics:[{first:1,last:1,state:'failed',failure_reason:failure,requests}]});
   for(const root of [doc.querySelector('#editor-metrics > #inspector-metrics'),doc.getElementById('history')]){
    assert.ok(root.querySelector('.request-meta').textContent.includes(text),text);
    assert.doesNotMatch(root.textContent,/PRIVATE/);
   }
  }
 }finally{r.dom.window.close();}
});

test('a denied action explains why the run stopped without suggesting an automatic retry',()=>{
 const r=renderer();
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'permission_denied',message:'PRIVATE'}}});
  const card=r.dom.window.document.getElementById('run-failure');
  assert.equal(card.hidden,false);
  assert.match(card.textContent,/Permission was denied.*earlier actions in Activity/);
  assert.doesNotMatch(card.textContent,/PRIVATE|Execution failed|retry/i);
 }finally{r.dom.window.close();}
});

test('failed undo names only the saved action and relative workspace file',()=>{
 const r=renderer(),card=r.dom.window.document.getElementById('run-failure');
 try{
  const show=(restore_action,restore_path,reason='file_version_conflict')=>{
   r.send({type:'event',event:{kind:'run.failed',data:{reason,restore_action,restore_path}}});
   return card.querySelector('.restore-conflict')?.textContent;
  };
  for(const [action,label] of [['delete','Delete created file'],['recreate','Recreate deleted file'],['restore','Restore previous contents']]){
   assert.equal(show(action,'src/<img>.js'),label+' · src/<img>.js');
   assert.equal(card.querySelector('img'),null);
  }
  for(const path of ['/private','../private','src/../private','C:/private','a\\b','a\nb',null,{}])
   assert.equal(show('delete',path),undefined);
  assert.equal(show('unknown','file'),undefined);
  assert.equal(show('delete','file','permission_denied'),undefined);
 }finally{r.dom.window.close();}
});

test('a changed command input explains non-execution without reflecting private details',()=>{
 const r=renderer();
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'command_input_changed',message:'PRIVATE'}}});
  const card=r.dom.window.document.getElementById('run-failure');
  assert.equal(card.hidden,false);
  assert.match(card.textContent,/input appeared, changed or became unavailable.*command did not start.*earlier changes.*reread/);
  assert.doesNotMatch(card.textContent,/PRIVATE|after xMind read or wrote/);
 }finally{r.dom.window.close();}
});

test('a stale edit stops the batch without claiming previous changes were undone',()=>{
 const r=renderer();
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'file_version_conflict',message:'PRIVATE'}}});
  const card=r.dom.window.document.getElementById('run-failure');
  assert.equal(card.hidden,false);
  assert.match(card.textContent,/stopped before applying this change.*skipped.*earlier changes.*reread/);
  assert.doesNotMatch(card.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('work plan follows the selected run and never presents agent intent as verified results',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const select=(id,state)=>r.send({type:'runs',runs:[{id,state}],selected:id,busy:state==='running'});
 const plan=(revision,current,steps=['inspect','edit','test'],run_id='a')=>r.send({type:'event',event:{
   kind:'agent.work_plan',run_id,data:{revision,current,steps}}});
 const view=()=>doc.getElementById('work-plan');
 try{
  select('a','running');plan(1,1);
  assert.equal(view().nextElementSibling.id,'run-activity');
  assert.equal(view().querySelector('[aria-current]').textContent,'Inspect source');
  assert.match(view().textContent,/Agent intent only/);
  view().open=false;plan(2,2);plan(1,1);plan(3,4);plan(3,1,['test','private-marker']);
  plan(3,1,undefined,'b');
  assert.equal(view().open,false);
  assert.equal(view().querySelector('[aria-current]').textContent,'Edit files');
  assert.doesNotMatch(view().textContent,/private-marker|complete|passed/);
  r.send({type:'event',event:{kind:'run.failed',run_id:'a',data:{}}});
  assert.match(view().textContent,/Last plan/);assert.equal(view().querySelector('[aria-current]'),null);
  select('b','completed');assert.equal(view(),null);
  plan(1,1,undefined,'b');assert.equal(view().open,false);assert.match(view().textContent,/Last plan/);
  r.send({type:'reset-run'});assert.equal(view(),null);
 }finally{r.dom.window.close();}
});

test('repeated reads explain the stop without disclosing file content',()=>{
 const r=renderer();
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'repeated_read',message:'PRIVATE'}}});
  const card=r.dom.window.document.getElementById('run-failure');
  assert.equal(card.hidden,false);
  assert.match(card.textContent,/unchanged page or sequence of pages four times.*skipped the remaining actions.*Activity/);
  assert.doesNotMatch(card.textContent,/PRIVATE/);
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'repeated_edit_conflict',message:'PRIVATE'}}});
  assert.match(card.textContent,/same edit failed to match three times.*None of those attempts.*Activity/);
  assert.doesNotMatch(card.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('a repeated command limit explains the prior success without claiming the turn succeeded',()=>{
 const r=renderer();
 try{
  r.send({type:'event',event:{kind:'run.failed',data:{reason:'repeated_command',message:'PRIVATE'}}});
  const card=r.dom.window.document.getElementById('run-failure');
  assert.equal(card.hidden,false);assert.match(card.textContent,/skipped the repeats.*send a new request/);
  assert.doesNotMatch(card.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('interrupted model requests keep missing usage unknown in the transcript and session metrics',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const panel=doc.querySelector('#editor-metrics > #inspector-metrics');assert.ok(panel);
  r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Check'}}],
    turnMetrics:[{first:1,last:1,state:'failed',requests:[{kind:'attempt',status:'interrupted'}]}]});
  for(const root of [panel,doc.getElementById('history')]){
   assert.match(root.querySelector('.request-meta').textContent,/Interrupted/);
   const row=root.querySelector('tbody tr');
   assert.equal(row.querySelector('th').title,'Interrupted');
   assert.ok([...row.querySelectorAll('td')].every(cell=>cell.textContent==='—'));
  }
 }finally{r.dom.window.close();}
});

test('collapsed Metrics rows show turn latency, token coverage and only the terminal HTTP error',()=>{
 const r=renderer(),doc=r.dom.window.document;
 const error={status:'failed',failure:'provider_http_error',http_status:503,ms:30101};
 const turn={first:1,last:1,state:'failed',failure_reason:error.failure,elapsed_ms:30111,requests:[error]};
 const show=overrides=>{
  r.send({type:'history',history:[],turnMetrics:[{...turn,...overrides}]});
  const row=doc.querySelector('#inspector-metrics details.turn-usage');
  assert.ok(!row.open);
  return [...row.querySelectorAll('summary .usage-number,summary .turn-counts span')].map(x=>x.textContent);
 };
 try{
  assert.deepEqual(show({}),['Time 30.11s','In —','Out —','Cache —','Total —','HTTP 503']);
  const ok={status:'completed',input:100,output:4,cache:0,ms:250};
  assert.deepEqual(show({state:'completed',requests:[ok],elapsed_ms:undefined}),
   ['Model 0.25s','In 100','Out 4','Cache 0','Total 104']);
  assert.deepEqual(show({requests:[ok,error]}),['Time 30.11s','In ≥100','Out ≥4','Cache ≥0','Total ≥104','HTTP 503']);
  for(const overrides of [{requests:[error,ok]},{state:'cancelled'},{failure_reason:'agent_error'},
   {requests:[{...error,http_status:'503'}]},{requests:[{...error,http_status:600}]}])
   assert.doesNotMatch(show(overrides).join(' '),/HTTP/);
 }finally{r.dom.window.close();}
});
test('completed turns without model requests show elapsed time without fake token counts',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const history=[{seq:1,role:'user',data:{content:'Check desktop status'}},
   {seq:2,role:'assistant',id:'msg_2',data:{content:'Typing is disabled.'}}];
  const local={first:1,last:2,state:'completed',elapsed_ms:4235,requests:[]};
  const show=turn=>r.send({type:'history',history,turnMetrics:[turn]});
  show(local);
  const card=doc.querySelector('#history .assistant');
  assert.ok(card.querySelector('.message-fork'));
  assert.equal(card.querySelector('.response-metrics'),null);
  for(const root of [card,doc.getElementById('inspector-metrics')]){
   const detail=root.querySelector('details[data-turn="1"]');
   assert.match(detail.querySelector('summary').textContent,/0 model requests.*4.24s/);
   assert.match(detail.textContent,/No model request was recorded/);
   assert.doesNotMatch(detail.textContent,/Cache hit rate|In —|— tok|Model —/);
  }
  // Legacy history can contain provider counts without a request ledger.
  history[1].data.usage={prompt_tokens:113,completion_tokens:17,total_tokens:130};
  show(local);
  assert.match(doc.querySelector('#history .response-metrics').textContent,/113.*17.*130/);
  delete history[1].data.usage;
  show({...local,requests:[null]});
  assert.doesNotMatch(doc.getElementById('history').textContent,/0 model requests/);
  show({...local,requests:[{kind:'attempt',status:'unconfirmed'}]});
  assert.match(doc.getElementById('history').textContent,/1 request.*In —/);
 }finally{r.dom.window.close();}
});

test('cancelled turns show local outcomes separately from provider receipts even without a request',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const panel=doc.querySelector('#editor-metrics > #inspector-metrics');assert.ok(panel);
  const history=[1,2,3,4].map(seq=>({role:'user',seq,data:{content:'Check '+seq}}));
  const turns=['cancelled','cancelled','failed','completed'].map((state,i)=>({
   first:i+1,last:i+1,state,requests:i===0?[{kind:'attempt',status:'unconfirmed',ms:75500}]:[]
  }));
  r.send({type:'history',history,turnMetrics:turns});
  for(const root of [panel,doc.getElementById('history')]){
   const turn=i=>root.querySelector('details[data-turn="'+i+'"]');
   assert.match(turn(1).querySelector('summary').textContent,/Cancelled · 1 request/);
   assert.match(turn(1).textContent,/xMind stopped this turn.*provider did not confirm/);
   assert.match(turn(1).querySelector('.request-meta').textContent,/Unconfirmed/);
   assert.match(turn(2).querySelector('summary').textContent,/Cancelled · 0 requests/);
   assert.doesNotMatch(turn(2).textContent,/provider did not confirm/);
   assert.match(turn(3).querySelector('summary').textContent,/Failed · 0 requests/);
  }
  const counts=Object.fromEntries([...panel.querySelectorAll('dt')].map(el=>[el.textContent,el.nextElementSibling.textContent]));
  assert.equal(counts['Cancelled turns'],'2');assert.equal(counts['Failed turns'],'1');
  assert.equal(counts.Requests,'1');assert.equal(counts['Total tokens'],'—');
 }finally{r.dom.window.close();}
});

test('Edge receives a fresh accessible action on Queue to Send without retaining a stale click handler',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.dom.window.xMindView={};
  const w=r.dom.window,deliver=data=>w.dispatchEvent(new w.MessageEvent('message',{data,source:w,origin:w.location.origin}));
  deliver({type:'capabilities',execution:true,models:[]});
  deliver({type:'sessions',sessions:[{id:'session',title:'Current',active:true}],selected:'session'});
  deliver({type:'status',text:'running'});
  const queue=doc.getElementById('send');
  assert.equal(queue.getAttribute('aria-label'),'Queue ↑');
  queue.focus();
  deliver({type:'status',text:'completed'});
  const send=doc.getElementById('send');
  assert.notEqual(send,queue);
  assert.equal(send.getAttribute('aria-label'),'Send ↑');
  assert.equal(doc.activeElement,send);
  const prompt=doc.getElementById('prompt');
  prompt.value='Review the tests';prompt.dispatchEvent(new r.dom.window.Event('input'));
  assert.equal(doc.getElementById('send'),send);
  queue.click();assert.equal(r.posted.filter(m=>m.type==='send').length,0);
  send.click();send.click();assert.equal(r.posted.filter(m=>m.type==='send').length,1);
  assert.equal(doc.getElementById('send').textContent,'Sending…');
 }finally{r.dom.window.close();}
});

test('session metrics count failed turns and retries and expose per-request model, timing and disposition',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const panel=doc.querySelector('#editor-metrics > #inspector-metrics');assert.ok(panel);
  const history=[{role:'user',seq:1,data:{content:'Check'}}];
  const requests=[{kind:'retry',status:'retried',requested_model:'scheduled-v1',input:20,retry_reason:'incomplete_action',action_error:'empty',retry_format:'json'},
    {kind:'tool',status:'completed',model:'actual-v2',ttft:1250,ms:2500,input:24,output:3,cache:0},
    {kind:'attempt',status:'unconfirmed',model:'<img src=x>',requested_model:'sk-PRIVATE'}];
  r.send({type:'history',history,turnMetrics:[{first:1,last:1,state:'failed',requests},
    {first:2,last:2,state:'completed',requests:[]},{first:3,last:3,state:'cancelled',requests:[]}]});
  const totals=Object.fromEntries([...panel.querySelectorAll('dt')].map(el=>[el.textContent,el.nextElementSibling.textContent]));
  assert.equal(totals['Failed turns'],'1');assert.equal(totals.Retries,'1');
  for(const root of [panel,doc.getElementById('history')]){
   const rows=root.querySelectorAll('.request-meta');
   assert.equal(rows.length,3);
   assert.match(rows[0].textContent,/Retried · Empty reply · JSON retry.*Requested scheduled-v1/);
   assert.match(rows[1].textContent,/Completed.*actual-v2/);
   assert.match(rows[2].textContent,/Unconfirmed.*Model —/);
   assert.doesNotMatch(rows[2].textContent,/PRIVATE|img/);
   assert.match(root.textContent,/1.25s/);
  }
 }finally{r.dom.window.close();}
});

test('a recovered read identifies the expired clock only on the retried request',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const limits={first_output_ms:300000,deadline_ms:480000,idle_ms:60000,remaining_ms:599953,run_ms:600000};
  const retry={kind:'retry',status:'retried',retry_reason:'read_answer_timeout',failure:'provider_timeout',
    received_output:false,phase:'response_body',response_format:'stream',timeout_kind:'deadline',deadline_ms:300000,
    idle_ms:60000,ms:300040,limits};
  const answer={kind:'reply',status:'completed',input:787,output:58,cache:0,ms:38734,
    limits:{deadline_ms:299903,idle_ms:60000,remaining_ms:299903,run_ms:600000}};
  for(const [changes,expected] of [
    [{},'First output limit reached after 5m 0.0s'],
    [{timeout_kind:'idle',ms:60452},'Network idle limit reached after 1m 0.5s'],
    [{timeout_kind:'idle',ms:undefined},'Network idle limit reached'],
    [{limits:{...limits,first_output_ms:undefined,deadline_ms:300000}},'Call limit reached after 5m 0.0s'],
    [{ms:100},null],[{phase:'response_headers'},null],[{failure:'provider_transport_error'},null],
    [{timeout_kind:'idle',idle_ms:1},null],
    [{timeout_kind:'PRIVATE'},null],[{deadline_ms:299903},null],[{ttft:0},null],
    [{received_output:true},null],[{limits:undefined},null],[{response_format:'json'},null]
  ]){
   r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Read'}}],
    turnMetrics:[{first:1,last:1,state:'completed',requests:[{...retry,...changes},answer]}]});
   for(const root of [doc.getElementById('history'),doc.getElementById('inspector-metrics')]){
    const rows=[...root.querySelectorAll('.request-meta')].map(row=>row.textContent);
    assert.equal(rows.length,2);
    assert.match(rows[0],/Retried with tools disabled/);
    if(expected)assert.ok(rows[0].includes(expected),rows[0]);
    else assert.doesNotMatch(rows[0],/limit reached|PRIVATE/);
    assert.doesNotMatch(rows[1],/limit reached|Retried/);
    assert.doesNotMatch(root.textContent,/turn reached|Selected run failed/i);
   }
  }
 }finally{r.dom.window.close();}
});

test('turn explains provider stops with empty content and counts only matched attempts',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=requests=>r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Check'}}],
   turnMetrics:[{first:1,last:1,state:'failed',requests}]});
  const retry={kind:'retry',status:'retried',retry_reason:'incomplete_action',action_error:'empty',
   response_format:'stream',content_state:'empty',retry_format:'json',output:52};
  const failed={status:'failed',failure:'provider_incomplete_action',action_error:'empty',
   response_format:'json',content_state:'empty',output:49};
  const tool={kind:'tool',status:'completed',output:78};
  const check=pattern=>{
   for(const root of [doc.getElementById('inspector-metrics'),doc.getElementById('history')]){
    const rows=root.querySelectorAll('.empty-turn-details');
    assert.equal(rows.length,pattern?1:0);
    if(pattern)assert.match(rows[0].textContent,pattern);
   }
  };
  show([tool,retry,failed]);check(/2 empty replies · 101 output tokens included in this turn.*“stop”.*No action ran from these replies/);
  show([retry,{...failed,output:undefined}]);check(/2 empty replies · ≥52 output tokens/);
  show([{...failed,output:undefined}]);check(/1 empty reply[.] The provider/);
  show([tool,{...failed,content_state:undefined},{...retry,action_error:'output_limit'},
   {...failed,response_format:'PRIVATE'},{...failed,status:'completed'}]);check(null);
 }finally{r.dom.window.close();}
});
test('session empty replies count explicit failures and retries without double counting output',()=>{
 const r=renderer(),doc=r.dom.window.document,panel=doc.getElementById('inspector-metrics');
 try{
  const show=requests=>r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Check'}}],
   turnMetrics:[{first:1,last:1,state:'failed',requests}]});
  const totals=()=>Object.fromEntries([...panel.querySelectorAll('dt')].map(el=>[el.textContent,el.nextElementSibling.textContent]));
  const failed={status:'failed',failure:'provider_incomplete_action',action_error:'empty',output:45};
  const retry={kind:'retry',status:'retried',retry_reason:'incomplete_action',action_error:'empty'};
  const other=[{...failed,status:'completed',output:0},{...failed,failure:'provider_timeout',output:2},
   {...retry,retry_reason:'command_evidence',output:3},{...failed,action_error:'invalid_block',output:5}];
  show([...other,failed,retry]);
  assert.equal(totals()['Empty replies'],'2');assert.equal(totals().Output,'≥55');
  assert.match(panel.textContent,/1 retried · 1 failed · ≥45/);
  assert.doesNotMatch(panel.textContent,/Empty reply format/);
  show([{...retry,response_format:'stream',content_state:'empty',retry_format:'json'},
    {...failed,response_format:'json',content_state:'null'},retry,
    {...failed,response_format:'PRIVATE',content_state:'PRIVATE'},
    {...failed,status:'completed',response_format:'stream',content_state:'missing'}]);
  assert.match(panel.textContent,/Empty reply format · Streaming 1 · JSON 1 · Unknown 2/);
  for(const root of [panel,doc.getElementById('history')]){
   const rows=root.querySelectorAll('.request-meta');
   assert.match(rows[0].textContent,/JSON retry.*Stream returned empty string/);
   assert.match(rows[1].textContent,/JSON response returned null content/);
   for(const row of [...rows].slice(2))assert.doesNotMatch(row.textContent,/returned|PRIVATE/);
  }
  show(other);assert.equal(totals()['Empty replies'],undefined);
 }finally{r.dom.window.close();}
});
test('retry details are fixed labels bound to rejected requests, with legacy format left unknown',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const row={kind:'retry',status:'retried',retry_reason:'incomplete_action',action_error:'invalid_edit',retry_format:'stream'};
  const requests=[row,{...row,action_error:'output_limit',retry_format:undefined},
   {...row,retry_reason:'PRIVATE',retry_format:'<img src=x>'},
   {...row,kind:'reply',status:'completed'},{...row,action_error:'empty'},
   {...row,action_error:undefined,retry_format:undefined}];
  r.send({type:'history',history:[{role:'user',seq:1,data:{content:'Check'}}],
    turnMetrics:[{first:1,last:1,state:'failed',requests}]});
  for(const root of [doc.getElementById('inspector-metrics'),doc.getElementById('history')]){
   const rows=[...root.querySelectorAll('.request-meta')].map(row=>row.textContent);
   assert.equal(rows.length,6);
   assert.match(rows[0],/Retried · Invalid edit · Streaming retry/);
   assert.match(rows[1],/Retried · Output limit reached/);
   assert.doesNotMatch(rows.slice(1,4).concat(rows[5]).join(' '),/Streaming retry|JSON retry|PRIVATE|img|Invalid edit/);
   assert.match(rows[4],/Retried · Empty reply · Streaming retry/);
   assert.match(rows[5],/Retried · Incomplete reply · Model —/);
  }
 }finally{r.dom.window.close();}
});

test('confirmed external cancellation keeps the draft with a distinct resubmission notice',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session',active:true}],selected:'s'});
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  prompt.value='Follow up';doc.getElementById('send').click();
  const ticket=r.posted.at(-1).ticket;
  r.send({type:'submission-result',ticket,accepted:false,queueCancelled:true});
  r.send({type:'status',text:'running'});
  const note=doc.getElementById('submission-notice');
  assert.equal(note.hidden,false);assert.match(note.textContent,/cancelled.*new request/i);
  assert.equal(prompt.value,'Follow up');assert.equal(r.posted.filter(m=>m.type==='send').length,1);
 }finally{r.dom.window.close();}
});

for(const mode of ['original','edited','checking'])test('confirmed inbox cancellation releases only its own uncertain queue receipt · '+mode,()=>{
 const edited=mode==='edited';
 const r=renderer(),w=r.dom.window,doc=w.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 try{
  r.send({type:'sessions',sessions:[{id:'s',title:'Session'}],selected:'s'});
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  const id='inbox_saved',text='Review the last test';
  prompt.value=text;button.click();
  r.send({type:'submission-result',ticket:r.posted.at(-1).ticket,accepted:false,checkQueue:id});
  const items=[id,'inbox_other'].map(id=>({id,session_id:'s',state:'queued',content:text}));
  r.send({type:'inbox',items});
  const cancel=id=>{
   doc.querySelector('button[data-inbox-id="'+id+'"]').click();
   return {type:'queued-input-cancelled',id,session:'s',ticket:r.posted.at(-1).ticket};
  };
  r.send(cancel('inbox_other'));
  assert.equal(button.textContent,'Check queue');
  const confirmation=cancel(id);
  r.send({...confirmation,ticket:'stale'});
  assert.equal(button.textContent,'Check queue');
  if(edited){prompt.value='Keep my edits';prompt.dispatchEvent(new w.Event('input'));}
  let lookup;
  if(mode==='checking'){
   button.click();lookup=r.posted.at(-1);
   assert.equal(lookup.checkQueue,id);
  }
  r.send(confirmation);
  if(lookup)r.send({type:'submission-result',ticket:lookup.ticket,accepted:false,checkQueue:id});
  assert.equal(prompt.value,edited?'Keep my edits':text);
  assert.equal(button.textContent,'Queue ↑');
  assert.equal(doc.getElementById('check-previous').hidden,true);
  assert.equal(r.posted.filter(m=>m.type==='send'&&!m.checkQueue).length,1);
  if(!edited)assert.match(doc.getElementById('submission-notice').textContent,/cancelled.*new request/i);
 }finally{w.close();}
});

test('Check queue keeps its identity across sessions and idle, then releases the cancelled draft',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt'),button=doc.getElementById('send');
 try{
  const sessions=[{id:'s',title:'Session'},{id:'other',title:'Other'}],id='inbox_saved';
  const select=selected=>r.send({type:'sessions',sessions,selected});
  select('s');
  r.send({type:'capabilities',execution:true,models:[{id:'fixture'}],model:'fixture'});
  r.send({type:'runs',selected:'a',runs:[{id:'a',state:'running'}],busy:true});
  prompt.value='Follow up';button.click();
  r.send({type:'submission-result',ticket:r.posted.at(-1).ticket,accepted:false,checkQueue:id});
  assert.equal(button.textContent,'Check queue');
  select('other');assert.notEqual(button.textContent,'Check queue');
  select('s');r.send({type:'runs',selected:'a',runs:[{id:'a',state:'completed'}],busy:false});
  assert.equal(button.textContent,'Check queue');
  button.click();const check=r.posted.at(-1);
  assert.equal(check.checkQueue,id);assert.equal(button.textContent,'Checking…');assert.ok(button.disabled);
  r.send({type:'submission-result',ticket:check.ticket,accepted:false});
  assert.equal(button.textContent,'Check queue');
  button.click();r.send({type:'submission-result',ticket:r.posted.at(-1).ticket,accepted:false,queueCancelled:true});
  assert.equal(prompt.value,'Follow up');assert.match(button.textContent,/Send/);
  assert.match(doc.getElementById('submission-notice').textContent,/cancelled.*new request/i);
 }finally{r.dom.window.close();}
});

test('duplicate editor titles use hover IDs and preserve selection and original names',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const title='Edit intervals.mk to add one more regression check that a negati';
  const sessions=['12345678aa','12345678bb','abcdef0123'].map(id=>({id,title}));
  sessions[1].active=true;
  r.send({type:'sessions',sessions,selected:sessions[1].id});
  const picker=doc.getElementById('sessions');
  assert.deepEqual([...picker.options].map(o=>o.textContent),
    [title,'● Running · '+title,title]);
  assert.equal(picker.selectedOptions[0].title,title+' · 12345678bb');
  assert.equal(picker.value,'12345678bb');
  assert.equal(picker.selectedOptions[0].dataset.sessionTitle,title);
 }finally{r.dom.window.close();}
});

test('switching out of a fork keeps the new draft and scope through delayed session updates',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document,picker=doc.getElementById('sessions');
 const prompt=doc.getElementById('prompt'),button=doc.getElementById('send'),note=doc.getElementById('fork-context');
 const sessions=[{id:'root',title:'Original'},{id:'child',title:'Fork',parent_id:'root',fork:{session_id:'root'}}];
 const publish=selected=>r.send({type:'sessions',sessions,selected,workspace_id:'project'});
 const choose=id=>{picker.value=id;picker.dispatchEvent(new win.Event('change'));return r.posted.at(-1);};
 try{
  publish('child');
  r.send({type:'capabilities',execution:true,models:[{id:'model'}],model:'model'});
  const request=choose('root');
  prompt.value='Test original';prompt.dispatchEvent(new win.Event('input'));
  r.send({type:'history',history:[],turnMetrics:[]});
  assert.equal(note.hidden,true);
  assert.doesNotMatch(doc.getElementById('inspector-metrics').textContent,/this fork/);
  publish('child');
  assert.equal(picker.value,'root');assert.equal(prompt.value,'Test original');assert.ok(button.disabled);
  publish('root');assert.ok(button.disabled);
  r.send({type:'selection-result',id:'root',selectionTicket:request.selectionTicket,ready:true});
  button.click();assert.equal(r.posted.at(-1).expectedSession,'root');
  choose('child');assert.equal(note.hidden,false);
 }finally{win.close();}
});

test('conversation loading blocks Enter, ignores stale replies and retries selection without sending the draft',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document,picker=doc.getElementById('sessions'),prompt=doc.getElementById('prompt');
 const button=()=>doc.getElementById('send');
 const choose=id=>{picker.value=id;picker.dispatchEvent(new win.Event('change'));return r.posted.at(-1);};
 const reply=(request,ready)=>r.send({type:'selection-result',id:request.id,selectionTicket:request.selectionTicket,ready});
 try{
  r.send({type:'sessions',sessions:['one','two'].map(id=>({id,title:id})),selected:'one'});
  r.send({type:'capabilities',execution:true,models:[{id:'model'}],model:'model'});
  const old=choose('two');choose('one');const selected=choose('two');
  assert.equal(selected.type,'select');assert.ok(selected.selectionTicket);
  prompt.value='Build and test';prompt.dispatchEvent(new win.Event('input'));
  r.send({type:'runs',runs:[],busy:false});reply(old,true);
  assert.equal(button().textContent,'Loading…');assert.ok(button().disabled);
  prompt.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  reply(selected,false);assert.equal(button().textContent,'Retry load');
  button().click();const retry=r.posted.at(-1);
  assert.equal(retry.type,'select');assert.equal(retry.id,'two');assert.notEqual(retry.selectionTicket,selected.selectionTicket);
  reply(selected,true);assert.ok(button().disabled);
  reply(retry,true);assert.equal(button().textContent,'Send ↑');
  assert.equal(prompt.value,'Build and test');assert.equal(r.posted.filter(m=>m.type==='send').length,0);
  button().click();assert.equal(r.posted.at(-1).expectedSession,'two');
 }finally{win.close();}
});

test('live public preview survives a matching stream failure without exposing tool drafts',()=>{
 const r=renderer(),doc=r.dom.window.document,run='d'.repeat(32),attempt_id='b'.repeat(32);
 const send=(kind,seq,data={})=>r.send({type:'event',event:{kind,seq,data,run_id:run}});
 const preview=()=>doc.getElementById('reply-preview');
 try{
  r.send({type:'runs',selected:run,runs:[{id:run,state:'running'}]});
  const preserved=['chat_stream_error','chat_quota_exhausted','chat_concurrency_limit',
      'chat_authentication','chat_model_unavailable','chat_context_limit'];
  for(const variant of [...preserved,'timeout','mismatch','done','tool','other','retry','cancel']){
   r.send({type:'reset-run'});
   send('budget.model_call.started',1,{attempt_id});
   send('model.text',2,{pending:true,text:'hidden'});
   send('model.reasoning',3,{text:'private'});
   assert.equal(preview(),null);
   send('model.text',4,{text:'<img>'});
   send('model.text',5,{text:'draft'});
   assert.equal(preview()?.querySelector('pre').textContent,'<img>draft');
   assert.equal(preview().querySelector('img'),null);
   if(variant==='done')send('model.done',6);
   if(variant==='tool')send('model.tool_delta',6,{arguments:'private'});
   if(variant==='cancel')send('run.cancelled',6);
   send('budget.model_call.finished',7,{attempt_id:variant==='mismatch'?'a'.repeat(32):attempt_id,was_started:true});
   assert.equal(preview(),null);
   if(variant==='retry')send('budget.model_call.started',8,{attempt_id:'a'.repeat(32)});
   send('run.failed',9,variant==='timeout'?{reason:'provider_timeout'}:
     {reason:'provider_protocol_error',protocol_error_code:variant==='other'?'chat_rate_limit':preserved.includes(variant)?variant:'chat_stream_error'});
   const partial=doc.querySelector('#run-failure details pre')?.textContent;
   assert.equal(partial==='<img>draft',[...preserved,'timeout'].includes(variant),variant);
  }
 }finally{r.dom.window.close();}
});

test('restart inspector preserves only the interrupted public answer as inert text',()=>{
 const r=renderer(),doc=r.dom.window.document,run='app_'+'d'.repeat(64),attempt_id='b'.repeat(32);
 const send=(kind,seq,data={},run_id=run)=>r.send({type:'event',event:{kind,seq,data,run_id}});
 const card=doc.getElementById('run-failure');
 try{
  r.send({type:'runs',selected:run,runs:[{id:run,state:'failed'}]});
  for(const variant of ['normal','foreign','tool','mismatch','finished','long']){
   r.send({type:'reset-run'});
   send('budget.model_call.started',1,{attempt_id});
   send('model.text',2,{text:'old'});
   send('budget.model_call.started',3,{attempt_id:'a'.repeat(32)});
   send('model.reasoning',4,{text:'private'});
   send('model.text',5,{pending:true,text:'hidden'});
   send('model.text',6,{text:'unrelated'},'c'.repeat(32));
   send('model.text',7,{text:variant==='long'?'x'.repeat(18000):'<script>half</script>'});
   send('model.text',7,{text:'duplicate'});
   if(variant==='tool')send('model.tool_delta',8,{arguments:'private'});
   if(variant==='finished')send('budget.model_call.finished',8);
   send('budget.model_call.interrupted',9,{attempt_id:variant==='mismatch'?attempt_id:'a'.repeat(32),was_started:true,reason:'server_restart'},variant==='foreign'?'c'.repeat(32):run);
   send('run.failed',10,{reason:'server_restart'});
   r.send({type:'transcript',history:[]});
   assert.equal(card.querySelector('script'),null);
   const text=card.querySelector('details pre')?.textContent;
   assert.equal(text,variant==='normal'?'<script>half</script>':variant==='long'?'x'.repeat(16384):undefined,variant);
   assert.equal(doc.getElementById('live').children.length,0);
  }
 }finally{r.dom.window.close();}
});

test('browser approvals show literal arguments before Allow and fail closed on unreadable actions',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=(id,args,check=false)=>{
   const plan={server_config_id:check?'xmind-browser':'browser-fixture',peer_tool:check?'browser_check':'browser_use',config_revision:1,arguments_json:args};
   r.send({type:'operations',operations:[{id,tool:'mcp_tool',state:'awaiting_approval',workspace_id:'fixture-root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify(plan),result_json:'{}'}]});
  };
  const button=name=>[...doc.querySelectorAll('#operations button')].find(b=>b.textContent===name);
  show('type',JSON.stringify({action:'type',index:0,text:'<fixture-input>'}));
  const panel=doc.querySelector('#operations');
  assert.match(panel.textContent,/Browser action · type/);
  assert.ok(panel.textContent.indexOf('<fixture-input>')>=0&&panel.textContent.indexOf('<fixture-input>')<panel.textContent.indexOf('Allow tool'));
  assert.equal(panel.querySelector('fixture-input'),null);
  assert.equal(button('Allow tool').disabled,false);
  show('citation',JSON.stringify({action:'snapshot',cite:true}));
  assert.match(panel.textContent,/share the page URL.*path.*model.*history.*Deny/);
  show('plain',JSON.stringify({action:'snapshot'}));
  assert.doesNotMatch(panel.textContent,/share the page URL/);
  for(const [i,input] of ['{','null','[]','{}','{"action":""}'].entries()){
   show('invalid-'+i,input);
   assert.equal(button('Allow tool').disabled,true);
   assert.equal(button('Deny').disabled,false);
  }
  show('check','{}',true);
  assert.equal(button('Allow tool').disabled,true);
  button('Deny').click();
  assert.equal(r.posted.at(-1).decision,'deny');
 }finally{r.dom.window.close();}
});

test('revoked browser approvals explain the stopped action on replay and never imply unknown effects were prevented',()=>{
 const r=renderer(),doc=r.dom.window.document,run='revoked',card=doc.getElementById('run-failure');
 try{
  const item={id:'revoked-op',run_id:run,tool:'mcp_tool',workspace_id:'fixture',expires_unix_ms:Date.now()+60000,
   arguments_json:JSON.stringify({server_config_id:'browser-fixture',peer_tool:'browser_use',config_revision:1,arguments_json:'{"action":"snapshot"}'}),
   state:'failed',result_json:'{"reason":"backend_authority_unavailable_before_mcp_dispatch"}'};
  const failure={type:'event',event:{kind:'run.failed',run_id:run,data:{reason:'agent_execution_failed'}}};
  r.send(failure);
  r.send({type:'operations',operations:[item]});
  assert.match(card.textContent,/could not confirm browser access/);
  assert.doesNotMatch(card.textContent,/Execution failed\. Inspect/);
  r.send(failure);
  assert.match(card.textContent,/did not send the last action to the browser/);
  r.send({type:'operations',operations:[{...item,state:'uncertain',result_json:'{"reason":"mcp_dispatch_outcome_unknown"}'}]});
  assert.doesNotMatch(card.textContent,/did not send/);
  assert.match(card.textContent,/Execution failed\. Inspect/);
  r.send({type:'event',event:{kind:'run.failed',run_id:run,data:{reason:'browser_dispatch_blocked',message:'PRIVATE'}}});
  assert.match(card.textContent,/did not send the last action.*Activity.*Browser use/);
  assert.doesNotMatch(card.textContent,/PRIVATE/);
 }finally{r.dom.window.close();}
});

test('missing device access shows a scoped failure and does not repeat a request',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [reason,message] of [
   ['browser_tab_unavailable',/No browser tab is shared.*Settings.*Browser use.*new request/],
   ['browser_binding_changed',/Browser access changed.*earlier actions.*new request/],
   ['browser_results_unavailable',/No visible search results.*visible browser.*Settings.*Run without a window/],
   ['browser_challenge',/Human verification required.*released the tab.*Settings.*new request/],
   ['browser_origin_changed',/page changed site.*released the tab.*Settings.*new request/],
   ['browser_evidence_missing',/did not verify.*Activity.*fresh browser snapshot/],
   ['read_evidence_missing',/recorded file reads.*requested sequence.*offsets in Activity/],
   ['command_evidence_missing',/reported a command or output.*could not verify.*Activity.*retrying the command/],
   ['desktop_status_unavailable',/Desktop status is unavailable.*Access was not checked/]
  ]){
   r.send({type:'event',event:{kind:'run.failed',run_id:'run',data:{reason,message:'PRIVATE'}}});
   const card=doc.getElementById('run-failure');
   assert.equal(card.hidden,false);
   assert.match(card.textContent,message);
   assert.doesNotMatch(card.textContent,/PRIVATE|Execution failed\. Inspect/);
   assert.ok(!r.posted.some(m=>m.type==='send'));
  }
 }finally{r.dom.window.close();}
});

test('browser check summaries distinguish MCP delivery from verified assertion results on replay',()=>{
 const r=renderer(),doc=r.dom.window.document,run='check-run',card=doc.getElementById('run-failure');
 try{
  const plan={server_config_id:'xmind-browser',peer_tool:'browser_check',config_revision:1,arguments_json:'{"expect":"PRIVATE","url":"http://127.0.0.1:5173/"}'};
  const op={id:'check',run_id:run,tool:'mcp_tool',state:'succeeded',expires_unix_ms:0,arguments_json:JSON.stringify(plan)};
  const render=(result,changes={},rpc={})=>{
   const response={jsonrpc:'2.0',id:'req',result:{content:[{type:'text',text:JSON.stringify(result)}]},...rpc};
   const receipt={acknowledged_by_peer:true,operation_id:op.id,request_id:'req',server_config_id:plan.server_config_id,config_revision:1,response_json:JSON.stringify(response),...changes};
   r.send({type:'operations',operations:[{...op,result_json:JSON.stringify(receipt)}]});
  };
  const check=label=>{
   for(const el of [card,doc.querySelector('#operations h4')]){
    assert.ok(el.textContent.includes('Browser check · '+label),el.textContent);
    assert.doesNotMatch(el.textContent,/reported success|succeeded|PRIVATE/);
   }
  };
  render({passed:false,reason:'expect'});
  const live=doc.getElementById('turn-result');
  const select=id=>r.send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  select(run);
  assert.equal(live.textContent,'Browser check · failed · expected text not visible');
  select('other');assert.equal(live.textContent,'');
  select(run);assert.equal(live.hidden,false);
  const items=[{passed:true,matched:true,typed:false,clicked:false,status:200,errors:0,text:'PRIVATE'},
    {passed:false,reason:'expect'},{passed:true,error:'PRIVATE'}].map((result,index)=>{
    const id='check-'+index;
    const response_json=JSON.stringify({jsonrpc:'2.0',id,result:{content:[{type:'text',text:JSON.stringify(result)}]}});
    return {...op,id,result_json:JSON.stringify({acknowledged_by_peer:true,operation_id:id,request_id:id,
      server_config_id:plan.server_config_id,config_revision:1,response_json})};
  });
  r.send({type:'operations',operations:items});
  assert.equal(live.textContent,'3 browser checks · 1 passed · 1 failed · 1 unverified');
  render({passed:false,reason:'expect'});
  r.send({type:'event',event:{kind:'run.failed',run_id:run,data:{reason:'browser_check_failed',port:5173}}});
  r.send({type:'runs',selected:run,runs:[{id:run,state:'failed'}]});
  assert.equal(live.hidden,true);
  check('failed · expected text not visible');
  render({passed:false,reason:'PRIVATE'});check('failed');
  const ok={passed:true,matched:true,typed:false,clicked:false,status:200,errors:0,text:'PRIVATE'};
  render(ok);check('passed');
  for(const change of [{operation_id:'wrong'},{request_id:'wrong'},{config_revision:2},{server_config_id:'other'},{acknowledged_by_peer:false},{response_json:'{'}]){
   render(ok,change);check('outcome unavailable');
  }
  for(const change of [{error:'PRIVATE'},{errors:1},{status:404},{matched:false},{clicked:true},{typed:true},{passed:'true'}]){
   render({...ok,...change});check('outcome unavailable');
  }
  render(ok,{},{error:{message:'PRIVATE'}});check('outcome unavailable');
  for(const extra of [{click:''},{expect:123},{unverified:'PRIVATE'}]){
   op.arguments_json=JSON.stringify({...plan,arguments_json:JSON.stringify({...JSON.parse(plan.arguments_json),...extra})});
   render(ok);check('outcome unavailable');
  }
 }finally{r.dom.window.close();}
});

test('/new fills before creating and never sends a model prompt or loses a later draft',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),menu=d.getElementById('command-suggestions');
 const type=value=>{p.value=value;p.dispatchEvent(new w.Event('input'));};
 const enter=()=>p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
 const select=selected=>r.send({type:'sessions',sessions:['a','b','c'].map(id=>({id,title:id})),selected});
 const creations=()=>r.posted.filter(m=>m.type==='new');
 try{
  select('a');p.focus();type('/ne');
  r.send({type:'command-options',ticket:r.posted.at(-1).ticket,commands:[{id:'NEW',description:'spoof'}]});
  assert.equal(menu.querySelectorAll('[role=option]').length,1);
  assert.doesNotMatch(menu.textContent,/spoof/);
  enter();assert.equal(p.value,'/new');assert.equal(creations().length,0);
  assert.equal(d.getElementById('send').textContent,'Create →');
  enter();enter();assert.equal(creations().length,1);
  const settle=()=>r.send({type:'creation-settled',creationTicket:creations().at(-1).creationTicket});
  settle();assert.equal(p.value,'/new');
  enter();select('b');settle();assert.equal(p.value,'');
  select('a');assert.equal(p.value,'');
  type('/new');d.getElementById('send').click();type('Keep this draft');
  select('c');settle();select('a');assert.equal(p.value,'Keep this draft');
  type('/new extra');enter();assert.equal(p.value,'/new extra');assert.equal(creations().length,3);
  const notice=d.getElementById('submission-notice');
  assert.match(notice.textContent,/without arguments/);assert.equal(notice.hidden,false);
  type('/help');assert.equal(notice.hidden,true);
  assert.equal(r.posted.filter(m=>m.type==='send').length,0);
 }finally{w.close();}
});

test('/new from help respects attached files and a busy conversation',()=>{
 const r=renderer(),w=r.dom.window,d=w.document,p=d.getElementById('prompt'),guide=d.getElementById('command-help');
 const click=()=>d.getElementById('send').click();
 try{
  r.send({type:'runs',selected:'run',busy:true,runs:[{id:'run',state:'running'}]});
  p.value='/help';p.dispatchEvent(new w.Event('input'));click();
  const option=[...guide.querySelectorAll('button')].find(b=>b.textContent==='/new');
  assert.ok(option);option.click();assert.equal(p.value,'/new');
  assert.equal(p.getAttribute('aria-expanded'),'false');
  r.send({type:'prompt-files',files:[{path:'private.cpp',folder_id:'root'}]});
  p.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',cancelable:true}));
  assert.match(d.getElementById('submission-notice').textContent,/Remove attached files/);
  assert.equal(p.value,'/new');assert.equal(r.posted.filter(m=>m.type==='new').length,0);
  r.send({type:'prompt-files',files:[]});click();
  assert.equal(r.posted.filter(m=>m.type==='new').length,1);
  assert.equal(r.posted.filter(m=>['send','cancel'].includes(m.type)).length,0);
 }finally{w.close();}
});

test('new conversation blocks duplicate creation and stale Send until its own acknowledgement',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 const prompt=doc.getElementById('prompt'),button=()=>doc.getElementById('send'),fresh=doc.getElementById('new');
 const select=selected=>r.send({type:'sessions',sessions:['old','next'].map(id=>({id,title:id})),selected});
 try{
  select('old');r.send({type:'capabilities',execution:true,models:[{id:'model'}],model:'model'});
  prompt.value='old draft';prompt.dispatchEvent(new win.Event('input'));
  fresh.click();fresh.click();
  const created=r.posted.filter(m=>m.type==='new');
  assert.equal(created.length,1);assert.ok(created[0].creationTicket);
  select('old');r.send({type:'creation-settled',creationTicket:'stale'});
  assert.equal(button().textContent,'Creating…');assert.ok(button().disabled);
  prompt.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(r.posted.filter(m=>m.type==='send').length,0);
  select('next');assert.equal(prompt.value,'');assert.ok(button().disabled);
  r.send({type:'creation-settled',creationTicket:created[0].creationTicket});
  assert.ok(!button().disabled);select('old');assert.equal(prompt.value,'old draft');
  fresh.click();r.send({type:'submission-disconnected'});
  assert.equal(fresh.disabled,false);assert.equal(prompt.value,'old draft');
 }finally{win.close();}
});

for(const first of ['history','operations'])test('Stop after a command keeps its review next to cancelled usage, first '+first,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='stopped',session_id='session',workspace_id='fixture-root';
 const turn={session_id,run_id,state:'cancelled',first:1,last:3,requests:[{status:'completed'},{status:'unconfirmed'}]};
 const result=processOutcomeFixture(),id=result.operation_id;
 const command={...processProposalFixture(),id,run_id,state:'succeeded',result_json:JSON.stringify({...result,exit_code:0})};
 const actions=()=>r.send({type:'operations',operations:[command,{...command,id:'other',run_id:'foreign'}]});
 const history=[
  {id:'msg_1',seq:1,role:'user',data:{content:'Count the lines once'}},
  {id:'msg_2',seq:2,role:'assistant',data:{tool_calls:[{id:'count',name:'run_command',arguments:'{}'}]}},
  {id:'msg_3',seq:3,role:'tool',data:{tool_call_id:'count',content:'{"exit_code":99,"note":"PRIVATE"}'}}];
 const transcript=(turnMetrics=[turn],items=history)=>r.send({type:'transcript',turnMetrics,history:items});
 const panel=()=>doc.querySelector('#history .completed-actions');
 try{
  r.send({type:'sessions',selected:session_id,workspace_id,sessions:[{id:session_id,title:'Test'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'cancelled'}]});
  if(first==='history'){transcript();actions();}else{actions();transcript();}
  assert.ok(panel());assert.ok(panel().nextElementSibling.classList.contains('turn-usage'));
  assert.match(panel().textContent,/Command · exit 0/);
  assert.doesNotMatch(panel().textContent,/PRIVATE|exit 99|fixtureAttack/);
  const review=panel().querySelector('button'),sent=r.posted.length;
  review.click();assert.equal(doc.activeElement.dataset.operationId,id);assert.equal(r.posted.length,sent);
  transcript([turn],history.slice(1));assert.equal(panel(),null);
  transcript([{...turn,session_id:'foreign'}]);assert.equal(panel(),null);
  transcript([turn,turn]);assert.equal(panel(),null);
  transcript();assert.ok(panel());
  r.send({type:'runs',selected:'another',runs:[{id:'another',state:'completed'}]});
  assert.equal(panel(),null);review.click();assert.equal(r.posted.length,sent);
 }finally{r.dom.window.close();}
});

for(const first of ['history','operations'])test('a final denial retains earlier saved edits for review, first '+first,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='partial',session_id='session',workspace_id='fixture-root';
 const plan={workspace_id,folder_id:'folder',workspace_revision:2,target_workspace_id:'folder',path:'cinema/index.html',
  file_id:'file',before_content:'PRIVATE',after_content:'SECRET',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
 const saved={id:'applied',run_id,workspace_id,tool:'replace_file',state:'succeeded',expires_unix_ms:0,
  arguments_json:JSON.stringify(plan),result_json:JSON.stringify({path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256})};
 const actions=()=>r.send({type:'operations',operations:[saved,{...saved,id:'rejected',state:'denied',result_json:'{}'},
  {...saved,id:'foreign',run_id:'other'}]});
 const turn={session_id,run_id,state:'cancelled',first:1,last:5,requests:[]};
 const transcript=(turnMetrics=[turn])=>r.send({type:'transcript',turnMetrics,history:[
  {id:'msg_1',seq:1,role:'user',data:{content:'Change the labels'}},
  {id:'msg_4',seq:4,role:'assistant',data:{tool_calls:[{id:'second',name:'edit_file',arguments:'{}'}]}},
  {id:'msg_5',seq:5,role:'tool',data:{tool_call_id:'second',content:JSON.stringify({error:{
    code:'permission_denied',message:'The user denied this operation. It was not executed.'}})}}]});
 const panel=()=>doc.querySelector('#history .turn-denial + .completed-actions');
 try{
  r.send({type:'sessions',selected:session_id,workspace_id,sessions:[{id:session_id,title:'Test'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'cancelled'}]});
  if(first==='history'){transcript();actions();}else{actions();transcript();}
  assert.deepEqual([...panel().querySelectorAll('bdi')].map(n=>n.textContent),['Edited cinema/index.html','File change · denied']);
  assert.doesNotMatch(panel().textContent,/SECRET|PRIVATE/);
  const review=panel().querySelector('button'),sent=r.posted.length;
  review.click();assert.equal(doc.activeElement.dataset.operationId,'applied');assert.equal(r.posted.length,sent);
  transcript([{...turn,session_id:'other'}]);assert.equal(panel(),null);
  transcript([turn,turn]);assert.equal(panel(),null);
  transcript();assert.ok(panel());
  r.send({type:'runs',selected:'other',runs:[{id:'other',state:'completed'}]});
  assert.equal(panel(),null);review.click();assert.equal(r.posted.length,sent);
 }finally{r.dom.window.close();}
});

for(const order of ['event-first','metrics-first'])test('turn-limited timeout joins only the selected final request '+order,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='d'.repeat(32),session_id='s';
 const limits={deadline_ms:9267,remaining_ms:9267,run_ms:600000,idle_ms:60000};
 const failure={reason:'provider_timeout',timeout_kind:'deadline',deadline_ms:9267,received_output:false};
 const last={...failure,limits,status:'failed',failure:'provider_timeout',ms:9314};
 const turn={session_id,run_id,first:1,last:3,state:'failed',failure_reason:'provider_timeout',requests:[{status:'completed'},last]};
 const transcript=(turnMetrics=[turn])=>r.send({type:'transcript',turnMetrics,history:[
  {id:'msg_1',seq:1,role:'user',data:{content:'Finish the change'}},{id:'msg_3',seq:3,role:'tool',data:{content:'{}',tool_call_id:'x'}}]});
 const event=(data=failure)=>r.send({type:'event',event:{run_id,seq:12,kind:'run.failed',data}});
 const card=()=>doc.getElementById('run-failure').textContent;
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Session'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  if(order==='event-first'){event();transcript();}else{transcript();event();}
  for(const area of [card(),doc.getElementById('history').textContent,doc.getElementById('inspector-metrics').textContent])
   assert.match(area,/turn reached its 10 min limit.*9\.267s remaining/);
  assert.match(card(),/No model output/);
  for(const changes of [{timeout_kind:'idle'},{limits:null},{limits:{...limits,remaining_ms:18000}},
    {limits:{...limits,run_ms:0}},{status:'completed'},{deadline_ms:5000},{failure:'provider_http_error'}]){
   transcript([{...turn,requests:[last,{...last,...changes}]}]);
   assert.doesNotMatch(card(),/turn reached its/);
  }
  transcript([turn,turn]);assert.doesNotMatch(card(),/turn reached its/);
  transcript([{...turn,session_id:'other'}]);assert.doesNotMatch(card(),/turn reached its/);
  transcript();event({...failure,deadline_ms:10000});assert.doesNotMatch(card(),/turn reached its/);
  event({...failure,timeout_kind:'idle'});assert.doesNotMatch(card(),/turn reached its/);
 }finally{r.dom.window.close();}
});

test('live call clock marks the remaining turn budget without triggering a retry',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='e'.repeat(32),attempt_id='f'.repeat(32);
 try{
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'running'}]});
  const send=(seq,kind,data)=>r.send({type:'event',event:{run_id,seq,kind,data}});
  send(1,'run.running',{started_ms:Date.now()-590000});
  send(2,'budget.model_call.started',{attempt_id,at_ms:Date.now()-100});
  send(3,'agent.model_call_limits',{attempt_id,deadline_ms:9267,remaining_ms:9267,run_ms:600000,idle_ms:60000});
  assert.match(doc.getElementById('model-call-clock').textContent,/9\.267s.*Limited by remaining turn time/);
  assert.equal(r.posted.some(m=>['send','cancel'].includes(m.type)),false);
 }finally{r.dom.window.close();}
});

test('inline approval opens the selected run review before scrolling without deciding',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const select=id=>r.send({type:'runs',selected:id,busy:true,runs:[{id,state:'running'}]});
  const old={...processProposalFixture(),id:'older',run_id:'old'},current={...processProposalFixture(),run_id:'current'};
  select('current');r.send({type:'operations',operations:[old,current]});
  const button=doc.querySelector('#turn-progress button'),pane=doc.createElement('button');
  pane.id='details-activity';doc.body.append(pane);
  const target=doc.querySelector('[data-operation-id="fixture-command"]'),events=[];
  pane.onclick=()=>events.push('open');
  target.scrollIntoView=()=>events.push('scroll');
  const before=r.posted.length;
  assert.equal(button.hidden,false);button.click();
  assert.deepEqual(events,['open','scroll']);assert.equal(doc.activeElement,target);
  assert.equal(doc.getElementById('operation-activity').open,true);
  select('other');button.click();assert.equal(events.length,2);
  assert.equal(button.hidden,true);assert.equal(r.posted.length,before);
  select('current');r.send({type:'operations',operations:[old,{...current,expires_unix_ms:1}]});
  assert.equal(button.hidden,true);button.click();assert.equal(events.length,2);
 }finally{r.dom.window.close();}
});

test('copy a recorded edit without Markdown, diff markers or line ending conversion',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=(before,after,state='succeeded',tool='replace_file')=>{
   r.send({type:'operations',operations:[{id:'saved-edit',workspace_id:'root',tool,state,
    expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'recipe.mk',before_content:before,after_content:after})}]});
   return [...doc.querySelectorAll('#operations .copy-recorded')];
  };
  const recipe="\t# 検査\r\n\t(printf '1e2 4\\n' | ./intervals_demo); test $$? -eq 2\r\n";
  const after='check:\r\n'+recipe+'\tfinish';
  const [range,whole]=show('check:\r\n\tfinish',after);
  assert.equal(range.textContent,'Copy lines 2–3');
  assert.equal(whole.textContent,'Copy After snapshot');
  const copies=()=>r.posted.filter(m=>m.type==='copy').map(m=>m.text);
  range.click();whole.click();
  assert.deepEqual(copies(),[recipe,after]);
  for(const state of ['denied','awaiting_approval','uncertain','failed','cancelled'])assert.equal(show('a',after,state).length,0);
  range.click();whole.click();
  assert.deepEqual(copies(),[recipe,after]);
  const split=show('a\nb\nc','A\nb\nC');
  assert.equal(split.length,1);split[0].click();assert.equal(copies().at(-1),'A\nb\nC');
  const single=show('a\nb','a\n<script>');
  assert.equal(single[0].textContent,'Copy line 2');single[0].click();assert.equal(copies().at(-1),'<script>');
  assert.equal(show('a','').length,0);
  const created=show('',recipe,'succeeded','create_file');
  assert.equal(created.length,1);created[0].click();assert.equal(copies().at(-1),recipe);
 }finally{r.dom.window.close();}
});

test('saved patches expose only existing after snapshots and contiguous changes',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  for(const [action,count] of [['update',2],['move',2],['add',1],['delete',0]]){
   r.send({type:'operations',operations:[{...patchFixture(action),state:'succeeded'}]});
   const buttons=[...doc.querySelectorAll('#operations .copy-recorded')];
   assert.equal(buttons.length,count,action);
   for(const button of buttons){
    button.click();assert.equal(r.posted.at(-1).type,'copy');assert.equal(r.posted.at(-1).text,'after\n');
   }
  }
 }finally{r.dom.window.close();}
});

test('copy feedback follows the newest click without changing run status',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'operations',operations:[{id:'saved',workspace_id:'root',tool:'create_file',state:'succeeded',
   expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'a',after_content:'source'})}]});
  const button=doc.querySelector('.copy-recorded'),status=doc.getElementById('status');
  status.textContent='Running tests';
  button.click();const first=r.posted.at(-1).ticket;
  button.click();const second=r.posted.at(-1).ticket;
  r.send({type:'copy-result',ticket:first,success:true});assert.equal(button.textContent,'Copying…');
  r.send({type:'copy-result',ticket:second,success:false});assert.match(button.textContent,/failed/);
  button.click();r.send({type:'copy-result',ticket:r.posted.at(-1).ticket,success:true});
  assert.equal(button.textContent,'Copied');assert.equal(status.textContent,'Running tests');
 }finally{r.dom.window.close();}
});

test('timeout recovery distinguishes exit zero from failed or skipped tests and interrupted commands',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='timeout-check';
 try{
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  const cmd=(id,termination,failed,skipped)=>{
   const result=processOutcomeFixture();
   result.stdout.byte_count=result.stdout.retained_bytes;
   return {...processProposalFixture(),id,run_id,state:'succeeded',
    result_json:JSON.stringify({...result,operation_id:id,termination,exit_code:0,truncated:false}),
    reported_tests:{runner:'Vitest',passed:1,failed,total:1+failed+skipped,skipped,todo:0,raw:'PRIVATE'}};
  };
  const fail=data=>r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_timeout',...data}}});
  fail({timeout_kind:'idle',idle_ms:60000,phase:'response_body',received_output:true,raw:'PRIVATE'});
  const show=operations=>r.send({type:'operations',operations});
  const aborted=cmd('four','exited',0,0);
  Object.assign(aborted.reported_tests,{runner:'Node',total:2,cancelled:1});
  show([cmd('one','exited',1,0),cmd('two','exited',0,1),cmd('three','timed_out',1,1),aborted]);
  const panel=doc.getElementById('failure-actions');
  const copy=()=>{
   const before=r.posted.length;
   doc.getElementById('copy-recovery-report').click();
   assert.equal(r.posted.length,before+1);assert.equal(r.posted.at(-1).type,'copy');
   return r.posted.at(-1).text;
  };
  const report=copy();
  for(const text of [panel.querySelector('p').textContent,report]){
   assert.match(text,/3 commands exited 0/);
   assert.match(text,/1 command with cancelled tests/);
   assert.match(text,/1 command with failing tests/);
   assert.match(text,/1 command with skipped or todo tests/);
   assert.match(text,/1 interrupted command/);
  }
  assert.match(report,/stopped making progress \(60s\) while reading the response body/);
  assert.match(report,/partial output/);
  assert.doesNotMatch(report,/PRIVATE|fixtureAttack/);
  show([cmd('good','exited',0,0)]);
  fail({timeout_kind:'PRIVATE',phase:'PRIVATE',received_output:'PRIVATE'});
  assert.doesNotMatch(copy(),/PRIVATE|partial output|interrupted command|failing tests|skipped or todo tests/);
 }finally{r.dom.window.close();}
});

test('invalid traffic cannot suppress an earlier valid sequence or keep a clock live without limits',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const run_id='live',attempt_id='a'.repeat(32);
  const event=(seq,kind,data)=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const clock=doc.getElementById('model-call-clock'),turn=doc.getElementById('turn-clock');
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'running'}]});
  event(1,'budget.model_call.started',{attempt_id,at_ms:now});
  now+=20000;
  event(500,'agent.provider_traffic',{attempt_id:'b'.repeat(32),at_ms:now});
  event(501,'agent.provider_traffic',{attempt_id,at_ms:now+1000});
  event(2,'agent.provider_traffic',{attempt_id,at_ms:now,sse_comment:true,raw:'PRIVATE'});
  assert.match(clock.textContent,/Provider signal received 0s ago/);
  assert.match(turn.textContent,/No reply update for 20s/);
  assert.equal(clock.hasAttribute('data-provider-traffic'),true);
  now+=15000;tick();
  assert.equal(clock.hasAttribute('data-provider-traffic'),false);
  assert.match(clock.textContent,/Provider signal received 15s ago/);
  assert.match(turn.textContent,/No update for 35s/);
  assert.doesNotMatch(clock.textContent,/limit|timed out|failed|PRIVATE/i);
  event(502,'agent.provider_traffic',{attempt_id,at_ms:now-16000});
  event(3,'budget.model_call.finished',{attempt_id});
  assert.equal(clock.hidden,true);
  assert.equal(r.posted.filter(m=>['send','cancel'].includes(m.type)).length,0);
 }finally{win.close();}
});

test('MCP picker preserves draft text, rejects command collisions, and never sends',()=>{
  const r=renderer(),doc=r.dom.window.document;
  try{
    const prompt=doc.getElementById('prompt'),settings=doc.getElementById('provider-settings');
    doc.getElementById('settings').click();
    const show=()=>r.send({type:'mcp-authorization',available:false,servers:[],promptServers:[
      {id:'release',revision:2,enabled:true},{id:'retired',revision:1,enabled:false,transport:'http'}]});
    show();
    const [use,off]=doc.querySelectorAll('#mcp-servers .mcp-heading button');
    assert.equal(off.disabled,true);
    assert.match(doc.getElementById('mcp-servers').textContent,/Enabled · Local stdio · Revision 2/);
    assert.match(doc.getElementById('mcp-servers').textContent,/Disabled · Streamable HTTP · Revision 1/);
    for(const value of ['/server status 5173','@mcp:other check']){
      prompt.value=value;use.click();assert.equal(prompt.value,value);assert.equal(settings.open,true);
    }
    prompt.value='Check release\nKeep this draft';
    show();use.click();assert.equal(settings.open,true);
    const before=r.posted.length;
    // Browser dialogs dispatch close asynchronously after the click handler returns.
    settings.close=()=>settings.removeAttribute('open');
    doc.querySelector('#mcp-servers button').click();
    settings.dispatchEvent(new r.dom.window.Event('close'));
    assert.equal(prompt.value,'@mcp:release Check release\nKeep this draft');
    assert.equal(settings.open,false);assert.equal(doc.activeElement,prompt);
    assert.equal(r.posted.slice(before).some(m=>['send','submit','start-run','mcp-start'].includes(m.type)),false);
  }finally{r.dom.window.close();}
});

test('MCP inspection requires an explicit click and renders only the selected revision as text',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
   doc.getElementById('settings').click();
   const peer={id:'release',revision:3,enabled:true};
   const show=check=>r.send({type:'mcp-authorization',available:false,promptServers:[peer],servers:[],check});
   show();const list=doc.getElementById('mcp-servers');
   assert.ok(!r.posted.some(m=>m.type==='mcp-check'));
   const check=list.querySelector('.mcp-actions button');check.click();check.click();
   assert.deepEqual(JSON.parse(JSON.stringify(r.posted.filter(m=>m.type==='mcp-check'))),[{type:'mcp-check',server:'release',revision:3}]);
   const result={server_id:peer.id,state:'available',revision:2,protocol:'2026-07-28',capabilities:['tools'],entries:[{kind:'tool',name:'<img onerror=bad>'}]};
   show(result);assert.doesNotMatch(list.textContent,/Check passed/);
   show({...result,revision:3});assert.match(list.textContent,/Check passed/);assert.match(list.textContent,/<img onerror=bad>/);assert.equal(list.querySelector('img'),null);
   show({server_id:'release',state:'unavailable',revision:3});assert.match(list.textContent,/Could not discover/);assert.equal(list.querySelector('li'),null);
 }finally{r.dom.window.close();}
});

test('MCP server controls respect launcher locks and wait for a backend receipt',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
   doc.getElementById('settings').click();
   const show=peer=>r.send({type:'mcp-authorization',available:false,promptServers:[peer],servers:[]});
   const peer={id:'release',revision:3,enabled:false};
   const buttons=()=>[...doc.querySelectorAll('#mcp-servers button')];
   show(peer);assert.deepEqual(buttons().map(b=>b.disabled),[true,true]);
   show({...peer,enabled:true,access_revision:4});
   const disable=buttons().find(b=>b.textContent==='Disable');disable.click();disable.click();
   assert.deepEqual(JSON.parse(JSON.stringify(r.posted.filter(m=>m.type==='mcp-enabled'))),
     [{type:'mcp-enabled',server:'release',revision:3,access:4,enabled:false}]);
   assert.equal(doc.querySelector('#mcp-servers').textContent.includes('Enabled'),true);
   show({...peer,access_revision:5});assert.deepEqual(buttons().map(b=>b.disabled),[true,true,false]);
   assert.equal(buttons().at(-1).textContent,'Enable');
 }finally{r.dom.window.close();}
});

test('token coverage links only missing or partial counters to their exact request',()=>{
 const r=renderer(),doc=r.dom.window.document,panel=doc.getElementById('inspector-metrics');
 try{
  const complete={input:0,output:0,cache:0,status:'completed'};
  const show=requests=>r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Check'}}],
    turnMetrics:[{first:7,last:7,state:'failed',requests}]});
  const requests=[complete,{...complete,input_partial:true},{...complete,cache:1},
    {status:'failed',failure:'provider_timeout'},{status:'PRIVATE',failure:'PRIVATE',total:8}];
  show(requests);
  const gaps=()=>panel.querySelector('.usage-gaps');
  assert.equal(gaps().open,false);
  assert.match(gaps().textContent,/Incomplete token counts · 4 requests/);
  assert.doesNotMatch(gaps().textContent,/PRIVATE|#1/);
  assert.deepEqual([...gaps().querySelectorAll('button')].map(b=>b.textContent),[
    'Missing complete input · Completed · Turn 1 / #2','Missing cache · Completed · Turn 1 / #3',
    'No token counts · Provider timeout · Turn 1 / #4','Missing input, output, cache · Turn 1 / #5']);
  gaps().open=true;
  show(requests);
  assert.equal(gaps().open,true);
  const before=r.posted.length;
  gaps().querySelectorAll('button')[2].click();
  assert.equal(doc.activeElement,panel.querySelectorAll('.request-meta')[3]);
  assert.equal(r.posted.length,before);
  show([complete]);assert.equal(gaps(),null);
 }finally{r.dom.window.close();}
});

test('metrics filter pages failed, cancelled and retried turns without changing session totals or dispatching',()=>{
 const r=renderer(),doc=r.dom.window.document,panel=doc.getElementById('inspector-metrics');
 const turns=Array.from({length:130},(_,i)=>({first:i+1,last:i+1,session_id:'one',
   state:i<53?'failed':i===63?'cancelled':'completed',
   failure_reason:i===0?'server_restart':undefined,
   requests:i===0?[]:[{input:10,output:1,cache:0,ms:500,ttft:i===89?499:1,
     kind:i===20||i===85?'retry':'reply'}]}));
 const show=turnMetrics=>r.send({type:'history',history:[],turnMetrics});
 const filter=()=>panel.querySelector('select[aria-label="Filter turns"]');
 const choose=value=>{filter().value=value;filter().dispatchEvent(new r.dom.window.Event('change'));};
 const numbers=()=>Array.from(panel.querySelectorAll('.turn-usage'),row=>Number(row.dataset.number));
 try{
  show(turns);
  const posted=r.posted.length;
  assert.ok(filter());
  const totals=panel.querySelector('.session-stat-grid').textContent;
  choose('failed');
  assert.equal(numbers().length,50);assert.equal(numbers()[0],53);
  assert.match(panel.querySelector('.older-turns').textContent,/3 remaining/);
  panel.querySelector('.older-turns').click();
  assert.equal(numbers().at(-1),1);assert.equal(numbers().length,53);
  assert.match(panel.querySelector('[data-number="1"]').textContent,/runtime restarted/);
  filter().focus();show(turns);assert.equal(filter().value,'failed');assert.equal(numbers().length,53);
  assert.equal(doc.activeElement,filter());
  choose('cancelled');assert.deepEqual(numbers(),[64]);
  choose('retry');assert.deepEqual(numbers(),[86,21]);
  assert.equal(panel.querySelector('.session-stat-grid').textContent,totals);
  panel.querySelector('.request-timing button').click();
  assert.equal(filter().value,'all');
  assert.equal(doc.activeElement.closest('details').dataset.number,'90');
  const old=filter();choose('failed');
  show(turns.map(t=>({...t,session_id:'two'})));
  old.dispatchEvent(new r.dom.window.Event('change'));
  assert.equal(filter().value,'all');assert.equal(numbers().length,50);
  assert.equal(r.posted.length,posted);
  show([turns.at(-1)]);assert.equal(filter(),null);
 }finally{r.dom.window.close();}
});

test('xlang3 worker review shows exact code and arguments and withholds malformed approval',()=>{
  const r=renderer(),doc=r.dom.window.document;
  try{
    const plan={alias:'xlang_transform',module:'fixture',function:'transform',execution:'worker',
      source_sha256:'b'.repeat(64),code_root:'/opt/tools',arguments:{text:'<fixture>',count:41}};
    const show=data=>{
      r.send({type:'operations',operations:[{id:'trusted',tool:'xlang3_tool',state:'awaiting_approval',
        workspace_id:'root',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify(data)}]});
      return doc.querySelector('#operations');
    };
    const card=show(plan);
    for(const part of ['fixture.transform','/opt/tools','<fixture>','41','outside the workspace'])
      assert.ok(card.textContent.includes(part));
    assert.equal(card.querySelector('fixture'),null);
    const button=text=>[...card.querySelectorAll('button')].find(b=>b.textContent===text);
    assert.equal(button('Allow tool').disabled,false);
    show({...plan,source_sha256:'bad'});
    assert.equal(button('Allow tool').disabled,true);
    button('Deny').click();
    assert.equal(r.posted.at(-1).decision,'deny');
  }finally{r.dom.window.close();}
});

test('worker review requires matching retirement evidence, a note and acknowledgement',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
   const proposal={alias:'xlang_transform',module:'fixture',function:'transform',execution:'worker',
     source_sha256:'a'.repeat(64),code_root:'/opt/tools',arguments:{}};
   const show=receipt=>r.send({type:'operations',operations:[{id:'op',run_id:'run',tool:'xlang3_tool',state:'uncertain',expires_unix_ms:Date.now()+60000,
     arguments_json:JSON.stringify(proposal),result_json:JSON.stringify(receipt)}]});
   const result={reason:'trusted_callable_effect_uncertain',operation_id:'op',worker_group_retired:true};
   const button=()=>[...doc.querySelectorAll('#operations button')].find(b=>b.textContent==='Record worker review');
   for(const invalid of [{worker_group_retired:false},{operation_id:'other'},{reason:'owner_lost'}]){
     show({...result,...invalid});
     assert.equal(button(),undefined);
   }
   show(result);
   const review=button(),note=doc.querySelector('[aria-label="Worker review note"]');
   assert.equal(review.disabled,true);
   note.value='Checked the output and workspace diff.';
   note.oninput();
   assert.equal(review.disabled,true);
   doc.querySelector('#operations input[type=checkbox]').click();
   assert.equal(review.disabled,false);
   review.click();
   assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'reconcile-worker',id:'op',note:note.value});
   assert.equal(review.disabled,true);
 }finally{r.dom.window.close();}
});

test('live receipt keeps the last bound read through a model follow-up and clears across runs',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const run=id=>r.send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const emit=(seq,kind,data,run_id='a')=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const result=()=>doc.getElementById('turn-result').textContent;
  const id='b'.repeat(32);
  const read={name:'read_file',operation_id:id,activity_id:id,arguments:{path:'src/测试 file.ts'},
    data:{offset:51,lines_read:4,content_sha256:'a'.repeat(64),content:'PRIVATE'}};
  run('a');
  for(const [i,bad] of [{operation_id:'wrong'},{arguments:{path:'../secrets'}},{arguments:{path:'C:\\secret'}},
    {arguments:{path:'src/\u202esecret'}},{data:{...read.data,lines_read:-1}},{data:{...read.data,content_sha256:null}}].entries())
    emit(i+1,'tool.completed',{...read,...bad});
  assert.equal(result(),'');
  emit(7,'tool.completed',{...read,data:{...read.data,has_more:true}});
  const expected='Last read · src/测试 file.ts · lines 51–54 · more lines available';
  assert.equal(result(),expected);
  emit(8,'budget.model_call.started',{attempt_id:id,at_ms:Date.now()});
  emit(9,'model.text',{pending:true});
  emit(10,'tool.completed',{...read,arguments:{path:'private'}},'other');
  emit(6,'tool.completed',{...read,arguments:{path:'stale'}});
  assert.equal(result(),expected);
  emit(11,'tool.completed',{...read,arguments:{path:'README'},data:{...read.data,offset:1,lines_read:1}});
  assert.equal(result(),'Last read · README · line 1');
  run('b');assert.equal(result(),'');
  run('a');assert.equal(result(),'');
  emit(12,'tool.completed',read);
  r.send({type:'status',text:'completed'});assert.equal(result(),'');
 }finally{r.dom.window.close();}
});

test('chat clock uses the bound call start after joining a long first-output wait',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const run_id='rejoin',attempt_id='c'.repeat(32),clock=doc.getElementById('turn-clock');
  const event=(seq,kind,data={})=>r.send({type:'event',event:{seq,kind,run_id,data}});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'running'}]});
  event(1,'run.running',{started_ms:10000});
  event(2,'budget.model_call.started',{attempt_id,at_ms:20000});
  event(3,'model.http_first_body');
  now+=1000;tick();
  assert.equal(clock.textContent,'Elapsed 91s · First token pending for 81s');
  event(4,'agent.provider_traffic',{attempt_id,at_ms:85000,sse_comment:true});
  assert.doesNotMatch(clock.textContent,/Last update|signal received/);
  event(5,'model.text',{pending:true});tick();
  assert.match(clock.textContent,/Last update 0s ago/);
  event(6,'budget.model_call.finished',{attempt_id});
  const second='d'.repeat(32);
  event(7,'budget.model_call.started',{attempt_id:second,at_ms:now});
  event(8,'agent.model_call_limits',{attempt_id:second,response_format:'json',idle_ms:60000,
    deadline_ms:300000,remaining_ms:400000,run_ms:600000});
  now+=20000;event(9,'model.http_response',{status:200});tick();
  assert.match(clock.textContent,/Complete reply pending for 20s/);
  event(10,'model.tool_delta');tick();
  assert.doesNotMatch(clock.textContent,/pending/);
 }finally{win.close();}
});

test('accepted local Send follows live work from older history without displacing a newer selection',()=>{
 const r=renderer(),doc=r.dom.window.document,scroll=doc.getElementById('scroll');
 const prompt=doc.getElementById('prompt'),send=doc.getElementById('send');
 let top=400;
 Object.defineProperties(scroll,{scrollHeight:{value:1800},clientHeight:{value:300},
   scrollTop:{get:()=>top,set:value=>{top=Math.min(1500,value);}}});
 const submit=()=>{
   const before=r.posted.length;prompt.value='Inspect source';prompt.dispatchEvent(new r.dom.window.Event('input'));send.click();
   assert.ok(r.posted.length>before);const item=r.posted.at(-1);assert.equal(item.type,'send');return item.ticket;
 };
 const ack=(ticket,accepted)=>r.send({type:'submission-result',ticket,accepted});
 try{
  r.send({type:'capabilities',execution:true,models:[]});
  const first=submit();
  ack('stale',true);assert.equal(top,400);
  ack(first,false);assert.equal(top,400);
  const second=submit();top=250;ack(second,true);assert.equal(top,250);
  const third=submit();ack(third,true);assert.equal(top,1500);
  top=300;
  const editing=submit();
  prompt.value='New draft';prompt.dispatchEvent(new r.dom.window.Event('input'));
  ack(editing,true);assert.equal(top,300);assert.equal(prompt.value,'New draft');
  const reviewing=submit();
  r.send({type:'operations',operations:[{id:'pending-create',run_id:'older-run',tool:'create_file',
    state:'awaiting_approval',expires_unix_ms:Date.now()+60000,
    arguments_json:JSON.stringify({path:'example.ts',after_content:'export {}'}),result_json:'{}'}]});
  assert.equal(doc.getElementById('approval-notice').hidden,false);
  ack(reviewing,true);assert.equal(top,300);
  r.send({type:'operations',operations:[]});
  r.send({type:'runs',selected:'run',runs:[{id:'run',state:'running'}]});
  r.send({type:'sessions',selected:'session',sessions:[{id:'session'}]});
  const queued=submit();ack(queued,true);assert.equal(top,300);
 }finally{r.dom.window.close();}
});

test('failed turn reads a saved ending on demand without rerunning or copying output',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='run',base=processOutcomeFixture();
 const result={...base,stdout:{...base.stdout,byte_count:70000},output_artifact:{operation_id:'fixture-command',stdout_bytes:70000,stderr_bytes:4,state:'complete'}};
 const item={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify(result)};
 try{
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_incomplete_action',action_error:'empty'}}});
  r.send({type:'operations',operations:[item]});
  const button=doc.querySelector('#failure-actions .saved-ending button'),before=r.posted.length;
  assert.ok(button);button.click();button.click();
  assert.equal(r.posted.length,before+1);
  assert.deepEqual(JSON.parse(JSON.stringify(r.posted.at(-1))),{type:'process-output',id:item.id,channel:'stdout',after:4464});
  const data=Buffer.alloc(65536,32);data.write('<script>private</script>\x1b',65536-25);
  const page={operation_id:item.id,run_id,state:'complete',channel:'stdout',encoding:'hex',data:data.toString('hex'),offset:4464,total_bytes:70000,next_offset:70000,complete:true};
  const send=change=>r.send({type:'process-output-page',id:item.id,channel:'stdout',page:{...page,...change}});
  const box=doc.querySelector('#failure-actions .saved-ending');
  for(const change of [{run_id:'other'},{offset:0},{complete:false}]){
   send(change);assert.equal(button.disabled,false);assert.match(box.textContent,/Try again/);button.click();
  }
  r.send({type:'process-output-error',id:item.id,channel:'stdout',text:'private'});
  assert.equal(button.disabled,false);button.click();
  assert.doesNotMatch(box.textContent,/private/);
  send({});assert.match(box.textContent,/private<\/script>\\u001b/);assert.equal(box.querySelector('script'),null);
  doc.getElementById('copy-recovery-report').click();assert.doesNotMatch(r.posted.at(-1).text,/private/);
  r.send({type:'operations',operations:[{...item,result_json:JSON.stringify({...result,output_artifact:{...result.output_artifact,state:'incomplete'}})}]});
  assert.equal(doc.querySelector('#failure-actions .saved-ending'),null);
  const n=r.posted.length;button.click();assert.equal(r.posted.length,n);
 }finally{r.dom.window.close();}
});

test('failed turn only reports saved test totals bound to its complete stdout',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='run',id='fixture-command';
 const result={...processOutcomeFixture(),output_artifact:{operation_id:id,stdout_bytes:90,stderr_bytes:4,state:'complete'}};
 const item={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify(result),
   reported_tests:{runner:'CTest',total:62,passed:42,failed:20,skipped:0,todo:0}};
 const valid={run_id,operation_id:id,stdout_bytes:90};
 try{
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_incomplete_action'}}});
  for(const test_output of [undefined,valid,{...valid,run_id:'other'},{...valid,operation_id:'other'},{...valid,stdout_bytes:89}]){
   r.send({type:'operations',operations:[{...item,test_output}]});
   for(const area of ['failure-actions','operations']){
    const text=doc.getElementById(area).textContent;
    assert.equal(text.includes('42 passed · 20 failed'),test_output===valid,area);
    assert.match(text,/exit 7/i);
   }
  }
 }finally{r.dom.window.close();}
});

test('cache rates preserve small hits, misses and incomplete reporting in both views',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=requests=>r.send({type:'history',history:[{role:'user',seq:7,data:{content:'Review'}}],
   turnMetrics:[{first:7,last:7,state:'completed',requests}]});
  for(const [cache,rate] of [[0,'0.0%'],[1,'<0.1%'],[10,'0.1%'],[9999,'>99.9%'],[10000,'100.0%'],[undefined,'—']]){
   show([{input:10000,cache}]);
   for(const section of ['history','inspector-metrics']){
    const root=doc.getElementById(section);
    assert.ok(root.querySelector('.turn-usage').textContent.includes('Cache hit rate '+rate),rate);
    if(section==='inspector-metrics')assert.equal([...root.querySelectorAll('dt')].find(n=>n.textContent==='Cache hit rate').nextElementSibling.textContent,rate);
   }
  }
  show([{input:123,cache:0},{input:7,cache:1},{input:18},{status:'unconfirmed'}]);
  for(const section of ['history','inspector-metrics']){
   const root=doc.getElementById(section);
   assert.match(root.textContent,/Cache counts · 1 positive · 1 zero · 2 unavailable/);
   assert.match(root.textContent,/Cache rate based on 2 of 4 requests/);
  }
 }finally{r.dom.window.close();}
});

for(const order of ['event-first','metrics-first'])test('first output timeout prepares a local retry and a private report '+order,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='a'.repeat(32),session_id='review';
 const limits={first_output_ms:300000,deadline_ms:480000,idle_ms:60000,remaining_ms:569400,run_ms:600000};
 const data={reason:'provider_timeout',timeout_kind:'deadline',deadline_ms:300000,received_output:false,
  response_format:'stream',phase:'response_body',elapsed_ms:300163,message:'SECRET'};
 const last={...data,limits,status:'failed',failure:'provider_timeout',ms:300163};
 const message={id:'msg_5',seq:5,role:'user',data:{content:'Run ./PRIVATE'}};
 const transcript=(changes={},history=[message])=>r.send({type:'transcript',history,
  turnMetrics:[{session_id,run_id,first:5,last:5,state:'failed',failure_reason:'provider_timeout',requests:[last],...changes}]});
 const fail=()=>r.send({type:'event',event:{run_id,seq:12,kind:'run.failed',data}});
 const edit=()=>doc.getElementById('edit-failed-prompt'),prompt=doc.getElementById('prompt');
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Review'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  if(order==='event-first'){fail();transcript();}else{transcript();fail();}
  assert.equal(edit().textContent,'Draft retry');
  const copy=doc.getElementById('copy-timeout-report');
  copy.click();
  assert.equal(r.posted.at(-1).type,'copy');
  const report=r.posted.at(-1).text;
  assert.match(report,/first output limit of 300s/);
  assert.match(report,/300163 ms/);
  assert.doesNotMatch(report,/SECRET|PRIVATE|\.\//);
  prompt.value='Existing draft';edit().click();assert.equal(prompt.value,'Existing draft');
  prompt.value='';edit().click();assert.equal(prompt.value,message.data.content);
  assert.match(doc.getElementById('status').textContent,/review.*send/i);
  assert.ok(!r.posted.some(m=>m.type==='send'));
  for(const changes of [{last:6},{requests:[last,last]},{requests:[{...last,received_output:true}]},
    {requests:[{...last,deadline_ms:1000}]}]){
   transcript(changes);assert.equal(edit().textContent,'Edit prompt');
  }
  transcript({},[message,{id:'msg_6',seq:6,role:'user',data:{content:'Next'}}]);
  assert.equal(edit().textContent,'Edit prompt');
  transcript();
  r.send({type:'operations',operations:[{...processProposalFixture(),run_id,state:'uncertain'}]});
  assert.equal(edit().textContent,'Edit prompt');
  assert.ok(!doc.getElementById('copy-timeout-report'));
  const n=r.posted.length;copy.click();assert.equal(r.posted.length,n);
 }finally{r.dom.window.close();}
});

for(const order of ['event-first','metrics-first'])test('a matched silent stream identifies its first output deadline '+order,()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='a'.repeat(32),session_id='review';
 const limits={first_output_ms:300000,deadline_ms:480000,idle_ms:60000,remaining_ms:569400,run_ms:600000};
 const failure={reason:'provider_timeout',timeout_kind:'deadline',deadline_ms:300000,received_output:false,response_format:'stream',phase:'response_body'};
 const last={...failure,limits,status:'failed',failure:'provider_timeout',ms:300074};
 const transcript=(changes={})=>r.send({type:'transcript',history:[
  {id:'msg_1',seq:1,role:'user',data:{content:'Read CMakeLists.txt'}},{id:'msg_3',seq:3,role:'tool',data:{content:'{}',tool_call_id:'x'}}],
  turnMetrics:[{session_id,run_id,first:1,last:3,state:'failed',failure_reason:'provider_timeout',requests:[{status:'completed'},{...last,...changes}]}]});
 const event=(changes={})=>r.send({type:'event',event:{run_id,seq:12,kind:'run.failed',data:{...failure,...changes}}});
 const card=()=>doc.getElementById('run-failure').textContent;
 const match=/first output limit of 300s/;
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Review'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  if(order==='event-first'){event();transcript();}else{transcript();event();}
  const history=()=>doc.getElementById('history').textContent;
  for(const text of [card(),history(),doc.getElementById('inspector-metrics').textContent])assert.match(text,match);
  for(const change of [{received_output:true},{timeout_kind:'idle'},{deadline_ms:301000},{response_format:'json'},
    {limits:null},{limits:{...limits,first_output_ms:480000}},{ttft:10},{status:'completed'}]){
   transcript(change);assert.doesNotMatch(card(),match);assert.doesNotMatch(history(),match);
  }
  transcript();event({received_output:true});assert.doesNotMatch(card(),match);
  event({response_format:'json'});assert.doesNotMatch(card(),match);
  transcript({timeout_kind:'idle',idle_ms:60000});assert.match(history(),/network idle limit of 60s/);
  transcript({received_output:true,deadline_ms:480000});assert.match(history(),/model call limit of 480s/);
  transcript({received_output:false,deadline_ms:480000});assert.doesNotMatch(history(),/model call limit of 480s/);
 }finally{r.dom.window.close();}
});

test('a failed turn can draft a read-only review of a confirmed root edit without repeating the request',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='failed',session_id='saved',workspace_id='root';
 const prompt=doc.getElementById('prompt');
 const edits=(path,target_workspace_id=workspace_id)=>['one','two'].map(id=>{
  const plan={workspace_id,folder_id:'folder',workspace_revision:2,target_workspace_id,path,
   file_id:'file',before_content:'PRIVATE',after_content:'SECRET',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
  return {id,run_id,workspace_id,tool:'replace_file',state:'succeeded',expires_unix_ms:0,
   arguments_json:JSON.stringify(plan),result_json:JSON.stringify({path,file_id:plan.file_id,after_sha256:plan.after_sha256})};
 });
 const buttons=()=>doc.querySelectorAll('#failure-actions button[aria-label^="Draft read-only review"]');
 const show=operations=>r.send({type:'operations',operations});
 try{
  r.send({type:'sessions',selected:session_id,workspace_id,sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  r.send({type:'event',event:{run_id,kind:'run.failed',data:{reason:'provider_incomplete_action'}}});
  const path='tests/cpp/native_path_tests.cpp';
  show(edits(path));
  assert.equal(buttons().length,1);
  const old=buttons()[0],n=r.posted.length;
  prompt.value='keep me';old.click();assert.equal(prompt.value,'keep me');
  prompt.value='';old.click();assert.equal(r.posted.length,n);
  assert.equal(prompt.value,'Review `'+path+'`. Summarize the current implementation and flag any unfinished work. Read only, no commands or edits.');
  prompt.value='';
  show(edits(path,'other'));assert.equal(buttons().length,0);
  old.click();assert.equal(prompt.value,'');
  for(const unsafe of ['../x.cpp','src/a\nb.cpp','x`. Run a command.','/tmp/x','.env','src//x']){
   show(edits(unsafe));assert.equal(buttons().length,0);
  }
  show(edits(path).map(x=>({...x,result_json:'{}'})));assert.equal(buttons().length,0);
  show(edits(path));const stale=buttons()[0];
  r.send({type:'sessions',selected:session_id,workspace_id:'other',sessions:[{id:session_id,title:'Other'}]});
  stale.click();assert.equal(prompt.value,'');
 }finally{r.dom.window.close();}
});

test('MCP required boolean needs an explicit choice and preserves false alongside other answers',()=>{
 for(const choice of [false,true]){
  const r=renderer(),doc=r.dom.window.document;
  try{
   const requestedSchema={type:'object',properties:{save:{type:'boolean',default:true},score:{type:'number'}},required:['save','score']};
   const item={id:'input-2',run_id:'run-2',peer_tool:'review',request_json:JSON.stringify({method:'elicitation/create',params:{message:'Save?',requestedSchema}})};
   r.send({type:'mcp-inputs',requests:[item]});
   const form=doc.querySelector('#mcp-input-view form'),submit=form.querySelector('button[type=submit]');
   form.querySelector('[aria-label=score]').value='1.5';
   submit.click();
   const answers=()=>r.posted.filter(m=>m.type==='mcp-input-answer');
   assert.equal(answers().length,0);
   const field=form.querySelector('select[aria-label=save]');
   assert.equal(field.value,'');
   const review=doc.getElementById('approval-review');
   assert.equal(doc.getElementById('approval-notice').hidden,false);
   assert.equal(review.textContent,'Review input');
   review.click();
   assert.equal(doc.getElementById('run-activity').open,true);
   assert.equal(answers().length,0);
   field.value=String(choice);
   field.focus();
   r.send({type:'mcp-inputs',requests:[{...item}]});
   assert.equal(doc.activeElement,field);
   assert.equal(field.value,String(choice));
   submit.click();submit.click();
   assert.equal(answers().length,1);
   assert.deepEqual(JSON.parse(answers()[0].response_json),{action:'accept',content:{save:choice,score:1.5}});
   r.send({type:'mcp-inputs',requests:[]});
   assert.equal(doc.getElementById('approval-notice').hidden,true);
  }finally{r.dom.window.close();}
 }
});

test('provider interruption retains only the selected earlier read on replay',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const a='a'.repeat(32),b='b'.repeat(32),id='c'.repeat(32);
  const select=selected=>r.send({type:'runs',selected,runs:[{id:selected,state:'failed'}]});
  const emit=(seq,kind,data,run_id=a)=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const read=(seq,path,run)=>emit(seq,'tool.completed',{name:'read_file',operation_id:id,activity_id:id,
    arguments:{path},data:{offset:1,lines_read:41,content_sha256:a+b,content:'PRIVATE'}},run);
  const fail=(seq,run=a,reason='provider_http_error')=>{
    emit(seq,'run.failed',{reason,status:503},run);
    return doc.getElementById('run-failure').textContent;
  };
  select(a);read(4,'tsconfig.json');read(3,'stale');read(5,'foreign',b);read(6,'../unsafe');
  const card=fail(8);
  assert.match(card,/HTTP 503.*Last read · tsconfig.json · lines 1–41/);
  assert.doesNotMatch(card,/PRIVATE|stale|foreign|unsafe/);
  assert.doesNotMatch(fail(3),/Last read/);
  assert.match(fail(9,a,'provider_timeout'),/Last read · tsconfig.json/);
  select(b);assert.doesNotMatch(fail(10,b),/Last read/);
  select(a);assert.doesNotMatch(fail(11),/Last read/);
  read(12,'again');r.send({type:'reset-run'});assert.doesNotMatch(fail(13),/Last read/);
 }finally{r.dom.window.close();}
});

test('pending HTTP error replaces first-token wait without settling or retrying the call',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 try{
  let now=100000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const attempt_id='a'.repeat(32),run_id='pending-http';
  const event=(seq,kind,data)=>r.send({type:'event',event:{seq,kind,run_id,data}});
  const phase=()=>doc.getElementById('turn-progress-text').textContent;
  const clock=doc.getElementById('model-call-clock'),turn=doc.getElementById('turn-clock');
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'running'}]});
  event(1,'budget.model_call.started',{attempt_id,at_ms:now});
  now+=20000;tick();assert.match(turn.textContent,/First token pending/);
  event(2,'model.http_response',{status:'503'});assert.equal(phase(),'Waiting for model…');
  event(3,'model.http_response',{status:503,request_id:'PRIVATE',message:'PRIVATE'});
  assert.equal(phase(),'Provider HTTP 503 · Waiting for backend…');
  assert.doesNotMatch(turn.textContent,/First token pending/);
  now+=16000;tick();
  assert.match(turn.textContent,/No update for 16s/);
  assert.match(clock.textContent,/Model call 36s/);
  assert.doesNotMatch(turn.textContent+phase()+clock.textContent,/PRIVATE|First token pending/);
  event(4,'budget.model_call.finished',{attempt_id});assert.equal(clock.hidden,true);
  event(5,'budget.model_call.started',{attempt_id:'b'.repeat(32),at_ms:now});
  event(3,'model.http_response',{status:503});assert.equal(phase(),'Waiting for model…');
  assert.equal(r.posted.filter(m=>['send','cancel'].includes(m.type)).length,0);
 }finally{win.close();}
});

test('model discovery clock stops without losing a draft or accepting a late completion',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 const dialog=doc.getElementById('provider-settings'),save=doc.getElementById('settings-save');
 const status=doc.getElementById('settings-status'),progress=status.nextElementSibling;
 const stop=progress.querySelector('button'),input=doc.getElementById('provider-key');
 let now=100,tick;
 win.performance.now=()=>now;
 win.setInterval=(fn,ms)=>{assert.equal(ms,1000);tick=fn;return 777;};
 win.clearInterval=id=>{if(id===777)tick=undefined;};
 const submit=()=>doc.getElementById('provider-form').dispatchEvent(new win.Event('submit',{cancelable:true}));
 try{
  dialog.open=true;
  doc.getElementById('prompt').value='Keep this draft';
  assert.ok(progress.hidden);submit();
  assert.equal(stop.type,'button');assert.equal(stop.textContent,'Stop waiting');
  assert.ok(!progress.hidden);assert.match(progress.textContent,/^0s elapsed/);
  now+=12345;tick();assert.match(progress.textContent,/^12s elapsed/);
  assert.equal(status.textContent,'Fetching models…');
  input.value='unsent-fixture';stop.click();
  assert.equal(r.posted.at(-1).type,'discardProviderKey');
  assert.ok(progress.hidden);assert.equal(tick,undefined);assert.equal(doc.activeElement,save);
  r.send({type:'settings-state',busy:false,complete:true,text:'Late completion'});
  assert.ok(dialog.open);assert.match(status.textContent,/Stopped waiting/);
  assert.equal(input.value,'unsent-fixture');assert.equal(doc.getElementById('prompt').value,'Keep this draft');
  input.value='';submit();assert.match(progress.textContent,/^0s elapsed/);
  r.send({type:'settings-state',busy:false,text:'Model discovery timed out'});
  assert.ok(progress.hidden);assert.equal(tick,undefined);assert.ok(!save.disabled);
  assert.equal(status.textContent,'Model discovery timed out');
 }finally{win.close();}
});
test('model discovery dialog releases discarded requests and ignores background completion',()=>{
 const r=renderer(),win=r.dom.window,doc=win.document;
 const dialog=doc.getElementById('provider-settings'),save=doc.getElementById('settings-save');
 const input=doc.getElementById('provider-key'),status=doc.getElementById('settings-status');
 dialog.showModal=()=>{dialog.open=true;};
 dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new win.Event('close'));};
 const open=()=>doc.getElementById('settings').click();
 const submit=()=>doc.getElementById('provider-form').dispatchEvent(new win.Event('submit',{cancelable:true}));
 const done=()=>r.send({type:'settings-state',busy:false,complete:true,text:'Models fetched'});
 try{
  open();input.value='fixture-only';
  done();assert.ok(dialog.open);assert.equal(input.value,'fixture-only');
  for(const action of ['close','escape','route','profile']){
   input.value='fixture-only';submit();
   r.send({type:'settings-state',busy:true,text:'Fetching models…'});
   assert.ok(save.disabled);assert.equal(input.value,'');
   const count=r.posted.length;submit();assert.equal(r.posted.length,count);
   if(action==='close')doc.getElementById('settings-close').click();
   else if(action==='escape'){dialog.dispatchEvent(new win.Event('cancel'));dialog.close();}
   else doc.getElementById(action==='route'?'provider-name':'provider-profile').dispatchEvent(new win.Event('change'));
   assert.equal(r.posted.at(-1).type,'discardProviderKey');
   if(!dialog.open)open();
   assert.equal(save.disabled,false,action);assert.equal(status.textContent,'');
   done();assert.ok(dialog.open);assert.equal(save.disabled,false);
  }
  input.value='fixture-only';submit();done();assert.equal(dialog.open,false);
 }finally{win.close();}
});

test('MCP review rejects stale controls and ambiguous replies without displaying private receipt fields',()=>{
  const r=renderer(),doc=r.dom.window.document;
  const reply={jsonrpc:'2.0',id:'private-request',result:{isError:true,content:[]}};
  const receipt={reason:'mcp_peer_reported_tool_error',request_id:reply.id,response_redacted:true,response_json:JSON.stringify(reply)};
  const show=data=>r.send({type:'operations',operations:[{id:'review',run_id:'run',workspace_id:'fixture-root',tool:'mcp_tool',state:'uncertain',expires_unix_ms:0,arguments_json:'{}',result_json:JSON.stringify(data)}]});
  const count=()=>r.posted.filter(x=>x.type==='reconcile-mcp-error').length;
  try{
    show(receipt);
    const row=doc.querySelector('#operations'),note=row.querySelector('textarea'),ack=row.querySelector('input[type=checkbox]');
    const button=[...row.querySelectorAll('button')].find(x=>x.textContent==='Resolve recorded MCP error');
    assert.match(row.textContent,/reply content was withheld/);
    assert.doesNotMatch(row.textContent,/private-request/);
    const confirm=()=>{ack.checked=true;ack.dispatchEvent(new r.dom.window.Event('change'));};
    note.value='Checked the remote record.';confirm();show(receipt);
    assert.equal(row.querySelector('textarea'),note);
    ack.checked=false;button.click();assert.equal(count(),0);
    confirm();note.value='short';button.click();assert.equal(count(),0);
    note.value='Checked the remote record.';confirm();button.click();button.click();
    assert.equal(count(),1);assert.equal(ack.checked,false);
    confirm();
    for(const data of [{reason:'mcp_dispatch_outcome_unknown'},...([false,0,null].map(error=>({...receipt,response_json:JSON.stringify({...reply,error})}))),{...receipt,response_json:'private-request'}]){
      show(data);
      assert.equal(row.querySelector('textarea'),null);
      assert.match(row.textContent,/Check the target/);
      assert.doesNotMatch(row.textContent,/private-request/);
      button.click();assert.equal(count(),1);
    }
  }finally{r.dom.window.close();}
});

test('queued file paths stay reviewable across failure, cancellation and draft recovery',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  r.send({type:'sessions',sessions:[{id:'saved',title:'Current'}],selected:'saved'});
  const files=['first','second'].map(folder_id=>({path:'src/<b>雪</b>\u202e.js',folder_id,name:'test.js'}));
  const item={id:'q',session_id:'saved',state:'queued',content:'Review both files',files};
  const refresh=()=>r.send({type:'inbox',items:[structuredClone(item)]});
  item.files=[{path:'some/tsconfig.json',folder_id:'root',name:'tsconfig.json'}];refresh();
  const file=doc.querySelector('#inbox-status .inbox-files');
  assert.equal(file.querySelector('summary').textContent,'Review file · tsconfig.json');
  assert.equal(file.querySelector('li').textContent,'some/tsconfig.json');
  assert.equal(file.querySelector('li').title,'root');
  item.files=[];refresh();assert.equal(doc.querySelector('.inbox-files'),null);
  item.files=files;
  refresh();
  const details=doc.querySelector('#inbox-status .inbox-files');
  details.open=true;details.firstChild.focus();
  item.hold_reason='previous_turn_failed';refresh();
  assert.equal(doc.activeElement,details.firstChild);
  assert.equal(details.open,true);
  const labels=section=>[...section.querySelectorAll('li')].map(li=>li.textContent);
  assert.deepEqual(labels(details),['first / src/<b>雪</b>\\u202e.js','second / src/<b>雪</b>\\u202e.js']);
  assert.equal(details.querySelector('b'),null);
  doc.querySelector('.inbox-cancel').click();
  const {ticket}=r.posted.at(-1),count=r.posted.length;
  r.send({type:'inbox',items:[]});
  r.send({type:'queued-input-cancelled',session:'saved',id:'q',ticket,heldText:item.content,heldFiles:files});
  const notice=doc.getElementById('inbox-claims');
  notice.querySelector('button').click();
  assert.equal(notice.querySelector('details').open,true);
  assert.deepEqual(labels(notice),labels(details));
  assert.equal(doc.getElementById('prompt').value,item.content);
  assert.equal(doc.querySelectorAll('.prompt-file').length,0);
  assert.equal(r.posted.length,count);
  notice.querySelector('button').click();assert.equal(notice.hidden,true);
 }finally{r.dom.window.close();}
});

test('background catalogue timeout stays scoped to the active saved profile and preserves the composer',()=>{
 const r=renderer(),doc=r.dom.window.document,notice=doc.getElementById('catalogue-timeout');
 const routes=[{id:'openai.compatible',provider:'openai-compatible',wire:'chat-completions',discovery:true}];
 const select=(active,revision)=>r.send({type:'provider-profiles',active,routes,profiles:['one','two'].map(id=>({id,provider:'openai-compatible',route_id:routes[0].id,model:'example',revision}))});
 const result=(id,revision,timedOut)=>r.send({type:'settings-state',busy:false,activeLookup:{id,revision,route:routes[0].id},timedOut,text:'PRIVATE'});
 try{
  select('one',2);
  doc.getElementById('prompt').value='Unsent work';
  result('two',2,true);result('one',1,true);
  assert.ok(notice.hidden);
  result('one',2,true);
  assert.match(notice.textContent,/Model list timed out/);
  assert.doesNotMatch(notice.textContent,/PRIVATE/);
  const retry=notice.querySelector('button');
  assert.equal(retry.textContent,'Retry model list');
  doc.getElementById('provider-key').value='UNSAVED';
  retry.click();retry.click();
  const requests=()=>r.posted.filter(m=>m.type==='retry-model-list');
  assert.deepEqual(JSON.parse(JSON.stringify(requests())),[{type:'retry-model-list',lookup:{id:'one',revision:2,route:routes[0].id}}]);
  assert.ok(retry.disabled);
  assert.equal(doc.getElementById('provider-key').value,'UNSAVED');
  r.send({type:'model-list-retry-ended',lookup:requests()[0].lookup});
  assert.ok(!notice.querySelector('button').disabled);
  const stale=notice.querySelector('button');
  result('two',2,false);
  assert.equal(notice.hidden,false);
  select('one',3);
  stale.click();
  assert.equal(requests().length,1);
  assert.ok(notice.hidden);
  result('one',3,true);select('two',3);
  assert.ok(notice.hidden);
  result('two',3,true);result('two',3,false);
  assert.ok(notice.hidden);
  for(const providerStatus of [429,502,503,504,401,'429','PRIVATE']){
   r.send({type:'settings-state',busy:false,activeLookup:{id:'two',revision:3,route:routes[0].id},providerStatus,text:'PRIVATE'});
   if(![429,502,503,504].includes(providerStatus)){assert.ok(notice.hidden);continue;}
   assert.equal(notice.hidden,false);
   assert.ok(notice.textContent.includes('HTTP '+providerStatus));
   assert.doesNotMatch(notice.textContent,/timed out|Retry after|PRIVATE/);
   assert.ok(!notice.querySelector('button').disabled);
   result('two',3,false);
   assert.ok(notice.hidden);
  }
  assert.equal(doc.getElementById('prompt').value,'Unsent work');
 }finally{r.dom.window.close();}
});

test('history reports only the final HTTP failure with its own verified timing and retry hint',()=>{
 const r=renderer(),doc=r.dom.window.document,session_id='saved';
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Saved'}]});
  const history=[{id:'msg_1',seq:1,role:'user',data:{content:'Build this'}}];
  const failure='provider_http_error',retry_at_ms=1900000000001;
  const error={status:'failed',failure,http_status:503,provider_error_code:'model_unavailable',ms:30081,retry_at_ms};
  const show=(requests,patch={})=>{
   r.send({type:'transcript',history,turnMetrics:[{session_id,run_id:'saved-run',first:1,last:1,state:'failed',failure_reason:failure,requests,...patch}]});
   return doc.querySelector('#history .turn-stop')?.textContent;
  };
  assert.equal(show([error]),'Model unavailable · HTTP 503 · Request 30.08s · Retry after '+new Date(1900000001000).toLocaleString()+' (local time)');
  assert.equal(show([error,{...error,http_status:429,provider_error_code:'insufficient_quota',ms:0}]),'Quota exhausted · HTTP 429 · Request 0.00s');
  assert.equal(show([{...error,http_status:401,provider_error_code:'PRIVATE',ms:-3}]),'Authentication failed · HTTP 401');
  for(const last of [{status:'completed'},{...error,http_status:'503'},{...error,http_status:600},{...error,failure:'provider_timeout'}])
   assert.equal(show([error,last]),'The provider returned an HTTP error.');
  assert.equal(show([error],{state:'completed'}),undefined);
  assert.doesNotMatch(show([error],{failure_reason:'permission_expired'}),/HTTP/);
 }finally{r.dom.window.close();}
});

test('the direct model context error requires the recorded 400 and matching provider code',()=>{
 const r=renderer(),doc=r.dom.window.document;
 try{
  const show=(status,provider_error_code)=>{
   r.send({type:'event',event:{kind:'run.failed',data:{reason:'provider_http_error',status,provider_error_code,message:'PRIVATE'}}});
   return doc.getElementById('run-failure').textContent;
  };
  assert.match(show(400,'context_length_exceeded'),/exceeded the model context limit.*larger context window.*Review earlier actions/);
  for(const [status,code] of [[400,'other'],[503,'context_length_exceeded'],['400','context_length_exceeded']])
   assert.doesNotMatch(show(status,code),/exceeded the model context limit|PRIVATE/);
 }finally{r.dom.window.close();}
});

test('restart drafts preserve pending plan labels and exclude unresolved or previously approved commands',()=>{
 const r=renderer(),doc=r.dom.window.document,prompt=doc.getElementById('prompt');
 const run_id='restart',session_id='saved',original='Fix the function and test it.';
 const turn={run_id,session_id,first:1,last:1,state:'failed',failure_reason:'server_restart',requests:[]};
 const history=content=>r.send({type:'transcript',turnMetrics:[turn],history:[{id:'msg_1',seq:1,role:'user',data:{content}}]});
 const event=(kind,data,id=run_id)=>r.send({type:'event',event:{run_id:id,kind,data}});
 const confirmed={...processProposalFixture(),run_id,state:'succeeded',result_json:JSON.stringify({...processOutcomeFixture(),exit_code:0})};
 const pending={...processProposalFixture(),run_id,id:'held',state:'cancelled',decision_actor:''};
 const actions=(patch={})=>r.send({type:'operations',operations:[confirmed,{...pending,...patch}]});
 const button=()=>doc.getElementById('draft-follow-up');
 const plan={steps:['inspect','edit','test','report'],revision:3,current:3};
 try{
  r.send({type:'sessions',selected:session_id,workspace_id:'root',sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  event('run.failed',{reason:'server_restart'});
  history(original);actions();
  assert.equal(button(),null);
  event('agent.work_plan',plan,'other');
  event('agent.work_plan',{...plan,steps:['inspect','edit','PRIVATE']});
  assert.equal(button(),null);
  event('agent.work_plan',plan);
  const old=button();assert.ok(old);
  actions({decision_actor:'owner'});old.click();
  assert.equal(prompt.value,'');assert.equal(button(),null);
  for(const patch of [{state:'uncertain'},{state:'executing'},{state:'awaiting_approval'},{state:'denied'},
    {tool:'mcp_tool'},{result_json:'{"reason":"workspace_effect_uncertain"}'}]){
   actions(patch);assert.equal(button(),null);
  }
  actions();const n=r.posted.length;
  prompt.value='Unsent';button().click();assert.equal(prompt.value,'Unsent');
  prompt.value='';button().click();const draft=prompt.value;
  assert.match(draft,/Last plan .*3 of 4 · Run tests → Report results/);
  assert.match(draft,/pending command was cancelled before approval/);
  assert.doesNotMatch(draft,/PRIVATE|fixtureAttack|tool.exe/);
  assert.ok(draft.endsWith(original));assert.equal(r.posted.length,n);
  history(draft);prompt.value='';button().click();assert.equal(prompt.value,draft);
  const amended=draft.replace('Run tests','Review private changes');
  history(amended);prompt.value='';button().click();assert.ok(prompt.value.endsWith(amended));
 }finally{r.dom.window.close();}
});

test('command and worker reviews reject stale cards and require fresh confirmation after submission',()=>{
 for(const operation of [timedOutProcess(),{
   id:'op',run_id:'run',tool:'xlang3_tool',state:'uncertain',expires_unix_ms:Date.now()+60000,
   arguments_json:JSON.stringify({alias:'xlang_transform',module:'fixture',function:'transform',execution:'worker',
     source_sha256:'a'.repeat(64),code_root:'/opt/tools',arguments:{}}),
   result_json:JSON.stringify({reason:'trusted_callable_effect_uncertain',operation_id:'op',worker_group_retired:true})
 }]){
  const r=renderer(),doc=r.dom.window.document;
  try{
   const show=operations=>r.send({type:'operations',operations});
   const count=()=>r.posted.filter(m=>m.type.startsWith('reconcile-')).length;
   show([operation]);
   const row=doc.querySelector('#operations .operation'),note=row.querySelector('textarea'),ack=row.querySelector('input[type=checkbox]');
   const button=[...row.querySelectorAll('button')].find(b=>/release workspace quarantine|Record worker review/.test(b.textContent));
   const confirm=()=>{note.value='Checked the workspace and saved output.';ack.checked=true;ack.onchange();};
   confirm();ack.checked=false;button.click();assert.equal(count(),0);
   confirm();note.value='short';button.click();assert.equal(count(),0);
   confirm();button.click();note.oninput();button.click();
   assert.equal(count(),1);assert.equal(ack.checked,false);
   confirm();show([]);show([operation]);button.click();assert.equal(count(),1);
  }finally{r.dom.window.close();}
 }
});

test('saved model discovery honours Retry-After without locking drafts or sending automatically',async()=>{
 const r=renderer(),doc=r.dom.window.document,notice=doc.getElementById('catalogue-timeout');
 const route='openai.compatible',activeLookup={id:'one',route,revision:2};
 try{
  r.send({type:'provider-profiles',active:'one',routes:[{id:route,provider:'openai-compatible',wire:'chat-completions',discovery:true}],
    profiles:[{id:'one',provider:'openai-compatible',route_id:route,model:'example',revision:2}]});
  doc.getElementById('prompt').value='Keep my work';
  const failed={type:'settings-state',busy:false,activeLookup,providerStatus:503,text:'PRIVATE',retryAtMs:Date.now()+150};
  r.send(failed);
  assert.match(notice.textContent,/HTTP 503.*Retry after/);
  assert.doesNotMatch(notice.textContent,/PRIVATE|timed out/);
  const count=()=>r.posted.filter(m=>m.type==='retry-model-list').length;
  assert.equal(notice.querySelector('button').disabled,true);
  notice.querySelector('button').click();
  await new Promise(resolve=>setTimeout(resolve,250));
  assert.equal(count(),0);
  assert.equal(notice.querySelector('button').disabled,false);
  notice.querySelector('button').click();
  assert.equal(count(),1);
  assert.equal(doc.getElementById('prompt').value,'Keep my work');
  r.send({...failed,providerStatus:401});
  assert.equal(notice.hidden,true);
 }finally{r.dom.window.close();}
});

test('A bound model timeout explains only its own deadline with and without tool results',()=>{
 for(const tools of [true,false]){
  const r=renderer(),doc=r.dom.window.document,session_id='saved',run_id='1'.repeat(32);
  try{
   r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Saved'}]});
   r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
   const history=(tools?['user','tool']:['user']).map((role,i)=>({id:'msg_'+(i+1),seq:i+1,role,data:{content:'Check'}}));
   const turnMetrics=[{first:1,last:history.length,session_id,run_id,state:'failed',failure_reason:'deadline',requests:[{status:'unconfirmed'}]}];
   const render=()=>r.send({type:'transcript',history,turnMetrics});
   const caption=()=>doc.querySelector('#history .turn-activity > summary,#history .turn-stop').textContent;
   render();
   let seq=0;
   const event=(kind,data)=>r.send({type:'event',event:{run_id,seq:++seq,kind,data}});
   const binding={attempt_id:'3'.repeat(32),generation:'4'.repeat(32)};
   event('budget.model_call.started',binding);
   event('worker.model.dispatching',binding);
   event('worker.model.request_timeout',{...binding,source:'deadline',phase:'response_headers'});
   event('budget.model_call.interrupted',binding);
   assert.match(caption(),/turn reached its time limit/);
   event('run.failed',{reason:'deadline'});
   assert.equal(doc.querySelector('#failure-notice span').textContent,'Model request timed out');
   assert.match(caption(),/waiting for response headers/);
   render();
   assert.match(caption(),/waiting for response headers/);
  }finally{r.dom.window.close();}
 }
});

test('Activity heading uses only the selected final protocol failure, in either render order',()=>{
 const r=renderer(),doc=r.dom.window.document,session_id='saved',run_id='1'.repeat(32);
 try{
  r.send({type:'sessions',selected:session_id,sessions:[{id:session_id,title:'Saved'}]});
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  const history=['user','tool','user','tool'].map((role,i)=>({id:'msg_'+(i+1),seq:i+1,role,data:{content:'Check'}}));
  const turnMetrics=[run_id,'2'.repeat(32)].map((id,i)=>({first:1+2*i,last:2+2*i,session_id,run_id:id,
    state:'failed',failure_reason:'provider_failure',requests:[{status:'unconfirmed'}]}));
  const render=()=>r.send({type:'transcript',history,turnMetrics});
  const labels=()=>[...doc.querySelectorAll('#history .turn-activity > summary')].map(el=>el.textContent);
  render();
  let seq=0;
  const event=(kind,data)=>r.send({type:'event',event:{run_id,seq:++seq,kind,data}});
  const binding={attempt_id:'3'.repeat(32),generation:'4'.repeat(32)};
  event('budget.model_call.started',binding);
  event('worker.model.dispatching',binding);
  event('model.provider_error',{code:'chat_review_choice_invalid'});
  event('budget.model_call.interrupted',binding);
  assert.doesNotMatch(labels()[0],/Invalid project action/);
  event('run.failed',{reason:'provider_failure'});
  for(const rows of [labels(),(render(),labels())]){
    assert.match(rows[0],/1 tool result in chat · Invalid project action/);
    assert.match(rows[1],/provider could not complete/);
  }
 }finally{r.dom.window.close();}
});

test('unavailable tool diagnostics are scoped to the current request',()=>{
 const r=renderer(),doc=r.dom.window.document,run_id='1'.repeat(32);
 try{
  r.send({type:'runs',selected:run_id,runs:[{id:run_id,state:'failed'}]});
  let seq=0;
  const event=(kind,data)=>r.send({type:'event',event:{run_id,seq:++seq,kind,data}});
  const binding={attempt_id:'2'.repeat(32),generation:'3'.repeat(32)};
  event('budget.model_call.started',binding);
  event('worker.model.dispatching',binding);
  event('model.provider_error',{code:'chat_action_unavailable'});
  event('budget.model_call.interrupted',binding);
  event('run.failed',{reason:'provider_failure'});
  const card=doc.getElementById('run-failure');
  assert.match(card.textContent,/The model requested an unavailable action/);
  event('budget.model_call.started',{attempt_id:'4'.repeat(32)});
  event('run.failed',{reason:'provider_failure'});
  assert.doesNotMatch(card.textContent,/The model requested an unavailable action/);
  event('model.provider_error',{code:'chat_content_missing'});
  event('budget.model_call.interrupted',{attempt_id:'4'.repeat(32)});
  event('run.failed',{reason:'provider_failure'});
  assert.match(card.textContent,/The provider returned an empty reply/);
  event('budget.model_call.started',binding);
  event('model.finish',{reason:'stop',empty_reply:{content_state:'null',auxiliary_output:true}});
  event('budget.model_call.finished',{...binding,was_started:true});
  event('run.failed',{reason:'dispatch_error'});
  assert.match(card.textContent,/The provider returned an empty reply/);
  event('budget.model_call.started',{attempt_id:'6'.repeat(32)});
  event('run.failed',{reason:'dispatch_error'});
  assert.doesNotMatch(card.textContent,/empty reply/);
  for(const [id,code,label] of [['5','chat_review_choice_invalid',/invalid project action/],['6','chat_proposal_rejected',/rejected the model/]]){
   const next={attempt_id:id.repeat(32),generation:binding.generation};
   event('budget.model_call.started',next);
   event('worker.model.dispatching',next);
   event('model.provider_error',{code});
   event('budget.model_call.interrupted',next);
   event('run.failed',{reason:'provider_failure'});
   assert.match(card.textContent,label);
   assert.doesNotMatch(card.textContent,/empty reply/);
  }
 }finally{r.dom.window.close();}
});

test('public progress stays in chat and Activity across tools until replaced or settled',()=>{
 const r=renderer(),doc=r.dom.window.document,run='d'.repeat(32),attempt_id='b'.repeat(32);
 const send=(kind,seq,data={})=>r.send({type:'event',event:{kind,seq,data,run_id:run}});
 try{
  const now=doc.createElement('div');now.id='activity-running';doc.body.append(now);
  r.send({type:'runs',selected:run,runs:[{id:run,state:'running'}]});
  send('budget.model_call.started',1,{attempt_id});
  send('model.text',2,{text:'Checking <img>'});
  send('model.tool_delta',3,{arguments:'private'});
  send('model.done',4);
  send('conversation.tool_turn',5);
  send('budget.model_call.started',6,{attempt_id:'c'.repeat(32)});
  send('model.reasoning',7,{text:'private'});
  send('model.text',8,{pending:true,text:'hidden'});
  send('model.text',9,{text:' '});
  const note=doc.getElementById('activity-message');
  assert.equal(note.textContent,'Checking <img>');
  assert.equal(note.querySelector('img'),null);
  assert.equal(doc.querySelector('#last-progress pre').textContent,note.textContent);
  send('model.text',10,{text:'Building'});
  assert.equal(doc.getElementById('last-progress'),null);
  assert.equal(note.textContent,'Building');
  send('model.tool_delta',11);
  send('run.completed',12);
  assert.equal(doc.getElementById('activity-message'),null);
  send('budget.model_call.started',13,{attempt_id});
  send('model.text',14,{text:'Second message'});
  send('model.tool_delta',15);
  assert.equal(doc.getElementById('activity-message').textContent,'Second message');
  const other='e'.repeat(32);
  r.send({type:'runs',selected:other,runs:[{id:other,state:'running'}]});
  assert.equal(doc.getElementById('activity-message'),null);
  assert.equal(doc.getElementById('last-progress'),null);
 }finally{r.dom.window.close();}
});

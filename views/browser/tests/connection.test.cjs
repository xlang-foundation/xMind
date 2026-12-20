'use strict';
// DOM/access fixtures; native execution and persistence are verified separately.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('../../../extensions/vscode/node_modules/jsdom');
const {decodeChatPrompt,actionError,handleRemoteSnapshotInspection,handleRemoteRunInspection,handleConnectionAuthentication,BackendClient,SessionHistoryPager,validateToken,providerEnrollmentWire,QueuedRunSelection,ApprovalHistory,reconcileTerminal}=require('../../../extensions/vscode/client');
async function fixture(options={}){
 const page=fs.readFileSync(path.resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets','index.html'),'utf8');
 const dom=new JSDOM(page,{url:'http://127.0.0.1:60405/ui/',runScripts:'outside-only'}),window=dom.window,posted=[],requests=[],finderRequests=[],vcsRequests=[],vcsInitBodies=[],sessionAuthorizations=[],gitConfirmations=[],profiles=options.workspaces||[{workspace_id:'windows-local-file-v1:synthetic',root:'D:\\Projects\\Example',name:'Example'},{workspace_id:'windows-local-file-v1:other',root:'D:\\Projects\\Other',name:'Other'}];let selectedWorkspaceId=profiles[0].workspace_id;window.confirm=message=>{gitConfirmations.push(message);return options.confirmGit!==false;};
 options.beforeConnect?.(window);
 if(options.savedWorkspace!==undefined)window.localStorage.setItem('xmind.view.workspace',options.savedWorkspace);
 if(options.blockStorage)Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage unavailable');}});
 if(options.rejectAbortSignalStatics){const Native=window.AbortSignal;Object.defineProperty(window,'AbortSignal',{configurable:true,value:new Proxy(Native,{get(target,key){if(['timeout','abort','any'].includes(key))throw new TypeError('Illegal invocation');return Reflect.get(target,key,target);}})});}
 window.XMindBackend={decodeChatPrompt,actionError,handleRemoteSnapshotInspection,handleRemoteRunInspection,handleConnectionAuthentication,BackendClient,SessionHistoryPager,validateToken,providerEnrollmentWire,QueuedRunSelection,ApprovalHistory,reconcileTerminal};window.addEventListener('message',event=>posted.push(event.data));
 window.fetch=async(url,init={})=>{const parsed=new URL(url,window.location.origin),route=parsed.pathname;requests.push(route);const overridden=options.fetchReply?.(parsed,init);if(overridden!==undefined)return overridden;if(route==='/ui/workspaces/select'&&options.selectFailure)return {ok:false,status:409,json:async()=>({detail:'Workspace is temporarily unavailable'})};const nativeReply=options.nativeReply?.(parsed,init);if(nativeReply!==undefined)return {ok:true,status:200,json:async()=>nativeReply};if(route==='/ui/session'){sessionAuthorizations.push(Boolean(init.headers?.Authorization));if(options.resetWorkspaceOnReconnect&&sessionAuthorizations.length>1)selectedWorkspaceId=profiles[0].workspace_id;if(options.enroll&&sessionAuthorizations.length>1)return options.enroll(init);}if(route==='/v1/vcs/init'){vcsInitBodies.push(JSON.parse(init.body||'{}'));if(options.vcsConflict)return {ok:false,status:409,json:async()=>({detail:'Project already has version control'})};return {ok:true,status:204};}let data,status=200;if(route==='/ui/session')data={connected:true};else if(route==='/ui/workspaces')data={...(options.canAdd?{can_add:true}:{}),selected_workspace_id:selectedWorkspaceId,workspaces:profiles.map(item=>({...item,folders:item.folders||[{folder_id:item.workspace_id,name:item.name,root:item.root,ordinal:0}]}))};else if(route==='/ui/workspaces/create'){const body=JSON.parse(init.body),id='windows-local-file-v1:created';profiles.push({workspace_id:id,name:path.basename(body.root),root:body.root});selectedWorkspaceId=id;data={connected:true,workspace:{configured:true,root:body.root,workspace_id:id,authority_id:'c'.repeat(32)}};}else if(route==='/ui/workspaces/add'){const body=JSON.parse(init.body),current=profiles.find(item=>item.workspace_id===body.workspace_id);if(!current||body.workspace_id!==selectedWorkspaceId){status=400;data={detail:'wrong workspace'};}else{current.folders=current.folders||[{folder_id:current.workspace_id,name:current.name,root:current.root,ordinal:0}];current.folders.push({folder_id:'windows-local-file-v1:attached',name:'SharedLib',root:body.root,ordinal:current.folders.length});current.revision=(current.revision||1)+1;data={...current};}}else if(route==='/ui/workspaces/pick')return options.pickPromise?await options.pickPromise:{ok:true,status:200,json:async()=>options.pickCancelled?{cancelled:true,root:null}:{cancelled:false,root:options.pickedRoot||'D:\\Projects\\Picked'}};else if(route==='/ui/workspaces/select'){selectedWorkspaceId=JSON.parse(init.body).workspace_id;const current=profiles.find(item=>item.workspace_id===selectedWorkspaceId);data={connected:true,workspace:{configured:true,root:current.root,workspace_id:selectedWorkspaceId,authority_id:'b'.repeat(32)}};}else if(route==='/v1/workspace/folders/find'){finderRequests.push(parsed.pathname+parsed.search);const folder_id=parsed.searchParams.get('folder_id');data={workspace_id:selectedWorkspaceId,folder_id,revision:2,path:parsed.searchParams.get('path')||'.',entries:[{path:'shared.txt',type:'file'}],truncated:false,limits:[]};}else if(route==='/v1/workspace/folders/files'){const folder_id=parsed.searchParams.get('folder_id'),path=parsed.searchParams.get('path')||'.';data={workspace_id:selectedWorkspaceId,folder_id,revision:2,path,entries:path==='.'?[{name:'shared.txt',kind:'file'}]:[],truncated:false};}else if(route==='/v1/workspace/folders/file'){const folder_id=parsed.searchParams.get('folder_id'),path=parsed.searchParams.get('path');data={workspace_id:selectedWorkspaceId,folder_id,revision:2,path,content:'Attached-folder preview\n'};}else if(route==='/v1/workspace/folders/find'){finderRequests.push(parsed.pathname+parsed.search);const folder_id=parsed.searchParams.get('folder_id');data={workspace_id:selectedWorkspaceId,folder_id,revision:2,path:parsed.searchParams.get('path')||'.',entries:[{path:'shared.txt',type:'file'}],truncated:false,limits:[]};}else if(route==='/v1/workspace/folders/files'){const folder_id=parsed.searchParams.get('folder_id'),path=parsed.searchParams.get('path')||'.';data={workspace_id:selectedWorkspaceId,folder_id,revision:2,path,entries:path==='.'?[{name:'shared.txt',kind:'file'}]:[],truncated:false};}else if(route==='/v1/workspace/folders/file'){const folder_id=parsed.searchParams.get('folder_id'),path=parsed.searchParams.get('path');data={workspace_id:selectedWorkspaceId,folder_id,revision:2,path,content:'Attached-folder preview\n'};}else if(route==='/v1/health')data={agent_execution:false};else if(route==='/v1/workspace'){const current=profiles.find(item=>item.workspace_id===selectedWorkspaceId);data={configured:true,root:current.root,workspace_id:selectedWorkspaceId,authority_id:'b'.repeat(32)};}else if(route==='/v1/workspace/find'){finderRequests.push(parsed.pathname+parsed.search);data={path:'.',workspace_id:selectedWorkspaceId,entries:options.findEntries||[{path:'README.md',type:'file'}],truncated:false,limits:[]};}else if(route==='/v1/workspace/files'){const path=parsed.searchParams.get('path')||'.';data={path,workspace_id:selectedWorkspaceId,entries:path==='.'?[{name:'README.md',kind:'file'},{name:'src',kind:'directory'}]:path==='src'?[{name:'main.js',kind:'file'}]:[],truncated:false};}else if(route==='/v1/workspace/file'){const path=parsed.searchParams.get('path');data={path,workspace_id:selectedWorkspaceId,content:path==='README.md'?'Workspace preview content\n':'console.log("workspace");\n'};}else if(route==='/v1/graphs')data={graphs:[]};else if(route==='/v1/sessions')data=[{id:'existing',title:'Existing session'}];else if(route.endsWith('/permissions'))data={session_id:route.split('/')[3],requests:[]};else if(route.endsWith('/messages'))data={messages:[{id:'msg_1',seq:1,role:'user',data:{content:'Existing conversation'}}],has_more:false,next_before:null};else if(route.endsWith('/runs'))data=[];else if(/^\/v1\/sessions\/[^/]+\/inbox$/.test(route))data={items:[]};else if(route==='/v1/provider/configuration')data={provider:'openai',endpoint:'https://api.openai.com/v1/chat/completions',configured:false,revision:0};else throw new Error('Unexpected fixture route '+route);return {ok:status===200,status,json:async()=>data};};
  const baseFetch=window.fetch;window.fetch=async(url,init={})=>{const parsed=new URL(url,window.location.origin),path=parsed.pathname;if(path==='/v1/vcs/status'){vcsRequests.push(path+parsed.search);requests.push(path);return {ok:true,status:200,json:async()=>options.vcsStatus||[]};}if(path==='/v1/vcs/info'){vcsRequests.push(path+parsed.search);requests.push(path);return options.vcsInfoUnavailable?{ok:false,status:404,json:async()=>({detail:'Route not found'})}:{ok:true,status:200,json:async()=>options.vcsInfo||{provider:'git',branch:{current:'main'}}};}if(path==='/v1/vcs/base'){vcsRequests.push(path+parsed.search);requests.push(path);return {ok:true,status:200,json:async()=>options.vcsBase===undefined?{name:'main',ref:'a'.repeat(40),source:'default'}:options.vcsBase};}if(path==='/v1/vcs/diff'){vcsRequests.push(path+parsed.search);requests.push(path+parsed.search);return {ok:true,status:200,json:async()=>options.vcsDiff||[]};}return baseFetch(url,init);};
 const dialog=window.document.getElementById('connection'),workspaceDialog=window.document.getElementById('workspace-add-dialog'),workspaceConfigDialog=window.document.getElementById('workspace-config-dialog');for(const item of [dialog,workspaceDialog,workspaceConfigDialog]){item.showModal=()=>{item.open=true;};item.close=()=>{item.open=false;};}const divider=window.document.getElementById('sidebar-divider');divider.setPointerCapture=()=>{};
 window.eval(fs.readFileSync(path.resolve('extensions/vscode/patch-review.js'),'utf8'));window.eval(fs.readFileSync(path.resolve('views/browser/browser.js'),'utf8'));if(options.withChat){window.TextEncoder=TextEncoder;window.TextDecoder=TextDecoder;for(const item of window.document.querySelectorAll('dialog')){item.showModal=()=>{item.open=true;};item.close=()=>{item.open=false;item.dispatchEvent(new window.Event('close'));};}for(const file of ['extensions/vscode/node_modules/marked/lib/marked.umd.js','extensions/vscode/node_modules/dompurify/dist/purify.min.js','extensions/vscode/media/chat.js'])window.eval(fs.readFileSync(path.resolve(file),'utf8'));}else window.xMindView.postMessage({type:'ready'});
 try{await until(()=>options.connectionError?window.document.getElementById('connection-error').textContent:posted.some(m=>m.type===(options.emptyCatalogue?'sessions':'history')));}catch(error){window.dispatchEvent(new window.Event('pagehide'));window.close();throw new Error(`${error.message}; requests=${requests.join(',')}; messages=${JSON.stringify(posted)}`);}return {dom,window,dialog,divider,posted,requests,finderRequests,vcsRequests,vcsInitBodies,sessionAuthorizations,gitConfirmations,element:id=>window.document.getElementById(id),close:()=>{window.dispatchEvent(new window.Event('pagehide'));window.close();}};
}
async function until(predicate){
 // DOM messages arrive on timers. A fixed count of immediates can expire
 // before the next timer tick, especially during parallel native builds.
 const end=performance.now()+2000;
 while(!predicate()){
  if(performance.now()>=end)throw new Error('Browser connection fixture deadline');
  await new Promise(resolve=>setTimeout(resolve,1));
 }
}

for(const detail of ['Browser view session is no longer active','Open this browser view from local xMind','A browser session is required','Valid browser session required'])test('reconnects and keeps the draft without sending on 401 – '+detail,async()=>{
 let armed=false,lost=0;const writes=[];
 const f=await fixture({withChat:true,savedWorkspace:'windows-local-file-v1:other',resetWorkspaceOnReconnect:true,fetchReply:(url,init)=>{
  if(init.method==='POST'&&url.pathname.startsWith('/v1/sessions'))writes.push(url.pathname);
  if(armed&&url.pathname==='/v1/sessions'&&!lost++){return {ok:false,status:401,json:async()=>({detail})};}
 }});
 try{
  await until(()=>f.element('workspace-control').dataset.switching==='false');f.element('prompt').value='go';armed=true;
  f.window.xMindView.postMessage({type:'refresh'});
  await until(()=>f.sessionAuthorizations.length===2&&f.posted.some(m=>m.type==='status'&&m.text?.startsWith('Connection restored.')));
  assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:other');assert.equal(f.element('prompt').value,'go');assert.equal(f.sessionAuthorizations.length,2);assert.deepEqual(writes,[]);
 }finally{f.close();}
});
test('workspace switch locks the composer and a rejected switch restores live history',async()=>{
 let rejectSwitch;
 const f=await fixture({withChat:true,fetchReply(url){
  if(url.pathname==='/ui/workspaces/select')return new Promise(resolve=>{
   rejectSwitch=()=>resolve({ok:false,status:409,json:async()=>({detail:'Workspace is temporarily unavailable'})});
  });
 }});
 try{
  const w=f.window,prompt=f.element('prompt'),picker=f.element('workspace-picker');
  const publish=data=>w.dispatchEvent(new w.MessageEvent('message',{data,origin:w.location.origin,source:w}));
  publish({type:'runs',selected:'old',busy:true,runs:[{id:'old',state:'paused'}]});
  const stop=f.element('cancel');
  assert.ok(!stop.hidden&&!stop.disabled);
  publish({type:'operations',operations:[{id:'pending',run_id:'old',tool:'create_file',state:'awaiting_approval',
    expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'hello.js',before_content:'',after_content:'hello'}),result_json:'{}'}]});
  publish({type:'inbox',items:[{id:'q',session_id:f.element('sessions').value,state:'queued',content:'Only in the original project'}]});
  const allow=[...f.element('operations').querySelectorAll('button')].find(b=>b.textContent==='Allow creation');
  const cancel=f.element('inbox-status').querySelector('.inbox-cancel');
  assert.ok(allow&&!allow.disabled&&cancel&&!cancel.disabled);
  const attempts=[],post=w.xMindView.postMessage;
  w.xMindView.postMessage=message=>{attempts.push(message.type);return post(message);};
  const draft='Keep this in the original project';
  prompt.value=draft;prompt.dispatchEvent(new w.Event('input'));
  picker.value='windows-local-file-v1:other';picker.dispatchEvent(new w.Event('change'));
  allow.click();cancel.click();stop.onclick();
  await until(()=>rejectSwitch);
  assert.deepEqual(attempts.filter(type=>['decide','cancel-inbox','cancel'].includes(type)),[]);
  assert.equal(f.element('cancel').disabled,true);
  for(const id of ['operations','inbox-status'])assert.equal(f.element(id).inert,true);
  assert.equal(prompt.readOnly,true);
  assert.equal(f.element('send').disabled,true);
  prompt.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.ok(!f.posted.some(m=>m.type==='send'));
  assert.ok(!f.requests.includes('/v1/runs'));
  rejectSwitch();
  await until(()=>f.element('workspace-control').dataset.switching==='false');
  assert.equal(prompt.readOnly,false);
  assert.equal(prompt.value,draft);
  for(const id of ['operations','inbox-status'])assert.equal(f.element(id).inert,false);
  assert.equal(f.element('cancel').disabled,false);
  assert.equal(picker.value,'windows-local-file-v1:synthetic');
  const prior=f.posted.filter(m=>m.type==='history').length;
  w.xMindView.postMessage({type:'refresh'});
  await until(()=>f.posted.filter(m=>m.type==='history').length>prior);
 }finally{f.close();}
});
test('switch during an unresolved Send releases the new composer and preserves the original receipt',async()=>{
 let release,id,writes=0;
 const text='Check my branch';
 const f=await fixture({withChat:true,fetchReply(url,init){
  const ok=data=>({ok:true,status:200,json:async()=>data});
  if(url.pathname==='/v1/models')return ok({models:['test']});
  if(url.pathname==='/v1/health')return ok({agent_execution:true});
  if(init.method==='POST'&&url.pathname==='/v1/runs'){
   ++writes;id=JSON.parse(init.body).id;
   return new Promise(resolve=>{release=()=>resolve(ok({id,session_id:'existing',state:'running'}));});
  }
 }});
 try{
  const change=async target=>{
   const picker=f.element('workspace-picker');
   picker.value=target;await picker.onchange();
   assert.equal(picker.value,target);
  };
  await until(()=>!f.element('send').disabled);
  f.element('prompt').value=text;f.element('send').click();
  await until(()=>release);
  await change('windows-local-file-v1:other');
  assert.equal(f.element('prompt').value,'');
  assert.equal(f.element('send').disabled,false);
  release();
  await change('windows-local-file-v1:synthetic');
  assert.equal(f.element('prompt').value,text);
  assert.match(f.element('send').textContent,/Check run/);
  f.window.dispatchEvent(new f.window.Event('pagehide'));
  assert.equal(JSON.parse(f.window.sessionStorage.getItem('xmind.view.reloadCheck.v1')).checkRun,id);
  assert.equal(writes,1);
 }finally{release?.();f.close();}
});
test('switching workspace from an open file preview returns the new workspace to its file tree',async()=>{
 const f=await fixture();
 try{await until(()=>f.element('workspace-files').querySelector('button[data-kind="file"]'));f.element('workspace-files').querySelector('button[data-kind="file"]').click();await until(()=>f.element('file-content').textContent==='Workspace preview content\n');f.element('workspace-canvas').dataset.preview='true';const picker=f.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));await until(()=>f.element('workspace-info').title.includes('Other')&&f.element('workspace-refresh').disabled===false);assert.equal(f.element('workspace-canvas').dataset.preview,'false');assert.equal(f.element('file-title').textContent,'Select a file');assert.ok(f.element('workspace-files').querySelector('button[data-kind="file"]'));}finally{f.close();}
});
test('switching workspace clears the previous Git comparison and its base',async()=>{
 const f=await fixture({vcsDiff:[{file:'old.txt',patch:'old workspace patch',additions:1,deletions:0,status:'modified'}]});
 try{
  f.element('workspace-vcs-diff').click();await until(()=>f.element('workspace-vcs-patch').textContent==='old workspace patch');
  assert.match(f.element('workspace-vcs-state').textContent,/Git working diff/);
  f.element('workspace-vcs-mode').value='branch';f.element('workspace-vcs-base').value='previous-repository-base';
  const picker=f.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));
  await until(()=>f.element('workspace-info').title.includes('Other')&&f.element('workspace-control').dataset.switching==='false');
  assert.equal(f.element('workspace-vcs-state').hidden,true);assert.equal(f.element('workspace-vcs-state').textContent,'');
  assert.equal(f.element('workspace-vcs-mode').value,'working');assert.equal(f.element('workspace-vcs-base').value,'');
  assert.equal(f.element('workspace-vcs-patch').textContent,'');assert.equal(f.element('workspace-vcs-files').disabled,true);
 }finally{f.close();}
});
test('expanding an inactive workspace reads only its scoped session catalogue without selecting it',async()=>{
 const other='windows-local-file-v1:other',f=await fixture({nativeReply:url=>url.pathname==='/ui/workspaces/sessions'?{workspace_id:other,sessions:[{id:'other-only',title:'Other workspace chat',active:false,archived:false}],archive_capability:true}:undefined});
 try{f.window.xMindView.postMessage({type:'workspace-session-list',workspace_id:other});await until(()=>f.posted.some(message=>message.type==='workspace-session-catalogue'));assert.equal(f.posted.findLast(message=>message.type==='workspace-session-catalogue').sessions[0].id,'other-only');assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');assert.equal(f.requests.filter(route=>route==='/ui/workspaces/select').length,0);await until(()=>f.element('workspace-control').dataset.switching==='false');const reads=f.requests.filter(route=>route.endsWith('/messages')).length;f.window.xMindView.postMessage({type:'workspace-session-select',workspace_id:'windows-local-file-v1:synthetic',id:'existing'});await new Promise(resolve=>setImmediate(resolve));assert.equal(f.requests.filter(route=>route.endsWith('/messages')).length,reads,'Opening an already restored session must preserve its inspected run instead of selecting the latest root');}finally{f.close();}
});
test('a catalogue response for another workspace is rejected instead of relabeling its sessions',async()=>{
 const f=await fixture({nativeReply:url=>url.pathname==='/ui/workspaces/sessions'?{workspace_id:'windows-local-file-v1:synthetic',sessions:[{id:'wrong',title:'Wrong chat',active:false,archived:false}]}:undefined});
 try{f.window.xMindView.postMessage({type:'workspace-session-list',workspace_id:'windows-local-file-v1:other'});await until(()=>f.posted.some(message=>message.type==='workspace-session-catalogue'));const result=f.posted.findLast(message=>message.type==='workspace-session-catalogue');assert.match(result.error,/different workspace/);assert.equal(result.workspace_id,'windows-local-file-v1:other');assert.equal(result.sessions,undefined);}finally{f.close();}
});
test('opening a sidebar session updates the native select immediately through the existing selection handler',async()=>{
 const f=await fixture({withChat:true,nativeReply:url=>url.pathname==='/v1/sessions'?[{id:'existing',title:'First'},{id:'other',title:'Second'}]:undefined});
 try{await until(()=>f.element('workspace-control').dataset.switching==='false');assert.equal(f.element('sessions').value,'other');f.window.xMindView.postMessage({type:'workspace-session-select',workspace_id:'windows-local-file-v1:synthetic',id:'existing'});assert.equal(f.element('sessions').value,'existing');await until(()=>f.posted.some(message=>message.type==='sessions'&&message.selected==='existing'));assert.equal(f.requests.filter(route=>route==='/v1/sessions/existing/messages').length,1);}finally{f.close();}
});
test('reload observes workspace metadata while health is pending instead of adding a serial connection capture',async()=>{
 let releaseHealth,workspaceStarted=false;const health=new Promise(resolve=>{releaseHealth=resolve;});
 const initializing=fixture({nativeReply:url=>{if(url.pathname==='/v1/health')return health;if(url.pathname==='/v1/workspace')workspaceStarted=true;}});let f;
 try{await until(()=>workspaceStarted);releaseHealth({agent_execution:false,file_edit_proposals:false});f=await initializing;assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');assert.equal(f.requests.filter(route=>route==='/v1/workspace').length,1);assert.ok(f.posted.some(message=>message.type==='history'));}
 finally{releaseHealth({agent_execution:false,file_edit_proposals:false});(f||await initializing).close();}
});
test('composer + opens the browser file input without opening a workspace picker or pretending upload support',async()=>{
 const f=await fixture(),input=f.element('browser-attachment-files');let opened=0;input.click=()=>{opened++;};
 try{f.window.xMindView.postMessage({type:'attach-files'});assert.equal(opened,1);assert.equal(input.type,'file');assert.equal(input.multiple,true);assert.equal(f.element('workspace-attachment-dialog'),null);Object.defineProperty(input,'files',{value:[new f.window.File(['sample'],'outside-workspace.txt')]});input.dispatchEvent(new f.window.Event('change'));assert.match(f.posted.findLast(message=>message.type==='error').text,/does not support browser uploads yet/);assert.ok(!f.posted.some(message=>message.type==='prompt-files'&&message.files.length));}finally{f.close();}
});

test('workspace chat becomes usable while old run inspection is pending and stale completion is retired',async()=>{
 let releaseRun,switched=false;const catalogueSignals=[],pending=new Promise(resolve=>{releaseRun=resolve;}),run={id:'slow-run',session_id:'existing',state:'completed',parent_id:'',graph_root:false};
 const f=await fixture({nativeReply:(url,init)=>{
  if(url.pathname==='/ui/workspaces')catalogueSignals.push(init.signal);
  if(url.pathname==='/ui/workspaces/select'){switched=true;return;}
  if(url.pathname==='/v1/sessions/existing/runs')return switched?[]:[run];
  if(url.pathname==='/v1/runs/slow-run')return pending;
 }});
 try{
  await until(()=>f.element('workspace-control').dataset.switching==='false');assert.equal(f.element('workspace-picker').disabled,false);assert.ok(f.posted.some(message=>message.type==='sessions'&&message.selected==='existing'));
  const picker=f.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));
  await until(()=>f.element('workspace-info').title==='D:\\Projects\\Other'&&f.element('workspace-control').dataset.switching==='false');
  const historyCount=f.posted.filter(message=>message.type==='history').length;releaseRun(run);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(picker.value,'windows-local-file-v1:other');assert.equal(f.posted.filter(message=>message.type==='history').length,historyCount,'Late inspection must not replace the new workspace chat');assert.ok(!f.posted.some(message=>message.type==='error'));assert.ok(catalogueSignals.length>=2);assert.ok(catalogueSignals.every(signal=>signal instanceof f.window.AbortSignal),'Catalogue reads must receive cancellable signals rather than a resolver function');
 }finally{releaseRun(run);f.close();}
});

async function untilAutomaticRefresh(predicate){const end=Date.now()+3000;while(Date.now()<end){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Automatic workspace refresh deadline');}
function effectFixtureReplies(state){return (url,init)=>{
 const route=url.pathname,workspace_id='windows-local-file-v1:synthetic';
 const run={id:'coding-run',session_id:'existing',state:'completed',parent_id:'',graph_root:false};
 if(route==='/v1/sessions/existing/runs')return [run];
 if(route==='/v1/runs/coding-run')return run;
 if(route==='/v1/runs/coding-run/events')return [];
 if(route==='/v1/runs/coding-run/operations')return state.changed?[{id:'new-effect',run_id:run.id,workspace_id,tool:'patch_file',state:'succeeded',arguments_json:'{}',result_json:'{}',expires_unix_ms:0}]:[];
 if(route==='/v1/workspace/files'&&url.searchParams.get('path')==='src')return {workspace_id,path:'src',entries:[{name:'main.js',kind:'file'},...(state.changed?[{name:'generated.js',kind:'file'}]:[])],truncated:false};
 if(route==='/v1/workspace/file'&&url.searchParams.get('path')==='src/main.js')return {workspace_id,path:'src/main.js',content:state.changed?'Updated by the backend\n':'Original source\n'};
};}
test('completed backend effects refresh the explorer and preserve expanded folders and current file preview',async()=>{
 const state={changed:false},f=await fixture({nativeReply:effectFixtureReplies(state)}),tree=f.element('workspace-files');
 try{
  await until(()=>tree.querySelector('button[title="src"]'));tree.querySelector('button[title="src"]').click();await until(()=>tree.querySelector('button[title="main.js"]'));tree.querySelector('button[title="main.js"]').click();await until(()=>f.element('file-content').textContent==='Original source\n');
  state.changed=true;await f.window.xMindView.postMessage({type:'select',id:'existing'});
  await untilAutomaticRefresh(()=>tree.querySelector('button[title="generated.js"]')&&f.element('file-content').textContent==='Updated by the backend\n');
  assert.equal(tree.querySelector('button[title="src"]').getAttribute('aria-expanded'),'true');assert.equal(f.element('file-title').textContent,'src/main.js');assert.equal(f.element('workspace-refresh').disabled,false);
  const reads=f.requests.filter(route=>route==='/v1/workspace/files').length;
  await f.window.xMindView.postMessage({type:'select',id:'existing'});await new Promise(resolve=>setTimeout(resolve,200));assert.equal(f.requests.filter(route=>route==='/v1/workspace/files').length,reads,'Revisiting the same saved receipt must not reload the tree');
  assert.ok(!f.requests.some(route=>/\/(execute|decision|run|cancel)$/.test(route)));
 }finally{f.close();}
});
test('a pending workspace refresh cannot apply the previous workspace after switching',async()=>{
 const state={changed:false},f=await fixture({nativeReply:effectFixtureReplies(state)});
 try{
  await until(()=>f.element('workspace-files').querySelector('button[title="README.md"]'));
  state.changed=true;f.window.xMindView.postMessage({type:'select',id:'existing'});await until(()=>f.posted.some(m=>m.type==='operations'&&m.operations.some(o=>o.id==='new-effect')));
  const picker=f.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));
  await untilAutomaticRefresh(()=>f.element('workspace-info').title.includes('D:\\Projects\\Other')&&!picker.disabled);
  await new Promise(resolve=>setTimeout(resolve,200));assert.equal(picker.value,'windows-local-file-v1:other');assert.equal(f.element('workspace-files').querySelector('button[title="generated.js"]'),null);assert.ok(!f.posted.some(m=>m.type==='error'));
 }finally{f.close();}
});
test('automatic workspace refresh preserves the filename query and updates its selected preview',async()=>{
 const state={changed:false},reply=effectFixtureReplies(state),f=await fixture({nativeReply:(url,init)=>url.pathname==='/v1/workspace/find'?{workspace_id:'windows-local-file-v1:synthetic',path:'.',entries:[{path:'src/main.js',type:'file'}],truncated:false,limits:[]}:reply(url,init)});
 try{
  f.element('workspace-find-query').value='main';f.element('workspace-find-form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));await until(()=>f.element('workspace-files').querySelector('.workspace-find-result'));f.element('workspace-files').querySelector('.workspace-find-result').click();await until(()=>f.element('file-content').textContent==='Original source\n');
  state.changed=true;f.window.xMindView.postMessage({type:'select',id:'existing'});await untilAutomaticRefresh(()=>f.element('file-content').textContent==='Updated by the backend\n');
  assert.equal(f.element('workspace-find-query').value,'main');assert.equal(f.element('workspace-find-status').textContent,'1 file found.');assert.equal(f.element('file-title').textContent,'src/main.js');assert.equal(f.element('workspace-refresh').disabled,false);
 }finally{f.close();}
});
test('standalone webpage restores its existing HttpOnly session after reload without asking for the master token',async()=>{const f=await fixture();assert.deepEqual(f.sessionAuthorizations,[false]);assert.equal(f.dialog.open,false);assert.equal(f.element('workspace-control').hidden,false);assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');assert.equal(f.element('connect-view').hidden,true);assert.equal(f.element('disconnect-view').hidden,false);assert.equal(f.requests.filter(route=>route==='/v1/health').length,1,'One validated health observation suffices while activation stays in the same workspace');f.close();});
test('local session protocol mismatch explains the required restart without asking for a server token',async()=>{
 const f=await fixture({enroll:async()=>({ok:false,status:502,json:async()=>({error_code:'invalid_view_session',detail:'private upstream diagnostic'})})});
 assert.equal(f.element('server-token'),null);assert.match(f.element('connection-title').textContent,/local xMind/i);f.element('connect-view').click();
 await until(()=>f.element('connection-error').textContent.includes('matching updates'));assert.ok(!f.element('connection-error').textContent.includes('private upstream diagnostic'));
 f.element('connection-cancel').click();assert.equal(f.dialog.open,false);assert.ok(!f.requests.includes('/ui/session/disconnect'));assert.ok(f.posted.some(message=>message.type==='history'));f.close();
});
test('workspace name editor saves native metadata without replacing the selected workspace or history',async()=>{
 let name='Example',renameBody;const id='windows-local-file-v1:synthetic';
 const f=await fixture({canAdd:true,nativeReply:(url,init)=>{
  if(url.pathname==='/ui/workspaces')return {can_add:true,can_rename:true,selected_workspace_id:id,workspaces:[{workspace_id:id,name,root:'D:\\Projects\\Example',folders:[{folder_id:id,name:'Example',root:'D:\\Projects\\Example',ordinal:0}]}]};
  if(url.pathname==='/ui/workspaces/rename'){renameBody=JSON.parse(init.body);name=renameBody.name;return {workspace_id:id,name,revision:1};}
 }});try{
  const input=f.element('workspace-name');assert.equal(input.value,'Example');input.value='  Studio projects  ';input.dispatchEvent(new f.window.Event('input'));assert.equal(f.element('workspace-name-save').disabled,false);f.element('workspace-name-form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>f.element('workspace-label').textContent==='Studio projects');assert.deepEqual(renameBody,{workspace_id:id,name:'Studio projects',expected_name:'Example'});assert.equal(f.element('workspace-picker').value,id);assert.equal(f.element('workspace-name-save').disabled,true);
  f.element('add-workspace').click();assert.equal(f.element('workspace-create-name-group').hidden,false);f.element('workspace-root-input').value='D:\\Projects\\MyFirstFolder';f.element('workspace-root-input').dispatchEvent(new f.window.Event('input'));assert.equal(f.element('workspace-create-name').placeholder,'MyFirstFolder');assert.equal(f.element('workspace-create-name').value,'');
  assert.ok(!f.requests.some(route=>route==='/v1/runs'||route==='/ui/workspaces/select'),'renaming must not submit, replay or switch any run');
 }finally{f.close();}
});
test('workspace creation cancel returns to its launch context for Cancel, close and Escape',async()=>{
 const f=await fixture({canAdd:true});try{
  const settings=f.element('workspace-config-dialog'),form=f.element('workspace-add-dialog');
  for(const button of ['workspace-add-cancel','workspace-add-close',null]){
   f.element('add-workspace').click();assert.equal(form.open,true);assert.equal(settings.open,false);
   if(button)f.element(button).click();else form.dispatchEvent(new f.window.Event('cancel',{cancelable:true}));
   assert.equal(form.open,false);assert.equal(settings.open,false,'sidebar workspace + must not open existing workspace settings after cancellation');
  }
  f.element('workspace-config-open').click();f.element('add-workspace-folder').click();f.element('workspace-add-cancel').click();assert.equal(settings.open,true,'Add folder returns to the folder settings that launched it');
  assert.ok(!f.requests.some(route=>['/ui/workspaces/create','/ui/workspaces/add'].includes(route)),'cancellation must not mutate workspace membership');
 }finally{f.close();}
});
test('Cancel and Escape preserve an existing connection and do not logout or cancel execution',async()=>{
 const f=await fixture();assert.match(f.element('workspace-info').title,/D:\\Projects\\Example/);assert.equal(f.element('workspace-picker').options.length,2);assert.equal(f.element('workspace-picker').disabled,false);assert.equal(f.element('connect-view').hidden,true);f.dialog.showModal();f.element('connection-cancel').click();assert.equal(f.dialog.open,false);assert.equal(f.element('disconnect-view').hidden,false);f.dialog.showModal();f.dialog.dispatchEvent(new f.window.Event('cancel',{cancelable:true}));assert.equal(f.dialog.open,false);assert.ok(!f.requests.some(route=>route.includes('disconnect')||route.includes('cancel')));assert.equal(f.posted.filter(m=>m.type==='history').length,1);f.close();
});
test('local same-machine Connect reuses the server-owned credential without opening the token dialog',async()=>{
 const f=await fixture();f.element('connect-view').click();await until(()=>f.requests.filter(route=>route==='/ui/session').length===2);assert.equal(f.dialog.open,false);assert.deepEqual(f.sessionAuthorizations,[false,false]);assert.equal(f.element('connect-view').hidden,true);assert.equal(f.element('disconnect-view').hidden,false);f.close();
});
test('workspace Git action requires confirmation and reports successful initialization',async()=>{const f=await fixture();const action=f.element('workspace-vcs-init'),state=f.element('workspace-vcs-state');assert.equal(action.disabled,false);action.click();await until(()=>state.textContent.includes('initialized'));assert.match(f.gitConfirmations[0],/Initialize a Git repository in Example/);assert.deepEqual(f.vcsInitBodies[0],{provider:'git',folder_id:'windows-local-file-v1:synthetic'});assert.deepEqual(f.requests.filter(route=>route==='/v1/vcs/init'),['/v1/vcs/init']);assert.match(state.textContent,/Git repository initialized/);f.close();});
test('workspace Git action reports an existing repository and honors cancellation',async()=>{const canceled=await fixture({confirmGit:false});canceled.element('workspace-vcs-init').click();await new Promise(resolve=>setImmediate(resolve));assert.equal(canceled.requests.includes('/v1/vcs/init'),false);canceled.close();const existing=await fixture({vcsConflict:true});existing.element('workspace-vcs-init').click();await until(()=>existing.element('workspace-vcs-state').textContent.includes('already contains'));assert.equal(existing.requests.filter(route=>route==='/v1/vcs/init').length,1);existing.close();});
test('workspace Git status includes the branch and validated native file counts',async()=>{const f=await fixture({vcsStatus:[{file:'src/main.js',additions:3,deletions:1,status:'modified'},{file:'notes.md',additions:2,deletions:0,status:'added'}],vcsInfo:{provider:'git',branch:{current:'feature/ui',default:'main'}}});const action=f.element('workspace-vcs-status'),state=f.element('workspace-vcs-state');assert.equal(action.disabled,false);action.click();await until(()=>state.textContent.includes('2 changed files'));assert.match(state.textContent,/feature\/ui/);assert.match(state.textContent,/default main/);assert.match(state.textContent,/\+5 −1/);assert.match(state.textContent,/modified  src\/main\.js/);assert.match(state.textContent,/added  notes\.md/);assert.deepEqual(f.requests.filter(route=>route==='/v1/vcs/status'||route==='/v1/vcs/info').sort(),['/v1/vcs/info','/v1/vcs/status']);f.close();});
test('browser Git controls select and consistently route a registered secondary folder',async()=>{const primary='windows-local-file-v1:synthetic',secondary='windows-local-file-v1:attached',f=await fixture({workspaces:[{workspace_id:primary,name:'Project',root:'D:\\Projects\\Project',folders:[{folder_id:primary,name:'Project',root:'D:\\Projects\\Project',ordinal:0},{folder_id:secondary,name:'SharedLib',root:'D:\\Projects\\SharedLib',ordinal:1}]}],vcsStatus:[{file:'src/main.js',additions:1,deletions:0,status:'modified'}],vcsDiff:[{file:'lib.js',patch:'secondary diff',additions:1,deletions:0,status:'modified'}]});const folder=f.element('workspace-vcs-folder'),state=f.element('workspace-vcs-state');assert.equal(folder.disabled,false);assert.deepEqual([...folder.options].map(option=>option.textContent),['Project · Primary','SharedLib']);f.element('workspace-vcs-status').click();await until(()=>state.textContent.includes('1 changed file'));assert.ok(f.vcsRequests.includes('/v1/vcs/status'));folder.value=secondary;folder.dispatchEvent(new f.window.Event('change'));f.element('workspace-vcs-status').click();await until(()=>f.vcsRequests.includes('/v1/vcs/status?folder_id='+encodeURIComponent(secondary))&&state.textContent.includes('1 changed file'));f.element('workspace-vcs-mode').value='branch';f.element('workspace-vcs-diff').click();await until(()=>f.element('workspace-vcs-patch').textContent==='secondary diff');assert.ok(f.vcsRequests.includes('/v1/vcs/base?folder_id='+encodeURIComponent(secondary)));assert.ok(f.vcsRequests.includes('/v1/vcs/diff?mode=branch&context=3&base='+ 'a'.repeat(40)+'&folder_id='+encodeURIComponent(secondary)));f.element('workspace-vcs-init').click();await until(()=>f.vcsInitBodies.length===1);assert.deepEqual(f.vcsInitBodies[0],{provider:'git',folder_id:secondary});assert.match(f.gitConfirmations.at(-1),/SharedLib/);f.close();});test('browser renders native Git diff files as text and never injects patch markup',async()=>{const patch='diff --git a/src/main.js b/src/main.js\n<script>alert(1)</script>\n-old\n+new\n',f=await fixture({vcsDiff:[{file:'src/main.js',patch,additions:1,deletions:1,status:'modified'},{file:'notes.md',patch:'diff --git a/notes.md b/notes.md\n',additions:2,deletions:0,status:'added'}]});const action=f.element('workspace-vcs-diff'),files=f.element('workspace-vcs-files'),output=f.element('workspace-vcs-patch');assert.equal(action.disabled,false);action.click();await until(()=>files.options.length===2&&output.textContent===patch);assert.match(f.element('workspace-vcs-state').textContent,/2 files · \+3 −1/);assert.ok(f.requests.includes('/v1/vcs/diff?mode=working&context=3'));assert.equal(output.querySelector('script'),null);assert.equal(output.textContent,patch);files.value='1';files.dispatchEvent(new f.window.Event('change'));assert.match(output.textContent,/diff --git a\/notes\.md/);f.close();});
test('browser infers a branch review base or explains when the user must supply one',async()=>{const f=await fixture({vcsDiff:[{file:'src/main.js',patch:'branch patch',additions:1,deletions:0,status:'modified'}]});f.element('workspace-vcs-mode').value='branch';f.element('workspace-vcs-diff').click();await until(()=>f.element('workspace-vcs-patch').textContent==='branch patch');assert.ok(f.requests.includes('/v1/vcs/base'));assert.ok(f.requests.includes('/v1/vcs/diff?mode=branch&context=3&base='+ 'a'.repeat(40)));f.close();const noBase=await fixture({vcsBase:null});noBase.element('workspace-vcs-mode').value='committed';noBase.element('workspace-vcs-diff').click();await until(()=>noBase.element('workspace-vcs-state').textContent.includes('Enter a branch or commit'));noBase.close();});
test('Git status distinguishes a clean repository from a workspace without Git',async()=>{const clean=await fixture({vcsStatus:[]}),action=clean.element('workspace-vcs-status'),state=clean.element('workspace-vcs-state');action.click();await until(()=>state.textContent.includes('working tree clean'));assert.match(state.textContent,/branch main/);clean.close();const noRepository=await fixture({vcsStatus:[],vcsInfo:{branch:{}}});noRepository.element('workspace-vcs-status').click();await until(()=>noRepository.element('workspace-vcs-state').textContent==='Git repository is not initialized.');noRepository.close();});
test('older backend without Git metadata keeps the existing status view usable',async()=>{const f=await fixture({vcsStatus:[{file:'notes.md',additions:1,deletions:0,status:'added'}],vcsInfoUnavailable:true}),state=f.element('workspace-vcs-state');f.element('workspace-vcs-status').click();await until(()=>state.textContent.includes('1 changed file'));assert.match(state.textContent,/notes\.md/);f.close();});
test('workspace canvas loads native folders lazily and previews the selected workspace file',async()=>{
 const f=await fixture(),tree=f.element('workspace-files');await until(()=>!f.element('workspace-canvas').hidden&&tree.querySelector('button[title="README.md"]'));assert.ok(f.requests.includes('/v1/workspace/files'));tree.querySelector('button[title="README.md"]').click();await until(()=>f.element('file-content').textContent==='Workspace preview content\n');assert.equal(f.element('file-title').textContent,'README.md');assert.match(f.element('file-state').textContent,/Read-only preview/);tree.querySelector('button[title="src"]').click();await until(()=>tree.querySelector('button[title="main.js"]'));tree.querySelector('button[title="main.js"]').click();await until(()=>f.element('file-content').textContent.includes('console.log'));assert.ok(f.requests.includes('/v1/workspace/file'));f.close();
});
test('workspace file tree stages a current-workspace file reference for the browser composer',async()=>{const f=await fixture(),tree=f.element('workspace-files');await until(()=>tree.querySelector('button[title="README.md"]'));const attach=tree.querySelector('button[aria-label="Attach README.md"]');assert.ok(attach,tree.innerHTML);assert.equal(attach.getAttribute('aria-pressed'),'false');attach.click();assert.equal(attach.getAttribute('aria-pressed'),'true');assert.deepEqual(JSON.parse(JSON.stringify(f.posted.findLast(message=>message.type==='prompt-files'))),{type:'prompt-files',files:[{path:'README.md',folder_id:'windows-local-file-v1:synthetic',name:'README.md'}]});f.close();});
test('local Browse opens the native folder picker and registers its selected path on the same xMind node',async()=>{
 const f=await fixture({canAdd:true,pickedRoot:'D:\\CantorAI2026\\PickedProject'});f.element('add-workspace').click();assert.equal(f.element('workspace-add-dialog').open,true);f.element('workspace-browse').click();await until(()=>f.element('workspace-root-input').value==='D:\\CantorAI2026\\PickedProject');assert.ok(f.requests.includes('/ui/workspaces/pick'));f.close();
});
test('cancelling the native folder picker leaves the typed workspace path unchanged',async()=>{
 const f=await fixture({canAdd:true,pickCancelled:true});f.element('add-workspace').click();const input=f.element('workspace-root-input');input.value='D:\\Projects\\Typed';f.element('workspace-browse').click();await until(()=>f.requests.includes('/ui/workspaces/pick'));await new Promise(resolve=>setImmediate(resolve));assert.equal(input.value,'D:\\Projects\\Typed');assert.equal(f.element('workspace-add-error').textContent,'');f.close();
});
test('workspace name and gear both open the workspace switcher and folder settings',async()=>{const f=await fixture(),open=f.element('workspace-config-open'),label=f.element('workspace-label-open'),dialog=f.element('workspace-config-dialog'),picker=f.element('workspace-picker');assert.equal(open.disabled,false);assert.equal(label.disabled,false);assert.equal(f.element('workspace-label').textContent,'Example');assert.equal(picker.disabled,false);label.click();assert.equal(dialog.open,true);assert.match(dialog.textContent,/Switch the workspace used by the file explorer and agent/);assert.equal(picker.options.length,2);assert.equal(f.element('workspace-switch-note').hidden,true);assert.equal(f.element('workspace-config-folders-list').children.length,1);assert.equal(f.element('workspace-config-folders-list').children[0].querySelector('strong').textContent,'Example');f.element('workspace-config-close').click();open.click();assert.equal(dialog.open,true);f.element('workspace-config-close').click();assert.equal(dialog.open,false);f.close();});
test('a folder picker that finishes after switching workspaces does not leave Browse disabled',async()=>{
 let resolvePick;const pickPromise=new Promise(resolve=>resolvePick=resolve),f=await fixture({canAdd:true,pickPromise});
 f.element('add-workspace').click();const browse=f.element('workspace-browse');browse.click();await until(()=>f.requests.includes('/ui/workspaces/pick'));assert.equal(browse.disabled,true);
 const picker=f.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));
 await until(()=>f.element('workspace-info').title.includes('D:\\Projects\\Other'));resolvePick({ok:true,status:200,json:async()=>({cancelled:false,root:'D:\\Projects\\Stale'})});
 await until(()=>browse.disabled===false);assert.notEqual(f.element('workspace-root-input').value,'D:\\Projects\\Stale');assert.equal(f.element('workspace-add-error').textContent,'');f.close();
});
test('fixed-workspace mode explains disabled folder registration and local profile mode enables it',async()=>{const f=await fixture();assert.equal(f.element('add-workspace').disabled,true);assert.match(f.element('add-workspace').title,/local xMind browser/);assert.equal(f.element('workspace-mode-note').hidden,false);assert.match(f.element('workspace-mode-note').textContent,/cannot add or switch workspaces or folders.*local xMind browser/i);f.close();const capable=await fixture({canAdd:true});assert.equal(capable.element('add-workspace').disabled,false);assert.equal(capable.element('workspace-mode-note').hidden,true);capable.close();});
async function assertWorkspaceRefreshWorks(f){
 const refresh=f.element('workspace-refresh'),reads=()=>f.requests.filter(route=>['/v1/workspace/files','/v1/workspace/folders/files'].includes(route)).length;
 assert.equal(refresh.disabled,false,'Refresh must become available after workspace loading settles');
 const before=reads();refresh.click();await until(()=>reads()>before&&!refresh.disabled);
}
test('browser workspace switch reloads scoped history and does not cancel prior backend runs',async()=>{
 const f=await fixture(),picker=f.element('workspace-picker');
 try{
  picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));
  await until(()=>f.element('workspace-info').title.includes('D:\\Projects\\Other')&&!picker.disabled);
  assert.equal(picker.value,'windows-local-file-v1:other');assert.ok(f.requests.includes('/ui/workspaces/select'));assert.equal(f.posted.filter(m=>m.type==='history').length,3);assert.ok(f.posted.some(message=>message.type==='runs'&&message.runs.length===0&&message.selected===undefined&&!message.busy),'the previous workspace run must not remain selected while the new workspace loads');assert.ok(f.posted.some(message=>message.type==='status'&&message.text.includes('original backend')));assert.ok(!f.requests.some(route=>route.endsWith('/cancel')));
  await assertWorkspaceRefreshWorks(f);
 }finally{f.close();}
});
test('browser workspace switch remains usable when AbortSignal static helpers throw Illegal invocation',async()=>{
 const f=await fixture({rejectAbortSignalStatics:true}),picker=f.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new f.window.Event('change'));await until(()=>f.element('workspace-info').title.includes('D:\\Projects\\Other'));assert.equal(picker.value,'windows-local-file-v1:other');assert.ok(!f.posted.some(message=>message.type==='error'&&message.text.includes('Illegal invocation')));f.close();
});
test('a rejected local reconnect reports how to restore the connection without exposing a token prompt',async()=>{
 const f=await fixture({enroll:async()=>({ok:false,status:401})});f.element('connect-view').click();await until(()=>f.element('connection-error').textContent.includes('Reopen the page from xMind'));assert.equal(f.element('server-token'),null);assert.equal(f.element('disconnect-view').hidden,false);assert.equal(f.posted.filter(m=>m.type==='history').length,1);f.element('connection-cancel').click();assert.equal(f.dialog.open,false);f.close();
});
test('cancelling an in-flight reconnect prevents late popup or conversation changes',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),f=await fixture({enroll:()=>pending});f.element('connect-view').click();f.element('connection-cancel').click();release({ok:false,status:401});await new Promise(resolve=>setImmediate(resolve));assert.equal(f.dialog.open,false);assert.equal(f.element('connection-error').textContent,'');assert.equal(f.posted.filter(m=>m.type==='history').length,1);f.close();
});
test('Cancel aborts pending network work and immediate retry stays owned by the new attempt',async()=>{
 let attempts=0,firstSignal,release;
 const second=new Promise(resolve=>release=resolve),f=await fixture({enroll:init=>{if(++attempts===1){firstSignal=init.signal;return new Promise((_,reject)=>firstSignal.addEventListener('abort',()=>reject(new Error('Aborted fixture request')),{once:true}));}return second;}});
 f.element('connect-view').click();assert.equal(firstSignal.aborted,false);f.element('connection-cancel').click();assert.equal(firstSignal.aborted,true);
 f.element('connect-view').click();assert.equal(attempts,2);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.dialog.querySelector('button[type="submit"]').disabled,true,'Old cancellation cleanup must not unlock an in-flight retry');assert.equal(f.element('connection-error').textContent,'');assert.equal(f.posted.filter(m=>m.type==='history').length,1);
 release({ok:true,status:200,json:async()=>({connected:true})});await until(()=>f.posted.filter(m=>m.type==='history').length===2);assert.equal(f.dialog.open,false);assert.equal(f.dialog.querySelector('button[type="submit"]').disabled,false);assert.equal(f.element('disconnect-view').hidden,false);assert.ok(!f.requests.some(route=>route.includes('disconnect')||route.includes('/cancel')));f.close();
});
test('sidebar divider supports drag, keyboard bounds and remembered width',async()=>{
 const f=await fixture(),d=f.divider;const original=Number(d.getAttribute('aria-valuenow'));d.onpointerdown({button:0,pointerId:1,clientX:500,preventDefault(){}});d.onpointermove({pointerId:1,clientX:440});d.onpointerup();assert.equal(Number(d.getAttribute('aria-valuenow')),original+60);d.dispatchEvent(new f.window.KeyboardEvent('keydown',{key:'Home',cancelable:true}));assert.equal(d.getAttribute('aria-valuenow'),'280');d.dispatchEvent(new f.window.KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,cancelable:true}));assert.equal(d.getAttribute('aria-valuenow'),'320');assert.equal(f.window.localStorage.getItem('xmind.view.sidebarWidth'),'320');d.dispatchEvent(new f.window.KeyboardEvent('keydown',{key:'End',cancelable:true}));assert.equal(Number(d.getAttribute('aria-valuenow')),f.window.innerWidth-320);f.close();
});

test('a workspace starts from one chosen folder and accepts more folders later',async()=>{
 const f=await fixture({canAdd:true,pickedRoot:'D:\\Projects\\First'}),dialog=f.element('workspace-add-dialog');
 try{
  f.element('add-workspace').click();assert.equal(f.element('workspace-add-title').textContent,'Create workspace');assert.match(f.element('workspace-add-description').textContent,/project folder/);f.element('workspace-root-input').value='D:\\Projects\\First';f.element('workspace-add-form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>f.requests.includes('/ui/workspaces/create')&&!dialog.open&&!f.element('add-workspace').disabled);
  const workspaceId=f.element('workspace-picker').value;assert.equal(workspaceId,'windows-local-file-v1:created');assert.equal(f.element('workspace-files').querySelectorAll('.workspace-folder-tree').length,1);
  await assertWorkspaceRefreshWorks(f);
  f.element('add-workspace-folder').click();assert.equal(f.element('workspace-add-title').textContent,'Add folder');f.element('workspace-root-input').value='D:\\Projects\\Shared';f.element('workspace-add-form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>f.requests.includes('/ui/workspaces/add')&&!dialog.open&&!f.element('add-workspace-folder').disabled);
  assert.equal(f.element('workspace-picker').value,workspaceId);assert.equal(f.element('workspace-files').querySelectorAll('.workspace-folder-tree').length,2);assert.equal(f.requests.filter(route=>route==='/ui/workspaces/select').length,0);
  await assertWorkspaceRefreshWorks(f);
 }finally{f.close();}
});
test('workspace filename finder opens native fuzzy results from the active root',async()=>{const f=await fixture(),input=f.element('workspace-find-query'),form=f.element('workspace-find-form');input.value='README';form.dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));await until(()=>f.finderRequests.length===1&&f.element('workspace-find-status').textContent!=='Searching workspace file names…');assert.equal(f.finderRequests[0],'/v1/workspace/find?query=README&path=.&type=file&limit=100');assert.equal(f.element('workspace-find-status').textContent,'1 file found.');const result=f.element('workspace-files').querySelector('.workspace-find-result');assert.equal(result.textContent,'·README.md');result.click();await until(()=>f.element('file-content').textContent==='Workspace preview content\n');assert.equal(f.element('file-title').textContent,'README.md');f.close();});
test('workspace filename finder searches and previews attached folders independently',async()=>{const primary='windows-local-file-v1:primary',secondary='windows-local-file-v1:shared',f=await fixture({canAdd:true,workspaces:[{workspace_id:primary,root:'D:\\Projects\\Project',name:'Project',folders:[{folder_id:primary,name:'Project',root:'D:\\Projects\\Project',ordinal:0},{folder_id:secondary,name:'SharedLib',root:'D:\\Projects\\SharedLib',ordinal:1}]}]}),input=f.element('workspace-find-query');input.value='shared';f.element('workspace-find-form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));await until(()=>f.finderRequests.length===2&&f.element('workspace-files').querySelectorAll('.workspace-find-result').length===2);assert.ok(f.finderRequests.some(path=>path.includes('folder_id='+encodeURIComponent(primary))));assert.ok(f.finderRequests.some(path=>path.includes('folder_id='+encodeURIComponent(secondary))));const results=f.element('workspace-files').querySelectorAll('.workspace-find-result');assert.equal(results.length,2);results[1].click();await until(()=>f.element('file-content').textContent==='Attached-folder preview\n');assert.equal(f.element('file-title').textContent,'SharedLib / shared.txt');f.close();});test('Add folder attaches to the selected workspace without switching its session',async()=>{const f=await fixture({canAdd:true}),workspaceId=f.element('workspace-picker').value,button=f.element('add-workspace-folder'),dialog=f.element('workspace-add-dialog');assert.equal(button.disabled,false);button.click();assert.equal(f.element('workspace-add-title').textContent,'Add folder');assert.match(f.element('workspace-add-description').textContent,/this workspace/);f.element('workspace-root-input').value='D:\\Projects\\SharedLib';f.element('workspace-add-form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));await until(()=>f.requests.includes('/ui/workspaces/add')&&dialog.open===false);assert.equal(f.element('workspace-picker').value,workspaceId);assert.equal(f.element('disconnect-view').hidden,false);assert.equal(f.element('workspace-config-dialog').open,true);assert.match(f.element('workspace-config-error').textContent,/Folder added/);assert.equal(f.element('workspace-config-folders-list').children.length,2);assert.equal(f.element('workspace-files').querySelectorAll('.workspace-folder-tree').length,2);assert.ok(f.requests.filter(route=>route==='/v1/workspace/folders/files').length>=2);assert.equal(f.requests.filter(route=>route==='/ui/workspaces/select').length,0);f.close();});

test('one registered workspace explains why the switcher is disabled',async()=>{
 const id='windows-local-file-v1:only',f=await fixture({canAdd:true,workspaces:[{workspace_id:id,root:'D:\\Projects\\Only',name:'Only'}]}),picker=f.element('workspace-picker'),note=f.element('workspace-switch-note');
 assert.equal(picker.disabled,true);
 assert.equal(picker.options.length,1);
 assert.equal(note.hidden,false);
 assert.match(note.textContent,/Only one workspace is registered/);
 assert.equal(f.element('add-workspace').disabled,false);
 assert.equal(f.element('add-workspace-folder').disabled,false);
 f.close();
});

test('connection sign-in form clears credentials and observes storage without switching workspace',async()=>{
 let stored=false,attempts=0;const credential='synthetic-browser-signin-secret',requests=[];const remote={id:'remote',name:'Remote test',kind:'nexus',origin:'https://peer.example.test',revision:2,status:'not_connected',command_routing:false,authenticated:false};
 const f=await fixture({withChat:true,nativeReply:(url,init)=>{if(!url.pathname.startsWith('/v1/connections'))return;requests.push({path:url.pathname,body:init.body});if(url.pathname==='/v1/connections')return{revision:2,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true},remote]};if(url.pathname.endsWith('/capabilities'))return{remote_authentication:1,remote_authentication_status:1};if(url.pathname.endsWith('/authentication'))return{connection_id:'remote',profile_revision:2,credential_revision:stored?1:0,state:stored?'stored':'absent',server_id:stored?'peer-test':null,protocol_version:stored?1:null,expires_at:stored?4102444800:null,command_routing:false};if(url.pathname.endsWith('/authenticate')){const body=JSON.parse(init.body);assert.equal(body.credential,credential);assert.equal(body.expected_credential_revision,0);attempts++;stored=true;return{connection_id:'remote',server_id:'peer-test',profile_revision:2,credential_revision:1,protocol_version:1,expires_at:4102444800,command_routing:false};}}});
 try{f.element('settings').click();await until(()=>f.element('connections-list').querySelector('[data-connection-id="remote"]'));const row=f.element('connections-list').querySelector('[data-connection-id="remote"]'),input=row.querySelector('input'),submit=row.querySelector('[data-authentication-submit]');assert.equal(submit.disabled,true);Array.from(row.querySelectorAll('button')).find(b=>b.textContent==='Check sign-in').click();await until(()=>!submit.disabled);input.value=credential;row.querySelector('form').dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));assert.equal(input.value,'');await until(()=>row.textContent.includes('Stored sign-in for peer-test'));assert.equal(attempts,1);assert.ok(row.textContent.includes('Remote execution remains unavailable'));assert.ok(!row.textContent.includes(credential));assert.ok(!requests.some(r=>r.path.endsWith('/select')));assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');input.value=credential;f.element('provider-settings').close();assert.equal(input.value,'');}finally{f.close();}
});
test('authorized scope inspection renders public actions without selecting a remote connection',async()=>{
 const requests=[],remote={id:'remote',name:'Remote test',kind:'nexus',origin:'https://peer.example.test',revision:2,status:'not_connected',command_routing:false,authenticated:false};
 const f=await fixture({withChat:true,nativeReply:(url,init)=>{if(!url.pathname.startsWith('/v1/connections'))return;requests.push(url.pathname);if(url.pathname==='/v1/connections')return{revision:2,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true},remote]};if(url.pathname.endsWith('/capabilities'))return{remote_authorized_scopes:1,remote_scoped_run_read:1};if(url.pathname.endsWith('/scope-run'))return{binding:{connection_id:'remote',profile_revision:2,credential_revision:1,server_id:'peer-test',protocol_version:1,scope_id:'scope:a',backend_generation:'a'.repeat(32),command_routing:true},run:{id:'run:a',session_id:'session:a',root_id:'root:a',state:'completed',revision:7}};if(url.pathname.endsWith('/authorized-scopes')){assert.deepEqual(JSON.parse(init.body),{id:'remote',expected_profile_revision:2});return{connection_id:'remote',profile_revision:2,credential_revision:1,state:'stored',server_id:'peer-test',protocol_version:1,expires_at:4102444800,command_routing:false,scopes:[{id:'scope:a',actions:['sessions.read','runs.read','snapshots.read']}]};}}});
 try{f.element('settings').click();await until(()=>f.element('connections-list').querySelector('[data-connection-id="remote"]'));const row=f.element('connections-list').querySelector('[data-connection-id="remote"]');Array.from(row.querySelectorAll('button')).find(button=>button.textContent==='Inspect authorized scopes').click();await until(()=>row.textContent.includes('snapshots.read'));assert.ok(row.textContent.includes('Authorized scopes for peer-test'));assert.ok(row.textContent.includes('scope:a'));const runForm=row.querySelector('[data-remote-run-scope]');runForm.querySelector('[data-remote-session]').value='session:a';runForm.querySelector('[data-remote-run]').value='run:a';runForm.dispatchEvent(new f.window.Event('submit',{bubbles:true,cancelable:true}));try{await until(()=>row.textContent.includes('revision 7'));}catch(error){throw new Error(error.message+'; row='+row.textContent+'; requests='+JSON.stringify(requests)+'; replies='+JSON.stringify(f.posted.filter(message=>message.type==='connection-run-inspection')));}assert.ok(row.textContent.includes('Run run:a · completed'));assert.ok(row.textContent.includes('root root:a'));assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');assert.ok(!requests.some(path=>path.endsWith('/select')));}finally{f.close();}
});

test('snapshot recovery renders bounded text, refuses partial acknowledgement and requires inspection after an unknown reset',async()=>{
 const resource={id:'remote',expected_profile_revision:2,scope_id:'scope:a',session_id:'session:a',run_id:'run:a',consumer_id:'reader:a'},binding={connection_id:'remote',profile_revision:2,credential_revision:1,server_id:'peer-test',protocol_version:1,scope_id:'scope:a',backend_generation:'a'.repeat(32),command_routing:false},accepted={connection_id:'remote',server_id:'peer-test',scope_id:'scope:a',session_id:'session:a',run_id:'run:a',epoch:'',sequence:0,backend_generation:binding.backend_generation},cursor={...accepted,epoch:'epoch:a',sequence:20},baseline={binding,consumer_id:'reader:a',checkpoint_revision:1,accepted};
 const records=[{kind:'run',id:'run:a',revision:1,payload:{state:'completed'}},{kind:'message',id:'message:a',revision:1,payload:{text:'<img src=x onerror="window.snapshotInjected=true">'}}],complete={...baseline,snapshot_id:'snapshot:a',revision:2,cursor,total_records:2,records,complete:true,digest:'b'.repeat(64)};let reads=0,resets=0;const requests=[];
 const f=await fixture({withChat:true,nativeReply:(url,init)=>{
  if(!url.pathname.startsWith('/v1/connections'))return;requests.push(url.pathname);
  if(url.pathname==='/v1/connections')return{revision:2,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true},{id:'remote',name:'Remote',kind:'nexus',origin:'https://peer.example',revision:2,status:'not_connected',command_routing:false,authenticated:false}]};
  if(url.pathname.endsWith('/capabilities'))return{remote_authorized_scopes:1,remote_run_snapshots:1,remote_event_consumers:1};
  if(url.pathname.endsWith('/authorized-scopes'))return{connection_id:'remote',profile_revision:2,credential_revision:1,state:'stored',server_id:'peer-test',protocol_version:1,expires_at:4102444800,command_routing:false,scopes:[{id:'scope:a',actions:['sessions.read','runs.read','events.read','snapshots.read']}]};
  if(url.pathname.endsWith('scope-run-event-consumer-open'))return{binding,consumer_id:'reader:a',revision:1,accepted,pending:null};
  if(url.pathname.endsWith('scope-run-snapshot-open'))return baseline;
  if(url.pathname.endsWith('scope-run-snapshot-read')){reads++;return reads===1?{...complete,revision:1,records:records.slice(0,1),complete:false}:complete;}
  if(url.pathname.endsWith('scope-run-snapshot-observe'))return complete;
  if(url.pathname.endsWith('scope-run-snapshot-reset')){resets++;if(resets===1)throw Error('private-reset-failure');return{binding,checkpoint:{consumer_id:'reader:a',revision:2,accepted:cursor,pending:null},snapshot_reset:{snapshot_id:'snapshot:a',digest:complete.digest,snapshot_revision:2,checkpoint_revision:1}};}
 }});
 try{
  f.element('settings').click();await until(()=>f.element('connections-list').querySelector('[data-connection-id="remote"]'));const row=f.element('connections-list').querySelector('[data-connection-id="remote"]');Array.from(row.querySelectorAll('button')).find(b=>b.textContent==='Inspect authorized scopes').click();await until(()=>row.querySelector('[data-remote-snapshot-scope]'));
  const run=row.querySelector('[data-remote-run-scope]'),form=row.querySelector('[data-remote-snapshot-scope]'),button=text=>Array.from(form.querySelectorAll('button')).find(b=>b.textContent===text);run.querySelector('[data-remote-session]').value='session:a';run.querySelector('[data-remote-run]').value='run:a';form.querySelector('[data-snapshot-reader]').value='reader:a';
  assert.equal(button('Acknowledge complete snapshot').disabled,true);button('Open reader').click();await until(()=>form.textContent.includes('Reader ready'));assert.equal(reads,0);assert.equal(resets,0);
  button('Fetch snapshot page').click();await until(()=>form.textContent.includes('Partial snapshot'));assert.equal(button('Acknowledge complete snapshot').disabled,true);assert.equal(reads,1);
  button('Fetch snapshot page').click();await until(()=>form.textContent.includes('Complete snapshot;'));assert.equal(reads,2);assert.equal(button('Acknowledge complete snapshot').disabled,false);assert.ok(form.querySelector('[data-snapshot-records]').textContent.includes('<img'));assert.equal(form.querySelector('[data-snapshot-records] img'),null);assert.equal(f.window.snapshotInjected,undefined);
  button('Acknowledge complete snapshot').click();await until(()=>form.textContent.includes('not confirmed'));assert.equal(resets,1);assert.equal(button('Acknowledge complete snapshot').disabled,true);assert.ok(!form.textContent.includes('private-reset-failure'));
  button('Inspect saved snapshot').click();await until(()=>!button('Acknowledge complete snapshot').disabled);button('Acknowledge complete snapshot').click();await until(()=>form.textContent.includes('acknowledged at sequence 20'));assert.equal(resets,2);assert.equal(button('Acknowledge complete snapshot').disabled,true);assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');
  run.querySelector('[data-remote-run]').value='other';run.querySelector('[data-remote-run]').dispatchEvent(new f.window.Event('input'));assert.equal(button('Acknowledge complete snapshot').disabled,true);assert.equal(form.querySelector('[data-snapshot-records]').textContent,'');assert.ok(!requests.some(p=>p.endsWith('/select')||p.endsWith('/scope-run-submit')));
 }finally{f.close();}
});


test('remembered workspace is restored before scoped history loads after a new native session',async()=>{
 const original=await fixture({canAdd:true});let saved;
 try{const picker=original.element('workspace-picker');picker.value='windows-local-file-v1:other';picker.dispatchEvent(new original.window.Event('change'));await until(()=>original.element('workspace-info').title.includes('D:\\Projects\\Other')&&!picker.disabled);saved=original.window.localStorage.getItem('xmind.view.workspace');assert.equal(saved,'windows-local-file-v1:other');}finally{original.close();}
 const restored=await fixture({canAdd:true,savedWorkspace:saved});
 try{assert.equal(restored.element('workspace-picker').value,'windows-local-file-v1:other');assert.ok(restored.requests.indexOf('/ui/workspaces/select')<restored.requests.indexOf('/v1/sessions'));assert.ok(restored.element('workspace-info').title.includes('D:\\Projects\\Other'));assert.ok(!restored.requests.some(route=>route==='/v1/runs'||/\/(?:execute|decision|cancel)$/.test(route)));const health=restored.requests.flatMap((route,index)=>route==='/v1/health'?[index]:[]);assert.equal(health.length,2,'Switching during preference restore requires a fresh health observation for the target workspace');assert.ok(health[1]>restored.requests.indexOf('/ui/workspaces/select'));}finally{restored.close();}
});
test('manual selection replaces the saved workspace preference instead of restoring the previous choice',async()=>{
 const f=await fixture({canAdd:true,savedWorkspace:'windows-local-file-v1:other'});
 try{assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:other');const picker=f.element('workspace-picker');picker.value='windows-local-file-v1:synthetic';picker.dispatchEvent(new f.window.Event('change'));await until(()=>f.element('workspace-info').title.includes('D:\\Projects\\Example')&&!picker.disabled);assert.equal(f.window.localStorage.getItem('xmind.view.workspace'),'windows-local-file-v1:synthetic');assert.equal(f.requests.filter(route=>route==='/ui/workspaces/select').length,2);}finally{f.close();}
});
test('saved workspace IDs outside the authenticated catalogue are never submitted',async()=>{
 for(const savedWorkspace of ['windows-local-file-v1:missing','https://foreign.invalid','x'.repeat(300)]){const f=await fixture({canAdd:true,savedWorkspace});try{assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');assert.equal(f.requests.filter(route=>route==='/ui/workspaces/select').length,0);}finally{f.close();}}
});
test('workspace preference storage failure preserves the native selected workspace',async()=>{
 const f=await fixture({canAdd:true,blockStorage:true});try{assert.equal(f.element('workspace-picker').value,'windows-local-file-v1:synthetic');assert.equal(f.element('connect-view').hidden,true);assert.equal(f.requests.filter(route=>route==='/ui/workspaces/select').length,0);}finally{f.close();}
});
test('saved workspace restore rejection is visible and does not load a different workspace history',async()=>{
 const f=await fixture({canAdd:true,savedWorkspace:'windows-local-file-v1:other',selectFailure:true,connectionError:true});try{assert.match(f.element('connection-error').textContent,/saved workspace.*temporarily unavailable/i);assert.equal(f.requests.filter(route=>route==='/v1/sessions').length,0);assert.equal(f.window.localStorage.getItem('xmind.view.workspace'),'windows-local-file-v1:other');}finally{f.close();}
});

test('Send with an expired cookie restores the draft and never replays the rejected run',async()=>{
 let attempts=0;
 const f=await fixture({withChat:true,fetchReply:(url,init)=>{
  if(url.pathname==="/v1/models")return {ok:true,status:200,json:async()=>({models:["test"]})};
  if(url.pathname==='/v1/health')return {ok:true,status:200,json:async()=>({agent_execution:true})};
  if(url.pathname==='/v1/runs'&&init.method==='POST'){
   attempts++;
   return {ok:false,status:401,json:async()=>({detail:'Open this browser view from local xMind'})};
  }
 }});
 try{
  await until(()=>!f.element('send').disabled&&f.element('workspace-control').dataset.switching==='false');
  f.element('prompt').value='start the server';
  f.element('send').click();
  await until(()=>f.posted.some(m=>m.type==='status'&&m.text?.startsWith('Connection restored.')));
  assert.equal(attempts,1);
  assert.equal(f.sessionAuthorizations.length,2);
  assert.equal(f.element('prompt').value,'start the server');
  assert.equal(f.element('send').disabled,false);
 }finally{f.close();}
});

test('browser sharing requires a tab selection and disconnects without closing an existing browser',async()=>{
 const sent=[];
 const f=await fixture({fetchReply:(url,init)=>{
  if(url.pathname!=='/v1/browser')return;
  const args=JSON.parse(init.body);sent.push(args);
  const reply={
   discover:{binding:'found',port:9222,tabs:[{id:'tab',title:'Test page'}]},
   select:{binding:'selected',target:'tab',port:9222,connected:true,tabs:[{id:'tab',title:'Test page'}]},
   disconnect:{connected:false}
  };
  return {ok:true,json:async()=>reply[args.action]||{connected:false}};
 }});
 try{
  const panel=f.window.document.querySelector('.browser-use');
  const button=action=>panel.querySelector('[data-action="'+action+'"]');
  const mode=panel.querySelector('[name=mode]');
  mode.value='discover';mode.dispatchEvent(new f.window.Event('change'));
  button('discover').click();
  await until(()=>!panel.querySelector('[data-live]').hidden);
  assert.equal(sent[0].port,9222);
  assert.equal(sent[0].engine,'google');
  assert.ok(sent[0].session);
  assert.equal(button('preview').hidden,true);
  button('select').click();
  await until(()=>!button('preview').hidden);
  assert.equal(sent[1].target,'tab');
  assert.equal(sent[1].binding,'found');
  assert.equal(button('detach').hidden,true);
  button('disconnect').click();
  await until(()=>panel.querySelector('[data-live]').hidden);
  assert.equal(sent[2].binding,'selected');
  assert.equal(sent[2].action,'disconnect');
 }finally{f.close();}
});

test('reauthentication into a different conversation cannot transplant an unsent draft',async()=>{
 let armed=false,changed=false;
 const f=await fixture({withChat:true,fetchReply:url=>{
  if(url.pathname!=='/v1/sessions')return;
  if(armed&&!changed){changed=true;return {ok:false,status:401,json:async()=>({detail:'Open this browser view from local xMind'})};}
  return {ok:true,status:200,json:async()=>[{id:changed?'replacement':'existing',title:'Project'}]};
 }});
 try{
  await until(()=>f.element('sessions').value==='existing'&&f.element('workspace-control').dataset.switching==='false');
  f.element('prompt').value='Private draft for the first session';armed=true;
  f.window.xMindView.postMessage({type:'refresh'});
  await until(()=>f.element('sessions').value==='replacement'&&f.posted.some(m=>m.type==='status'&&m.text?.startsWith('Connection restored.')));
  assert.equal(f.element('prompt').value,'');
  assert.ok(!f.requests.includes('/v1/runs'));
 }finally{f.close();}
});

test('browser refresh transfers unsent text once to the same workspace and conversation without submitting',async()=>{
 const key='xmind.view.reloadDraft.v1',text='Unsent follow-up\n检查边界';
 const open=async(value,type='reload')=>fixture({withChat:true,beforeConnect(w){
  w.performance.getEntriesByType=()=>[{type}];
  Object.defineProperty(w,'navigation',{value:new w.EventTarget()});
  if(value)w.sessionStorage.setItem(key,value);
 }});
 const leave=(w,type,signal=new w.AbortController().signal)=>{
  w.navigation.dispatchEvent(Object.assign(new w.Event('navigate'),{navigationType:type,signal}));
  w.dispatchEvent(new w.Event('pagehide'));
  return w.sessionStorage.getItem(key);
 };
 const first=await open();
 let saved;
 try{
  const w=first.window,prompt=first.element('prompt');
  prompt.value=text;prompt.dispatchEvent(new w.Event('input'));
  assert.equal(w.sessionStorage.getItem(key),null);
  assert.equal(leave(w,'push'),null);
  const aborted=new w.AbortController();aborted.abort();
  assert.equal(leave(w,'reload',aborted.signal),null);
  saved=leave(w,'reload');assert.equal(JSON.parse(saved).text,text);
  assert.deepEqual(Object.keys(JSON.parse(saved)).sort(),['at','scope','text']);
 }finally{first.close();}
 const source=JSON.parse(saved),wrong=(fields)=>JSON.stringify({...source,...fields});
 for(const [value,type,expected] of [[saved,'reload',text],[saved,'navigate',''],[wrong({at:Date.now()-61000}),'reload',''],
   [wrong({scope:JSON.stringify(['windows-local-file-v1:other','existing'])}),'reload',''],
   [wrong({scope:JSON.stringify(['windows-local-file-v1:synthetic','other'])}),'reload',''],['broken','reload','']]){
  const next=await open(value,type);
  try{
   assert.equal(next.element('prompt').value,expected);
   assert.equal(next.window.sessionStorage.getItem(key),null);
   assert.ok(!next.requests.includes('/v1/runs'));
   assert.ok(!next.posted.some(m=>m.type==='send'));
  }finally{next.close();}
 }
});

test('empty workspace reload keeps an unassigned draft local without creating a conversation',async()=>{
 const key='xmind.view.reloadDraft.v1',check='xmind.view.reloadCheck.v1',text='Inspect only the xlang3 CMake configuration.';
 const open=(value,empty=true,storageKey=key)=>fixture({emptyCatalogue:empty,withChat:true,beforeConnect(w){
  w.performance.getEntriesByType=()=>[{type:'reload'}];
  if(value)w.sessionStorage.setItem(storageKey,JSON.stringify(value));
 },fetchReply(url,init){
  if(empty&&url.pathname==='/v1/sessions'&&(!init.method||init.method==='GET'))
   return {ok:true,status:200,json:async()=>[]};
 }});
 const first=await open();
 let saved;
 try{
  const w=first.window,prompt=first.element('prompt');
  prompt.value=text;prompt.dispatchEvent(new w.Event('input'));
  w.dispatchEvent(new w.Event('pagehide'));
  saved=JSON.parse(w.sessionStorage.getItem(key));
  assert.equal(saved?.text,text);
  assert.equal(JSON.parse(saved.scope)[1],null);
 }finally{first.close();}
 for(const [value,empty,storageKey,expected] of [[saved,true,key,text],[saved,false,key,''],
  [{...saved,scope:JSON.stringify(['different',null])},true,key,''],
  [{...saved,checkRun:'a'.repeat(32)},true,check,''],[{...saved,checkQueue:'abc'},true,key,'']]){
  const next=await open(value,empty,storageKey);
  try{
   const w=next.window;
   assert.equal(next.element('prompt').value,expected);
   assert.equal(w.sessionStorage.getItem(storageKey),null);
   assert.ok(!next.requests.includes('/v1/runs'));
   assert.ok(!next.posted.some(m=>m.type==='send'));
   if(expected){
    const catalogue=next.posted.find(m=>m.type==='sessions');
    w.dispatchEvent(new w.MessageEvent('message',{source:w,origin:w.location.origin,data:{...catalogue,selected:'other',sessions:[{id:'other',title:'Other'}]}}));
    assert.equal(next.element('prompt').value,'');
    w.dispatchEvent(new w.MessageEvent('message',{source:w,origin:w.location.origin,data:catalogue}));
    assert.equal(next.element('prompt').value,text);
   }
  }finally{next.close();}
 }
});

test('reload restores only a scoped read-only run or queue check and never falls back to admission',async()=>{
 const key='xmind.view.reloadCheck.v1',text='Check the previous answer';
 const mutations=[];
 const open=(saved,type='reload')=>fixture({withChat:true,beforeConnect(w){
  w.performance.getEntriesByType=()=>[{type}];
  if(saved)w.sessionStorage.setItem(key,JSON.stringify(saved));
 },fetchReply:(url,init)=>{
  if(url.pathname==='/v1/models')return {ok:true,status:200,json:async()=>({models:['test']})};
  if(url.pathname==='/v1/health')return {ok:true,status:200,json:async()=>({agent_execution:true})};
  if(init.method==='POST')mutations.push(url.pathname);
 }});
 const entry={scope:JSON.stringify(['windows-local-file-v1:synthetic','existing']),text,at:Date.now()};
 const checkRun='a'.repeat(32),checkQueue='q_123';
 for(const receipt of [{checkRun},{checkQueue}]){
  const f=await open({...entry,...receipt});
  try{
   const w=f.window,label=receipt.checkRun?'Check run':'Check queue';
   assert.equal(w.sessionStorage.getItem(key),null);
   assert.equal(f.element('prompt').value,text);
   assert.equal(f.element('send').textContent,label);
   assert.equal(f.element('submission-notice').hidden,false);
   assert.ok(!f.posted.some(m=>m.type==='send'));
   mutations.length=0;
   f.element('send').click();
   assert.equal(f.element('send').textContent,'Checking…');
   await until(()=>f.element('send').textContent===label);
   assert.equal(f.element('prompt').value,text);
   assert.deepEqual(mutations,[]);
   w.dispatchEvent(new w.Event('pagehide'));
   assert.equal(w.sessionStorage.getItem('xmind.view.reloadDraft.v1'),null);
   const saved=JSON.parse(w.sessionStorage.getItem(key));
   assert.deepEqual(saved,{...entry,at:saved.at,...receipt});
  }finally{f.close();}
 }
 for(const [extra,type] of [[{checkRun},'navigate'],[{checkRun,checkQueue}],[{}],[{checkQueue:'../bad'}],
  [{checkRun,edited:42}],[{checkQueue,edited:' '}],[{checkRun,edited:'x'.repeat(262145)}],
  [{checkRun,files:[{folder_id:'root',path:'../private'}]}],
  [{checkQueue,files:[{path:'a',folder_id:'root',content:'private'}]}],
  [{checkRun,scope:'another'}],[{checkRun,at:Date.now()-61000}]]){
  const f=await open({...entry,...extra},type);
  try{
   assert.equal(f.element('prompt').value,'');
   assert.equal(f.window.sessionStorage.getItem(key),null);
  }finally{f.close();}
 }
});

for(const queued of [false,true])test('capacity rejection preserves a retryable '+(queued?'Queue':'Send')+' draft',async()=>{
 const text='Run the focused tests',ids=[];
 const busy={id:'busy',session_id:'existing',state:'running',parent_id:'',graph_root:false};
 const f=await fixture({withChat:true,nativeReply(url){
  if(!queued)return;
  if(url.pathname==='/v1/sessions/existing/runs')return [busy];
  if(url.pathname==='/v1/runs/busy')return busy;
  if(url.pathname.startsWith('/v1/runs/busy/'))return [];
 },fetchReply(url,init){
  const ok=data=>({ok:true,status:200,json:async()=>data});
  if(url.pathname==='/v1/models')return ok({models:['test']});
  if(url.pathname==='/v1/health')return ok({agent_execution:true,session_inbox_dispatch:true});
  if(init.method==='POST'&&url.pathname===(queued?'/v1/sessions/existing/inbox':'/v1/runs')){
   ids.push(JSON.parse(init.body).id);
   return {ok:false,status:503,json:async()=>({detail:'Agent queue is full'})};
  }
 }});
 try{
  await until(()=>!f.element('send').disabled&&f.element('workspace-control').dataset.switching==='false');
  f.element('prompt').value=text;
  for(let count=1;count<=2;count++){
   f.element('send').click();
   await until(()=>f.posted.filter(m=>m.type==='submission-result').length===count);
   assert.equal(ids.length,count);
   assert.equal(f.element('prompt').value,text);
   assert.equal(f.element('send').textContent,queued?'Queue ↑':'Send ↑');
   assert.match(f.element('submission-notice').textContent,queued?/Queue full/:/Workspace busy/);
  }
  assert.notEqual(ids[0],ids[1]);
  const w=f.window;
  w.dispatchEvent(new w.Event('pagehide'));
  assert.equal(w.sessionStorage.getItem('xmind.view.reloadCheck.v1'),null);
  assert.equal(JSON.parse(w.sessionStorage.getItem('xmind.view.reloadDraft.v1')).text,text);
 }finally{f.close();}
});

for(const queued of [false,true])for(const rejected of [false,true])
test('session expiry during '+(queued?'Queue':'Send')+(rejected?' rejection permits retry':' confirmation retains the original ID'),async()=>{
 const text='Review the current branch',busy={id:'busy',session_id:'existing',state:'running',parent_id:'',graph_root:false};
 const expired=()=>({ok:false,status:401,json:async()=>({detail:'Browser view session is no longer active'})});
 let id,reads=0,writes=0;
 const f=await fixture({withChat:true,nativeReply(url){
  if(queued&&!id){
   if(url.pathname==='/v1/sessions/existing/runs')return [busy];
   if(url.pathname==='/v1/runs/busy')return busy;
   if(url.pathname.startsWith('/v1/runs/busy/'))return [];
  }
 },fetchReply(url,init){
  const ok=data=>({ok:true,status:200,json:async()=>data});
  if(url.pathname==='/v1/models')return ok({models:['test']});
  if(url.pathname==='/v1/health')return ok({agent_execution:true,session_inbox_dispatch:true,inbox_receipts:true});
  if(init.method==='POST'&&url.pathname===(queued?'/v1/sessions/existing/inbox':'/v1/runs')){
   ++writes;
   id=JSON.parse(init.body).id;
   if(rejected)return expired();
   throw new TypeError('Dropped response');
  }
  if(id&&url.pathname===(queued?'/v1/sessions/existing/inbox/':'/v1/runs/')+id){
   if(++reads===1)return expired();
   return {ok:false,status:404,json:async()=>({detail:'Still pending'})};
  }
 }});
 try{
  const send=()=>f.element('send'),w=f.window;
  await until(()=>!send().disabled&&f.element('workspace-control').dataset.switching==='false');
  f.element('prompt').value=text;
  send().click();
  await until(()=>!send().disabled&&f.posted.some(m=>m.type==='status'&&m.text?.startsWith('Connection restored.')));
  assert.equal(f.element('prompt').value,text);
  if(rejected){
   assert.equal(send().textContent,'Send ↑');
   assert.equal(reads,0);
  }else{
   const label=queued?'Check queue':'Check run';
   assert.equal(send().textContent,label);
   const prompt=f.element('prompt');
   prompt.value=text+' edited';prompt.dispatchEvent(new w.Event('input'));
   assert.notEqual(send().textContent,label);
   prompt.value=text;prompt.dispatchEvent(new w.Event('input'));
   assert.equal(send().textContent,label);
   send().click();
   await until(()=>reads>1&&send().textContent===label&&!send().disabled);
   w.dispatchEvent(new w.Event('pagehide'));
   assert.equal(JSON.parse(w.sessionStorage.getItem('xmind.view.reloadCheck.v1'))[queued?'checkQueue':'checkRun'],id);
  }
  assert.equal(writes,1);
 }finally{f.close();}
});

for(const mode of ['original','edited','cleared'])for(const literal of [false,true])for(const attached of [false,true])for(const queued of [false,true])test((mode==='original'?'':mode+' draft ')+'reload during '+(literal?'literal slash ':'')+(queued?'Queue':'Send')+(attached?' with attached file':'')+' checks the dispatched ID without a second POST',async()=>{
 const edited=mode!=='original',nextText=mode==='cleared'?'':'New draft 检查';
 const text=literal?'//Users/me/目录 with spaces/file.cpp':'Review the current branch',wire=literal?text.slice(1):text,key='xmind.view.reloadCheck.v1';
 const busy={id:'busy',session_id:'existing',state:'running',parent_id:'',node_id:'',graph_root:false};
 let release,id,storage,reads=0,writes=0,confirmed=false;
 const open=()=>fixture({withChat:true,beforeConnect(w){
  if(storage){
   w.performance.getEntriesByType=()=>[{type:'reload'}];
   for(const [k,v] of Object.entries(storage))w.sessionStorage.setItem(k,v);
  }
 },nativeReply(url){
  if(confirmed){
   const run={...busy,id:queued?'claimed-turn':id,state:'completed'};
   if(url.pathname==='/v1/sessions/existing/runs')return [run];
   if(url.pathname==='/v1/runs/'+run.id)return run;
   if(url.pathname.startsWith('/v1/runs/'+run.id+'/'))return [];
   if(queued&&url.pathname==='/v1/sessions/existing/inbox')return {items:[{
    id,session_id:'existing',run_id:run.id,state:'claimed',created_ms:1,content:wire,
    workspace_id:'windows-local-file-v1:synthetic',workspace_revision:1,files:JSON.parse(storage[key]).files
   }]};
  }
  if(url.pathname==='/v1/workspace/membership'){
   const workspace_id='windows-local-file-v1:synthetic';
   return {workspace_id,primary_folder_id:workspace_id,revision:1,folders:[{folder_id:workspace_id,root:'D:\\Projects\\Example'}]};
  }
  if(queued&&!storage){
   if(url.pathname==='/v1/sessions/existing/runs')return [busy];
   if(url.pathname==='/v1/runs/busy')return busy;
   if(url.pathname.startsWith('/v1/runs/busy/'))return [];
  }
 },fetchReply(url,init){
  const ok=data=>({ok:true,status:200,json:async()=>data});
  if(url.pathname==='/v1/models')return ok({models:['test']});
  if(url.pathname==='/v1/health')return ok({agent_execution:true,session_inbox_dispatch:true,inbox_receipts:true});
  if(init.method==='POST'&&url.pathname.startsWith('/v1/')){
   ++writes;
   assert.equal(url.pathname,queued?'/v1/sessions/existing/inbox':'/v1/runs');
   const body=JSON.parse(init.body);assert.equal(queued?body.content:body.prompt,wire);id=body.id;
   return new Promise(resolve=>{release=resolve;});
  }
  if(!confirmed&&id&&url.pathname===(queued?'/v1/sessions/existing/inbox/':'/v1/runs/')+id){
   ++reads;
   return {ok:false,status:404,json:async()=>({detail:'Still pending'})};
  }
 }});
 const first=await open();
 try{
  await until(()=>!first.element('send').disabled&&first.element('workspace-control').dataset.switching==='false');
  if(attached){
   const attach=()=>first.element('workspace-files').querySelector('button[aria-label="Attach README.md"]');
   await until(attach);attach().click();
   await until(()=>first.element('prompt-files').textContent.includes('README.md'));
  }
  first.element('prompt').value=text;
  first.element('send').click();
  await until(()=>release);
  const w=first.window;
  // Editing then undoing during the POST must preserve the original ID.
  if(!literal){
   const prompt=first.element('prompt');
   prompt.value=text+' edited';prompt.dispatchEvent(new w.Event('input'));
   prompt.value=text;prompt.dispatchEvent(new w.Event('input'));
  }
  if(edited){
   first.element('prompt').value=nextText;
   first.element('prompt').dispatchEvent(new w.Event('input'));
  }
  w.dispatchEvent(new w.Event('pagehide'));
  assert.equal(w.sessionStorage.getItem('xmind.view.reloadDraft.v1'),null);
  storage={...w.sessionStorage};
  const saved=JSON.parse(storage[key]);
  assert.equal(saved.text,text);
  if(edited)assert.equal(saved.edited,nextText);
  if(attached)assert.deepEqual(saved.files,[{path:'README.md',folder_id:'windows-local-file-v1:synthetic',name:'README.md'}]);
  assert.equal(saved[queued?'checkQueue':'checkRun'],id);
 }finally{release?.({ok:false,status:408,json:async()=>({})});first.close();}
 const second=await open();
 try{
  if(edited){
   const check=second.element('check-previous');
   await until(()=>!check.hidden&&!check.disabled);
   assert.equal(second.element('prompt').value,nextText);
   assert.equal(second.element('prompt-files').textContent,'');
   assert.equal(writes,1);
   const before=reads;
   check.click();check.click();
   await until(()=>reads>before&&!check.disabled);
   assert.equal(reads,before+1);
   assert.equal(second.element('prompt').value,nextText);
   second.window.dispatchEvent(new second.window.Event('pagehide'));
   const saved=JSON.parse(second.window.sessionStorage.getItem(key));
   assert.equal(saved.edited,nextText);
   assert.equal(saved[queued?'checkQueue':'checkRun'],id);
   assert.equal(writes,1);
   storage={...second.window.sessionStorage};
   confirmed=true;
   const next=await open();
   try{
    const retry=next.element('check-previous');
    await until(()=>!retry.hidden&&!retry.disabled);
    retry.click();
    await until(()=>retry.hidden);
    assert.equal(next.element('prompt').value,nextText);
    assert.equal(writes,1);
   }finally{next.close();}
   return;
  }
  const label=queued?'Check queue':'Check run';
  await until(()=>second.element('send').textContent===label&&!second.element('send').disabled);
  assert.equal(second.element('prompt').value,text);
  if(attached){
   assert.equal(second.element('prompt-files').textContent,'');
   assert.match(second.element('submission-notice').textContent,/1 original file/);
  }
  const before=reads;
  second.element('send').click();
  await until(()=>reads>before&&second.element('send').textContent===label);
  assert.equal(second.element('prompt').value,text);
  if(attached){
   second.window.dispatchEvent(new second.window.Event('pagehide'));
   assert.deepEqual(JSON.parse(second.window.sessionStorage.getItem(key)).files,JSON.parse(storage[key]).files);
   second.element('prompt').value='New prompt';
   second.element('prompt').dispatchEvent(new second.window.Event('input'));
   assert.equal(second.element('prompt-files').textContent,'');
   assert.equal(second.element('send').textContent,'Send ↑');
  }
  assert.equal(writes,1);
 }finally{second.close();}
 if(!attached)return;
 const third=await open();
 try{
  const label=queued?'Check queue':'Check run';
  await until(()=>third.element('send').textContent===label&&!third.element('send').disabled);
  // A fresh attachment, even of the same path, belongs to the next draft.
  const attach=()=>third.element('workspace-files').querySelector('button[aria-label="Attach README.md"]');
  await until(attach);attach().click();
  await until(()=>third.element('prompt-files').textContent.includes('README.md'));
  confirmed=true;
  third.element('send').click();
  await until(()=>third.element('prompt').value==='');
  assert.equal(writes,1);
  assert.match(third.element('prompt-files').textContent,/README.md/);
 }finally{third.close();}
});

test('Edge pagehide skips staged files and page cache and separates edits from dispatched text',async()=>{
 let complete;
 const f=await fixture({withChat:true});
 const key='xmind.view.reloadDraft.v1',w=f.window;
 const hide=(persisted=false)=>{
  w.dispatchEvent(Object.assign(new w.Event('pagehide'),{persisted}));
  const value=w.sessionStorage.getItem(key);w.sessionStorage.removeItem(key);return value;
 };
 const files=items=>w.dispatchEvent(new w.MessageEvent('message',{source:w,origin:w.location.origin,
  data:{type:'prompt-files',files:items}}));
 try{

  f.element('prompt').value='Review the change';
  assert.equal(hide(true),null);
  assert.equal(JSON.parse(hide()).text,'Review the change');
  files([{path:'notes.txt',folder_id:'root'}]);assert.equal(hide(),null);
 }finally{f.close();}
 const pending=await fixture({withChat:true,fetchReply:(url,init)=>{
  if(url.pathname==='/v1/models')return {ok:true,status:200,json:async()=>({models:['test']})};
  if(url.pathname==='/v1/health')return {ok:true,status:200,json:async()=>({agent_execution:true})};
  if(url.pathname==='/v1/runs'&&init.method==='POST')return new Promise(resolve=>{complete=resolve;});
 }});
 try{
  await until(()=>!pending.element('send').disabled&&pending.element('workspace-control').dataset.switching==='false');
  pending.element('prompt').value='Check the result';
  pending.element('send').click();await until(()=>complete);
  pending.element('prompt').value='Different draft';
  pending.element('prompt').dispatchEvent(new pending.window.Event('input'));
  pending.window.dispatchEvent(new pending.window.Event('pagehide'));
  assert.equal(pending.window.sessionStorage.getItem(key),null);
  const saved=JSON.parse(pending.window.sessionStorage.getItem('xmind.view.reloadCheck.v1'));
  assert.equal(saved.text,'Check the result');assert.equal(saved.edited,'Different draft');assert.match(saved.checkRun,/^[a-f0-9]{32}$/);
  complete({ok:false,status:401,json:async()=>({detail:'Open this browser view from local xMind'})});
 }finally{pending.close();}
});

test('browser draft returns only to its own workspace even when session IDs match',async()=>{
 const f=await fixture({withChat:true});
 try{
  const picker=f.element('workspace-picker'),prompt=f.element('prompt');
  await until(()=>f.element('workspace-control').dataset.switching==='false');
  const first=picker.value;
  async function switchTo(id){
   picker.value=id;picker.dispatchEvent(new f.window.Event('change'));
   await until(()=>f.posted.findLast(m=>m.type==='sessions')?.workspace_id===id&&f.element('workspace-control').dataset.switching==='false');
  }
  prompt.value='First workspace question';
  await switchTo('windows-local-file-v1:other');assert.equal(prompt.value,'');
  prompt.value='Second workspace question';
  await switchTo(first);assert.equal(prompt.value,'First workspace question');
  assert.ok(!f.requests.includes('/v1/runs'));
 }finally{f.close();}
});

test('closing browser settings discards a late preview and tab details',async()=>{
 let finish;
 const f=await fixture({fetchReply:(url,init)=>{
  if(url.pathname!=='/v1/browser')return;
  const args=JSON.parse(init.body);
  if(args.action==='preview')return new Promise(resolve=>{finish=resolve;});
  return {ok:true,json:async()=>({binding:'bound',target:'tab',connected:true,tabs:[{id:'tab',title:'Private page'}]})};
 }});
 try{
  const panel=f.window.document.querySelector('.browser-use');
  const action=name=>panel.querySelector('[data-action="'+name+'"]');
  action('status').click();
  await until(()=>!action('preview').hidden&&panel.querySelector('[name=target]').value==='tab');
  action('preview').click();
  await until(()=>!!finish);
  f.element('provider-settings').dispatchEvent(new f.window.Event('close'));
  finish({ok:true,json:async()=>({title:'Late page',image:'YWJj'})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.querySelector('img').hasAttribute('src'),false);
  assert.equal(panel.querySelector('[name=target]').options.length,0);
  assert.equal(panel.querySelector('[role=status]').textContent,'');
 }finally{f.close();}
});

test('background refresh recovers independently without hiding action errors or submitting drafts',async()=>{
 const timers=new Map(),writes=[];
 let offline=false;
 const f=await fixture({withChat:true,beforeConnect(window){
  const schedule=window.setTimeout.bind(window);
  window.setTimeout=(fn,delay,...args)=>{
   if(delay!==2500&&delay!==5000)return schedule(fn,delay,...args);
   timers.set(delay,fn);
   return delay;
  };
 },fetchReply(url,init){
  if(url.pathname==='/v1/sessions/active')return {ok:true,status:200,json:async()=>({data:{}})};
  if(url.pathname==='/v1/health')return {ok:true,status:200,json:async()=>({agent_execution:false,active_session_map:true})};
  if(init.method==='POST'&&url.pathname.startsWith('/v1/sessions'))writes.push(url.pathname);
  if(offline&&(url.pathname==='/v1/sessions'||url.pathname.endsWith('/permissions')))throw new TypeError('Failed to fetch');
 }});
 try{
  await until(()=>timers.has(2500)&&timers.has(5000)&&f.element('workspace-control').dataset.switching==='false');
  const notice=f.element('refresh-notice'),draft=f.element('prompt');
  draft.value='unsent draft';
  offline=true;
  await timers.get(2500)();
  assert.match(notice.textContent,/Approval updates interrupted/);
  await timers.get(5000)();
  assert.match(notice.textContent,/Session and approval updates interrupted/);
  assert.equal(notice.hidden,false);
  assert.ok(!f.posted.some(m=>m.type==='error'&&m.text==='Failed to fetch'));
  f.window.dispatchEvent(new f.window.MessageEvent('message',{data:{type:'error',text:'Action failed'},origin:f.window.location.origin,source:f.window}));
  offline=false;
  await timers.get(2500)();
  assert.match(notice.textContent,/Session updates interrupted/);
  await timers.get(5000)();
  assert.equal(notice.hidden,true);
  assert.equal(f.element('status').textContent,'Action failed');
  assert.equal(draft.value,'unsent draft');
  assert.deepEqual(writes,[]);
 }finally{f.close();}
});

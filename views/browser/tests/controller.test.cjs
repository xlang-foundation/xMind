const {test}=require('node:test'),assert=require('node:assert/strict');const {BrowserController,BrowserSessionClient}=require('../browser.js');
const {planFixture,inputMessage,nestedWaitPlanFixture}=require('../../../extensions/vscode/tests/plan-fixture');

test('retry after lost Send observes its original active run before queue or graph routing',async()=>{
 const records=new Map(),calls=[],posted=[],selected=[];
 const store={get:key=>records.get(key),update:(key,id)=>id===undefined?records.delete(key):records.set(key,id)};
 let run,visible=false;
 const open=()=>{
  const client=new BrowserSessionClient('http://127.0.0.1:60405',{requestSignal:()=>undefined,fetchImpl:async(url,options)=>{
   const path=new URL(url).pathname;calls.push(options.method+' '+path);
   if(options.method==='POST'){
    const {id,session_id}=JSON.parse(options.body);
    run={id,session_id,state:'running',graph_root:false,parent_id:'',node_id:''};
    throw new Error('response lost after commit');
   }
   return visible?Response.json(run):new Response('{}',{status:404});
  }});
  client.bindTurnStore('workspace',store);return client;
 };
 const prompt='Review the source';
 await assert.rejects(open().run('saved',prompt,undefined,undefined,undefined,[],undefined,true),/Could not confirm/);
 const client=open(),view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.runs=[run];view.runId=run.id;view.graphId='different';
 view.graphs=[{id:view.graphId,executable:true}];view.select=async(...args)=>selected.push(args);
 view.readContext=async()=>{};view.queuePrompt=async()=>assert.fail('unexpected queue');
 try{
  await view.handle({type:'send',prompt,ticket:'unconfirmed'});
  assert.equal(records.size,1);assert.equal(selected.length,0);
  assert.match(posted.at(-1).text,/Could not confirm/);
  visible=true;
  assert.equal(posted.find(m=>m.type==='submission-result').checkRun,run.id);
  await view.handle({type:'send',prompt,ticket:'confirmed',checkRun:run.id});
  assert.deepEqual(selected,[['saved',run.id]]);assert.equal(records.size,0);
  assert.deepEqual(posted.filter(m=>m.type==='submission-result').map(m=>m.accepted),[false,true]);
  await view.handle({type:'send',prompt,ticket:'expired',checkRun:run.id});
  assert.match(posted.at(-1).text,/original receipt is unavailable/);
  assert.equal(posted.find(m=>m.ticket==='expired').accepted,false);
  assert.equal(posted.filter(m=>m.type==='user').length,0);
  assert.deepEqual(calls,['POST /v1/runs',...Array(3).fill('GET /v1/runs/'+run.id)]);
 }finally{view.dispose();}
});

test('a lost owner session requests recovery without replaying a mutation or treating revocation as restart',async()=>{
 for(const detail of ['Browser view session is no longer active','Browser view session expired or was revoked','Invalid provider key']){
  let calls=0,recoveries=0;
  const client=new BrowserSessionClient('http://127.0.0.1:60405',{requestSignal:()=>undefined,onOwnerSessionLost:()=>{recoveries++;},fetchImpl:async()=>{calls++;return new Response(JSON.stringify({detail}),{status:401,headers:{'Content-Type':'application/json'}});}});
  await assert.rejects(client.request('/v1/sessions/saved/runs',{prompt:'go'}),error=>error.status===401);
  assert.equal(calls,1,'An uncertain user action must never be repeated automatically');
  assert.equal(recoveries,detail==='Browser view session is no longer active'?1:0);
 }
});
test('MCP error resolution is scoped to the observed receipt and requires a native audited result',async()=>{
 const posted=[],calls=[],operation={id:'op',run_id:'run',workspace_id:'workspace',tool:'mcp_tool',state:'uncertain',arguments_json:'{}',result_json:JSON.stringify({reason:'mcp_peer_reported_tool_error'}),expires_unix_ms:0};let current=operation,valid=true,polls=0;
 const view=new BrowserController({operation:async()=>current,reconcileMcpError:async(...args)=>{calls.push(args);return{...operation,state:'failed',result_json:JSON.stringify({reconciliation:{kind:'acknowledged_mcp_error',acknowledges_possible_side_effects:valid}})};}},m=>posted.push(m));view.runId='run';view.runs=[{id:'run',state:'failed'}];view.operations.set('op',operation);view.poll=async()=>{polls++;};
 try{current={...operation,result_json:'{}'};await view.handle({type:'reconcile-mcp-error',id:'op',note:'Reviewed saved tool error.'});assert.equal(calls.length,0);current=operation;valid=false;await view.handle({type:'reconcile-mcp-error',id:'op',note:'Reviewed saved tool error.'});assert.equal(polls,0);valid=true;await view.handle({type:'reconcile-mcp-error',id:'op',note:'Reviewed saved tool error.'});assert.equal(polls,1);assert.deepEqual(calls.at(-1),['op','Reviewed saved tool error.','run']);}finally{view.dispose();}
});
test('browser session catalogue is read from its explicit workspace instead of the mutable active cookie scope',async()=>{
 const sessions=[{id:'owned',title:'Workspace A',active:false,archived:false}],view=new BrowserController({workspaceSessionCatalogue:async()=>({workspace_id:'workspace-a',sessions}),sessions:async()=>{throw Error('Unscoped catalogue must not be read');}},()=>{});view.health={workspace_session_catalogue:1};
 try{assert.equal(await view.sessionCatalog(),sessions);assert.equal(view.archiveWorkspaceId,'workspace-a');}finally{view.dispose();}
});
test('sessions without a model use the native last choice immediately and explicit choices survive discovery',async()=>{
 const posted=[],state={revision:2,active:'saved-provider',profiles:[{id:'saved-provider',route_id:'saved-route',model:'last-used'}]},explicit={model_id:'session-choice',provider_profile_id:'saved-provider',provider_route_id:'saved-route'};
 const client={runs:async()=>[],sessions:async()=>[{id:'empty'},{id:'explicit'}],sessionModel:async id=>({session_id:id,revision:id==='explicit'?1:0,selected:id==='explicit'?explicit:null}),sessionInbox:async()=>({items:[]}),replaceSessionModel:async()=>{throw Error('Restoring a default must not persist a session selection');}};
 const view=new BrowserController(client,message=>posted.push(message));view.health={session_model_selection:true,agent_execution:false};view.historyPager.select=async()=>({messages:[]});view.discoverSavedModels=()=>{};
 view.profileController={state,refresh:async()=>{},models:()=>false,invalidate(){},dispose(){},discover:async()=>{posted.push({type:'model-list',models:[{id:'last-used'},{id:'session-choice'}],model:'last-used'});return true;}};
 try{
  await view.select('empty');assert.equal(view.model,'last-used');assert.equal(posted.findLast(message=>message.type==='model-list').model,'last-used');assert.equal(view.sessionModel.selected,null);
  await view.select('explicit');assert.equal(view.model,'session-choice');assert.equal(posted.findLast(message=>message.type==='model-list').model,'session-choice');
  view.profileController.models=selected=>{posted.push({type:'model-list',models:[{id:'last-used'},{id:'session-choice'}],model:selected});return true;};await view.discover();assert.equal(posted.findLast(message=>message.type==='model-list').model,'session-choice');assert.equal(view.model,'session-choice');
 }finally{view.dispose();}
});
test('an unconfigured provider restores a known historical model profile but never guesses among ambiguous profiles',async()=>{
 for(const historical of [true,false]){
  const state={revision:1,active:'empty',profiles:[{id:'empty',route_id:'empty-route',model:''},{id:'used',route_id:'used-route',model:'last-used'},...(historical?[]:[{id:'another',route_id:'another-route',model:'other-model'}])]},selected=[],posted=[];
  const view=new BrowserController({runs:async()=>[],sessions:async()=>[{id:'saved'}],sessionModel:async()=>({session_id:'saved',revision:0,selected:null}),sessionInbox:async()=>({items:[]})},message=>posted.push(message));view.health={session_model_selection:true,agent_execution:false};view.historyPager.select=async()=>({messages:historical?[{role:'assistant',data:{provider_context:{profile_id:'used',route_id:'used-route'}}}]:[]});view.discoverSavedModels=()=>{};
  view.profileController={state,refresh:async()=>{},models:()=>false,invalidate(){},dispose(){},select:async id=>{selected.push(id);state.active=id;}};view.refreshCapabilities=async()=>{};
  try{await view.select('saved');assert.deepEqual(selected,historical?['used']:[]);assert.equal(view.model,historical?'last-used':undefined);assert.equal(view.sessionModel.selected,null);}finally{view.dispose();}
 }
});
test('workspace readiness waits for chat and permissions but not ancillary run inspection',async()=>{
 let releasePermissions,releaseRun,ready=false,ancillaryReads=0;
 const permissions=new Promise(resolve=>{releasePermissions=resolve;}),run=new Promise(resolve=>{releaseRun=resolve;}),posted=[];
 const view=new BrowserController({sessions:async()=>[{id:'saved',title:'Saved'}],runs:async()=>[{id:'completed',state:'completed',session_id:'saved'}]},message=>posted.push(message));
 view.refreshCapabilities=async()=>{view.health={agent_execution:false,provider_profile_admission:false};};view.historyPager.select=async()=>({messages:[{role:'user',json:'saved history'}]});
 view.refreshSessionPermissions=async()=>permissions;view.poll=async()=>run;view.watch=()=>{};view.readSkills=async()=>{ancillaryReads++;};view.readAgentSelection=async()=>{ancillaryReads++;};view.refreshInbox=async()=>{ancillaryReads++;};
 try{
  const initializing=view.initialize({session:'saved',run:'completed'},{onReady:()=>{ready=true;}});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(ready,false,'Permission state must be restored before enabling the workspace');assert.ok(posted.some(message=>message.type==='history'));
  releasePermissions();await new Promise(resolve=>setImmediate(resolve));assert.equal(ready,true);assert.equal(view.session,'saved');assert.equal(view.runId,'completed');assert.ok(posted.some(message=>message.type==='sessions'&&message.selected==='saved'));
  view.dispose();releaseRun();await initializing;assert.equal(ancillaryReads,0,'A retired initialization must not continue reading metadata for another selection');
 }finally{releasePermissions();releaseRun();view.dispose();}
 const rejected=new BrowserController({sessions:async()=>[{id:'saved'}],runs:async()=>[]},()=>{});let failed=false,rejectedReady=false;
 rejected.refreshCapabilities=async()=>{rejected.health={provider_profile_admission:false,agent_execution:false};};rejected.historyPager.select=async()=>({messages:[]});rejected.refreshSessionPermissions=async()=>{throw undefined;};
 try{try{await rejected.initialize({session:'saved'},{onReady:()=>{rejectedReady=true;}});}catch(error){failed=true;assert.equal(error,undefined);}assert.equal(failed,true,'Every rejected permission observation must fail readiness, including a rejection without an Error value');assert.equal(rejectedReady,false);}finally{rejected.dispose();}
});

test('independent capability and session metadata reads start together and preserve native validation',async()=>{
 const started=[],posted=[];let release,releaseSessions;const pending=new Promise(resolve=>{release=resolve;}),sessionGate=new Promise(resolve=>{releaseSessions=resolve;});
 const client={health:async()=>({agent_execution:true,agent_planning:true,session_archiving:true,active_session_map:true}),planning:async()=>{started.push('planning');await pending;},models:async()=>{started.push('models');return {models:[]};},graphs:async()=>{started.push('graphs');return {graphs:[]};},sessions:async()=>{started.push('sessions');await pending;return [{id:'saved'}];},request:async()=>{started.push('archives');return {workspace_id:'workspace',session_ids:['saved']};},activeSessions:async()=>{started.push('active');return {data:{saved:{type:'running'}}};}};
 const view=new BrowserController(client,message=>posted.push(message));
 try{
  const capabilities=view.refreshCapabilities();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(started,['planning','models','graphs']);release();await capabilities;
  started.length=0;client.sessions=async()=>{started.push('sessions');await sessionGate;return [{id:'saved'}];};const catalog=view.sessionCatalog();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(started,['sessions','archives','active']);releaseSessions();assert.deepEqual(await catalog,[{id:'saved',archived:true,active:true}]);
  client.activeSessions=async()=>({data:{saved:{type:'invalid'}}});await assert.rejects(view.sessionCatalog(),/Invalid active session map/);
 }finally{release();releaseSessions();view.dispose();}
});
test('workspace activation reuses its health and profile observations and overlaps catalogue with capabilities',async()=>{
 const started=[],posted=[],health={agent_execution:false,provider_profile_admission:true,session_archiving:true,session_model_selection:true};let release,profiles=0,ready=false;const gate=new Promise(resolve=>{release=resolve;});
 const client={health:async()=>{throw Error('Duplicate health read');},graphs:async()=>{started.push('graphs');await gate;return {graphs:[]};},providerProfiles:async()=>{profiles++;started.push('profiles');await gate;return {revision:1,active:'',profiles:[],routes:[]};},sessions:async()=>{started.push('sessions');await gate;return [{id:'saved',title:'Saved'}];},request:async()=>{started.push('archives');await gate;return {workspace_id:'workspace',session_ids:[]};},runs:async()=>[],sessionModel:async()=>({session_id:'saved',revision:0,selected:null}),sessionPermissions:async()=>({session_id:'saved',requests:[]}),sessionInbox:async()=>({items:[]})};
 const view=new BrowserController(client,message=>posted.push(message));view.historyPager.select=async()=>({messages:[{role:'user',json:'saved history'}]});view.discoverSavedModels=()=>{};
 try{const initializing=view.initialize({session:'saved'},{health,onReady:()=>{ready=true;}});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(started,['graphs','profiles','sessions','archives']);assert.equal(ready,false);release();await initializing;assert.equal(profiles,1,'The initial selection reuses the profile metadata just observed for this activation');assert.equal(ready,true);assert.equal(view.session,'saved');assert.ok(posted.some(message=>message.type==='history'));}finally{release();view.dispose();}
});
// Synthetic domain replies around the actual browser controller and shared
// subscription. These tests do not supply native/provider execution.
test('session switching overlaps history, runs, provider, model and permissions without blocking history',async()=>{
 let releaseHistory,releaseProfile,releaseDiscovery,releaseModel,releasePermissions,runsStarted=false,ready=false;const started=[],discovery=new Promise(resolve=>{releaseDiscovery=resolve;}),history=new Promise(resolve=>{releaseHistory=resolve;}),profile=new Promise(resolve=>{releaseProfile=resolve;}),model=new Promise(resolve=>{releaseModel=resolve;}),permissions=new Promise(resolve=>{releasePermissions=resolve;}),posted=[];
 const view=new BrowserController({runs:async()=>{runsStarted=true;return [];},sessions:async()=>[{id:'fast',title:'Fast'}],sessionModel:async()=>{started.push('model');return model;},sessionInbox:async()=>({items:[]})},message=>posted.push(message));view.health={provider_profile_admission:true,session_model_selection:true};view.historyPager.select=async()=>history;view.profileController={state:{revision:1,active:'saved',profiles:[]},invalidate(){},dispose(){},refresh:async()=>{started.push('profile');return profile;},models:()=>false};view.refreshSessionPermissions=async()=>{started.push('permissions');return permissions;};view.discover=async()=>discovery;
 try{const selecting=view.select('fast',undefined,{onReady:()=>{ready=true;}});assert.equal(runsStarted,true,'Run lookup must not wait for the history page');await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(started,['profile','model','permissions']);releaseHistory({messages:[{role:'user',json:'{}'}]});await new Promise(resolve=>setImmediate(resolve));assert.ok(posted.some(message=>message.type==='history'&&message.messages.length===1),'Chat content must not wait for provider controls');releaseProfile();releaseModel({session_id:'fast',revision:0,selected:null});await new Promise(resolve=>setImmediate(resolve));assert.equal(ready,false,'Fresh permissions still gate readiness');releasePermissions();let complete=false;selecting.then(()=>{complete=true;});await new Promise(resolve=>setImmediate(resolve));assert.equal(complete,true,'Provider network discovery must not block navigation');assert.equal(ready,true);releaseDiscovery();await selecting;assert.equal(view.session,'fast');}finally{releaseHistory({messages:[]});releaseProfile();releaseModel({selected:null});releasePermissions();releaseDiscovery();view.dispose();}
});
test('overlapping saved model background refreshes share one provider request',async()=>{
 let release,started=0;const pending=new Promise(resolve=>{release=resolve;}),view=new BrowserController({},()=>{});view.discover=async()=>{started++;await pending;};
 try{view.discoverSavedModels();view.discoverSavedModels();assert.equal(started,1);assert.ok(view.savedModelDiscovery);release();await view.savedModelDiscovery.promise;assert.equal(view.savedModelDiscovery,undefined);}finally{view.dispose();}
});
test('sidebar renames an inactive session without selecting it or disturbing the current run',async()=>{
 const posted=[],calls=[],sessions=[{id:'current',title:'Current'},{id:'other',title:'Other'}];
 const view=new BrowserController({sessions:async()=>sessions,renameSession:async(...args)=>{calls.push(args);sessions[1].title=args[1];}},message=>posted.push(message));view.health={session_rename:true};view.session='current';view.runId='current-run';
 try{await view.handle({type:'sidebar-session-action',action:'rename',id:'other',title:'Changed',expected_title:'Other'});assert.deepEqual(calls,[['other','Changed','Other']]);assert.equal(view.session,'current');assert.equal(view.runId,'current-run');assert.ok(posted.some(item=>item.type==='sidebar-session-result'&&item.success));}finally{view.dispose();}
});
test('sidebar archive and restore use native metadata and preserve the current conversation',async()=>{
 let archived=false;const posted=[],client={sessions:async()=>[{id:'current',title:'Current'},{id:'other',title:'Other'}],request:async(path,body)=>{assert.equal(path,'/v1/session-archives');if(body){archived=body.archived;return body;}return {workspace_id:'workspace',session_ids:archived?['other']:[]};}};
 const view=new BrowserController(client,message=>posted.push(message));view.health={session_archiving:true};view.session='current';view.runId='current-run';
 try{for(const action of ['archive','restore']){await view.handle({type:'sidebar-session-action',action,id:'other'});assert.equal(archived,action==='archive');assert.equal(view.session,'current');assert.equal(view.runId,'current-run');const catalogue=posted.filter(item=>item.type==='sessions').at(-1);assert.equal(catalogue.sessions.find(item=>item.id==='other').archived,archived);assert.equal(catalogue.archive_capability,true);}}finally{view.dispose();}
});
test('sidebar deletion respects native refusal without changing the selected session',async()=>{
 const posted=[],view=new BrowserController({sessions:async()=>[{id:'current',title:'Current'},{id:'other',title:'Other'}],deleteSession:async()=>{throw Object.assign(new Error('Session is active'),{status:409});}},message=>posted.push(message));view.health={};view.session='current';
 try{await view.handle({type:'sidebar-session-action',action:'delete',id:'other'});assert.equal(view.session,'current');assert.equal(posted.at(-1).success,false);assert.equal(posted.at(-1).text,'Session is active');}finally{view.dispose();}
});
test('first browser prompt names an empty default session once through native title CAS',async()=>{
 const calls=[],saved={id:'named-session',title:'Browser conversation'};
 const client={sessions:async()=>[{...saved}],historyPage:async(id,count)=>{assert.equal(id,saved.id);assert.equal(count,1);calls.push('history');return {messages:[],has_more:false};},renameSession:async(id,title,expected)=>{assert.equal(id,saved.id);assert.equal(expected,'Browser conversation');calls.push('rename');saved.title=title;},run:async()=>{calls.push('run');return {id:'named-run',session_id:saved.id,state:'queued',parent_id:'',graph_root:false};}};
 const view=new BrowserController(client,()=>{},{subscriptionFactory:()=>({watch(){},stop(){}})});view.health={agent_execution:true,session_rename:true};view.session=saved.id;
 try{await view.handle({type:'send',prompt:'  Make\n a small   Vue dashboard  '});assert.equal(saved.title,'Make a small Vue dashboard');assert.deepEqual(calls,['history','rename','run']);await view.nameFirstPrompt('Follow up',view.generation);assert.equal(calls.filter(item=>item==='rename').length,1);}finally{view.dispose();}
});

test('automatic titles preserve custom names and saved history, and yield to a concurrent manual rename',async()=>{
 for(const scenario of ['custom','history','conflict']){
  let renamed=0;const saved={id:'saved',title:scenario==='custom'?'My project':'New conversation'};
  const view=new BrowserController({sessions:async()=>[saved],historyPage:async()=>({messages:scenario==='history'?[{role:'user'}]:[]}),renameSession:async()=>{renamed++;saved.title='Manual title';throw Object.assign(new Error('Title changed'),{status:409});}},()=>{});view.health={session_rename:true};view.session=saved.id;
  try{await view.nameFirstPrompt('Automatic title',view.generation);assert.equal(renamed,scenario==='conflict'?1:0);assert.equal(saved.title,scenario==='custom'?'My project':scenario==='conflict'?'Manual title':'New conversation');}finally{view.dispose();}
 }
});

test('automatic title reads cannot rename a session after the selection changes',async()=>{
 let finish,renamed=0;const history=new Promise(resolve=>{finish=resolve;});
 const view=new BrowserController({sessions:async()=>[{id:'old',title:'New session'}],historyPage:async()=>history,renameSession:async()=>{renamed++;}},()=>{});view.health={session_rename:true};view.session='old';
 try{const naming=view.nameFirstPrompt('Name from prompt',view.generation);await Promise.resolve();view.stop();view.session='new';finish({messages:[]});await naming;assert.equal(renamed,0);}finally{view.dispose();}
});
test('first browser send observes reusable permission details without reloading or resubmitting',async()=>{
 const posted=[],calls=[],operation={id:'permission-first',run_id:'first-run',workspace_id:'workspace',tool:'read_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,agent_permission_request:{grantable:true,action:'read_file',resource:'note.txt'}};
 let pending=[];const client={createSession:async()=>{calls.push('create');return {id:'first-session'};},sessionPermissions:async session=>{assert.equal(session,'first-session');calls.push('permissions');return {session_id:session,requests:pending};},run:async()=>{calls.push('run');pending=[operation];return {id:'first-run',session_id:'first-session',state:'running',parent_id:'',graph_root:false};},sessions:async()=>[{id:'first-session'}]};
 const view=new BrowserController(client,message=>posted.push(message),{subscriptionFactory:()=>({watch(){},stop(){}})});view.health={agent_execution:true};
 try{await view.handle({type:'send',ticket:'first',prompt:'Read note.txt'});assert.deepEqual(posted.filter(m=>m.type==='submission-result'),[{type:'submission-result',ticket:'first',accepted:true}]);assert.equal(view.runId,'first-run');assert.deepEqual(calls,['create','permissions','run']);assert.ok(view.permissionTimer);
  await new Promise(resolve=>setTimeout(resolve,2700));assert.deepEqual(view.operations.get(operation.id).agent_permission_request,operation.agent_permission_request);assert.equal(calls.filter(value=>value==='run').length,1);assert.ok(posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id&&item.agent_permission_request?.grantable===true)));
 }finally{view.dispose();}
});

test('browser invalidates workspace views once per observed terminal operation state without invoking a tool',()=>{
 const changed=[],posted=[],view=new BrowserController({},message=>posted.push(message),{workspaceChanged:items=>changed.push(items)});
 const operation={id:'effect',run_id:'root',workspace_id:'workspace',tool:'patch_file',state:'awaiting_approval'};
 try{
  view.publishOperations([operation]);assert.equal(changed.length,0);
  view.publishOperations([{...operation,state:'uncertain'}]);view.publishOperations([{...operation,state:'uncertain'}]);assert.equal(changed.length,1);
  view.publishOperations([{...operation,state:'succeeded'}]);view.publishOperations([{...operation,state:'succeeded'}]);assert.equal(changed.length,2);
  assert.deepEqual(changed.map(items=>items[0].state),['uncertain','succeeded']);assert.equal(posted.at(-1).type,'operations');
  view.publishOperations([{...operation,id:'denied',state:'denied'}]);assert.equal(changed.length,2);
 }finally{view.dispose();}
 view.publishOperations([{...operation,id:'after-dispose',state:'succeeded'}]);assert.equal(changed.length,2);
});

test('browser bounds completed-effect observations across long coding histories',()=>{
 const changed=[],view=new BrowserController({},()=>{},{workspaceChanged:items=>changed.push(items)});
 try{
  const items=Array.from({length:4200},(_,index)=>({id:'effect-'+index,run_id:'child',workspace_id:'workspace',tool:'run_process',state:'failed'}));
  view.publishOperations(items);assert.equal(view.completedWorkspaceEffects.size,4096);assert.equal(changed.length,1);assert.equal(changed[0].length,4200);
  view.publishOperations(items.slice(-10));assert.equal(changed.length,1,'Repeated snapshots must not continuously reload workspace views');
 }finally{view.dispose();}
});
test('browser leaves persisted prompt admission to a backend advertising queue dispatch',async()=>{
 const calls=[],view=new BrowserController({run:async(...args)=>calls.push(args),sessionInbox:async()=>({items:[{id:'queued',session_id:'session',content:'Saved follow-up',state:'queued'}]})},()=>{});view.session='session';view.health={agent_execution:true,session_inbox_dispatch:true};
 try{await view.drainInbox();assert.deepEqual(calls,[]);}finally{view.dispose();}
});
test('browser queues selected workspace files with the prompt while another run is active',async()=>{
 const files=[{path:'src/main.cpp',folder_id:'folder-main',name:'main.cpp'}],posted=[],saved={session_id:'session',content:'Review this while the build runs',state:'queued',files,workspace_revision:12};let inbox=[];const client={enqueueSessionInput:async(...args)=>{assert.equal(args[0],'session');assert.equal(args[1],saved.content);assert.match(args[2],/^inbox_/);assert.deepEqual(args[3],files);assert.equal(args[4],undefined);saved.id=args[2];inbox=[saved];return saved;},sessionInbox:async()=>({items:inbox})};const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runs=[{id:'active',session_id:'session',state:'running',parent_id:''}];view.health={agent_execution:true};
 try{await view.handle({type:'send',prompt:saved.content,files});assert.equal(inbox[0].files[0].path,'src/main.cpp');assert.ok(posted.some(message=>message.type==='queued-input'&&message.item.id===saved.id));}finally{view.dispose();}
});
test('browser attaches to a run claimed by the backend after the active run settles',async()=>{
 const item={id:'queued',session_id:'session',content:'Saved follow-up',state:'queued'},run={id:'backend-run',session_id:'session',parent_id:'',graph_root:false,state:'running'},posted=[],streams=[];let inbox=[item];
  const client={baseUrl:'http://127.0.0.1:60405',sessionInbox:async()=>({items:inbox}),status:async id=>{assert.equal(id,run.id);return run;},runs:async()=>[run],events:async()=>[],operations:async()=>[],history:async()=>[],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runId='old-run';view.runs=[{id:'old-run',session_id:'session',state:'completed',parent_id:'',graph_root:false}];view.health={agent_execution:true,session_inbox_dispatch:true};
 try{await view.refreshInbox();await new Promise(resolve=>setTimeout(resolve,300));inbox=[{...item,state:'claimed',run_id:run.id}];await new Promise(resolve=>setTimeout(resolve,300));assert.equal(view.runId,run.id);assert.ok(posted.some(message=>message.type==='queued-started'&&message.run.id===run.id));assert.equal(streams.at(-1).id,run.id);}
 finally{view.dispose();for(const stream of streams)stream.resolve({reason:'aborted',cursor:0});}
});
for(const inspect of [false,true])test(`browser queued claim ${inspect?'preserves explicit inspection':'follows an already-known active run'}`,async()=>{
 const old={id:'old',session_id:'session',state:'running',parent_id:'',graph_root:false},next={...old,id:'next'},item={id:'queued',session_id:'session',content:'Saved follow-up',state:'queued'},posted=[],streams=[];
 const client={baseUrl:'http://127.0.0.1:60405',sessionInbox:async()=>({items:[item]}),status:async id=>{assert.equal(id,next.id);return next;},runs:async()=>[{...old,state:'completed'},next],events:async()=>[],operations:async()=>[],history:async()=>[],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve})),run:async()=>{throw Error('A claimed input must not be admitted again');}};
 const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runId=old.id;view.runs=[old];view.health={agent_execution:true,session_inbox_dispatch:true};
 try{await view.refreshInbox();if(inspect)view.stop();Object.assign(item,{state:'claimed',run_id:next.id});view.runs=[{...old,state:'completed'},next];await view.refreshInbox();await new Promise(resolve=>setTimeout(resolve,350));assert.equal(view.runId,inspect?old.id:next.id);assert.equal(posted.some(message=>message.type==='queued-started'&&message.run.id===next.id),!inspect);}
 finally{view.dispose();for(const stream of streams)stream.resolve({reason:'aborted',cursor:0});}
});

test('browser waits for committed terminal stream acknowledgement before following a queued claim',async()=>{
 const old={id:'old',session_id:'session',state:'running',parent_id:'',graph_root:false},next={...old,id:'next'},item={id:'queued',session_id:'session',content:'Saved follow-up',state:'queued'},streams=[],posted=[];
 const client={baseUrl:'http://127.0.0.1:60405',sessionInbox:async()=>({items:[item]}),status:async id=>id===old.id?{...old,state:'completed'}:next,runs:async()=>[{...old,state:'completed'},next],events:async()=>[],operations:async()=>[],history:async()=>[],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runId=old.id;view.runs=[old];view.health={agent_execution:true,session_inbox_dispatch:true};
 try{
  view.watch();await new Promise(resolve=>setImmediate(resolve));await view.refreshInbox();Object.assign(item,{state:'claimed',run_id:next.id});view.runs=[{...old,state:'completed'},next];await view.refreshInbox();await new Promise(resolve=>setTimeout(resolve,300));assert.equal(view.runId,old.id);assert.equal(streams[0].options.signal.aborted,false);
  streams[0].resolve({reason:'terminal',cursor:0});await new Promise(resolve=>setTimeout(resolve,350));assert.equal(view.runId,next.id);assert.ok(posted.some(message=>message.type==='queued-started'&&message.run.id===next.id));
 }finally{view.dispose();for(const stream of streams)stream.resolve({reason:'aborted',cursor:0});}
});

test('browser reports a queued-selection persistence failure after advancing its observation epoch',async()=>{
 const old={id:'old',session_id:'session',state:'completed',parent_id:'',graph_root:false},next={...old,id:'next',state:'running'},item={id:'queued',session_id:'session',content:'Saved follow-up',state:'queued'},posted=[];
 const view=new BrowserController({sessionInbox:async()=>({items:[item]}),status:async()=>next,runs:async()=>[old,next]},message=>posted.push(message),{save:()=>{throw Error('Synthetic view selection save failed');}});view.session='session';view.runId=old.id;view.runs=[old];view.health={agent_execution:true,session_inbox_dispatch:true};
 try{await view.refreshInbox();Object.assign(item,{state:'claimed',run_id:next.id});view.runs=[old,next];await view.refreshInbox();await new Promise(resolve=>setTimeout(resolve,350));assert.equal(view.runId,next.id);assert.ok(posted.some(message=>message.type==='error'&&message.text==='Synthetic view selection save failed'));}
 finally{view.dispose();}
});

test('browser removes only the selected idle session after confirmation and clears its transcript',async()=>{
 const calls=[],posted=[],prompts=[];let sessions=[{id:'session-a',title:'Selected conversation'}];const client={sessions:async()=>sessions,deleteSession:async id=>{calls.push(id);sessions=[];return null;}};const view=new BrowserController(client,message=>posted.push(message),{confirm:message=>{prompts.push(message);return true;}});view.session='session-a';view.runs=[{id:'settled-run',state:'completed'}];view.historyPager.session='session-a';view.historyPager.messages=[{id:'msg_1',seq:1,role:'assistant',data:{content:'private history'}}];
 try{await view.handle({type:'delete-session',id:'session-a'});assert.deepEqual(calls,['session-a']);assert.match(prompts[0],/Selected conversation/);assert.match(prompts[0],/Immutable context and audit records remain stored/);assert.equal(view.session,undefined);assert.deepEqual(view.historyPager.snapshot(),{history:[],historyHasMore:false,historyLoading:false});assert.ok(posted.some(message=>message.type==='sessions'&&message.sessions.length===0));assert.deepEqual(posted.at(-1),{type:'session-delete-result',id:'session-a',success:true});assert.ok(!JSON.stringify(posted).includes('private history'));}
 finally{view.dispose();}
});
test('browser reports deletion cancellation and refuses removal during active work',async()=>{
 const calls=[],posted=[];const client={sessions:async()=>[{id:'session-a',title:'Selected conversation'}],deleteSession:async id=>calls.push(id)};const view=new BrowserController(client,message=>posted.push(message),{confirm:()=>false});view.session='session-a';try{await view.handle({type:'delete-session',id:'session-a'});assert.deepEqual(calls,[]);assert.deepEqual(posted.at(-1),{type:'session-delete-result',id:'session-a',cancelled:true});view.runs=[{id:'run-a',state:'running'}];await view.handle({type:'delete-session',id:'session-a'});assert.deepEqual(calls,[]);assert.deepEqual(posted.at(-1),{type:'session-delete-result',id:'session-a',success:false,text:'Wait for this conversation to finish before removing it.'});}finally{view.dispose();}
});
test('browser surfaces and replies to a pending approval from another run in the selected session',async()=>{
 const proposal={id:'older-request',run_id:'older-run',workspace_id:'workspace',tool:'create_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'new.txt',before_content:'',after_content:'new'}),result_json:'{}'},calls=[],posted=[];let pending=[proposal];
 const client={sessionPermissions:async session=>({session_id:session,requests:pending}),operation:async()=>proposal,replySessionPermission:async(...args)=>{calls.push(args);pending=[];return {...proposal,state:'ready'};}};
 const view=new BrowserController(client,message=>posted.push(message));view.session='selected-session';view.runId='newer-run';
 try{await view.refreshSessionPermissions();assert.ok(posted.at(-1).operations.some(item=>item.id===proposal.id));await view.handle({type:'decide',id:proposal.id,decision:'allow'});assert.deepEqual(calls,[['selected-session',proposal.id,'allow']]);assert.equal(view.sessionPermissionRequests.size,0);assert.ok(posted.at(-1).operations.every(item=>item.id!==proposal.id));}finally{view.dispose();}
});

for(const emptyTick of [false,true])test('external session replacement retires the old transcript before publishing the new id, empty tick='+emptyTick,async()=>{
 const posted=[],saved=[],reads=[];
 let sessions=[];
 const client={sessions:async()=>sessions,runs:async id=>{reads.push(id);return [];},
   history:async id=>[{seq:1,role:'user',data:{content:id}}],sessionInbox:async()=>({items:[]})};
 const view=new BrowserController(client,message=>posted.push(message),{save:item=>saved.push(item)});
 view.health={active_session_map:true};view.session='removed';view.runId=view.inspectedRun='old';
 view.runs=[{id:'old',state:'cancelled'}];view.inbox=[{id:'pending'}];view.sessionModel={selected:{model_id:'previous'}};
 await view.readHistory();posted.length=0;
 try{
   if(emptyTick){
     await view.refreshSessions({followExternal:true});
     assert.equal(view.session,undefined);assert.equal(view.runId,undefined);
     assert.deepEqual(posted.findLast(m=>m.type==='history').history,[]);
     assert.deepEqual(posted.findLast(m=>m.type==='sessions').sessions,[]);
   }
   sessions=[{id:'first'},{id:'latest'}];
   await view.refreshSessions({followExternal:true});
   assert.deepEqual(reads,['latest']);assert.equal(view.session,'latest');assert.equal(saved.at(-1).session,'latest');
   assert.equal(view.inspectedRun,undefined);assert.equal(view.sessionModel,undefined);assert.deepEqual(view.inbox,[]);
   assert.deepEqual(posted.filter(m=>m.type==='error'),[]);
   const published=posted.findIndex(m=>m.type==='sessions'&&m.sessions.length);
   assert.equal(posted[published].selected,'latest');
   assert.equal(posted.slice(0,published).findLast(m=>m.type==='history').history[0].data.content,'latest');
   assert.deepEqual(posted.findLast(m=>m.type==='runs').runs,[]);
 }finally{view.dispose();}
});

test('a user selection pending in the command queue wins over an external replacement',async()=>{
 let resume;
 const view=new BrowserController({sessions:async()=>[{id:'other'}]},()=>{});
 view.session='removed';view.health={active_session_map:true};view.queue=new Promise(resolve=>{resume=resolve;});
 const selected=[];view.select=async id=>selected.push(id);
 try{
   const read=view.refreshSessions({followExternal:true});await new Promise(resolve=>setImmediate(resolve));
   view.loadingSession='explicit';resume();await read;
   assert.deepEqual(selected,[]);assert.equal(view.loadingSession,'explicit');
 }finally{view.dispose();}
});

for(const state of ['running','completed'])test(`browser empty conversation adopts its first externally admitted ${state} run and transcript`,async()=>{
 const run={id:'external-first',session_id:'session',state,parent_id:'',node_id:'',graph_root:false},posted=[],saved=[],streams=[];let available=false;
 const history=[{seq:1,role:'user',data:{content:'External coding request'}},{seq:2,role:'assistant',data:{content:'External committed coding response'}}];
 const client={baseUrl:'http://127.0.0.1:8765',sessions:async()=>[{id:'session',title:'Shared conversation'}],activeSessions:async()=>({data:available&&state==='running'?{session:{type:'running'}}:{}}),runs:async()=>available?[run]:[],status:async id=>{assert.equal(id,run.id);return run;},events:async()=>[],operations:async()=>[],history:async()=>available?history:[],sessionInbox:async()=>({items:[]}),eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,message=>posted.push(message),{save:value=>saved.push(value)});view.session='session';view.health={active_session_map:true};
 try{
  await view.readHistory();await view.refreshSessions();assert.equal(view.runId,undefined);
  available=true;await view.refreshSessions();
  assert.equal(view.runId,run.id);assert.equal(posted.findLast(message=>message.type==='runs').selected,run.id);
  assert.ok(posted.some(message=>message.type==='transcript'&&message.history.some(row=>row.data.content==='External committed coding response')));
  assert.equal(posted.findLast(message=>message.type==='status').text,state);assert.equal(saved.at(-1).run,run.id);
  if(state==='running')assert.ok(streams.some(stream=>stream.id===run.id));
  assert.deepEqual(posted.filter(message=>message.type==='error'),[]);
 }finally{view.dispose();}
});

for(const state of ['running','completed'])test(`browser session refresh discovers an externally admitted ${state} run without changing the inspected run`,async()=>{
 const old={id:'old',session_id:'session',state:'completed'},external={id:'external',session_id:'session',state},posted=[],streams=[];
 const client={baseUrl:'http://127.0.0.1:8765',sessions:async()=>[{id:'session',title:'Shared conversation'}],activeSessions:async()=>({data:state==='running'?{session:{type:'running'}}:{}}),runs:async()=>[old,external],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runId='old';view.runs=[old];view.health={active_session_map:true};let reconciled=0;view.poll=async()=>{reconciled++;};
 try{
  await view.refreshSessions();const observed=posted.findLast(message=>message.type==='runs');assert.ok(observed?.runs.some(run=>run.id===external.id));assert.equal(observed.selected,'old');assert.equal(observed.busy,state==='running');assert.equal(reconciled,1);
  if(state==='running')assert.ok(streams.some(stream=>stream.id===external.id),'An inspected older run must not prevent live observation of the external run');
  await view.refreshSessions();assert.equal(reconciled,1,'An unchanged idle run list must not reload the transcript');
 }finally{view.dispose();}
});

for(const state of ['ready','succeeded','denied','expired'])test(`browser stale session approval cannot rewind an observed ${state} operation`,async()=>{
 const proposal={id:'externally-decided',run_id:'root',workspace_id:'workspace',tool:'replace_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:'{}',result_json:'{}'},posted=[],changed=[];
 const client={sessionPermissions:async session=>({session_id:session,requests:[proposal]})};
 const view=new BrowserController(client,message=>posted.push(message),{workspaceChanged:items=>changed.push(items)});view.session='session';view.runId='root';
 try{
  await view.refreshSessionPermissions();view.publishOperations([{...proposal,state}]);
  assert.equal(view.operations.get(proposal.id).state,state);
  await view.refreshSessionPermissions();assert.equal(view.operations.get(proposal.id).state,state);
  assert.equal(posted.at(-1).operations.find(item=>item.id===proposal.id).state,state);
  assert.equal(changed.length,state==='succeeded'?1:0);
  view.runId='next';view.publishOperations([]);
  assert.equal(view.operations.has(proposal.id),false);
  const other={...proposal,id:'still-pending',run_id:'sibling'};
  client.sessionPermissions=async session=>({session_id:session,requests:[proposal,other]});
  await view.refreshSessionPermissions();
  assert.deepEqual([...view.operations.keys()],[other.id]);
  view.publishOperations([proposal]);
  assert.deepEqual([...view.operations.keys()],[other.id]);
 }finally{view.dispose();}
});
test('browser accepts only a path-bound read-only inspection for an uncertain patch addition',async()=>{
 const id='uncertain-add',plan={action:'add',path:'new.txt',target_workspace_id:'workspace',after_sha256:'b'.repeat(64),after_content:'new\n',create_directories:[]};
 const operation={id,run_id:'run',workspace_id:'workspace',tool:'patch_file',state:'uncertain',expires_unix_ms:0,arguments_json:JSON.stringify(plan),result_json:'{}'};
 const inspection={operation,observed:{path:'new.txt',workspace_id:'workspace',file_id:'',content_sha256:'',size:0},match:'before',same_file:false,observed_unix_ms:Date.now(),quarantine_released:false,action:'add',paths:[{path:'new.txt',exists:false,fingerprint:null}]};
 const posted=[],calls=[],view=new BrowserController({operation:async()=>operation,inspectEdit:async value=>{calls.push(value);return inspection;}},value=>posted.push(value));view.runId='run';view.runs=[{id:'run',state:'failed'}];view.operations.set(id,operation);
 try{await view.handle({type:'inspect-edit',id});assert.deepEqual(calls,[id]);assert.deepEqual(posted.at(-1),{type:'edit-inspection',id,inspection});}
 finally{view.dispose();}
});
test('browser starts a native restore run only for a fresh successful file operation',async()=>{
 const id='saved-edit',saved={workspace_id:'workspace',folder_id:'folder',workspace_revision:2,target_workspace_id:'folder',path:'src/app.cpp',file_id:'file-1',before_content:'before\n',after_content:'after\n',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)},receipt={path:saved.path,file_id:saved.file_id,after_sha256:saved.after_sha256};
 const operation={id,run_id:'run',workspace_id:'workspace',tool:'replace_file',state:'succeeded',expires_unix_ms:0,arguments_json:JSON.stringify(saved),result_json:JSON.stringify(receipt)},posted=[],calls=[];let current=operation;
 const run={id:'restore-run',session_id:'session',state:'queued',parent_id:'',graph_root:true};const view=new BrowserController({operation:async()=>current,restoreOperation:async(...args)=>{calls.push(args);return run;}},message=>posted.push(message));view.session='session';view.runId='run';view.runs=[{id:'run',state:'completed'}];view.operations.set(id,operation);
 try{current={...operation,result_json:JSON.stringify({...receipt,after_sha256:'c'.repeat(64)})};await view.handle({type:'restore-operation',id});assert.equal(posted.at(-1).type,'error');assert.match(posted.at(-1).text,/Operation changed/);assert.deepEqual(calls,[]);
  current=operation;await view.handle({type:'restore-operation',id});assert.deepEqual(calls,[[id,'session']]);assert.equal(view.runId,'restore-run');assert.ok(posted.some(message=>message.type==='status'&&message.text.includes('Restore started')));
 }finally{view.dispose();}
});
test('browser conversation permission manager lists scoped grants and revokes only the observed revision',async()=>{
 const calls=[],posted=[],grant={id:'grant_a',workspace_id:'workspace',action:'read_file',resource:'src/main.cpp',policy_binding:'policy',created_unix_ms:1234};let snapshot={session_id:'session-a',revision:4,grants:[grant]};
 const client={sessionPermissionGrants:async session=>{calls.push(['list',session]);return snapshot;},revokeSessionPermissionGrant:async(session,id,revision)=>{calls.push(['revoke',session,id,revision]);snapshot={session_id:session,revision:revision+1,grants:[]};return snapshot;}};const view=new BrowserController(client,message=>posted.push(message));view.session='session-a';
 try{await view.handle({type:'permission-grants-load',session:'session-a'});assert.equal(posted.at(-1).type,'permission-grants');assert.deepEqual(JSON.parse(JSON.stringify(posted.at(-1).snapshot)),{...snapshot,revision:4,grants:[grant]});await view.handle({type:'permission-grant-revoke',session:'session-a',id:'grant_a',revision:4});assert.deepEqual(calls,[['list','session-a'],['list','session-a'],['revoke','session-a','grant_a',4]]);assert.equal(posted.at(-1).snapshot.revision,5);assert.deepEqual(posted.at(-1).snapshot.grants,[]);
 }finally{view.dispose();}
});
test('browser retrieves bounded saved process output pages only for an observed completed command',async()=>{
 const id='process-op',run='run-root',artifact={operation_id:id,stdout_bytes:70000,stderr_bytes:3,state:'complete'},operation={id,run_id:run,workspace_id:'workspace',tool:'run_process',state:'succeeded',arguments_json:'{}',expires_unix_ms:0,result_json:JSON.stringify({output_artifact:artifact})},page={operation_id:id,run_id:run,state:'complete',channel:'stdout',encoding:'hex',data:'f09f',offset:0,total_bytes:70000,next_offset:2,complete:true},calls=[],posted=[];
 const client={operation:async()=>operation,processOutput:async(...args)=>{calls.push(args);return page;}};const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runId=run;view.runs=[{id:run,state:'completed'}];view.operations.set(id,operation);
 try{await view.handle({type:'process-output',id,channel:'stdout',after:0});assert.deepEqual(calls,[[id,'stdout',0,65536]]);assert.equal(posted.at(-1).type,'process-output-page');assert.deepEqual(posted.at(-1).page,page);
  for(const changed of [false,true]){
   client.processOutput=async()=>{
    view.operations.set(id,{...operation,...(changed?{result_json:'{}'}:{})});
    return page;
   };
   const mark=posted.length;
   await view.handle({type:'process-output',id,channel:'stdout',after:0});
   assert.equal(posted.length,mark+1);
   assert.equal(posted.at(-1).type,changed?'process-output-error':'process-output-page');
  }
  const before=calls.length;await view.handle({type:'process-output',id:'foreign-op',channel:'stdout',after:0});assert.equal(calls.length,before);assert.equal(posted.at(-1).type,'process-output-error');
 }finally{view.dispose();}
});
for(const state of ['failed','cancelled'])test('browser fetches one older prompt without moving the transcript or dispatching work · '+state,async()=>{
 const turn={session_id:'session',run_id:'failed',first:2,last:2,state};
 const request={...turn,type:'failed-prompt',revision:state==='cancelled',ticket:'lookup'},posts=[],reads=[];
 let release;
 const client={historyPage:async(session,count,before)=>{
   reads.push([session,count,before]);
   if(!before)return {messages:[{id:'msg_100',seq:100}],has_more:true,next_before:'msg_100',
     turn_metrics:[turn,{session_id:'session',run_id:'later',first:8}]};
   if(reads.length===3)await new Promise(done=>release=done);
   return {messages:[{id:'msg_2',seq:2,role:'user',data:{content:'Saved prompt',provider_context:'PRIVATE'}}]};
 }};
 const view=new BrowserController(client,value=>posts.push(value));
 view.session='session';view.runId='failed';const snapshot=await view.historyPager.select('session');
 try{
  await view.handle(request);
  assert.deepEqual(reads[1],['session',6,'msg_8']);
  assert.deepEqual(posts,[{type:'failed-prompt-result',session_id:'session',run_id:'failed',first:2,ticket:'lookup',text:'Saved prompt'}]);
  assert.deepEqual(view.historyPager.snapshot(),snapshot);
  await view.handle({...request,first:3});assert.equal(reads.length,2);assert.equal(posts.at(-1).text,undefined);
  await view.handle({...request,revision:state!=='cancelled'});assert.equal(reads.length,2);assert.equal(posts.at(-1).text,undefined);
  const late=view.handle(request);view.runId='later';release();await late;assert.equal(posts.length,3);
 }finally{view.dispose();}
});
test('browser drops a delayed revision even after returning to the same session and run',async()=>{
 const turn={session_id:'session',run_id:'denied',first:2,last:6,state:'cancelled'};
 const posts=[];let release;
 const client={historyPage:async(session,count,before)=>{
  if(before){
   assert.equal(session,'session');assert.equal(before,'msg_6');
   await new Promise(resolve=>{release=resolve;});
   return {messages:[{id:'msg_2',seq:2,role:'user',data:{content:'Old revision text'}}],has_more:false,next_before:null};
  }
  return session==='session'?{messages:[{id:'msg_90',seq:90,role:'assistant',data:{content:'Newer'}}],
   has_more:true,next_before:'msg_90',turn_metrics:[turn]}:{messages:[],has_more:false,next_before:null};
 }};
 const view=new BrowserController(client,value=>posts.push(value));
 const select=async id=>{
  view.stop();view.session=id;view.runId=id==='session'?'denied':undefined;
  await view.historyPager.select(id);
 };
 try{
  await select('session');
  const pending=view.handle({...turn,type:'failed-prompt',revision:true,ticket:'revision'});
  assert.equal(typeof release,'function');
  await select('other');await select('session');
  release();await pending;
  assert.equal(posts.some(m=>m.type==='failed-prompt-result'),false);
  assert.deepEqual(view.historyPager.snapshot().history.map(m=>m.seq),[90]);
 }finally{release?.();view.dispose();}
});

test('browser older-history command publishes the expanded transcript for scroll-preserving prepend',async()=>{
 const messages=[1,2,3].map(seq=>({id:`msg_${seq}`,seq,role:'user',data:{content:`m${seq}`}})),posted=[],client={historyPage:async(session,limit,before)=>{assert.equal(session,'session');return before?{messages:[messages[0]],has_more:false,next_before:null}:{messages:[messages[1],messages[2]],has_more:true,next_before:'msg_2'};}};
 const view=new BrowserController(client,value=>posted.push(value));view.session='session';await view.historyPager.select('session');try{await view.handle({type:'history-older'});const result=posted.at(-1);assert.equal(result.type,'transcript');assert.equal(result.preserveOlder,true);assert.deepEqual(result.history.map(item=>item.seq),[1,2,3]);assert.equal(result.historyHasMore,false);}finally{view.dispose();}
});
test('browser session client shares the committed parser using cookies without bearer access',async()=>{
 const run={id:'root',session_id:'session',state:'completed',parent_id:'',node_id:'',graph_root:false},event={seq:7,run_id:'root',kind:'model.text',data:{text:'Synthetic cookie stream 雪'}},frame=(type,value,id)=>`${id===undefined?'':'id: '+id+'\n'}event: ${type}\ndata: ${JSON.stringify(value)}\n\n`,requests=[],delivered=[];
 const wire=frame('observation',{run,scope:'run',after:0})+frame('committed',event,7)+frame('end',{reason:'terminal',after:7});
 const client=new BrowserSessionClient('http://127.0.0.1:60405',{fetchImpl:async(url,options)=>{requests.push({url,options});if(url.includes('/stream'))return new Response(wire,{headers:{'Content-Type':'text/event-stream'}});return {ok:true,json:async()=>({status:'ok'})};}});
 await client.health();const result=await client.eventStream('root',{session_id:'session',onEvent:event=>delivered.push(event)});assert.deepEqual(delivered,[event]);assert.equal(result.cursor,7);assert.equal(result.reason,'terminal');assert.equal(requests[1].url,'http://127.0.0.1:60405/v1/runs/root/events/stream?after=0');
 for(const request of requests){assert.equal(request.options.credentials,'same-origin');assert.equal(request.options.redirect,'error');assert.equal(request.options.headers.Authorization,undefined);}assert.equal(requests[1].options.headers.Accept,'text/event-stream');
});
test('browser session client accepts successful no-content native operations',async()=>{const client=new BrowserSessionClient('http://127.0.0.1:60405',{fetchImpl:async()=>new Response(null,{status:204})});assert.deepEqual(await client.request('/v1/vcs/init',{}),{});});
test('browser allows a bounded A2A follow-up request to span native peer discovery and reply',async()=>{
 const timeouts=[],calls=[],client=new BrowserSessionClient('http://127.0.0.1:60405',{requestSignal:timeout=>{timeouts.push(timeout);return undefined;},fetchImpl:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({})};}});await client.followUpA2aTask('a2a-operation',1,'synthetic reply');assert.deepEqual(timeouts,[45000]);assert.ok(calls[0].url.endsWith('/a2a/follow-up'));
});

test('browser cookie stream refuses invalid scope and pre-abort before fetch and reports expired access',async()=>{
 const requests=[],client=new BrowserSessionClient('http://127.0.0.1:60405',{fetchImpl:async(url,options)=>{requests.push({url,options});return {ok:false,status:401,json:async()=>({detail:'Synthetic browser session expired'})};}}),aborted=new AbortController();aborted.abort();
 await assert.rejects(client.eventStream('root',{session_id:'session',signal:aborted.signal,onEvent(){}}));await assert.rejects(client.eventStream('root',{session_id:'session',scope:'other',onEvent(){}}),/Invalid/);assert.equal(requests.length,0);await assert.rejects(client.eventStream('root',{session_id:'session',onEvent(){}}),error=>error.status===401&&/expired/.test(error.message));assert.equal(requests.length,1);assert.equal(requests[0].options.headers.Authorization,undefined);
});

test('browser renders streamed chunks directly and reconciles only durable changes',async()=>{
 const posted=[],streams=[];let snapshots=0,run={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false};const client={baseUrl:'http://127.0.0.1:8765',status:async()=>{snapshots++;return run;},events:async()=>[],operations:async()=>[],history:async()=>[],runs:async()=>[run],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[run];view.health={owned_child_observation:false};
 try{view.watch();await new Promise(resolve=>setImmediate(resolve));assert.equal(streams.length,1);assert.equal(streams[0].id,'root');assert.equal(streams[0].options.scope,'run');await streams[0].options.onObservation({run,scope:'run',after:0});
  const initial=snapshots;for(let seq=1;seq<=8;seq++)await streams[0].options.onEvent({seq,run_id:'root',kind:'model.text',data:{text:'Synthetic streamed browser chunk '+seq}});assert.equal(posted.filter(m=>m.type==='event').length,8);assert.equal(view.cursor,8);
  await new Promise(resolve=>setTimeout(resolve,150));const settled=snapshots;assert.equal(settled,initial,'Text chunks render immediately without fetching and rerendering the full transcript');await new Promise(resolve=>setTimeout(resolve,550));assert.equal(snapshots,settled,'Idle observation must not issue periodic HTTP polls');assert.equal(streams.length,1);
  await streams[0].options.onEvent({seq:9,run_id:'root',kind:'tool.completed',data:{name:'read_file',data:{content:'Synthetic durable tool result'}}});await new Promise(resolve=>setTimeout(resolve,150));assert.ok(snapshots>settled,'Durable tool changes reconcile persisted state');const durable=snapshots;await new Promise(resolve=>setTimeout(resolve,550));assert.equal(snapshots,durable,'A durable change schedules one snapshot, not a polling loop');
  run={...run,state:'completed'};streams[0].resolve({reason:'terminal',cursor:9});for(let i=0;i<20&&posted.findLast(m=>m.type==='status')?.text!=='completed';i++)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(posted.findLast(m=>m.type==='status').text,'completed');assert.equal(view.subscription.pin,undefined);assert.equal(view.timer,undefined);
 }finally{view.dispose();}
});
test('browser coalesces concurrent snapshots and runs one follow-up for intervening durable events',async()=>{
 let release,statusCalls=0,entered;const waiting=new Promise(resolve=>release=resolve),began=new Promise(resolve=>entered=resolve),run={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false};
 const client={status:async()=>{statusCalls++;if(statusCalls===1){entered();await waiting;}return run;},events:async()=>[],operations:async()=>[],history:async()=>[],runs:async()=>[run]};const view=new BrowserController(client,()=>{});view.session='session';view.runId='root';
 try{const first=view.poll();await began;const second=view.poll(),third=view.poll();release();await Promise.all([first,second,third]);assert.equal(statusCalls,4,'One current snapshot and a single coalesced follow-up cover all concurrent requests');}finally{release();view.dispose();}
});
test('browser terminal command snapshot drains its current feed before retiring observation',async()=>{
 const posted=[],streams=[],running={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false};let run=running;
 const client={baseUrl:'http://127.0.0.1:8765',status:async()=>run,events:async()=>[],operations:async()=>[],history:async()=>[],runs:async()=>[run],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[run];view.health={owned_child_observation:false};
 try{view.watch();await new Promise(resolve=>setImmediate(resolve));assert.equal(streams.length,1);run={...run,state:'completed'};await view.poll();view.watch();assert.equal(streams[0].options.signal.aborted,false,'A terminal snapshot must not cancel queued native SSE frames');assert.equal(view.subscription.pin.root,'root');
  await streams[0].options.onEvent({seq:1,run_id:'root',kind:'run.completed',data:{}});assert.equal(view.subscription.cursor,1);assert.equal(posted.filter(message=>message.type==='event'&&message.event.seq===1).length,1);
  streams[0].resolve({reason:'terminal',cursor:1});for(let n=0;n<30&&view.subscription.pin;n++)await new Promise(resolve=>setImmediate(resolve));assert.equal(view.subscription.pin,undefined);assert.equal(posted.findLast(message=>message.type==='status').text,'completed');assert.equal(streams.length,1);
 }finally{view.dispose();}
});

test('browser selection retirement aborts the feed and rejects late events from that conversation',async()=>{
 const posted=[],streams=[],client={baseUrl:'http://127.0.0.1:8765',eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))},view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[{id:'root',state:'running'}];view.health={};
 try{view.watch();await new Promise(resolve=>setImmediate(resolve));view.stop();view.session='next-session';view.runId='next-root';view.runs=[{id:'next-root',state:'running'}];view.watch();await new Promise(resolve=>setImmediate(resolve));assert.equal(streams.length,2);assert.equal(streams[0].options.signal.aborted,true);const count=posted.length;await assert.rejects(streams[0].options.onEvent({seq:1,run_id:'root',kind:'model.text',data:{text:'Retired fixture'}}),/retired/);streams[0].resolve({reason:'terminal',cursor:0});await new Promise(resolve=>setImmediate(resolve));assert.equal(posted.length,count);assert.equal(view.cursor,0);
 }finally{view.dispose();}
});
test('browser event arriving during a snapshot does not render that committed record twice',async()=>{
 const posted=[],streams=[],event={seq:1,run_id:'root',kind:'model.text',data:{text:'Synthetic concurrent fixture'}},run={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false};let release;const held=new Promise(resolve=>release=resolve);let queried=false;const client={baseUrl:'http://127.0.0.1:8765',status:async()=>run,events:async()=>{queried=true;return held;},operations:async()=>[],history:async()=>[],runs:async()=>[run],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[run];view.health={};
 try{view.watch();await new Promise(resolve=>setImmediate(resolve));const snapshot=view.poll();for(let i=0;i<20&&!queried;i++)await new Promise(resolve=>setImmediate(resolve));assert.equal(queried,true);await streams[0].options.onEvent(event);release([event]);await snapshot;assert.equal(posted.filter(m=>m.type==='event'&&m.event.seq===1).length,1);assert.equal(view.cursor,1);
 }finally{release([event]);view.dispose();}
});
test('browser resolves new graph child ownership after an older snapshot finishes',async()=>{
 const run={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:true},child={id:'child',session_id:'session',state:'running',parent_id:'root',node_id:'agent',graph_root:false},record={run,spec:{nodes:[{id:'agent',type:'agent'}]}},posted=[],streams=[];
 let release,reads=0,blocked=false;const held=new Promise(resolve=>release=resolve);
 const client={baseUrl:'http://127.0.0.1:8765',status:async()=>run,graph:async()=>record,graphChildren:async()=>++reads===1?[]:[child],graphEvents:async()=>[],graphChildHistory:async()=>[],sessionInbox:async()=>({items:[]}),operations:async()=>[],history:async()=>{if(reads===1){blocked=true;await held;}return [];},runs:async()=>[run],eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[run];view.health={};
 try{view.watch();await new Promise(resolve=>setImmediate(resolve));const snapshot=view.poll();for(let n=0;n<20&&!blocked;n++)await new Promise(resolve=>setImmediate(resolve));assert.equal(blocked,true);
  const event={seq:2,run_id:'child',kind:'model.text',data:{text:'Synthetic new child'}};const delivery=streams[0].options.onEvent(event);await new Promise(resolve=>setImmediate(resolve));assert.equal(posted.filter(m=>m.type==='graph-event').length,0);release();await Promise.all([snapshot,delivery]);
  assert.equal(reads,2);assert.equal(view.children.get('child').parent_id,'root');assert.deepEqual(posted.filter(m=>m.type==='graph-event').map(m=>[m.event.seq,m.node_id]),[[2,'agent']]);assert.equal(view.subscription.cursor,2);assert.ok(!posted.some(m=>m.type==='error'));
 }finally{release();view.dispose();}
});

for(const phase of ['initial','terminal'])test('browser graph '+phase+' snapshot reads committed events before child ownership',async()=>{
 const root={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:true},child={id:'child',session_id:'session',state:'completed',parent_id:'root',node_id:'tool',graph_root:false},event={seq:3,run_id:'child',kind:'run.completed',data:{}},posted=[],reads=[];let born=false,eventReads=0,statusReads=0;
 const client={status:async()=>{statusReads++;return phase==='terminal'&&statusReads>1?{...root,state:'completed'}:root;},graphEvents:async()=>{reads.push('events');eventReads++;if(phase==='initial'||eventReads===2){born=true;return [event];}return [];},graph:async()=>{reads.push('root');return {run:born&&phase==='terminal'?{...root,state:'completed'}:root,spec:{nodes:[{id:'tool',type:'tool'}]}};},graphChildren:async()=>{reads.push('children');return born?[child]:[];},sessionInbox:async()=>({items:[]}),operations:async()=>[],history:async()=>[],runs:async()=>[root]};
 const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[root];
 try{await view.poll();assert.ok(reads.indexOf('events')<reads.indexOf('children'));assert.equal(view.children.get('child').node_id,'tool');assert.deepEqual(posted.filter(m=>m.type==='graph-event').map(m=>[m.event.seq,m.node_id]),[[3,'tool']]);assert.equal(view.cursor,3);assert.ok(!posted.some(m=>m.type==='error'));if(phase==='terminal')assert.equal(posted.findLast(m=>m.type==='status').text,'completed');}finally{view.dispose();}
});
test('browser graph snapshot still rejects an event without owned child metadata',async()=>{
 const root={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:true},posted=[],client={status:async()=>root,graphEvents:async()=>[{seq:3,run_id:'foreign',kind:'run.completed',data:{}}],graph:async()=>({run:root,spec:{nodes:[]}}),graphChildren:async()=>[],operations:async()=>[]};
 const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[root];try{await view.poll();assert.equal(view.cursor,0);assert.ok(posted.some(m=>m.type==='error'&&m.text==='Unowned graph event'));assert.ok(!posted.some(m=>m.type==='graph-event'));}finally{view.dispose();}
});
test('browser forwards actual native file-proposal policy and clears unsupported legacy metadata without writes',async()=>{
 const posted=[];let health={agent_execution:false,file_edit_proposals:false};const client={health:async()=>health,graphs:async()=>({graphs:[]})},view=new BrowserController(client,m=>posted.push(m));try{await view.refreshCapabilities();assert.equal(posted.findLast(m=>m.type==='capabilities').fileEditProposals,false);health={agent_execution:false,file_edit_proposals:true};await view.refreshCapabilities();assert.equal(posted.findLast(m=>m.type==='capabilities').fileEditProposals,true);health={agent_execution:false};await view.refreshCapabilities();assert.equal(posted.findLast(m=>m.type==='capabilities').fileEditProposals,undefined);assert.ok(!posted.some(m=>m.type==='user'||m.type==='operations'));}finally{view.dispose();}
});
test('browser user skill commands use the selected session and stop publishing after disposal',async()=>{
 const workspace_id='windows-local-file-v1:synthetic-browser',authority_id='a'.repeat(32),calls=[],posted=[];let selection={session_id:'session',workspace_id,authority_id,ids:[],manual_ids:[],revision:0,editable:true};
 const client={health:async()=>({agent_execution:false,skill_controls:true}),graphs:async()=>({graphs:[]}),sessions:async()=>[{id:'session',title:'Synthetic skill view'}],history:async()=>[],runs:async()=>[],sessionInbox:async()=>({items:[]}),skills:async()=>({workspace_id,authority_id,skills:[{id:'manual',name:'User guide',path:'.agents/skills/manual.md',model_invocable:false}]}),sessionSkills:async()=>selection,replaceSessionSkills:async(session,ids,observed)=>{calls.push({session,ids,observed});selection={...selection,ids,manual_ids:ids,revision:observed.revision+1};return selection;}};
 const view=new BrowserController(client,m=>posted.push(m));try{await view.initialize({session:'session'});assert.equal(posted.findLast(m=>m.type==='skills').selection.revision,0);await view.handle({type:'skills-change',session:'session',revision:0,ids:['manual']});assert.equal(calls.length,1);assert.equal(calls[0].session,'session');assert.deepEqual(posted.findLast(m=>m.type==='skills').selection.manual_ids,['manual']);view.runs=[{id:'run',state:'paused'}];await view.handle({type:'skills-change',session:'session',revision:1,ids:[]});assert.equal(calls.length,1);assert.equal(posted.at(-1).type,'skills-error');const length=posted.length;view.dispose();await view.readSkills();assert.equal(posted.length,length,'Disposed views cannot emit a skill clear or late receipt');}finally{view.dispose();}
});

test('conversation selection recovers the new provider catalogue after its native selection acknowledgement is retired',async()=>{
 let state={revision:4,active:'first',profiles:[{id:'first',provider:'openai',route_id:'openai.responses',model:'first-current',revision:1},{id:'next',provider:'anthropic',route_id:'anthropic.messages',model:'next-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]};
 let release;const acknowledgement=new Promise(resolve=>release=resolve),calls=[],posted=[];
 const client={providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models:[{id:state.active+'-current'},{id:state.active+'-alternate'}]};},selectProviderProfile:async(...args)=>{calls.push(['select',...args]);state={...state,revision:5,active:args[0]};return acknowledgement;},saveProviderProfile:async()=>{throw new Error('No automatic model write permitted');},health:async()=>({agent_execution:true}),models:async()=>({models:[{id:state.active+'-current'}],default_model:state.active+'-current'}),graphs:async()=>({graphs:[]}),sessions:async()=>[{id:'older'}],history:async()=>[{role:'assistant',data:{content:'Retained synthetic history'}}],runs:async()=>[]};
 const view=new BrowserController(client,value=>posted.push(value));
 try{await view.discover();const selection=view.handle({type:'select-provider',id:'next'});for(let n=0;n<50&&!calls.some(c=>c[0]==='select');n++)await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.filter(c=>c[0]==='select').length,1);
  const conversation=view.handle({type:'select',id:'older'});release(state);await Promise.all([selection,conversation]);
  assert.deepEqual(calls,[['discover','first','openai.responses',undefined,4],['select','next',4],['discover','next','anthropic.messages',undefined,5]]);
  assert.equal(view.model,'next-current');assert.equal(view.session,'older');assert.equal(posted.findLast(m=>m.type==='history').history[0].data.content,'Retained synthetic history');assert.deepEqual(posted.findLast(m=>m.type==='model-list').models,[{id:'next-current'},{id:'next-alternate'}]);assert.equal(posted.findLast(m=>m.type==='provider-profiles').active,'next');
 }finally{view.dispose();}
});

test('a second conversation/profile observation rejects the retired recovery catalogue and publishes only its current native binding',async()=>{
 const profiles=['first','next','last'].map(id=>({id,provider:'openai',route_id:'openai.responses',model:id+'-current',revision:1}));let state={revision:4,active:'first',profiles,routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 let release;const pending=new Promise(resolve=>release=resolve),calls=[],posted=[];
 const client={providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(args);return args[0]==='next'?pending:{models:[{id:args[0]+'-current'},{id:args[0]+'-alternate'}]};},health:async()=>({agent_execution:true}),models:async()=>({models:[{id:state.active+'-current'}],default_model:state.active+'-current'}),graphs:async()=>({graphs:[]}),sessions:async()=>[{id:'older'},{id:'latest'}],history:async id=>[{role:'assistant',data:{content:'Synthetic history for '+id}}],runs:async()=>[]};
 const view=new BrowserController(client,value=>posted.push(value));
 try{await view.discover();state={...state,revision:5,active:'next'};const older=view.handle({type:'select',id:'older'});for(let n=0;n<50&&!calls.some(c=>c[0]==='next');n++)await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.filter(c=>c[0]==='next').length,1);
  state={...state,revision:6,active:'last'};const latest=view.handle({type:'select',id:'latest'});release({models:[{id:'retired-next-only'}]});await Promise.all([older,latest]);
  assert.deepEqual(calls,[['first','openai.responses',undefined,4],['next','openai.responses',undefined,5],['last','openai.responses',undefined,6]]);assert.equal(view.session,'latest');assert.equal(view.model,'last-current');assert.ok(!posted.some(m=>m.type==='model-list'&&m.models.some(x=>x.id==='retired-next-only')));assert.deepEqual(posted.findLast(m=>m.type==='model-list').models,[{id:'last-current'},{id:'last-alternate'}]);assert.equal(posted.findLast(m=>m.type==='history').history[0].data.content,'Synthetic history for latest');
 }finally{view.dispose();}
});

test('browser imported key-only profiles guide the footer selection without a new-key error or provider calls',async()=>{
 const state={revision:1,active:'',profiles:[{id:'saved-openai',provider:'openai',route_id:'openai.responses',model:'',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]},calls=[],posted=[];
 const view=new BrowserController({providerProfiles:async()=>state,discoverProfileModels:async()=>{calls.push('discover');},selectProviderProfile:async()=>{calls.push('select');},saveProviderProfile:async()=>{calls.push('save');},providerConfiguration:async()=>{calls.push('legacy');}},value=>posted.push(value));
 try{await view.discover();assert.deepEqual(calls,[]);assert.equal(view.profileController.state.active,'');assert.ok(!posted.some(value=>value.type==='error'));assert.match(posted.findLast(value=>value.type==='status').text,/Choose a saved provider below/);assert.match(posted.findLast(value=>value.type==='settings-state').text,/saved key will be used/);assert.equal(view.profileController.draft,undefined);}finally{view.dispose();}
});

test('browser provider discovery leaves the selected run status intact for setup, success and failure',async()=>{
 for(const outcome of ['empty','success','failure']){
  const posted=[{type:'status',text:'completed'}],state={revision:outcome==='empty'?0:1,active:outcome==='empty'?'':'saved',profiles:outcome==='empty'?[]:[{id:'saved',provider:'openai',route_id:'openai.responses',model:'fixture-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
  const view=new BrowserController({providerProfiles:async()=>state,discoverProfileModels:async()=>{if(outcome==='failure')throw Object.assign(new Error('Fixture rejected credential'),{status:401});return {models:[{id:'fixture-model'}]};}},value=>posted.push(value));view.runId='completed-run';
  try{if(outcome==='failure')await assert.rejects(view.discover(),/Fixture rejected credential/);else await view.discover();assert.equal(posted.findLast(value=>value.type==='status').text,'completed',outcome);assert.match(posted.findLast(value=>value.type==='settings-state').text,outcome==='empty'?/Open Settings/:outcome==='success'?/Fetched 1/:/Fixture rejected credential/);}
  finally{view.dispose();}
 }
});

test('browser initializes saved provider profiles before any session is selected',async()=>{
 const profiles=['claude','gemini','deepseek','openai'].map((id,index)=>({id,provider:['anthropic','gemini','deepseek','openai'][index],route_id:['anthropic.messages','gemini.generate-content','deepseek.chat-completions','openai.responses'][index],model:'',revision:1}));
 const state={revision:1,active:'',profiles,routes:profiles.map(profile=>({id:profile.route_id,provider:profile.provider,wire:'responses',discovery:true}))},posted=[],discoveries=[];
 const client={health:async()=>({agent_execution:false,provider_profile_admission:true}),models:async()=>({models:[]}),graphs:async()=>({graphs:[]}),sessions:async()=>[],providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{discoveries.push(args);return {models:[]};}};
 const view=new BrowserController(client,value=>posted.push(value));
 try{await view.initialize();assert.deepEqual(posted.findLast(value=>value.type==='provider-profiles').profiles.map(profile=>profile.id),['claude','gemini','deepseek','openai']);assert.equal(posted.findLast(value=>value.type==='provider-profiles').active,'');assert.equal(discoveries.length,0);assert.equal(view.profileController.state.revision,1);}
 finally{view.dispose();}
});
test('browser startup discovers the active saved profile catalogue without delaying workspace readiness',async()=>{
 const state={revision:7,active:'openai',profiles:[{id:'openai',provider:'openai',route_id:'openai.responses',model:'gpt-5.6-luna',revision:2}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]},posted=[],discoveries=[];let release;
 const pending=new Promise(resolve=>release=resolve),client={health:async()=>({agent_execution:true,provider_profile_admission:true}),models:async()=>({default_model:'gpt-5.6-luna',models:[{id:'gpt-5.6-luna'}]}),graphs:async()=>({graphs:[]}),sessions:async()=>[],providerProfiles:async()=>state,discoverProfileModels:(...args)=>{discoveries.push(args);return pending;}};
 const view=new BrowserController(client,value=>posted.push(value));
 try{await view.initialize();assert.deepEqual(discoveries,[['openai','openai.responses',undefined,7]]);assert.ok(posted.some(value=>value.type==='status'&&value.text==='Ready'));release({models:[{id:'gpt-5.6-luna'},{id:'gpt-5.6-sol'},{id:'gpt-5.6-terra'}]});for(let n=0;n<20&&!posted.some(value=>value.type==='model-list'&&value.models.length===3);n++)await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(posted.findLast(value=>value.type==='model-list').models.map(model=>model.id),['gpt-5.6-luna','gpt-5.6-sol','gpt-5.6-terra']);assert.match(posted.findLast(value=>value.type==='settings-state').text,/Fetched 3 openai models using this profile's saved key/);}
 finally{view.dispose();release({models:[]});}
});

test('browser saved catalogue remains usable after settings close, new conversation and selection without automatic profile writes',async()=>{
 let state={revision:4,active:'saved',profiles:[{id:'saved',provider:'openai',route_id:'openai.responses',model:'current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};const writes=[],discoveries=[],posted=[],models=Array.from({length:135},(_,n)=>({id:'discovered-'+n}));
 const client={providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{discoveries.push(args);return {models};},saveProviderProfile:async(...args)=>{writes.push(args);state={...state,revision:state.revision+1,profiles:[{...state.profiles[0],revision:state.profiles[0].revision+1,model:args[2]}]};return state;},health:async()=>({agent_execution:true}),models:async()=>({models:[{id:state.profiles[0].model}],default_model:state.profiles[0].model}),graphs:async()=>({graphs:[]}),createSession:async()=>({id:'new-session'}),sessions:async()=>[{id:'new-session'},{id:'older-session'}],history:async()=>[],runs:async()=>[]};
 const view=new BrowserController(client,value=>posted.push(value));
 try{await view.discover();await view.handle({type:'discardProviderKey'});assert.equal(posted.findLast(m=>m.type==='model-list').models.length,135);await view.handle({type:'new'});await view.handle({type:'select',id:'older-session'});assert.equal(writes.length,0);assert.equal(discoveries.length,1);await view.handle({type:'model',id:'discovered-134'});assert.deepEqual(writes,[['saved','openai.responses','discovered-134',undefined,4,true]]);assert.equal(posted.findLast(m=>m.type==='model-list').models.length,135);
  state={...state,revision:6,profiles:[{...state.profiles[0],revision:3,model:'external'}]};await view.handle({type:'model',id:'discovered-133'});assert.equal(writes.length,1);assert.equal(view.model,'external');assert.equal(view.profileController.savedCatalogue,undefined);assert.match(posted.at(-1).text,/settings changed/);
 }finally{view.dispose();}
});

test('Settings preview, blocked save and discard leave the active conversation catalogue intact',async()=>{
 const routes=['one','two'].map(id=>({id,provider:id,wire:'chat-completions',discovery:true}));
 let state={revision:2,active:'one',profiles:routes.map(({id})=>({id,provider:id,route_id:id,model:id+'-default',revision:1})),routes};
 const posted=[],writes=[];
 let blocked=true,seen={session_id:'chat',revision:4,editable:true,selected:{provider_profile_id:'one',provider_route_id:'one',model_id:'one-alt'}};
 const client={
  providerProfiles:async()=>state,health:async()=>({agent_execution:true,session_model_selection:true,provider_profile_admission:true}),
  models:async()=>({models:[{id:state.active+'-default'}],default_model:state.active+'-default'}),graphs:async()=>({graphs:[]}),
  discoverProfileModels:async id=>({models:[{id:id+'-default'},{id:id+'-alt'}]}),
  saveProviderProfile:async(id,route,model,key,revision)=>{
   writes.push([id,model,revision]);assert.equal(key,undefined);
   if(blocked)throw Object.assign(Error('Wait for active runs before changing provider profiles'),{status:409});
   state={...state,active:id,revision:revision+1,profiles:state.profiles.map(p=>p.id===id?{...p,model,revision:p.revision+1}:p)};
   return state;
  },
  sessionModel:async()=>seen,
  replaceSessionModel:async(session,model,binding,observed)=>{
   assert.equal(observed.editable,true);assert.equal(binding.provider_profile_id,state.active);
   writes.push([session,model,binding.expected_provider_revision]);
   return seen={...observed,revision:observed.revision+1,selected:{model_id:model,provider_profile_id:state.active,provider_route_id:state.active}};
  }
 };
 const view=new BrowserController(client,m=>posted.push(m));
 const latest=type=>posted.findLast(m=>m.type===type);
 const fetch=()=>view.handle({type:'saveProviderKey',key:'',profile:'two',route:'two',preview:true});
 const save=ticket=>view.handle({type:'model',id:'two-alt',settingsTicket:ticket});
 try{
  await view.refreshCapabilities();view.session='chat';view.sessionModel={...seen,editable:false};await view.discover();
  await fetch();
  assert.deepEqual(latest('settings-state').preview.ids,['two-default','two-alt']);
  assert.equal(latest('model-list').model,'one-alt');
  await save(1);
  assert.equal(latest('settings-model-result').reason,'busy');
  assert.equal(view.profileController.draft.id,'two');
  assert.equal(latest('model-list').model,'one-alt');
  assert.deepEqual(latest('model-list').models.map(m=>m.id),['one-default','one-alt']);
  await view.handle({type:'discardProviderKey'});
  assert.equal(view.profileController.choice().id,'one');assert.equal(view.model,'one-alt');
  await fetch();await save(2);blocked=false;await save(3);
  assert.equal(latest('settings-model-result').saved,true);
  assert.equal(view.model,'two-alt');assert.equal(seen.selected.provider_profile_id,'two');
  assert.equal(latest('model-list').model,'two-alt');
  assert.deepEqual(writes,[['two','two-alt',2],['two','two-alt',2],['two','two-alt',2],['chat','two-alt',3]]);
  await view.handle({type:'model',id:'two-default',profile:'one',route:'one',revision:1});
  assert.equal(writes.length,4);
  await view.handle({type:'model',id:'two-default',profile:'two',route:'two',revision:2});
  assert.deepEqual(writes.slice(4),[['chat','two-default',3]]);
 }finally{view.dispose();}
});

test('saved account model choice is session-only and cannot follow a session switch',async()=>{
 for(const switchSession of [false,true]){
  const writes=[],observed={session_id:'first',revision:1,editable:true,selected:null};
  const client={sessionModel:async()=>observed,replaceSessionModel:async(session,model)=>{
   writes.push(session);return {...observed,revision:2,selected:{model_id:model,provider_profile_id:'active',provider_route_id:'route'}};
  }};
  const view=new BrowserController(client,()=>{});view.session='first';view.health={session_model_selection:true};
  view.model='original';view.sessionModel=observed;
  view.profileController={sessionChoice:()=>true,models:()=>true,save:()=>{writes.push('global');},
   admission:async()=>{if(switchSession)view.session='second';return {provider_profile_id:'active',expected_provider_revision:2};},
   invalidate(){},dispose(){}};
  try{
   const result=view.command({type:'model',id:'alternate'});
   if(switchSession)await assert.rejects(result,/selection unavailable/);else await result;
   assert.deepEqual(writes,switchSession?[]:['first']);
   assert.equal(view.model,switchSession?'original':'alternate');
  }finally{view.dispose();}
 }
});

test('browser saves a selected model to the active conversation with provider and revision binding',async()=>{
 const writes=[],posted=[],observed={session_id:'session',revision:3,editable:true,selected:{model_id:'old-model',provider_profile_id:'saved-profile',provider_route_id:'openai.responses'}};
 const client={sessionModel:async id=>{assert.equal(id,'session');return observed;},replaceSessionModel:async(...args)=>{writes.push(args);return {...observed,revision:4,selected:{model_id:'new-model',provider_profile_id:'saved-profile',provider_route_id:'openai.responses'}};}};
 const view=new BrowserController(client,value=>posted.push(value));view.session='session';view.health={session_model_selection:true};view.models={models:[{id:'new-model'}]};view.sessionModel=observed;
 view.profileController={save:async()=>undefined,admission:async()=>({provider_profile_id:'saved-profile',expected_provider_revision:9}),invalidate(){},dispose(){}};
 try{await view.handle({type:'model',id:'new-model'});assert.deepEqual(writes,[['session','new-model',{provider_profile_id:'saved-profile',expected_provider_revision:9},observed]]);assert.equal(view.sessionModel.revision,4);assert.equal(view.model,'new-model');}
 finally{view.dispose();}
});

test('browser footer provider command uses native profile CAS and saved-key discovery, with no automatic model enrollment',async()=>{
 let state={revision:4,active:'first',profiles:[{id:'first',provider:'openai',route_id:'openai.responses',model:'current',revision:1},{id:'claude',provider:'anthropic',route_id:'anthropic.messages',model:'',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]};const calls=[],posted=[];
 const client={providerProfiles:async()=>state,selectProviderProfile:async(...args)=>{calls.push(['select',...args]);state={...state,revision:5,active:args[0]};return state;},discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models:[{id:'fixture-claude'},{id:'fixture-claude-next'}]};},saveProviderProfile:async(...args)=>{calls.push(['save',...args]);state={...state,revision:6,profiles:state.profiles.map(profile=>profile.id===args[0]?{...profile,revision:2,model:args[2]}:profile)};return state;},health:async()=>({agent_execution:!!state.profiles.find(value=>value.id===state.active)?.model}),models:async()=>{const model=state.profiles.find(value=>value.id===state.active).model;return {models:model?[{id:model}]:[],default_model:model};},graphs:async()=>({graphs:[]})};
 const view=new BrowserController(client,value=>posted.push(value));try{await view.discover();calls.length=0;await view.handle({type:'select-provider',id:'claude'});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls,[['select','claude',4],['discover','claude','anthropic.messages',undefined,5]]);assert.equal(view.model,undefined);assert.equal(posted.findLast(value=>value.type==='provider-profiles').active,'claude');assert.equal(posted.findLast(value=>value.type==='model-list').models.length,2);await view.handle({type:'discardProviderKey'});await view.handle({type:'model',id:'fixture-claude'});assert.deepEqual(calls[2],['save','claude','anthropic.messages','fixture-claude',undefined,5,true]);assert.equal(view.model,'fixture-claude');assert.equal(state.profiles[0].model,'current');}finally{view.dispose();}
});
test('browser selection conflict recovers execution and saved models without selecting or admitting again',async()=>{
 let state={revision:1,active:'',profiles:[{id:'saved',provider:'openai',route_id:'openai.responses',model:'saved-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};const posted=[],calls=[];
 const client={providerProfiles:async()=>state,selectProviderProfile:async(...args)=>{calls.push(['select',...args]);state={...state,revision:2,active:'saved'};throw Object.assign(new Error('Selection conflict'),{status:409});},health:async()=>({agent_execution:!!state.active,provider_profile_admission:true}),models:async()=>({models:[{id:'saved-model'}],default_model:'saved-model'}),graphs:async()=>({graphs:[]}),sessions:async()=>[],discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models:[{id:'saved-model'},{id:'another-model'}]};},run:async()=>{calls.push(['run']);},createSession:async()=>{calls.push(['session']);}};
 const view=new BrowserController(client,value=>posted.push(value));try{
  await view.initialize();assert.equal(view.health.agent_execution,false);calls.length=0;
  await view.handle({type:'select-provider',id:'saved'});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(view.health.agent_execution,true);assert.equal(view.model,'saved-model');assert.deepEqual(calls,[['select','saved',1],['discover','saved','openai.responses',undefined,2]]);
  assert.equal(posted.findLast(value=>value.type==='capabilities').execution,true);assert.equal(posted.findLast(value=>value.type==='model-list').models.length,2);assert.ok(posted.some(value=>value.type==='error'&&value.text==='Selection conflict'));
 }finally{view.dispose();}
});

test('browser busy provider rejection preserves the current conversation model',async()=>{
 const state={revision:1,active:'saved',profiles:[{id:'saved',provider:'openai',route_id:'openai.responses',model:'default-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]},posted=[];let healthReads=0,discoveries=0,selections=0;
 const client={providerProfiles:async()=>state,selectProviderProfile:async()=>{selections++;throw Object.assign(new Error('Busy'),{status:409});},health:async()=>{healthReads++;return {agent_execution:true,provider_profile_admission:true};},models:async()=>({models:[{id:'default-model'},{id:'conversation-model'}],default_model:'default-model'}),graphs:async()=>({graphs:[]}),sessions:async()=>[],discoverProfileModels:async()=>{discoveries++;return {models:[{id:'default-model'},{id:'conversation-model'}]};}};
 const view=new BrowserController(client,value=>posted.push(value));try{await view.initialize({model:'conversation-model'});await new Promise(resolve=>setImmediate(resolve));const before=[healthReads,discoveries];await view.handle({type:'select-provider',id:'saved'});assert.equal(view.model,'conversation-model');assert.deepEqual([healthReads,discoveries],before);assert.equal(selections,1);assert.equal(posted.at(-1).text,'Busy');}finally{view.dispose();}
});

test('browser graph resume requires displayed and freshly verified backend eligibility/CAS and never retries conflicts',async()=>{
 const root={run:{id:'graph',session_id:'session',state:'paused',graph_root:true},checkpoint_revision:7,context:{enabled:true,resumable:true,remaining_active_ms:1000}},calls=[],posted=[];
 let fresh=root;const client={graph:async()=>fresh,resumeGraph:async(...args)=>{calls.push(args);return root.run;}};const view=new BrowserController(client,value=>posted.push(value));view.session='session';view.runId='graph';view.graph=root;view.poll=async()=>{};view.watch=()=>{};
 try{await view.handle({type:'graph-resume',root:'graph',revision:7});assert.deepEqual(calls,[['graph',7]]);fresh={...root,checkpoint_revision:8};await view.handle({type:'graph-resume',root:'graph',revision:7});assert.equal(calls.length,1);assert.match(posted.at(-1).text,/changed/);
  client.graph=async()=>{throw Object.assign(new Error('Mixed observation'),{status:409});};await view.handle({type:'graph-resume',root:'graph',revision:7});assert.equal(view.graph,undefined);assert.equal(calls.length,1);assert.ok(posted.some(message=>message.type==='graph-clear'));
 }finally{view.dispose();}
});
test('browser accepts queued Send while optional context refresh is stalled',async()=>{
 let release,reads=0;
 const gate=new Promise(resolve=>{release=resolve;}),posted=[],items=[];
 const client={
  context:async()=>{if(++reads===1)await gate;return {manual:null,head_revision:reads};},
  enqueueSessionInput:async(session_id,content,id)=>{
   const item={session_id,id,content,state:'queued'};items.push(item);return item;
  },sessionInbox:async()=>({items})
 };
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.model='model';view.health={context_controls:true,agent_execution:true,session_inbox_dispatch:true};
 view.runs=[{id:'active',state:'running'}];view.runId='active';
 try{
  const ready=view.handle({type:'ready'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,1);
  const send=view.handle({type:'send',expectedSession:'saved',ticket:'next',prompt:'Review the tests'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(posted.find(m=>m.ticket==='next'&&m.type==='submission-result')?.accepted,true);
  assert.equal(items.length,1);assert.equal(reads,1);
  release();await Promise.all([ready,send]);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,2);assert.equal(posted.filter(m=>m.type==='context').at(-1).record.head_revision,2);
 }finally{release();view.dispose();}
});
test('browser context control uses actual discovery and discards a stale session/model generation before compaction',async()=>{
 const actual={session_id:'session',model_id:'model',enabled:true,automatic:true,head_revision:3,source_watermark:5,manual:null,checkpoint:null},calls=[],posted=[];let pause;
 const client={context:async()=>pause?pause:actual,compactContext:async(...args)=>{calls.push(args);return {id:args[1],state:'pending'};},contextRequest:async(_s,id)=>({id,state:'completed'})};
 const view=new BrowserController(client,value=>posted.push(value));view.health={context_controls:true};view.session='session';view.model='model';
 try{await view.readContext();let resolve;pause=new Promise(yes=>resolve=yes);const action=view.handle({type:'context-compact',session:'session',model:'model',expected_head_revision:3});view.stop();view.session='foreign';resolve(actual);await action;assert.equal(calls.length,0);assert.ok(!posted.some(message=>message.type==='context'&&message.record.session_id==='foreign'));
  view.health={context_controls:false};await view.handle({type:'context-compact',session:'foreign',model:'model',expected_head_revision:3});assert.equal(calls.length,0);
 }finally{view.dispose();}
});
function planController(record,planRead=async()=>record){const posted=[],calls=[];const client={plan:planRead,planInput:async(...args)=>{calls.push(['input',...args]);return {...record.run,state:'running'};},resumePlan:async(...args)=>{calls.push(['resume',...args]);return {...record.run,state:'running'};}};const view=new BrowserController(client,value=>posted.push(value));view.session=record.run.session_id;view.runId=record.run.id;view.health={agent_planning:true};view.planObservation=JSON.parse(JSON.stringify(record));view.poll=async()=>{};view.watch=()=>{};return {view,posted,calls};}
test('browser binds raw human input and explicit final-human resume to actual displayed and freshly observed plan identities',async()=>{
 const record=planFixture(),h=planController(record);try{const raw='{"quantity":1.00000000000000000001,"answer":true}';await h.view.handle(inputMessage(record,raw));assert.deepEqual(h.calls,[['input',record.run.id,record.questions[0].id,raw,2,17]]);assert.ok(h.posted.some(message=>message.type==='plan'));}finally{h.view.dispose();}
 const ready=planFixture({answer:true}),resume=planController(ready);try{await resume.view.handle({type:'plan-resume',root:ready.run.id,plan_id:ready.plan.id,expected_revision:2,expected_state_sequence:18});assert.deepEqual(resume.calls,[['resume',ready.run.id,2,18]]);}finally{resume.view.dispose();}
});
test('browser accepts a nested human answer against that nested plan CAS and resumes after one answered branch',async()=>{
 const record=planFixture();record.nested_plans.push(nestedWaitPlanFixture(record));const h=planController(record);try{const question=record.nested_plans[0].questions[0];await h.view.handle({type:'plan-input',root:record.run.id,plan_id:record.nested_plans[0].plan.id,request:question.id,backend_node_id:question.backend_node_id,definition_revision:question.definition_revision,published_event_seq:question.published_event_seq,input_json:'{"answer":true}',expected_revision:record.nested_plans[0].plan.revision,expected_state_sequence:record.nested_plans[0].plan.state_sequence});assert.deepEqual(h.calls,[['input',record.run.id,question.id,'{"answer":true}',1,8]]);}finally{h.view.dispose();}
 const resumed=planFixture({answer:true});resumed.nested_plans.push(nestedWaitPlanFixture(resumed,{answered:true}));const ready=planController(resumed);try{await ready.view.handle({type:'plan-resume',root:resumed.run.id,plan_id:resumed.plan.id,expected_revision:resumed.plan.revision,expected_state_sequence:resumed.plan.state_sequence});assert.deepEqual(ready.calls,[['resume',resumed.run.id,resumed.plan.revision,resumed.plan.state_sequence]]);}finally{ready.view.dispose();}
});
test('browser rejects stale CAS, changed question identity, duplicate keys, foreign roots and observation conflicts before any controller mutation',async()=>{
 for(const change of [record=>record.plan.state_sequence++,record=>record.questions[0].expires_unix_ms++,record=>record.run.session_id='foreign-session']){
  const original=planFixture(),fresh=JSON.parse(JSON.stringify(original));change(fresh);const h=planController(original,async()=>fresh);try{await h.view.handle(inputMessage(original));assert.equal(h.calls.length,0);assert.ok(h.posted.some(message=>message.type==='error'));}finally{h.view.dispose();}
 }
 const original=planFixture(),h=planController(original);try{await h.view.handle(inputMessage(original,'{"x":1,"\\u0078":2}'));assert.equal(h.calls.length,0);assert.ok(h.posted.some(message=>message.type==='error'));await h.view.handle({...inputMessage(original),root:'foreign-root'});assert.equal(h.calls.length,0);}finally{h.view.dispose();}
 const conflict=planController(original,async()=>{throw Object.assign(new Error('Plan reads conflicted'),{status:409});});try{await conflict.view.handle(inputMessage(original));assert.equal(conflict.calls.length,0);assert.equal(conflict.view.planObservation,undefined);assert.ok(conflict.posted.some(message=>message.type==='plan-clear'));}finally{conflict.view.dispose();}
});
test('browser generation change during a fresh plan check discards response and cannot answer the prior selected owner',async()=>{
 const record=planFixture();let resolve,entered;const started=new Promise(yes=>entered=yes),h=planController(record,()=>{entered();return new Promise(yes=>resolve=yes);});try{const action=h.view.handle(inputMessage(record));await started;h.view.stop();h.view.session='another-session';h.view.runId='another-root';resolve(record);await action;assert.equal(h.calls.length,0);assert.ok(!h.posted.some(message=>message.type==='plan'));}finally{h.view.dispose();}
});
test('browser transient plan GET conflicts discard actions and retry only bounded read observation',async()=>{
 const record=planFixture();let reads=0;const h=planController(record,async()=>{reads++;throw Object.assign(new Error('Changing topology'),{status:409});});try{for(let i=0;i<3;i++)await h.view.readPlan(record.run.id,h.view.generation);assert.equal(reads,3);assert.equal(h.calls.length,0);assert.equal(h.view.planObservation,undefined);assert.equal(h.view.pendingPlanObservation,false);assert.match(h.posted.at(-1).text,/Refresh/);}finally{h.view.dispose();}
});
test('owned observation rejects a same-session status for another root and selection resets cursor backlog',async()=>{
 const posted=[];let trees=0;const client={status:async()=>({id:'foreign-root',session_id:'session',state:'completed',parent_id:'',graph_root:false}),treeEvents:async()=>{trees++;return [];}};
 const view=new BrowserController(client,value=>posted.push(value));view.session='session';view.runId='selected-root';view.health={owned_child_observation:true};view.pendingTreeEvents=true;
 try{await view.poll();assert.equal(trees,0);assert.equal(view.runId,'selected-root');assert.ok(posted.some(value=>value.type==='error'&&value.text.includes('identity changed')));assert.ok(!posted.some(value=>value.type==='owned-children'));view.stop();assert.equal(view.pendingTreeEvents,false);}finally{view.dispose();}
});
test('normal Agent shows native-owned investigations and drains terminal child history without a graph selection',async()=>{
 const parent={id:'parent',session_id:'session',state:'completed',parent_id:'',graph_root:false},child={run:{id:'leaf',session_id:'session',parent_id:'parent',state:'failed',graph_root:false},kind:'delegated_leaf',batch_id:'batch',task_id:'inspect',preset_id:'workspace.inspect',preset_revision:1},posted=[];let reads=0;
 const client={status:async()=>parent,treeEvents:async()=>++reads===1?[]:[{seq:1,run_id:'leaf',kind:'run.failed',data:{reason:'synthetic_fixture_failure'}},{seq:2,run_id:'parent',kind:'run.completed',data:{}}],ownedChildren:async()=>[child],ownedChildHistory:async()=>[{role:'assistant',data:{content:'Synthetic failed leaf fixture',usage:{prompt_tokens:4,completion_tokens:2}}}],operations:async()=>[],history:async()=>[{role:'assistant',data:{content:'Synthetic parent continuation after typed leaf failure',usage:{prompt_tokens:7,completion_tokens:3}}}],runs:async()=>[parent]};
 const view=new BrowserController(client,value=>posted.push(value));view.session='session';view.runId='parent';view.health={owned_child_observation:true};try{await view.poll();assert.equal(view.graphId,undefined);assert.equal(view.graph,undefined);assert.equal(posted.findLast(value=>value.type==='owned-children').children[0].run.state,'failed');assert.ok(posted.some(value=>value.type==='owned-event'&&value.child_id==='leaf'));assert.equal(posted.findLast(value=>value.type==='transcript').history[0].data.usage.prompt_tokens,7);assert.equal(view.cursor,2);assert.equal(posted.findLast(value=>value.type==='status').text,'completed');}finally{view.dispose();}
});
test('browser refreshes a stale provider selection before admitting the next run',async()=>{
 const {ProviderProfileController}=require('../../../extensions/vscode/client.js');const oldState={revision:4,active:'deepseek',profiles:[{id:'deepseek',route_id:'deepseek.chat',provider:'deepseek',model:'deepseek-flash',revision:1}],routes:[{id:'deepseek.chat',provider:'deepseek',wire:'deepseek-chat',discovery:true}]},currentState={revision:5,active:'claude',profiles:[{id:'claude',route_id:'anthropic.messages',provider:'anthropic',model:'claude-haiku-4-5-20251001',revision:2}],routes:[{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]},posted=[],calls=[];let profileReads=0;
 const client={providerProfiles:async()=>{profileReads++;return currentState;},health:async()=>({agent_execution:true,provider_profile_admission:true}),models:async()=>({models:[{id:'deepseek-flash'},{id:'claude-haiku-4-5-20251001'}],default_model:'claude-haiku-4-5-20251001'}),graphs:async()=>({graphs:[]}),run:async(...args)=>{calls.push(args);return{id:'current-profile-run',session_id:'session',state:'running',graph_root:false};},sessions:async()=>[{id:'session',title:'Saved profile refresh'}],runs:async()=>[]};
 const view=new BrowserController(client,value=>posted.push(value));view.health={agent_execution:true,provider_profile_admission:true};view.session='session';view.model='deepseek-flash';view.models={models:[{id:'deepseek-flash'}],default_model:'deepseek-flash'};view.profileController=new ProviderProfileController(client,value=>posted.push(value));view.profileController.state=oldState;view.watch=()=>{};
 try{await view.handle({type:'send',prompt:'Run one build-only check'});assert.ok(profileReads>=1);assert.deepEqual(calls[0],['session','Run one build-only check','claude-haiku-4-5-20251001',{provider_profile_id:'claude',expected_provider_revision:5}]);assert.equal(view.model,'claude-haiku-4-5-20251001');assert.ok(posted.some(value=>value.type==='provider-profiles'&&value.active==='claude'));assert.equal(view.runId,'current-profile-run');}finally{view.dispose();}
});
test('profile conflicts refresh the displayed account and model without replaying the retained task',async()=>{
 const {ProviderProfileController}=require('../../../extensions/vscode/client.js');let state={revision:4,active:'first',profiles:[{id:'first',route_id:'openai.responses',provider:'openai',model:'fixture-first',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};let admissions=0;const posted=[];
 const client={providerProfiles:async()=>state,run:async()=>{admissions++;state={...state,revision:5,active:'second',profiles:[...state.profiles,{id:'second',route_id:'openai.responses',provider:'openai',model:'fixture-second',revision:1}]};throw Object.assign(new Error('Profile changed'),{status:409});},health:async()=>({agent_execution:true,provider_profile_admission:true}),models:async()=>({models:[{id:'fixture-second'}],default_model:'fixture-second'}),graphs:async()=>({graphs:[]})};
 const view=new BrowserController(client,value=>posted.push(value));view.health={agent_execution:true,provider_profile_admission:true};view.session='session';view.model='fixture-first';view.profileController=new ProviderProfileController(client,value=>posted.push(value));
 try{await view.profileController.refresh();await view.handle({type:'send',prompt:'Retained fixture draft'});assert.equal(admissions,1);assert.equal(view.model,'fixture-second');assert.equal(view.runId,undefined);assert.ok(posted.some(value=>value.type==='provider-profiles'&&value.active==='second'));assert.match(posted.at(-1).text,/draft has been kept/);assert.ok(!posted.some(value=>value.type==='user'));}finally{view.dispose();}
});
test('browser sends its known profile revision and retains the prompt when native admission rejects a stale view',async()=>{
 const posted=[],calls=[];const client={run:async(...args)=>{calls.push(args);throw Object.assign(new Error('Provider profile changed before run admission'),{status:409});}};
 const view=new BrowserController(client,value=>posted.push(value));view.health={agent_execution:true,provider_profile_admission:true};view.session='session';view.model='same-model';view.profileController={state:{active:'saved-account',revision:4},refresh:async()=>false,admission:async()=>({provider_profile_id:'saved-account',expected_provider_revision:4}),reconcileAdmission:async()=>false,dispose(){},invalidate(){}};
 try{await view.handle({type:'send',prompt:'Keep this task'});assert.deepEqual(calls[0],['session','Keep this task','same-model',{provider_profile_id:'saved-account',expected_provider_revision:4}]);assert.ok(posted.some(value=>value.type==='error'&&value.text.includes('profile changed')));assert.ok(!posted.some(value=>value.type==='user'));assert.equal(view.runId,undefined);}finally{view.dispose();}
});
test('browser slash command uses the current command catalogue and selected graph run route',async()=>{
 const posted=[],calls=[],run={id:'command-run',session_id:'session',state:'completed',parent_id:'',node_id:'',graph_root:true};
 const client={commands:async()=>({commands:[{id:'review/security',description:'Synthetic command'}]}),runCommand:async(...args)=>{calls.push(args);return run;},sessions:async()=>[{id:'session',title:'Synthetic session'}]};
 const view=new BrowserController(client,value=>posted.push(value));view.health={agent_execution:true};view.session='session';view.model='synthetic-model';view.graphId='review-flow';view.graphs=[{id:'review-flow',revision:3,executable:true}];
 try{await view.handle({type:'send',prompt:'/review/security src/app.cpp'});assert.deepEqual(calls,[['session','review/security','src/app.cpp','synthetic-model',undefined,{id:'review-flow',revision:3,executable:true}]]);assert.equal(view.runId,'command-run');assert.ok(posted.some(value=>value.type==='user'&&value.text==='/review/security src/app.cpp'));}finally{view.dispose();}
});
for(const inDialog of [false,true])test('browser Settings preserves the selected profile route through private discovery and '+(inDialog?'in-dialog':'footer')+' enrollment',async()=>{
 let state={revision:3,active:'openai',profiles:[{id:'openai',provider:'openai',route_id:'openai.responses',model:'fixture-openai',revision:3}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]};const posted=[],calls=[],secret='synthetic-browser-claude-profile-key';
 const client={providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models:[{id:'fixture-claude'}]};},saveProviderProfile:async(...args)=>{calls.push(['save',...args]);state={...state,revision:4,active:args[0],profiles:[...state.profiles,{id:args[0],provider:'anthropic',route_id:args[1],model:args[2],revision:1}]};return state;},health:async()=>({agent_execution:true}),models:async()=>({models:[{id:state.profiles.at(-1).model}],default_model:state.profiles.at(-1).model}),graphs:async()=>({graphs:[]})};
 const view=new BrowserController(client,value=>posted.push(value));try{const message={type:'saveProviderKey',key:secret,profile:'',route:'anthropic.messages',preview:inDialog};await view.handle(message);assert.ok(!Object.hasOwn(message,'key'));assert.equal(calls[0][2],'anthropic.messages');assert.equal(calls.length,1);await view.handle({type:'model',id:'fixture-claude',...(inDialog?{settingsTicket:7}:{})});if(inDialog)assert.deepEqual(posted.find(m=>m.type==='settings-model-result'),{type:'settings-model-result',settingsTicket:7,saved:true});assert.equal(calls[1][2],'anthropic.messages');assert.equal(calls[1][4],secret);assert.equal(view.model,'fixture-claude');assert.ok(!JSON.stringify(posted).includes(secret));assert.equal(state.profiles[0].model,'fixture-openai');}finally{view.dispose();}
});
test('rename sends the displayed expected title only for the selected supported conversation and retains conflicts',async()=>{
 const posted=[],calls=[];let conflict=false;
 const client={renameSession:async(...args)=>{calls.push(args);if(conflict)throw Object.assign(new Error('Conflict'),{status:409});},sessions:async()=>[{id:'selected',title:'Renamed fixture'}]};
 const view=new BrowserController(client,message=>posted.push(message));view.health={session_rename:true};view.session='selected';
 await view.handle({type:'rename-session',id:'foreign',title:'New',expected_title:'Old'});assert.equal(calls.length,0);
 await view.handle({type:'rename-session',id:'selected',title:'New',expected_title:'Displayed original'});assert.deepEqual(calls[0],['selected','New','Displayed original']);assert.ok(posted.some(message=>message.type==='sessions'));assert.equal(posted.at(-1).success,true);
 conflict=true;await view.handle({type:'rename-session',id:'selected',title:'Draft',expected_title:'Stale'});assert.equal(posted.at(-1).success,false);assert.match(posted.at(-1).text,/title changed/);
 view.health={};await view.handle({type:'rename-session',id:'selected',title:'New',expected_title:'Old'});assert.equal(calls.length,2);view.dispose();
});
test('session catalogue marks active runs from the native status map and rejects malformed status data',async()=>{
 const posted=[],client={sessions:async()=>[{id:'busy',title:'Working'}, {id:'idle',title:'Ready'}],activeSessions:async()=>({data:{busy:{type:'running'}}})};const view=new BrowserController(client,value=>posted.push(value));view.health={active_session_map:true};
 try{await view.refreshSessions();assert.deepEqual(posted.at(-1),{type:'sessions',sessions:[{id:'busy',title:'Working',active:true},{id:'idle',title:'Ready',active:false}],selected:undefined});client.activeSessions=async()=>({data:{busy:{type:'completed'}}});await assert.rejects(view.refreshSessions(),/Invalid active session map/);}finally{view.dispose();}
});
test('browser fork uses the selected saved message boundary and refuses foreign or busy sources',async()=>{
 const posted=[],calls=[],client={forkSession:async(...args)=>{calls.push(args);return{id:'forked',title:'Source (fork #1)',parent_id:'source',fork:{session_id:'source',boundary_type:'before',message_id:'msg_7'}};}};
 const view=new BrowserController(client,value=>posted.push(value));view.health={session_fork:true};view.session='source';view.select=async id=>{view.stop();view.session=id;};
 await view.handle({type:'fork-session',id:'foreign',before:'msg_7'});assert.equal(calls.length,0);assert.equal(posted.at(-1).success,false);
 await view.handle({type:'fork-session',id:'source',before:'bad'});assert.equal(calls.length,0);
 await view.handle({type:'fork-session',id:'source',before:'msg_7'});assert.deepEqual(calls,[['source','msg_7']]);assert.equal(view.session,'forked');assert.deepEqual(posted.at(-1),{type:'fork-result',id:'source',before:'msg_7',success:true,session_id:'forked'});
 view.session='source';view.runs=[{id:'active',state:'running'}];await view.handle({type:'fork-session',id:'source',before:'msg_7'});assert.equal(calls.length,1);assert.match(posted.at(-1).text,/finish/i);view.dispose();
});
test('Responses saved-key discovery and model selection preserve backend-reported wire',async()=>{
 const posted=[],setup={provider:'openai',wire:'responses',endpoint:'https://api.openai.com/v1/responses',revision:3,configured:true,model:'gpt-5.6-sol'};let discovered=0,configured=0;
 const client={providerConfiguration:async()=>setup,discoverProviderModels:async(key,revision)=>{assert.equal(key,undefined);assert.equal(revision,3);discovered++;return {models:[{id:'gpt-5.6-sol'}]};},configureProvider:async(id,key,revision)=>{assert.equal(id,'gpt-5.6-sol');assert.equal(key,undefined);assert.equal(revision,3);configured++;return {...setup,revision:4};},health:async()=>({agent_execution:true}),models:async()=>({default_model:'gpt-5.6-sol',models:[{id:'gpt-5.6-sol'}]})};
 const view=new BrowserController(client,message=>posted.push(message));await view.discover();await view.handle({type:'model',id:'gpt-5.6-sol'});assert.equal(discovered,1);assert.equal(configured,1);assert.equal(view.selection.revision,4);assert.ok(posted.some(message=>message.type==='provider-wire'&&message.wire==='responses'));view.dispose();
});
test('restoring the native view does not wait for provider catalogue discovery',async()=>{
 let release,discovery=0;const pending=new Promise(resolve=>release=resolve),posted=[],client={health:async()=>({agent_execution:true}),models:async()=>({default_model:'fixture-default',models:[{id:'fixture-default'}]}),graphs:async()=>({graphs:[]}),sessions:async()=>[],providerConfiguration:async()=>({provider:'openai',endpoint:'https://api.openai.com/v1/chat/completions',revision:1,configured:true,model:'fixture-default'}),discoverProviderModels:()=>{discovery++;return pending;}};
 const view=new BrowserController(client,value=>posted.push(value));let deadline;try{const restored=await Promise.race([view.initialize().then(()=>true),new Promise(resolve=>deadline=setTimeout(()=>resolve(false),250))]);assert.equal(restored,true,'Slow provider discovery must not block native session restoration');await new Promise(resolve=>setImmediate(resolve));assert.equal(discovery,1);assert.equal(posted.find(m=>m.type==='capabilities').model,'fixture-default');assert.ok(posted.some(m=>m.type==='status'&&m.text==='Ready'));const count=posted.length;view.dispose();release({models:[{id:'fixture-discovered'}]});await new Promise(resolve=>setImmediate(resolve));assert.equal(posted.length,count,'Late discovery must not publish into a disposed view');}finally{clearTimeout(deadline);view.dispose();release({models:[]});}
});
test('new runs attach the browser stream before the session refresh completes',async()=>{
 let releaseSessions,stream;const sessions=new Promise(resolve=>releaseSessions=resolve),run={id:'new-run',session_id:'session',parent_id:'',node_id:'',graph_root:false,state:'running'},posted=[];
 const client={run:async(...args)=>{assert.deepEqual(args,['session','Show the first token','fixture-model',undefined]);return run;},sessions:()=>sessions};
 const view=new BrowserController(client,value=>posted.push(value),{subscriptionFactory:options=>({watch:binding=>{stream={options,binding};},stop(){}})});view.session='session';view.model='fixture-model';view.health={agent_execution:true};
 try{await view.handle({type:'send',prompt:'Show the first token'});assert.equal(stream.binding.root,'new-run');assert.equal(view.busy(),true);assert.ok(posted.some(value=>value.type==='user'&&value.text==='Show the first token'));assert.ok(posted.some(value=>value.type==='runs'&&value.busy));releaseSessions([{id:'session'}]);await new Promise(resolve=>setImmediate(resolve));assert.ok(posted.some(value=>value.type==='sessions'));}
 finally{view.dispose();releaseSessions([{id:'session'}]);}
});
test('browser observation starts its reconciliation snapshot without blocking streamed events',async()=>{
 let releaseStatus,options;const status=new Promise(resolve=>releaseStatus=resolve),run={id:'run',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false},view=new BrowserController({status:()=>status},()=>{}, {subscriptionFactory:value=>{options=value;return{watch(){},stop(){}};}});view.session='session';view.runId='run';view.runs=[run];
 try{view.watch();assert.equal(options.onObservation({run,scope:'run',after:0},{generation:view.generation}),undefined);}
 finally{view.dispose();releaseStatus(run);}
});
test('stream health recovers a completed run via session refresh while the stream remains busy',async()=>{
 const {EventStreamSubscription}=require('../../../extensions/vscode/client');
 const posted=[],tasks=[],reads=[];
 const run={id:'run',session_id:'session',state:'completed',graph_root:false};
 const client={baseUrl:'http://127.0.0.1:8765',sessions:async()=>[{id:'session'}],
  eventStream:async()=>{throw Object.assign(Error('PRIVATE'),{status:503});},
  status:async()=>run,runs:async()=>[run],history:async()=>[],operations:async()=>[],
  events:async(id,cursor)=>{reads.push([id,cursor]);return cursor===8?[{seq:9,run_id:id,kind:'run.completed',data:{}}]:[];}};
 const view=new BrowserController(client,m=>posted.push(m),{subscriptionFactory:options=>new EventStreamSubscription({
  ...options,schedule:fn=>{tasks.push(fn);return fn;},unschedule:()=>{}
 })});
 view.health={active_session_map:true};view.session='session';view.runId='run';view.cursor=8;view.runs=[{...run,state:'running'}];
 try{
  view.watch();await new Promise(resolve=>setImmediate(resolve));
  for(let i=0;i<2;i++){tasks.shift()();await new Promise(resolve=>setImmediate(resolve));}
  assert.deepEqual(posted.filter(m=>m.type==='stream-state'),[
   {type:'stream-state',run_id:'run',state:'retrying'},{type:'stream-state',run_id:'run',state:'polling'}]);
  await view.refreshSessions();
  assert.deepEqual(reads,[['run',8],['run',9]]);
  assert.equal(view.cursor,9);assert.equal(view.busy(),false);
  assert.equal(posted.findLast(m=>m.type==='status').text,'completed');
  assert.ok(!JSON.stringify(posted).includes('PRIVATE'));
 }finally{view.dispose();}
});

test('view catches a completion between event and status reads and drains final events',async()=>{let status=0,eventReads=0;const posted=[];const client={status:async()=>({id:'run',session_id:'session',state:++status===1?'running':'completed'}),events:async()=>++eventReads===1?[]:[{seq:1,run_id:'run',kind:'conversation.assistant',data:{content:'Actual fixture result'}}],operations:async()=>[],history:async()=>[{role:'assistant',data:{content:'Actual fixture result',usage:{prompt_tokens:4,completion_tokens:2}}}],runs:async()=>[{id:'run',state:'completed'}]};const view=new BrowserController(client,value=>posted.push(value));view.runId='run';view.session='session';await view.poll();assert.equal(posted.findLast(m=>m.type==='status').text,'completed');assert.ok(posted.some(m=>m.type==='event'&&m.event.seq===1));assert.equal(posted.findLast(m=>m.type==='transcript').preserveLive,false);view.dispose();});
test('a delayed status in the same session cannot settle the next run',async()=>{
 const posted=[];
 let release;
 const waiting=new Promise(resolve=>{release=resolve;});
 const client={status:()=>waiting,events:async()=>[],operations:async()=>[],runs:async()=>[]};
 const view=new BrowserController(client,value=>posted.push(value));
 view.session='session';view.runId='old';
 try{
   const poll=view.poll();
   view.runId='new';view.runs=[{id:'new',state:'running'}];
   release({id:'old',session_id:'session',state:'completed'});
   await poll;
   assert.deepEqual(posted,[]);
   assert.equal(view.runs[0].state,'running');
 }finally{view.dispose();}
});
test('an obsolete view response cannot overwrite the next selection',async()=>{let release;const waiting=new Promise(resolve=>release=resolve),posted=[];const client={status:()=>waiting};const view=new BrowserController(client,value=>posted.push(value));view.runId='old';view.session='old-session';const poll=view.poll();view.dispose();release({id:'old',state:'completed'});await poll;assert.deepEqual(posted,[]);});
test('provider key is consumed privately, IDs must come from discovery, disposal clears unsaved state',async()=>{const key='synthetic-browser-fixture-key',posted=[],calls=[];const client={providerConfiguration:async()=>({provider:'openai',endpoint:'https://api.openai.com/v1/chat/completions',revision:3,configured:false}),discoverProviderModels:async(...args)=>{calls.push(args);return {models:[{id:'actual-fixture-model'}]};},configureProvider:async(...args)=>{calls.push(args);return {revision:4};},health:async()=>({agent_execution:true}),models:async()=>({default_model:'actual-fixture-model',models:[{id:'actual-fixture-model'}]}),graphs:async()=>({graphs:[]})};const view=new BrowserController(client,value=>posted.push(value));const message={type:'saveProviderKey',key};await view.handle(message);assert.ok(!('key' in message));assert.ok(!JSON.stringify(posted).includes(key));await view.handle({type:'model',id:'forged'});assert.equal(calls.length,1);await view.handle({type:'model',id:'actual-fixture-model'});assert.deepEqual(calls[1],['actual-fixture-model',key,3]);assert.equal(view.selection.key,undefined);view.dispose();assert.equal(view.selection,undefined);});
test('checking a decision reopens only the identical pending proposal without writing',async()=>{
 const posted=[],proposal={id:'op',run_id:'run',workspace_id:'workspace',tool:'create_file',
  state:'awaiting_approval',arguments_json:'{}',expires_unix_ms:Date.now()+60000};
 let current=proposal,reads=0,writes=0;
 const view=new BrowserController({operation:async(id,scope)=>{
   assert.equal(id,proposal.id);assert.deepEqual(scope,{session_id:'session',run_id:'run'});reads++;
   return current;
 },decide:async()=>{writes++;}},m=>posted.push(m),{workspaceId:'workspace'});
 view.session='session';view.runId='run';view.operations.set('op',proposal);
 view.poll=async()=>{};
 try{
  const check=ticket=>view.handle({type:'check-decision',ticket,id:'op'});
  await check('same');
  for(const changed of [{arguments_json:'{"other":1}'},{workspace_id:'other'},{state:'ready'},{resources:['other']}]){
   current={...proposal,...changed};
   await check('changed');
  }
  assert.equal(reads,5);assert.equal(writes,0);
  assert.deepEqual(posted.filter(m=>m.type==='approval-pending'),[{type:'approval-pending',id:'op',run_id:'run',ticket:'same'}]);
  assert.equal(posted.filter(m=>m.action?.type==='check-decision').length,4);
 }finally{view.dispose();}
});
test('stale operation bytes cannot produce an approval request',async()=>{let decisions=0;const posted=[],original={id:'op',run_id:'run',workspace_id:'workspace',tool:'replace_file',state:'awaiting_approval',arguments_json:'{"after_content":"reviewed"}',expires_unix_ms:Date.now()+10000};const view=new BrowserController({operation:async()=>({...original,arguments_json:'{"after_content":"changed"}'}),decide:async()=>{decisions++;}},value=>posted.push(value));view.runId='run';view.operations.set(original.id,original);await view.handle({type:'decide',id:'op',decision:'allow'});assert.equal(decisions,0);assert.ok(posted.some(m=>m.type==='error'&&m.text.includes('changed')));view.dispose();});

test('browser refreshes an A2A task only through its exact acknowledged saved operation',async()=>{
 const operation={id:'a2a-op',run_id:'run',workspace_id:'workspace',tool:'a2a_delegate',state:'succeeded',arguments_json:'{}',expires_unix_ms:0,result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},inspection={operation_id:'a2a-op',agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_COMPLETED'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'},posted=[],calls=[];
 const view=new BrowserController({operation:async id=>{calls.push(['operation',id]);return operation;},inspectA2aTask:async id=>{calls.push(['inspect',id]);return inspection;}},value=>posted.push(value));view.runId='run';view.operations.set(operation.id,operation);try{await view.handle({type:'inspect-a2a-task',id:operation.id});assert.deepEqual(calls,[['operation','a2a-op'],['inspect','a2a-op']]);assert.deepEqual(posted.at(-1),{type:'a2a-task-inspection',id:'a2a-op',inspection});}finally{view.dispose();}
});
test('browser artifact fetch explicitly requests remote A2A artifacts through the saved task inspection',async()=>{
 const operation={id:'a2a-artifacts-op',run_id:'run',workspace_id:'workspace',tool:'a2a_delegate',state:'succeeded',arguments_json:'{}',expires_unix_ms:0,result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},inspection={operation_id:'a2a-artifacts-op',agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',artifacts:[{parts:[{text:'synthetic artifact'}]}]},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'},posted=[],calls=[];
 const view=new BrowserController({operation:async id=>{calls.push(['operation',id]);return operation;},inspectA2aTask:async(...args)=>{calls.push(['inspect',...args]);return inspection;}},value=>posted.push(value));view.runId='run';view.operations.set(operation.id,operation);try{await view.handle({type:'inspect-a2a-task',id:operation.id,includeArtifacts:true});assert.deepEqual(calls,[['operation','a2a-artifacts-op'],['inspect','a2a-artifacts-op',true]]);assert.deepEqual(posted.at(-1),{type:'a2a-task-inspection',id:operation.id,inspection});}finally{view.dispose();}
});
test('browser can inspect a stream-observed task on an uncertain A2A send without replaying it',async()=>{
 const operation={id:'a2a-uncertain-op',run_id:'run',workspace_id:'workspace',tool:'a2a_delegate',state:'uncertain',arguments_json:'{}',expires_unix_ms:0,result_json:JSON.stringify({reason:'a2a_dispatch_outcome_unknown',agent_id:'research.peer',task_id:'remote-task',context_id:'remote-context'})},inspection={operation_id:'a2a-uncertain-op',agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'},posted=[],calls=[];
 const view=new BrowserController({operation:async id=>{calls.push(['operation',id]);return operation;},inspectA2aTask:async id=>{calls.push(['inspect',id]);return inspection;}},value=>posted.push(value));view.runId='run';view.operations.set(operation.id,operation);try{await view.handle({type:'inspect-a2a-task',id:operation.id});assert.deepEqual(calls,[['operation','a2a-uncertain-op'],['inspect','a2a-uncertain-op']]);assert.deepEqual(posted.at(-1),{type:'a2a-task-inspection',id:operation.id,inspection});}finally{view.dispose();}
});

test('browser resumes a saved A2A event stream through the local backend',async()=>{
 const operation={id:'a2a-resubscribe-op',run_id:'run',workspace_id:'root',tool:'a2a_delegate',state:'uncertain',result_json:JSON.stringify({reason:'a2a_dispatch_outcome_unknown',agent_id:'research.peer',task_id:'remote-task'})},subscription={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',subscription_id:'sub-1',subscription_state:'closed',events:[{statusUpdate:{taskId:'remote-task',final:true}}]},calls=[],posted=[];
 const view=new BrowserController({operation:async id=>{calls.push(['operation',id]);return operation;},resubscribeA2aTask:async id=>{calls.push(['resubscribe',id]);return subscription;}},value=>posted.push(value));view.runId='run';view.operations.set(operation.id,operation);try{await view.handle({type:'resubscribe-a2a-task',id:operation.id});assert.deepEqual(calls,[['operation',operation.id],['resubscribe',operation.id]]);assert.deepEqual(posted.at(-1),{type:'a2a-task-resubscription',id:operation.id,subscription});}finally{view.dispose();}
});
test('browser confirms and sends one explicit cancellation for the exact acknowledged A2A task',async()=>{
 const operation={id:'a2a-cancel-op',run_id:'run',workspace_id:'workspace',tool:'a2a_delegate',state:'succeeded',arguments_json:'{}',expires_unix_ms:0,result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},cancellation={operation_id:'a2a-cancel-op',agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_CANCELED'}},cancel_state:'acknowledged',requested_unix_ms:Date.now()},posted=[],calls=[],prompts=[];
 const view=new BrowserController({operation:async id=>{calls.push(['operation',id]);return operation;},cancelA2aTask:async id=>{calls.push(['cancel',id]);return cancellation;}},value=>posted.push(value),{confirm:message=>{prompts.push(message);return true;}});view.runId='run';view.operations.set(operation.id,operation);try{await view.handle({type:'cancel-a2a-task',id:operation.id});assert.deepEqual(calls,[['operation','a2a-cancel-op'],['cancel','a2a-cancel-op']]);assert.match(prompts[0],/research\.peer.*remote-task/);assert.deepEqual(posted.at(-1),{type:'a2a-task-cancellation',id:operation.id,cancellation});}finally{view.dispose();}
});
test('browser A2A input-required follow-up uses the saved task and refreshes its durable sequence',async()=>{
 const operation={id:'a2a-follow-op',run_id:'run',workspace_id:'workspace',tool:'a2a_delegate',state:'succeeded',arguments_json:'{}',expires_unix_ms:0,result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},followUp={operation_id:'a2a-follow-op',agent_id:'research.peer',task_id:'remote-task',sequence:1,task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},follow_up_state:'acknowledged',requested_unix_ms:Date.now()},inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted',follow_up_sequence:1,follow_up_state:'acknowledged'},posted=[],calls=[];
 const view=new BrowserController({operation:async id=>{calls.push(['operation',id]);return operation;},followUpA2aTask:async(...args)=>{calls.push(['follow-up',...args]);return followUp;},inspectA2aTask:async id=>{calls.push(['inspect',id]);return inspection;}},value=>posted.push(value));view.runId='run';view.operations.set(operation.id,operation);try{await view.handle({type:'follow-up-a2a-task',id:operation.id,sequence:1,message:'Reply with the missing detail'});assert.deepEqual(calls,[['operation','a2a-follow-op'],['follow-up','a2a-follow-op',1,'Reply with the missing detail'],['inspect','a2a-follow-op']]);assert.ok(posted.some(value=>value.type==='a2a-task-follow-up'&&value.followUp===followUp));assert.ok(posted.some(value=>value.type==='a2a-task-inspection'&&value.inspection===inspection));}finally{view.dispose();}
});

test('browser patch comparison revalidates owned snapshots and never submits approval',async()=>{
 const plan={patch_id:'synthetic-patch',patch_index:0,patch_file_count:1,action:'delete',path:'remove.cpp',parent_id:'synthetic-parent',file_id:'synthetic-file',before_exists:true,after_exists:false,before_content:'remove these bytes\n',after_content:'',before_sha256:'a'.repeat(64)};
 let current={id:'synthetic-patch-0',run_id:'run',workspace_id:'synthetic-workspace',tool:'patch_file',arguments_json:JSON.stringify(plan),state:'awaiting_approval',expires_unix_ms:Date.now()+60000};const reviews=[],decisions=[],posted=[],view=new BrowserController({operation:async()=>current,decide:async(...args)=>decisions.push(args)},value=>posted.push(value),{review:value=>reviews.push(value)});
 view.runId='run';view.operations.set(current.id,{...current});try{await view.handle({type:'review',id:current.id,after_content:'forged'});assert.deepEqual(reviews,[plan]);assert.deepEqual(decisions,[]);current={...current,arguments_json:JSON.stringify({...plan,path:'changed.cpp'})};await view.handle({type:'review',id:current.id});assert.equal(posted.at(-1).type,'error');assert.match(posted.at(-1).text,/changed/);assert.equal(reviews.length,1);}finally{view.dispose();}
});
test('browser approval shows the exact reviewed patch and clears it when the selected run changes',async()=>{
 const plan={patch_id:'current-patch',patch_index:0,patch_file_count:1,action:'update',path:'current.cpp',parent_id:'current-parent',file_id:'current-file',before_exists:true,after_exists:true,before_content:'old',after_content:'new',before_sha256:'b'.repeat(64),after_sha256:'c'.repeat(64)};
 let current={id:'current-patch-0',run_id:'current-run',workspace_id:'current-workspace',tool:'patch_file',arguments_json:JSON.stringify(plan),state:'awaiting_approval',expires_unix_ms:Date.now()+60000};const reviews=[],decisions=[],clears=[],view=new BrowserController({operation:async()=>current,decide:async(...args)=>decisions.push(args)},()=>{},{review:value=>reviews.push(value),clearReview:()=>clears.push(true)});
 view.session='current-session';view.runId='current-run';view.operations.set(current.id,{...current});view.poll=async()=>{};
 try{await view.handle({type:'decide',id:current.id,decision:'allow'});assert.deepEqual(reviews,[plan]);assert.deepEqual(decisions,[[current.id,'allow',{session_id:'current-session',run_id:'current-run'}]]);view.stop();assert.deepEqual(clears,[true]);}
 finally{view.dispose();}
});
test('browser cannot compare malformed patch absence and missing batch manifest',async()=>{
 const {fileReview}=require('../../../extensions/vscode/patch-review');
 const plan={patch_id:'synthetic',patch_index:0,patch_file_count:1,action:'delete',path:'remove.cpp',parent_id:'synthetic-parent',file_id:'synthetic-file',before_exists:true,after_exists:false,before_content:'before',after_content:'',before_sha256:'a'.repeat(64)};
 const operation={id:'synthetic-0',workspace_id:'synthetic-workspace',tool:'patch_file',arguments_json:JSON.stringify(plan)};assert.equal(fileReview(operation).after_exists,false);
 for(const change of [{after_content:'not absent'},{patch_file_count:2},{patch_files:[{operation_id:'foreign-0',path:'remove.cpp',action:'delete'}]},{before_sha256:'invalid'}]){const current={...operation,run_id:'run',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({...plan,...change})};assert.throws(()=>fileReview(current),/malformed/);const posted=[],calls=[],view=new BrowserController({operation:async()=>current,decide:async(...args)=>calls.push(args)},value=>posted.push(value));view.runId='run';view.operations.set(current.id,{...current});try{await view.handle({type:'decide',id:current.id,decision:'allow'});assert.equal(calls.length,0);assert.match(posted.at(-1).text,/malformed/);}finally{view.dispose();}}
});
test('browser Settings manages public Nexus addresses and leaves Local active until Nexus authentication exists',async()=>{
 let state={revision:1,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true}]};const posted=[],calls=[],secret='synthetic-server-secret-must-never-appear';
 const client={connectionProfiles:async()=>structuredClone(state),saveConnectionProfile:async(...args)=>{calls.push(['save',...args]);state={revision:2,active_id:'local',profiles:[...state.profiles,{id:args[0],name:args[1],kind:'nexus',origin:args[2],revision:1,status:'not_connected',command_routing:false,authenticated:false}]};return structuredClone(state);},removeConnectionProfile:async id=>{calls.push(['remove',id]);state={revision:3,active_id:'local',profiles:state.profiles.filter(value=>value.id!==id)};return structuredClone(state);}};
 const view=new BrowserController(client,value=>posted.push(value));try{await view.handle({type:'connections-refresh'});assert.deepEqual(posted.at(-1),{type:'connections-state',state});await view.handle({type:'connection-save',id:'nexus-engineering',name:'Engineering',origin:'https://nexus.example.com'});assert.deepEqual(calls,[['save','nexus-engineering','Engineering','https://nexus.example.com']]);assert.equal(posted.at(-1).state.active_id,'local');assert.equal(posted.at(-1).state.profiles[1].status,'not_connected');await view.handle({type:'connection-remove',id:'nexus-engineering'});assert.deepEqual(calls.at(-1),['remove','nexus-engineering']);assert.equal(posted.at(-1).state.profiles.length,1);assert.ok(!JSON.stringify(posted).includes(secret));}finally{view.dispose();}
});
test('browser MCP Settings explicitly loads the native resource catalog without mixing OAuth state',async()=>{
 const catalog={servers:[{id:'tools.peer',revision:3,enabled:true,state:'connected',resource_count:1,template_count:0}],resources:[{server_id:'tools.peer',config_revision:3,resource:{uri:'fixture://readme',name:'README'}}],templates:[]},posted=[],calls=[];const client={mcpResources:async()=>{calls.push('resources');return catalog;}};const view=new BrowserController(client,value=>posted.push(value));
 try{await view.handle({type:'mcp-resources-refresh'});assert.deepEqual(calls,['resources']);assert.deepEqual(posted,[{type:'mcp-resources',busy:true},{type:'mcp-resources',busy:false,catalog}]);}
 finally{view.dispose();}
});
test('browser file attachments carry workspace membership revision into native run admission',async()=>{
 const posted=[],calls=[],files=[{path:'src/main.js',folder_id:'folder-main',name:'main.js'}],membership={revision:12,workspace_id:'workspace'};const client={workspaceMembership:async()=>membership,run:async(...args)=>{calls.push(args);return {id:'run-file',session_id:'session',state:'running'};}};const view=new BrowserController(client,value=>posted.push(value));view.session='session';view.health={agent_execution:true};view.model='model';view.present=()=>{};view.remember=()=>{};view.watch=()=>{};view.refreshSessions=async()=>{};
 try{await view.handle({type:'send',prompt:'Review this source',files});assert.deepEqual(calls,[['session','Review this source','model',undefined,undefined,files,12]]);assert.deepEqual(posted.find(value=>value.type==='user'),{type:'user',text:'Review this source',files});assert.deepEqual(posted.find(value=>value.type==='prompt-files'),{type:'prompt-files',files:[]});}
 finally{view.dispose();}
});
test('browser graph mode admits workspace file references through graphRun with the observed revision',async()=>{
 const posted=[],calls=[],files=[{path:'src/main.js',folder_id:'folder-main',name:'main.js'}],graph={id:'review',revision:4,executable:true};const client={workspaceMembership:async()=>({revision:12}),graphRun:async(...args)=>{calls.push(args);return{id:'graph-run',session_id:'session',graph_root:true,state:'running'};},run:async()=>{throw new Error('Graph mode must not route file references through a single-agent run');}};const view=new BrowserController(client,value=>posted.push(value));view.session='session';view.health={agent_execution:true};view.graphs=[graph];view.graphId='review';view.model='model';view.present=()=>{};view.remember=()=>{};view.watch=()=>{};view.refreshSessions=async()=>{};
 try{await view.handle({type:'send',prompt:'Inspect this graph input',files});assert.deepEqual(calls,[['session','review',4,'Inspect this graph input','model',undefined,files,12]]);assert.deepEqual(posted.find(value=>value.type==='user'),{type:'user',text:'Inspect this graph input',files});}
 finally{view.dispose();}
});

test('browser observes nested histories operations and live events through validated immediate parents',async()=>{
 const run=(id,parent,node,graph=false)=>({id,session_id:'session',state:'running',parent_id:parent,node_id:node,graph_root:graph}),root=run('root','','',true),child=run('child','root','call',true),leaf=run('leaf','child','agent'),spec={nodes:[{id:'agent',type:'agent'}]},records={root:{run:root,spec:{nodes:[{id:'call',type:'graph',graph_id:'child-flow',graph_revision:1,graph_spec:spec}]}},child:{run:child,graph_id:'child-flow',graph_revision:1,spec}},posted=[],historyReads=[],operation={id:'proposal',run_id:'leaf',workspace_id:'workspace',tool:'read_file',state:'awaiting_approval'};
 const client={status:async()=>root,graphEvents:async()=>[{seq:2,run_id:'leaf',kind:'model.text',data:{text:'Synthetic nested text'}}],graph:async id=>records[id],graphChildren:async id=>id==='root'?[child]:[leaf],graphChildHistory:async(parent,id)=>(historyReads.push([parent,id]),[]),operations:async id=>id==='leaf'?[operation]:[],history:async()=>[],runs:async()=>[root],sessionInbox:async()=>({items:[]})};
 const view=new BrowserController(client,m=>posted.push(m));view.session='session';view.runId='root';view.runs=[root];try{await view.poll();assert.ok(!posted.some(m=>m.type==='error'));assert.deepEqual(historyReads,[['child','leaf']]);assert.deepEqual(posted.filter(m=>m.type==='graph-event').map(m=>m.node_id),['call/agent']);assert.equal(view.children.get('leaf').parent_id,'child');assert.equal(view.cursor,2);assert.equal(posted.findLast(m=>m.type==='graph').graphs.length,1);assert.ok(posted.findLast(m=>m.type==='operations').operations.some(op=>op.id==='proposal'&&op.run_id==='leaf'));}finally{view.dispose();}
});

test('browser human input rejects missing or descendant owner even when the root node name matches',async()=>{
 const calls=[],posted=[],view=new BrowserController({graphInput:async(...args)=>calls.push(args)},message=>posted.push(message));view.readContext=async()=>{};view.runId='root';view.graph={checkpoint_revision:4,checkpoint:{nodes:[{id:'answer',state:'waiting_human'}]}};view.poll=async()=>{};view.watch=()=>{};
 try{for(const owner of [undefined,'nested-child']){const count=posted.length;await view.handle({type:'graph-input',root:'root',owner,node:'answer',revision:4,input_json:'{}'});assert.equal(posted.length,count+1);assert.equal(posted.at(-1).type,'error');assert.match(posted.at(-1).text,/Refresh/);assert.equal(posted.at(-1).action.owner,owner);assert.ok(!('input_json' in posted.at(-1).action));}assert.deepEqual(calls,[]);await view.handle({type:'graph-input',root:'root',owner:'root',node:'answer',revision:4,input_json:'{}'});assert.deepEqual(calls,[['root','answer','{}',4]]);}finally{view.dispose();}
});

test('browser submits nested answers only from the validated owner and both displayed revisions',async()=>{
 const root={id:'root',session_id:'session',parent_id:'',node_id:'',graph_root:true,state:'paused'},child={...root,id:'child',parent_id:'root',node_id:'call'},spec={nodes:[{id:'answer',type:'human'}]},records={root:{run:root,checkpoint_revision:4,spec:{nodes:[{id:'answer',type:'human'},{id:'call',type:'graph',graph_id:'child-flow',graph_revision:1,graph_spec:spec}]},checkpoint:{nodes:[{id:'answer',state:'waiting_human'},{id:'call',state:'running'}]}},child:{run:child,graph_id:'child-flow',graph_revision:1,checkpoint_revision:99,spec,checkpoint:{nodes:[{id:'answer',state:'waiting_human'}]}}},calls=[],posted=[],client={graph:async id=>records[id],graphChildren:async id=>id==='root'?[child]:[],operations:async()=>[],graphTreeInput:async(...args)=>calls.push(['nested',...args]),graphInput:async(...args)=>calls.push(['root',...args])};
 const view=new BrowserController(client,message=>posted.push(message));view.session='session';view.runId='root';view.health={graph_tree_human_input:true};view.readContext=async()=>{};view.poll=async()=>{};view.watch=()=>{};
 try{await view.graphSnapshot('root',view.generation);assert.equal(posted.findLast(m=>m.type==='graph').treeInput,true);const message={type:'graph-input',root:'root',owner:'child',node:'answer',revision:4,owner_revision:99,input_json:'{"x":1,"x":2}'};for(const change of [{owner:'foreign'},{owner_revision:98},{revision:3}]){await view.handle({...message,...change});assert.equal(posted.at(-1).type,'error');assert.equal(calls.length,0);}view.health.graph_tree_human_input=false;await view.handle(message);assert.equal(calls.length,0);view.health.graph_tree_human_input=true;await view.handle(message);assert.deepEqual(calls,[['nested','root','child','answer',message.input_json,4,99]]);await view.handle({...message,owner:'root'});assert.deepEqual(calls[1],['root','root','answer',message.input_json,4]);}finally{view.dispose();}
});

test('explicit browser conversation selection does not require an unavailable saved-provider catalogue',async()=>{const posted=[];let catalogReads=0;const client={createSession:async()=>({id:'direct-session'}),history:async()=>[],runs:async()=>[],sessions:async()=>[{id:'direct-session'}],sessionInbox:async()=>({items:[]})};const view=new BrowserController(client,message=>posted.push(message));view.health={agent_execution:true,provider_profile_admission:false,graph_provider_profile_admission:false};view.profileController={state:undefined,models:()=>undefined,dispose(){},invalidate(){},refresh:async()=>{catalogReads++;throw new Error('Unavailable saved-provider catalogue');}};try{await view.handle({type:'new'});assert.equal(view.session,'direct-session');assert.equal(catalogReads,0);assert(posted.some(message=>message.type==='status'&&message.text==='Ready'));assert(!posted.some(message=>message.type==='error'));}finally{view.dispose();}});

test('browser startup and capability refresh skip automatic unsupported saved-provider work',async()=>{const posted=[],health={agent_execution:true,provider_profile_admission:false,graph_provider_profile_admission:false};let reads=0,discoveries=0;const client={health:async()=>health,models:async()=>({models:[{id:'fixed-model'}],default_model:'fixed-model'}),graphs:async()=>({graphs:[]}),sessions:async()=>[]};const view=new BrowserController(client,message=>posted.push(message));view.profileController={state:undefined,models:()=>undefined,invalidate(){},dispose(){},refresh:async()=>{reads++;throw new Error('Unsupported saved-provider catalogue');}};view.readSkills=async()=>{};view.scheduleSessionRefresh=()=>{};view.discover=async()=>{discoveries++;throw new Error('Unsupported automatic discovery');};try{await view.initialize();await Promise.resolve();await view.refreshCapabilities();assert.equal(reads,0);assert.equal(discoveries,0);assert(posted.some(message=>message.type==='status'&&message.text==='Ready'));}finally{view.dispose();}});

test('browser request preserves empty-error status and never repeats an unconfirmed mutation',async()=>{
 const calls=[];let errorMode=true;const client=new BrowserSessionClient('http://localhost:8765',{requestSignal:()=>undefined,fetchImpl:async(url,options)=>{calls.push({url,method:options.method});return new Response('',{status:errorMode?503:200,headers:{'Content-Type':'application/json'}});}});
 await assert.rejects(client.request('/v1/sessions/active'),error=>error.status===503&&!/Unexpected end/.test(error.message));errorMode=false;await assert.rejects(client.request('/v1/runs',{session_id:'session',prompt:'synthetic'}),error=>error.code==='invalid_backend_json'&&/Refresh saved status/.test(error.message));assert.equal(calls.length,2);assert.deepEqual(calls.map(c=>c.method),['GET','POST']);
});

test('server controls require native admission and cannot fall through to a workspace prompt',async()=>{
 for(const enabled of [false,true]){
  const calls=[],run={id:'server-run',session_id:'session',state:'completed',parent_id:'',node_id:'',graph_root:false};
  const client={
   commands:async()=>({commands:[{id:'server',description:'Workspace command'}]}),
   run:async(...args)=>{calls.push(['native',...args]);return run;},
   runCommand:async(...args)=>{calls.push(['workspace',...args]);return run;},
   sessions:async()=>[{id:'session',title:'Test'}]
  };
  const posted=[],view=new BrowserController(client,item=>posted.push(item));
  view.health={agent_execution:true,dev_servers:enabled};view.session='session';view.model='model';
  try{
   await view.handle({type:'send',ticket:'server',prompt:'/server status 5173'});
   assert.deepEqual(calls,enabled?[['native','session','/server status 5173','model',undefined,undefined,[],undefined,true]]:[]);
   assert.deepEqual(posted.filter(m=>m.type==='submission-result'),[{type:'submission-result',ticket:'server',accepted:enabled}]);
   if(!enabled)assert.ok(posted.some(m=>m.type==='error'&&/reserved/.test(m.text)));
  }finally{view.dispose();}
 }
});

test('slash discovery is read-only and scopes commands to backend capabilities',async()=>{
 const posted=[];let reads=0;
 const view=new BrowserController({commands:async()=>{reads++;return {commands:[{id:'review/security'}]};}},m=>posted.push(m));
 try{
  view.health={dev_servers:true,workspace_commands:false};
  await view.command({type:'discover-commands',ticket:1});
  assert.equal(reads,0);assert.equal(posted.at(-1).servers,true);assert.equal(posted.at(-1).checks,false);
  view.health.workspace_commands=true;view.graphId='graph';
  await view.command({type:'discover-commands',ticket:2});assert.equal(reads,1);
  assert.equal(posted.at(-1).servers,false);assert.deepEqual(posted.at(-1).commands,[{id:'review/security'}]);
  assert.ok(posted.every(m=>m.type==='command-options'));
 }finally{view.dispose();}
});

test('a rejected Send releases its own ticket without executing a request',async()=>{
 const posted=[],view=new BrowserController({},m=>posted.push(m));
 try{
  view.health={agent_execution:false};
  await view.handle({type:'send',prompt:'Run tests',ticket:'reject'});
  assert.deepEqual(posted.filter(m=>m.type==='submission-result'),[{type:'submission-result',ticket:'reject',accepted:false}]);
  assert.ok(posted.some(m=>m.type==='error'&&/Configure a model/.test(m.text)));
 }finally{view.stop();}
});

test('browser Send reconciles an interrupted admission through status using the same session credentials',async()=>{
 const calls=[],records=new Map();let run;
 const client=new BrowserSessionClient('http://127.0.0.1:60405',{requestSignal:()=>undefined,fetchImpl:async(url,options)=>{
  calls.push([options.method,new URL(url).pathname,options.credentials]);
  if(options.method==='POST'){
   const {id,session_id}=JSON.parse(options.body);
   run={id,session_id,parent_id:'',node_id:'',graph_root:false,state:'running'};
   throw new TypeError('Connection lost');
  }
  return new Response(JSON.stringify(run));
 }});
 client.bindTurnStore('workspace',{get:key=>records.get(key),update:(key,value)=>value?records.set(key,value):records.delete(key)});
 const view=new BrowserController(client,()=>{});view.session='saved';
 try{
  const result=await view.admit(undefined,'Build',undefined,view.generation,undefined,[],undefined,true);
  assert.deepEqual(result,run);assert.equal(records.size,0);
  assert.deepEqual(calls,[['POST','/v1/runs','same-origin'],['GET','/v1/runs/'+run.id,'same-origin']]);
 }finally{view.stop();}
});

test('Stop bypasses the view queue and cannot follow a selection change or race another Stop',async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve;}),calls=[],posted=[];
 const view=new BrowserController({cancel:async id=>{calls.push(id);await gate;}},m=>posted.push(m));
 view.runId='target';view.queue=gate;view.poll=async()=>calls.push('poll');
 try{
  const request=view.handle({type:'cancel',run_id:'target'});
  assert.deepEqual(calls,['target']);
  await view.handle({type:'cancel',run_id:'target'});
  view.runId='different';await view.handle({type:'cancel',run_id:'target'});
  await view.handle({type:'cancel'});release();await request;
  assert.deepEqual(calls,['target']);assert.equal(posted[0].type,'cancelling');
  assert.ok(posted.some(m=>m.type==='cancel-error'&&m.run_id==='target'));
 }finally{release();view.dispose();}
});
test('retiring a workspace drains each Stop once before releasing its binding even on transport failure',async()=>{
 const calls=[],gates=new Map(),posted=[];
 const view=new BrowserController({
   cancel:id=>{calls.push(id);return new Promise((resolve,reject)=>gates.set(id,{resolve,reject}));},
   closeConnection:()=>calls.push('close')
 },m=>posted.push(m.type));
 view.poll=async()=>calls.push('poll');
 for(const id of ['first','second','first']){
   view.runId=id;
   void view.handle({type:'cancel',run_id:id});
 }
 const drained=view.dispose();
 assert.equal(view.disposed,true);
 gates.get('second').reject(Error('lost response'));
 await Promise.resolve();
 assert.deepEqual(calls,['first','second']);
 gates.get('first').resolve();
 assert.deepEqual(await drained,['second']);
 assert.deepEqual(calls,['first','second','close']);
 assert.deepEqual(posted,['cancelling','cancelling']);
});
test('a dropped stop response triggers a read and no automatic replay',async()=>{
 const posted=[],calls=[];
 const view=new BrowserController({cancel:async id=>{calls.push(id);throw Error('offline');}},m=>posted.push(m));
 view.runId='target';view.poll=async()=>calls.push('poll');
 try{
  await view.handle({type:'cancel',run_id:'target'});
  assert.deepEqual(calls,['target','poll']);
  assert.deepEqual(posted.at(-1),{type:'cancel-error',run_id:'target'});
 }finally{view.dispose();}
});

test('fallback dispatcher leaves held work and later prompts untouched',async()=>{
 const calls=[],posted=[],items=['workspace_changed',undefined].map((hold_reason,i)=>({id:'q'+i,state:'queued',session_id:'session',hold_reason,content:'Saved'}));
 const view=new BrowserController({run:async(...args)=>calls.push(args),sessionInbox:async()=>({items})},m=>posted.push(m));
 view.session='session';view.health={agent_execution:true};
 try{await view.drainInbox();assert.equal(calls.length,0);assert.equal(posted.find(m=>m.type==='inbox').items[0].hold_reason,'workspace_changed');}
 finally{view.dispose();}
});

test('after a lost queue reply and reload, idle Send recovers the claim without creating a direct run',async()=>{
 const requests=[],posted=[],records=new Map(),scope='posix-local-file-v1:1:3';
 let item,visible=false;
 function connect(port){
  const client=new BrowserSessionClient('http://127.0.0.1:'+port,{requestSignal:()=>undefined,fetchImpl:async(url,options)=>{
   requests.push([options.method,new URL(url).pathname,options.credentials]);
   if(options.method==='POST'){
    const value=JSON.parse(options.body);
    item={id:value.id,session_id:'saved',content:value.content,workspace_id:value.expected_workspace_id,workspace_revision:1,created_ms:1,state:'claimed',run_id:'claimed'};
    throw new TypeError('Reply lost');
   }
   return new Response(JSON.stringify({items:visible?[item]:[]}));
  }});
  client.bindTurnStore(scope,{authority:'b'.repeat(32),get:key=>records.get(key)??null,update:(key,value)=>value?records.set(key,value):records.delete(key)});
  const view=new BrowserController(client,m=>posted.push(m));view.session='saved';view.health={agent_execution:true,session_inbox_dispatch:true};view.readContext=async()=>{};return view;
 }
 const first=connect(60405),prompt='Review the active workspace';
 try{
  first.runs=[{id:'active',state:'running'}];first.runId='active';
  await first.handle({type:'send',ticket:'one',prompt});
  assert.equal(records.size,1);assert.equal(posted.find(m=>m.ticket==='one').accepted,false);
 }finally{first.dispose();}
 visible=true;const retry=connect(60406);
 try{
  retry.runId='claimed';retry.runs=[{id:'claimed',state:'completed'}];
  await retry.handle({type:'send',ticket:'two',prompt});
  assert.equal(posted.find(m=>m.ticket==='two').accepted,true);
  assert.equal(posted.find(m=>m.type==='queued-input').item.run_id,'claimed');
  assert.equal(records.size,0);
  assert.deepEqual(requests.filter(([method])=>method==='POST'),[['POST','/v1/sessions/saved/inbox','same-origin']]);
  assert.ok(requests.every(([,path])=>path==='/v1/sessions/saved/inbox'));
 }finally{retry.dispose();}
});

test('reload keeps observed activity time without retaining payloads or sharing workspace cursors',()=>{
 const {activityReceipts}=require('../browser.js');
 const records=new Map(),storage={getItem:key=>records.get(key),setItem:(key,value)=>records.set(key,value)};
 let time=10000;
 const open=(workspace='work')=>activityReceipts(storage,workspace,()=>time);
 const message=(seq,run_id='current')=>({type:'event',event:{seq,run_id,kind:'model.text',data:{text:'SECRET'}}});
 let tracker=open();
 tracker.stamp(message(1));time+=200;tracker.stamp(message(4));tracker.flush();
 time+=20000;tracker=open();
 tracker.stamp({type:'event',event:{seq:5,run_id:'current',kind:'agent.provider_traffic',data:{at_ms:time}}});
 tracker.flush();tracker=open();
 assert.equal(tracker.stamp(message(1)).lastObservedMs,10200);
 assert.equal(tracker.stamp(message(4)).lastObservedMs,10200);
 assert.equal(open('other').stamp(message(4)).lastObservedMs,time);
 assert.equal(tracker.stamp(message(5)).lastObservedMs,time);
 assert.equal(tracker.stamp(message(1,'different')).lastObservedMs,time);
 for(let i=0;i<30;i++)tracker.stamp(message(6+i,'id'+i));
 tracker.flush();assert.equal(JSON.parse([...records.values()][0]).length,12);
 assert.doesNotMatch(JSON.stringify([...records]),/SECRET|model.text/);
 const denied=()=>{throw Error('disabled');};
 assert.equal(activityReceipts({getItem:denied,setItem:denied},'work',()=>time).stamp(message(1)).lastObservedMs,time);
});

test('a delayed Send cannot follow a conversation switch or a refreshed selection',async()=>{
 for(const change of ['session','generation','rendered']){
  const posted=[],calls=[],view=new BrowserController({},m=>posted.push(m));
  view.session='original';view.health={agent_execution:true};view.nameFirstPrompt=async()=>{};
  view.admit=async()=>{calls.push(view.session);throw Error('Unexpected admission');};
  try{
   const request=view.handle({type:'send',ticket:'draft',prompt:'Build here',expectedSession:change==='rendered'?'older':'original'});
   if(change==='session')view.session='other';
   if(change==='generation')view.stop();
   await request;
   assert.deepEqual(calls,[],change);
   assert.deepEqual(posted.filter(m=>m.type==='submission-result'),[{type:'submission-result',ticket:'draft',accepted:false}]);
  }finally{view.dispose();}
 }
});

test('a committed browser Send keeps its receipt when navigation overtakes the reply',async()=>{
 const posted=[],calls=[],view=new BrowserController({},m=>posted.push(m));
 view.session='original';view.health={agent_execution:true};view.nameFirstPrompt=async()=>{};
 view.admit=async()=>{calls.push(view.session);view.stop();return {id:'accepted',session_id:'original',state:'running'};};
 try{
  await view.handle({type:'send',ticket:'draft',prompt:'Build here',expectedSession:'original'});
  assert.deepEqual(calls,['original']);
  assert.deepEqual(posted.filter(m=>m.type==='submission-result'),[{type:'submission-result',ticket:'draft',accepted:true}]);
  assert.ok(!posted.some(m=>m.type==='user'||m.type==='runs'));
 }finally{view.dispose();}
});

test('browser recovers a busy turn from the last delivered event after a stream interruption',async()=>{
 const run={id:'active',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false};
 const posted=[],after=[],streams=[];
 const client={
  baseUrl:'http://127.0.0.1:8765',sessions:async()=>[{id:'session',title:'Saved turn'}],
  activeSessions:async()=>({data:{}}),runs:async()=>[run],status:async()=>run,
  operations:async()=>[],history:async()=>[],sessionInbox:async()=>({items:[]}),
  events:async(id,cursor)=>{after.push(cursor);return cursor===7?[{seq:8,run_id:id,kind:'run.completed',data:{}}]:[];},
  eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))
 };
 const view=new BrowserController(client,message=>posted.push(message));
 view.session='session';view.runId=run.id;view.runs=[{...run}];view.health={active_session_map:true};
 try{
  view.watch();
  const feed=streams[0];
  await feed.options.onEvent({seq:7,run_id:run.id,kind:'model.text',data:{text:'Partial'}});
  feed.resolve({reason:'interrupted',cursor:7});await new Promise(resolve=>setImmediate(resolve));
  assert.ok(!posted.some(m=>m.type==='error'),'Observation errors must not release unrelated pending actions');
  assert.deepEqual(posted.findLast(m=>m.type==='stream-state'),{type:'stream-state',run_id:run.id,state:'polling'});
  assert.equal(view.busy(),true);
  run.state='completed';
  await view.refreshSessions();
  assert.equal(view.busy(),false);
  assert.deepEqual(after,[7,8]);
  assert.deepEqual(posted.filter(m=>m.type==='event').map(m=>m.event.seq),[7,8]);
  assert.equal(streams.length,1);
  assert.equal(posted.findLast(m=>m.type==='status').text,'completed');
 }finally{view.dispose();}
});

test('busy browser observes external queue changes without replaying a stale cancellation or switching runs',async()=>{
 const posted=[],item={id:'app1',session_id:'saved',content:'Read intervals.cpp',state:'queued',created_ms:1};
 let items=[item],release;
 const client={sessions:async()=>[{id:'saved'}],sessionInbox:async()=>({items})};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.runId='active';view.runs=[{id:'active',state:'running'}];
 view.health={active_session_map:true,session_inbox_dispatch:true};
 try{
  await view.refreshSessions();await view.refreshSessions();
  assert.deepEqual(posted.filter(m=>m.type==='inbox').map(m=>m.items),[[item]]);
  client.sessionInbox=()=>new Promise(resolve=>{release=resolve;});
  const slow=view.refreshSessions();await new Promise(resolve=>setImmediate(resolve));
  client.sessionInbox=async()=>({items:[]});
  await view.refreshInbox();
  release({items:[item]});await slow;
  assert.deepEqual(view.inbox,[]);
  client.sessionInbox=async()=>({items:[item]});await view.refreshSessions();
  client.sessionInbox=async()=>({items:[]});await view.refreshSessions();
  assert.deepEqual(posted.filter(m=>m.type==='inbox').map(m=>m.items),[[item],[],[item],[]]);
  assert.equal(view.runId,'active');
  assert.ok(!posted.some(m=>m.type==='queued-started'));
 }finally{view.dispose();}
});

test('claimed cancellation carries the exact run even when handoff advances the browser generation',async()=>{
 const item={id:'q',session_id:'saved',content:'queued',state:'queued'},posted=[];
 const client={cancelSessionInput:async()=>{
   ++view.generation;
   throw Object.assign(Error('already started'),{claimedRunId:'next'});
 }};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.inbox=[item];
 const request={type:'cancel-inbox',id:'q',ticket:'t',expectedSession:'saved'};
 try{
  await view.handle(request);
  assert.ok(posted.some(m=>m.type==='inbox-cancel-settled'&&m.claimedRunId==='next'&&m.session==='saved'));
  posted.length=0;view.inbox=[{...item,state:'claimed',run_id:'claimed-before-click'}];
  await view.handle(request);
  assert.ok(posted.some(m=>m.type==='inbox-cancel-settled'&&m.claimedRunId==='claimed-before-click'));
  assert.ok(!posted.some(m=>m.type==='queued-input-cancelled'));
 }finally{view.dispose();}
});

test('queue cancellation bypasses a stalled controller and cannot revive a cancelled row',async()=>{
 const item={id:'q1',session_id:'saved',content:'queued',state:'queued',hold_reason:'previous_turn_failed'},posted=[],calls=[];
 let release,unblock;
 const client={sessionInbox:async()=>({items:[]}),cancelSessionInput:async(...args)=>calls.push(args)};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.inbox=[item];view.queue=new Promise(resolve=>unblock=resolve);
 const request={type:'cancel-inbox',expectedSession:'saved',id:'q1',ticket:'one'};
 try{
  client.sessionInbox=()=>new Promise(resolve=>release=resolve);
  const slow=view.refreshInbox();
  client.sessionInbox=async()=>({items:[]});
  const pending=view.handle(request);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[['saved','q1',item]]);
  await pending;release({items:[item]});await slow;
  assert.deepEqual(view.inbox,[]);
  assert.ok(posted.some(m=>m.type==='queued-input-cancelled'&&m.id==='q1'&&m.session==='saved'&&m.ticket==='one'&&m.heldText===item.content));
  view.inbox=[item];
  await view.handle({...request,expectedSession:'another'});
  assert.equal(calls.length,1);
  client.cancelSessionInput=client.sessionInbox=async()=>{throw Error('offline');};
  await view.handle({...request,ticket:'retry'});
  assert.ok(posted.some(m=>m.type==='inbox-cancel-settled'&&m.ticket==='retry'));
  assert.equal(posted.filter(m=>m.type==='queued-input-cancelled').length,1);
 }finally{unblock();release?.({items:[]});view.dispose();}
});

test('an external queue observed between active runs respects explicit browser inspection',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:''};
 const next={...old,id:'next',state:'running'};
 const item={id:'external',session_id:'saved',content:'Check the build',state:'queued'};
 const view=new BrowserController({sessionInbox:async()=>({items:[{...item}]}),
  status:async()=>next,runs:async()=>[old,next]},()=>{});
 view.session='saved';view.runId=view.inspectedRun=old.id;view.runs=[old];
 view.health={session_inbox_dispatch:true};view.poll=async()=>{};view.watch=()=>{};
 try{
  await view.refreshInbox();
  Object.assign(item,{state:'claimed',run_id:next.id});
  await view.refreshInbox();
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.equal(view.runId,old.id);
 }finally{view.dispose();}
});

test('a CLI queue claim keeps the older inspected browser run selected',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:''};
 const active={...old,id:'active',state:'running'},next={...active,id:'next'};
 const item={id:'external',session_id:'saved',content:'Read intervals.hpp',state:'queued'};
 const posted=[],client={sessions:async()=>[{id:'saved'}],sessionInbox:async()=>({items:[{...item}]}),
  status:async()=>next,runs:async()=>[old,{...active,state:'cancelled'},next]};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.runId=old.id;view.runs=[old,active];
 view.health={active_session_map:true,session_inbox_dispatch:true};
 try{
  await view.refreshSessions();
  assert.equal(posted.findLast(m=>m.type==='inbox').items[0].id,item.id);
  Object.assign(item,{state:'claimed',run_id:next.id});
  view.runs=await client.runs();
  await view.refreshInbox();
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.equal(view.runId,old.id);
  assert.ok(!posted.some(m=>m.type==='queued-started'));
 }finally{view.dispose();}
});

for(const navigate of [false,true])test('queue receipt behind browser refresh '+(navigate?'respects later inspection':'follows only the local claim'),async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',graph_root:false};
 const active={...old,id:'active',state:'running'},next={...active,id:'local-run'};
 const external={id:'external',session_id:'saved',content:'Other client',state:'queued'};
 let local,release,posts=0,accepted=0;
 const posted=[],streams=[],client={baseUrl:'http://127.0.0.1:60405',sessions:async()=>[{id:'saved'}],
  enqueueSessionInput:(session_id,content,id)=>new Promise(resolve=>{
   posts++;local={id,session_id,content,state:'queued'};release=()=>resolve({...local});
  }),
  sessionInbox:async()=>({items:[{...external},{...local}]}),
  status:async id=>{assert.equal(id,next.id);return next;},
  runs:async()=>[old,{...active,state:'completed'},next],history:async()=>[],events:async()=>[],operations:async()=>[],
  eventStream:(id,options)=>new Promise(resolve=>streams.push({id,options,resolve}))};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.runId=old.id;view.runs=[old,active];
 view.health={active_session_map:true,session_inbox_dispatch:true};
 try{
  const pending=view.queuePrompt('Local question',view.generation,[],undefined,ok=>{if(ok)accepted++;});
  await view.refreshSessions();
  assert.deepEqual(view.inbox.map(i=>i.content),['Other client','Local question']);
  assert.equal(accepted,0);
  if(navigate)view.stop();
  release();await pending;
  Object.assign(external,{state:'claimed',run_id:'other-run'});
  Object.assign(local,{state:'claimed',run_id:next.id});
  view.runs=await client.runs();await view.refreshInbox();
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.equal(posts,1);assert.equal(accepted,1);
  assert.equal(view.runId,navigate?old.id:next.id);
  assert.deepEqual(posted.filter(m=>m.type==='queued-started').map(m=>m.run.id),navigate?[]:[next.id]);
 }finally{view.dispose();for(const stream of streams)stream.resolve({reason:'aborted',cursor:0});}
});

test('Check queue opens a previously claimed run without dispatching again',async()=>{
 const posted=[],calls=[],id='pending',prompt='Review the source';
 const client={recoverQueuedInput:async()=>({id,content:prompt,session_id:'saved',state:'claimed',run_id:'original'}),
  run:async()=>calls.push('run'),enqueueSessionInput:async()=>calls.push('enqueue')};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.health={agent_execution:true};view.readContext=async()=>{};
 view.select=async(...args)=>calls.push(args);
 try{
  await view.handle({type:'send',prompt,ticket:'check',checkQueue:id});
  assert.equal(posted.find(m=>m.ticket==='check').accepted,true);
  assert.deepEqual(calls,[['saved','original',{inspect:true}]]);
 }finally{view.dispose();}
});

test('Check queue never admits a prompt when its receipt expires while idle or busy',async()=>{
 const posted=[],calls=[],prompt='Check this file',id='inbox_saved';
 const client={
  recoverQueuedInput:async(session,text,files,check)=>{
   calls.push(check);
   if(!check)throw Object.assign(Error('lost queue reply'),{code:'unconfirmed_queue',admissionId:id});
  },
  recoverSubmittedTurn:async()=>{calls.push('turn');},
  run:async()=>calls.push('run'),enqueueSessionInput:async()=>calls.push('enqueue')
 };
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.health={agent_execution:true};view.readContext=async()=>{};
 try{
  await view.handle({type:'send',prompt,ticket:'lost'});
  assert.equal(posted.find(m=>m.ticket==='lost').checkQueue,id);
  for(const state of ['completed','running']){
   view.runs=[{id:'old',session_id:'saved',state}];view.runId='old';
   await view.handle({type:'send',prompt,ticket:state,checkQueue:id});
   assert.equal(posted.find(m=>m.ticket===state).accepted,false);
   assert.match(posted.at(-1).text,/original queued prompt/);
  }
  assert.deepEqual(calls,['turn',undefined,id,id]);
 }finally{view.dispose();}
});

test('session switch retires stale controls immediately, skips superseded reads and fails closed',async()=>{
 const posted=[],reads=[],client={runs:async id=>{reads.push(id);throw Error('run list unavailable');}};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='old';view.runs=[{id:'busy',state:'running'}];view.runId='busy';
 view.inbox=[{id:'old-item'}];view.historyPager.messages=[{role:'user',data:{content:'old'}}];
 try{
  const first=view.handle({type:'select',id:'middle'});
  assert.equal(view.runId,undefined);assert.equal(view.busy(),false);
  for(const [type,key] of [['runs','runs'],['history','history'],['inbox','items']])
   assert.deepEqual(posted.findLast(m=>m.type===type)[key],[]);
  assert.equal(posted.at(-1).text,'Loading conversation…');
  await Promise.all([first,view.handle({type:'select',id:'new'})]);
  assert.deepEqual(reads,['new']);
  assert.match(posted.at(-1).text,/run list unavailable/);
  await view.handle({type:'send',expectedSession:'new',prompt:'Run tests',ticket:'switch'});
  assert.equal(posted.find(m=>m.ticket==='switch').accepted,false);
  assert.match(posted.at(-1).text,/not loaded/);
 }finally{view.dispose();}
});

test('a Send pressed during selection cannot execute after the read completes',async()=>{
 const posted=[],reads=[];
 let release;const blocked=new Promise(resolve=>{release=resolve;});
 const view=new BrowserController({
  runs:async()=>{reads.push('runs');return blocked;},sessions:async()=>[{id:'fresh',title:'Fresh'}],
  sessionInbox:async()=>({items:[]}),run:async()=>reads.push('run')
 },m=>posted.push(m));
 view.session='previous';view.health={agent_execution:true};view.readContext=async()=>{};
 try{
  const switching=view.handle({type:'select',id:'fresh',selectionTicket:'next'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(reads,['runs']);assert.equal(view.session,'fresh');
  const premature=view.handle({type:'send',ticket:'tooSoon',expectedSession:'fresh',prompt:'Build'});
  release([]);await Promise.all([switching,premature]);
  assert.deepEqual(posted.find(m=>m.type==='selection-result'),{type:'selection-result',id:'fresh',selectionTicket:'next',ready:true});
  assert.equal(posted.find(m=>m.ticket==='tooSoon').accepted,false);
  assert.deepEqual(reads,['runs']);assert.ok(!posted.some(m=>m.type==='user'));
 }finally{release([]);view.dispose();}
});

test('inspecting a run marks the reset and history as loading and releases a failed load',async()=>{
 const posted=[],view=new BrowserController({runs:async()=>[]},message=>posted.push(message));
 try{
  view.health={provider_profile_admission:false};
  view.refreshSessionPermissions=async()=>{};
  view.historyPager.select=async()=>({messages:[]});
  view.showSelectedModel=()=>{throw Error('metadata unavailable');};
  await assert.rejects(view.select('saved','old',{inspect:true}),/metadata unavailable/);
  assert.deepEqual(posted.filter(message=>message.loadingRun).map(message=>message.type),['reset-run','history']);
  assert.equal(posted.at(-1).type,'run-load-failed');
 }finally{view.dispose();}
});

for(const state of ['running','queued','paused','completed'])test('reload follows the newest '+state+' turn unless the user inspected history',async()=>{
 const old={id:'old',session_id:'saved',state:'completed'},next={...old,id:'next',state};
 const sessions=[{id:'saved'}],client={sessions:async()=>sessions,runs:async()=>[old,next]};
 let saved;
 const open=async previous=>{
  const view=new BrowserController(client,()=>{},{save:value=>{saved=value;}});
  view.refreshCapabilities=async()=>{view.health={provider_profile_admission:false,agent_execution:false};};
  view.historyPager.select=async()=>({messages:[]});
  view.refreshSessionPermissions=view.poll=view.readSkills=view.readAgentSelection=view.refreshInbox=view.readContext=async()=>{};
  view.watch=()=>{};
  await view.initialize(previous);
  return view;
 };
 const first=await open({session:'saved',run:'old'});
 try{
  assert.equal(first.runId,'next');
  assert.equal(saved.inspect,undefined);
  await first.handle({type:'select-run',id:'old'});
  assert.equal(first.runId,'old');
  assert.equal(saved.inspect,true);
 }finally{first.dispose();}
 const restored=await open(saved);
 try{
  assert.equal(restored.runId,'old');
  const queued={id:'local',session_id:'saved',content:'Review',state:'queued'};
  await restored.queuePrompt('Review',restored.generation,[],undefined,()=>{},queued);
  assert.equal(saved.inspect,undefined);
 }finally{restored.dispose();}
 const following=await open(saved);
 try{assert.equal(following.runId,'next');}finally{following.dispose();}
 const missing=await open({session:'saved',run:'deleted',inspect:true});
 try{assert.equal(missing.runId,'next');assert.equal(saved.inspect,undefined);}finally{missing.dispose();}
});

for(const state of ['running','failed','completed','cancelled'])test('background discovery respects history and session changes for an external turn · '+state,async()=>{
 const old={id:'past',state:'completed',session_id:'saved'},next={...old,id:'cli',state};
 for(const scenario of ['follow','inspect','switch','send']){
  let release;const pending=new Promise(resolve=>{release=resolve;});
  const view=new BrowserController({sessions:async()=>[{id:'saved'}],runs:async()=>[old,next]},()=>{});
  view.session='saved';view.runId=old.id;view.runs=[old];view.health={active_session_map:true};
  if(scenario==='inspect')view.inspectedRun=old.id;
  view.poll=async()=>{};view.watch=()=>{};
  const selected=[];
  view.select=async id=>selected.push(id);
  view.queue=pending;
  try{
   const refresh=view.refreshSessions({followExternal:true});
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(selected,[]);
   if(scenario==='switch')view.stop();
   if(scenario==='send')view.runId='sent';
   release();await refresh;
   assert.deepEqual(selected,scenario==='follow'?['saved']:[]);
   if(scenario==='inspect')assert.equal(view.runId,old.id);
  }finally{release();view.dispose();}
 }
});

test('failed conversation creation resumes the current run unless a selection supersedes it',async()=>{
 for(const superseded of [false,true]){
  const posted=[],observed=[];
  let reject;
  const view=new BrowserController({createSession:()=>new Promise((_,fail)=>{reject=fail;})},m=>posted.push(m));
  Object.assign(view,{session:'old',runId:'active',runs:[{id:'active',state:'running'}],
    watch:()=>observed.push(view.runId),poll:async()=>{},schedulePermissionRefresh:()=>{},readContext:async()=>{}});
  try{
   const done=view.handle({type:'new',creationTicket:'ticket'});
   await new Promise(resolve=>setImmediate(resolve));
   if(superseded)view.stop();
   reject(Error('Creation failed'));await done;
   assert.deepEqual(observed,superseded?[]:['active']);
   assert.equal(posted.filter(m=>m.type==='creation-settled').length,1);
  }finally{view.dispose();}
 }
});

test('new conversation settles the matching composer ticket on success and failure',async()=>{
 for(const failed of [false,true]){
  const posted=[];
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const view=new BrowserController({createSession:async()=>{
   await gate;if(failed)throw Error('Creation failed');return {id:'next'};
  }},m=>posted.push(m));
  view.select=async id=>posted.push({type:'selected',id});
  view.readContext=async()=>{};
  try{
   const done=view.handle({type:'new',creationTicket:'new-1'});
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(posted.some(m=>m.type==='creation-settled'),false);
   release();await done;
   assert.deepEqual(posted.filter(m=>m.type==='creation-settled'),[{type:'creation-settled',creationTicket:'new-1'}]);
   if(failed)assert.ok(posted.some(m=>m.type==='error'));
   else assert.ok(posted.findIndex(m=>m.type==='selected')>=0&&posted.findIndex(m=>m.type==='selected')<posted.findIndex(m=>m.type==='creation-settled'));
  }finally{view.dispose();}
 }
});

test('background refresh keeps programming errors visible and ignores stale failures',async()=>{
 const posted=[],view=new BrowserController({},m=>posted.push(m));
 try{
  const version=view.generation;
  const fail=async()=>{throw new TypeError('invalid permission receipt');};
  await view.observeRefresh('permissions',version,fail);
  assert.deepEqual(posted,[{type:'error',text:'invalid permission receipt'}]);
  const late=view.observeRefresh('permissions',version,fail);
  view.stop();
  await late;
  assert.equal(posted.filter(m=>m.type==='error').length,1);
 }finally{view.dispose();}
});

test('browser clipboard receipts reflect completed writes without leaking source or errors',async()=>{
 const posted=[],writes=[];
 let finish;
 const controller=new BrowserController({},m=>posted.push(m),{copy:text=>{
  writes.push(text);
  if(writes.length===1)return new Promise(resolve=>{finish=resolve;});
  throw Error('sensitive platform message');
 }});
 const first=controller.command({type:'copy',text:'\t$$?\n',ticket:1});
 assert.deepEqual(posted,[]);
 await controller.command({type:'copy',text:'second',ticket:2});
 await controller.command({type:'copy',text:'x'.repeat(1048577),ticket:3});
 finish();await first;
 assert.deepEqual(writes,['\t$$?\n','second']);
 assert.deepEqual(posted,[{type:'copy-result',ticket:2,success:false},{type:'copy-result',ticket:3,success:false},{type:'copy-result',ticket:1,success:true}]);
});

test('failed older history restores retry without exposing errors or consuming the cursor',async()=>{
 const posted=[],cursors=[];
 const view=new BrowserController({async historyPage(session,limit,before){
   if(!before)return {messages:[{seq:2,id:'msg_2'}],has_more:true,next_before:'msg_2'};
   cursors.push(before);
   if(cursors.length===1)throw Error('Offline');
   return {messages:[{seq:1,id:'msg_1'}],has_more:false,next_before:null};
 }},value=>posted.push(value));
 try{
   view.session='session';await view.historyPager.select('session');
   await view.handle({type:'history-older'});
   assert.deepEqual(posted.at(-1),{type:'history-older-failed'});
   await view.handle({type:'history-older'});
   assert.deepEqual(cursors,['msg_2','msg_2']);
   assert.deepEqual(posted.at(-1).history.map(m=>m.seq),[1,2]);
 }finally{view.dispose();}
});

test('browser accepts queued Send while older history is stalled',async()=>{
 let release;
 const posted=[],items=[],client={
  historyPage:async(session,limit,before)=>{
   if(before)await new Promise(resolve=>release=resolve);
   return {messages:[before?{id:'msg_1',seq:1}:{id:'msg_2',seq:2}],has_more:!before,next_before:before?null:'msg_2'};
  },
  enqueueSessionInput:async(session_id,content,id)=>{
   const item={session_id,id,content,state:'queued'};items.push(item);return item;
  },sessionInbox:async()=>({items})
 };
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.model='model';view.health={agent_execution:true,session_inbox_dispatch:true};
 view.runs=[{id:'active',state:'running'}];view.runId='active';
 try{
  await view.historyPager.select('saved');
  const older=view.handle({type:'history-older'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(typeof release,'function');
  const send=view.handle({type:'send',expectedSession:'saved',ticket:'next',prompt:'Review the tests'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(posted.find(m=>m.ticket==='next'&&m.type==='submission-result')?.accepted,true);
  assert.equal(items.length,1);
  release();await Promise.all([older,send]);
  assert.equal(posted.find(m=>m.preserveOlder).history.length,2);
 }finally{release?.();view.dispose();}
});

test('literal slash Send uses the decoded text for receipt recovery and never invokes a command',async()=>{
 const posted=[],lookups=[],runs=[];
 const client={
  recoverSubmittedTurn:async(_,text)=>{lookups.push(text);},
  recoverQueuedInput:async(_,text)=>{lookups.push(text);},
  commands:async()=>assert.fail('unexpected discovery'),
  run:async(session,text)=>{
   runs.push(text);view.onSendDispatch(session,text,{checkRun:'id'});
   return {id:'id',session_id:session,state:'completed',parent_id:'',node_id:'',graph_root:false};
  },sessions:async()=>[{id:'saved',title:'Saved'}]
 };
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.health={agent_execution:true,dev_servers:true};view.readContext=async()=>{};
 try{
  const prompt='/review/security "名 字"';
  await view.handle({type:'send',prompt:'/'+prompt,ticket:'send'});
  assert.deepEqual(runs,[prompt]);assert.deepEqual(lookups,[prompt,prompt]);
  assert.ok(posted.some(m=>m.type==='submission-dispatched'&&m.ticket==='send'));
  assert.ok(posted.some(m=>m.type==='user'&&m.text===prompt));
  await view.handle({type:'send',prompt:'//SERVER\tstop 5173',ticket:'bad'});
  assert.equal(posted.find(m=>m.ticket==='bad').accepted,false);
  assert.deepEqual(lookups,[prompt,prompt]);assert.deepEqual(runs,[prompt]);
 }finally{view.dispose();}
});

test('literal slash queue recovery checks the exact original path without a second enqueue',async()=>{
 const posted=[],items=[],checks=[];
 const client={
  enqueueSessionInput:async(session_id,content,id)=>{
   const item={session_id,id,content,state:'queued'};items.push(item);return item;
  },sessionInbox:async()=>({items}),
  recoverQueuedInput:async(session,text,files,id)=>{checks.push([text,id]);if(id)return items.find(i=>i.id===id&&i.content===text);}
 };
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.health={agent_execution:true,session_inbox_dispatch:true};
 view.runs=[{id:'active',state:'running'}];view.runId='active';
 try{
  const text='/Users/me/目录 with spaces/file.cpp',prompt='/'+text;
  await view.handle({type:'send',prompt,ticket:'send'});
  assert.equal(items[0].content,text);
  await view.handle({type:'send',prompt,ticket:'check',checkQueue:items[0].id});
  assert.equal(posted.find(m=>m.ticket==='check'&&m.type==='submission-result').accepted,true);
  assert.deepEqual(checks,[[text,undefined],[text,items[0].id]]);assert.equal(items.length,1);
 }finally{view.dispose();}
});

test('browser recovery binds the reviewed tool and run and verifies the audit without replay',async()=>{
 const note='Reviewed the failed action and workspace.';
 for(const tool of ['xlang3_tool','mcp_tool','run_process']){
   const mcp=tool==='mcp_tool',worker=tool==='xlang3_tool';
   const method=worker?'reconcileWorker':mcp?'reconcileMcpError':'reconcileProcess';
   const audit={actor:'local-owner',note,acknowledges_possible_side_effects:true,reconciled_unix_ms:42};
   if(worker)audit.kind='retired_xlang_worker';
   const receipt=worker?{reason:'trusted_callable_effect_uncertain',operation_id:'op',worker_group_retired:true}:mcp?{reason:'mcp_peer_reported_tool_error'}:{process_tree_retired:true,output_artifact:{operation_id:'op',state:'complete'}};
   if(mcp)audit.kind='acknowledged_mcp_error';
   const valid={tool,id:'op',state:'failed',run_id:'run',result_json:JSON.stringify({...receipt,reconciliation:audit})};
   let reply=valid,count=0;
   const client=new BrowserSessionClient('http://127.0.0.1:60405',{requestSignal:()=>undefined,fetchImpl:async(url,options)=>{
     count++;
     assert.equal(url,'http://127.0.0.1:60405/v1/operations/op/reconcile');
     assert.equal(options.credentials,'same-origin');
     assert.equal(options.method,'POST');
     assert.deepEqual(JSON.parse(options.body),{note,expected_tool:tool,expected_run_id:'run',acknowledge_possible_side_effects:true});
     return {ok:true,json:async()=>reply};
   }});
   for(const id of [undefined,'','../bad'])assert.throws(()=>client[method]('op',note,id));
   assert.equal(count,0);
   assert.deepEqual(await client[method]('op',note,'run'),valid);
   for(const change of [{tool:'other'},{run_id:'other'},{id:'other'},{state:'uncertain'},{result_json:'bad'},
     ...[{actor:'other'},{note:'different'},{reconciled_unix_ms:0},{acknowledges_possible_side_effects:false}]
       .map(update=>({result_json:JSON.stringify({...receipt,reconciliation:{...audit,...update}})})),
     {result_json:JSON.stringify({reconciliation:audit})}]){
     const before=count;
     reply={...valid,...change};
     await assert.rejects(client[method]('op',note,'run'),/could not be confirmed/);
     assert.equal(count,before+1);
   }
 }
});

test('confirmed cancellation survives a disconnected browser queue refresh',async()=>{
 const item={id:'q1',session_id:'saved',content:'edit this',files:[{path:'src/example.js',folder_id:'root',name:'example.js'}],state:'queued',hold_reason:'previous_turn_failed'};
 const other={...item,id:'q2',content:'keep this'},posted=[];
 const client={cancelSessionInput:async()=>({state:'cancelled',id:item.id,session_id:'saved'}),
   sessionInbox:async()=>{throw Error('offline');}};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='saved';view.inbox=[item,other];
 try{
  await view.handle({type:'cancel-inbox',expectedSession:'saved',id:item.id,ticket:'remove'});
  assert.deepEqual(view.inbox,[other]);
  assert.deepEqual(posted.findLast(m=>m.type==='inbox').items,[other]);
  assert.deepEqual(posted.find(m=>m.type==='queued-input-cancelled').heldFiles,item.files);
  assert.deepEqual(posted.filter(m=>m.type==='queued-input-cancelled').map(m=>m.heldText),[item.content]);
  assert.ok(!posted.some(m=>m.type==='error'));
 }finally{view.dispose();}
});

test('browser rejects changed approval resources before saving a grant',async()=>{
 const proposal={id:'op',run_id:'run',workspace_id:'project',tool:'read_file',state:'awaiting_approval',
  arguments_json:'{}',result_json:'{}',resources:['src/a'],expires_unix_ms:Date.now()+60000};
 const posted=[],calls=[];
 const view=new BrowserController({operation:async()=>({...proposal,resources:['src/b']}),
  replySessionPermission:async(...args)=>calls.push(args)},item=>posted.push(item),{workspaceId:'project'});
 try{
  view.runId='run';view.session='session';view.publishOperations([proposal]);
  await view.handle({type:'decide',id:'op',decision:'allow',grantResource:true});
  assert.equal(calls.length,0);
  assert.ok(posted.some(item=>item.type==='error'&&item.text.includes('changed')));
 }finally{view.dispose();}
});
test('browser hides ambiguous approvals but preserves history from a previous workspace',()=>{
 const proposal={id:'op',run_id:'run',workspace_id:'project',tool:'read_file',state:'awaiting_approval',
  arguments_json:'{}',resources:['src/a'],expires_unix_ms:Date.now()+60000};
 const posted=[],view=new BrowserController({},item=>posted.push(item),{workspaceId:'project'});
 try{
  view.runId='run';view.session='session';
  const saved={...proposal,id:'old',workspace_id:'previous',state:'denied'};
  for(const invalid of [{workspace_id:'previous'},{workspace_id:undefined},{id:'op'},{id:'../bad'}]){
   view.publishOperations([saved,proposal,{...proposal,id:'second',...invalid}]);
   assert.deepEqual([...view.operations.keys()],['old']);
   assert.ok(posted.some(item=>item.type==='error'));
  }
  view.publishOperations([saved,proposal]);
  assert.deepEqual([...view.operations.keys()],['old','op']);
 }finally{view.dispose();}
});
for(const change of ['resource','grant_id','action','revoked','duplicate','current'])test('browser rechecks a conversation grant before saving · '+change,async()=>{
 const grant={action:'read_file',resource:'src/a',grant_id:'grant-one',grantable:true};
 const operation={id:'op',run_id:'older',workspace_id:'project',tool:'read_file',state:'awaiting_approval',
  arguments_json:'{}',result_json:'{}',resources:['src/a'],expires_unix_ms:Date.now()+60000};
 const proposal={...operation,agent_permission_request:grant},calls=[],posted=[];
 let requests=[proposal];
 const client={operation:async()=>operation,sessionPermissions:async session=>({session_id:session,requests}),
  replySessionPermission:async(...args)=>{calls.push(args);requests=[];}};
 const view=new BrowserController(client,item=>posted.push(item),{workspaceId:'project'});
 try{
  view.runId='other';view.session='session';await view.refreshSessionPermissions();
  if(change==='revoked')requests=[];
  else if(change==='duplicate')requests=[proposal,proposal];
  else if(change!=='current')requests=[{...proposal,agent_permission_request:{...grant,[change]:'different'}}];
  await view.handle({type:'decide',id:'op',decision:'allow',grantResource:true});
  if(change==='current')assert.deepEqual(calls,[['session','op','allow',true]]);
  else{
   assert.deepEqual(calls,[]);
   assert.ok(posted.some(item=>item.type==='error'&&item.text.includes('scope changed')));
  }
 }finally{view.dispose();}
});

test('discarding slow saved model discovery releases the browser command queue before the provider replies',async()=>{
 const posted=[],state={revision:1,active:'saved',profiles:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'original',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 let started,reply;
 const ready=new Promise(resolve=>{started=resolve;});
 const waiting=new Promise(resolve=>{reply=resolve;});
 const view=new BrowserController({providerProfiles:async()=>state,discoverProfileModels:()=>{started();return waiting;}},value=>posted.push(value));
 view.refreshCapabilities=async()=>{};
 view.readContext=async()=>{};
 try{
  const lookup=view.handle({type:'saveProviderKey',key:'',profile:'saved',route:'openai.responses'});
  await ready;
  let released=false;
  const discard=view.handle({type:'discardProviderKey'}).then(()=>{released=true;});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(released,'discard waited behind the provider');
  reply({models:[{id:'retired'}]});
  await Promise.all([lookup,discard]);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(view.profileController.choice(),undefined);
  assert.ok(!posted.some(m=>m.complete||JSON.stringify(m).includes('retired')));
 }finally{reply({models:[]});view.dispose();}
});

test('discard before dispatch suppresses a queued provider lookup and removes its key',async()=>{
 const view=new BrowserController({},()=>{});let calls=0;
 view.discover=async()=>{calls++;};view.refreshCapabilities=async()=>{};view.readContext=async()=>{};
 const message={type:'saveProviderKey',key:'fixture-unsent'};
 try{
  const first=view.handle(message);
  assert.equal(message.key,undefined);
  await Promise.all([first,view.handle({type:'discardProviderKey'})]);
  assert.equal(calls,0);
 }finally{view.dispose();}
});

for(const owned of [false,true])test('browser drains a failure first visible in the session run list, owned='+owned,async()=>{
 const active={id:'root',session_id:'session',state:'running',parent_id:'',graph_root:false};
 const terminal={...active,state:'failed'},posted=[];
 let settled=false;
 const events=async(id,cursor)=>settled&&!cursor?[{seq:1,run_id:id,kind:'run.failed',data:{reason:'provider_incomplete_action'}}]:[];
 const client={status:async()=>settled?terminal:active,events,treeEvents:events,ownedChildren:async()=>[],
  operations:async()=>[],history:async()=>[],runs:async()=>{settled=true;return [terminal];}};
 const view=new BrowserController(client,m=>posted.push(m));
 view.session='session';view.runId='root';view.runs=[active];view.health={owned_child_observation:owned};
 try{
  await view.poll();
  assert.equal(posted.findLast(m=>m.type==='status')?.text,'failed');
  assert.equal(posted.findLast(m=>m.type==='transcript')?.preserveLive,false);
  assert.equal(posted.filter(m=>m.type==='event'&&m.event.kind==='run.failed').length,1);
  await view.poll();
  assert.equal(posted.filter(m=>m.type==='event'&&m.event.kind==='run.failed').length,1);
 }finally{view.dispose();}
});

test('selection recovers once from expired history without replaying work or reviving stale selections',async()=>{
 for(const mode of ['recover','missing','repeat','switch','forbidden']){
  let reads=0,recoveries=0,models=0;
  const posted=[],sessions=[{id:'saved'}],client={
   runs:async()=>[],sessions:async()=>sessions,
   sessionModel:async()=>{models++;return {};},
   recoverHistoryConnection:async()=>{recoveries++;if(mode==='switch')view.stop();return mode!=='missing';}
  };
  const view=new BrowserController(client,x=>posted.push(x));
  try{
   view.health={provider_profile_admission:false,session_model_selection:true};
   view.refreshSessionPermissions=view.readSkills=view.readAgentSelection=view.refreshInbox=async()=>{};
   view.historyPager.select=async()=>{
    if(++reads===1||mode==='repeat')throw Object.assign(Error('missing'),{status:mode==='forbidden'?403:404});
    return {history:[{id:'msg_1'}]};
   };
   const selection=view.select('saved',undefined,{sessions});
   if(mode==='recover'||mode==='switch')await selection;
   else await assert.rejects(selection,/missing/);
   assert.equal(recoveries,mode==='forbidden'?0:1);
   assert.equal(reads,mode==='recover'||mode==='repeat'?2:1);
   assert.equal(models,reads);
   assert.equal(posted.filter(m=>m.type==='history').length,mode==='recover'?1:0);
  }finally{view.dispose();}
 }
});

test('idle browser renews a retired binding on the scheduled permission read without submitting work',async()=>{
 const old='1'.repeat(32),fresh='2'.repeat(32),posted=[];
 let active=old,opens=0,reads=0;
 const identity={connection_id:'local',profile_revision:1,server_id:'local-'+'a'.repeat(64),backend_generation:'generation',protocol_version:1,kind:'local'};
 const client=new BrowserSessionClient('http://127.0.0.1:8765',{fetchImpl:async(url,init)=>{
  const path=new URL(url).pathname,reply=(data,status=200)=>({ok:status===200,status,json:async()=>data});
  if(path==='/v1/health')return reply({local_connection_admission:1,local_connection_workspace:1,local_connection_permission_catalog:1});
  if(path==='/v1/connections')return reply({revision:1,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true}]});
  if(path==='/v1/connection-bindings'){opens++;return reply({binding_id:active,identity});}
  if(init.method==='DELETE')return reply({closed:true});
  assert.equal(init.method,'GET');
  if(path.includes(old)&&active===fresh)return reply({detail:'Resource not found'},404);
  assert.equal(path,'/v1/connection-bindings/'+active+'/sessions/saved/permissions');
  reads++;
  return reply({binding:identity,session_id:'saved',requests:[]});
 }});
 await client.health();
 const view=new BrowserController(client,msg=>posted.push(msg));
 try{
  view.session='saved';
  await view.refreshSessionPermissions();
  active=fresh;
  const schedule=global.setTimeout;
  let tick;
  try{global.setTimeout=callback=>{tick=callback;};view.schedulePermissionRefresh();}
  finally{global.setTimeout=schedule;}
  await tick();
  assert.equal(opens,2);assert.equal(reads,2);
  assert(!posted.some(m=>m.type==='error'));
 }finally{view.dispose();}
});

test('browser dispatch review checks the observed action and requires a failed audited result',async()=>{
 const operation={id:'op',run_id:'run',workspace_id:'workspace',tool:'mcp_tool',state:'uncertain',
   arguments_json:JSON.stringify({peer_tool:'browser_use',server_config_id:'browser-1-2-3'}),
   result_json:JSON.stringify({reason:'unexpected_mcp_dispatch_failure'})};
 const calls=[],message={type:'review-browser-dispatch',id:'op',note:'Reviewed the shared browser tab.'};
 let current=operation,polls=0,kind='wrong';
 const view=new BrowserController({operation:async()=>current,reviewBrowserDispatch:async(...args)=>{
   calls.push(args);
   return {...operation,state:'failed',result_json:JSON.stringify({reconciliation:{kind}})};
 }},()=>{});
 view.runId='run';view.runs=[{id:'run',state:'failed'}];view.operations.set('op',operation);
 view.poll=async()=>{polls++;};
 try{
   current={...operation,arguments_json:'{}'};
   await view.handle(message);assert.equal(calls.length,0);
   current=operation;await view.handle(message);assert.equal(polls,0);
   kind='reviewed_browser_dispatch';await view.handle(message);assert.equal(polls,1);
   assert.deepEqual(calls.at(-1),['op',message.note,'run']);
 }finally{view.dispose();}
});

test('model wait checks are read-only, single-flight and scoped to the selected run',async()=>{
 const posted=[],calls=[];let finish;
 const view=new BrowserController({status:id=>{calls.push(id);return new Promise(resolve=>{finish=resolve;});}},m=>posted.push(m));
 view.session='session';view.runId='root';view.runs=[{id:'root',state:'running'}];
 const check={type:'check-model-wait',run_id:'root',attempt_id:'a'.repeat(32)};
 const first=view.handle(check);
 await view.handle(check);
 assert.deepEqual(calls,['root']);
 finish({id:'root',session_id:'session',state:'running'});await first;
 assert.deepEqual(posted,[{...check,type:'model-wait-status',confirmed:true}]);
 const late=view.handle(check);
 view.runId='other';
 finish({id:'root',session_id:'session',state:'running'});await late;
 assert.equal(posted.length,1);
 view.dispose();
});

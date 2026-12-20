'use strict';
// Deterministic VS Code API/HTTP fixtures test host-controller behavior only.
// This is not an actual IDE rendering test, native engine test or live inference.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const installed=process.env.XMIND_TEST_RENDERER_ROOT;
const entry=path.join(installed?fs.realpathSync(installed):path.resolve(__dirname,'..'),'extension.js');
const requireExtension=require('node:module').createRequire(entry);
const { actionError,BackendClient,SessionHistoryPager,backendOrigin,validateToken,validateEditInspection,providerEnrollmentWire,ProviderProfileController,reconcileTerminal,observeOwnedRun,observeGraphTree,validatePlanObservation,validatePlanInputText,ContextViewController,validateGraphContext,SkillViewController,AgentSelectionController,EventStreamSubscription,eventRequiresSnapshot,McpAuthorizationController,decodeChatPrompt,parseWorkspaceCommand,QueuedRunSelection,ApprovalHistory } = requireExtension('./client');
const {planFixture,inputMessage,nestedWaitPlanFixture}=require('./plan-fixture');

function harness(options={}) {
  const token='synthetic-extension-host-access-token';
  const commands=new Map(),secrets=new Map(),requests=[],views=[],connectCalls=[],intervals=new Map(),streams=[],scheduledTasks=[],vcsInitializations=[],information=[],openedDocuments=[],shownDocuments=[];
  const state=new Map(),errors=[],comparisons=[],bootstrapTasks=[],ready=[],previewFailures=[],warnings=[],languageServerEditorCalls=[],backendUpgradeRequests=[];let documentProvider;
  let pendingHistory;
  let pendingOperation;
  let operations=options.operations||[];
  let sidebarProvider,folderListener,saveListener,configurationListener,gitTreeProvider;const backendOwners=[];
  const renameRequests=[],forkRequests=[],decisions=[],sessionPermissionReplies=[],providerRequests=[],discoveryRequests=[],connectionUpdates=[],inputPrompts=[],pickers=[],graphRequests=[],humanInputs=[],planInputs=[],planResumes=[],contextRequests=[],graphResumes=[],commandRequests=[],restoreRequests=[];
  const transcript=[{seq:1,role:'user',data:{content:'Earlier user prompt'}},{seq:2,role:'assistant',data:{content:'Persisted synthetic response'}}];
  const inboxItems=options.inboxItems||[];
  const pagedHistory=async value=>({messages:(await value).map((message,index)=>({...message,id:message.id||`msg_${message.seq??index+1}`})),has_more:false,next_before:null});
  const profileResponse=async(callback)=>{try{const data=await callback();return{ok:true,status:200,json:async()=>data};}catch(error){if(!Number.isInteger(error.status))throw error;return{ok:false,status:error.status,json:async()=>({detail:error.message})};}};
  const fetchImpl=async (url,requestOptions)=>{
    assert.equal(requestOptions.headers.Authorization,`Bearer ${token}`);
    const target=new URL(url);requests.push(target.pathname+target.search);
    if(target.pathname==='/v1/workspace'){const owner=backendOwners[0];assert.ok(owner);return {ok:true,json:async()=>owner.metadata};}
    if(target.pathname==='/v1/workspace/commands')return {ok:true,json:async()=>options.commandCatalogue||{commands:[{id:'review/security',description:'Synthetic workspace command'}]}};
    if(target.pathname==='/v1/workspace/membership'){const owner=backendOwners[0];assert.ok(owner);return {ok:true,json:async()=>options.workspaceMembership||({workspace_id:owner.metadata.workspace_id,revision:1,primary_folder_id:owner.metadata.workspace_id,folders:[{folder_id:owner.metadata.workspace_id,root:owner.metadata.root}]})};}
    if(target.pathname==='/v1/vcs/status')return{ok:true,json:async()=>options.vcsStatus||[]};
    if(target.pathname==='/v1/workspaces/add'){const body=JSON.parse(requestOptions.body),owner=backendOwners[0];assert.equal(body.workspace_id,owner.metadata.workspace_id);assert.equal(body.root,options.workspaceFolderToAdd||'D:\\Shared');return {ok:true,json:async()=>({workspace_id:owner.metadata.workspace_id,revision:2,primary_folder_id:owner.metadata.workspace_id,folders:[{folder_id:owner.metadata.workspace_id,root:owner.metadata.root},{folder_id:'windows-local-file-v1:2:shared',root:body.root}]})};}
    if(target.pathname==='/v1/vcs/init'){vcsInitializations.push(JSON.parse(requestOptions.body));return {ok:true,status:204,json:async()=>{throw new Error('204 responses have no JSON body');}};}
    if(target.pathname==='/v1/connections'){
      if(requestOptions.method!=='POST')return {ok:true,json:async()=>options.connectionCatalog||{revision:1,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true}]}};
      const body=JSON.parse(requestOptions.body);connectionUpdates.push(body);const revision=(options.connectionCatalog?.revision||1)+1;
      options.connectionCatalog={revision,active_id:'local',profiles:body.profiles.map(profile=>profile.kind==='local'?{...profile,revision:1,status:'connected',command_routing:true,authenticated:true}:{...profile,revision,status:'not_connected',command_routing:false,authenticated:false})};
      return {ok:true,json:async()=>options.connectionCatalog};
    }
    if(target.pathname==='/v1/vcs/status')return {ok:true,json:async()=>options.vcsStatus||[]};
    if(target.pathname==='/v1/vcs/base')return {ok:true,json:async()=>options.vcsBase??null};
    if(target.pathname==='/v1/vcs/diff')return {ok:true,json:async()=>options.vcsDiff||[]};
    if(target.pathname.startsWith('/v1/mcp/authorization/'))return options.mcp?{ok:true,json:async()=>options.mcp(target.pathname,requestOptions)}:{ok:false,status:404,json:async()=>({detail:'Synthetic backend has no MCP login API'})};
    if(target.pathname==='/v1/mcp/resources')return {ok:true,json:async()=>options.mcpResources||{servers:[],resources:[],templates:[]}};
    const permissionRoute=target.pathname.match(/^\/v1\/sessions\/([A-Za-z0-9_-]+)\/permissions(?:\/([A-Za-z0-9_-]+)\/reply)?$/);
    if(permissionRoute){const session=permissionRoute[1],requestId=permissionRoute[2];if(!requestId)return {ok:true,json:async()=>({session_id:session,requests:options.sessionPermissions||[]})};const body=JSON.parse(requestOptions.body);sessionPermissionReplies.push({session_id:session,request_id:requestId,...body});if(options.permissionOperation?.id===requestId){options.permissionOperation={...options.permissionOperation,state:body.decision==='allow'?'ready':'denied',decision_actor:'fixture-controller'};options.sessionPermissions=(options.sessionPermissions||[]).filter(item=>item.id!==requestId);return {ok:true,json:async()=>options.permissionOperation};}return {ok:false,status:404,json:async()=>({detail:'No fixture permission request'})};}
    const inboxRoute=target.pathname.match(/^\/v1\/sessions\/([A-Za-z0-9_-]+)\/inbox(?:\/([A-Za-z0-9_-]+))?$/);
    if(inboxRoute){
      const session=inboxRoute[1],id=inboxRoute[2];
      if(requestOptions.method==="GET"&&id&&options.cancelReceipt){options.inboxReadError=Error("offline");return {ok:true,json:async()=>options.cancelReceipt};}
      if(requestOptions.method==='GET'&&options.archivedClaim){
        const {content,...receipt}=options.archivedClaim;
        if(id===receipt.id)return {ok:true,json:async()=>receipt};
        if(target.searchParams.get('claimed_id')===receipt.id)return {ok:true,json:async()=>({items:[options.archivedClaim]})};
      }
      if(requestOptions.method==='GET'){if(options.inboxReadError)throw options.inboxReadError;return {ok:true,json:async()=>({items:inboxItems.filter(item=>item.session_id===session)})};}
      if(requestOptions.method==='POST'&&options.inboxFull)
        return {ok:false,status:503,json:async()=>({detail:'Agent queue is full'})};
      if(requestOptions.method==='POST'){const body=JSON.parse(requestOptions.body),item={id:body.id||'inbox-fixture',session_id:session,content:body.content,state:'queued',created_ms:Date.now(),workspace_id:body.expected_workspace_id,workspace_revision:body.expected_workspace_revision??1,...(body.files?{files:body.files}:{})};inboxItems.push(item);if(options.queueReply)await options.queueReply;if(options.dropQueueResponse)throw new TypeError("Dropped after saving");return {ok:true,status:202,json:async()=>item};}
      if(requestOptions.method==='DELETE'){const index=inboxItems.findIndex(item=>item.id===id&&item.session_id===session&&item.state==='queued');if(index>=0)inboxItems.splice(index,1);return {ok:true,status:204,json:async()=>({})};}
    }
    const commandRoute=target.pathname.match(/^\/v1\/sessions\/([A-Za-z0-9_-]+)\/commands$/);
    if(commandRoute&&requestOptions.method==='POST'){const body=JSON.parse(requestOptions.body);commandRequests.push(body);const run=options.commandRun||{id:'command-run',session_id:commandRoute[1],state:'queued',graph_root:false,parent_id:'',node_id:''};options.runs=[run];return {ok:true,status:202,json:async()=>run};}
    let data;
    if(target.pathname.endsWith('/context/compact')){const body=JSON.parse(requestOptions.body);contextRequests.push(body);options.contextRecord={...options.contextRecord,head_revision:options.contextRecord.head_revision+1};data={id:body.id,state:'pending'};}
    else if(target.pathname.includes('/context/requests/'))data={id:target.pathname.split('/').at(-1),state:'completed'};
    else if(target.pathname.endsWith('/context'))data=await (options.contextRead?options.contextRead():options.contextRecord);
    else if(target.pathname.endsWith('/resume')&&target.pathname.startsWith('/v1/graph-runs/')){graphResumes.push(JSON.parse(requestOptions.body));data=options.graphRoot.run;}
    else if(target.pathname==='/v1/agent/planning')data={enabled:true,tools:['inspect_plan','plan_tasks','revise_plan']};
    else if(options.plan&&target.pathname===`/v1/runs/${options.plan.run.id}/plan`)data=options.planRead?await options.planRead():options.plan;
    else if(options.plan&&[...options.plan.questions,...options.plan.nested_plans.flatMap(owner=>owner.questions)].some(question=>target.pathname===`/v1/runs/${options.plan.run.id}/plan/human/${question.id}`)){planInputs.push(JSON.parse(requestOptions.body));data={...options.plan.run,state:'running'};}
    else if(options.plan&&target.pathname===`/v1/runs/${options.plan.run.id}/plan/resume`){planResumes.push(JSON.parse(requestOptions.body));data={...options.plan.run,state:'running'};}
    else if(target.pathname==='/v1/provider/profiles')return options.profileRegistry?{ok:true,json:async()=>requestOptions.method==='POST'?options.profileSave(JSON.parse(requestOptions.body)):options.profileRegistry()}:{ok:false,status:404,json:async()=>({detail:'Legacy backend has no profile API'})};
    if(data!==undefined)return {ok:true,json:async()=>data};
    if(target.pathname==='/v1/provider/profiles/models')return profileResponse(async()=>({models:options.profileDiscovery?await options.profileDiscovery(JSON.parse(requestOptions.body)):options.profileModels||options.catalogue.models}));
    if(target.pathname==='/v1/provider/profiles/select')return profileResponse(()=>options.profileSelect(JSON.parse(requestOptions.body)));
    if(target.pathname==='/v1/runs'&&options.onAdmission)return options.onAdmission(JSON.parse(requestOptions.body));
    if(target.pathname==='/v1/health') data=options.health||{agent_execution:true,status:'ok'};
    else if(target.pathname==='/v1/graphs')data={graphs:options.graphs||[]};
    else if(target.pathname==='/v1/graph-runs'){
      graphRequests.push(JSON.parse(requestOptions.body));data=options.graphRoot.run;
    }
    else if(target.pathname.startsWith('/v1/graph-runs/')){
      const root=options.graphRecords?.[target.pathname.split('/')[3]]||options.graphRoot;assert.ok(root,'Graph fixture must be explicit');assert.equal(target.pathname.split('/')[3],root.run.id);
      if(target.pathname.endsWith('/events'))data=target.search==='?after=0'?(options.graphEvents||[]):[];
      else if(target.pathname.endsWith('/history'))data=options.childHistory||[];
      else if(target.pathname.endsWith('/children'))data=options.graphChildBatches?.[root.run.id]||options.graphChildren||[];
      else if(target.pathname.includes('/human/')){humanInputs.push(JSON.parse(requestOptions.body));data=options.graphInputResult||root;}
      else data=root;
    }
    else if(target.pathname==='/v1/models') {
      if(options.legacyCatalogue) return {ok:false,status:404,json:async()=>({detail:'Resource not found'})};
      data=options.catalogue||{default_model:'synthetic-host-default',models:[{id:'synthetic-host-default'},{id:'synthetic-host-alternate'}]};
    }
    else if(target.pathname==='/v1/provider/models'){
      discoveryRequests.push(JSON.parse(requestOptions.body));
      if(options.discoveryError || (options.rejectSavedKey && !discoveryRequests.at(-1).api_key))return {ok:false,status:502,json:async()=>({detail:'Model discovery provider returned HTTP 401'})};
      data=await (options.discoveredModels||{models:[{id:'fixture-other'},{id:'fixture-model'}]});
    }
    else if(target.pathname==='/v1/provider/configuration'){
      if(requestOptions.method==='POST'){
        const value=JSON.parse(requestOptions.body);providerRequests.push(value);options.health={agent_execution:true,status:'ok'};options.catalogue={default_model:value.model,models:[{id:value.model}]};data={...options.providerSetup,revision:options.providerSetup.revision+1,configured:true,model:value.model};
      }else data=options.providerSetup;
    }
    else if(target.pathname==='/v1/sessions/active') data={data:options.activeSessions||{}};
    else if(target.pathname==='/v1/sessions'&&requestOptions.method==='POST'&&options.firstSession){
      data=options.firstSession;options.sessions=[data];
    }
    else if(target.pathname==='/v1/sessions'&&requestOptions.method==='POST'&&options.rejectCreation)
      return {ok:false,status:409,json:async()=>({detail:'Creation rejected'})};
    else if(target.pathname==='/v1/sessions') data=options.deletedSession?[]:(options.sessions||[{id:'saved',title:options.savedTitle||'Saved session'},...(options.createdFork?[{id:'forked',title:'Saved session (fork #1)'}]:[])]);
    else if(target.pathname==='/v1/sessions/saved'&&requestOptions.method==='DELETE'){options.deletedSession=true;return {ok:true,status:204,json:async()=>{throw Error('A 204 response must not be decoded as JSON');}};}
    else if(target.pathname==='/v1/sessions/saved/fork'){const body=JSON.parse(requestOptions.body);forkRequests.push(body);options.createdFork=true;data={id:'forked',title:'Saved session (fork #1)',parent_id:'saved',fork:{session_id:'saved',boundary_type:'before',message_id:body.before}};}
    else if(target.pathname==='/v1/sessions/forked/messages') data=await pagedHistory(transcript);
    else if(target.pathname==='/v1/sessions/forked/runs') data=[];
    else if(target.pathname==='/v1/sessions/saved/title'){const value=JSON.parse(requestOptions.body);renameRequests.push(value);if(options.renameConflict)return {ok:false,status:409,json:async()=>({detail:'Title changed'})};options.savedTitle=value.title;data={id:'saved',title:value.title};}
    else if(target.pathname==='/v1/sessions/saved/messages') data=options.historyPage?await options.historyPage(target):await pagedHistory(pendingHistory?pendingHistory:transcript);
    else if(target.pathname==='/v1/sessions/saved/history') data=pendingHistory?await pendingHistory:transcript;
    else if(target.pathname==='/v1/sessions/saved/runs') data=options.runs||[{id:'finished',state:options.running?'running':'completed'}];
    else if(/^\/v1\/sessions\/[A-Za-z0-9_-]+\/messages$/.test(target.pathname)) data=await pagedHistory(transcript);
    else if(/^\/v1\/sessions\/[A-Za-z0-9_-]+\/runs$/.test(target.pathname)) data=[];
    else if(options.ownedChildren&&target.pathname.endsWith('/children'))data=options.ownedChildren;
    else if(options.ownedChildren&&target.pathname.includes('/children/')&&target.pathname.endsWith('/history')){const child=options.ownedChildren.find(value=>value.run.id===target.pathname.split('/')[5]);assert.ok(child);assert.equal(target.pathname.split('/')[3],child.run.parent_id);data=options.ownedHistories?.[child.run.id]||[];}
    else if(options.ownedChildren&&target.pathname.endsWith('/tree-events'))data=target.search==='?after=0'?(options.treeEvents||[]):[];
    else if(options.ownedChildren?.some(child=>target.pathname==='/v1/runs/'+child.run.id+'/operations'))data=[];
    else if(options.graphChildren?.some(child=>target.pathname==='/v1/runs/'+child.id+'/operations'))data=operations;
    else if(options.runs && /^\/v1\/runs\/[^/]+(?:\/operations|\/events)?$/.test(target.pathname)) {
      const id=target.pathname.split('/')[3],run=options.runs.find(item=>item.id===id);assert.ok(run,'Host must request only selected-session runs');
      data=target.pathname.endsWith('/operations')?(options.operationsByRun?.[id]||[]):target.pathname.endsWith('/events')?(target.search==='?after=0'?[{seq:1,kind:'run.'+run.state,data:{}}]:[]):run;
      if(options.finishDuringStatus){
        if(data===run)options.runs=[{...run,state:'failed'}];
        if(target.pathname.endsWith('/events')&&target.search==='?after=1'&&run.state==='failed')
          data=[{seq:2,run_id:id,kind:'run.failed',data:{reason:'provider_incomplete_action'}}];
      }
    }
    else if(target.pathname==='/v1/runs/finished/cancel'){
      assert.equal(requestOptions.method,'POST');
      if(options.cancelGate)await options.cancelGate;
      data={id:'finished',cancellation_requested:true};
    }
    else if(target.pathname==='/v1/runs/finished') data={id:'finished',state:options.running?'running':'completed'};
    else if(options.graphChildren?.some(child=>target.pathname==='/v1/runs/'+child.id+'/operations'))data=operations;
    else if(target.pathname==='/v1/runs/finished/operations') data=operations;
    else if(target.pathname===`/v1/operations/${options.permissionOperation?.id}`)data=options.permissionOperation;
    else if(target.pathname===`/v1/operations/${operations[0]?.id||'edit'}`) data=pendingOperation?await pendingOperation:operations[0];
    else if(target.pathname===`/v1/operations/${operations[0]?.id}/restore`){assert.equal(requestOptions.method,'POST');const body=JSON.parse(requestOptions.body);restoreRequests.push(body);assert.equal(body.session_id,'saved');options.runs=[...(options.runs||[{id:'finished',state:'completed',parent_id:'',node_id:'',graph_root:false}]),options.restoreRun];data=options.restoreRun;}
    else if(/^\/v1\/operations\/[A-Za-z0-9_-]+\/inspection$/.test(target.pathname)) data=await options.inspection;
    else if(target.pathname===`/v1/operations/${operations[0]?.id}/a2a/inspect`){assert.equal(requestOptions.method,'POST');assert.deepEqual(JSON.parse(requestOptions.body),options.includeA2aArtifacts?{include_artifacts:true}:{});data=options.a2aInspection;}
    else if(target.pathname===`/v1/operations/${operations[0]?.id}/a2a/resubscribe`){assert.equal(requestOptions.method,'POST');assert.deepEqual(JSON.parse(requestOptions.body),{});data=options.a2aResubscription;}
    else if(target.pathname===`/v1/operations/${operations[0]?.id}/a2a/cancel`){assert.equal(requestOptions.method,'POST');assert.deepEqual(JSON.parse(requestOptions.body),{});data=options.a2aCancellation;}
    else if(target.pathname===`/v1/operations/${operations[0]?.id}/a2a/follow-up`){assert.equal(requestOptions.method,'POST');assert.deepEqual(JSON.parse(requestOptions.body),{sequence:1,message:'Need the missing detail'});data=options.a2aFollowUp;}
    else if(target.pathname==='/v1/operations/edit/decision') {
      const body=JSON.parse(requestOptions.body);decisions.push(body);
      operations=[{...operations[0],state:body.decision==='allow'?'ready':'denied',decision_actor:'fixture-controller'}];data=operations[0];
    }
    else if(target.pathname==='/v1/runs/finished/events') data=target.search==='?after=0'?[{seq:1,kind:'run.completed',data:{}}]:[];
    else throw new Error(`Unexpected native route ${target.pathname}`);
    return {ok:true,json:async()=>data};
  };
  class TestClient extends BackendClient {
    constructor(url,provider) {super(url,provider,fetchImpl);}
    events(id,after){return options.runEvents?options.runEvents(id,after):super.events(id,after);}
    // Explicit synthetic transport boundary. Production shared subscription
    // still owns retirement and cursor acknowledgement in these host fixtures.
    eventStream(id,options){return new Promise(resolve=>streams.push({id,options,resolve}));}
  }
  class TestEventEmitter{
    listeners=[];
    event=listener=>{this.listeners.push(listener);return{dispose:()=>{this.listeners=this.listeners.filter(value=>value!==listener);}};};
    fire(value){for(const listener of this.listeners)listener(value);}
  }
  class TestTreeItem{constructor(label,collapsibleState){this.label=label;this.collapsibleState=collapsibleState;}}
  const vscode={
    env:{clipboard:{writeText:options.writeClipboard}},
    CancellationTokenSource:class{
      token={onCancellationRequested:fn=>{this.notify=fn;}};
      cancel(){this.notify?.();}
      dispose(){this.notify=undefined;}
    },
    ExtensionMode:{Development:2},ConfigurationTarget:{Global:1},
    EventEmitter:TestEventEmitter,TreeItem:TestTreeItem,TreeItemCollapsibleState:{None:0,Expanded:2},ThemeIcon:class{constructor(id){this.id=id;}},
    Uri:{joinPath:(root,...parts)=>[root,...parts].join('/'),parse:value=>({toString:()=>value})},
    workspace:{isTrusted:true,workspaceFolders:options.workspaceFolders||[{name:'TestProj',uri:{fsPath:'D:\\TestProj',toString:()=> 'file:///D:/TestProj'}}],onDidChangeWorkspaceFolders:callback=>{folderListener=callback;return {dispose(){}};},onDidSaveTextDocument:callback=>{saveListener=callback;return{dispose(){}};},onDidChangeConfiguration:callback=>{configurationListener=callback;return{dispose(){}};},getConfiguration:()=>({get:()=> 'http://localhost:8765',update:async()=>{}}),openTextDocument:async options=>{openedDocuments.push(options);return {language:options.language,getText:()=>options.content};},registerTextDocumentContentProvider:(scheme,provider)=>{assert.equal(scheme,'xmind-review');documentProvider=provider;return {dispose(){}};}},
    ViewColumn:{Beside:2},
    commands:{registerCommand:(name,callback)=>{commands.set(name,callback);return {dispose(){}};},
      executeCommand:async (name,...args)=>{if(name==='vscode.diff'){comparisons.push(args);return;}if(['workbench.view.extension.xmind','workbench.view.explorer'].includes(name))return;if(commands.has(name))return await commands.get(name)(...args);assert.equal(name,'xmind.workspace.focus');if(options.clearEditorOnSidebar)vscode.window.activeTextEditor=undefined;sidebarProvider.resolveWebviewView(makeView());}},
    window:{activeTextEditor:options.editor,showOpenDialog:async()=>options.selectedFiles||[],showQuickPick:async(items,settings)=>{pickers.push({items,settings});const label=options.quickPickLabels?.length?options.quickPickLabels.shift():(options.quickPickLabel??options.modelInput);return items.find(item=>item.label===label);},showInputBox:async (prompt,cancellation)=>{inputPrompts.push(prompt);if(options.waitForServerToken&&prompt.title==='xMind Server authentication')return options.waitForServerToken(cancellation);if(options.cancelToken)return undefined;if(prompt.title==='xMind: OpenAI API key'){assert.equal(prompt.password,true);return options.keyInput;}if(prompt.title==='xMind: Git base reference'){assert.notEqual(prompt.password,true);return options.baseInput;}assert.equal(prompt.password,true);return token;},showTextDocument:async(document,settings)=>{shownDocuments.push({document,settings});return {};},showErrorMessage:message=>{errors.push(message);return options.errorChoice;},showInformationMessage:message=>{information.push(message);return undefined;},showWarningMessage:async(message,...choices)=>{warnings.push({message,choices});return typeof options.cancelChoice==='function'?await options.cancelChoice():options.cancelChoice;},
      registerWebviewViewProvider:(id,provider)=>{assert.equal(id,'xmind.workspace');sidebarProvider=provider;return {dispose(){}};},
      registerTreeDataProvider:(id,provider)=>{assert.equal(id,'xmind.gitChanges');gitTreeProvider=provider;return{dispose(){}};}}
  };
  function makeView(){
        const view={posted:[],showCalls:0,webview:{html:'',cspSource:'https://fixture-webview',asWebviewUri:uri=>({toString:()=>uri}),postMessage:message=>{view.posted.push(message);return Promise.resolve(true);},
          onDidReceiveMessage:callback=>{view.receive=callback;return {dispose(){}};}},
          onDidDispose:callback=>{view.close=callback;return {dispose(){}};},show(){view.showCalls++;}};
        view.htmlAssignments=[];
        Object.defineProperty(view.webview,'html',{get(){return this.currentHtml||'';},set(value){this.currentHtml=value;view.htmlAssignments.push(value);}});
        views.push(view);return view;
      }
  const context={extensionMode:options.bootstrap?2:1,extensionUri:'https://fixture-extension',subscriptions:[],secrets:{get:async key=>secrets.get(key),store:async (key,value)=>{secrets.set(key,value);}},
    workspaceState:{get:key=>state.get(key),update:async (key,value)=>{state.set(key,value);}}};
  state.set('agentflow.session',options.initialSessionRecord||{url:'http://127.0.0.1:8765',id:options.initialSessionId||'saved'});
  // Native ownership is a separate mock boundary here. Its actual host lifecycle
  // and authenticated HTTP admission races are exercised in workspace-backend.
  class TestWorkspaceBackend{
    constructor(_vscode,_context,_resolve,dependencies={}){this.epoch=0;this.active=undefined;this.progress=dependencies.onProgress;}
    invalidate(){this.epoch++;this.active=undefined;}
    dispose(){this.invalidate();}
    async selectedFolder(){return {folder:vscode.workspace.workspaceFolders[0]};}
    signature(){return JSON.stringify(vscode.workspace.workspaceFolders.map(folder=>folder.uri.toString()));}
    requestBackendUpgrade(){backendUpgradeRequests.push(this.epoch);}
    stateFields(){return options.stateScope;}
    async connect(){connectCalls.push(this.epoch);const root=vscode.workspace.workspaceFolders[0].uri.fsPath,epoch=this.epoch;if(options.startupProgress)this.progress?.({elapsedMs:options.startupProgress,root,processId:1234});await options.beforeConnect?.(root);if(epoch!==this.epoch)throw new Error('Workspace changed while preparing its backend');let owner=backendOwners.find(value=>value.metadata.root===root);if(!owner){owner={origin:'http://127.0.0.1:'+(8765+backendOwners.length),metadata:{configured:true,root,workspace_id:(root.startsWith('/')?'posix':'windows')+'-local-file-v1:1:'+backendOwners.length,authority_id:'b'.repeat(32)}};backendOwners.push(owner);await context.secrets.store('xmind.auth:'+owner.origin,token);}this.active={...owner,canonical:root,roots:vscode.workspace.workspaceFolders.map(value=>({name:value.name,fsPath:value.uri.fsPath})),epoch:this.epoch,backendChangePending:options.backendChangePending===true};return this.active;}
    async attach(origin,credential){options.onAttach?.(origin,credential);return this.connect();}
    async refreshAuthority(){return options.refreshAuthority?.(this.active)??false;}
    async prepare(){if(!this.active)throw new Error('Workspace disconnected');return {origin:this.active.origin,epoch:this.epoch,fields:{expected_workspace_id:this.active.metadata.workspace_id,expected_workspace_authority_id:this.active.metadata.authority_id}};}
    assert(ticket){if(!this.active||ticket.epoch!==this.epoch||ticket.origin!==this.active.origin)throw new Error('Workspace changed');}
  }
  class TestLanguageServerEditor{
    constructor(vscode,workspaceBackend){this.vscode=vscode;this.workspaceBackend=workspaceBackend;}
    async connect(client){languageServerEditorCalls.push({type:'connect',client});}
    disconnect(){languageServerEditorCalls.push({type:'disconnect'});}
    dispose(){languageServerEditorCalls.push({type:'dispose'});}
  }
  let intervalID=0;
  const sandbox={module:{exports:{}},URL,require:name=>name==='vscode'?vscode:name==='./client'?{copyToClipboard:requireExtension('./client').copyToClipboard,actionError,BackendClient:TestClient,SessionHistoryPager,backendOrigin,validateToken,validateEditInspection,providerEnrollmentWire,ProviderProfileController,reconcileTerminal,observeOwnedRun,observeGraphTree,validatePlanObservation,validatePlanInputText,ContextViewController,validateGraphContext,SkillViewController,AgentSelectionController,EventStreamSubscription,eventRequiresSnapshot,McpAuthorizationController,decodeChatPrompt,parseWorkspaceCommand,QueuedRunSelection,ApprovalHistory}:name==='./webview'?require('../webview'):requireExtension(name),
    setTimeout:(callback,delay)=>{bootstrapTasks.push(callback);scheduledTasks.push({callback,delay});return scheduledTasks.length;},clearTimeout(){},setInterval:callback=>{const id=++intervalID;intervals.set(id,callback);return id;},clearInterval:id=>intervals.delete(id)};
  if(options.bootstrap)sandbox.process={env:{XMIND_UI_BACKEND_ORIGIN:'http://localhost:8765',XMIND_UI_BOOTSTRAP_TOKEN:token,XMIND_UI_READY_FILE:'labeled-fixture-marker'}};
  const originalRequire=sandbox.require;sandbox.require=name=>name==='./workspace-backend'?{WorkspaceBackend:TestWorkspaceBackend,machineSetting:(_,key)=>key==='backendMode'&&options.external?'external':key==='backendUrl'?(options.backendUrl??'http://localhost:8765'):key==='openOnStartup'&&options.openOnStartup===true?true:undefined}:name==='./language-server-editor'?{LanguageServerEditor:TestLanguageServerEditor}:name==='./native-runtime'?{resolveNativeRuntime:async()=>{throw new Error('No actual runtime in mocked host');}}:name==='./editor-selection'?{captureEditorSelection:options.captureSelection??require('../editor-selection').captureEditorSelection}:name==='./browser-view'?require('../browser-view'):name==='./terminal'?require('../terminal'):name==='./patch-review'?require('../patch-review'):name==='./edit-review'?require('../edit-review'):name==='./git-changes-tree'?require('../git-changes-tree'):name==='node:fs'?{writeFileSync:(file,data)=>{const value=JSON.parse(data);if(file==='labeled-fixture-marker')ready.push(value);else previewFailures.push(value);}}:originalRequire(name);
  if(options.now)sandbox.Date=class extends Date{static now(){return options.now();}};
  vm.runInNewContext(fs.readFileSync(entry,'utf8'),sandbox,{filename:'extension.js'});
  const activation=sandbox.module.exports.activate(context);
  return {token,commands,secrets,requests,views,connectCalls,intervals,streams,scheduledTasks,state,errors,warnings,information,vcsInitializations,openedDocuments,shownDocuments,context,renameRequests,forkRequests,decisions,sessionPermissionReplies,comparisons,activation,bootstrapTasks,ready,previewFailures,providerRequests,discoveryRequests,connectionUpdates,inputPrompts,pickers,graphRequests,humanInputs,planInputs,planResumes,contextRequests,graphResumes,commandRequests,restoreRequests,languageServerEditorCalls,bootstrapEnvironment:sandbox.process?.env,reviewText:uri=>documentProvider.provideTextDocumentContent(uri),gitTreeProvider:()=>gitTreeProvider,
    resolveSidebarView(){const view=makeView();sidebarProvider.resolveWebviewView(view);return view;},
    backendOwners,backendUpgradeRequests,saveDocument(document={}){return saveListener?.(document);},changeWorkspace(fsPath){vscode.workspace.workspaceFolders=[{name:'Changed',uri:{fsPath,toString:()=> 'file:///'+fsPath}}];folderListener();},changeConfiguration(names){configurationListener?.({affectsConfiguration:name=>names.includes(name)});},
    configureBackend(health,catalogue){options.health=health;options.catalogue=catalogue;},
    configureRuns(runs){options.runs=runs;},
    pauseOperation(promise) {pendingOperation=promise;},
    pauseHistory(promise) {pendingHistory=promise;}};
}

test('applying trusted runtime configuration requires explicit confirmation before reconnecting',async()=>{
 let answer;const h=harness({cancelChoice:()=>answer});await h.activation;await h.commands.get('agentflow.applyRuntimeConfiguration')();assert.equal(h.backendUpgradeRequests.length,0);assert.equal(h.views.length,0);assert.match(h.warnings[0].message,/saved sessions and history/);answer='Apply and reconnect';await h.commands.get('agentflow.applyRuntimeConfiguration')();assert.equal(h.backendUpgradeRequests.length,1);assert.equal(h.backendUpgradeRequests[0],0);assert.equal(h.views.length,1);assert.ok(h.information.some(message=>/Trusted xMind runtime configuration applied/.test(message)));assert.deepEqual(h.errors,[]);
});

test('changing the shared profile root reconnects the active VS Code view',async()=>{
 const h=harness();await h.activation;await h.commands.get('agentflow.open')();assert.equal(h.connectCalls.length,1);
 h.changeConfiguration(['agentflow.profileRoot']);await until(()=>h.connectCalls.length===2);
 assert.equal(h.backendOwners.length,1);assert.deepEqual(h.errors,[]);
});

test('opening the xMind sidebar on startup is opt-in and connects the active workspace',async()=>{
 const off=harness();await off.activation;assert.equal(off.bootstrapTasks.length,0);assert.equal(off.connectCalls.length,0);
 const on=harness({openOnStartup:true,beforeConnect:async()=>{assert.equal(on.views.length,1);assert.match(on.views[0].webview.html,/Connecting to xMind/);}});await on.activation;assert.equal(on.bootstrapTasks.length,1);await on.bootstrapTasks[0]();await until(()=>on.views.length===1);
 assert.equal(on.connectCalls.length,1);assert.equal(on.backendOwners[0].metadata.root,'D:\\TestProj');
 const view=on.views[0];assert.ok(view.showCalls>0,'startup explicitly reveals the xMind sidebar');view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='sessions'));
 await until(()=>view.posted.some(message=>message.type==='transcript'));
 assert.ok(on.requests.includes('/v1/sessions'));assert.ok(on.requests.includes('/v1/sessions/saved/messages?limit=40'));
 assert.equal(view.posted.findLast(message=>message.type==='sessions').selected,'saved');assert.deepEqual(view.posted.findLast(message=>message.type==='sessions').sessions,[{id:'saved',title:'Saved session'}]);
 assert.equal(on.state.get('agentflow.session').id,'saved');assert.deepEqual(on.errors,[]);
});

test('newly resolved xMind sidebar immediately shows a CSP-protected connecting state',async()=>{
 const h=harness();await h.activation;const view=h.resolveSidebarView();
 assert.match(view.webview.html,/Content-Security-Policy/);
 assert.match(view.webview.html,/default-src \'none\'/);
 assert.match(view.webview.html,/Connecting to xMind/);
 await until(()=>view.webview.html.includes('Message xMind'));
 assert.equal(view.htmlAssignments.filter(value=>value.includes('<p role="status">Connecting to xMind…</p>')).length,1,'the connecting document is assigned only once before the coding UI replaces it');
 view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='capabilities'));
 assert.deepEqual(h.errors,[]);view.close();
});

test('native startup progress updates the existing CSP-protected connecting document as text',async()=>{
 let release,entered;const pending=new Promise(resolve=>release=resolve),arrived=new Promise(resolve=>entered=resolve);
 const h=harness({startupProgress:65000,beforeConnect:async()=>{entered();await pending;}});await h.activation;const opening=h.commands.get('agentflow.open')();await arrived;const view=h.views[0];let dom;
 try{
  const progress=view.posted.find(value=>value.type==='startup-progress');assert.match(progress.text,/65 s elapsed/);assert.equal(view.htmlAssignments.length,1);
  const {JSDOM}=require('jsdom');dom=new JSDOM(view.webview.html,{runScripts:'dangerously'});assert.match(view.webview.html,/script-src 'nonce-/);
  dom.window.dispatchEvent(new dom.window.MessageEvent('message',{data:progress}));assert.equal(dom.window.document.querySelector('[role="status"]').textContent,progress.text);
  const text='<img src=x onerror=alert(1)>';dom.window.dispatchEvent(new dom.window.MessageEvent('message',{data:{type:'startup-progress',text}}));assert.equal(dom.window.document.querySelector('[role="status"]').textContent,text);assert.equal(dom.window.document.querySelector('img'),null);
 }finally{dom?.window.close();release();await opening;view.close();}
});

test('failed xMind startup replaces the connecting state with safe retry guidance',async()=>{
 const h=harness({openOnStartup:true,beforeConnect:async()=>{throw new Error('<synthetic runtime failure>');}});await h.activation;await h.bootstrapTasks[0]();const view=h.views[0];
 await until(()=>view.webview.html.includes('could not connect'));
 assert.match(view.webview.html,/default-src \'none\'/);
 assert.match(view.webview.html,/xMind could not connect\. Run “xMind: Open Workspace” to retry\./);
 assert.doesNotMatch(view.webview.html,/<synthetic runtime failure>/);
 assert.ok(h.errors.includes('<synthetic runtime failure>'));
});

test('a stale VS Code session selection falls back to the newest native catalogue entry',async()=>{
 const h=harness({openOnStartup:true,initialSessionId:'removed',sessions:[{id:'older',title:'Older session'},{id:'latest',title:'Newest session'}]});await h.activation;await h.bootstrapTasks[0]();await until(()=>h.views.length===1);
 const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='history'));
 const selected=view.posted.findLast(message=>message.type==='sessions');assert.equal(selected.selected,'latest');assert.deepEqual(selected.sessions,[{id:'older',title:'Older session'},{id:'latest',title:'Newest session'}]);
 assert.deepEqual(view.posted.findLast(message=>message.type==='history').history.map(message=>message.role),['user','assistant']);
 assert.ok(h.requests.includes('/v1/sessions/latest/messages?limit=40'));assert.equal(h.state.get('agentflow.session').id,'latest');assert.deepEqual(h.errors,[]);
});

test('restored VS Code conversation renders its transcript and submits a coding turn to that same session',async()=>{
 const admissions=[];const run={id:'coding-turn',session_id:'shared-testproj',state:'queued',graph_root:false,parent_id:'',node_id:''};
 const h=harness({initialSessionId:run.session_id,sessions:[{id:run.session_id,title:'Shared TestProj session'}],onAdmission:body=>{admissions.push(body);return{ok:true,status:202,json:async()=>run};}});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='history')&&view.posted.some(message=>message.type==='sessions'));
  const sessionState=view.posted.findLast(message=>message.type==='sessions');
  const transcript=view.posted.findLast(message=>message.type==='history');
  assert.equal(sessionState.selected,run.session_id);
  assert.equal(sessionState.workspace_id,h.backendOwners[0].metadata.workspace_id);
  assert.equal(Object.hasOwn(sessionState,'authority_id'),false);
  assert.equal(Object.hasOwn(sessionState,'root'),false);
  assert.deepEqual(transcript.history.map(message=>message.role),['user','assistant']);
  assert.ok(h.requests.includes(`/v1/sessions/${run.session_id}/messages?limit=40`));
  view.receive({type:'send',prompt:'Update the project and run its build'});
  await until(()=>admissions.length===1);
  assert.equal(admissions[0].session_id,run.session_id);
  assert.equal(admissions[0].prompt,'Update the project and run its build');
  assert.equal(admissions[0].model_id,'synthetic-host-default');
  assert.deepEqual(h.errors,[]);
 }finally{view.close();}
});

test('a session saved for another workspace profile is never restored in the current VS Code workspace',async()=>{
 const scope={workspace_id:'windows-local-file-v1:1:0',profile_directory:'C:\\Profiles\\TestProj'};
 const h=harness({openOnStartup:true,stateScope:scope,initialSessionRecord:{url:'http://127.0.0.1:8765',id:'foreign',workspace_id:'windows-local-file-v1:1:other',profile_directory:'C:\\Profiles\\OtherProject'},sessions:[{id:'current',title:'TestProj session'}]});await h.activation;await h.bootstrapTasks[0]();await until(()=>h.views.length===1);
 const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='history'));
 assert.equal(view.posted.findLast(message=>message.type==='sessions').selected,'current');assert.ok(h.requests.includes('/v1/sessions/current/messages?limit=40'));assert.ok(!h.requests.some(path=>path.includes('/foreign/')));
 assert.deepEqual(view.posted.findLast(message=>message.type==='history').history.map(message=>message.role),['user','assistant']);assert.equal(h.state.get('agentflow.session').id,'current');assert.deepEqual(h.errors,[]);
});

test('sidebar MCP login is bound to its backend and closing the sidebar detaches without cancelling',async()=>{
 const server={id:'tools.peer',config_revision:1,credential_revision:0,enabled:true,configured:true,state:'needs_login',expires_unix_ms:null};let value;const admissions=[];
 const h=harness({mcp:(path,options)=>{if(path.endsWith('/servers'))return {servers:[server]};if(path==='/v1/mcp/authorization/attempts'){const request=JSON.parse(options.body);admissions.push(request);value={id:request.request_id,server_id:request.server_id,config_revision:1,credential_revision:0,state:'discovering',authorization_url:null,expires_unix_ms:9999999999999,reason:null,cancellation_requested:false};}return value;}});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'mcp-refresh'});await until(()=>view.posted.findLast(m=>m.type==='mcp-authorization')?.busy===false);view.receive({type:'mcp-start',server:server.id});await until(()=>view.posted.findLast(m=>m.type==='mcp-authorization')?.attempts.length===1);assert.equal(admissions.length,1);assert.equal(admissions[0].expected_config_revision,1);assert.equal(admissions[0].expected_credential_revision,0);assert.deepEqual(Object.keys(admissions[0]).sort(),['expected_config_revision','expected_credential_revision','request_id','server_id']);const saved=h.state.get('xmind.mcp.login');assert.equal(saved.url,'http://127.0.0.1:8765');assert.equal(saved.attempts[0].id,admissions[0].request_id);assert.ok(!JSON.stringify(saved).includes('authorization_url'));}
 finally{view.close();}assert.ok(!h.requests.some(path=>path.endsWith('/cancel')));
});
test('sidebar loads MCP resources from the currently opened workspace backend on explicit request',async()=>{
 const catalog={servers:[{id:'tools.peer',revision:4,enabled:true,state:'connected',resource_count:1,template_count:0}],resources:[{server_id:'tools.peer',config_revision:4,resource:{uri:'fixture://readme',name:'README'}}],templates:[]};const h=harness({mcpResources:catalog});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'mcp-resources-refresh'});await until(()=>view.posted.some(value=>value.type==='mcp-resources'&&value.busy===false));assert.ok(h.requests.includes('/v1/mcp/resources'));assert.deepEqual(JSON.parse(JSON.stringify(view.posted.findLast(value=>value.type==='mcp-resources'))),{type:'mcp-resources',busy:false,catalog});}
 finally{view.close();}
});
test('right sidebar Settings manages public connection metadata through its opened workspace backend',async()=>{
 const h=harness();await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'connections-refresh'});await until(()=>view.posted.findLast(m=>m.type==='connections-state')?.state?.profiles?.length===1);
  assert.equal(view.posted.findLast(m=>m.type==='connections-state').state.active_id,'local');
  view.receive({type:'connection-save',id:'nexus-engineering',name:'Engineering',origin:'https://nexus.example.com/xmind'});
  await until(()=>view.posted.findLast(m=>m.type==='connections-state')?.completed==='connection-save');
  let state=view.posted.findLast(m=>m.type==='connections-state').state;assert.equal(state.profiles.length,2);assert.equal(state.profiles[1].status,'not_connected');
  view.receive({type:'connection-remove',id:'nexus-engineering'});await until(()=>view.posted.findLast(m=>m.type==='connections-state')?.completed==='connection-remove');
  state=view.posted.findLast(m=>m.type==='connections-state').state;assert.equal(state.profiles.length,1);assert.equal(state.active_id,'local');assert.equal(h.connectionUpdates.length,2);assert.ok(!JSON.stringify(h.connectionUpdates).includes('credential'));
 }finally{view.close();}
});
for(const state of ['failed','cancelled'])test('editor fetches a prompt from the selected turn and excludes provider context · '+state,async()=>{
 const turn={run_id:'finished',session_id:'saved',first:2,last:6,state};
 const h=harness({runs:[{id:'finished',state,session_id:'saved'}],historyPage:url=>url.searchParams.has('before')?
  {messages:[{id:'msg_2',seq:2,role:'user',data:{content:'Earlier user text\n\nAttached workspace files:\n- example.mk',files:[{path:'example.mk',content:'PRIVATE',folder_id:'PRIVATE'}],provider_context:'PRIVATE'}}],has_more:false,next_before:null}:
  {messages:[{id:'msg_90',seq:90,role:'assistant',data:{content:'Newer'}}],has_more:true,next_before:'msg_90',turn_metrics:[turn]}});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='runs'&&m.selected==='finished'));
  view.receive({...turn,type:'failed-prompt',revision:state==='cancelled',ticket:'chosen'});
  await until(()=>view.posted.some(m=>m.type==='failed-prompt-result'));
  const result=view.posted.findLast(m=>m.type==='failed-prompt-result');
  assert.equal(result.text,'Earlier user text\n\nAttached workspace files:\n- example.mk');assert.equal(result.ticket,'chosen');
  assert.deepEqual(result.files,[{path:'example.mk'}]);
  assert.ok(!JSON.stringify(result).includes('PRIVATE'));
  assert.ok(h.requests.includes('/v1/sessions/saved/messages?limit=4&before=msg_6'));
 }finally{view.close();}
});
test('sidebar renders committed subscription events and refreshes metadata without a periodic timer',async()=>{
 const h=harness({running:true});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='operations'));const feed=h.streams[0];assert.equal(feed.id,'finished');assert.equal(feed.options.scope,'run');assert.equal(h.intervals.size,0);
  const event={seq:2,run_id:'finished',kind:'tool.completed',data:{name:'read_file',data:{content:'Synthetic durable result'}}};await feed.options.onEvent(event);assert.equal(view.posted.filter(m=>m.type==='event'&&m.event.seq===2).length,1);const task=h.scheduledTasks.findLast(t=>t.delay===100);assert.ok(task);const requests=h.requests.length;await new Promise(resolve=>setTimeout(resolve,30));assert.equal(h.requests.length,requests,'Idle subscription issues no metadata poll');task.callback();await until(()=>h.requests.length>requests);await new Promise(resolve=>setImmediate(resolve));assert.equal(h.streams.length,1,'Metadata refresh retains the same subscription');assert.equal(h.intervals.size,0);
  h.configureRuns([{id:'finished',state:'completed'}]);feed.resolve({reason:'terminal',cursor:2});await until(()=>view.posted.findLast(m=>m.type==='runs')?.busy===false);assert.ok(view.posted.some(m=>m.type==='transcript'));assert.equal(feed.options.signal.aborted,true);assert.ok(!h.requests.some(route=>route.endsWith('/cancel')));
 }finally{view.close();}
});

for(const state of ['running','completed'])test(`empty conversation adopts its first externally admitted ${state} run and transcript`,async()=>{
 const run={id:'finished',session_id:'saved',state,parent_id:'',graph_root:false},options={health:{agent_execution:true,active_session_map:true},runs:[],running:state==='running'},h=harness(options);
 h.pauseHistory(Promise.resolve([]));await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='status'&&message.text==='Ready'));
  assert.equal(view.posted.findLast(message=>message.type==='runs').selected,undefined);
  h.pauseHistory(Promise.resolve([{seq:1,role:'user',data:{content:'External coding request'}},{seq:2,role:'assistant',data:{content:'External committed coding response'}}]));
  h.configureRuns([run]);options.activeSessions=state==='running'?{saved:{type:'running'}}:{};
  await h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  assert.equal(view.posted.findLast(message=>message.type==='runs').selected,run.id);
  assert.ok(view.posted.some(message=>message.type==='transcript'&&message.history.some(row=>row.data.content==='External committed coding response')));
  assert.equal(view.posted.findLast(message=>message.type==='status').text,state);
  if(state==='running')assert.ok(h.streams.some(stream=>stream.id===run.id));
  assert.ok(!h.requests.includes('/v1/runs'));assert.equal(h.decisions.length,0);
 }finally{view.close();}
});

for(const state of ['running','completed'])test(`session refresh discovers an externally admitted ${state} run without changing the inspected run`,async()=>{
 const old={id:'finished',session_id:'saved',state:'completed',parent_id:'',graph_root:false},external={id:'external-run',session_id:'saved',state,parent_id:'',graph_root:false};
 const options={health:{agent_execution:true,active_session_map:true},runs:[old]},h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='runs'&&message.selected==='finished'));
  view.receive({type:'select-run',id:old.id});
  await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
  options.runs=[old,external];options.activeSessions=state==='running'?{saved:{type:'running'}}:{};
  await h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  const observed=view.posted.findLast(message=>message.type==='runs');assert.ok(observed.runs.some(run=>run.id===external.id));assert.equal(observed.selected,'finished');assert.equal(observed.busy,state==='running');
  if(state==='running')assert.ok(h.streams.some(stream=>stream.id===external.id));
  assert.ok(!h.requests.includes('/v1/runs'));assert.equal(h.decisions.length,0);
 }finally{view.close();}
});

test('sidebar streams model/process deltas without metadata reads and reconciles durable changes once',async()=>{
 const h=harness({running:true});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(message=>message.type==='inbox'));await new Promise(resolve=>setImmediate(resolve));
  const feed=h.streams[0],initialReads=h.requests.length,initialTasks=h.scheduledTasks.filter(task=>task.delay===100).length;
  const kinds=['model.text','model.refusal','model.tool_delta','model.reasoning','model.usage','model.finish','model.done','process.output'];let seq=1;
  for(let burst=0;burst<3;burst++)for(const kind of kinds)await feed.options.onEvent({seq:++seq,run_id:'finished',kind,data:{text:'Synthetic direct stream payload'}});
  assert.equal(view.posted.filter(message=>message.type==='event'&&message.event.seq>1).length,24);assert.equal(h.requests.length,initialReads);
  assert.equal(h.scheduledTasks.filter(task=>task.delay===100).length,initialTasks,'Stream-only deltas must not schedule full metadata snapshots');
  await feed.options.onEvent({seq:++seq,run_id:'finished',kind:'conversation.assistant',data:{content:'Synthetic persisted assistant turn'}});
  await feed.options.onEvent({seq:++seq,run_id:'finished',kind:'tool.completed',data:{name:'read_file',data:{content:'Synthetic durable result'}}});
  const tasks=h.scheduledTasks.filter(task=>task.delay===100);assert.equal(tasks.length,initialTasks+1,'Durable changes share one pending reconciliation');tasks.at(-1).callback();await until(()=>h.requests.length>initialReads);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.streams.length,1);assert.equal(feed.options.signal.aborted,false);assert.ok(!h.requests.includes('/v1/runs'));assert.ok(!h.requests.some(route=>/\/(?:cancel|decision)$/.test(route)));assert.deepEqual(h.errors,[]);
 }finally{view.close();}
});

test('sidebar drains a failure first observed in the session run list',async()=>{
 const h=harness({runs:[{id:'finished',session_id:'saved',state:'running'}],finishDuringStatus:true});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>view.posted.some(m=>m.type==='event'&&m.event.kind==='run.failed'));
  assert.equal(view.posted.filter(m=>m.type==='event'&&m.event.kind==='run.failed').length,1);
  assert.equal(view.posted.findLast(m=>m.type==='status').text,'failed');
 }finally{view.close();}
});

test('sidebar terminal snapshot retains queued completion frames until native stream acknowledgement',async()=>{
 const h=harness({running:true});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='operations'));const feed=h.streams[0];await feed.options.onEvent({seq:2,run_id:'finished',kind:'model.text',data:{text:'Synthetic pending completion'}});await feed.options.onEvent({seq:3,run_id:'finished',kind:'tool.completed',data:{name:'read_file',data:{content:'Synthetic durable result'}}});const task=h.scheduledTasks.findLast(t=>t.delay===100);h.configureRuns([{id:'finished',state:'completed'}]);task.callback();await until(()=>view.posted.findLast(m=>m.type==='status')?.text==='completed');assert.equal(feed.options.signal.aborted,false,'A faster snapshot must drain its owned event stream');
  await feed.options.onEvent({seq:4,run_id:'finished',kind:'run.completed',data:{}});assert.equal(view.posted.filter(m=>m.type==='event'&&m.event.seq===4).length,1);feed.resolve({reason:'terminal',cursor:4});await until(()=>feed.options.signal.aborted);assert.equal(h.streams.length,1);assert.ok(!h.requests.some(route=>route.endsWith('/cancel')));
 }finally{view.close();}
});

test('a failed idle inbox refresh remains visible without rejecting the owned stream observation',async()=>{
 const options={running:true,health:{agent_execution:true,session_inbox_dispatch:true}},h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(message=>message.type==='inbox'));await new Promise(resolve=>setImmediate(resolve));
  const feed=h.streams[0],run={id:'finished',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:false};h.configureRuns([run]);options.inboxReadError=new TypeError('Synthetic inbox connection lost');
  await assert.doesNotReject(feed.options.onObservation({run,scope:'run',after:0}),'Optional snapshot refresh must not become a stream consumer failure');
  assert.ok(view.posted.some(message=>message.type==='error'&&message.text==='Synthetic inbox connection lost'));assert.equal(feed.options.signal.aborted,false);assert.equal(h.streams.length,1);
  await feed.options.onEvent({seq:2,run_id:'finished',kind:'model.text',data:{text:'Committed before the terminal frame'}});assert.equal(view.posted.filter(message=>message.type==='event'&&message.event.seq===2).length,1);
  options.inboxReadError=undefined;await feed.options.onObservation({run,scope:'run',after:0});await feed.options.onEvent({seq:3,run_id:'finished',kind:'run.completed',data:{}});feed.resolve({reason:'terminal',cursor:3});await until(()=>feed.options.signal.aborted);
  assert.equal(view.posted.filter(message=>message.type==='event'&&message.event.seq===3).length,1);assert.equal(h.streams.length,1);assert.ok(!h.requests.includes('/v1/runs'));assert.ok(!h.requests.some(route=>/\/(?:cancel|decision)$/.test(route)));
 }finally{view.close();}
});

test('VS Code slash command resolves the opened workspace catalogue and admits a native run',async()=>{
 const h=harness();await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='capabilities'));view.receive({type:'send',prompt:'/review/security src/app.cpp'});try{await until(()=>h.commandRequests.length===1);}catch(error){throw new Error(JSON.stringify({requests:h.requests,errors:h.errors,posted:view.posted.slice(-8).map(message=>({type:message.type,text:message.text}))}));}
  assert.deepEqual(h.commandRequests,[{command_id:'review/security',arguments:'src/app.cpp',model_id:'synthetic-host-default',expected_workspace_id:h.backendOwners[0].metadata.workspace_id,expected_workspace_authority_id:h.backendOwners[0].metadata.authority_id}]);
  assert.ok(h.requests.includes('/v1/workspace/commands'));assert.ok(h.requests.includes('/v1/sessions/saved/commands'));assert.ok(!h.requests.includes('/v1/runs'));assert.ok(view.posted.some(message=>message.type==='user'&&message.text==='/review/security src/app.cpp'));assert.deepEqual(h.errors,[]);
 }finally{view.close();}
});

test('sidebar selection retires its feed, delayed events and queued metadata refresh',async()=>{
 const h=harness({running:true});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='operations'));const old=h.streams[0];await old.options.onEvent({seq:2,run_id:'finished',kind:'tool.completed',data:{name:'read_file',data:{content:'Before selection'}}});const task=h.scheduledTasks.findLast(t=>t.delay===100);
  view.receive({type:'select',id:'saved'});assert.equal(old.options.signal.aborted,true);await until(()=>h.streams.length===2);await new Promise(resolve=>setImmediate(resolve));const requests=h.requests.length,count=view.posted.length;task.callback();await assert.rejects(old.options.onEvent({seq:3,run_id:'finished',kind:'model.text',data:{text:'Retired fixture'}}),/retired/);old.resolve({reason:'terminal',cursor:2});await new Promise(resolve=>setImmediate(resolve));assert.equal(h.requests.length,requests);assert.equal(view.posted.length,count);assert.equal(h.intervals.size,0);assert.ok(!h.requests.some(route=>route.endsWith('/cancel')));
 }finally{view.close();}
});

test('VS Code reports a full inbox and admits only the explicit retry',async()=>{
 const run={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const options={health:{agent_execution:true,session_inbox_dispatch:true},running:true,runs:[run],inboxItems:[],inboxFull:true};
 const host=harness(options);await host.commands.get('agentflow.open')();const view=host.views[0];
 try{
  view.receive({type:'ready'});await until(()=>host.streams.length===1&&view.posted.some(m=>m.type==='inbox'));
  const send=async ticket=>{
   view.receive({type:'send',ticket,prompt:'Review the current branch'});
   const receipt=()=>view.posted.find(m=>m.type==='submission-result'&&m.ticket===ticket);
   await until(receipt);return receipt();
  };
  assert.equal((await send('first')).rejection,'queue_full');
  assert.equal(options.inboxItems.length,0);
  options.inboxFull=false;
  assert.equal((await send('retry')).accepted,true);
  assert.equal(options.inboxItems.length,1);
 }finally{view.close();}
});

test('claimed cancellation in the editor preflight returns the run without issuing Stop',async()=>{
 const active={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const item={id:'q',session_id:'saved',content:'queued',state:'queued',created_ms:1};
 const h=harness({health:{agent_execution:true,session_inbox_dispatch:true},running:true,runs:[active],inboxItems:[item]});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='inbox'));
  Object.assign(item,{state:'claimed',run_id:'next'});
  view.receive({type:'cancel-inbox',id:'q',ticket:'t',expectedSession:'saved'});
  await until(()=>view.posted.some(m=>m.type==='inbox-cancel-settled'));
  assert.equal(view.posted.find(m=>m.type==='inbox-cancel-settled').claimedRunId,'next');
  assert.ok(!h.requests.some(path=>path.endsWith('/cancel')||path.endsWith('/inbox/q')));
 }finally{view.close();}
});

test('VS Code leaves queued-prompt dispatch to the backend and can cancel pending entries',async()=>{
 const activeRun={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''},activeOptions={health:{agent_execution:true,session_inbox_dispatch:true},running:true,runs:[activeRun],inboxItems:[],dropQueueResponse:true},active=harness(activeOptions);
 await active.commands.get('agentflow.open')();const activeView=active.views[0];
 try{
  activeView.receive({type:'ready'});await until(()=>active.streams.length===1&&activeView.posted.some(message=>message.type==='inbox'));
  activeView.receive({type:'send',ticket:'queue',prompt:'Queue from the VS Code sidebar'});
  await until(()=>activeOptions.inboxItems.length===1&&activeView.posted.some(message=>message.type==='queued-input'));
  assert.deepEqual(structuredClone(activeView.posted.filter(m=>m.type==='submission-result')),[{type:'submission-result',ticket:'queue',accepted:true}]);
  const queued=activeOptions.inboxItems[0];assert.equal(queued.session_id,'saved');assert.equal(queued.content,'Queue from the VS Code sidebar');assert.equal(queued.state,'queued');assert.ok(!active.requests.includes('/v1/runs'));
  const cancel={type:'cancel-inbox',expectedSession:'saved',id:queued.id,ticket:'remove'};
  activeOptions.inboxReadError=new Error('offline');
  activeView.receive(cancel);
  await until(()=>activeView.posted.some(m=>m.type==='inbox-cancel-settled'&&m.ticket==='remove'));
  activeOptions.inboxReadError=undefined;
  activeView.receive({...cancel,expectedSession:'other',ticket:'stale'});
  await until(()=>activeView.posted.some(m=>m.type==='inbox-cancel-settled'&&m.ticket==='stale'));
  assert.equal(activeOptions.inboxItems.length,1);
  activeOptions.inboxItems[0].hold_reason='previous_turn_failed';
  activeView.receive({...cancel,ticket:'again'});await until(()=>activeOptions.inboxItems.length===0&&activeView.posted.some(message=>message.type==='queued-input-cancelled'));
  const confirmed=activeView.posted.find(message=>message.type==='queued-input-cancelled');
  assert.equal(confirmed.ticket,'again');assert.equal(confirmed.session,'saved');assert.equal(confirmed.heldText,queued.content);
 }finally{activeView.close();}
 let admission;const pending={id:'inbox-restart',session_id:'saved',content:'Recover queued VS Code prompt',state:'queued',created_ms:1};
 const recoveredOptions={health:{agent_execution:true,session_inbox_dispatch:true},runs:[],inboxItems:[pending],onAdmission:body=>{admission=body;return {ok:true,status:202,json:async()=>({id:'recovered-queued-run',session_id:'saved',state:'queued',graph_root:false,parent_id:'',node_id:''})};}},recovered=harness(recoveredOptions);
 await recovered.commands.get('agentflow.open')();const recoveredView=recovered.views[0];
 try{recoveredView.receive({type:'ready'});await until(()=>recoveredView.posted.some(message=>message.type==='status'&&message.text==='Ready'));
  assert.equal(admission,undefined);assert.ok(!recovered.requests.includes('/v1/runs'),'A backend-owned inbox must not be admitted a second time by VS Code');assert.deepEqual(recoveredOptions.inboxItems,[pending]);assert.ok(!recovered.errors.length);
  const observe=recovered.scheduledTasks.findLast(task=>task.delay===250);assert.ok(observe,'The sidebar must watch for the native backend to claim recovered input');const run={id:'recovered-queued-run',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};pending.state='claimed';pending.run_id=run.id;recoveredOptions.runs=[run];await observe.callback();assert.ok(recoveredView.posted.some(message=>message.type==='queued-started'&&message.run.id===run.id));assert.ok(recovered.streams.some(stream=>stream.id===run.id&&stream.options.scope==='run'),'VS Code must attach to the backend-created run');assert.ok(!recovered.requests.includes('/v1/runs'));
 }finally{recoveredView.close();}
});

for(const inspect of [false,true])test(`sidebar queued claim ${inspect?'preserves explicit inspection':'follows an already-known active run after terminal drain'}`,async()=>{
 const active={id:'active',session_id:'saved',state:'running',parent_id:'',node_id:'',graph_root:false},next={...active,id:'next'},options={health:{agent_execution:true,session_inbox_dispatch:true},runs:[active],inboxItems:[]},h=harness(options);
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(message=>message.type==='inbox'));
  view.receive({type:'send',prompt:'Follow-up from this sidebar'});await until(()=>view.posted.some(message=>message.type==='queued-input'));
  if(inspect){view.receive({type:'select-run',id:active.id});await until(()=>h.streams.length===2);}
  const feed=h.streams.at(-1),completed={...active,state:'completed'};options.runs=[completed,next];Object.assign(options.inboxItems[0],{state:'claimed',run_id:next.id});
  await feed.options.onObservation({run:completed,scope:'run',after:0});assert.equal(view.posted.findLast(message=>message.type==='runs').selected,active.id);assert.equal(feed.options.signal.aborted,false,'Drain committed terminal frames before following the queue');
  await feed.options.onEvent({seq:2,run_id:active.id,kind:'run.completed',data:{}});feed.resolve({reason:'terminal',cursor:2});await until(()=>h.streams.some(stream=>stream.id===next.id));
  const observe=h.scheduledTasks.findLast(task=>task.delay===250);if(!inspect)assert.ok(observe,'Observe a claimed queued input even when its run is already known and active');if(observe)await observe.callback();
  assert.equal(view.posted.findLast(message=>message.type==='runs').selected,inspect?active.id:next.id);
  assert.equal(view.posted.some(message=>message.type==='queued-started'&&message.run.id===next.id),!inspect);assert.ok(!h.requests.includes('/v1/runs'),'Observation must never re-admit the saved prompt');
 }finally{view.close();}
});

test('sidebar follows successive queued claims across automatic selection epochs without replay',async()=>{
 const first={id:'first',session_id:'saved',state:'running',parent_id:'',node_id:'',graph_root:false},second={...first,id:'second'},third={...first,id:'third'},options={health:{agent_execution:true,session_inbox_dispatch:true},runs:[first],inboxItems:[]},h=harness(options);
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(message=>message.type==='inbox'));
  for(const prompt of ['First follow-up','Second follow-up']){view.receive({type:'send',prompt});await until(()=>view.posted.some(message=>message.type==='queued-input'&&message.item.content===prompt));}
  for(const [prior,next,index]of [[first,second,0],[second,third,1]]){
   const feed=h.streams.findLast(stream=>stream.id===prior.id),completed={...prior,state:'completed'};
   options.runs=index===0?[completed,next]:[{...first,state:'completed'},completed,next];Object.assign(options.inboxItems[index],{state:'claimed',run_id:next.id});
   await feed.options.onObservation({run:completed,scope:'run',after:0});await feed.options.onEvent({seq:2,run_id:prior.id,kind:'run.completed',data:{}});feed.resolve({reason:'terminal',cursor:2});await until(()=>h.streams.some(stream=>stream.id===next.id));
   await h.scheduledTasks.findLast(task=>task.delay===250).callback();assert.equal(view.posted.findLast(message=>message.type==='runs').selected,next.id);
  }
  assert.deepEqual(view.posted.filter(message=>message.type==='queued-started').map(message=>message.run.id),[second.id,third.id]);assert.ok(!h.requests.includes('/v1/runs'));assert.equal(options.inboxItems.length,2);
 }finally{view.close();}
});

test('VS Code queues workspace file references with the prompt and membership revision',async()=>{
 const root=path.resolve('TestProj');
 const activeRun={id:'active-files',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};const options={health:{agent_execution:true,session_inbox_dispatch:true},running:true,runs:[activeRun],inboxItems:[],workspaceFolders:[{name:'TestProj',uri:{fsPath:root,toString:()=>require('node:url').pathToFileURL(root).href}}],selectedFiles:[{scheme:'file',fsPath:path.join(root,'src','main.cpp')}]};const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(message=>message.type==='inbox'));view.receive({type:'attach-files'});await until(()=>view.posted.some(message=>message.type==='prompt-files'&&message.files?.some(file=>file.path==='src/main.cpp')));view.receive({type:'send',prompt:'Queue a source review'});await until(()=>options.inboxItems.length===1&&view.posted.some(message=>message.type==='queued-input'));const item=options.inboxItems[0];assert.deepEqual(item.files,[{path:'src/main.cpp',folder_id:h.backendOwners[0].metadata.workspace_id,name:'main.cpp'}]);assert.equal(item.workspace_id,h.backendOwners[0].metadata.workspace_id);assert.equal(item.workspace_revision,1);assert.ok(h.requests.includes('/v1/workspace'));assert.ok(h.requests.includes('/v1/workspace/membership'));assert.ok(!h.requests.includes('/v1/runs'));assert.deepEqual(h.errors,[]);
 }finally{view.close();}
});

test('sidebar graph stream refreshes child transcript after direct committed delivery',async()=>{
 const run={id:'graph',session_id:'saved',state:'running',graph_root:true,parent_id:'',node_id:''},child={id:'child',session_id:'saved',state:'running',graph_root:false,parent_id:'graph',node_id:'agent'},options={runs:[run],graphRoot:{run,spec:{nodes:[{id:'agent',type:'agent'}]}},graphChildren:[child],childHistory:[]};const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='graph'));const feed=h.streams[0];assert.equal(feed.options.scope,'graph');options.childHistory=[{role:'assistant',data:{content:'Synthetic persisted graph reply',usage:{input_tokens:4,output_tokens:2}}}];await feed.options.onEvent({seq:5,run_id:'child',kind:'conversation.assistant',data:{content:'Synthetic persisted graph reply'}});assert.deepEqual(view.posted.filter(m=>m.type==='graph-event').map(m=>[m.event.seq,m.node_id]),[[5,'agent']]);h.scheduledTasks.findLast(t=>t.delay===100).callback();await until(()=>view.posted.findLast(m=>m.type==='graph')?.histories.child.length===1);assert.equal(view.posted.findLast(m=>m.type==='graph').histories.child[0].data.usage.output_tokens,2);assert.equal(h.intervals.size,0);assert.ok(!view.posted.some(m=>m.type==='error'));
 }finally{view.close();}
});

test('selection command appends a backend-bound sidebar draft without a question popup or inference',async()=>{
 const editor={},observed=[];const h=harness({editor,captureSelection:async(e,workspace,options)=>{assert.equal(e,editor);assert.equal(options.isCurrent(),true);observed.push(workspace);return {text:'Labelled selected editor context'};}});
 await h.activation;await h.commands.get('agentflow.selection')();const view=h.views[0];try{assert.equal(observed.length,1);assert.ok(!view.posted.some(m=>m.type==='append-context'),'Initial context must wait for the actual ready handshake');view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='append-context'));const message=view.posted.find(m=>m.type==='append-context');assert.equal(message.text,'Labelled selected editor context');assert.equal(message.root,h.backendOwners[0].metadata.root);assert.ok(view.posted.findIndex(m=>m.type==='workspace')<view.posted.findIndex(m=>m.type==='append-context'));view.receive({type:'ready'});await new Promise(resolve=>setImmediate(resolve));assert.equal(view.posted.filter(m=>m.type==='append-context').length,1);assert.ok(!h.inputPrompts.some(m=>m.prompt==='Ask about the selected code'));assert.ok(!h.requests.includes('/v1/runs'));}finally{view.close();}
});
test('selection rejected by its source adapter adds no draft and submits no model request',async()=>{
 const h=harness({editor:{},captureSelection:async()=>{throw Error('Outside active workspace');}});await h.activation;await h.commands.get('agentflow.selection')();const view=h.views[0];try{assert.ok(h.errors.includes('Outside active workspace'));assert.ok(!view.posted.some(m=>m.type==='append-context'));assert.ok(!h.requests.includes('/v1/runs'));}finally{view.close();}
});
test('sidebar focus can clear the active editor without discarding the captured document',async()=>{
 const editor={},h=harness({editor,clearEditorOnSidebar:true,captureSelection:async(e,workspace,options)=>{assert.equal(e,editor);assert.equal(options.isCurrent(),true);return {text:'Captured selection after sidebar focus'};}});await h.activation;await h.commands.get('agentflow.selection')();const view=h.views[0];try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='append-context'));assert.equal(view.posted.find(m=>m.type==='append-context').text,'Captured selection after sidebar focus');assert.ok(!h.requests.includes('/v1/runs'));}finally{view.close();}
});
test('a workspace change while selection capture is pending discards its context',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve);const h=harness({editor:{},captureSelection:async()=>pending});await h.activation;const selecting=h.commands.get('agentflow.selection')();await until(()=>h.views.length===1);await new Promise(resolve=>setImmediate(resolve));h.changeWorkspace('D:\\Changed');release({text:'Stale context'});await selecting;try{assert.ok(!h.views.some(v=>v.posted.some(m=>m.type==='append-context')));assert.ok(!h.requests.includes('/v1/runs'));}finally{for(const view of h.views)view.close();}
});
test('context queued before sidebar readiness is discarded on workspace reconnection',async()=>{
 const h=harness({editor:{},captureSelection:async()=>({text:'Old workspace context'})});await h.activation;await h.commands.get('agentflow.selection')();const view=h.views[0],retiredReceive=view.receive;assert.ok(!view.posted.some(m=>m.type==='append-context'));h.changeWorkspace('D:\\Changed');await until(()=>view.receive!==retiredReceive);try{retiredReceive({type:'ready'});view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='workspace'&&m.root===h.backendOwners[1].metadata.root));assert.equal(h.views.length,1,'Reconnection retains the actual sidebar view');assert.ok(!view.posted.some(m=>m.type==='append-context'));assert.ok(!h.requests.includes('/v1/runs'));}finally{view.close();}
});
test('sidebar reports actual native file-proposal policy and clears it when switching to a legacy backend',async()=>{
 const h=harness({health:{agent_execution:true,file_edit_proposals:false}});await h.commands.get('agentflow.open')();const view=h.views[0];try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='capabilities'&&m.fileEditProposals===false));h.configureBackend({agent_execution:true,file_edit_proposals:true},{models:[{id:'synthetic-host-default'}],default_model:'synthetic-host-default'});view.receive({type:'refresh'});await until(()=>view.posted.findLast(m=>m.type==='capabilities')?.fileEditProposals===true);h.configureBackend({agent_execution:true},{models:[{id:'synthetic-host-default'}],default_model:'synthetic-host-default'});view.receive({type:'refresh'});await until(()=>view.posted.findLast(m=>m.type==='capabilities')?.fileEditProposals===undefined);assert.ok(!h.requests.includes('/v1/runs'));assert.ok(!h.requests.some(p=>p.endsWith('/decision')));}finally{view.close();}
});

test('pending backend changes are disclosed without replacing the saved conversation or replaying its run',async()=>{
 const h=harness({backendChangePending:true});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.findLast(m=>m.type==='status')?.text==='completed');const workspace=view.posted.findLast(m=>m.type==='workspace');assert.equal(workspace.backendChangePending,true);assert.equal(workspace.root,'D:\\TestProj');assert.ok(view.posted.some(m=>m.type==='history'&&m.history.some(row=>row.data?.content==='Persisted synthetic response')));assert.ok(!h.requests.includes('/v1/runs'));assert.ok(!h.requests.some(p=>p.endsWith('/cancel')));assert.equal(h.backendOwners.length,1);assert.ok(!JSON.stringify(workspace).includes(h.token));}finally{view.close();}
});

test('VS Code conversation selection recovers discovery when native provider publication outlives its retired acknowledgement',async()=>{
 let registry={revision:4,active:'first',profiles:[{id:'first',route_id:'openai.responses',provider:'openai',model:'',revision:1},{id:'next',route_id:'anthropic.messages',provider:'anthropic',model:'next-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]};
 let release;const acknowledgement=new Promise(resolve=>release=resolve),selections=[],writes=[],admissions=[];
 const options={health:{agent_execution:false,provider_profile_admission:true},catalogue:{models:[],default_model:''},profileModels:[{id:'first-current'},{id:'first-alternate'}],profileRegistry:()=>registry,profileSelect:body=>{selections.push(body);registry={...registry,revision:5,active:body.id};options.health={agent_execution:true,provider_profile_admission:true};options.catalogue={models:[{id:'next-current'}],default_model:'next-current'};options.profileModels=[{id:'next-current'},{id:'next-alternate'}];return acknowledgement;},profileSave:body=>{writes.push(body);throw new Error('No model enrollment expected');},onAdmission:body=>{admissions.push(body);return {ok:true,json:async()=>({id:'finished',state:'completed'})};}};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.findLast(m=>m.type==='model-list')?.models.length===2);view.receive({type:'select-provider',id:'next'});await until(()=>selections.length===1);view.receive({type:'select',id:'saved'});release(registry);await until(()=>view.posted.findLast(m=>m.type==='status')?.text==='completed');await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(selections,[{id:'next',expected_revision:4}]);assert.deepEqual(writes,[]);assert.deepEqual(view.posted.findLast(m=>m.type==='model-list').models,[{id:'next-current'},{id:'next-alternate'}]);assert.equal(view.posted.findLast(m=>m.type==='provider-profiles').active,'next');assert.equal(h.requests.filter(p=>p==='/v1/provider/profiles/models').length,2);assert.ok(!h.requests.includes('/v1/runs'));assert.ok(view.posted.some(m=>m.type==='history'));
  view.receive({type:'send',prompt:'Synthetic explicit submission after observed provider recovery'});await until(()=>admissions.length===1);assert.equal(admissions[0].provider_profile_id,'next');assert.equal(admissions[0].expected_provider_revision,5);assert.equal(admissions[0].model_id,'next-current');assert.deepEqual(writes,[]);
 }finally{view.close();}
});

test('VS Code recovery discards a late catalogue after another conversation intent and reads the current profile without writes',async()=>{
 const profiles=['first','next','last'].map(id=>({id,provider:'openai',route_id:'openai.responses',model:id+'-current',revision:1}));let registry={revision:4,active:'first',profiles,routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 let release;const pending=new Promise(resolve=>release=resolve),discoveries=[],writes=[];
 const options={health:{agent_execution:true},runs:[],catalogue:{models:[{id:'first-current'}],default_model:'first-current'},profileRegistry:()=>registry,profileDiscovery:body=>{discoveries.push(body);return body.id==='next'?pending:[{id:body.id+'-current'},{id:body.id+'-alternate'}];},profileSave:body=>{writes.push(body);throw new Error('No enrollment expected');}};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.findLast(m=>m.type==='model-list')?.models.length===2);registry={...registry,revision:5,active:'next'};options.catalogue={models:[{id:'next-current'}],default_model:'next-current'};view.receive({type:'select',id:'saved'});await until(()=>discoveries.some(x=>x.id==='next'));
  registry={...registry,revision:6,active:'last'};options.catalogue={models:[{id:'last-current'}],default_model:'last-current'};view.receive({type:'select',id:'saved'});release([{id:'retired-next-only'}]);await until(()=>view.posted.findLast(m=>m.type==='model-list')?.models.some(x=>x.id==='last-alternate'));
  assert.deepEqual(discoveries.map(x=>({id:x.id,revision:x.expected_revision,hasKey:Object.hasOwn(x,'api_key')})),[{id:'first',revision:4,hasKey:false},{id:'next',revision:5,hasKey:false},{id:'last',revision:6,hasKey:false}]);assert.deepEqual(writes,[]);assert.ok(!view.posted.some(m=>m.type==='model-list'&&m.models.some(x=>x.id==='retired-next-only')));assert.equal(view.posted.findLast(m=>m.type==='provider-profiles').active,'last');assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('VS Code retains saved-profile discovery after Settings close and conversation selection, and rejects another-view stale catalogue',async()=>{
 let registry={revision:4,active:'first',profiles:[{id:'first',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};const writes=[];
 const options={health:{agent_execution:true},catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},profileModels:Array.from({length:135},(_,n)=>({id:'discovered-'+n})),profileRegistry:()=>registry,profileSave:body=>{writes.push(body);registry={...registry,revision:registry.revision+1,profiles:[{...registry.profiles[0],revision:registry.profiles[0].revision+1,model:body.model}]};options.catalogue={models:[{id:body.model}],default_model:body.model};return registry;}};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='model-list'&&m.models.length===135));
  const metadataReads=h.requests.filter(path=>path==='/v1/provider/profiles').length;view.receive({type:'discardProviderKey'});await until(()=>h.requests.filter(path=>path==='/v1/provider/profiles').length>metadataReads);await new Promise(resolve=>setImmediate(resolve));assert.equal(view.posted.findLast(m=>m.type==='model-list').models.length,135);assert.equal(writes.length,0);
  view.receive({type:'select',id:'saved'});await until(()=>view.posted.findLast(m=>m.type==='status')?.text==='completed');await new Promise(resolve=>setImmediate(resolve));view.receive({type:'model',id:'discovered-134'});await until(()=>writes.length===1);assert.equal(writes[0].model,'discovered-134');assert.equal(writes[0].expected_revision,4);assert.equal(Object.hasOwn(writes[0],'api_key'),false);await until(()=>view.posted.findLast(m=>m.type==='model-list')?.model==='discovered-134');assert.equal(view.posted.findLast(m=>m.type==='model-list').models.length,135);
  registry={...registry,revision:6,profiles:[{...registry.profiles[0],revision:3,model:'externally-selected'}]};options.catalogue={models:[{id:'externally-selected'}],default_model:'externally-selected'};view.receive({type:'model',id:'discovered-133'});await until(()=>view.posted.some(m=>m.type==='error'&&/settings changed/.test(m.text)));assert.equal(writes.length,1);assert.equal(view.posted.findLast(m=>m.type==='capabilities').model,'externally-selected');assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});
test('opened folder changes rebind the existing sidebar to its own backend and clear the old draft/observations without cancelling execution',async()=>{
 const h=harness({running:true});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
 try{
  await until(()=>view.posted.some(message=>message.type==='workspace'&&message.root==='D:\\TestProj'));const priorReceiver=view.receive;
  h.changeWorkspace('D:\\OtherProject');await until(()=>h.backendOwners.length===2&&view.receive!==priorReceiver);view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='workspace'&&message.root==='D:\\OtherProject'));
  assert.equal(h.backendOwners[0].metadata.root,'D:\\TestProj');assert.equal(h.backendOwners[1].origin,'http://127.0.0.1:8766');
  assert.ok(view.posted.some(message=>message.type==='workspace-clear'));assert.ok(!h.requests.some(value=>value.endsWith('/cancel')));
  assert.equal(h.inputPrompts.length,0,'Single-folder managed startup never asks for a server token');
  assert.equal(h.views.length,1,'The right sidebar stays the same view');assert.ok(!JSON.stringify(view.posted).includes(h.token));
 }finally{view.close();}
});
test('an accepted old-folder run survives a delayed reply without becoming the new folder observation',async()=>{
 let finish;const admission=new Promise(resolve=>{finish=resolve;});const submissions=[];
 const h=harness({onAdmission:body=>{submissions.push(body);return admission;}});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
 try{await until(()=>view.posted.some(message=>message.type==='status'&&message.text==='completed'));view.receive({type:'send',prompt:'Old folder task'});await until(()=>submissions.length===1);const priorReceiver=view.receive;
  h.changeWorkspace('D:\\OtherProject');finish({ok:true,json:async()=>({id:'accepted-old-folder',session_id:'saved',state:'running'})});
  await until(()=>h.backendOwners.length===2&&view.receive!==priorReceiver);view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='workspace'&&message.root==='D:\\OtherProject'));
  assert.equal(submissions.length,1);assert.equal(submissions[0].expected_workspace_id,'windows-local-file-v1:1:0');assert.ok(!h.requests.some(route=>route.includes('accepted-old-folder')));assert.ok(!h.requests.some(route=>route.endsWith('/cancel')));
 }finally{view.close();}
});
test('VS Code startup retains completed run status through provider setup, discovery success and rejection',async()=>{
 for(const outcome of ['empty','success','failure']){
  const registry={revision:outcome==='empty'?0:1,active:outcome==='empty'?'':'saved',profiles:outcome==='empty'?[]:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'fixture-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
  const h=harness({health:{agent_execution:outcome!=='empty',provider_profile_admission:true},catalogue:{models:[{id:'fixture-model'}],default_model:'fixture-model'},profileRegistry:()=>registry,profileDiscovery:async()=>{if(outcome==='failure')throw Object.assign(new Error('Fixture rejected credential'),{status:401});return [{id:'fixture-model'}];}});
  await h.commands.get('agentflow.open')();const view=h.views[0];
  try{view.receive({type:'ready'});await until(()=>view.posted.some(value=>value.type==='settings-state'&&value.busy===false));assert.equal(view.posted.findLast(value=>value.type==='status').text,'completed',outcome);assert.match(view.posted.findLast(value=>value.type==='settings-state').text,outcome==='empty'?/Open Settings/:outcome==='success'?/Fetched 1/:/Fixture rejected credential/);assert.ok(!h.requests.includes('/v1/runs'));assert.deepEqual(h.errors,[]);}
  finally{view.close();}
 }
});

async function until(predicate) {
  const deadline=Date.now()+2000;
  while(Date.now()<deadline) {if(predicate()) return;await new Promise(resolve=>setImmediate(resolve));}
  throw new Error('Extension host fixture timed out');
}

test('VS Code footer provider command selects a saved key-only profile via native CAS, then discovers without a key and waits for explicit model choice',async()=>{
 let registry={revision:4,active:'first',profiles:[{id:'first',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1},{id:'claude-key-only',route_id:'anthropic.messages',provider:'anthropic',model:'',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]};const selections=[],writes=[];
 const options={health:{agent_execution:true},catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},profileModels:[{id:'fixture-claude'},{id:'fixture-claude-next'}],profileRegistry:()=>registry,profileSelect:body=>{selections.push(body);assert.deepEqual(body,{id:'claude-key-only',expected_revision:4});registry={...registry,revision:5,active:body.id};options.health={agent_execution:false};options.catalogue={models:[],default_model:''};return registry;},profileSave:body=>{writes.push(body);registry={...registry,revision:6,profiles:registry.profiles.map(profile=>profile.id===body.id?{...profile,revision:2,model:body.model}:profile)};options.health={agent_execution:true};options.catalogue={models:[{id:body.model}],default_model:body.model};return registry;}};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='settings-state'&&m.complete));assert.match(view.webview.html,/footer-provider/);view.receive({type:'select-provider',id:'claude-key-only'});await until(()=>view.posted.findLast(m=>m.type==='provider-profiles')?.active==='claude-key-only'&&view.posted.findLast(m=>m.type==='model-list')?.model==='');assert.equal(selections.length,1);assert.equal(writes.length,0);assert.ok(view.posted.some(m=>m.type==='provider-wire'&&m.wire==='anthropic-messages'));assert.equal(h.inputPrompts.filter(value=>value.title==='xMind: OpenAI API key').length,0);assert.equal(h.pickers.length,0);
  view.receive({type:'model',id:'fixture-claude'});await until(()=>writes.length===1);assert.deepEqual(writes[0],{id:'claude-key-only',route_id:'anthropic.messages',model:'fixture-claude',expected_revision:5,activate:true});assert.equal(registry.profiles[0].model,'fixture-current');await until(()=>view.posted.findLast(m=>m.type==='model-list')?.model==='fixture-claude');assert.equal(view.posted.findLast(m=>m.type==='model-list').models.length,2);assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('VS Code provider selection conflict restores execution and saved-key discovery without retrying the command',async()=>{
 let registry={revision:1,active:'',profiles:[{id:'saved-provider',route_id:'openai.responses',provider:'openai',model:'saved-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};const selections=[],discoveries=[];
 const options={health:{agent_execution:false,provider_profile_admission:true},profileRegistry:()=>registry,profileSelect:body=>{selections.push(body);registry={...registry,revision:2,active:'saved-provider'};options.health={agent_execution:true,provider_profile_admission:true};options.catalogue={models:[{id:'saved-model'}],default_model:'saved-model'};throw Object.assign(new Error('Selection conflict'),{status:409});},profileDiscovery:body=>{discoveries.push(body);return [{id:'saved-model'},{id:'another-model'}];}};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];try{
  view.receive({type:'ready'});await until(()=>view.posted.some(value=>value.type==='settings-state'&&/Choose a saved provider/.test(value.text)));
  assert.equal(view.posted.findLast(value=>value.type==='capabilities').execution,false);
  view.receive({type:'select-provider',id:'saved-provider'});
  await until(()=>view.posted.some(value=>value.type==='error'&&value.text==='Selection conflict'));
  assert.deepEqual(selections,[{id:'saved-provider',expected_revision:1}]);assert.equal(discoveries.length,1);assert.equal(discoveries[0].id,'saved-provider');assert.equal(discoveries[0].expected_revision,2);assert.ok(!Object.hasOwn(discoveries[0],'api_key'));
  assert.equal(view.posted.findLast(value=>value.type==='capabilities').execution,true);assert.equal(view.posted.findLast(value=>value.type==='capabilities').model,'saved-model');assert.equal(view.posted.findLast(value=>value.type==='model-list').models.length,2);assert.equal(h.state.get('xmind.model').id,'saved-model');assert.ok(!h.requests.includes('/v1/runs'));assert.equal(h.providerRequests.length,0);assert.equal(h.inputPrompts.length,0);
 }finally{view.close();}
});

test('VS Code busy provider rejection keeps the current capabilities and does not rediscover',async()=>{
 const registry={revision:1,active:'saved-provider',profiles:[{id:'saved-provider',route_id:'openai.responses',provider:'openai',model:'saved-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};let selections=0,discoveries=0;
 const h=harness({health:{agent_execution:true,provider_profile_admission:true},catalogue:{models:[{id:'saved-model'}],default_model:'saved-model'},profileRegistry:()=>registry,profileSelect:()=>{selections++;throw Object.assign(new Error('Busy'),{status:409});},profileDiscovery:()=>{discoveries++;return [{id:'saved-model'}];}});
 await h.commands.get('agentflow.open')();const view=h.views[0];try{
  view.receive({type:'ready'});await until(()=>view.posted.some(value=>value.type==='settings-state'&&value.complete));const capabilities=view.posted.filter(value=>value.type==='capabilities').length,before=discoveries;
  view.receive({type:'select-provider',id:'saved-provider'});await until(()=>view.posted.some(value=>value.type==='error'&&value.text==='Busy'));
  assert.equal(selections,1);assert.equal(discoveries,before);assert.equal(view.posted.filter(value=>value.type==='capabilities').length,capabilities);assert.ok(!h.requests.includes('/v1/runs'));assert.equal(view.posted.findLast(value=>value.type==='capabilities').model,'saved-model');
 }finally{view.close();}
});
test('VS Code accepts queued Send while optional context refresh is stalled',async()=>{
 let release,reads=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const run={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const options={health:{agent_execution:true,context_controls:true,session_inbox_dispatch:true},running:true,runs:[run],inboxItems:[],
  contextRead:async()=>{if(++reads===1)await gate;return {session_id:'saved',model_id:'synthetic-host-default',enabled:true,automatic:true,head_revision:reads,source_watermark:7,manual:null,checkpoint:null};}};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>reads===1);
  view.receive({type:'send',expectedSession:'saved',ticket:'next',prompt:'Review the tests'});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='next'&&m.accepted));
  assert.equal(options.inboxItems.length,1);assert.equal(reads,1);
  release();await until(()=>view.posted.some(m=>m.type==='context'&&m.record.head_revision===2));
 }finally{release();view.close();}
});
test('VS Code context control uses actual observed head and keeps the request acknowledgement separate from completed execution',async()=>{
 const options={health:{agent_execution:true,context_controls:true},contextRecord:{session_id:'saved',model_id:'synthetic-host-default',enabled:true,automatic:true,head_revision:4,source_watermark:7,manual:null,checkpoint:{id:'checkpoint',provider_elapsed_ms:12,preparation_elapsed_ms:14,usage:{input_tokens:41,output_tokens:9}}}},h=harness(options);
 await h.commands.get('agentflow.open')();const view=h.views[0];try{view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='context'));
  view.receive({type:'context-compact',session:'saved',model:'synthetic-host-default',expected_head_revision:4});await until(()=>h.contextRequests.length===1&&view.posted.some(message=>message.type==='context'&&message.record.manual?.state==='completed'));
  assert.equal(h.contextRequests[0].expected_head_revision,4);assert.equal(h.contextRequests[0].model_id,'synthetic-host-default');assert.ok(/^[0-9a-f]{32}$/.test(h.contextRequests[0].id));assert.ok(!Object.hasOwn(h.contextRequests[0],'actor'));assert.ok(!JSON.stringify(view.posted).includes(h.token));assert.equal(view.posted.findLast(message=>message.type==='context').record.checkpoint.usage.total_tokens,undefined);
  view.receive({type:'context-compact',session:'foreign',model:'synthetic-host-default',expected_head_revision:5});await until(()=>view.posted.some(message=>message.type==='error'&&message.text.includes('Refresh')));assert.equal(h.contextRequests.length,1);
 }finally{view.close();}
});
test('VS Code graph Resume is bound to selected root and freshly observed checkpoint/eligibility',async()=>{
 const run={id:'root',session_id:'saved',state:'paused',parent_id:'',node_id:'',graph_root:true},options={health:{agent_execution:true},runs:[run],graphRoot:{run,graph_id:'graph',graph_revision:1,checkpoint_revision:7,spec:{nodes:[{id:'gate',type:'human',prompt:'Synthetic answered question'}]},checkpoint:{nodes:[{id:'gate',state:'completed',output:{answer:'done'}}]},context:{enabled:true,resumable:true,remaining_active_ms:1000}}},h=harness(options);
 await h.commands.get('agentflow.open')();const view=h.views[0];try{view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='graph'));
  view.receive({type:'graph-resume',root:'root',revision:7});await until(()=>h.graphResumes.length===1);assert.deepEqual(h.graphResumes,[{expected_checkpoint_revision:7}]);
  options.graphRoot={...options.graphRoot,checkpoint_revision:8};view.receive({type:'graph-resume',root:'root',revision:7});await until(()=>view.posted.some(message=>message.type==='error'&&message.text.includes('changed')));assert.equal(h.graphResumes.length,1);
 }finally{view.close();}
});
test('VS Code Agent observes scoped leaf histories and tree events without inventing a graph or resubmitting work',async()=>{
 const parent={id:'finished',session_id:'saved',state:'completed',parent_id:'',graph_root:false},leaf={run:{id:'leaf',session_id:'saved',parent_id:'finished',state:'completed',graph_root:false},kind:'delegated_leaf',batch_id:'batch',task_id:'inspect',preset_id:'workspace.inspect',preset_revision:1};
 const h=harness({health:{agent_execution:true,owned_child_observation:true},runs:[parent],ownedChildren:[leaf],ownedHistories:{leaf:[{seq:3,role:'assistant',data:{content:'Synthetic leaf response',usage:{prompt_tokens:4,completion_tokens:2}}}]},treeEvents:[{seq:1,run_id:'leaf',kind:'conversation.assistant',data:{}},{seq:2,run_id:'finished',kind:'run.completed',data:{}}]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
 await until(()=>view.posted.some(message=>message.type==='transcript')&&h.intervals.size===0);const observation=view.posted.findLast(message=>message.type==='owned-children');assert.equal(observation.parent.id,'finished');assert.equal(observation.children[0].run.id,'leaf');assert.equal(observation.histories.leaf[0].data.usage.prompt_tokens,4);assert.ok(view.posted.some(message=>message.type==='owned-event'&&message.child_id==='leaf'));assert.ok(!view.posted.some(message=>message.type==='graph'));assert.ok(!h.requests.includes('/v1/runs'));assert.ok(h.requests.includes('/v1/runs/finished/children/leaf/history'));assert.equal(h.errors.length,0);view.close();
});
test('native admission profile conflict updates the sidebar account/model without task replay',async()=>{
  let registry={revision:4,active:'first',profiles:[{id:'first',route_id:'openai.responses',provider:'openai',model:'fixture-first',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};const bodies=[];
  const options={health:{agent_execution:true,provider_profile_admission:true},catalogue:{default_model:'fixture-first',models:[{id:'fixture-first'}]},profileRegistry:()=>registry,onAdmission:body=>{
    bodies.push(body);registry={...registry,revision:5,active:'second',profiles:[...registry.profiles,{id:'second',route_id:'openai.responses',provider:'openai',model:'fixture-second',revision:1}]};options.catalogue={default_model:'fixture-second',models:[{id:'fixture-second'}]};
    return {ok:false,status:409,json:async()=>({detail:'Provider profile changed before run admission'})};
  }};
  const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(value=>value.type==='provider-profiles'&&value.active==='first'));await until(()=>view.posted.some(value=>value.type==='transcript'));
  view.receive({type:'send',prompt:'Retained host fixture task'});await until(()=>view.posted.some(value=>value.type==='error'&&value.text.includes('draft has been kept')));
  assert.equal(bodies.length,1);assert.equal(bodies[0].provider_profile_id,'first');assert.equal(bodies[0].expected_provider_revision,4);assert.ok(view.posted.some(value=>value.type==='provider-profiles'&&value.active==='second'));assert.ok(view.posted.some(value=>value.type==='capabilities'&&value.model==='fixture-second'));assert.ok(!view.posted.some(value=>value.type==='user'));view.close();
});

test('native terminal state refreshes transcript and stops polling with durable operation inspection',async()=>{
  const h=harness();await h.commands.get('agentflow.open')();
  const view=h.views[0];assert.ok(view);
  const inlineScript=/<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(view.webview.html);
  assert.ok(inlineScript,'Webview must include its nonce-authorized script');new vm.Script(inlineScript[1]);
  assert.equal(h.secrets.get('xmind.auth:http://127.0.0.1:8765'),h.token);
  assert.ok(!view.webview.html.includes(h.token));
  view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  assert.ok(view.posted.some(message=>message.type==='status' && message.text==='completed'));
  assert.equal(h.intervals.size,0,'Terminal state must stop observation');
  assert.ok(!h.requests.some(route=>route.includes('approvals')));
  assert.ok(!JSON.stringify(view.posted).includes(h.token));
  assert.ok(!JSON.stringify([...h.state.values()]).includes(h.token));
  assert.equal(h.errors.length,0);view.close();
});

const pendingEdit={id:'edit',run_id:'finished',workspace_id:'windows-local-file-v1:1:0',tool:'replace_file',state:'awaiting_approval',expires_unix_ms:Date.now()+600000,decision_actor:'',result_json:'{}',arguments_json:JSON.stringify({path:'file.cpp',target_workspace_id:'windows-local-file-v1:1:0',before_content:'actual before fixture',after_content:'<script>untrusted file text</script>',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64),file_id:'fixture-file'})};
test('VS Code refreshes only an acknowledged outbound A2A task from its saved operation',async()=>{
  const operation={id:'a2a-operation',run_id:'finished',workspace_id:'verified-fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,decision_actor:'local-owner',arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})};
  const inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_COMPLETED'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'};
  const h=harness({running:true,operations:[operation],a2aInspection:inspection});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id)));
  view.receive({type:'inspect-a2a-task',id:operation.id});await until(()=>view.posted.some(message=>message.type==='a2a-task-inspection'&&message.id===operation.id));assert.ok(h.requests.includes('/v1/operations/a2a-operation/a2a/inspect'));view.close();
});
test('VS Code can inspect a stream-observed task on an uncertain A2A send without replaying it',async()=>{
  const operation={id:'a2a-operation',run_id:'finished',workspace_id:'verified-fixture-root',tool:'a2a_delegate',state:'uncertain',expires_unix_ms:0,decision_actor:'local-owner',arguments_json:'{}',result_json:JSON.stringify({reason:'a2a_dispatch_outcome_unknown',agent_id:'research.peer',task_id:'remote-task',context_id:'remote-context'})};
  const inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'};
  const h=harness({running:true,operations:[operation],a2aInspection:inspection});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id)));
  view.receive({type:'inspect-a2a-task',id:operation.id});await until(()=>view.posted.some(message=>message.type==='a2a-task-inspection'&&message.id===operation.id));assert.ok(h.requests.includes('/v1/operations/a2a-operation/a2a/inspect'));view.close();
});
test('VS Code resumes the saved remote A2A stream without replaying its delegation',async()=>{
  const operation={id:'a2a-operation',run_id:'finished',workspace_id:'verified-fixture-root',tool:'a2a_delegate',state:'uncertain',expires_unix_ms:0,decision_actor:'local-owner',arguments_json:'{}',result_json:JSON.stringify({reason:'a2a_dispatch_outcome_unknown',agent_id:'research.peer',task_id:'remote-task',context_id:'remote-context'})},subscription={operation_id:'a2a-operation',agent_id:'research.peer',task_id:'remote-task',subscription_id:'subscription-1',subscription_state:'closed',events:[{statusUpdate:{taskId:'remote-task',final:true}}]};
  const h=harness({running:true,operations:[operation],a2aResubscription:subscription});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id)));
  view.receive({type:'resubscribe-a2a-task',id:operation.id});await until(()=>view.posted.some(message=>message.type==='a2a-task-resubscription'&&message.id===operation.id));assert.ok(h.requests.includes('/v1/operations/a2a-operation/a2a/resubscribe'));assert.equal(h.requests.filter(route=>route.endsWith('/a2a/resubscribe')).length,1);view.close();
});
test('VS Code explicitly fetches remote A2A artifacts through task inspection',async()=>{
  const operation={id:'a2a-operation',run_id:'finished',workspace_id:'verified-fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,decision_actor:'local-owner',arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},inspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',artifacts:[{parts:[{text:'synthetic artifact'}]}]},inspected_unix_ms:Date.now(),cancel_state:'not_attempted'};
  const h=harness({running:true,operations:[operation],a2aInspection:inspection,includeA2aArtifacts:true});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id)));
  view.receive({type:'inspect-a2a-task',id:operation.id,includeArtifacts:true});await until(()=>view.posted.some(message=>message.type==='a2a-task-inspection'&&message.id===operation.id));assert.ok(h.requests.includes('/v1/operations/a2a-operation/a2a/inspect'));view.close();
});
test('VS Code sends a sequenced reply to an acknowledged input-required A2A task and refreshes it',async()=>{
  const operation={id:'a2a-operation',run_id:'finished',workspace_id:'verified-fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,decision_actor:'local-owner',arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},a2aFollowUp={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',sequence:1,task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},follow_up_state:'acknowledged',requested_unix_ms:Date.now()},a2aInspection={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_WORKING'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted',follow_up_sequence:1,follow_up_state:'acknowledged'};
  const h=harness({running:true,operations:[operation],a2aFollowUp,a2aInspection});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id)));
  view.receive({type:'follow-up-a2a-task',id:operation.id,sequence:1,message:'Need the missing detail'});await until(()=>view.posted.some(message=>message.type==='a2a-task-inspection'&&message.inspection?.follow_up_sequence===1));assert.ok(h.requests.includes('/v1/operations/a2a-operation/a2a/follow-up'));assert.ok(h.requests.includes('/v1/operations/a2a-operation/a2a/inspect'));view.close();
});
test('VS Code requires modal owner confirmation before issuing one saved-task A2A cancellation',async()=>{
  const operation={id:'a2a-operation',run_id:'finished',workspace_id:'verified-fixture-root',tool:'a2a_delegate',state:'succeeded',expires_unix_ms:0,decision_actor:'local-owner',arguments_json:'{}',result_json:JSON.stringify({acknowledged_by_peer:true,agent_id:'research.peer',task_id:'remote-task'})},cancellation={operation_id:operation.id,agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_CANCELED'}},cancel_state:'acknowledged',requested_unix_ms:Date.now()};let choice;
  const h=harness({running:true,operations:[operation],a2aCancellation:cancellation,cancelChoice:()=>choice});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===operation.id)));
  view.receive({type:'cancel-a2a-task',id:operation.id});await until(()=>h.warnings.length===1);assert.ok(!h.requests.some(route=>route.endsWith('/a2a/cancel')),'an unconfirmed task must not be cancelled');assert.equal(h.warnings[0].choices[0].modal,true);choice='Cancel remote task';view.receive({type:'cancel-a2a-task',id:operation.id});await until(()=>view.posted.some(message=>message.type==='a2a-task-cancellation'&&message.id===operation.id));assert.equal(h.requests.filter(route=>route.endsWith('/a2a/cancel')).length,1);view.close();
});
const providerFixture={revision:0,provider:'openai',model:'',endpoint:'https://api.openai.com/v1/chat/completions',configured:false};
test('saved Responses enrollment restores discovery and reports the native wire',async()=>{
  const h=harness({providerSetup:{...providerFixture,revision:1,configured:true,model:'fixture-other',wire:'responses',endpoint:'https://api.openai.com/v1/responses'}});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='model-list'));assert.ok(view.posted.some(m=>m.type==='provider-wire'&&m.wire==='responses'));view.receive({type:'model',id:'fixture-model'});await until(()=>h.providerRequests.length===1);assert.ok(!Object.hasOwn(h.providerRequests[0],'api_key'));await until(()=>view.posted.some(m=>m.type==='capabilities'&&m.model==='fixture-model'));view.close();
});
async function setupView(options={}){
  const h=harness({health:{agent_execution:false,status:'ok'},providerSetup:providerFixture,...options});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='settings-state'&&!m.busy));return {h,view};
}
test('extension answers only a displayed and freshly owned question with exact raw input/CAS, without changing approval authority',async()=>{
 const record=planFixture({root:'finished',session:'saved'}),options={health:{agent_execution:false,agent_planning:true,owned_child_observation:true},plan:record,runs:[record.run],ownedChildren:[]};const {h,view}=await setupView(options);
 try{await until(()=>view.posted.some(message=>message.type==='plan'));const raw='{"quantity":1.00000000000000000001,"answer":true}';view.receive(inputMessage(record,raw));await until(()=>h.planInputs.length===1);assert.deepEqual(h.planInputs,[{input_json:raw,expected_revision:2,expected_state_sequence:17}]);assert.equal(h.decisions.length,0);assert.equal(h.graphRequests.length,0);assert.ok(!JSON.stringify(view.posted).includes(h.token));}finally{view.close();}
});
test('extension routes nested plan questions through fresh ownership validation and nested CAS',async()=>{
 const record=planFixture({root:'finished',session:'saved'});record.nested_plans.push(nestedWaitPlanFixture(record));const question=record.nested_plans[0].questions[0],{h,view}=await setupView({health:{agent_execution:false,agent_planning:true,owned_child_observation:true},plan:record,runs:[record.run],ownedChildren:[]});
 try{await until(()=>view.posted.some(message=>message.type==='plan'));view.receive({type:'plan-input',root:record.run.id,plan_id:record.nested_plans[0].plan.id,request:question.id,backend_node_id:question.backend_node_id,definition_revision:question.definition_revision,published_event_seq:question.published_event_seq,input_json:'{"answer":true}',expected_revision:record.nested_plans[0].plan.revision,expected_state_sequence:record.nested_plans[0].plan.state_sequence});await until(()=>h.planInputs.length===1||view.posted.some(message=>message.type==='error'));assert.deepEqual(h.planInputs,[{input_json:'{"answer":true}',expected_revision:1,expected_state_sequence:8}],JSON.stringify(view.posted.filter(message=>message.type==='error')));}finally{view.close();}
});
test('extension rejects forged question fields, duplicate input keys and stale fresh-head observations before POST',async()=>{
 const record=planFixture({root:'finished',session:'saved'});let stale=false;const options={health:{agent_execution:false,agent_planning:true,owned_child_observation:true},plan:record,planRead:async()=>stale?{...record,plan:{...record.plan,state_sequence:18}}:record,runs:[record.run],ownedChildren:[]};const {h,view}=await setupView(options);
 try{await until(()=>view.posted.some(message=>message.type==='plan'));view.receive({...inputMessage(record),backend_node_id:'foreign-node'});await until(()=>view.posted.some(message=>message.type==='error'));assert.equal(h.planInputs.length,0);
  const errors=view.posted.filter(message=>message.type==='error').length;view.receive(inputMessage(record,'{"x":1,"\\u0078":2}'));await until(()=>view.posted.filter(message=>message.type==='error').length>errors);assert.equal(h.planInputs.length,0);
  stale=true;const before=view.posted.filter(message=>message.type==='error').length;view.receive(inputMessage(record));await until(()=>view.posted.filter(message=>message.type==='error').length>before);assert.equal(h.planInputs.length,0);assert.ok(view.posted.some(message=>message.type==='plan'&&message.record.plan.state_sequence===18));
 }finally{view.close();}
});
test('extension final-human-only ready paused owner exposes authenticated explicit resume with the observed preconditions',async()=>{
 const record=planFixture({root:'finished',session:'saved',answer:true}),{h,view}=await setupView({health:{agent_execution:false,agent_planning:true,owned_child_observation:true},plan:record,runs:[record.run],ownedChildren:[]});
 try{await until(()=>view.posted.some(message=>message.type==='plan'));view.receive({type:'plan-resume',root:record.run.id,plan_id:record.plan.id,expected_revision:2,expected_state_sequence:18});await until(()=>h.planResumes.length===1);assert.deepEqual(h.planResumes,[{expected_revision:2,expected_state_sequence:18}]);assert.equal(h.planInputs.length,0);assert.equal(h.decisions.length,0);}finally{view.close();}
});
test('extension close during fresh plan revalidation cannot post an answer or publish its obsolete observation',async()=>{
 const record=planFixture({root:'finished',session:'saved'});let hold=false,release;const options={health:{agent_execution:false,agent_planning:true,owned_child_observation:true},plan:record,planRead:async()=>hold?new Promise(yes=>release=yes):record,runs:[record.run],ownedChildren:[]};const {h,view}=await setupView(options);
 await until(()=>view.posted.some(message=>message.type==='plan'));hold=true;view.receive(inputMessage(record));await until(()=>release);const count=view.posted.length;view.close();release(record);await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));assert.equal(h.planInputs.length,0);assert.equal(view.posted.length,count);assert.equal(h.intervals.size,0);
});
test('extension plan-read conflict clears the old action projection and never retries its input mutation',async()=>{
 const record=planFixture({root:'finished',session:'saved'});let conflict=false;const options={health:{agent_execution:false,agent_planning:true,owned_child_observation:true},plan:record,planRead:async()=>{if(conflict)throw Object.assign(new Error('Actual synthetic observation conflict'),{status:409});return record;},runs:[record.run],ownedChildren:[]};const {h,view}=await setupView(options);
 try{await until(()=>view.posted.some(message=>message.type==='plan'));const before=view.posted.filter(message=>message.type==='plan-clear').length;conflict=true;view.receive(inputMessage(record));await until(()=>view.posted.some(message=>message.type==='error'&&message.text.includes('observation conflict')));assert.equal(h.planInputs.length,0);assert.ok(view.posted.filter(message=>message.type==='plan-clear').length>before);assert.ok(!view.posted.some(message=>message.type==='event'&&message.event.kind==='run.failed'));}finally{view.close();}
});
test('settings key fetches a sidebar list; only a separate model selection saves encrypted backend settings',async()=>{
  const {h,view}=await setupView();view.receive({type:'saveProviderKey',key:'synthetic-private-provider-key',endpoint:'https://outside.invalid'});await until(()=>view.posted.some(m=>m.type==='model-list'));
  assert.equal(h.providerRequests.length,0);assert.equal(h.pickers.length,0);assert.ok(!h.inputPrompts.some(p=>p.title==='xMind: OpenAI API key'));
  assert.deepEqual(Array.from(view.posted.find(m=>m.type==='model-list').models,m=>m.id),['fixture-model','fixture-other']);
  view.receive({type:'model',id:'fixture-model'});await until(()=>h.providerRequests.length===1);await until(()=>view.posted.some(m=>m.type==='capabilities'&&m.execution));
  assert.deepEqual(h.providerRequests,[{model:'fixture-model',api_key:'synthetic-private-provider-key',expected_revision:0}]);
  assert.ok(!JSON.stringify(view.posted).includes('synthetic-private-provider-key'));assert.ok(!JSON.stringify([...h.state.values(),...h.secrets.values()]).includes('synthetic-private-provider-key'));assert.ok(!h.requests.includes('/v1/runs'));view.close();
});
test('sidebar selection rejects an ID outside the actual discovery response',async()=>{
  const {h,view}=await setupView();view.receive({type:'saveProviderKey',key:'synthetic-private-provider-key'});await until(()=>view.posted.some(m=>m.type==='model-list'));view.receive({type:'model',id:'forged-model'});await until(()=>view.posted.some(m=>m.type==='error'));assert.equal(h.providerRequests.length,0);assert.match(view.posted.find(m=>m.type==='error').text,/returned by OpenAI/);view.close();
});
test('sidebar rename binds selected session and original title, refreshes metadata and reports conflicts without inference',async()=>{
  for(const conflict of [false,true]){
    const {h,view}=await setupView({health:{agent_execution:false,status:'ok',session_rename:true},renameConflict:conflict});
    view.receive({type:'rename-session',id:'foreign',title:'Forged',expected_title:'Old'});await until(()=>view.posted.some(message=>message.type==='rename-result'));assert.equal(h.renameRequests.length,0);
    const historyReads=h.requests.filter(route=>route==='/v1/sessions/saved/messages?limit=40').length;
    view.receive({type:'rename-session',id:'saved',title:'Renamed fixture',expected_title:'Saved session'});await until(()=>h.renameRequests.length===1&&view.posted.some(message=>message.type==='rename-result'&&message.id==='saved'));
    assert.deepEqual(h.renameRequests,[{title:'Renamed fixture',expected_title:'Saved session'}]);assert.equal(view.posted.findLast(message=>message.type==='rename-result').success,!conflict);
    assert.equal(h.requests.filter(route=>route==='/v1/sessions/saved/messages?limit=40').length,historyReads);assert.ok(!h.requests.includes('/v1/runs'));view.close();
  }
});
test('sidebar deletion requires modal confirmation and clears the last selected conversation',async()=>{
 const {h,view}=await setupView({cancelChoice:()=> 'Remove conversation'});
 try{
  await until(()=>view.posted.some(message=>message.type==='sessions'&&message.selected==='saved'));
  view.receive({type:'delete-session',id:'saved'});
  await until(()=>view.posted.some(message=>message.type==='session-delete-result'&&message.success));
  assert.match(h.warnings.at(-1).message,/Saved session/);assert.match(h.warnings.at(-1).message,/Immutable context and audit records remain stored/);assert.deepEqual(JSON.parse(JSON.stringify(h.warnings.at(-1).choices)),[{modal:true},'Remove conversation']);
  assert.ok(h.requests.includes('/v1/sessions/saved'));assert.equal(h.state.get('agentflow.session').id,undefined);assert.deepEqual(view.posted.findLast(message=>message.type==='sessions').sessions,[]);assert.deepEqual(view.posted.findLast(message=>message.type==='history').history,[]);assert.equal(view.posted.findLast(message=>message.type==='session-delete-result').success,true);
 }finally{view.close();}
 const cancelled=await setupView();try{cancelled.view.receive({type:'delete-session',id:'saved'});await until(()=>cancelled.view.posted.some(message=>message.type==='session-delete-result'&&message.cancelled));assert.ok(!cancelled.h.requests.includes('/v1/sessions/saved'));assert.equal(cancelled.view.posted.findLast(message=>message.type==='sessions').selected,'saved');}finally{cancelled.view.close();}
});
test('VS Code forks only the active saved conversation boundary and selects the native child',async()=>{
 const h=harness({health:{agent_execution:false,status:'ok',session_fork:true}});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
 try{
  await until(()=>view.posted.some(message=>message.type==='sessions'&&message.selected==='saved'));
  view.receive({type:'fork-session',id:'foreign',before:'msg_2'});await until(()=>view.posted.some(message=>message.type==='fork-result'&&message.success===false));assert.deepEqual(h.forkRequests,[]);
  view.receive({type:'fork-session',id:'saved',before:'msg_2'});await until(()=>view.posted.some(message=>message.type==='fork-result'&&message.id==='saved'&&message.before==='msg_2'));assert.equal(view.posted.findLast(message=>message.type==='fork-result'&&message.id==='saved').success,true);assert.equal(h.forkRequests.length,1);
  assert.deepEqual(h.forkRequests,[{before:'msg_2'}]);assert.ok(view.posted.some(message=>message.type==='sessions'&&message.selected==='forked'));assert.ok(h.requests.includes('/v1/sessions/forked/messages?limit=40'));assert.ok(h.requests.includes('/v1/sessions/forked/runs'));assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});
test('invalid keys and unsupported provider destinations never transmit credentials',async()=>{
  for(const options of [{key:'bad key'},{key:'synthetic-key',providerSetup:{...providerFixture,endpoint:'https://outside.invalid'}}]){
    const {h,view}=await setupView(options);view.receive({type:'saveProviderKey',key:options.key});await until(()=>view.posted.some(m=>m.type==='error'));assert.equal(h.discoveryRequests.length,0);assert.equal(h.providerRequests.length,0);view.close();
  }
});
test('discovery errors and malformed or empty catalogs never save provider settings',async()=>{
  for(const options of [{discoveryError:true},{discoveredModels:{models:[]}},{discoveredModels:{models:[{id:'bad\nmodel'}]}}]){
    const {h,view}=await setupView(options);view.receive({type:'saveProviderKey',key:'synthetic-key'});await until(()=>view.posted.some(m=>m.type==='error'));assert.equal(h.providerRequests.length,0);assert.ok(!view.posted.some(m=>m.type==='model-list'));view.close();
  }
});
test('closing during discovery prevents publishing a list or saving a credential',async()=>{
  let supply;const discoveredModels=new Promise(resolve=>supply=resolve);const {h,view}=await setupView({discoveredModels});view.receive({type:'saveProviderKey',key:'synthetic-key'});await until(()=>h.discoveryRequests.length===1);view.close();supply({models:[{id:'fixture-model'}]});await new Promise(resolve=>setImmediate(resolve));assert.equal(h.providerRequests.length,0);assert.ok(!view.posted.some(m=>m.type==='model-list'));assert.equal(h.pickers.length,0);
});
test('saved key populates the sidebar automatically and changes models without a key popup',async()=>{
  const h=harness({providerSetup:{...providerFixture,revision:1,configured:true,model:'fixture-other'}});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='model-list'));view.receive({type:'model',id:'fixture-model'});await until(()=>h.providerRequests.length===1);
  assert.deepEqual(h.discoveryRequests,[{expected_revision:1}]);assert.deepEqual(h.providerRequests,[{model:'fixture-model',expected_revision:1}]);assert.equal(h.pickers.length,0);assert.ok(!h.inputPrompts.some(p=>p.title==='xMind: OpenAI API key'));view.close();
});
test('rejected saved key shows settings guidance and replacement uses the same sidebar selection',async()=>{
  const h=harness({providerSetup:{...providerFixture,revision:1,configured:true,model:'fixture-other'},rejectSavedKey:true});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='settings-state'&&m.text.includes('OpenAI rejected')));view.receive({type:'saveProviderKey',key:'synthetic-replacement-key'});await until(()=>view.posted.some(m=>m.type==='model-list'));view.receive({type:'model',id:'fixture-model'});await until(()=>h.providerRequests.length===1);
  assert.deepEqual(h.discoveryRequests,[{expected_revision:1},{api_key:'synthetic-replacement-key',expected_revision:1}]);assert.deepEqual(h.providerRequests,[{model:'fixture-model',api_key:'synthetic-replacement-key',expected_revision:1}]);assert.ok(!JSON.stringify(view.posted).includes('synthetic-replacement-key'));assert.equal(h.pickers.length,0);view.close();
});
const uncertainEdit={...pendingEdit,state:'uncertain'};
function graphFixture(){const run={id:'graph-root',session_id:'saved',state:'paused',graph_root:true};return {runs:[run],graphRoot:{run,graph_id:'fixture.flow',graph_revision:2,checkpoint_revision:4,spec:{nodes:[{id:'worker',type:'agent'},{id:'answer',type:'human',prompt:'Supply actual data'}]},checkpoint:{nodes:[{id:'worker',state:'completed'},{id:'answer',state:'waiting_human'}]}},graphs:[{id:'fixture.flow',revision:2,node_count:2,executable:true}],graphChildren:[{id:'child-a',session_id:'saved',parent_id:'graph-root',node_id:'worker',state:'completed',graph_root:false}],childHistory:[{seq:1,role:'assistant',data:{content:'Synthetic child response',usage:{prompt_tokens:12,completion_tokens:7,total_tokens:19}}}],graphEvents:[{seq:1,run_id:'child-a',kind:'conversation.assistant',data:{content:'Synthetic child response'}}]};}
test('graph observation keeps child transcript and usage out of the root stream',async()=>{
 const h=harness(graphFixture());await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graph'));const snapshot=view.posted.find(m=>m.type==='graph');assert.equal(snapshot.histories['child-a'][0].data.usage.prompt_tokens,12);assert.equal(snapshot.record.checkpoint_revision,4);assert.ok(view.posted.some(m=>m.type==='graph-event'&&m.node_id==='worker'));assert.ok(!view.posted.some(m=>m.type==='event'&&m.event.run_id==='child-a'));view.close();
});
test('human input binds observed root, waiting node and exact checkpoint; raw JSON reaches the backend',async()=>{
 const h=harness(graphFixture());await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graph'));
 for(const value of [{root:'foreign-root',node:'answer',revision:4},{root:'graph-root',node:'worker',revision:4},{root:'graph-root',node:'answer',revision:3},{root:'graph-root',owner:'nested-child',node:'answer',revision:4},{root:'graph-root',owner:undefined,node:'answer',revision:4}]){const count=view.posted.filter(m=>m.type==='error').length;view.receive({type:'graph-input',owner:'graph-root',...value,input_json:'{}'});await until(()=>view.posted.filter(m=>m.type==='error').length>count);
  const {action}=view.posted.findLast(m=>m.type==='error');
  assert.equal(action.root,value.root);assert.equal(action.node,value.node);
  assert.ok(!('input_json' in action));assert.equal(h.humanInputs.length,0);}
 view.receive({type:'graph-input',owner:'graph-root',root:'graph-root',node:'answer',revision:4,input_json:'{"answer":1,"answer":2}'});await until(()=>h.humanInputs.length===1);assert.deepEqual(h.humanInputs,[{input_json:'{"answer":1,"answer":2}',expected_checkpoint_revision:4}],'Adapter must not erase duplicate keys before native validation');view.close();
});
test('selection intent invalidates queued human input before another conversation is displayed',async()=>{
 const h=harness(graphFixture());await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graph'));view.receive({type:'graph-input',owner:'graph-root',root:'graph-root',node:'answer',revision:4,input_json:'{}'});view.receive({type:'refresh'});await until(()=>view.posted.some(m=>m.type==='error'));assert.equal(h.humanInputs.length,0);view.close();
});
test('graph child approval retains exact current operation review and uses the shared decision endpoint',async()=>{
 const options=graphFixture();options.graphRoot.run.state='running';options.graphChildren[0].state='running';options.graphRoot.checkpoint.nodes[0].state='running';options.operations=[{...pendingEdit,run_id:'child-a',arguments_json:JSON.stringify({...JSON.parse(pendingEdit.arguments_json),path:'file.cpp'})}];const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graph'));
 view.receive({type:'check-decision',id:'edit',ticket:'check-one'});
 await until(()=>view.posted.some(m=>m.type==='approval-pending'&&m.run_id==='child-a'&&m.id==='edit'&&m.ticket==='check-one'));
 assert.equal(h.comparisons.length,0);assert.equal(h.decisions.length,0);
 view.receive({type:'review',id:'edit'});await until(()=>h.comparisons.length===1);assert.equal(h.decisions.length,0);view.receive({type:'decide',id:'edit',decision:'allow'});await until(()=>h.decisions.length===1);assert.deepEqual(h.decisions,[{decision:'allow'}]);view.close();
});
test('session approval from an older run is surfaced and replied to through the selected session API',async()=>{
 const proposal={id:'older-run-request',run_id:'older-run',workspace_id:'windows-local-file-v1:1:0',tool:'create_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'src/new.cpp',before_content:'',after_content:'new file'}),result_json:'{}'};
 const h=harness({sessionPermissions:[proposal],permissionOperation:proposal,runs:[{id:'finished',session_id:'saved',state:'completed'}]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
 await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===proposal.id)));
 view.receive({type:'decide',id:proposal.id,decision:'allow'});await until(()=>h.sessionPermissionReplies.length===1);
 assert.deepEqual(h.sessionPermissionReplies,[{session_id:'saved',request_id:proposal.id,decision:'allow'}]);assert.equal(h.decisions.length,0);assert.ok(h.requests.some(route=>route==='/v1/sessions/saved/permissions'));
 view.close();
});
test('session read approval can save its exact resource scope through the native reply endpoint',async()=>{
 const proposal={id:'older-read-request',run_id:'older-run',workspace_id:'windows-local-file-v1:1:0',tool:'read_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'src/main.cpp'}),result_json:'{}',agent_permission_request:{grantable:true,action:'read_file',resource:'src/main.cpp',grant_id:'grant_fixture'}};
 const h=harness({sessionPermissions:[proposal],permissionOperation:proposal,runs:[{id:'finished',session_id:'saved',state:'completed'}]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===proposal.id)));
 view.receive({type:'decide',id:proposal.id,decision:'allow',grantResource:true});await until(()=>h.sessionPermissionReplies.length===1);assert.deepEqual(h.sessionPermissionReplies,[{session_id:'saved',request_id:proposal.id,decision:'allow',grant_resource:true}]);assert.equal(h.decisions.length,0);view.close();
});

for(const observedState of ['ready','succeeded','denied','expired'])test(`a stale session approval cannot rewind an observed ${observedState} operation`,async()=>{
 const proposal={id:'externally-decided-edit',run_id:'finished',workspace_id:'windows-local-file-v1:1:0',tool:'replace_file',state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:JSON.stringify({path:'src/main.cpp',before_content:'before',after_content:'after'}),result_json:'{}'};
 const operations=[proposal],options={running:true,operations,sessionPermissions:[proposal]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===proposal.id)));
  // Another controller decides the request. The run snapshot observes the new
  // state before the separately refreshed session permission list catches up.
  operations[0]={...proposal,state:observedState,decision_actor:'other-controller'};
  const feed=h.streams[0];await feed.options.onEvent({seq:2,run_id:'finished',kind:'tool.completed',data:{name:'replace_file'}});
  const snapshot=h.scheduledTasks.findLast(task=>task.delay===100);assert.ok(snapshot);const count=view.posted.filter(message=>message.type==='operations').length;snapshot.callback();
  await until(()=>view.posted.filter(message=>message.type==='operations').length>count);
  assert.equal(view.posted.findLast(message=>message.type==='operations').operations.find(item=>item.id===proposal.id)?.state,observedState);
  // Even another stale permissions response must not restore Allow/Deny controls.
  await h.scheduledTasks.findLast(task=>task.delay===2500).callback();
  assert.equal(view.posted.findLast(message=>message.type==='operations').operations.find(item=>item.id===proposal.id)?.state,observedState);
  operations.length=0;
  const beforeClear=view.posted.filter(message=>message.type==='operations').length;
  await feed.options.onEvent({seq:3,run_id:'finished',kind:'tool.completed',data:{name:'replace_file'}});
  h.scheduledTasks.findLast(task=>task.delay===100).callback();
  await until(()=>view.posted.filter(message=>message.type==='operations').length>beforeClear);
  await h.scheduledTasks.findLast(task=>task.delay===2500).callback();
  assert.equal(view.posted.findLast(message=>message.type==='operations').operations.some(item=>item.id===proposal.id),false);
  assert.equal(h.decisions.length,0);assert.equal(h.sessionPermissionReplies.length,0);
 }finally{view.close();}
});
test('graph catalog allows model-free tool graphs and rejects arbitrary view plans or graph IDs',async()=>{
 const options=graphFixture();options.runs=[];options.health={agent_execution:false,status:'ok'};const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graphs'));
 view.receive({type:'graph-select',id:'forged'});await until(()=>view.posted.some(m=>m.type==='error'));assert.equal(h.graphRequests.length,0);view.receive({type:'graph-select',id:'fixture.flow'});view.receive({type:'send',prompt:'Actual requested task',spec:{nodes:[]},graph_revision:99});await until(()=>h.graphRequests.length===1);assert.deepEqual(h.graphRequests,[{session_id:'saved',graph_id:'fixture.flow',graph_revision:2,prompt:'Actual requested task',expected_workspace_id:'windows-local-file-v1:1:0',expected_workspace_authority_id:'b'.repeat(32)}]);view.close();
});
test('workflow choice persists for the same backend and restores only an advertised executable graph',async()=>{
 const options=graphFixture();options.runs=[];const h=harness(options);await h.commands.get('agentflow.open')();let view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graphs'));view.receive({type:'graph-select',id:'fixture.flow'});await until(()=>h.state.get('xmind.workflow')?.id==='fixture.flow');assert.equal(h.state.get('xmind.workflow').url,'http://127.0.0.1:8765');view.close();await h.commands.get('agentflow.open')();view=h.views[1];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graphs'));assert.equal(view.posted.find(m=>m.type==='graphs').selected,'fixture.flow');view.close();
});
const uncertainPlan=JSON.parse(uncertainEdit.arguments_json),uncertainTarget=uncertainPlan.target_workspace_id||uncertainEdit.workspace_id;
const inspectionFingerprint={workspace_id:uncertainTarget,file_id:'fixture-file',content_sha256:'a'.repeat(64),size:12};
const inspectionFixture={operation:uncertainEdit,observed:{path:uncertainPlan.path,workspace_id:uncertainTarget,...inspectionFingerprint},match:'after',same_file:true,observed_unix_ms:Date.now(),quarantine_released:false,action:'update',paths:[{path:uncertainPlan.path,exists:true,fingerprint:inspectionFingerprint}]};
test('cold host startup restores the inspected run before active-session reconciliation',async()=>{
  const scope={workspace_id:'windows-local-file-v1:1:0',profile_directory:'C:\\Profiles\\TestProj'};
  const h=harness({stateScope:scope,initialSessionRecord:{...scope,id:'saved'},health:{agent_execution:true,active_session_map:true},runs:[{id:'older',state:'completed'},{id:'latest',state:'completed'}]});
  // A fresh host has no in-memory run selection. Native may also have changed
  // its loopback port since this workspace's last connection.
  h.state.set('xmind.observedRun',{...scope,url:'http://127.0.0.1:9999',session_id:'saved',id:'older'});
  let releaseHistory;h.pauseHistory(new Promise(resolve=>{releaseHistory=resolve;}));
  await h.commands.get('agentflow.open')();const view=h.views[0];
  try{
    view.receive({type:'ready'});
    await until(()=>h.requests.includes('/v1/sessions/saved/messages?limit=40'));
    assert.ok(!h.scheduledTasks.some(task=>task.delay===5000),'Periodic reconciliation must wait for initial restoration');
    assert.equal(h.state.get('xmind.observedRun').id,'older');
    releaseHistory([]);
    await until(()=>view.posted.some(message=>message.type==='status'&&message.text==='completed'));
    assert.equal(view.posted.findLast(message=>message.type==='runs').selected,'older');
    assert.equal(h.state.get('xmind.observedRun').id,'older');
    assert.ok(!h.requests.some(route=>route.startsWith('/v1/runs/latest')),'Startup must not inspect or save the latest run before restoring selection');
    assert.ok(!h.requests.includes('/v1/runs'),'Restoration must not admit a new run');
    assert.equal(h.decisions.length,0);
    assert.deepEqual(h.errors,[]);
  }finally{view.close();}
});

for(const [reason,record] of [
  ['foreign profile',{profile_directory:'C:\\Profiles\\OtherProject'}],
  ['another session',{session_id:'other-session'}],
  ['removed run',{id:'removed'}]
])test(`cold host startup falls back from a ${reason} run selection`,async()=>{
  const scope={workspace_id:'windows-local-file-v1:1:0',profile_directory:'C:\\Profiles\\TestProj'};
  const h=harness({stateScope:scope,initialSessionRecord:{...scope,id:'saved'},health:{agent_execution:true,active_session_map:true},runs:[{id:'older',state:'completed'},{id:'latest',state:'completed'}]});
  h.state.set('xmind.observedRun',{...scope,session_id:'saved',id:'older',...record});
  await h.commands.get('agentflow.open')();const view=h.views[0];
  try{
    view.receive({type:'ready'});
    await until(()=>view.posted.some(message=>message.type==='status'&&message.text==='completed'));
    assert.equal(view.posted.findLast(message=>message.type==='runs').selected,'latest');
    assert.ok(!h.requests.some(route=>route.startsWith('/v1/runs/older')||route.includes('/removed')||route.includes('/other-session')));
    assert.deepEqual(h.errors,[]);
  }finally{view.close();}
});

test('older run inspection remains accessible and selected run persists across view reopening',async()=>{
  const older={...uncertainEdit,run_id:'older'};
  const h=harness({runs:[{id:'older',state:'failed'},{id:'latest',state:'completed'}],operationsByRun:{older:[older]},inspection:{...inspectionFixture,operation:older}});
  await h.commands.get('agentflow.open')();let view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  assert.equal(view.posted.filter(message=>message.type==='runs').at(-1).selected,'latest');
  view.receive({type:'select-run',id:'older'});
  await until(()=>view.posted.some(message=>message.type==='operations' && message.operations[0]?.run_id==='older'));
  view.receive({type:'inspect-edit',id:'edit'});await until(()=>view.posted.some(message=>message.type==='edit-inspection'));
  assert.equal(h.state.get('xmind.observedRun').id,'older');view.close();
  await h.commands.get('agentflow.open')();view=h.views[1];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  assert.equal(view.posted.filter(message=>message.type==='runs').at(-1).selected,'older');
  assert.ok(!h.requests.includes('/v1/runs'),'Inspecting history must not submit a run');assert.equal(h.decisions.length,0);view.close();
});
test('run selection rejects IDs outside the selected conversation before fetching their details',async()=>{
  const h=harness({runs:[{id:'latest',state:'completed'}]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  view.receive({type:'select-run',id:'another-session-run'});await until(()=>view.posted.some(message=>message.type==='error'));
  assert.ok(!h.requests.some(route=>route.includes('another-session-run')));assert.equal(h.state.get('xmind.observedRun').id,'latest');view.close();
});
test('older terminal run keeps observing an active conversation and rejects another submission',async()=>{
  const h=harness({runs:[{id:'older',state:'failed'},{id:'latest',state:'running'}]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='status' && message.text==='running'));
  view.receive({type:'select-run',id:'older'});await until(()=>view.posted.some(message=>message.type==='status' && message.text==='failed'));
  assert.equal(h.intervals.size,0);const feed=h.streams.at(-1);assert.equal(feed.id,'latest');assert.equal(view.posted.filter(message=>message.type==='runs').at(-1).busy,true);
  view.receive({type:'send',prompt:'Must not submit from historical selection'});await until(()=>view.posted.some(message=>message.type==='error'));
  assert.ok(!h.requests.includes('/v1/runs'));
  h.configureRuns([{id:'older',state:'failed'},{id:'latest',state:'completed'}]);feed.resolve({reason:'terminal',cursor:feed.options.after});await until(()=>view.posted.findLast(message=>message.type==='runs')?.busy===false);
  assert.equal(h.intervals.size,0);assert.equal(view.posted.filter(message=>message.type==='runs').at(-1).busy,false);view.close();
});
test('uncertain edit inspection uses the host-only read endpoint without deciding or accepting webview paths',async()=>{
  const h=harness({health:{agent_execution:false},operations:[uncertainEdit],inspection:inspectionFixture});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  view.receive({type:'inspect-edit',id:'edit',path:'forged-path',match:'before',quarantine_released:true});
  await until(()=>view.posted.some(message=>message.type==='edit-inspection'));
  assert.deepEqual(view.posted.find(message=>message.type==='edit-inspection').inspection,inspectionFixture);
  assert.ok(h.requests.includes('/v1/operations/edit/inspection'));assert.equal(h.decisions.length,0);
  assert.ok(!h.requests.some(route=>route.includes('forged-path')));
  view.receive({type:'inspect-edit',id:'unknown'});await until(()=>view.posted.some(message=>message.type==='error'));
  assert.equal(h.requests.filter(route=>route.endsWith('/inspection')).length,1);view.close();
});
test('uncertain patch addition inspection accepts verified absence without proposing an effect',async()=>{
  const operation={...uncertainEdit,id:'uncertain-patch-add-0',tool:'patch_file',arguments_json:JSON.stringify({action:'add',path:'new.txt',target_workspace_id:'fixture-root',workspace_id:'fixture-root',patch_id:'fixture-patch',patch_index:0,patch_file_count:1,after_sha256:'b'.repeat(64),after_content:'new\n',create_directories:[]})};
  const inspection={operation,observed:{path:'new.txt',workspace_id:'fixture-root',file_id:'',content_sha256:'',size:0},match:'before',same_file:false,observed_unix_ms:Date.now(),quarantine_released:false,action:'add',paths:[{path:'new.txt',exists:false,fingerprint:null}]};
  const h=harness({health:{agent_execution:false},operations:[operation],inspection});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  view.receive({type:'inspect-edit',id:operation.id});await until(()=>view.posted.some(message=>message.type==='edit-inspection'||message.type==='error'));
  assert.ok(view.posted.some(message=>message.type==='edit-inspection'),view.posted.filter(message=>message.type==='error').at(-1)?.text||'Missing patch inspection');
  assert.deepEqual(view.posted.find(message=>message.type==='edit-inspection').inspection,inspection);
  assert.ok(h.requests.includes('/v1/operations/uncertain-patch-add-0/inspection'));assert.equal(h.decisions.length,0);assert.ok(!h.requests.includes('/v1/runs'));view.close();
});
test('restore action revalidates the source operation and starts a native graph run without a model request',async()=>{
 const plan={workspace_id:'fixture-root',folder_id:'fixture-folder',workspace_revision:2,target_workspace_id:'fixture-folder',path:'src/app.cpp',file_id:'fixture-file',before_content:'old\n',after_content:'new\n',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)},receipt={path:plan.path,file_id:plan.file_id,after_sha256:plan.after_sha256};
 const proposal={id:'completed-edit',run_id:'finished',workspace_id:'fixture-root',tool:'replace_file',state:'succeeded',expires_unix_ms:0,arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt)};
 const restoreRun={id:'restore-run',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:true},restoreRoot={run:restoreRun,spec:{nodes:[{id:'restore',type:'tool',tool:'restore_operation'}]},context:{enabled:false,resumable:false,remaining_active_ms:null}};const h=harness({operations:[proposal],restoreRun,graphRoot:restoreRoot});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
 try{await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.some(item=>item.id===proposal.id)));
  h.pauseOperation(Promise.resolve({...proposal,result_json:JSON.stringify({...receipt,after_sha256:'c'.repeat(64)})}));view.receive({type:'restore-operation',id:proposal.id});await until(()=>view.posted.some(message=>message.type==='error'&&/Operation changed/.test(message.text)));
  assert.deepEqual(h.restoreRequests,[],'A stale source receipt must not start a restore graph');
  h.pauseOperation(undefined);view.receive({type:'restore-operation',id:proposal.id});await until(()=>view.posted.some(message=>message.type==='graph'&&message.record.run.id===restoreRun.id));
  assert.deepEqual(h.restoreRequests,[{session_id:'saved'}]);assert.ok(h.requests.includes('/v1/operations/completed-edit/restore'));assert.equal(h.decisions.length,0);assert.ok(view.posted.some(message=>message.type==='status'&&message.text==='completed'));
 }finally{view.close();}
});
test('inspection rejects a different backend operation and discards observations after selection changes',async()=>{
  const h=harness({operations:[uncertainEdit],inspection:{...inspectionFixture,operation:{...uncertainEdit,arguments_json:'{}'}}});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  view.receive({type:'inspect-edit',id:'edit'});await until(()=>view.posted.some(message=>message.type==='error'));
  assert.ok(!view.posted.some(message=>message.type==='edit-inspection'));view.close();
  let resolveInspection;const deferred=new Promise(resolve=>{resolveInspection=resolve;});
  const late=harness({operations:[uncertainEdit],inspection:deferred});await late.commands.get('agentflow.open')();const lateView=late.views[0];lateView.receive({type:'ready'});
  await until(()=>lateView.posted.some(message=>message.type==='transcript'));
  lateView.receive({type:'inspect-edit',id:'edit'});await until(()=>late.requests.includes('/v1/operations/edit/inspection'));
  lateView.receive({type:'select-run',id:'finished'});resolveInspection(inspectionFixture);
  await until(()=>late.requests.filter(route=>route==='/v1/sessions/saved/messages?limit=40').length>=3);
  assert.ok(!lateView.posted.some(message=>message.type==='edit-inspection'));assert.equal(late.decisions.length,0);lateView.close();
});
test('only a reviewed pending operation can be decided and payload stays backend-owned',async()=>{
  const h=harness({running:true,operations:[pendingEdit]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='operations' && message.operations.length));
  const rendered=view.posted.find(message=>message.type==='operations' && message.operations.length);
  assert.equal(rendered.operations[0].arguments_json,pendingEdit.arguments_json,'Host must preserve exact recorded review bytes');
  view.receive({type:'decide',id:'unreviewed',decision:'allow'});
  await until(()=>view.posted.some(message=>message.type==='error'));
  assert.equal(h.decisions.length,0,'Unreviewed operation must never reach backend decision API');
  view.receive({type:'decide',id:'edit',decision:'allow',actor:'spoof',arguments_json:'changed'});
  await until(()=>h.decisions.length===1);
  assert.deepEqual(h.decisions[0],{decision:'allow'},'Webview cannot supply actor or replacement arguments');
  await until(()=>view.posted.some(message=>message.type==='operations' && message.operations[0]?.state==='ready'));
  view.receive({type:'decide',id:'edit',decision:'allow'});
  await until(()=>view.posted.filter(message=>message.type==='error').length===2);
  assert.equal(h.decisions.length,1,'Granted operation must not be decided twice');view.close();
});
test('closing the view during proposal revalidation cannot send an approval',async()=>{
  const h=harness({running:true,operations:[pendingEdit]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='operations' && message.operations.length));
  let resolveOperation;h.pauseOperation(new Promise(resolve=>{resolveOperation=resolve;}));
  view.receive({type:'decide',id:'edit',decision:'allow'});
  await until(()=>h.requests.includes('/v1/operations/edit'));view.close();resolveOperation(pendingEdit);
  await h.commands.get('agentflow.open')();assert.equal(h.decisions.length,0,'Disposed view must not issue a grant after late response');h.views[1].close();
});
test('changed proposal bytes invalidate the displayed review',async()=>{
  const process={...pendingEdit,tool:'run_process',arguments_json:JSON.stringify({profile_id:'fixture-profile',profile_revision:1,executable:'C:/fixture/xlang3.exe',executable_id:'fixture-reviewed-binding',arguments:['fixture-script.py'],workdir:'.',directory_id:'fixture-directory',timeout_ms:120000,output_limit:65536})};
  const changedBinding=JSON.stringify({...JSON.parse(process.arguments_json),executable_id:'fixture-changed-binding'});
  for(const [proposal,replacement] of [[pendingEdit,'{"different":"payload"}'],[process,changedBinding]]){
    const h=harness({running:true,operations:[proposal]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
    await until(()=>view.posted.some(message=>message.type==='operations' && message.operations.length));
    h.pauseOperation(Promise.resolve({...proposal,arguments_json:replacement}));
    view.receive({type:'decide',id:'edit',decision:'allow'});
    await until(()=>view.posted.some(message=>message.type==='error'));
    assert.equal(h.decisions.length,0,'Changed file proposal or executable binding must never receive a late approval');view.close();
  }
});
test('session selection intent invalidates an in-flight approval before queued selection runs',async()=>{
  const h=harness({running:true,operations:[pendingEdit]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='operations' && message.operations.length));
  let resolveOperation;h.pauseOperation(new Promise(resolve=>{resolveOperation=resolve;}));
  view.receive({type:'decide',id:'edit',decision:'allow'});
  await until(()=>h.requests.includes('/v1/operations/edit'));
  view.receive({type:'select',id:'saved'});resolveOperation(pendingEdit);
  await until(()=>h.requests.filter(route=>route==='/v1/sessions/saved/messages?limit=40').length===2);
  assert.equal(h.decisions.length,0,'Selection intent must prevent a grant while the selection handler is still queued');view.close();
});

test('closing a panel during history loading cannot start a detached poller',async()=>{
  const h=harness();let resolveHistory;
  h.pauseHistory(new Promise(resolve=>{resolveHistory=resolve;}));
  await h.commands.get('agentflow.open')();const view=h.views[0];
  view.receive({type:'ready'});
  await until(()=>h.requests.includes('/v1/sessions/saved/messages?limit=40'));
  view.close();resolveHistory([]);
  await h.commands.get('agentflow.open')();
  assert.equal(h.views.length,2);assert.equal(h.intervals.size,0);
  assert.ok(!h.requests.includes('/v1/sessions/saved/runs'),'Disposed selection must not continue fetching runs');
  assert.equal(h.views[1].posted.length,0,'Old panel response must not reach reopened view');
  h.views[1].close();
});
test('older native servers without a catalogue keep default execution without invented model IDs',async()=>{
  const h=harness({legacyCatalogue:true});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='capabilities'));
  const capability=view.posted.find(message=>message.type==='capabilities');assert.equal(capability.execution,true);assert.equal(capability.model,undefined);assert.equal(capability.models.length,0);view.close();
});

test('edit comparison opens exact revalidated backend snapshots without granting or writing',async()=>{
  const proposal={...pendingEdit,arguments_json:JSON.stringify({path:'src/example.cpp',before_content:'before\n',after_content:'after\n'})};
  const h=harness({running:true,operations:[proposal]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.length));
  view.receive({type:'review',id:'edit',before_content:'forged webview text'});
  await until(()=>h.comparisons.length===1);
  const [before,after,title]=h.comparisons[0];assert.equal(h.reviewText(before),'before\n');assert.equal(h.reviewText(after),'after\n');
  assert.match(before.toString(),/^xmind-review:/);assert.equal(title,'xMind proposed edit: src/example.cpp');assert.equal(h.decisions.length,0);
  h.pauseOperation(Promise.resolve({...proposal,arguments_json:'{"changed":"proposal"}'}));view.receive({type:'review',id:'edit'});
  await until(()=>view.posted.some(message=>message.type==='error'));assert.equal(h.comparisons.length,1);view.close();
});
test('creation comparison opens absent-to-proposed snapshots without creating a file or granting',async()=>{
  const proposal={...pendingEdit,tool:'create_file',arguments_json:JSON.stringify({path:'new.cpp',before_exists:false,before_content:'',after_content:'proposed new source\n'})};
  const h=harness({running:true,operations:[proposal]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.length));
  view.receive({type:'review',id:'edit'});await until(()=>h.comparisons.length===1);const [before,after,title]=h.comparisons[0];assert.equal(h.reviewText(before),'');assert.equal(h.reviewText(after),'proposed new source\n');assert.equal(title,'xMind proposed new file: new.cpp');assert.equal(h.decisions.length,0);view.close();
});

test('offline refresh suppresses automatic access reads until the server returns',async()=>{
  let offline=true;
  const h=harness({external:true,health:{agent_execution:false,session_access_modes:true},refreshAuthority:async()=>{
    if(offline)throw Object.assign(new Error('fetch failed'),{code:'workspace_offline'});
    return false;
  }});
  await h.commands.get('agentflow.open')();
  const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(m=>m.type==='transcript'));
  view.receive({type:'refresh'});
  await until(()=>view.posted.some(m=>m.type==='error'&&/Start the local server.*Refresh history/.test(m.text)));
  const latest=()=>view.posted.filter(m=>m.type==='capabilities').at(-1);
  assert.equal(latest().sessionAccessModes,false);
  assert.equal(latest().sessionDeletion,false);
  offline=false;view.receive({type:'refresh'});
  await until(()=>latest().sessionAccessModes===true);
  assert.equal(latest().sessionDeletion,true);
  view.close();
});

test('an external restart fences queued sends and retains the webview for the draft',async()=>{
  let arrived,release;
  const started=new Promise(resolve=>arrived=resolve),resume=new Promise(resolve=>release=resolve);
  const h=harness({external:true,refreshAuthority:async owner=>{
    arrived();await resume;owner.metadata={...owner.metadata,authority_id:'d'.repeat(32)};return true;
  }});
  await h.commands.get('agentflow.open')();
  const view=h.views[0],html=view.webview.html;
  view.receive({type:'ready'});
  await until(()=>view.posted.some(m=>m.type==='transcript'));
  view.receive({type:'refresh'});await started;
  view.receive({type:'send',ticket:'stale',prompt:'Do not replay this'});
  release();
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='stale'&&!m.accepted));
  assert.ok(view.posted.some(m=>m.type==='error'&&/server restarted/.test(m.text)));
  assert.equal(view.webview.html,html);
  assert.ok(!view.posted.some(m=>m.type==='workspace-clear'));
  assert.ok(!h.requests.includes('/v1/runs'));
  view.close();
});

test('refresh reloads backend execution capabilities and history without submitting a run',async()=>{
  const h=harness({health:{agent_execution:false}});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript')&&h.intervals.size===0);
  const histories=h.requests.filter(route=>route==='/v1/sessions/saved/messages?limit=40').length;
  h.configureBackend({agent_execution:true},{default_model:'configured-after-connect',models:[{id:'configured-after-connect'}]});
  view.receive({type:'refresh'});
  await until(()=>h.requests.filter(route=>route==='/v1/sessions/saved/messages?limit=40').length>histories);
  const latest=view.posted.filter(message=>message.type==='capabilities').at(-1);
  assert.equal(latest.execution,true);assert.equal(latest.model,'configured-after-connect');
  assert.equal(h.requests.filter(route=>route==='/v1/health').length,2);
  assert.ok(!h.requests.includes('/v1/runs'),'Reconnect must never resubmit accepted work');view.close();
});

test('selected configured model survives view reopening and retired models fall back on refresh',async()=>{
  const h=harness();await h.commands.get('agentflow.open')();let view=h.views[0];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  view.receive({type:'model',id:'synthetic-host-alternate'});
  await until(()=>h.state.get('xmind.model')?.id==='synthetic-host-alternate');view.close();
  await h.commands.get('agentflow.open')();view=h.views[1];view.receive({type:'ready'});
  await until(()=>view.posted.some(message=>message.type==='transcript'));
  assert.equal(view.posted.find(message=>message.type==='capabilities').model,'synthetic-host-alternate');
  h.configureBackend({agent_execution:true},{default_model:'new-configured-model',models:[{id:'new-configured-model'}]});view.receive({type:'refresh'});
  await until(()=>view.posted.some(message=>message.type==='capabilities'&&message.model==='new-configured-model'));
  assert.equal(view.posted.filter(message=>message.type==='capabilities').at(-1).models.length,1);view.close();
});

test('normal development bootstrap completes activation before resolving the sidebar and clears private environment',async()=>{
  const h=harness({bootstrap:true});await h.activation;
  assert.ok(h.commands.has('agentflow.open'));assert.equal(h.views.length,0);assert.equal(h.bootstrapTasks.length,1);
  assert.equal(h.secrets.get('xmind.auth:http://127.0.0.1:8765'),h.token);
  assert.equal(Object.keys(h.bootstrapEnvironment).length,0,'Private bootstrap variables must be cleared before view opening');
  h.bootstrapTasks[0]();await until(()=>h.ready.length===1);
  assert.equal(h.ready[0].location,'secondarySidebar');assert.equal(h.ready[0].origin,'http://127.0.0.1:8765');
  assert.ok(!JSON.stringify(h.ready).includes(h.token));assert.ok(!h.views[0].webview.html.includes(h.token));h.views[0].close();
});

test('normal development bootstrap records a bounded connection failure for its launcher',async()=>{
 const h=harness({bootstrap:true,beforeConnect:async()=>{throw new Error('fixture connection failure');}});await h.activation;h.bootstrapTasks[0]();await until(()=>h.previewFailures.length===1);
 assert.equal(h.previewFailures[0].opened,false);assert.equal(h.previewFailures[0].backend_mode,'attached');assert.equal(h.previewFailures[0].error,'fixture connection failure');assert.match(h.previewFailures[0].stack,/Error: fixture connection failure/);assert.equal(h.ready.length,0);assert.equal(h.views[0].webview.html.includes('xMind could not connect'),true);
});

test('Git initialization command confirms the selected VS Code workspace and uses its connected backend',async()=>{
 const h=harness({cancelChoice:'Initialize Git'});await h.activation;await h.commands.get('agentflow.initializeGit')();assert.equal(h.vcsInitializations.length,1);assert.deepEqual(h.vcsInitializations[0],{});assert.match(h.warnings[0].message,/D:\\TestProj/);assert.equal(h.warnings[0].choices[0].modal,true);assert.deepEqual(h.warnings[0].choices.slice(1),['Initialize Git']);assert.deepEqual(h.information,['Git repository initialized in D:\\TestProj.']);h.views[0].close();
});
test('Git initialization command cancellation does not send a backend mutation',async()=>{const h=harness();await h.activation;await h.commands.get('agentflow.initializeGit')();assert.equal(h.warnings.length,1);assert.equal(h.vcsInitializations.length,0);h.views[0].close();});

test('Git Changes tree refresh reads every registered folder through the connected native backend',async()=>{
 const membership={workspace_id:'windows-local-file-v1:1:0',revision:2,primary_folder_id:'windows-local-file-v1:1:0',folders:[{folder_id:'windows-local-file-v1:1:0',root:'D:\\TestProj'},{folder_id:'windows-local-file-v1:2:shared',root:'D:\\Shared'}]};
 const h=harness({workspaceMembership:membership,vcsStatus:[{file:'src/main.cpp',additions:3,deletions:1,status:'modified'}]});await h.activation;await h.commands.get('agentflow.refreshGitChanges')();
 assert.ok(h.requests.includes('/v1/vcs/status'));assert.ok(h.requests.includes('/v1/vcs/status?folder_id=windows-local-file-v1%3A2%3Ashared'));
 const folders=h.gitTreeProvider().getChildren();assert.deepEqual(Array.from(folders,item=>item.label),['TestProj','Shared']);assert.equal(h.gitTreeProvider().getChildren(folders[0])[0].label,'src/main.cpp');assert.equal(h.gitTreeProvider().getChildren(folders[1])[0].label,'src/main.cpp');
 const before=h.requests.filter(route=>route.startsWith('/v1/vcs/status')).length;h.saveDocument();await until(()=>h.requests.filter(route=>route.startsWith('/v1/vcs/status')).length>before);assert.deepEqual(h.errors,[]);h.views[0].close();
});

test('VS Code can explicitly attach another opened folder to its native workspace',async()=>{
 const folders=[{name:'TestProj',uri:{fsPath:'D:\\TestProj',toString:()=> 'file:///D:/TestProj'}},{name:'Shared',uri:{fsPath:'D:\\Shared',toString:()=> 'file:///D:/Shared'}}],h=harness({workspaceFolders:folders,quickPickLabel:'Shared',workspaceFolderToAdd:'D:\\Shared'});
 await h.activation;await h.commands.get('agentflow.addWorkspaceFolder')();
 assert.ok(h.requests.includes('/v1/workspaces/add'),JSON.stringify({requests:h.requests,errors:h.errors,pickers:h.pickers}));assert.deepEqual(h.information,['Added Shared to the xMind workspace · 2 folders.']);assert.deepEqual(h.errors,[]);h.views[0].close();
});

test('Git status command uses the opened workspace and shows native file counts',async()=>{
 const h=harness({vcsStatus:[{file:'src/main.cpp',additions:3,deletions:1,status:'modified'},{file:'new file.txt',additions:2,deletions:0,status:'added'}],quickPickLabel:'modified  "src/main.cpp"'});await h.activation;await h.commands.get('agentflow.gitStatus')();
 assert.ok(h.requests.includes('/v1/vcs/status'));assert.match(h.pickers.at(-1).settings.title,/D:\\TestProj/);assert.deepEqual(JSON.parse(JSON.stringify(h.pickers.at(-1).items)),[{label:'modified  "src/main.cpp"',description:'+3 −1'},{label:'added  "new file.txt"',description:'+2 −0'}]);assert.deepEqual(h.errors,[]);h.views[0].close();
});
test('VS Code sidebar Git menu routes its selected action through the guarded native command',async()=>{
 const h=harness({quickPickLabels:['Git status'],vcsStatus:[]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='capabilities'));view.receive({type:'git-menu'});await until(()=>h.requests.includes('/v1/vcs/status')&&(h.information.length>0||h.errors.length>0));assert.equal(h.pickers[0].settings.title,'xMind: Workspace Git');assert.deepEqual(JSON.parse(JSON.stringify(h.pickers[0].items.map(item=>item.label))),['Git status','Review Git diff','Initialize Git repository']);assert.match(h.information[0],/may not be a Git repository/);view.close();
});
test('Git status command explains empty status without claiming Git was initialized',async()=>{
 const h=harness({vcsStatus:[]});await h.activation;await h.commands.get('agentflow.gitStatus')();assert.match(h.information[0],/No changed files reported by Git/);assert.match(h.information[0],/may not be a Git repository/);h.views[0].close();
});
test('Git commands let VS Code select a registered secondary repository by folder ID',async()=>{
 const membership={workspace_id:'windows-local-file-v1:1:0',revision:2,primary_folder_id:'windows-local-file-v1:1:0',folders:[{folder_id:'windows-local-file-v1:1:0',root:'D:\\TestProj'},{folder_id:'windows-local-file-v1:2:shared',root:'D:\\Shared'}]};
 const status=harness({workspaceMembership:membership,quickPickLabel:'Shared',vcsStatus:[{file:'src/shared.cpp',additions:1,deletions:0,status:'added'}]});await status.activation;await status.commands.get('agentflow.gitStatus')();assert.ok(status.requests.includes('/v1/vcs/status?folder_id=windows-local-file-v1%3A2%3Ashared'),JSON.stringify({requests:status.requests,errors:status.errors,pickers:status.pickers}));assert.match(status.pickers[0].settings.title,/Git Status Folder/);status.views[0].close();
 const initialize=harness({workspaceMembership:membership,quickPickLabel:'Shared',cancelChoice:'Initialize Git'});await initialize.activation;await initialize.commands.get('agentflow.initializeGit')();assert.deepEqual(initialize.vcsInitializations,[{folder_id:'windows-local-file-v1:2:shared'}]);assert.match(initialize.warnings[0].message,/D:\\Shared/);initialize.views[0].close();
 const patch='diff --git a/src/shared.cpp b/src/shared.cpp\n+shared\n',review=harness({workspaceMembership:membership,quickPickLabels:['Shared','Working tree','added  "src/shared.cpp"'],vcsDiff:[{file:'src/shared.cpp',patch,additions:1,deletions:0,status:'added'}]});await review.activation;await review.commands.get('agentflow.gitDiff')();assert.ok(review.requests.includes('/v1/vcs/diff?mode=working&context=3&folder_id=windows-local-file-v1%3A2%3Ashared'));assert.equal(review.openedDocuments[0].content,patch);assert.deepEqual(review.errors,[]);review.views[0].close();
});
test('Git review command opens a backend patch in VS Code diff syntax at the selected workspace',async()=>{
 const patch='diff --git a/src/main.cpp b/src/main.cpp\n-old\n+new\n',h=harness({quickPickLabels:['Working tree','modified  "src/main.cpp"'],vcsDiff:[{file:'src/main.cpp',patch,additions:1,deletions:1,status:'modified'}]});await h.activation;await h.commands.get('agentflow.gitDiff')();assert.ok(h.requests.includes('/v1/vcs/diff?mode=working&context=3'));assert.deepEqual(JSON.parse(JSON.stringify(h.openedDocuments)),[{language:'diff',content:patch}]);assert.equal(h.shownDocuments.length,1);assert.deepEqual(JSON.parse(JSON.stringify(h.shownDocuments[0].settings)),{preview:true});assert.deepEqual(h.errors,[]);h.views[0].close();
});
test('branch diff asks for an explicit base only when no native base is available',async()=>{
 const h=harness({quickPickLabels:['Branch changes','added  "new file.txt"'],vcsBase:null,baseInput:'main',vcsDiff:[{file:'new file.txt',patch:'diff --git a/new b/new\n+line\n',additions:1,deletions:0,status:'added'}]});await h.activation;await h.commands.get('agentflow.gitDiff')();assert.ok(h.requests.includes('/v1/vcs/base'));assert.ok(h.requests.some(route=>route.startsWith('/v1/vcs/diff?mode=branch&')&&route.includes('base=main')),JSON.stringify({requests:h.requests,errors:h.errors,prompts:h.inputPrompts}));assert.notEqual(h.inputPrompts.find(prompt=>prompt.title==='xMind: Git base reference').password,true);assert.equal(h.openedDocuments[0].language,'diff');assert.deepEqual(h.errors,[]);h.views[0].close();
});

test('all patch action comparisons use revalidated read-only backend snapshots and never grant',async()=>{
 for(const action of ['add','update','delete','move']){
  const plan={patch_id:'fixture-patch',patch_index:0,patch_file_count:1,action,path:'source.cpp',parent_id:'synthetic-parent',file_id:'synthetic-file',before_exists:action!=='add',after_exists:action!=='delete',before_content:action==='add'?'':'before\n',after_content:action==='delete'?'':'after\n',before_sha256:'a'.repeat(64),after_sha256:'b'.repeat(64)};
  if(action==='add'||action==='move')plan.create_directories=[];if(action==='move'){plan.destination_path='moved.cpp';plan.destination_parent_id='synthetic-parent';}
  const proposal={...pendingEdit,id:'fixture-patch-0',tool:'patch_file',arguments_json:JSON.stringify(plan)};
  const h=harness({running:true,operations:[proposal]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.length));
  view.receive({type:'review',id:proposal.id,after_content:'forged text'});await until(()=>h.comparisons.length===1);const [before,after,title]=h.comparisons[0];assert.equal(h.reviewText(before),plan.before_content);assert.equal(h.reviewText(after),plan.after_content);assert.match(title,new RegExp('proposed '+action));if(action==='move'){assert.match(after.toString(),/moved.cpp$/);assert.match(title,/source.cpp → moved.cpp/);}if(action==='delete')assert.match(title,/after: absent/);if(action==='add')assert.match(title,/before: absent/);assert.equal(h.decisions.length,0);view.close();
 }
});

test('a forged Allow message cannot approve malformed backend patch snapshots',async()=>{
 const proposal={...pendingEdit,id:'fixture-patch-0',tool:'patch_file',arguments_json:JSON.stringify({patch_id:'fixture-patch',patch_index:0,patch_file_count:1,action:'delete',path:'remove.cpp',parent_id:'synthetic-parent',file_id:'synthetic-file',before_exists:true,after_exists:false,before_content:'before',after_content:'unexpected nonempty deleted content',before_sha256:'a'.repeat(64)})};
 const h=harness({running:true,operations:[proposal]});await h.commands.get('agentflow.open')();const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='operations'&&message.operations.length));
 view.receive({type:'decide',id:proposal.id,decision:'allow'});await until(()=>view.posted.some(message=>message.type==='error'));assert.match(view.posted.findLast(message=>message.type==='error').text,/malformed/);assert.equal(h.decisions.length,0);view.close();
});


test('managed model choice survives an adapter-port change using native workspace/profile scope',async()=>{
 const scope={workspace_id:'windows-local-file-v1:1:2',profile_directory:'C:\\Private\\profile-a'},h=harness({stateScope:scope});
 h.state.set('xmind.model',{url:'http://127.0.0.1:19000',id:'synthetic-host-alternate',...scope});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='capabilities'&&m.model==='synthetic-host-alternate'));}finally{view.close();}
});
test('a different native profile cannot restore a foreign saved model even at the same adapter URL',async()=>{
 const h=harness({stateScope:{workspace_id:'windows-local-file-v1:1:2',profile_directory:'C:\\Private\\profile-b'}});h.state.set('xmind.model',{url:'http://127.0.0.1:8765',id:'synthetic-host-alternate',workspace_id:'windows-local-file-v1:1:2',profile_directory:'C:\\Private\\profile-a'});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='capabilities'&&m.model==='synthetic-host-default'));assert.ok(!view.posted.some(m=>m.type==='capabilities'&&m.model==='synthetic-host-alternate'));}finally{view.close();}
});


test('folder switching before the first sidebar exists reopens the latest workspace after stale startup',async()=>{
 let release,entered;const paused=new Promise(resolve=>release=resolve),arrived=new Promise(resolve=>entered=resolve);
 const h=harness({beforeConnect:async root=>{if(root==='D:\\TestProj'){entered();await paused;}}});await h.activation;const first=h.commands.get('agentflow.open')();await arrived;
 h.changeWorkspace('D:\\LatestProject');release();await first;
 try{await until(()=>h.views.length===1&&h.backendOwners.some(owner=>owner.metadata.root==='D:\\LatestProject'));const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='workspace'&&message.root==='D:\\LatestProject'));assert.ok(!h.backendOwners.some(owner=>owner.metadata.root==='D:\\TestProj'));assert.ok(!h.requests.some(path=>path.endsWith('/cancel')));}finally{for(const view of h.views)view.close();}
});


test('sidebar routes nested direct stream events to the observed descendant row',async()=>{
 const root={id:'root',session_id:'saved',state:'running',graph_root:true,parent_id:'',node_id:''},child={...root,id:'child',parent_id:'root',node_id:'call'},leaf={...root,id:'leaf',graph_root:false,parent_id:'child',node_id:'worker'},spec={nodes:[{id:'worker',type:'agent'}]},record={run:root,spec:{nodes:[{id:'call',type:'graph',graph_id:'child-flow',graph_revision:4,graph_spec:spec}]}},nested={run:child,graph_id:'child-flow',graph_revision:4,spec},options={runs:[root],graphRoot:record,graphRecords:{root:record,child:nested},graphChildren:[child,leaf],graphChildBatches:{root:[child],child:[leaf]},childHistory:[]};const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='graph'&&m.children.some(c=>c.id==='leaf')));await h.streams[0].options.onEvent({seq:8,run_id:'leaf',kind:'model.text',data:{text:'Synthetic nested stream'}});assert.deepEqual(view.posted.filter(m=>m.type==='graph-event').map(m=>m.node_id),['call/worker']);assert.equal(view.posted.findLast(m=>m.type==='graph').graphs[0].record.run.id,'child');assert.ok(!view.posted.some(m=>m.type==='error'));}finally{view.close();}
});

test('sidebar nested human input binds the validated child and both checkpoint revisions',async()=>{
 const root={id:'root',session_id:'saved',state:'paused',graph_root:true,parent_id:'',node_id:''},child={...root,id:'child',parent_id:'root',node_id:'call'},spec={nodes:[{id:'answer',type:'human'}]},record={run:root,checkpoint_revision:4,spec:{nodes:[{id:'answer',type:'human'},{id:'call',type:'graph',graph_id:'child-flow',graph_revision:1,graph_spec:spec}]},checkpoint:{nodes:[{id:'answer',state:'waiting_human'},{id:'call',state:'running'}]}},nested={run:child,graph_id:'child-flow',graph_revision:1,checkpoint_revision:99,spec,checkpoint:{nodes:[{id:'answer',state:'waiting_human'}]}},options={health:{agent_execution:true,graph_tree_human_input:true},runs:[root],graphRoot:record,graphRecords:{root:record,child:nested},graphChildren:[child],graphChildBatches:{root:[child],child:[]},childHistory:[]};const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='graph'&&m.treeInput===true));const message={type:'graph-input',root:'root',owner:'child',node:'answer',revision:4,owner_revision:99,input_json:'{"x":1,"x":2}'};for(const change of [{owner:'foreign'},{owner_revision:98},{revision:3}]){const count=view.posted.filter(m=>m.type==='error').length;view.receive({...message,...change});await until(()=>view.posted.filter(m=>m.type==='error').length>count);assert.equal(h.humanInputs.length,0);}view.receive(message);await until(()=>h.humanInputs.length===1);assert.deepEqual(h.humanInputs,[{input_json:message.input_json,expected_checkpoint_revision:4,expected_owner_checkpoint_revision:99}]);assert.ok(h.requests.includes('/v1/graph-runs/root/invocations/child/human/answer'));}finally{view.close();}
});

test('sidebar conversation selection stays usable when saved-provider admission is explicitly unavailable',async()=>{let catalogReads=0;const h=harness({runs:[],health:{agent_execution:true,provider_profile_admission:false,graph_provider_profile_admission:false},profileRegistry:()=>{catalogReads++;throw new Error('Unavailable saved-provider catalogue');}});await h.commands.get('agentflow.open')();const view=h.views[0];try{view.receive({type:'ready'});await until(()=>view.posted.some(message=>message.type==='status'&&message.text==='Ready'));assert(view.posted.some(message=>message.type==='history'));assert(catalogReads<=1,'Selection must not repeat an unavailable saved-provider catalogue request');assert(!view.posted.some(message=>message.type==='error'&&message.text.includes('Unavailable saved-provider catalogue')));}finally{view.close();}});

test('VS Code command suggestions read the catalogue without admission',async()=>{
 const h=harness();await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='capabilities'));
  view.receive({type:'discover-commands',ticket:17});
  await until(()=>view.posted.some(m=>m.type==='command-options'&&m.ticket===17&&m.commands?.[0].id==='review/security'));
  assert.equal(h.commandRequests.length,0);assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('VS Code Stop ignores stale and duplicate requests while a cancellation is pending',async()=>{
 let release;const cancelGate=new Promise(resolve=>{release=resolve;});
 const h=harness({running:true,cancelGate});await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1);
  view.receive({type:'cancel',run_id:'old'});await until(()=>view.posted.some(m=>m.type==='cancel-error'&&m.run_id==='old'));
  view.receive({type:'cancel',run_id:'finished'});view.receive({type:'cancel',run_id:'finished'});
  await until(()=>h.requests.includes('/v1/runs/finished/cancel'));release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(h.requests.filter(path=>path.endsWith('/cancel')),['/v1/runs/finished/cancel']);
 }finally{release();view.close();}
});

test('selecting an active external run binds the clock before its first replayed event',async()=>{
  const active={id:'external',session_id:'saved',state:'running',parent_id:'',node_id:'',graph_root:false};
  const h=harness({runs:[active,{...active,id:'old',state:'completed'}]});
  await h.commands.get('agentflow.open')();const view=h.views[0];
  try{
    view.receive({type:'ready'});
    await until(()=>view.posted.some(m=>m.type==='runs'&&m.selected===active.id));
    view.receive({type:'select-run',id:'old'});
    await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
    await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
    const start=view.posted.length;
    view.receive({type:'select-run',id:active.id});
    await until(()=>view.posted.slice(start).some(m=>m.type==='event'&&m.event.kind==='run.running'));
    const messages=view.posted.slice(start);
    const replay=messages.findIndex(m=>m.type==='event');
    const reset=messages.findIndex(m=>m.type==='reset-run');
    assert.ok(reset>=0);
    assert.ok(messages.slice(reset+1,replay).some(m=>m.type==='runs'&&m.selected===active.id&&m.busy),
      'Reset the old run before binding the live selection so the renderer keeps replayed timestamps');
  }finally{view.close();}
});

for(const queued of [false,true])test('editor checks original attachments after '+(queued?'Queue':'Send')+' while keeping newly staged files',async()=>{
 const active={id:'8'.repeat(32),session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const options={health:{agent_execution:true,session_inbox_dispatch:true},running:true,runs:[active],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='inbox'));
  const scope=h.backendOwners[0].metadata.workspace_id,prompt='Review the previous source',id=queued?'inbox_saved':active.id;
  const key=(queued?'xmind.pendingQueue.':'xmind.pendingTurn.')+require('node:crypto').createHash('sha256').update(JSON.stringify([scope,'saved',prompt])).digest('hex');
  const files=queued?[{path:'original.cpp',folder_id:scope,name:'original.cpp'}]:[];
  h.state.set(key,id);
  if(queued)options.inboxItems.push({id,session_id:'saved',content:prompt,state:'queued',workspace_id:scope,workspace_revision:1,created_ms:10,files});
  const staged=[{path:'next.cpp',folder_id:scope,name:'next.cpp'}];
  view.receive({type:'prompt-files-change',files:staged,revision:1});
  view.receive({type:'send',prompt,files,ticket:'lookup',[queued?'checkQueue':'checkRun']:id});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='lookup'));
  assert.equal(view.posted.findLast(m=>m.type==='submission-result').accepted,true);
  assert.equal(h.state.get(key),undefined);
  assert.equal(options.inboxItems.length,Number(queued));assert.ok(!h.requests.includes('/v1/runs'));
  view.receive({type:'send',prompt:'Review the next file',ticket:'next'});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='next'));
  assert.equal(options.inboxItems.length,Number(queued)+1);
  assert.deepEqual(options.inboxItems.at(-1).files,staged);
 }finally{view.close();}
});

test('Check queue selects the older verified claim in the editor',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:false};
 const options={health:{agent_execution:true,session_inbox_dispatch:true,inbox_receipts:true,inbox_claim_lookup:true},
  runs:[old,{...old,id:'latest'}],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  const scope=h.backendOwners[0].metadata.workspace_id,prompt='Inspect the filter',id='pending';
  const key='xmind.pendingQueue.'+require('node:crypto').createHash('sha256').update(JSON.stringify([scope,'saved',prompt])).digest('hex');
  h.state.set(key,id);
  options.archivedClaim={id,session_id:'saved',content:prompt,state:'claimed',run_id:old.id,workspace_id:scope,workspace_revision:1,created_ms:10};
  view.receive({type:'send',prompt,ticket:'check',checkQueue:id});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='check'));
  assert.equal(view.posted.findLast(m=>m.type==='submission-result').accepted,true);
  await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
  assert.equal(view.posted.findLast(m=>m.type==='runs').selected,old.id);
  assert.equal(h.state.get(key),undefined);assert.equal(options.inboxItems.length,0);
  assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('retry of a saved Send receipt selects the admitted turn without queuing or reposting',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:false};
 const active={...old,id:'7'.repeat(32),state:'running'};
 const options={health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[old],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  view.receive({type:'select-run',id:old.id});
  await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
  const scope=h.backendOwners[0].metadata.workspace_id,prompt='Inspect the filter';
  const key='xmind.pendingTurn.'+require('node:crypto').createHash('sha256').update(JSON.stringify([scope,'saved',prompt])).digest('hex');
  h.state.set(key,active.id);options.runs=[old,active];options.activeSessions={saved:{type:'running'}};
  await h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  assert.equal(view.posted.findLast(m=>m.type==='runs').selected,'old');
  view.receive({type:'send',prompt,ticket:'retry',checkRun:active.id});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='retry'));
  assert.equal(view.posted.findLast(m=>m.type==='submission-result').accepted,true);
  await until(()=>view.posted.findLast(m=>m.type==='runs').selected===active.id);
  assert.equal(h.state.get(key),undefined);assert.equal(options.inboxItems.length,0);
  view.receive({type:'send',prompt,ticket:'expired',checkRun:active.id});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='expired'));
  assert.equal(view.posted.findLast(m=>m.type==='submission-result').accepted,false);
  assert.equal(options.inboxItems.length,0);
  assert.ok(!h.requests.includes('/v1/runs'));assert.ok(h.requests.includes('/v1/runs/'+active.id));
 }finally{view.close();}
});

test('Queue targets the busy conversation while an older completed run is selected',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',graph_root:false};
 const active={...old,id:'app_'+'7'.repeat(64),state:'running'};
 const options={health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[old],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  view.receive({type:'select-run',id:old.id});
  await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
  options.runs=[old,active];options.activeSessions={saved:{type:'running'}};
  await h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  const latest=()=>view.posted.findLast(m=>m.type==='runs');
  assert.equal(latest().selected,'old');assert.equal(latest().busy,true);
  view.receive({type:'send',prompt:'Inspect the filter',ticket:'queue-one'});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='queue-one'));
  assert.equal(options.inboxItems.length,1);
  assert.equal(options.inboxItems[0].session_id,'saved');
  assert.equal(options.inboxItems[0].workspace_id,h.backendOwners[0].metadata.workspace_id);
  assert.equal(view.posted.findLast(m=>m.type==='submission-result').accepted,true);
  assert.equal(latest().selected,'old');assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

for(const phase of ['before','after','stale'])test('sidebar Send preserves ownership during navigation '+phase+' admission',async()=>{
 const admissions=[];
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const h=harness({health:{agent_execution:true},runs:[],onAdmission:async body=>{
   admissions.push(body);await gate;
   return {ok:true,status:202,json:async()=>({id:body.id,session_id:body.session_id,state:'queued',graph_root:false,parent_id:'',node_id:''})};
 }});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='Ready'));
  const session=view.posted.findLast(m=>m.type==='sessions').selected;
  view.receive({type:'send',prompt:'Check this project',ticket:'draft',expectedSession:phase==='stale'?'wrong':session});
  if(phase==='after')await until(()=>admissions.length===1);
  if(phase!=='stale')view.receive({type:'refresh'});
  release();await until(()=>view.posted.some(m=>m.type==='submission-result'));
  assert.equal(admissions.length,phase==='after'?1:0);
  assert.equal(view.posted.find(m=>m.type==='submission-result').accepted,phase==='after');
  assert.ok(!view.posted.some(m=>m.type==='user'));
 }finally{release();view.close();}
});

test('webview reload repopulates unchanged sessions before enabling another Send',async()=>{
 const h=harness({health:{agent_execution:true},runs:[]});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  for(let i=0;i<2;i++){
   const start=view.posted.length;
   view.receive({type:'ready'});
   await until(()=>view.posted.slice(start).some(m=>m.type==='status'&&m.text==='Ready'));
   const cycle=view.posted.slice(start);
   assert.equal(cycle.find(m=>m.type==='sessions')?.selected,'saved');
   assert.ok(cycle.findIndex(m=>m.type==='sessions')<cycle.findIndex(m=>m.type==='history'));
  }
  assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('returning to a background run preserves its observed quiet time until a newer event arrives',async()=>{
 const active={id:'active',session_id:'saved',state:'running',parent_id:'',node_id:'',graph_root:false};
 let clock=10000;
 const rows=[{run_id:'active',seq:1,kind:'run.running',data:{started_ms:9000}}];
 const h=harness({runs:[{...active,id:'old',state:'completed'},active],now:()=>clock,
  runEvents:async(id,after)=>rows.filter(e=>e.run_id===id&&e.seq>after)});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1);
  view.receive({type:'select-run',id:'old'});await until(()=>h.streams.length===2);
  clock=14000;
  const event={seq:2,run_id:'active',kind:'model.http_first_body',data:{}};
  rows.push(event);await h.streams.at(-1).options.onEvent(event);
  assert.ok(!view.posted.some(m=>m.type==='event'&&m.event.seq===2));
  clock=35000;view.receive({type:'select-run',id:'active'});
  await until(()=>h.streams.length===3);
  const last=()=>view.posted.findLast(m=>m.type==='event');
  assert.equal(last().event.seq,2);
  assert.equal(last().lastObservedMs,14000);
  clock=40000;
  await h.streams.at(-1).options.onEvent({...event,seq:3,kind:'model.text',data:{text:'New'}});
  assert.equal(last().lastObservedMs,40000);
 }finally{view.close();}
});

test('changing the server dismisses stale authentication before attaching the new origin',async()=>{
 let cancelled=0,waiting=false;
 const attached=[],options={external:true,backendUrl:'http://127.0.0.1:8766',
   onAttach:(origin,value)=>attached.push({origin,value}),
   waitForServerToken:token=>new Promise(resolve=>{
     waiting=true;
     token.onCancellationRequested(()=>{cancelled++;resolve('o'.repeat(48));});
   })};
 const h=harness(options);await h.activation;
 const opening=h.commands.get('agentflow.open')();
 await until(()=>waiting);
 const origin='http://127.0.0.1:8765',value='s'.repeat(48);
 options.backendUrl=origin;
 h.changeConfiguration(['agentflow.backendUrl']);
 assert.equal(cancelled,1);
 await h.commands.get('agentflow.configureToken')(value);
 await opening;
 await until(()=>attached.length===1);
 assert.deepEqual(attached,[{origin,value}]);
 assert.equal(h.inputPrompts.length,1);
 assert.equal(h.secrets.has('xmind.auth:http://127.0.0.1:8766'),false);
 assert.doesNotMatch(h.views[0].webview.html,/Connection cancelled/);
 h.views[0].close();
});

test('external startup continues once when a server token arrives during its prompt',async()=>{
 let cancelled=0,waiting=false,attached;
 const h=harness({external:true,onAttach:(origin,value)=>{attached={origin,value};},waitForServerToken:token=>new Promise(resolve=>{
  waiting=true;
  token?.onCancellationRequested(()=>{cancelled++;resolve(undefined);});
 })});
 await h.activation;
 const opening=h.commands.get('agentflow.open')();
 await until(()=>waiting);
 const supplied='s'.repeat(48);
 await h.commands.get('agentflow.configureToken')(supplied);
 assert.equal(cancelled,1);
 await opening;
 assert.equal(h.connectCalls.length,1);
 assert.deepEqual(attached,{origin:'http://127.0.0.1:8765',value:supplied});
 assert.equal(h.inputPrompts.length,1);
 assert.doesNotMatch(h.views[0].webview.html,/Connection cancelled/);
 h.views[0].close();
});

test('cancelled external authentication leaves a retry path without starting any work',async()=>{
 const options={external:true,cancelToken:true},h=harness(options);await h.activation;
 await h.commands.get('agentflow.open')();
 const view=h.views[0];
 assert.match(view.webview.html,/Connection cancelled.*Open Workspace/);
 assert.equal(h.connectCalls.length,0);assert.equal(h.secrets.size,0);
 options.cancelToken=false;
 await h.commands.get('agentflow.open')();
 assert.equal(h.connectCalls.length,1);assert.doesNotMatch(view.webview.html,/Connection cancelled/);
 view.close();
});

for(const [code,expected] of [['workspace_auth',/Configure Server Token/],['workspace_offline',/agentflow.backendUrl/],['workspace_timeout',/too long/]])
test('sidebar keeps safe recovery instructions for '+code,async()=>{
 const h=harness({external:true,beforeConnect:async()=>{throw Object.assign(new Error('private fixture'),{code});}});
 await h.activation;
 const view=h.resolveSidebarView();
 await until(()=>h.errors.length>0);
 assert.match(view.webview.html,expected);
 assert.match(view.webview.html,/Open Workspace/);
 assert.doesNotMatch(view.webview.html,/private fixture/);
});

for(const reason of ['interrupted','reauthenticate','invalid-cursor']){
 test('busy sidebar handles a stopped event stream without replaying Send: '+reason,async()=>{
  const run={id:'latest',state:'running'};
  const h=harness({health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[run],inboxItems:[]});
  await h.commands.get('agentflow.open')();const view=h.views[0];
  try{
   view.receive({type:'ready'});
   const tick=()=>h.scheduledTasks.findLast(task=>task.delay===5000);
   await until(()=>h.streams.length===1&&tick());
   const feed=h.streams[0];
   feed.resolve({reason:reason==='invalid-cursor'?'terminal':reason,cursor:feed.options.after+(reason==='invalid-cursor'?1:0)});
   await until(()=>view.posted.some(m=>m.type==='stream-state'||m.type==='error'));
   assert.ok(!view.posted.some(m=>m.type==='error'),'Observation errors must not release unrelated pending actions');
   assert.deepEqual({...view.posted.findLast(m=>m.type==='stream-state')},
    {type:'stream-state',run_id:run.id,state:reason==='interrupted'?'polling':'interrupted'});
   await tick().callback();
   assert.equal(view.posted.findLast(m=>m.type==='runs').busy,true);
   h.configureRuns([{...run,state:'completed'}]);
   await tick().callback();
   const recovered=reason==='interrupted';
   assert.equal(view.posted.findLast(m=>m.type==='runs').busy,!recovered);
   if(recovered)assert.equal(view.posted.findLast(m=>m.type==='status').text,'completed');
   assert.equal(h.streams.length,1);
   assert.ok(!h.requests.includes('/v1/runs'));
   assert.equal(h.decisions.length,0);
  }finally{view.close();}
 });
}

test('busy editor discovers CLI queue additions and cancellations without a second dispatch',async()=>{
 const inboxItems=[],h=harness({health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[{id:'active',state:'running'}],inboxItems});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  const tick=()=>h.scheduledTasks.findLast(task=>task.delay===5000);
  await until(()=>h.streams.length===1&&tick());
  const updates=()=>view.posted.filter(m=>m.type==='inbox');
  inboxItems.push({id:'app1',session_id:'saved',content:'Read intervals.cpp',state:'queued',created_ms:1});
  await tick().callback();
  assert.equal(updates().at(-1).items[0].id,'app1');
  const count=updates().length;
  await tick().callback();assert.equal(updates().length,count);
  inboxItems.length=0;await tick().callback();
  assert.equal(updates().at(-1).items.length,0);
  assert.equal(h.streams.length,1);
  assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('editor restores the inspected run before following a queued claim on startup',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:false};
 const next={...old,id:'next',state:'running'};
 const options={health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[old],
  inboxItems:[{id:'external',session_id:'saved',content:'Check the build',state:'queued',created_ms:1}]};
 const h=harness(options);
 h.state.set('xmind.observedRun',{url:'http://127.0.0.1:8765',session_id:'saved',id:old.id,inspect:true});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>h.scheduledTasks.some(task=>task.delay===5000));
  const observe=h.scheduledTasks.findLast(task=>task.delay===250);
  assert.ok(observe);
  options.runs=[old,next];
  Object.assign(options.inboxItems[0],{state:'claimed',run_id:next.id});
  await observe.callback();
  assert.equal(view.posted.findLast(m=>m.type==='runs').selected,old.id);
  assert.equal(h.state.get('xmind.observedRun').inspect,true);
  assert.ok(!view.posted.some(m=>m.type==='queued-started'));
 }finally{view.close();}
});

test('an external queue claim does not replace the earlier run inspected in VS Code',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',graph_root:false};
 const active={...old,id:'active',state:'running'},next={...active,id:'next'};
 const options={health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[old],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  view.receive({type:'select-run',id:old.id});
  await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
  const tick=()=>h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  options.runs=[old,active];options.activeSessions={saved:{type:'running'}};await tick();
  const latest=()=>view.posted.findLast(m=>m.type==='runs');
  assert.equal(latest().selected,old.id);assert.equal(latest().busy,true);
  options.inboxItems.push({id:'external',session_id:'saved',content:'Read intervals.hpp',state:'queued',created_ms:1});
  await tick();
  assert.equal(view.posted.findLast(m=>m.type==='inbox').items[0].id,'external');
  const observe=h.scheduledTasks.findLast(task=>task.delay===250);
  options.runs=[old,{...active,state:'cancelled'},next];
  Object.assign(options.inboxItems[0],{state:'claimed',run_id:next.id});
  await observe.callback();
  assert.equal(latest().selected,old.id);
  assert.ok(!view.posted.some(m=>m.type==='queued-started'));
  assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

test('queue receipt behind editor refresh follows the local submission once',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',graph_root:false};
 const active={...old,id:'active',state:'running'},next={...active,id:'local-run'};
 let release;
 const options={health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[old],
  inboxItems:[],queueReply:new Promise(resolve=>{release=resolve;})};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  view.receive({type:'select-run',id:old.id});
  await until(()=>h.state.get('xmind.observedRun')?.inspect===true);
  const tick=()=>h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  options.runs=[old,active];options.activeSessions={saved:{type:'running'}};await tick();
  view.receive({type:'send',prompt:'Read intervals.hpp',ticket:'delayed'});
  await until(()=>options.inboxItems.length===1);
  await tick();
  const receipts=()=>view.posted.filter(m=>m.type==='submission-result'&&m.ticket==='delayed');
  assert.equal(receipts().length,0);
  assert.equal(view.posted.findLast(m=>m.type==='inbox').items[0].content,'Read intervals.hpp');
  release();await until(()=>view.posted.some(m=>m.type==='queued-input'));
  const observe=h.scheduledTasks.findLast(task=>task.delay===250);
  options.runs=[old,{...active,state:'completed'},next];
  Object.assign(options.inboxItems[0],{state:'claimed',run_id:next.id});
  await observe.callback();
  assert.equal(receipts().length,1);assert.equal(receipts()[0].accepted,true);
  assert.equal(view.posted.findLast(m=>m.type==='runs').selected,next.id);
  assert.equal(view.posted.filter(m=>m.type==='queued-started').length,1);
  assert.ok(!h.requests.includes('/v1/runs'));
 }finally{release();view.close();}
});

test('Check queue fails closed in an idle editor after receipt removal',async()=>{
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:false};
 const options={health:{agent_execution:true,active_session_map:true,session_inbox_dispatch:true},runs:[old],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  view.receive({type:'send',prompt:'Inspect the filter',ticket:'expired',checkQueue:'inbox_saved'});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='expired'));
  assert.equal(view.posted.findLast(m=>m.type==='submission-result').accepted,false);
  assert.equal(options.inboxItems.length,0);assert.ok(!h.requests.includes('/v1/runs'));
  assert.ok(view.posted.some(m=>m.type==='error'&&/original queue receipt/.test(m.text)));
 }finally{view.close();}
});

for(const returnToSource of [false,true])test('late denied revision stays out of a changed editor session · return '+returnToSource,async()=>{
 const turn={run_id:'finished',session_id:'saved',first:2,last:6,state:'cancelled'};
 let release;
 const h=harness({sessions:[{id:'forked',title:'Other'},{id:'saved',title:'Saved'}],
  runs:[{id:'finished',state:'cancelled',session_id:'saved'}],
  historyPage:url=>url.searchParams.has('before')?new Promise(resolve=>{
   release=()=>resolve({messages:[{id:'msg_2',seq:2,role:'user',data:{content:'Old revision text'}}],has_more:false,next_before:null});
  }):{messages:[{id:'msg_90',seq:90,role:'assistant',data:{content:'Newer'}}],has_more:true,next_before:'msg_90',turn_metrics:[turn]}});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 const select=async id=>{
  view.receive({type:'select',id,selectionTicket:'select-'+id});
  await until(()=>view.posted.some(m=>m.selectionTicket==='select-'+id&&m.ready===true));
 };
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='runs'&&m.selected==='finished'));
  view.receive({...turn,type:'failed-prompt',revision:true,ticket:'revision'});
  await until(()=>!!release);
  await select('forked');
  if(returnToSource)await select('saved');
  release();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(view.posted.some(m=>m.type==='failed-prompt-result'),false);
  assert.equal(view.posted.some(m=>JSON.stringify(m).includes('Old revision text')),false);
  assert.ok(!h.requests.includes('/v1/runs'));assert.equal(h.decisions.length,0);
 }finally{release?.();view.close();}
});

test('editor clears the previous run, queue and history before a delayed session switch',async()=>{
 const h=harness({sessions:[{id:'other',title:'Other'},{id:'saved',title:'Saved'}]});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  const start=view.posted.length;
  view.receive({type:'select',id:'other'});
  const pending=view.posted.slice(start);
  for(const [type,key] of [['runs','runs'],['history','history'],['inbox','items']])
   assert.equal(pending.findLast(m=>m.type===type)[key].length,0);
  assert.equal(pending.at(-1).text,'Loading conversation…');
  await until(()=>h.requests.includes('/v1/sessions/other/runs'));
 }finally{view.close();}
});

test('editor selection ticket completes once and rejects a Send made during loading',async()=>{
 const h=harness({sessions:[{id:'other',title:'Other'},{id:'saved',title:'Saved'}]});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='status'&&m.text==='completed'));
  view.receive({type:'select',id:'other',selectionTicket:'switch'});
  await until(()=>view.posted.some(m=>m.selectionTicket==='switch'));
  assert.equal(view.posted.find(m=>m.selectionTicket==='switch').ready,true);
  let release;h.pauseHistory(new Promise(resolve=>{release=resolve;}));
  const reads=()=>h.requests.filter(path=>path.includes('/saved/messages')).length;
  const before=reads();
  view.receive({type:'select',id:'saved',selectionTicket:'return'});
  await until(()=>reads()>before);
  view.receive({type:'send',expectedSession:'saved',prompt:'Build',ticket:'early'});
  release([]);
  await until(()=>view.posted.some(m=>m.ticket==='early'));
  const replies=view.posted.filter(m=>m.selectionTicket==='return');
  assert.equal(replies.length,1);assert.equal(replies[0].ready,true);
  assert.equal(view.posted.find(m=>m.ticket==='early').accepted,false);
  assert.ok(!h.requests.includes('/v1/runs'));
 }finally{view.close();}
});

for(const [phase,state] of [['startup','running'],['pinned','running'],...['running','completed','failed','cancelled'].flatMap(state=>[['background',state],['inspect',state]])])test('editor follows external turns and preserves explicit inspection · '+phase+' '+state,async()=>{
 const pinned=phase==='pinned'||phase==='inspect',background=phase==='background'||phase==='inspect';
 const old={id:'old',session_id:'saved',state:'completed',parent_id:'',node_id:'',graph_root:false};
 const active={...old,id:'app_'+'b'.repeat(64),state};
 const options={health:{agent_execution:true,active_session_map:true},runs:background?[old]:[old,active]};
 const h=harness(options);
 h.state.set('xmind.observedRun',{url:'http://127.0.0.1:8765',session_id:'saved',id:old.id,...(pinned?{inspect:true}:{})});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>h.scheduledTasks.some(task=>task.delay===5000));
  if(background){
   assert.equal(view.posted.findLast(m=>m.type==='runs').selected,old.id);
   options.runs=[old,active];options.activeSessions=state==='running'?{saved:{type:'running'}}:{};
   await h.scheduledTasks.findLast(task=>task.delay===5000).callback();
  }
  const expected=pinned?old.id:active.id;
  assert.equal(view.posted.findLast(m=>m.type==='runs').selected,expected);
  assert.equal(h.state.get('xmind.observedRun').id,expected);
  assert.equal(h.state.get('xmind.observedRun').inspect,pinned?true:undefined);
  assert.ok(!h.requests.includes('/v1/runs'));assert.equal(h.decisions.length,0);
 }finally{view.close();}
});

test('VS Code resumes active observation after a rejected new conversation',async()=>{
 const h=harness({running:true,rejectCreation:true});await h.commands.get('agentflow.open')();
 const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>h.streams.length===1&&view.posted.some(m=>m.type==='inbox'));
  view.receive({type:'new',creationTicket:'failed'});
  await until(()=>view.posted.some(m=>m.type==='creation-settled'));
  assert.equal(h.streams.length,2);
  assert.equal(h.streams[1].id,h.streams[0].id);
  assert.equal(h.streams[0].options.signal.aborted,true);
  await h.streams[1].options.onEvent({seq:3,run_id:'finished',kind:'model.text',data:{text:'Continued'}});
  assert.equal(view.posted.filter(m=>m.type==='event'&&m.event.seq===3).length,1);
 }finally{view.close();}
});

test('VS Code settles the new conversation ticket after handling creation',async()=>{
 const h=harness();await h.activation;await h.commands.get('agentflow.open')();
 const view=h.views[0];view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='history'));
 view.receive({type:'new',creationTicket:'new-1'});
 await until(()=>view.posted.some(m=>m.type==='creation-settled'));
 assert.deepEqual(view.posted.filter(m=>m.type==='creation-settled').map(m=>m.creationTicket),['new-1']);
});

test('editor clipboard acknowledges only the requested copy and hides platform errors',async()=>{
 const writes=[],host=harness({writeClipboard:async text=>{writes.push(text);if(writes.length>1)throw Error('private clipboard error');}});
 await host.commands.get('agentflow.open')();const view=host.views[0];
 try{
  for(const ticket of [1,2]){
   view.receive({type:'copy',text:'\t$$?\n',ticket});
   await until(()=>view.posted.some(m=>m.type==='copy-result'&&m.ticket===ticket));
   assert.deepEqual({...view.posted.find(m=>m.type==='copy-result'&&m.ticket===ticket)},{type:'copy-result',ticket,success:ticket===1});
  }
  assert.deepEqual(writes,['\t$$?\n','\t$$?\n']);
 }finally{view.close();}
});

test('VS Code accepts queued Send while older history is stalled',async()=>{
 let release,reads=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const run={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const options={health:{agent_execution:true,session_inbox_dispatch:true},running:true,runs:[run],inboxItems:[],
   historyPage:async target=>{
     const older=target.searchParams.has('before'),seq=older?1:2;
     if(older){reads++;await gate;}
     return {messages:[{id:'msg_'+seq,seq,role:'user',data:{content:'Prompt '+seq}}],has_more:!older,next_before:older?null:'msg_2'};
   }};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
   view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.historyHasMore));
   view.receive({type:'history-older'});await until(()=>reads===1);
   view.receive({type:'send',expectedSession:'saved',ticket:'next',prompt:'Review the tests'});
   await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='next'&&m.accepted));
   assert.equal(options.inboxItems.length,1);assert.equal(reads,1);
   release();await until(()=>view.posted.some(m=>m.preserveOlder&&m.history.length===2));
 }finally{release();view.close();}
});

test('literal slash prompts use the normal editor inbox and preserve exactly one escape on retry',async()=>{
 const run={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const options={health:{agent_execution:true,session_inbox_dispatch:true,dev_servers:true},running:true,runs:[run],inboxItems:[],inboxFull:true};
 const host=harness(options);await host.commands.get('agentflow.open')();const view=host.views[0];
 try{
  view.receive({type:'ready'});await until(()=>host.streams.length===1&&view.posted.some(m=>m.type==='inbox'));
  const send=async(ticket,prompt)=>{
   view.receive({type:'send',ticket,prompt});
   const result=()=>view.posted.find(m=>m.type==='submission-result'&&m.ticket===ticket);
   await until(result);return result();
  };
  assert.equal((await send('first','//cancel')).rejection,'queue_full');
  options.inboxFull=false;
  assert.equal((await send('retry','//cancel')).accepted,true);
  assert.equal((await send('path','///path')).accepted,true);
  assert.equal((await send('server','//server stop 5173')).accepted,false);
  assert.equal((await send('command','/review/security')).accepted,false);
  assert.deepEqual(options.inboxItems.map(item=>item.content),['/cancel','//path']);
  assert.deepEqual(host.commandRequests,[]);assert.ok(!host.requests.some(x=>x.endsWith('/cancel')));
 }finally{view.close();}
});

test('literal slash in the idle editor bypasses the workspace catalogue',async()=>{
 const admissions=[],run={id:'literal',session_id:'saved',state:'queued',graph_root:false,parent_id:'',node_id:''};
 const host=harness({onAdmission:body=>{admissions.push(body);return {ok:true,status:202,json:async()=>run};}});
 await host.commands.get('agentflow.open')();const view=host.views[0];
 try{
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='history'));
  view.receive({type:'send',prompt:'//review/security "file name.cpp"'});
  await until(()=>admissions.length===1);
  assert.equal(admissions[0].prompt,'/review/security "file name.cpp"');
  assert.deepEqual(host.commandRequests,[]);
 }finally{view.close();}
});

test('confirmed cancellation survives a disconnected editor queue refresh',async()=>{
 const run={id:'active',session_id:'saved',state:'running',graph_root:false,parent_id:'',node_id:''};
 const options={health:{agent_execution:true,session_inbox_dispatch:true,inbox_receipts:true},running:true,runs:[run],inboxItems:[]};
 const h=harness(options);await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  const receipt={id:'q1',session_id:'saved',state:'cancelled',workspace_id:h.backendOwners[0].metadata.workspace_id,workspace_revision:1,created_ms:10};
  const item={...receipt,content:'edit this',files:[{path:'src/example.js',folder_id:'root',name:'example.js'}],state:'queued',hold_reason:'previous_turn_failed'};
  options.inboxItems.push(item,{...item,id:'q2',content:'keep this'});
  options.cancelReceipt=receipt;
  view.receive({type:'ready'});await until(()=>view.posted.some(m=>m.type==='inbox'));
  view.receive({type:'cancel-inbox',expectedSession:'saved',id:item.id,ticket:'remove'});
  await until(()=>view.posted.some(m=>m.type==='inbox-cancel-settled'));
  assert.ok(options.inboxReadError);
  assert.deepEqual(view.posted.find(m=>m.type==='queued-input-cancelled').heldFiles,item.files);
  assert.deepEqual(view.posted.filter(m=>m.type==='queued-input-cancelled').map(m=>m.heldText),[item.content]);
  assert.deepEqual(view.posted.findLast(m=>m.type==='inbox').items.map(i=>i.id),['q2']);
 }finally{view.close();}
});

test('editor refuses a saved grant when the proposal resources changed',async()=>{
 const proposal={id:'resource-change',run_id:'older-run',workspace_id:'windows-local-file-v1:1:0',tool:'read_file',
  state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:'{}',result_json:'{}',resources:['src/a']};
 const h=harness({sessionPermissions:[proposal],permissionOperation:{...proposal,resources:['src/b']},
  runs:[{id:'finished',session_id:'saved',state:'completed'}]});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>view.posted.some(m=>m.type==='operations'&&m.operations.some(item=>item.id===proposal.id)));
  view.receive({type:'decide',id:proposal.id,decision:'allow',grantResource:true});
  await until(()=>h.sessionPermissionReplies.length||view.posted.some(m=>m.type==='error'&&m.text.includes('changed')));
  assert.equal(h.sessionPermissionReplies.length,0);assert.equal(h.decisions.length,0);
 }finally{view.close();}
});
test('editor rechecks the session grant ID before saving a resource permission',async()=>{
 const grant={action:'read_file',resource:'src/a',grant_id:'grant-one',grantable:true};
 const operation={id:'grant-change',run_id:'older-run',workspace_id:'windows-local-file-v1:1:0',tool:'read_file',
  state:'awaiting_approval',expires_unix_ms:Date.now()+60000,arguments_json:'{}',result_json:'{}',resources:['src/a']};
 const requests=[{...operation,agent_permission_request:grant}];
 const h=harness({sessionPermissions:requests,permissionOperation:operation,
  runs:[{id:'finished',session_id:'saved',state:'completed'}]});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>view.posted.some(m=>m.type==='operations'&&m.operations.some(item=>item.id===operation.id)));
  requests[0]={...operation,agent_permission_request:{...grant,grant_id:'grant-two'}};
  view.receive({type:'decide',id:operation.id,decision:'allow',grantResource:true});
  await until(()=>h.sessionPermissionReplies.length||view.posted.some(m=>m.type==='error'&&m.text.includes('scope changed')));
  assert.equal(h.sessionPermissionReplies.length,0);assert.equal(h.decisions.length,0);
 }finally{view.close();}
});

test('VS Code Send uses the restored session and profile while a slow saved catalogue is still pending',async()=>{
 const registry={revision:4,active:'saved',profiles:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 const run={id:'profile-turn',session_id:'restored',state:'queued',graph_root:false,parent_id:'',node_id:''};
 const admissions=[],discoveries=[];
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 const h=harness({health:{agent_execution:true,provider_profile_admission:true},initialSessionId:run.session_id,sessions:[{id:run.session_id,title:'Restored'}],runs:[],
  catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},profileRegistry:()=>registry,
  profileDiscovery:body=>{discoveries.push(body);return pending;},
  onAdmission:body=>{run.id=body.id;admissions.push(body);return {ok:true,status:202,json:async()=>run};}});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  await until(()=>discoveries.length===1);
  view.receive({type:'send',prompt:'Review the build configuration',ticket:'while-discovering'});
  await until(()=>admissions.length===1);
  assert.equal(admissions[0].session_id,run.session_id);
  assert.equal(admissions[0].provider_profile_id,'saved');
  assert.equal(admissions[0].expected_provider_revision,4);
  assert.equal(admissions[0].model_id,'fixture-current');
  release([{id:'another'},{id:'fixture-current'}]);
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='while-discovering'&&m.accepted));
  assert.equal(discoveries.length,1);assert.equal(admissions.length,1);assert.deepEqual(h.errors,[]);
 }finally{release([]);view.close();}
});

test('VS Code retries a timed-out saved catalogue without delaying Send or changing the selected model',async()=>{
 const registry={revision:4,active:'saved',profiles:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 const discoveries=[],admissions=[];
 let release;
 const retry=new Promise(resolve=>{release=resolve;});
 const h=harness({health:{agent_execution:true,provider_profile_admission:true},initialSessionId:'restored',
  sessions:[{id:'restored',title:'Restored'}],runs:[],catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},
  profileRegistry:()=>registry,profileDiscovery:body=>{
   discoveries.push(body);
   if(discoveries.length===1)throw Object.assign(Error('Model discovery timed out'),{status:504});
   return retry;
  },
  onAdmission:body=>{
   admissions.push(body);
   return {ok:true,status:202,json:async()=>({id:body.id,session_id:'restored',state:'queued',graph_root:false,parent_id:'',node_id:''})};
  }});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});
  const timeout=()=>view.posted.find(m=>m.type==='settings-state'&&m.timedOut);
  await until(timeout);
  const lookup=timeout().activeLookup;
  view.receive({type:'retry-model-list',lookup:{...lookup,revision:0}});
  view.receive({type:'retry-model-list',lookup});
  view.receive({type:'retry-model-list',lookup});
  await until(()=>discoveries.length===2);
  view.receive({type:'send',prompt:'Check the current build',ticket:'during-retry'});
  await until(()=>admissions.length===1);
  assert.equal(admissions[0].session_id,'restored');
  assert.equal(admissions[0].provider_profile_id,'saved');
  assert.equal(admissions[0].expected_provider_revision,4);
  assert.equal(admissions[0].model_id,'fixture-current');
  assert.ok(!view.posted.some(m=>m.type==='model-list-retry-ended'));
  release([{id:'alternate'},{id:'fixture-current'}]);
  await until(()=>view.posted.some(m=>m.type==='model-list-retry-ended'));
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='during-retry'&&m.accepted));
  const list=view.posted.filter(m=>m.type==='model-list').at(-1);
  assert.equal(list.model,'fixture-current');
  assert.ok(list.models.some(m=>m.id==='alternate'));
  assert.deepEqual(discoveries,Array(2).fill({id:'saved',route_id:'openai.responses',expected_revision:4}));
  assert.equal(admissions.length,1);assert.deepEqual(h.errors,[]);
 }finally{release([]);view.close();}
});

test('VS Code reopened model lookup finishes before discarded and startup replies',async()=>{
 const registry={revision:4,active:'saved',profiles:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 const pending=[],writes=[];
 const h=harness({health:{agent_execution:true,provider_profile_admission:true},runs:[],
  catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},profileRegistry:()=>registry,
  profileDiscovery:()=>new Promise(resolve=>pending.push(resolve)),profileSave:body=>writes.push(body)});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 const lookup=()=>view.receive({type:'saveProviderKey',key:'',profile:'saved',route:'openai.responses'});
 try{
  view.receive({type:'ready'});await until(()=>pending.length===1);
  // The first manual lookup joins startup. Stop it before testing two fresh
  // requests so all three late-reply races still run against distinct reads.
  lookup();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pending.length,1);
  view.receive({type:'discardProviderKey'});
  lookup();await until(()=>pending.length===2);
  view.receive({type:'discardProviderKey'});lookup();
  await until(()=>pending.length===3);
  pending[2]([{id:'alternate'},{id:'fixture-current'}]);
  await until(()=>view.posted.some(m=>m.type==='settings-state'&&m.complete));
  pending[1]([{id:'discarded'}]);pending[0]([{id:'background'}]);
  await new Promise(resolve=>setImmediate(resolve));
  const lists=view.posted.filter(m=>m.type==='model-list');
  assert.equal(lists.at(-1).model,'fixture-current');
  assert.ok(lists.at(-1).models.some(m=>m.id==='alternate'));
  assert.ok(!lists.some(list=>list.models.some(m=>['discarded','background'].includes(m.id))));
  assert.equal(view.posted.filter(m=>m.type==='settings-state'&&m.complete).length,1);
  assert.deepEqual(writes,[]);assert.deepEqual(h.errors,[]);
 }finally{for(const resolve of pending)resolve([]);view.close();}
});

test('VS Code first Send shares the startup lookup while creating its conversation',async()=>{
 const registry={revision:4,active:'saved',profiles:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 let release,reads=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const h=harness({health:{agent_execution:true,provider_profile_admission:true},sessions:[],firstSession:{id:'saved',title:'Inspect this project'},runs:[],
  catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},profileRegistry:()=>registry,
  profileDiscovery:()=>{reads++;return gate;},
  onAdmission:body=>({ok:true,status:202,json:async()=>({id:body.id,session_id:'saved',state:'queued',graph_root:false,parent_id:'',node_id:''})})});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>reads===1);
  view.receive({type:'send',prompt:'Inspect this project',ticket:'first-send'});
  await until(()=>view.posted.some(m=>m.type==='submission-result'&&m.ticket==='first-send'));
  assert.ok(view.posted.some(m=>m.type==='submission-result'&&m.ticket==='first-send'&&m.accepted));
  assert.equal(reads,1);
  release([{id:'fixture-current'},{id:'alternate'}]);
  await until(()=>view.posted.some(m=>m.type==='model-list'&&m.models.some(model=>model.id==='alternate')));
 }finally{release([]);view.close();}
});
test('VS Code first conversation reaches native creation before a slow saved catalogue returns',async()=>{
 const registry={revision:4,active:'saved',profiles:[{id:'saved',route_id:'openai.responses',provider:'openai',model:'fixture-current',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true}]};
 let release,started=false;
 const pending=new Promise(resolve=>{release=resolve;});
 const h=harness({health:{agent_execution:true,provider_profile_admission:true},sessions:[],rejectCreation:true,
  catalogue:{models:[{id:'fixture-current'}],default_model:'fixture-current'},profileRegistry:()=>registry,
  profileDiscovery:()=>{started=true;return pending;}});
 await h.commands.get('agentflow.open')();const view=h.views[0];
 try{
  view.receive({type:'ready'});await until(()=>started);
  view.receive({type:'new',creationTicket:'first'});
  await until(()=>view.posted.some(m=>m.type==='creation-settled'&&m.creationTicket==='first'));
  assert.ok(view.posted.some(m=>m.type==='error'&&/Creation rejected/.test(m.text)));
 }finally{release([]);view.close();}
});

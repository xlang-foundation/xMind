'use strict';
(() => {
const fileReview=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/patch-review').fileReview:globalThis.XMindPatchReview.fileReview;
const copyToClipboard=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').copyToClipboard:globalThis.XMindBackend.copyToClipboard;
const viewEnrollmentWire=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').providerEnrollmentWire:globalThis.XMindBackend.providerEnrollmentWire;
const validateEditInspection=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').validateEditInspection:globalThis.XMindBackend.validateEditInspection;
const canRestoreFileOperation=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/patch-review').canRestoreFileOperation:globalThis.XMindPatchReview.canRestoreFileOperation;
const ProfileController=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').ProviderProfileController:globalThis.XMindBackend.ProviderProfileController;
const observeGraphTree=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').observeGraphTree:globalThis.XMindBackend.observeGraphTree;
const reconcileTerminal=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').reconcileTerminal:globalThis.XMindBackend.reconcileTerminal;
const observeOwnedRun=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').observeOwnedRun:globalThis.XMindBackend.observeOwnedRun;
const validatePlanObservation=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').validatePlanObservation:globalThis.XMindBackend.validatePlanObservation;
const validatePlanInputText=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').validatePlanInputText:globalThis.XMindBackend.validatePlanInputText;
const ContextViewController=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').ContextViewController:globalThis.XMindBackend.ContextViewController;
const SkillViewController=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').SkillViewController:globalThis.XMindBackend.SkillViewController;
const AgentSelectionController=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').AgentSelectionController:globalThis.XMindBackend.AgentSelectionController;
const validateGraphContext=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').validateGraphContext:globalThis.XMindBackend.validateGraphContext;
const EventStreamSubscription=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').EventStreamSubscription:globalThis.XMindBackend.EventStreamSubscription;
const ApprovalHistory=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').ApprovalHistory:globalThis.XMindBackend.ApprovalHistory;
const QueuedRunSelection=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').QueuedRunSelection:globalThis.XMindBackend.QueuedRunSelection;
const BackendClient=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').BackendClient:globalThis.XMindBackend.BackendClient;
const BrowserTerminalView=typeof module!=='undefined'&&module.exports?require('./terminal').BrowserTerminalView:globalThis.XMindBrowserTerminal?.BrowserTerminalView;
const decodeChatPrompt=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').decodeChatPrompt:globalThis.XMindBackend.decodeChatPrompt;
const parseWorkspaceCommand=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').parseWorkspaceCommand:globalThis.XMindBackend.parseWorkspaceCommand;
const McpAuthorizationController=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').McpAuthorizationController:globalThis.XMindBackend.McpAuthorizationController;
const SessionHistoryPager=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').SessionHistoryPager:globalThis.XMindBackend.SessionHistoryPager;
const actionError=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').actionError:globalThis.XMindBackend.actionError;
const eventRequiresSnapshot=typeof module!=='undefined'&&module.exports?require('../../extensions/vscode/client').eventRequiresSnapshot:globalThis.XMindBackend.eventRequiresSnapshot;
function browserRuntime(){return typeof window==='undefined'?globalThis:window;}
function promptSessionTitle(prompt){return Array.from(prompt.replace(/\s+/gu,' ').trim()).slice(0,64).join('');}
function browserTimeoutSignal(milliseconds){const Controller=browserRuntime().AbortController;if(typeof Controller!=='function')return undefined;try{const controller=new Controller(),timer=setTimeout(()=>controller.abort(),milliseconds);controller.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});return controller.signal;}catch{return undefined;}}
function browserAbortedSignal(){const Controller=browserRuntime().AbortController;if(typeof Controller!=='function')return undefined;try{const controller=new Controller();controller.abort();return controller.signal;}catch{return undefined;}}
function browserCombinedTimeoutSignal(signal,milliseconds){
  const Controller=browserRuntime().AbortController;if(typeof Controller!=='function'||!signal)return signal;
  try{
    const controller=new Controller(),abort=()=>controller.abort();
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(()=>{
      // Expiry retires this read request, not the selected subscription. The
      // shared client resumes transport failures from its accepted cursor.
      const error=new Error('Native event observation request timed out');
      error.name='TimeoutError';controller.abort(error);
    },milliseconds);
    controller.signal.addEventListener('abort',()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);},{once:true});
    return controller.signal;
  }catch{return signal;}
}
async function browserFetch(input,options={}){const runtime=browserRuntime();try{return await runtime.fetch(input,options);}catch(error){if(!options?.signal||!/signal[\s\S]*AbortSignal/i.test(String(error?.message)))throw error;const compatible={...options};delete compatible.signal;return runtime.fetch(input,compatible);}}
// Browser authentication stays in an HttpOnly cookie. Domain validation and
// committed-event parsing remain shared with the native editor client.
const browserTransportErrors=new WeakSet();
class BrowserSessionClient extends BackendClient {
  constructor(origin,{fetchImpl=browserFetch,requestSignal=(timeoutMs=15000)=>browserTimeoutSignal(timeoutMs),onOwnerSessionLost}={}){super(origin,()=>{throw new Error('Browser views use session authentication');},fetchImpl);this.requestSignal=requestSignal;this.onOwnerSessionLost=onOwnerSessionLost;}
  async request(path,body,timeoutMs=15000,method,beforeDispatch){const init={method:method||(body===undefined?'GET':'POST'),headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin',redirect:'error'};const signal=this.requestSignal(timeoutMs);if(signal)init.signal=signal;beforeDispatch?.();
    let response;
    if(this.workspaceHeader)init.headers['X-XMind-Workspace']=this.workspaceHeader;
    try{response=await this.fetch(this.baseUrl+path,init);}
    catch(error){
      if(error?.name==='TypeError'||error?.name==='TimeoutError')browserTransportErrors.add(error);
      throw error;
    }
    const data=await BackendClient.responseJson(response);if(!response.ok){if(!signal?.aborted&&((response.status===503&&data?.detail==='Workspace owner changed; check saved results before retrying')||
      (response.status===401&&data?.detail==='Browser view session belongs to a retired workspace owner')))this.onOwnerSessionLost?.();
      else if(response.status===401&&['Browser view session is no longer active','Open this browser view from local xMind','A browser session is required','Valid browser session required'].includes(data?.detail))this.onOwnerSessionLost?.(beforeDispatch&&init.method==='POST'?body?.id:undefined);throw BackendClient.responseError(response.status,data);}return data;}
  async openEventStream(path,signal){if(signal?.aborted)throw new Error('Event stream was aborted');const init={method:'GET',headers:{Accept:'text/event-stream'},credentials:'same-origin',redirect:'error'};if(this.workspaceHeader)init.headers['X-XMind-Workspace']=this.workspaceHeader;if(signal)init.signal=browserCombinedTimeoutSignal(signal,35000);const response=await this.fetch(this.baseUrl+path,init);
    // A restarted owner invalidates the view cookie. Reconnect through
    // the existing controller without replaying any command or submission.
    if(response.status===401&&!signal?.aborted)this.onOwnerSessionLost?.();
    return response;
  }
}
const operationFields=['id','run_id','workspace_id','tool','arguments_json','result_json','expires_unix_ms','state'];
// Thin view controller. All execution, permissions and persistence stay native.
class BrowserController {
  discoverSavedModels(){
    if(this.savedModelDiscovery?.generation===this.generation)return;
    this.discoveryGeneration=this.generation;
    const entry={generation:this.generation};this.savedModelDiscovery=entry;
    entry.promise=this.discover().catch(()=>{}).finally(()=>{if(this.savedModelDiscovery===entry)this.savedModelDiscovery=undefined;});
  }
  async sidebarSessionAction(message,version){
    const client=this.client,id=message.id,action=message.action;
    try{
      if(!['rename','archive','restore','delete'].includes(action)||typeof id!=='string')throw new Error('Choose a session action.');
      const sessions=await this.sessionCatalog();if(!this.current(version)||this.client!==client)return;
      const session=sessions.find(item=>item.id===id);if(!session)throw new Error('This session is no longer available.');
      if(action==='rename'){
        if(this.health.session_rename!==true||typeof message.title!=='string'||typeof message.expected_title!=='string')throw new Error('Session renaming is unavailable.');
        await client.renameSession(id,message.title,message.expected_title);
      }else if(action==='delete'){
        if(typeof client.deleteSession!=='function')throw new Error('Session deletion is unavailable.');
        if(id===this.session){await this.command({type:'delete-session',id,sidebar_confirmed:true});return;}
        await client.deleteSession(id);
      }else{
        if(this.health?.session_archiving!==true)throw new Error('Session archiving is unavailable.');
        const receipt=await client.request('/v1/session-archives',{workspace_id:this.archiveWorkspaceId,session_id:id,archived:action==='archive'});
        if(receipt?.session_id!==id||receipt.archived!==(action==='archive'))throw new Error('Archive state was not confirmed.');
      }
      if(!this.current(version)||this.client!==client)return;await this.refreshSessions();
      if(this.current(version))this.post({type:'sidebar-session-result',id,action,success:true});
    }catch(error){if(this.current(version)&&this.client===client)this.post({type:'sidebar-session-result',id,action,success:false,text:error.status===409&&action==='rename'?'The name changed. Reopen Rename and try again.':error.message});}
  }
  async nameFirstPrompt(prompt,version){
    const client=this.client,id=this.session;
    if(this.health?.session_rename!==true||this.runs.length||!id||typeof client.historyPage!=='function')return;
    const current=()=>this.current(version)&&this.client===client&&this.session===id;
    const sessions=await client.sessions();if(!current())return;
    const session=sessions.find(item=>item.id===id);
    if(!session||!['New session','New conversation','Browser conversation'].includes(session.title))return;
    const history=await client.historyPage(id,1);if(!current()||history.messages.length)return;
    const title=promptSessionTitle(prompt);if(!title||title===session.title)return;
    try{await client.renameSession(id,title,session.title);}catch(error){if(error.status!==409)throw error;}
  }
  async readSkills(){
    if(this.disposed)return;const version=this.generation;
    if(this.health?.skill_controls!==true&&this.health?.skill_catalogue!==true){if(this.skillController)this.skillController.invalidate();return;}
    this.skillController??=new SkillViewController(this.client,m=>{if(!this.disposed)this.post(m);},()=>({session:this.session,generation:this.generation,readOnly:this.health?.skill_controls!==true,enabled:!this.disposed&&(this.health?.skill_controls===true||this.health?.skill_catalogue===true)}));
    try{await this.skillController.read();}catch(error){if(this.current(version))this.post({type:'skills-error',text:error.message});}
  }
  async readAgentSelection(){
    if(this.disposed)return;if(this.health?.agent_selection!==true){if(this.agentController)this.agentController.invalidate();return;}
    this.agentController??=new AgentSelectionController(this.client,m=>{if(!this.disposed)this.post(m);},()=>({session:this.session,generation:this.generation,enabled:!this.disposed&&this.health?.agent_selection===true}));
    try{await this.agentController.read();}catch(error){if(!this.disposed)this.post({type:'agent-selection-error',text:error.message});}
  }
  constructor(client,post,{save=()=>{},review=()=>{},clearReview=()=>{},copy,link=()=>{},confirm=()=>false,workspaceId,workspaceChanged=()=>{},subscriptionFactory=options=>new EventStreamSubscription(options)}={}){this.client=client;this.post=post;this.workspaceId=workspaceId;this.workspaceChanged=workspaceChanged;this.completedWorkspaceEffects=new Set();this.save=save;this.review=review;this.clearReview=clearReview;this.copy=copy;this.link=link;this.confirm=confirm;this.subscriptionFactory=subscriptionFactory;this.historyPager=new SessionHistoryPager(client);this.generation=0;this.cursor=0;this.runs=[];this.inbox=[];this.inboxDispatching=false;this.graphs=[];this.children=new Map();this.graphPaths=new Map();this.graphOwners=new Map();this.operations=new Map();this.runOperations=new Map();this.approvalHistory=new ApprovalHistory();this.sessionPermissionRequests=new Map();this.sessionPermissionsLoaded=false;this.models={models:[]};this.queue=Promise.resolve();this.sessionRefreshTimer=undefined;this.sessionCatalogueSignature=undefined;this.inboxSelection=new QueuedRunSelection();}
  stop({sameSession=false}={}){this.setRefreshFailure('permissions',false);clearTimeout(this.snapshotTimer);this.snapshotTimer=undefined;clearTimeout(this.permissionTimer);this.permissionTimer=undefined;clearTimeout(this.inboxObservationTimer);this.inboxObservationTimer=undefined;this.subscription?.stop();this.contextController?.invalidate();this.skillController?.invalidate();this.agentController?.invalidate();this.pendingTreeEvents=false;const hadPlan=!!this.planObservation||this.pendingPlanObservation;this.pendingPlanObservation=false;this.planReadConflicts=0;this.planObservation=undefined;if(hadPlan)this.post({type:'plan-clear'});this.clearReview();this.generation++;this.profileController?.invalidate({sameSession});}
  pendingStops=new Map();
  dispose(){
    this.disposed=true;
    const close=()=>Promise.resolve(this.client.closeConnection?.()).catch(()=>{});
    // Keep the old binding alive only for Stop requests already dispatched.
    const ids=[...this.pendingStops.keys()];
    const pending=ids.length?Promise.allSettled(this.pendingStops.values()).then(results=>
      ids.filter((_,index)=>results[index].status==='rejected')):undefined;
    if(pending)pending.then(close);else close();
    this.mcpController?.dispose();this.profileController?.dispose();this.stop();this.contextController?.dispose();
    clearTimeout(this.keyTimer);clearTimeout(this.sessionRefreshTimer);this.sessionRefreshTimer=undefined;this.selection=undefined;
    return pending;
  }
  async readContext(background=false){
    if(this.disposed)return;
    if(!this.session){this.contextController?.invalidate();return;}
    if(this.health?.context_controls!==true){if(this.contextController?.record)this.contextController.invalidate();return;}
    this.contextController??=new ContextViewController(this.client,this.post,()=>({session:this.session,model:this.model,generation:this.generation,enabled:this.health?.context_controls===true&&!this.runs.find(run=>run.id===this.runId)?.graph_root}),async()=>{
      if(this.health.provider_profile_admission!==true)return;
      this.profileController??=new ProfileController(this.client,message=>{if(message.type!=='status'||!this.runId)this.post(message);});return this.profileController.admission();
    });return background?this.contextController.observe():this.contextController.read();
  }
  current(version){return !this.disposed&&version===this.generation;}
  readHistory(session=this.session){return this.historyPager.session===session?this.historyPager.refresh():this.historyPager.select(session);}
  busy(){return this.runs.some(run=>['queued','running','paused'].includes(run.state));}
  remember(){this.save({session:this.session,run:this.runId,
    ...(this.runId&&this.inspectedRun===this.runId?{inspect:true}:{}),model:this.model,graph:this.graphId,...(this.mcpBindings!==undefined?{mcp:this.mcpBindings}:{})});}
  async readMcp(){
    if(this.disposed)return;
    if(!this.mcpController){this.mcpController=new McpAuthorizationController(this.client,this.post,{current:()=>!this.disposed,save:bindings=>{this.mcpBindings=bindings;this.remember();}});return this.mcpController.read(this.mcpBindings||[]);}
    return this.mcpController.read();
  }
  present(){
    this.post({type:'runs',runs:this.runs,selected:this.runId,busy:this.busy()});
    const pin=JSON.stringify([this.generation,this.session,this.runId,this.runs.find(r=>r.id===this.runId)?.state]);
    if(pin!==this.goalPin){
      this.goalPin=pin;
      this.goalRead=this.goalSummary=undefined;
      this.post({type:'session-goal'});
      if(this.session)void this.refreshGoal();
    }
  }
  async refreshGoal(){
    if(this.health?.session_goal_controls!==true||!this.session||this.disposed||
       (this.loadingSession!==undefined&&this.loadingSession!==this.session))return;
    const version=this.generation,session=this.session,client=this.client,read={};
    this.goalRead=read;
    const current=()=>this.goalRead===read&&this.current(version)&&session===this.session&&client===this.client&&
      (this.loadingSession===undefined||this.loadingSession===session);
    try{
      const value=await client.request('/v1/sessions/'+encodeURIComponent(session)+'/goal/summary');
      if(!current())return;
      if(value?.session_id!==session||!Number.isSafeInteger(value.revision)||value.revision<0||
         !Array.isArray(value.criteria)||!Array.isArray(value.evidence)||typeof value.objective!=='string'||
         (value.run_id&&!Array.isArray(value.tasks)))throw new Error('Invalid goal status');
      this.goalSummary=value;
      this.post({type:'session-goal',workspace:this.workspaceId,selected:this.runId,goal:value});
    }catch{
      if(!current())return;
      const hadGoal=this.goalSummary?.revision>0;
      this.goalSummary=undefined;
      this.post({type:'session-goal',unavailable:hadGoal});
    }
  }
  async acceptGoal(message){
    const goal=this.goalSummary,version=this.generation,client=this.client,session=this.session;
    const current=()=>this.current(version)&&client===this.client&&session===this.session&&!this.loadingSession&&
      message.workspace===this.workspaceId&&message.session===session&&message.run===this.runId&&
      this.goalSummary?.status==='review'&&this.goalSummary.revision===message.revision&&
      this.goalSummary.run_id===message.run;
    try{
      if(!current()||!Array.isArray(message.evidence)||message.evidence.length!==goal.criteria.length||
         !message.evidence.every(id=>goal.tasks.some(task=>task.id===id&&task.state==='completed')))
        throw new Error('Check the current goal and select a completed task for each criterion.');
      const workspace=await client.workspace(),membership=await client.workspaceMembership(workspace);
      if(!current())throw new Error('Goal changed during review.');
      await client.request('/v1/sessions/'+encodeURIComponent(session)+'/goal/accept',{
        run_id:message.run,expected_revision:message.revision,evidence:message.evidence,
        expected_workspace_id:workspace.workspace_id,expected_workspace_authority_id:workspace.authority_id,
        expected_workspace_revision:membership.revision
      });
    }finally{
      // A missing reply never authorizes replaying a write.
      if(this.current(version)&&session===this.session){
        await this.refreshGoal();
        this.post({type:'goal-review-settled',session,run:message.run,revision:message.revision});
      }
    }
  }
  async refreshCapabilities({health:observedHealth}={}){
    const version=this.generation,health=observedHealth||await this.client.health();
    if(!this.current(version))return;
    if((health.provider_profile_admission===true||health.provider_profile_setup===true)&&!this.profileController)this.profileController=new ProfileController(this.client,message=>{if(message.type!=='status'||!this.runId)this.post(message);});
    const profiles=this.profileController&&(health.provider_profile_admission!==false||health.provider_profile_setup===true||health.graph_provider_profile_admission===true);
    const [,catalogue,graphs]=await Promise.all([Object.hasOwn(health,'agent_planning')?this.client.planning():undefined,health.agent_execution?this.client.models():{models:[]},this.client.graphs().catch(error=>{if(error.status!==404)throw error;return {graphs:[]};}),profiles?this.profileController.refresh():undefined]);
    if(!this.current(version))return;if(!Array.isArray(catalogue.models)||!Array.isArray(graphs.graphs)||graphs.graphs.some(g=>typeof g.id!=='string'||!Number.isSafeInteger(g.revision)||g.revision<1||typeof g.executable!=='boolean'))throw new Error('Invalid backend capabilities');this.health=health;this.models=catalogue;this.model=catalogue.models.some(m=>m.id===this.model)?this.model:catalogue.default_model;this.graphs=graphs.graphs;if(!this.graphs.some(g=>g.id===this.graphId&&g.executable))this.graphId=undefined;this.post({type:'capabilities',execution:health.agent_execution,sessionAccessModes:health.session_access_modes===true,fileEditProposals:health.file_edit_proposals,renameSessions:health.session_rename===true,forkSessions:health.session_fork===true,sessionTransfer:true,sessionDeletion:true,agentSelection:health.agent_selection===true,models:catalogue.models,model:this.model});this.post({type:'graphs',graphs:this.graphs,selected:this.graphId});if(profiles)this.profileController.models(this.model);
  }
  async initialize(saved,{onReady,health}={}){
    this.model=saved?.model;this.graphId=saved?.graph;this.mcpBindings=saved?.mcp;
    // Reuse only the health read captured for this workspace activation.
    // Independent catalogue reads need not wait for provider/graph metadata.
    const version=this.generation;let sessions;
    if(health){this.health=health;[,sessions]=await Promise.all([this.refreshCapabilities({health}),this.sessionCatalog()]);}
    else{await this.refreshCapabilities();if(this.disposed)return;sessions=await this.sessionCatalog();}
    if(!this.current(version))return;
    const selected=sessions.find(session=>session.id===saved?.session)||sessions.at(-1);
    // A saved automatic selection can predate a run from another client.
    // Only a deliberate history inspection pins an older run across reload.
    const inspect=selected&&selected.id===saved?.session&&saved?.inspect===true;
    if(selected)await this.select(selected.id,inspect?saved.run:undefined,{sessions,onReady,profilesObserved:true,inspect});
    else{this.publishSessions(sessions);onReady?.();}
    if(this.disposed)return;this.scheduleSessionRefresh();
    if(!this.session){this.post({type:'status',text:this.health.agent_execution?'Ready':'Backend connected · open Settings to configure a model'});await this.readSkills();}
    // select() can finish a fast lookup before startup finishes reading
    // history. Do not issue a second request for that same selection.
    if(this.health?.provider_profile_admission!==false&&this.discoveryGeneration!==this.generation)this.discoverSavedModels();
  }
  async select(id,preferred,{sessions,onReady,profilesObserved=false,inspect=false}={}){this.stop();const version=this.generation;this.session=id;this.sessionModel=undefined;this.runId=undefined;this.children.clear();this.graphPaths.clear();this.graphOwners.clear();this.graph=undefined;this.operations.clear();this.runOperations.clear();this.sessionPermissionRequests.clear();this.sessionPermissionsLoaded=false;this.post({type:'graph-clear'});this.post({type:'operations',operations:[]});this.post({type:'reset-run',...(inspect?{loadingRun:true}:{})});
    let presented=false;
    try{
      // Observe independent metadata together, retaining failures until their
      // generation is checked. History can still render before metadata arrives.
      const observe=read=>Promise.resolve().then(read).then(value=>({value}),error=>({error})),previousProfile=this.profileController?.state,modelEnabled=this.health?.session_model_selection===true&&typeof this.client.sessionModel==='function';
      // Only repeat the read phase. Never replay a model change, prompt or approval.
      let history,runs,profileRead,modelRead,permissionRead;
      for(let attempt=0;;attempt++){
        profileRead=observe(()=>!profilesObserved&&(this.health?.provider_profile_admission!==false||this.health?.graph_provider_profile_admission===true)?this.profileController?.refresh():undefined);
        modelRead=observe(()=>modelEnabled?this.client.sessionModel(id):undefined);
        permissionRead=observe(()=>this.refreshSessionPermissions(version));
        try{
          [history,runs]=await Promise.all([this.historyPager.select(id),this.client.runs(id)]);
          break;
        }catch(error){
          if(!this.current(version))return;
          if(attempt||error.status!==404||!this.client.recoverHistoryConnection)throw error;
          await Promise.all([profileRead,modelRead,permissionRead]);
          if(!this.current(version))return;
          if(!await this.client.recoverHistoryConnection())throw error;
          if(!this.current(version))return;
        }
      }
      if(!this.current(version))return;
      this.post({type:'history',...history,...(inspect?{loadingRun:true}:{})});
      const profile=await profileRead;if(!this.current(version))return;if(Object.hasOwn(profile,'error'))throw profile.error;
      if(previousProfile&&(previousProfile.revision!==this.profileController.state?.revision||previousProfile.active!==this.profileController.state?.active))await this.refreshCapabilities();
      if(!this.current(version))return;let active=this.profileController?.state?.profiles?.find(profile=>profile.id===this.profileController.state.active);if(active?.model)this.model=active.model;const retainedCatalogue=this.showSelectedModel();
      if(this.health?.session_model_selection===true&&typeof this.client.sessionModel==='function'){try{const observed=modelEnabled?await modelRead:await observe(()=>this.client.sessionModel(id));if(!this.current(version))return;if(Object.hasOwn(observed,'error'))throw observed.error;const state=observed.value;this.sessionModel=state;
        if(this.profileController){
          const profiles=this.profileController.state?.profiles||[];let savedProfile=state.selected?profiles.find(profile=>profile.id===state.selected.provider_profile_id&&profile.route_id===state.selected.provider_route_id):undefined;
          if(!state.selected&&!active?.model){
            for(const message of [...(history.messages||[])].reverse()){let data=message.data;try{data??=JSON.parse(message.json);}catch{}const context=data?.provider_context;savedProfile=profiles.find(profile=>profile.model&&profile.id===context?.profile_id&&profile.route_id===context?.route_id);if(savedProfile)break;}
            savedProfile??=profiles.find(profile=>profile.model&&profile.id===this.lastModelProfile);
            const configured=profiles.filter(profile=>profile.model);if(!savedProfile&&configured.length===1)savedProfile=configured[0];
          }
          if(savedProfile&&savedProfile.id!==active?.id){await this.profileController.select(savedProfile.id);if(!this.current(version))return;await this.refreshCapabilities();if(!this.current(version))return;active=this.profileController.state.profiles.find(profile=>profile.id===this.profileController.state.active);}
        }
        if(state.selected&&active&&state.selected.provider_profile_id===active.id&&state.selected.provider_route_id===active.route_id)this.model=state.selected.model_id;else if(active?.model)this.model=active.model;this.showSelectedModel();}catch(error){if(error.status!==404)throw error;}}
      this.runs=runs;
      const preferredRun=runs.find(run=>run.id===preferred);
      const selected=preferredRun||runs.find(run=>['queued','running','paused'].includes(run.state))||runs.at(-1);
      this.inspectedRun=inspect&&preferredRun?preferredRun.id:undefined;
      this.runId=selected?.id;this.cursor=0;this.present();presented=true;this.remember();if(sessions)this.publishSessions(sessions);else await this.refreshSessions();const permissions=await permissionRead;if(!this.current(version))return;if(Object.hasOwn(permissions,'error'))throw permissions.error;this.schedulePermissionRefresh(version);this.loadingSession=undefined;onReady?.();
      // A selection acknowledgement or discovery can be retired by the immediate
      // conversation intent guard after Native has already changed profiles.
      // Recover with the freshly observed saved profile; never replay the CAS or
      // carry an unsaved key across the conversation change.
      if(this.current(version)&&previousProfile&&!retainedCatalogue&&this.profileController?.state?.active)this.discoverSavedModels();
      if(!this.current(version))return;if(this.runId){await this.poll();if(!this.current(version))return;this.watch();}else this.post({type:'status',text:'Ready'});await this.readSkills();if(!this.current(version))return;await this.readAgentSelection();if(!this.current(version))return;await this.refreshInbox();if(!this.busy())await this.drainInbox(version);
    }catch(error){
      if(inspect&&!presented&&this.current(version))this.post({type:'run-load-failed'});
      throw error;
    }
  }
  showSelectedModel(){
    const profiles=this.profileController?.state,active=profiles?.profiles.find(profile=>profile.id===profiles.active),selected=this.sessionModel?.selected;
    if(this.sessionModel){if(selected&&active&&selected.provider_profile_id===active.id&&selected.provider_route_id===active.route_id)this.model=selected.model_id;else if(!selected&&active?.model)this.model=active.model;}
    if(active?.model)this.lastModelProfile=active.id;const retained=this.profileController?.models(this.model);
    // Native profile/session metadata is authoritative while the catalogue is
    // loading. Never choose the first discovered model or persist UI defaults.
    if(!retained&&active&&this.model&&(this.model===active.model||(selected?.model_id===this.model&&selected.provider_profile_id===active.id&&selected.provider_route_id===active.route_id)))this.post({type:'model-list',models:[{id:this.model}],model:this.model});
    return retained;
  }
  async saveSessionModel(model){
    if(!this.session||this.health?.session_model_selection!==true||!this.profileController||typeof this.client.sessionModel!=='function')return;
    const session=this.session,version=this.generation,client=this.client;
    const current=()=>this.current(version)&&this.session===session&&this.client===client;
    const binding=await this.profileController.admission();if(!binding?.provider_profile_id||!current())return;
    const previous=this.sessionModel;
    const observed=previous&&previous.editable!==false?previous:await client.sessionModel(session);
    if(previous&&observed.revision!==previous.revision)throw Error('Conversation model changed. Refresh before editing.');
    if(!current()||observed.session_id!==session)return;
    const saved=await client.replaceSessionModel(session,model,binding,observed);
    if(!current())return;
    if(saved.session_id!==this.session||saved.revision!==observed.revision+1||saved.selected?.model_id!==model||saved.selected.provider_profile_id!==binding.provider_profile_id)throw new Error('Backend conversation model acknowledgement changed.');
    const active=this.profileController.state?.profiles.find(profile=>profile.id===binding.provider_profile_id);
    if(active&&saved.selected.provider_route_id!==active.route_id)throw Error('Conversation model route changed.');
    this.sessionModel=saved;return true;
  }
  watch(){
    // A faster command snapshot may already show completion while the owned
    // stream still has committed frames in flight. Drain that stream through
    // its terminal acknowledgement before retiring observation or switching.
    const pin=this.subscription?.pin,selected=this.runs.find(value=>value.id===this.runId);
    if(pin&&selected&&['completed','failed','cancelled'].includes(selected.state)&&!this.subscription.finished&&pin.root===selected.id&&pin.session===this.session&&pin.client===this.client&&pin.generation===this.generation)return;
    const run=this.runs.find(value=>value.id===this.runId&&['queued','running','paused'].includes(value.state))||this.runs.find(value=>['queued','running','paused'].includes(value.state))||((this.pendingTreeEvents||this.pendingPlanObservation)&&this.runs.find(value=>value.id===this.runId));
    if(!run||!this.session||this.disposed){this.subscription?.stop();return;}
    this.subscription??=this.subscriptionFactory({onStreamState:(state,pin)=>{
      if(!this.current(pin.generation)||this.client!==pin.client||this.session!==pin.session)return;
      if(state==='polling'&&this.health?.active_session_map!==true)state=this.subscription?.finished?'interrupted':'retrying';
      this.post({type:'stream-state',run_id:pin.root,state});
    },current:pin=>this.current(pin.generation)&&this.client===pin.client&&this.session===pin.session,onObservation:(value,pin)=>{if(this.current(pin.generation))void this.poll();},onEvent:async(event,pin)=>{
      if(!this.current(pin.generation))return;
      if(pin.root===this.runId&&event.seq>this.cursor){
        if(event.run_id!==this.runId&&!this.children.has(event.run_id))await this.poll();
        if(!this.current(pin.generation))return;
        if(event.seq>this.cursor){const child=this.children.get(event.run_id);if(event.run_id!==this.runId&&!child)throw new Error('Refresh the owned child before displaying its event');this.post({type:event.run_id===this.runId?'event':pin.scope==='graph'?'graph-event':'owned-event',event,node_id:this.graphPaths.get(event.run_id)?.join('/')??child?.node_id,child_id:event.run_id});this.cursor=event.seq;}
      }
      if(eventRequiresSnapshot(event))this.scheduleSnapshot(pin);
    },onEnd:async(result,pin)=>{if(!this.current(pin.generation))return;await this.poll();if(this.current(pin.generation))this.watch();}});
    this.subscription.watch({client:this.client,root:run.id,session:this.session,scope:run.graph_root?'graph':this.health?.owned_child_observation===true?'tree':'run',generation:this.generation,after:run.id===this.runId?this.cursor:0});
  }
  scheduleSnapshot(pin){if(this.snapshotTimer||!this.current(pin.generation))return;this.snapshotTimer=setTimeout(()=>{this.snapshotTimer=undefined;if(this.current(pin.generation))this.poll().then(()=>{if(this.current(pin.generation))this.watch();});},100);}
  async sessionCatalog(){
    if(this.health?.workspace_session_catalogue===1&&typeof this.client.workspaceSessionCatalogue==='function'){
      const value=await this.client.workspaceSessionCatalogue();this.archiveWorkspaceId=value.workspace_id;return value.sessions;
    }
    const archiveEnabled=this.health?.session_archiving===true,activeEnabled=this.health?.active_session_map===true&&typeof this.client.activeSessions==='function';
    let [sessions,state,response]=await Promise.all([this.client.sessions(),archiveEnabled?this.client.request('/v1/session-archives'):undefined,activeEnabled?this.client.activeSessions().catch(error=>{if(error.status===404)return null;throw error;}):undefined]);
    if(!Array.isArray(sessions)||sessions.some(item=>!item||typeof item.id!=='string'||!item.id))throw new Error('Invalid native session catalogue');
    if(archiveEnabled){if(!state||typeof state.workspace_id!=='string'||!state.workspace_id||!Array.isArray(state.session_ids)||state.session_ids.length>4096||state.session_ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id)))throw new Error('Invalid native archived session catalogue');this.archiveWorkspaceId=state.workspace_id;const archived=new Set(state.session_ids);sessions=sessions.map(item=>({...item,archived:archived.has(item.id)}));}
    if(!activeEnabled||response===null)return sessions;
    const data=response?.data;if(!data||typeof data!=='object'||Array.isArray(data)||Object.entries(data).some(([id,value])=>!id||!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1||value.type!=='running'))throw new Error('Invalid active session map');
    const active=new Set(Object.keys(data));return sessions.map(session=>({...session,active:active.has(session.id)}));
  }
  publishSessions(sessions){const signature=JSON.stringify([this.session,sessions.map(item=>[item.id,item.title,item.active===true,item.archived===true]),this.health?.session_archiving===true]);if(signature===this.sessionCatalogueSignature)return;this.sessionCatalogueSignature=signature;this.post({type:'sessions',sessions,selected:this.session,...(this.health?.session_archiving===true?{archive_capability:true}:{})});}
  clearRemovedSession(){
    this.stop();this.session=undefined;this.loadingSession=this.selectionIntent=undefined;
    this.runId=this.inspectedRun=this.sessionModel=undefined;this.runs=[];this.inbox=[];
    this.children.clear();this.graphPaths.clear();this.graphOwners.clear();this.graph=undefined;
    this.operations.clear();this.runOperations.clear();this.sessionPermissionRequests.clear();this.sessionPermissionsLoaded=false;
    this.post({type:'reset-run'});this.present();this.remember();
    this.post({type:'history',...this.historyPager.clear()});this.post({type:'inbox',items:[]});
    this.post({type:'operations',operations:[]});this.post({type:'graph-clear'});
  }
  async refreshSessions({followExternal=false}={}){
    const version=this.generation,target=this.client,session=this.session,sessions=await this.sessionCatalog();
    if(!this.current(version)||target!==this.client||session!==this.session)return;
    // A native select falls back to its first option when the selected id
    // disappears. Reconcile the controller first so the title, access mode,
    // transcript and Send target cannot belong to different conversations.
    if(followExternal&&(session?!sessions.some(item=>item.id===session):sessions.length)){
      this.queue=this.queue.then(async()=>{
        if(!this.current(version)||target!==this.client||session!==this.session||this.loadingSession!==undefined)return;
        if(session)this.clearRemovedSession();
        const next=sessions.at(-1);
        if(!next){
          this.publishSessions(sessions);this.post({type:'status',text:'Ready · conversation removed'});return;
        }
        this.loadingSession=next.id;
        const expected=this.generation+1;
        try{await this.select(next.id,undefined,{sessions});}
        catch(error){
          if(this.current(expected)&&this.loadingSession===next.id)this.clearRemovedSession();
          if(!this.disposed)this.post({type:'error',text:error.message});
        }
      });
      await this.queue;return;
    }
    this.publishSessions(sessions);
    const pin=this.subscription?.pin;
    if(this.busy()&&this.subscription?.snapshotFallback&&pin&&pin.generation===version&&
       pin.session===this.session&&pin.client===this.client&&pin.origin===this.client.baseUrl){
      await this.poll();
      return;
    }
    // A CLI enqueue changes the inbox without generating a run event.
    if(this.busy()&&this.health?.session_inbox_dispatch===true){
      await this.refreshInbox(true);
      return;
    }
    // Discover turns admitted by another client, including turns that finish
    // between catalogue refreshes. Keep the user's inspected run selected.
    if(this.health?.active_session_map===true&&this.session&&!this.busy()){
      const target=this.client,session=this.session,runs=await target.runs(session);
      if(!this.current(version)||target!==this.client||session!==this.session)return;
      if(JSON.stringify(runs)!==JSON.stringify(this.runs)){
        const selected=this.runId;
        const next=QueuedRunSelection.externalTarget(session,this.runs,runs);
        if(followExternal&&selected&&this.inspectedRun!==selected&&next&&next.id!==selected){
          // Only the background timer can wait on the command queue. A Send
          // or an explicit selection may have won while the list was read.
          this.queue=this.queue.then(async()=>{
            if(!this.current(version)||target!==this.client||session!==this.session||
               this.loadingSession!==undefined||this.runId!==selected||this.inspectedRun===selected||this.busy())return;
            await this.select(session,undefined,{sessions});
          }).catch(error=>{if(!this.disposed)this.post({type:'error',text:error.message});});
          await this.queue;
          return;
        }
        this.runs=runs;
        // Preserve an inspected root, but adopt the first root when this
        // conversation was empty so transcript/status polling has an owner.
        if(!this.runId&&runs.length){this.runId=runs.at(-1).id;this.cursor=0;this.remember();}
        this.present();if(this.runId)await this.poll();if(this.current(version))this.watch();
      }else if(followExternal&&this.runId){
        // A review can be committed after the final run event. Probe one
        // unresolved operation per tick, even when inspecting an older run.
        const pending=[...this.runOperations.values()].filter(item=>item.state==='uncertain');
        if(!pending.length||typeof target.operation!=='function')return;
        const root=this.runId,observed=pending[(this.reviewIndex??0)%pending.length];
        this.reviewIndex=((this.reviewIndex??0)+1)%pending.length;
        if(observed.run_id!==root&&!this.children.has(observed.run_id))return;
        const current=await target.operation(observed.id,{session_id:session,run_id:observed.run_id});
        if(!this.observing(root,version)||target!==this.client||session!==this.session||
           this.runOperations.get(observed.id)!==observed||this.busy())return;
        // Use the normal snapshot for event cursors and ownership validation.
        // Never reconstruct activity or submit a review from a timer.
        if(current?.id===observed.id&&current.run_id===observed.run_id&&current.tool===observed.tool&&
           current.workspace_id===observed.workspace_id&&current.state!==observed.state)await this.poll();
      }
    }
  }
  refreshFailures=new Set();
  setRefreshFailure(source,failed){
    if(this.refreshFailures.has(source)===failed)return;
    if(failed)this.refreshFailures.add(source);
    else this.refreshFailures.delete(source);
    this.post({type:'background-refresh',sessions:this.refreshFailures.has('sessions'),permissions:this.refreshFailures.has('permissions')});
  }
  async observeRefresh(source,version,read){
    try{
      await read();
      if(this.current(version))this.setRefreshFailure(source,false);
    }catch(error){
      if(!this.current(version))return;
      // A scheduled read retries on its own timer. Keep action errors intact.
      const transient=browserTransportErrors.has(error);
      this.setRefreshFailure(source,transient);
      if(!transient)this.post({type:'error',text:error.message});
    }
  }
  scheduleSessionRefresh(){
    clearTimeout(this.sessionRefreshTimer);
    if(this.disposed||this.health?.active_session_map!==true)return;
    this.sessionRefreshTimer=setTimeout(async()=>{
      this.sessionRefreshTimer=undefined;
      if(this.disposed)return;
      // A revision or review may change without a new run or stream event.
      void this.refreshGoal();
      await this.observeRefresh('sessions',this.generation,()=>this.refreshSessions({followExternal:true}));
      if(!this.disposed)this.scheduleSessionRefresh();
    },5000);
  }
  publishOperations(items){
    if(items)this.runOperations=ApprovalHistory.index(items,this.workspaceId,text=>this.post({type:'error',text}));
    this.approvalHistory.reconcile(this.session,this.runOperations,this.sessionPermissionRequests);
    const merged=new Map([...this.runOperations].filter(([id,item])=>!this.sessionPermissionsLoaded||item.state!=='awaiting_approval'||this.sessionPermissionRequests.has(id)||item.run_id===this.runId||this.children.has(item.run_id)));
    // A separately refreshed permission list may predate an observed decision.
    for(const [id,item]of this.sessionPermissionRequests)if(!merged.has(id)||merged.get(id).state==='awaiting_approval')merged.set(id,item);
    this.operations=merged;this.post({type:'operations',operations:[...merged.values()].map(item=>({...item,node_id:this.graphPaths.get(item.run_id)?.join('/')??this.children.get(item.run_id)?.node_id}))});
    const changed=[];for(const item of merged.values()){if(!['succeeded','failed','uncertain'].includes(item.state))continue;const key=item.id+':'+item.state;if(this.completedWorkspaceEffects.has(key))continue;this.completedWorkspaceEffects.add(key);changed.push(item);}
    while(this.completedWorkspaceEffects.size>4096)this.completedWorkspaceEffects.delete(this.completedWorkspaceEffects.values().next().value);
    if(changed.length&&!this.disposed)this.workspaceChanged(changed);
  }
  async refreshSessionPermissions(version=this.generation){if(!this.session||typeof this.client.sessionPermissions!=='function')return;const session=this.session,result=await this.client.sessionPermissions(session);if(!this.current(version)||session!==this.session)return;if(!result||result.session_id!==session||!Array.isArray(result.requests)||result.requests.length>256||result.requests.some(item=>!item||typeof item.id!=='string'||typeof item.run_id!=='string'||item.state!=='awaiting_approval'||!Number.isSafeInteger(item.expires_unix_ms)))throw new Error('Invalid session permission request list');this.sessionPermissionRequests=ApprovalHistory.index(result.requests,this.workspaceId,text=>this.post({type:'error',text}));this.sessionPermissionsLoaded=true;this.publishOperations();}
  schedulePermissionRefresh(version=this.generation){
    clearTimeout(this.permissionTimer);
    this.permissionTimer=setTimeout(async()=>{
      this.permissionTimer=undefined;
      if(!this.current(version)||!this.session)return;
      await this.observeRefresh('permissions',version,async()=>{
        try{await this.refreshSessionPermissions(version);}
        catch(error){
          if(!this.current(version))return;
          if(error.status!==404||!await this.client.recoverHistoryConnection?.())throw error;
          if(this.current(version))await this.refreshSessionPermissions(version);
        }
      });
      if(this.current(version))this.schedulePermissionRefresh(version);
    },2500);
  }
  async refreshInbox(background=false){
    if(!this.session)return [];
    const version=this.generation,session=this.session,target=this.client;
    const read=this.inboxRead={},beforeCancel=this.inboxCancellation;
    const observed=await target.sessionInbox(session);
    if(!this.current(version)||this.session!==session||target!==this.client)return [];
    // A newer read or local cancellation supersedes a slow catalogue tick.
    // A foreground read started before a cancellation can also arrive late.
    // Its caller may dispatch work, so obtain a fresh list instead of replaying it.
    if(beforeCancel!==this.inboxCancellation)return this.refreshInbox(background);
    if(background&&(read!==this.inboxRead||!this.busy()))return this.inbox;
    if(!observed||!Array.isArray(observed.items)||observed.items.some(item=>!item||item.session_id!==session||typeof item.id!=='string'||typeof item.content!=='string'||!['queued','claimed'].includes(item.state)))throw new Error('Invalid native session inbox');
    if(background&&JSON.stringify(this.inbox)===JSON.stringify(observed.items))return this.inbox;
    this.inbox=observed.items;
    this.inboxSelection.observe(this.inbox,session,version,this.runId,this.runs,this.inspectedRun);
    this.post({type:'inbox',items:this.inbox});
    this.scheduleInboxObservation(version,session);
    return this.inbox;
  }
  scheduleInboxObservation(version,session){
    clearTimeout(this.inboxObservationTimer);this.inboxObservationTimer=undefined;
    if(this.health?.session_inbox_dispatch!==true||!this.current(version)||session!==this.session)return;
    if(this.runs.some(run=>run.id===this.runId&&['queued','running','paused'].includes(run.state)))return;
    if(!this.inbox.some(item=>item.state==='queued')&&!this.inboxSelection.next(this.inbox,this.runs,this.runId,session,version))return;
    this.inboxObservationTimer=setTimeout(async()=>{
      this.inboxObservationTimer=undefined;if(!this.current(version)||session!==this.session)return;
      const selected=this.runId;
      let observationVersion=version;
      try{
        const items=await this.refreshInbox();if(!this.current(version)||this.runId!==selected)return;
        const item=this.inboxSelection.next(items,this.runs,this.runId,session,version);if(!item)return;
        if(this.subscription?.pin&&this.subscription.pin.root===this.runId&&!this.subscription.finished)return;
        const run=await this.client.status(item.run_id);if(!this.current(version)||this.runId!==selected)return;
        if(run.id!==item.run_id||run.session_id!==session||run.parent_id)return;
        const runs=await this.client.runs(session);if(!this.current(version)||this.runId!==selected)return;
        if(!runs.some(value=>value.id===run.id&&value.session_id===session&&!value.parent_id))return;
        this.stop({sameSession:true});this.inboxSelection.advance(item.id,session,version,this.generation);const adopted=this.generation;observationVersion=adopted;
        this.runs=runs;this.runId=run.id;this.cursor=0;this.children.clear();this.graphPaths.clear();this.graph=undefined;this.operations.clear();this.runOperations.clear();this.post({type:'graph-clear'});this.post({type:'operations',operations:[]});this.post({type:'reset-run'});this.present();this.remember();this.post({type:'queued-started',item,run});
        if(this.snapshotPromise)await this.snapshotPromise;
        if(this.current(adopted)){await this.poll();this.watch();this.schedulePermissionRefresh(adopted);}
      }catch(error){if(this.current(observationVersion))this.post({type:'error',text:error.message});}
    },250);
  }
  async queuePrompt(prompt,version,files=[],workspaceRevision,acknowledge=()=>{},recovered){if(!this.session)throw new Error('Select a conversation before queuing another prompt');if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1048576)throw new Error('Queued prompt must contain 1-1048576 characters');const uuid=browserRuntime().crypto?.randomUUID?.(),id=uuid?'inbox_'+uuid.replaceAll('-',''):`inbox_${Date.now()}_${Math.random().toString(16).slice(2)}`;const item=recovered??await this.client.enqueueSessionInput(this.session,prompt,id,files,workspaceRevision);acknowledge(true);if(!this.current(version))return;if(this.inspectedRun){this.inspectedRun=undefined;this.remember();}this.inboxSelection.remember(item,this.session,version);await this.refreshInbox();if(!this.current(version))return;this.post({type:'queued-input',item});}
  async cancelQueuedPrompt(id,version,ticket){
    const session=this.session,client=this.client,item=this.inbox.find(i=>i.id===id);
    if(!session||typeof id!=='string'||id.length>128||!item)throw Error('Select a queued prompt in this conversation');
    const current=()=>this.current(version)&&this.session===session&&this.client===client;
    if(item.state==='claimed')return item.run_id;
    if(item.state!=='queued')throw Error('This prompt is no longer queued.');
    let receipt;
    try{receipt=await client.cancelSessionInput(session,id,item);}
    catch(error){
      if(current())await this.refreshInbox().catch(()=>{});
      if(error.claimedRunId)return error.claimedRunId;
      if(current())throw error;
      return;
    }
    if(!current())return;
    this.inboxCancellation={};
    const confirmed=()=>this.post({type:'queued-input-cancelled',id,session,ticket,
      ...(['previous_turn_failed','goal_changed'].includes(item.hold_reason)?{heldText:item.content,heldFiles:item.files}:{})});
    // A verified point receipt is final even if the next list read disconnects.
    if(receipt?.state==='cancelled'&&receipt.session_id===session&&receipt.id===id){
      this.inbox=this.inbox.filter(row=>row.id!==id);
      this.post({type:'inbox',items:this.inbox});
      confirmed();
      await this.refreshInbox().catch(()=>{}); // Reconcile other rows on the next observation.
      return;
    }
    const latest=await this.refreshInbox();
    if(!current())return;
    const remaining=latest.find(value=>value.id===id);
    if(remaining?.state==='claimed')return remaining.run_id;
    if(remaining)throw Error('Cancellation was not confirmed. Check the queue and active run.');
    confirmed();
  }
  async drainInbox(version=this.generation){if(this.health?.session_inbox_dispatch===true||this.inboxDispatching||!this.current(version)||!this.session||this.busy()||!this.health?.agent_execution)return;this.inboxDispatching=true;const session=this.session;try{const items=await this.refreshInbox();if(!this.current(version)||session!==this.session||this.busy())return;const item=items.find(value=>value.state==='queued');if(!item||item.hold_reason)return;let binding;if(this.health?.provider_profile_admission===true){this.profileController??=new ProfileController(this.client,message=>{if(message.type!=='status'||!this.runId)this.post(message);});await this.profileController.refresh();if(!this.current(version)||session!==this.session)return;binding=await this.profileController.admission();}const run=await this.client.run(session,item.content,this.model,binding,item.id,item.files||[],item.workspace_revision);if(!this.current(version)||session!==this.session)return;this.runId=run.id;this.cursor=0;this.children.clear();this.graphPaths.clear();this.graph=undefined;this.operations.clear();this.runOperations.clear();this.post({type:'graph-clear'});this.post({type:'operations',operations:[]});this.runs=[...this.runs.filter(value=>value.id!==run.id),run];this.present();this.remember();this.post({type:'queued-started',item,run});await this.refreshInbox();if(this.current(version)&&session===this.session)this.watch();}catch(error){if(error.status===409){await this.refreshInbox();return;}if(this.current(version))this.post({type:'error',text:`Queued prompt is still saved. ${error.message}`});}finally{this.inboxDispatching=false;}}
  async poll(){
    const version=this.generation;
    if(this.snapshotPromise){this.snapshotRequested=true;return this.snapshotPromise;}
    if(!this.runId||!this.current(version))return;
    const pending=(async()=>{do{this.snapshotRequested=false;await this.pollSnapshot();}while(this.snapshotRequested&&this.runId&&this.current(version));})();this.snapshotPromise=pending;
    try{await pending;}finally{if(this.snapshotPromise===pending)this.snapshotPromise=undefined;}
  }
  // A new turn in this conversation can change runId without changing
  // generation. Never publish the preceding run's delayed status as its own.
  observing(id,version){return this.current(version)&&id===this.runId;}
  async pollSnapshot(){const version=this.generation,id=this.runId;try{
    const run=await this.client.status(id);if(!this.observing(id,version))return;
    if(!run.graph_root&&this.health?.owned_child_observation===true){await this.pollOwned(run,version);return;}
    if(run.graph_root){const events=await this.client.graphEvents(id,this.cursor),snapshot=await this.graphSnapshot(id,version);if(!snapshot)return;
      for(const event of events){if(event.seq<=this.cursor)continue;if(event.run_id!==id&&!this.children.has(event.run_id))throw new Error('Unowned graph event');this.post({type:event.run_id===id?'event':'graph-event',event,node_id:this.graphPaths.get(event.run_id)?.join('/')});this.cursor=event.seq;}
    }else{const events=await this.client.events(id,this.cursor),operations=await this.client.operations(id,this.session);if(!this.observing(id,version))return;for(const event of events){if(event.seq<=this.cursor)continue;if(event.run_id!==id)throw new Error('Unowned run event');this.post({type:'event',event});this.cursor=event.seq;}this.publishOperations(operations);}
    let latest=await this.client.status(id);if(!this.observing(id,version))return;
    const runs=await this.client.runs(this.session);if(!this.observing(id,version))return;
    latest=reconcileTerminal(latest,runs,this.session);
    if(['completed','failed','cancelled'].includes(latest.state)){
      const final=run.graph_root?await this.client.graphEvents(id,this.cursor):await this.client.events(id,this.cursor);if(!this.observing(id,version))return;
      if(run.graph_root&&!await this.graphSnapshot(id,version))return;
      for(const event of final){if(event.seq<=this.cursor)continue;if(event.run_id!==id&&!this.children.has(event.run_id))throw new Error('Unowned final event');this.post({type:event.run_id===id?'event':'graph-event',event,node_id:this.graphPaths.get(event.run_id)?.join('/')??this.children.get(event.run_id)?.node_id});this.cursor=event.seq;}
    }
    await this.refreshMcpInputs(id,version);if(!this.observing(id,version))return;const history=await this.readHistory(this.session);if(!this.observing(id,version))return;this.runs=runs;this.present();this.post({type:'transcript',...history,preserveLive:['queued','running','paused'].includes(latest.state)});this.post({type:'status',text:latest.state});await this.refreshInbox();if(this.observing(id,version)&&!this.busy())await this.drainInbox(version);
  }catch(error){if(error.status===409&&this.observing(id,version)){this.graph=undefined;this.post({type:'graph-clear'});}if(this.observing(id,version))this.post({type:'error',text:error.message});}finally{if(this.observing(id,version)){if(!this.busy())await this.readSkills();await this.readContext(true).catch(error=>{if(this.observing(id,version))this.post({type:'error',text:error.message});});}}}
  async graphSnapshot(id,version){
    const root=await this.client.graph(id);if(root.run.id!==id||root.run.session_id!==this.session)throw new Error('Graph observation changed');
    const snapshot=await observeGraphTree(this.client,root,this.session),histories={},operations=[];
    for(const child of snapshot.children){if(snapshot.definitions.get(child.id)?.type==='agent')histories[child.id]=await this.client.graphChildHistory(child.parent_id,child.id,this.session);operations.push(...await this.client.operations(child.id,this.session));if(!this.observing(id,version))return;}
    if(!this.observing(id,version))return;this.children=new Map(snapshot.children.map(child=>[child.id,child]));this.graphPaths=snapshot.paths;this.graphOwners=new Map([[root.run.id,root],...snapshot.graphs.map(value=>[value.record.run.id,value.record])]);this.graph=root;this.post({type:'graph',record:root,children:snapshot.children,histories,graphs:snapshot.graphs,treeInput:this.health?.graph_tree_human_input===true});this.publishOperations(operations);return snapshot;
  }
  async pollOwned(run,version){
    const id=this.runId,validRoot=value=>{if(value.id!==id||value.session_id!==this.session||value.parent_id||value.graph_root)throw new Error('Owned run observation identity changed');};validRoot(run);
    const publish=snapshot=>{
      this.children=new Map(snapshot.children.map(child=>[child.run.id,child.run]));
      this.post({type:'owned-children',parent:run,children:snapshot.children,histories:snapshot.histories});
      for(const event of snapshot.events){if(event.seq<=this.cursor)continue;this.post({type:event.run_id===id?'event':'owned-event',event,child_id:event.run_id});this.cursor=event.seq;}
      this.publishOperations(snapshot.operations);
    };
    let snapshot=await observeOwnedRun(this.client,run,this.session,this.cursor);if(!this.observing(id,version))return;publish(snapshot);
    run=await this.client.status(id);if(!this.observing(id,version))return;
    validRoot(run);
    const runs=await this.client.runs(this.session);if(!this.observing(id,version))return;
    run=reconcileTerminal(run,runs,this.session);
    if(['completed','failed','cancelled'].includes(run.state)){snapshot=await observeOwnedRun(this.client,run,this.session,this.cursor);if(!this.observing(id,version))return;publish(snapshot);}
    await this.readPlan(id,version);if(!this.observing(id,version))return;await this.refreshMcpInputs(id,version);if(!this.observing(id,version))return;
    const history=await this.readHistory(this.session);if(!this.observing(id,version))return;
    this.runs=runs;this.pendingTreeEvents=!snapshot.caughtUp;this.present();this.post({type:'transcript',...history,preserveLive:['queued','running','paused'].includes(run.state)});this.post({type:'status',text:run.state});await this.refreshInbox();if(!this.busy())await this.drainInbox(version);
    this.watch();
  }
  async readPlan(root,version){
    if(!Object.hasOwn(this.health||{},'agent_planning'))return;
    const target=this.client;let record;try{record=validatePlanObservation(await target.plan(root),root);}catch(error){
      if(error.status!==409)throw error;if(!this.current(version)||this.client!==target||this.runId!==root)return;
      this.planObservation=undefined;this.post({type:'plan-clear'});this.planReadConflicts=(this.planReadConflicts||0)+1;this.pendingPlanObservation=this.planReadConflicts<3;
      if(!this.pendingPlanObservation)this.post({type:'error',text:'Plan is changing. Refresh its observation before answering or resuming.'});return;
    }if(!this.current(version)||this.client!==target||this.runId!==root)return;
    if(record.run.session_id!==this.session)throw new Error('Plan conversation identity changed');
    this.planReadConflicts=0;this.pendingPlanObservation=false;this.planObservation=JSON.parse(JSON.stringify(record));this.post({type:'plan',record:this.planObservation});return this.planObservation;
  }
  async refreshMcpInputs(root,version){if(this.health?.mcp_elicitation!==true)return;const requests=[];for(const owner of new Set([root,...this.children.keys()])){requests.push(...await this.client.mcpInputs(owner));if(!this.observing(root,version))return;}this.post({type:'mcp-inputs',requests});}
  planOwner(record,id){if(record?.plan?.id===id)return record;return record?.nested_plans?.find(owner=>owner.plan.id===id);}
  planReady(record){const owners=[record,...(record?.nested_plans||[])];return record?.enabled&&record.run.state==='paused'&&record.plan&&!record.plan.halted&&owners.some(owner=>!owner.plan.halted&&(owner.plan.ready.length>0||owner.plan.report_ready))&&owners.some(owner=>owner.calls.some(call=>call.pending))&&owners.some(owner=>owner.questions.some(question=>question.state==='answered'));}
  async planCommand(message,version){
    const observed=this.planObservation,root=this.runId,session=this.session,target=this.client;
    const answer=message.type==='plan-input',observedOwner=answer?this.planOwner(observed,message.plan_id):observed;
    if(!observed?.plan||!observed.enabled||message.root!==root||observed.run.id!==root||observed.run.session_id!==session||!observedOwner||message.expected_revision!==observedOwner.plan.revision||message.expected_state_sequence!==observedOwner.plan.state_sequence)throw new Error('Refresh the selected plan before providing input or resuming');
    let question;
    if(answer){question=observedOwner.questions.find(question=>question.id===message.request);if(!['paused','running'].includes(observed.run.state)||!question||question.state!=='waiting'||question.backend_node_id!==message.backend_node_id||question.definition_revision!==message.definition_revision||question.published_event_seq!==message.published_event_seq||Date.now()>=question.expires_unix_ms)throw new Error('Refresh the current owned human question');validatePlanInputText(message.input_json);}
    else if(!this.planReady(observed))throw new Error('The selected owner has no ready paused plan');
    let fresh;try{fresh=validatePlanObservation(await target.plan(root),root);}catch(error){if(error.status===409&&this.current(version)&&target===this.client&&root===this.runId){this.planObservation=undefined;this.post({type:'plan-clear'});}throw error;}if(!this.current(version)||target!==this.client||root!==this.runId||session!==this.session)return;
    if(fresh.run.session_id!==session)throw new Error('Plan conversation identity changed');
    this.planObservation=JSON.parse(JSON.stringify(fresh));this.post({type:'plan',record:this.planObservation});
    const freshOwner=answer?this.planOwner(fresh,message.plan_id):fresh;if(!fresh.enabled||!freshOwner||freshOwner.plan.revision!==message.expected_revision||freshOwner.plan.state_sequence!==message.expected_state_sequence)throw new Error('Plan changed. Review the refreshed plan before submitting again.');
    if(answer){const actual=freshOwner.questions.find(value=>value.id===question.id);for(const field of ['id','plan_id','root_run_id','backend_node_id','definition_revision','published_event_seq','question','state','expires_unix_ms'])if(!actual||actual[field]!==question[field])throw new Error('Human question changed. Review the refreshed plan.');if(!['paused','running'].includes(fresh.run.state)||Date.now()>=actual.expires_unix_ms)throw new Error('Human question is no longer awaiting input');}
    else if(!this.planReady(fresh))throw new Error('The selected owner is no longer ready to resume');
    const result=answer?await target.planInput(root,question.id,message.input_json,message.expected_revision,message.expected_state_sequence):await target.resumePlan(root,message.expected_revision,message.expected_state_sequence);
    if(!this.current(version)||target!==this.client||root!==this.runId||session!==this.session)return;
    if(result.id!==root||result.session_id!==session||result.parent_id||result.graph_root)throw new Error('Plan controller result identity changed');
    await this.poll();this.watch();
  }
  async discover(key,id,route,preview=false){const version=this.generation;clearTimeout(this.keyTimer);this.selection=undefined;try{
    this.profileController??=new ProfileController(this.client,message=>{if(message.type!=='status'||!this.runId)this.post(message);});
    if(await this.profileController.discover(key,id,route,preview)){const active=this.profileController.state?.profiles.find(profile=>profile.id===this.profileController.state.active);if(this.current(version)&&!preview&&key===undefined&&(!id||id===active?.id)&&(!route||route===active?.route_id))this.showSelectedModel();return;}
    if(key!==undefined&&(typeof key!=='string'||!/^[\x21-\x7e]{1,32768}$/.test(key)))throw new Error('Enter your provider API key without spaces');const setup=await this.client.providerConfiguration();if(!this.current(version))return;const wire=viewEnrollmentWire(setup);this.post({type:'provider-wire',wire:setup.configured?wire:undefined});if(!setup.configured&&key===undefined)throw new Error('Open Settings and enter your OpenAI API key');this.post({type:'settings-state',busy:true,text:'Fetching models from OpenAI…'});const catalogue=await this.client.discoverProviderModels(key,setup.revision);if(!this.current(version))return;if(!Array.isArray(catalogue.models)||catalogue.models.length>4096||catalogue.models.some(m=>!m||typeof m.id!=='string'||!/^[A-Za-z0-9_.:/-]{1,256}$/.test(m.id)))throw new Error('Invalid model catalogue');const ids=[...new Set(catalogue.models.map(m=>m.id))];if(!ids.length)throw new Error('No models returned');this.selection={key,revision:setup.revision,ids,expires:key===undefined?Infinity:Date.now()+300000};key=undefined;this.post({type:'model-list',models:ids.map(id=>({id})),model:this.selection.key===undefined?setup.model:undefined});this.post({type:'settings-state',busy:false,complete:true,text:'Choose a model below to save configuration'});if(this.selection.key!==undefined)this.keyTimer=setTimeout(()=>{this.selection=undefined;this.post({type:'settings-state',busy:false,text:'Unsaved key expired · fetch models again'});},300000);
  }catch(error){if(this.current(version))this.post({type:'settings-state',busy:false,text:error.message});throw error;}finally{key=undefined;}}
  async cancelSelected(id){
    const version=this.generation,owner=this.client;
    if(!id||id!==this.runId||!this.current(version)){
      this.post({type:'cancel-error',run_id:id});return;
    }
    if(this.pendingStops.has(id))return;
    this.post({type:'cancelling',run_id:id});
    const current=()=>this.current(version)&&this.client===owner&&this.runId===id;
    try{
      const request=owner.cancel(id);
      this.pendingStops.set(id,request);
      await request;
    }catch{
      if(current())this.post({type:'cancel-error',run_id:id});
    }finally{
      this.pendingStops.delete(id);
    }
    if(current())await this.poll();
  }
  // A status check is observation only. Never queue it behind Send or
  // refresh the conversation (which would replace the active stream).
  async checkModelWait({run_id,attempt_id}){
    const version=this.generation,session=this.session;
    if(!run_id||!this.observing(run_id,version)||!this.busy()||
       typeof attempt_id!=='string'||!/^[a-f0-9]{32}$/.test(attempt_id)||this.waitProbe)return;
    this.waitProbe=true;
    let confirmed=false;
    try{
      const run=await this.client.status(run_id);
      confirmed=run.id===run_id&&run.session_id===session&&run.state==='running';
    }catch{/* A missing observation must not interrupt the run. */}
    finally{this.waitProbe=false;}
    if(this.observing(run_id,version)&&this.session===session&&this.busy())
      this.post({type:'model-wait-status',run_id,attempt_id,confirmed});
  }
  handle(message){
    if(message?.type==='check-model-wait')return this.checkModelWait(message);
    if(message?.type==='retry-model-list'){
      const owner=this.profileController,session=this.session;
      return owner?.retrySavedList(message.lookup,()=>{
        if(!this.disposed&&owner===this.profileController&&session===this.session)this.showSelectedModel();
      });
      return;
    }
    // Release a pending read before the serialized discard and the next Send.
    if(message?.type==='discardProviderKey'){
      this.discoveryIntent=undefined;
      this.profileController?.discardDiscovery();
    }
    const discovery=message?.type==='saveProviderKey'?(this.discoveryIntent={}):undefined;
    // The picker already shows the new conversation. Retire the old
    // transcript and controls before waiting behind an outstanding read.
    const selecting=message?.type==='select'&&typeof message.id==='string';
    const intent=selecting?(this.selectionIntent={}):undefined;
    if(selecting&&(message.id!==this.session||this.loadingSession||message.selectionTicket)){
      this.loadingSession=message.id;
      this.runs=[];this.runId=undefined;this.inbox=[];
      this.post({type:'reset-run'});this.present();
      this.post({type:'history',...this.historyPager.clear()});
      this.post({type:'inbox',items:[]});
      this.post({type:'status',text:'Loading conversation…'});
    }
    const sendOwner=message?.type==='send'?{session:this.session,generation:this.generation,loading:this.loadingSession!==undefined}:undefined;
    // Stop is pinned to the rendered run. Do not wait behind a long read
    // or resolve the target again after the next selection.
    if(message?.type==='history-older'){
      const pager=this.historyPager;
      return pager.publishOlder(value=>this.post(value),()=>!this.disposed&&pager===this.historyPager&&
        pager.session===this.session&&!this.loadingSession);
    }
    if(message?.type==='failed-prompt'){
      const generation=this.generation,session=this.session,run=this.runId;
      return this.historyPager.failedPrompt(message,session,run,value=>this.post(value),
        ()=>this.current(generation)&&this.session===session&&this.runId===run&&!this.loadingSession);
    }
    if(message?.type==='cancel')return this.cancelSelected(message.run_id);
    if(message?.type==='cancel-inbox'){
      const version=this.generation,session=this.session,owner=this.client;
      const {id,ticket,expectedSession}=message;
      let claimedRunId;
      return (async()=>{
        try{
          if(this.loadingSession!==undefined||!session||session!==expectedSession)
            throw Error('Conversation changed. Check the queue before cancelling.');
          claimedRunId=await this.cancelQueuedPrompt(id,version,ticket);
        }catch(error){
          if(this.current(version)&&this.client===owner&&this.session===session)
            this.post({type:'error',text:error.message});
        }finally{
          if(!this.disposed)this.post({type:'inbox-cancel-settled',id,ticket,session,
            claimedRunId:this.client===owner&&this.session===session?claimedRunId:undefined});
        }
      })();
    }
    if(['new','select','select-run','refresh','model','select-provider'].includes(message?.type)){this.contextController?.invalidate();if(['new','select','select-run','refresh'].includes(message?.type)){this.stop();this.operations.clear();}}if(message?.type==='saveProviderKey'){const key=message.key;delete message.key;message={type:message.type,key,profile:message.profile,route:message.route,preview:message.preview===true};}this.queue=this.queue.then(async()=>{const presentationOnly=message?.type==='sidebar-session-action'&&(message.action!=='delete'||message.id!==this.session);
      let ticket=message?.type==='send'?message.ticket:undefined;
      const acknowledge=(accepted,details={})=>{
        if(typeof ticket!=='string')return;
        this.post({type:'submission-result',ticket,accepted,...details});ticket=undefined;
      };
      try{
        if(discovery&&this.discoveryIntent!==discovery){delete message.key;return;}
        if(selecting&&intent!==this.selectionIntent)return;
        if(sendOwner&&(sendOwner.loading||this.loadingSession!==undefined))
          throw new Error('Conversation not loaded. Refresh before sending.');
        if(sendOwner&&(sendOwner.generation!==this.generation||sendOwner.session!==this.session||
           (message.expectedSession!==undefined&&message.expectedSession!==(this.session??null))))
          throw new Error('Conversation changed before Send. Review your draft in the intended conversation.');
        // Only the serialized Send that owns this prompt may announce its
        // durable receipt. A reload can interrupt the POST before its reply.
        if(typeof ticket==='string')this.onSendDispatch=(session,prompt,receipt)=>{
          if(session===this.session&&prompt===decodeChatPrompt(message.prompt).prompt&&ticket)
            this.post({type:'submission-dispatched',ticket,...receipt});
        };
        if(message?.type==='model'&&Number.isSafeInteger(message.settingsTicket)){
          // A Settings choice must be backed by the current discovery, never
          // an unrelated cached catalogue after a draft expires.
          const version=this.generation;
          let saved=false,reason;
          try{
            const owner=this.profileController;
            if(owner?.state&&(!owner.draft?.preview||owner.choice()!==owner.draft))throw Error('Fetch models again before saving.');
            await this.command(message,acknowledge);
            saved=this.current(version)&&this.model===message.id;
          }catch(error){
            // Only fixed categories cross into the dialog. Never echo provider data.
            if(error.profileSaved)reason='session';
            else if(/Wait for active runs|Wait for this conversation to become idle|while execution or context maintenance owns/.test(error.message))reason='busy';
            else if(error.status===409||/changed|Fetch models again/i.test(error.message))reason='changed';
            if(this.current(version))this.showSelectedModel();
            if(!reason)throw error;
          }finally{
            if(this.current(version))this.post({type:'settings-model-result',settingsTicket:message.settingsTicket,saved,...(reason?{reason}:{})});
          }
          return;
        }
        await this.command(message,acknowledge);
        if(selecting&&intent===this.selectionIntent&&typeof message.selectionTicket==='string')
          this.post({type:'selection-result',id:message.id,selectionTicket:message.selectionTicket,ready:this.session===message.id&&this.loadingSession===undefined});
      }catch(error){
        if(selecting&&intent===this.selectionIntent&&typeof message.selectionTicket==='string')
          this.post({type:'selection-result',id:message.id,selectionTicket:message.selectionTicket,ready:false});
        if(error.code==='unconfirmed_run')acknowledge(false,{checkRun:error.admissionId});
        if(error.code==='unconfirmed_queue')acknowledge(false,{checkQueue:error.admissionId});
        if(error.code==='queue_cancelled')acknowledge(false,{queueCancelled:true});
        if(error.rejection)acknowledge(false,{rejection:error.rejection});
        throw error;
      }finally{
        this.onSendDispatch=undefined;acknowledge(false);
        if(!this.disposed&&message?.type==='new'&&typeof message.creationTicket==='string')
          this.post({type:'creation-settled',creationTicket:message.creationTicket});
      }
      if(!presentationOnly)await this.readContext(true).catch(error=>this.post({type:'error',text:error.message}));
    }).catch(error=>this.post(actionError(message,error.message)));return this.queue;}
  async admit(graph,prompt,binding,version,slashCommand,files=[],workspaceRevision,track=false){
    try{return slashCommand?await this.client.runCommand(this.session,slashCommand.id,slashCommand.arguments,this.model,binding,graph):graph?await this.client.graphRun(this.session,graph.id,graph.revision,prompt,this.model,binding,files,workspaceRevision):track?await this.client.run(this.session,prompt,this.model,binding,undefined,files,workspaceRevision,true):files.length?await this.client.run(this.session,prompt,this.model,binding,undefined,files,workspaceRevision):await this.client.run(this.session,prompt,this.model,binding);}
    catch(error){
      if(!this.current(version))return;
      const changed=await this.profileController?.reconcileAdmission(binding,error).catch(()=>false);
      if(!this.current(version))return;
      if(changed){await this.refreshCapabilities();if(!this.current(version))return;this.remember();throw new Error('Provider settings changed in another view. Review the current profile and submit again. Your draft has been kept.');}
      throw error;
    }
  }
  async command(message,acknowledge=()=>{}){if(this.disposed||!message||typeof message.type!=='string')return;const version=this.generation;
    if(message.type==='discover-commands'){
      const client=this.client,health=this.health;
      const publish=fields=>{
        if(this.current(version)&&client===this.client)this.post({type:'command-options',ticket:message.ticket,
          servers:health?.dev_servers===true&&!this.graphId,checks:health?.server_browser_checks===true,...fields});
      };
      publish({pending:health?.workspace_commands!==false});
      if(health?.workspace_commands!==false){
        try{publish({commands:(await client.commands()).commands});}
        catch{publish({unavailable:true});}
      }
      return;
    }
    if(message.type==='mcp-enabled')return this.mcpController?.setEnabled(message);
    if(message.type==='mcp-check')return this.mcpController?.check(message.server,message.revision);
    if(message.type==='mcp-refresh')return this.readMcp();
    if(message.type==='mcp-resources-refresh'){
      this.post({type:'mcp-resources',busy:true});
      try{const catalog=await this.client.mcpResources();if(this.current(version))this.post({type:'mcp-resources',busy:false,catalog});}
      catch(error){if(this.current(version))this.post({type:'mcp-resources',busy:false,error:error.message});}return;
    }
    if(message.type==='connection-snapshot-inspect'){const target=this.client;await globalThis.XMindBackend.handleRemoteSnapshotInspection(target,message,value=>this.post(value),()=>this.current(version)&&this.client===target);return;}
    if(message.type==='connection-run-inspect'){const target=this.client;await globalThis.XMindBackend.handleRemoteRunInspection(target,message,value=>this.post(value),()=>this.current(version)&&this.client===target);return;}
    if(message.type==='connection-authenticate'||message.type==='connection-authentication-read'||message.type==='connection-scopes-read'){
      const target=this.client;await globalThis.XMindBackend.handleConnectionAuthentication(target,message,value=>this.post(value),()=>this.current(version)&&this.client===target);return;
    }
    if(message.type==='connections-refresh'||message.type==='connection-save'||message.type==='connection-remove'){
      const report=(state,completed)=>{if(this.current(version))this.post({type:'connections-state',state,...(completed?{completed}:{})});};
      try{
        if(message.type!=='connections-refresh'&&this.current(version))this.post({type:'connections-state',busy:true,text:message.type==='connection-save'?'Saving Nexus address…':'Removing connection…'});
        if(message.type==='connection-save')await this.client.saveConnectionProfile(message.id,message.name,message.origin);
        else if(message.type==='connection-remove')await this.client.removeConnectionProfile(message.id);
        report(await this.client.connectionProfiles(),message.type==='connections-refresh'?undefined:message.type);
      }catch(error){if(this.current(version))this.post({type:'connections-state',error:error.message});}
      return;
    }
    if(['mcp-start','mcp-renew','mcp-cancel','mcp-open'].includes(message.type)){
      try{if(!this.mcpController)await this.readMcp();if(message.type==='mcp-start')await this.mcpController.start(message.server);else if(message.type==='mcp-renew')await this.mcpController.start(message.server,true);else if(message.type==='mcp-cancel')await this.mcpController.cancel(message.server);else this.mcpController.open(message.server,this.link);}
      catch(error){if(!this.disposed)this.post({type:'mcp-error',text:error.message});}return;
    }
    if(message.type==='access-load'||message.type==='access-change'){
      let session=this.session,accessVersion=version;
      try{
        if(this.health?.session_access_modes!==true)throw new Error('Access controls are unavailable on this backend.');
        if((message.session||undefined)!==session)throw new Error('The selected conversation changed.');
        if(!session){if(message.type!=='access-change')return;const created=await this.client.createSession('New conversation');if(!this.current(version))return;await this.select(created.id);if(this.session!==created.id||this.generation!==version+1)return;accessVersion=this.generation;session=created.id;}
        let snapshot=await this.client.sessionAccess(session);if(!this.current(accessVersion)||session!==this.session)return;
        if(message.type==='access-change'){
          if(message.revision!==snapshot.revision||message.workspace&&message.workspace!==snapshot.workspace_id)throw new Error('Permissions changed. Refresh before selecting access.');
          snapshot=await this.client.sessionAccess(session,{mode:message.mode,workspace_id:snapshot.workspace_id,expected_revision:snapshot.revision});
        }
        if(this.current(accessVersion)&&session===this.session)this.post({type:'access-state',snapshot});
      }catch(error){if(this.current(accessVersion))this.post({type:'access-error',text:error.message});}return;
    }
    if(message.type==='permission-grants-load'||message.type==='permission-grant-revoke'){
      const session=this.session;if(!session||message.session!==session){this.post({type:'permission-grants-error',text:'Select the conversation whose saved permissions you want to inspect.'});return;}
      try{let snapshot=await this.client.sessionPermissionGrants(session);if(!this.current(version)||session!==this.session)return;if(message.type==='permission-grant-revoke'){if(typeof message.id!=='string'||!Number.isSafeInteger(message.revision)||message.revision!==snapshot.revision||!snapshot.grants.some(item=>item.id===message.id))throw new Error('Saved permissions changed. Refresh the conversation permissions and try again.');snapshot=await this.client.revokeSessionPermissionGrant(session,message.id,snapshot.revision);if(!this.current(version)||session!==this.session)return;}this.post({type:'permission-grants',snapshot:{...snapshot,session_id:session}});}
      catch(error){if(this.current(version))this.post({type:'permission-grants-error',text:error.message});}return;
    }
    if(message.type==='ready')return;
    if(message.type==='skills-refresh'){if(!this.session&&this.health?.skill_controls===true){const session=await this.client.createSession('Workspace skills');if(this.current(version))await this.select(session.id);}await this.readSkills();return;}
    if(message.type==='skills-change'){try{if(this.health?.skill_controls!==true||this.busy()||!this.skillController)throw new Error('Wait for the selected conversation to become idle.');await this.skillController.change(message);}catch(error){if(this.current(version))this.post({type:'skills-error',text:error.message});}return;}
    if(message.type==='agent-select'){try{if(this.health?.agent_selection!==true||this.busy()||!this.agentController)throw new Error('Wait for this conversation to become idle before changing its agent.');await this.agentController.change(message);}catch(error){if(this.current(version))this.post({type:'agent-selection-error',text:error.message});}return;}
    if(message.type==='saveProviderKey'){let key=message.key;delete message.key;try{await this.discover(key||undefined,message.profile,message.route,message.preview);}finally{key=undefined;}return;}
    if(message.type==='discardProviderKey'){this.selection=undefined;clearTimeout(this.keyTimer);this.profileController?.invalidate();await this.refreshCapabilities();if(this.current(version))this.showSelectedModel();return;}
    if(message.type==='select-provider'){
      this.profileController??=new ProfileController(this.client,message=>{if(message.type!=='status'||!this.runId)this.post(message);});
      const before=this.profileController.state?.active;
      const selected=await this.profileController.selectAndRefresh(message.id,async()=>{
        if(!this.current(version))return;
        await this.refreshCapabilities();if(!this.current(version))return;
        this.model=this.models.default_model;this.showSelectedModel();this.remember();this.discover().catch(()=>{});
      });
      if(selected&&this.current(version)&&this.model&&before!==message.id&&this.profileController.state?.active===message.id)
        await this.saveSessionModel(this.model);
      return;
    }
    if(message.type==='refresh'){this.selection=undefined;clearTimeout(this.keyTimer);await this.refreshCapabilities();await this.refreshSessions();if(this.session)await this.select(this.session,this.inspectedRun===this.runId?this.runId:undefined,{inspect:true});try{await this.discover();}catch{}return;}
    if(message.type==='sidebar-session-action'){await this.sidebarSessionAction(message,version);return;}
    if(message.type==='delete-session'){
      const session=this.session,target=this.client;
      try{
        if(!session||message.id!==session)throw new Error('Select the conversation you want to remove.');
        if(this.busy())throw new Error('Wait for this conversation to finish before removing it.');
        const sessions=await target.sessions();if(!this.current(version)||this.client!==target)return;
        const selected=sessions.find(item=>item.id===session);if(!selected)throw new Error('The selected conversation is no longer available. Refresh the session list.');
        if(message.sidebar_confirmed!==true&&!this.confirm(`Remove “${selected.title}” from the conversation list? Immutable context and audit records remain stored. Active work prevents removal.`)){this.post({type:'session-delete-result',id:session,cancelled:true});return;}
        await target.deleteSession(session);if(!this.current(version)||this.client!==target)return;if(this.health?.session_archiving===true)await target.request('/v1/session-archives',{workspace_id:this.archiveWorkspaceId,session_id:session,archived:false}).catch(()=>{});if(!this.current(version)||this.client!==target)return;
        const remaining=await target.sessions();if(!this.current(version)||this.client!==target)return;
        if(remaining.length){await this.select(remaining.at(-1).id);if(this.disposed||this.client!==target)return;}
        else{
          this.clearRemovedSession();await this.refreshSessions();if(this.disposed||this.client!==target)return;this.post({type:'status',text:'Ready · conversation removed'});
        }
        this.post({type:'session-delete-result',id:session,success:true});
      }catch(error){if(this.current(version)&&this.client===target)this.post({type:'session-delete-result',id:session,success:false,text:error.message});}
      return;
    }
    if(message.type==='new'){
      let session;
      try{session=await this.client.createSession('Browser conversation');}
      catch(error){
        // Selection intent retired the subscription and approval snapshot.
        // Resume observation only, never retry creation on a lost response.
        if(this.current(version)&&this.session&&!this.loadingSession){
          this.watch();this.schedulePermissionRefresh(version);
          this.scheduleInboxObservation(version,this.session);
          if(this.runId)await this.poll().catch(()=>{});
        }
        throw error;
      }
      if(this.current(version))await this.select(session.id);
      return;
    }
    if(message.type==='export-session'){
      try{if(message.id!==this.session||!this.session||this.busy())throw new Error('Select an idle conversation before exporting it.');const target=this.client,archive=await target.exportSession(this.session);if(!this.current(version)||this.client!==target)return;this.post({type:'session-exported',archive});}
      catch(error){if(this.current(version))this.post({type:'session-transfer-error',text:error.message});}return;
    }
    if(message.type==='import-session'){
      try{if(!message.archive||typeof message.archive!=='object'||Array.isArray(message.archive))throw new Error('Choose a valid xMind session archive.');const target=this.client,imported=await target.importSession(message.archive);if(!this.current(version)||this.client!==target)return;await this.refreshSessions();if(!this.current(version)||this.client!==target)return;await this.select(imported.id);if(!this.disposed&&this.client===target&&this.session===imported.id)this.post({type:'session-imported',id:imported.id,title:imported.title});}
      catch(error){if(this.current(version))this.post({type:'session-transfer-error',text:error.message});}return;
    }
    if(message.type==='select'){await this.select(message.id);return;}
    if(message.type==='rename-session'){
      try{if(this.health.session_rename!==true||message.id!==this.session||typeof message.title!=='string'||typeof message.expected_title!=='string')throw new Error('Select a conversation on a backend supporting rename');await this.client.renameSession(this.session,message.title,message.expected_title);if(!this.current(version))return;await this.refreshSessions();if(this.current(version))this.post({type:'rename-result',id:message.id,success:true});}
      catch(error){if(this.current(version))this.post({type:'rename-result',id:message.id,success:false,text:error.status===409?'Conversation title changed. Refresh history and reopen Rename before saving.':error.message});}
      return;
    }
    if(message.type==='fork-session'){
      try{
        if(this.health?.session_fork!==true||message.id!==this.session||typeof message.before!=='string'||!/^msg_[1-9][0-9]*$/.test(message.before))throw new Error('Select a saved message in a conversation on a backend supporting fork.');
        if(this.busy())throw new Error('Wait for this conversation run to finish before forking it.');
        const target=this.client,fork=await target.forkSession(this.session,message.before);if(!this.current(version)||this.client!==target)return;
        if(fork.parent_id!==message.id||fork.fork.message_id!==message.before)throw new Error('Native fork receipt does not match the selected source message.');
        await this.select(fork.id);if(this.disposed||this.client!==target||this.session!==fork.id)return;this.post({type:'fork-result',id:message.id,before:message.before,success:true,session_id:fork.id});
      }catch(error){if(this.current(version))this.post({type:'fork-result',id:message.id,before:message.before,success:false,text:error.status===409?'This conversation changed or has an active run. Refresh it before forking.':error.message});}
      return;
    }
    if(message.type==='select-run'){if(!this.session)throw new Error('Select a conversation');const runs=await this.client.runs(this.session);if(!this.current(version))return;if(!runs.some(run=>run.id===message.id))throw new Error('Run belongs to another conversation');await this.select(this.session,message.id,{inspect:true});return;}
    if(message.type==='model'){
      const owner=this.profileController,preview=owner?.draft?.preview;
      if(preview&&!Number.isSafeInteger(message.settingsTicket))throw Error('Finish or close Settings before changing models.');
      if(message.profile!==undefined){
        const active=owner?.state?.profiles.find(p=>p.id===owner.state.active);
        if(!active||active.id!==message.profile||active.route_id!==message.route||active.revision!==message.revision){
          this.showSelectedModel();throw Error('Provider changed. Choose a model from the current profile.');
        }
      }
      if(!preview&&this.session&&this.health?.session_model_selection===true&&owner?.sessionChoice?.(message.id)){
        try{
          if(!await this.saveSessionModel(message.id))throw new Error('Conversation model selection unavailable');
          if(!this.current(version))return;
          this.model=message.id;this.profileController.models(message.id);this.remember();
        }catch(error){if(this.current(version))this.showSelectedModel();throw error;}
        return;
      }
      const draft=owner?.choice?.();
      let saved;
      try{saved=await owner?.save(message.id);}
      catch(error){
        if(this.current(version)&&(!draft||!owner.bound(draft)))await this.refreshCapabilities();
        throw error;
      }
      if(saved){
        if(!this.current(version))return;
        const revision=owner.state?.revision;
        try{
          await this.refreshCapabilities();
          if(!this.current(version))return;
          if(draft){
            const active=owner.state.profiles.find(p=>p.id===owner.state.active);
            if(revision!==owner.state.revision||!active||active.id!==draft.id||active.route_id!==draft.route_id||active.model!==message.id)
              throw Error('Provider settings changed. Fetch models again.');
          }
          await this.saveSessionModel(message.id);
          if(!this.current(version))return;
          this.model=message.id;owner.models(message.id);this.remember();
        }catch(error){error.profileSaved=true;throw error;}
        return;
      }
      if(this.selection){if(Date.now()>this.selection.expires||!this.selection.ids.includes(message.id))throw new Error('Fetch models and select a returned ID');const selection=this.selection,configured=await this.client.configureProvider(message.id,selection.key,selection.revision);selection.key=undefined;if(!this.current(version))return;this.post({type:'provider-wire',wire:viewEnrollmentWire(configured)});selection.revision=configured.revision;selection.expires=Infinity;clearTimeout(this.keyTimer);await this.refreshCapabilities();this.post({type:'model-list',models:selection.ids.map(id=>({id})),model:message.id});}else if(!this.models.models.some(model=>model.id===message.id))throw new Error('Select an advertised model');this.model=message.id;await this.saveSessionModel(message.id);this.remember();return;}
    if(message.type==='graph-select'){if(message.id&&!this.graphs.some(g=>g.id===message.id&&g.executable))throw new Error('Select an executable workflow');this.graphId=message.id||undefined;this.remember();this.post({type:'graphs',graphs:this.graphs,selected:this.graphId});return;}
    if(message.type==='goal-accept')return this.acceptGoal(message);
    if(message.type==='graph-input'){
      if(!this.graph||message.root!==this.runId||message.revision!==this.graph.checkpoint_revision)throw new Error('Refresh the current human step');
      const nested=message.owner!==this.runId,owner=nested?this.graphOwners.get(message.owner):this.graph;
      if(!owner||nested&&(this.health?.graph_tree_human_input!==true||owner.run.state!=='paused'||!Number.isSafeInteger(message.owner_revision)||message.owner_revision!==owner.checkpoint_revision)||!owner.checkpoint.nodes.some(n=>n.id===message.node&&n.state==='waiting_human'))throw new Error('Refresh the current human step');
      if(typeof message.input_json!=='string'||message.input_json.length>65536)throw new Error('Use bounded JSON input');
      if(nested)await this.client.graphTreeInput(this.runId,message.owner,message.node,message.input_json,message.revision,message.owner_revision);else await this.client.graphInput(this.runId,message.node,message.input_json,message.revision);
      await this.poll();this.watch();return;
    }
    if(message.type==='graph-resume'){
      const observed=this.graph,root=this.runId,session=this.session;
      if(!observed||observed.run.id!==root||observed.run.session_id!==session||message.root!==root||message.revision!==observed.checkpoint_revision||!validateGraphContext(observed.context,observed.run).resumable)throw new Error('Refresh a ready paused graph before resuming.');
      let fresh;try{fresh=await this.client.graph(root);}catch(error){if(error.status===409&&this.current(version)){this.graph=undefined;this.post({type:'graph-clear'});}throw error;}
      if(!this.current(version)||this.runId!==root||this.session!==session)return;
      if(fresh.run.id!==root||fresh.run.session_id!==session||fresh.checkpoint_revision!==message.revision||!validateGraphContext(fresh.context,fresh.run).resumable)throw new Error('Graph changed. Refresh before resuming.');
      const result=await this.client.resumeGraph(root,message.revision);if(!this.current(version)||this.runId!==root||this.session!==session)return;
      if(result.id!==root||result.session_id!==session||result.graph_root!==true)throw new Error('Graph resume ownership changed');await this.poll();this.watch();return;
    }
    if(message.type==='context-compact'){await this.readContext();await this.contextController.compact(message);return;}
    if(message.type==='plan-input'||message.type==='plan-resume'){await this.planCommand(message,version);return;}
    if(message.type==='mcp-input-answer'){const root=this.runId,target=this.client,run=message.run_id;if(!root||!this.session||(run!==root&&!this.children.has(run))||typeof message.id!=='string'||typeof message.response_json!=='string')throw new Error('Select the run that owns this MCP request.');const available=await target.mcpInputs(run);if(!this.current(version)||target!==this.client||root!==this.runId||!available.some(item=>item.id===message.id))throw new Error('This MCP request has changed or expired.');await target.answerMcpInput(run,message.id,message.response_json);if(this.current(version))await this.poll();this.watch();return;}
    if(message.type==='send'){if(typeof message.prompt!=='string'||!message.prompt.trim())return;const files=message.files===undefined?[]:message.files;if(!Array.isArray(files)||files.length>32||files.some(file=>!file||typeof file!=='object'||Array.isArray(file)||Object.keys(file).some(key=>!['path','folder_id','name'].includes(key))||typeof file.path!=='string'||!file.path||file.path.length>4096||file.path.startsWith('/')||/^[A-Za-z]:/.test(file.path)||file.path.includes('\\')||file.path.split('/').some(part=>!part||part==='.'||part==='..')||typeof file.folder_id!=='string'||!file.folder_id||file.folder_id.length>256||file.name!==undefined&&(typeof file.name!=='string'||file.name.length>255)))throw new Error('Choose valid files from the current workspace.');
      const {prompt,literal}=decodeChatPrompt(message.prompt);
      // A lost admission reply can leave the original turn running. Resolve
      // its receipt before deciding whether this message belongs in the queue.
      const submitted=message.checkQueue!==undefined?undefined:await this.client.recoverSubmittedTurn?.(this.session,prompt,files,undefined,message.checkRun);
      if(message.checkRun!==undefined&&(!submitted||submitted.id!==message.checkRun))
        throw new Error('Unable to confirm the original run. Nothing was sent.');
      if(submitted){
        acknowledge(true);
        if(this.current(version))await this.select(this.session,submitted.id);
        return;
      }
      if(!this.current(version))return;
      const recovered=await this.client.recoverQueuedInput?.(this.session,prompt,files,message.checkQueue);
      if(message.checkQueue!==undefined&&(!recovered||recovered.id!==message.checkQueue))
        throw new Error('Unable to confirm the original queued prompt. Nothing was sent.');
      if(!this.current(version))return;
      if(message.checkQueue&&recovered?.state==='claimed'){
        acknowledge(true);
        await this.select(this.session,recovered.run_id,{inspect:true});
        return;
      }
      if(recovered||this.busy()){if(!literal&&prompt.startsWith('/'))throw new Error('Workspace commands cannot be queued yet. Wait for the active run to finish, then send the command.');
      await this.queuePrompt(prompt,version,files,undefined,acknowledge,recovered);if(!message.ticket&&files.length)this.post({type:'prompt-files',files:[]});return;}const graph=this.graphs.find(g=>g.id===this.graphId&&g.executable);if(!graph&&!this.health.agent_execution)throw new Error('Configure a model in Settings');const slashCommand=!literal&&prompt.startsWith('/')&&(graph||this.health.dev_servers!==true||!/^\/server(?: |$)/.test(prompt))?parseWorkspaceCommand(prompt,await this.client.commands()):undefined;if(files.length&&slashCommand)throw new Error('Workspace file attachments are not available for slash commands yet. Remove the attachments or send a regular prompt.');if(!this.current(version))return;let workspaceRevision;if(files.length){const membership=await this.client.workspaceMembership();if(!this.current(version))return;if(!membership||!Number.isSafeInteger(membership.revision)||membership.revision<0)throw new Error('The current workspace membership could not be verified.');workspaceRevision=membership.revision;}let binding;if((graph?this.health.graph_provider_profile_admission:this.health.provider_profile_admission)===true){this.profileController??=new ProfileController(this.client,message=>{if(message.type!=='status'||!this.runId)this.post(message);});const previous=this.profileController.state;await this.profileController.refresh();if(!this.current(version))return;const current=this.profileController.state;if(previous&&current&&(previous.revision!==current.revision||previous.active!==current.active)){await this.refreshCapabilities();if(!this.current(version))return;
        // A shared catalogue may still list the previous provider's model.
        // Bind the submitted model to the same profile as the admission.
        const refreshed=this.profileController.state;
        if(previous.active!==refreshed.active)
          this.model=refreshed.profiles.find(p=>p.id===refreshed.active)?.model||undefined;
        this.showSelectedModel();this.remember();
      }if(current?.active)binding=await this.profileController.admission();if(!this.current(version))return;}if(!this.session){const session=await this.client.createSession(promptSessionTitle(prompt));if(!this.current(version))return;this.session=session.id;this.remember();
        // Expose the first session even if admission subsequently fails.
        if(message.expectedSession===null){await this.refreshSessions();if(!this.current(version))return;}
        await this.refreshSessionPermissions(version);if(!this.current(version))return;this.schedulePermissionRefresh(version);}else{try{await this.nameFirstPrompt(prompt,version);}catch{if(this.current(version))this.post({type:'status',text:'Session name could not be updated automatically.'});}if(!this.current(version))return;}const run=await this.admit(graph,prompt,binding,version,slashCommand,files,workspaceRevision,!!message.ticket);acknowledge(true);if(!this.current(version))return;this.runId=run.id;this.cursor=0;this.children.clear();this.graphPaths.clear();this.graph=undefined;this.operations.clear();this.runOperations.clear();this.post({type:'graph-clear'});this.post({type:'operations',operations:[]});this.post({type:'user',text:prompt,...(files.length?{files}:{})});if(!message.ticket&&files.length)this.post({type:'prompt-files',files:[]});this.runs=[...this.runs.filter(item=>item.id!==run.id),run];this.present();this.remember();
      // A lost admission response can be recovered by ID after the run
      // ended. No live stream will deliver its transcript or failure.
      if(['completed','failed','cancelled'].includes(run.state)){
        await this.poll();
        if(!this.observing(run.id,version))return;
      }
      this.watch();this.refreshSessions().catch(error=>{if(this.current(version))this.post({type:'error',text:error.message});});return;}

    if(message.type==='copy')return copyToClipboard(message,this.copy,receipt=>{if(!this.disposed)this.post(receipt);});
    if(message.type==='openLink'){const url=new URL(message.url);if(!['http:','https:'].includes(url.protocol))throw new Error('Only HTTP/HTTPS links are supported');this.link(url.href);return;}
    if(['decide','check-decision','review','inspect-edit','restore-operation','inspect-a2a-task','resubscribe-a2a-task','cancel-a2a-task','follow-up-a2a-task','process-output','review-lost-process','reconcile-process','reconcile-mcp-error','review-browser-dispatch','reconcile-worker'].includes(message.type)){const observed=this.operations.get(message.id),sessionPermission=this.sessionPermissionRequests.get(message.id);if(!observed||observed.run_id!==this.runId&&!this.children.has(observed.run_id)&&!(sessionPermission&&['decide','check-decision','review'].includes(message.type)))throw new Error('Select an observed operation');const current=await this.client.operation(message.id,{session_id:this.session,run_id:observed.run_id});if(!this.current(version))return;
      if(message.type==='check-decision'){
        if(!ApprovalHistory.sameProposal(observed,current,this.workspaceId)||
           !Number.isSafeInteger(current.expires_unix_ms)||Date.now()>=current.expires_unix_ms){
          if(sessionPermission)await this.refreshSessionPermissions(version);
          if(this.current(version))await this.poll();
          throw new Error("The approval changed. Inspect its current state in Activity.");
        }
        this.post({type:'approval-pending',id:current.id,run_id:current.run_id,ticket:message.ticket});
        return;
      }
      if(['review','decide'].includes(message.type)){
        if(!ApprovalHistory.sameProposal(observed,current,this.workspaceId))throw new Error('Operation changed · refresh before reviewing');
      }else for(const field of operationFields)if(current[field]!==observed[field])throw new Error('Operation changed · refresh before reviewing');
      if(message.type==='restore-operation'){if(!canRestoreFileOperation(current))throw new Error('Select a successful saved file change in the selected conversation.');const run=await this.client.restoreOperation(current.id,this.session);if(!this.current(version))return;this.stop();this.runId=run.id;this.cursor=0;this.children.clear();this.graphPaths.clear();this.graph=undefined;this.operations.clear();this.runOperations.clear();this.post({type:'graph-clear'});this.post({type:'operations',operations:[]});this.runs=[...this.runs.filter(value=>value.id!==run.id),run];this.present();this.remember();this.post({type:'status',text:'Restore started · review the proposed inverse in Operations'});this.watch();await this.poll();return;}
      if(message.type==='review-lost-process'){
        const args=JSON.parse(current.arguments_json),receipt=JSON.parse(current.result_json);
        if(current.tool!=='run_process'||current.state!=='uncertain'||typeof args?.background!=='boolean'||args.persistent!==false||receipt?.reason!=='server_restart'||message.checkedStop!==true)
          throw new Error('Select a nonpersistent command lost on restart and verify it stopped.');
        await this.client.reviewLostProcess(current.id,message.note,current.run_id);
        if(this.current(version))await this.poll();
        return;
      }
      if(message.type==='reconcile-process'){if(current.state!=='uncertain'||current.tool!=='run_process')throw new Error('Select an uncertain process operation');const result=await this.client.reconcileProcess(current.id,message.note,current.run_id);if(!this.current(version))return;if(!result||result.id!==current.id||result.run_id!==current.run_id||result.state!=='failed')throw new Error('The native host did not confirm process reconciliation');await this.poll();return;}
      if(message.type==='reconcile-worker'){
        const receipt=JSON.parse(current.result_json);
        if(current.state!=='uncertain'||current.tool!=='xlang3_tool'||receipt?.operation_id!==current.id||
          receipt.reason!=='trusted_callable_effect_uncertain'||receipt.worker_group_retired!==true||
          JSON.parse(current.arguments_json)?.execution!=='worker')throw new Error('Select a stopped xlang3 worker.');
        const result=await this.client.reconcileWorker(current.id,message.note,current.run_id);
        if(!this.current(version))return;
        if(result?.id!==current.id||result.run_id!==current.run_id||result.state!=='failed'||
           JSON.parse(result.result_json)?.reconciliation?.kind!=='retired_xlang_worker')
          throw new Error('The native host did not confirm worker review.');
        await this.poll();
        return;
      }
      if(message.type==='review-browser-dispatch'){
        if(current.state!=='uncertain'||current.tool!=='mcp_tool'||current.run_id!==observed.run_id||
           current.arguments_json!==observed.arguments_json||JSON.parse(current.arguments_json)?.peer_tool!=='browser_use'||
           JSON.parse(current.result_json)?.reason!=='unexpected_mcp_dispatch_failure')
          throw new Error('Select an interrupted browser action.');
        const result=await this.client.reviewBrowserDispatch(current.id,message.note,current.run_id);
        if(!this.current(version))return;
        if(result?.id!==current.id||result.run_id!==current.run_id||result.state!=='failed'||
           JSON.parse(result.result_json)?.reconciliation?.kind!=='reviewed_browser_dispatch')
          throw new Error('The backend did not confirm the browser review.');
        await this.poll();
        return;
      }
      if(message.type==='reconcile-mcp-error'){if(current.state!=='uncertain'||current.tool!=='mcp_tool'||JSON.parse(current.result_json)?.reason!=='mcp_peer_reported_tool_error')throw new Error('Select a recorded MCP tool error');const result=await this.client.reconcileMcpError(current.id,message.note,current.run_id);if(!this.current(version))return;if(!result||result.id!==current.id||result.run_id!==current.run_id||result.state!=='failed'||JSON.parse(result.result_json)?.reconciliation?.kind!=='acknowledged_mcp_error'||JSON.parse(result.result_json)?.reconciliation?.acknowledges_possible_side_effects!==true)throw new Error('The native host did not confirm MCP error resolution');await this.poll();return;}
      if(message.type==='process-output'){if(current.state!=='succeeded'||current.tool!=='run_process')throw new Error('Select a completed command output artifact');let result;try{result=JSON.parse(current.result_json);}catch{throw new Error('The saved process result is invalid');}const artifact=result?.output_artifact;if(!artifact||artifact.operation_id!==current.id||artifact.state!=='complete'||!Number.isSafeInteger(artifact.stdout_bytes)||!Number.isSafeInteger(artifact.stderr_bytes)||artifact.stdout_bytes+artifact.stderr_bytes>64*1024*1024||!['stdout','stderr'].includes(message.channel)||!Number.isSafeInteger(message.after)||message.after<0)throw new Error('The saved process output artifact is unavailable');const page=await this.client.processOutput(current.id,message.channel,message.after,65536);if(!this.current(version))return;
        // Polling can replace a completed row while its page is in flight.
        // Revalidate the same fields used before the read, not object identity.
        const latest=this.operations.get(current.id);
        if(!latest||operationFields.some(field=>current[field]!==latest[field]))
          throw new Error('Operation changed · refresh before reading saved output');
        if(page.run_id!==current.run_id||page.total_bytes!==artifact[message.channel+'_bytes'])throw new Error('The process output artifact changed');this.post({type:'process-output-page',id:current.id,channel:message.channel,page});return;}
      if(message.type==='inspect-edit'){if(current.state!=='uncertain'||!['replace_file','patch_file'].includes(current.tool))throw new Error('Select an uncertain file change');const inspection=await this.client.inspectEdit(current.id);validateEditInspection(current,inspection);if(this.current(version))this.post({type:'edit-inspection',id:current.id,inspection});return;}
      if(message.type==='inspect-a2a-task'){if(message.includeArtifacts!==undefined&&typeof message.includeArtifacts!=='boolean')throw new Error('Invalid remote artifact option');let receipt;try{receipt=JSON.parse(current.result_json);}catch{throw new Error('The saved A2A task receipt is invalid');}const acknowledged=current.state==='succeeded'&&receipt?.acknowledged_by_peer===true,observedBeforeFailure=current.state==='uncertain'&&receipt?.reason==='a2a_dispatch_outcome_unknown';if(current.tool!=='a2a_delegate'||(!acknowledged&&!observedBeforeFailure)||typeof receipt.task_id!=='string'||!receipt.task_id||typeof receipt.agent_id!=='string')throw new Error('Select an acknowledged A2A task or an interrupted send with a saved remote task ID');const inspection=await this.client.inspectA2aTask(current.id,message.includeArtifacts===true);if(!this.current(version))return;if(!inspection||inspection.operation_id!==current.id||inspection.agent_id!==receipt.agent_id||inspection.task_id!==receipt.task_id||!inspection.task||typeof inspection.task!=='object'||Array.isArray(inspection.task)||JSON.stringify(inspection.task).length>524288||!['not_attempted','outcome_unknown','acknowledged'].includes(inspection.cancel_state)||!Number.isSafeInteger(inspection.inspected_unix_ms)||inspection.inspected_unix_ms<=0||inspection.inspected_unix_ms>8640000000000000)throw new Error('The remote task snapshot does not match the saved A2A operation');this.post({type:'a2a-task-inspection',id:current.id,inspection});return;}
      if(message.type==='resubscribe-a2a-task'){let receipt;try{receipt=JSON.parse(current.result_json);}catch{throw new Error('The saved A2A task receipt is invalid');}const acknowledged=current.state==='succeeded'&&receipt?.acknowledged_by_peer===true,observedBeforeFailure=current.state==='uncertain'&&receipt?.reason==='a2a_dispatch_outcome_unknown';if(current.tool!=='a2a_delegate'||(!acknowledged&&!observedBeforeFailure)||typeof receipt.task_id!=='string'||!receipt.task_id||typeof receipt.agent_id!=='string')throw new Error('Select an acknowledged A2A task or interrupted send with a saved remote task ID');const subscription=await this.client.resubscribeA2aTask(current.id);if(!this.current(version))return;if(!subscription||subscription.operation_id!==current.id||subscription.agent_id!==receipt.agent_id||subscription.task_id!==receipt.task_id||typeof subscription.subscription_id!=='string'||!subscription.subscription_id||subscription.subscription_state!=='closed'||!Array.isArray(subscription.events)||subscription.events.length>64||JSON.stringify(subscription.events).length>524288)throw new Error('The resubscribed events do not match the saved A2A operation');this.post({type:'a2a-task-resubscription',id:current.id,subscription});return;}
      if(message.type==='cancel-a2a-task'){let receipt;try{receipt=JSON.parse(current.result_json);}catch{throw new Error('The saved A2A task receipt is invalid');}if(current.state!=='succeeded'||current.tool!=='a2a_delegate'||receipt?.acknowledged_by_peer!==true||typeof receipt.task_id!=='string'||!receipt.task_id||typeof receipt.agent_id!=='string')throw new Error('Select an acknowledged A2A task with a saved remote task ID');if(!this.confirm('Send a cancellation request to remote agent '+receipt.agent_id+' for task '+receipt.task_id+'? The remote action cannot be replayed if its outcome is uncertain.'))return;const cancellation=await this.client.cancelA2aTask(current.id);if(!this.current(version))return;if(!cancellation||cancellation.operation_id!==current.id||cancellation.agent_id!==receipt.agent_id||cancellation.task_id!==receipt.task_id||cancellation.cancel_state!=='acknowledged'||!cancellation.task||typeof cancellation.task!=='object'||Array.isArray(cancellation.task)||cancellation.task.id!==receipt.task_id||!Number.isSafeInteger(cancellation.requested_unix_ms)||cancellation.requested_unix_ms<=0||cancellation.requested_unix_ms>8640000000000000)throw new Error('The remote cancellation response does not match the saved A2A operation');this.post({type:'a2a-task-cancellation',id:current.id,cancellation});return;}
      if(message.type==='follow-up-a2a-task'){let receipt;try{receipt=JSON.parse(current.result_json);}catch{throw new Error('The saved A2A task receipt is invalid');}if(current.state!=='succeeded'||current.tool!=='a2a_delegate'||receipt?.acknowledged_by_peer!==true||typeof receipt.task_id!=='string'||!receipt.task_id||typeof receipt.agent_id!=='string')throw new Error('Select an acknowledged A2A task with a saved remote task ID');const sequence=message.sequence;if(!Number.isSafeInteger(sequence)||sequence<1||sequence>64||typeof message.message!=='string'||!message.message.trim()||message.message.length>32768)throw new Error('Invalid A2A follow-up message');const followUp=await this.client.followUpA2aTask(current.id,sequence,message.message);if(!this.current(version))return;if(!followUp||followUp.operation_id!==current.id||followUp.agent_id!==receipt.agent_id||followUp.task_id!==receipt.task_id||followUp.sequence!==sequence||followUp.follow_up_state!=='acknowledged'||!followUp.task||typeof followUp.task!=='object'||Array.isArray(followUp.task)||followUp.task.id!==receipt.task_id||!Number.isSafeInteger(followUp.requested_unix_ms)||followUp.requested_unix_ms<=0||followUp.requested_unix_ms>8640000000000000)throw new Error('The remote follow-up acknowledgement does not match the saved A2A operation');this.post({type:'a2a-task-follow-up',id:current.id,followUp});const inspection=await this.client.inspectA2aTask(current.id);if(!this.current(version))return;if(!inspection||inspection.operation_id!==current.id||inspection.agent_id!==receipt.agent_id||inspection.task_id!==receipt.task_id||!inspection.task||typeof inspection.task!=='object'||Array.isArray(inspection.task)||!Number.isSafeInteger(inspection.follow_up_sequence)||inspection.follow_up_sequence<0||inspection.follow_up_sequence>64||typeof inspection.follow_up_state!=='string'||!Number.isSafeInteger(inspection.inspected_unix_ms))throw new Error('The remote task refresh did not match the saved A2A operation');this.post({type:'a2a-task-inspection',id:current.id,inspection});return;}
      if(current.state!=='awaiting_approval'||!Number.isSafeInteger(current.expires_unix_ms)||Date.now()>=current.expires_unix_ms)throw new Error('Operation is no longer awaiting approval');if(message.type==='review'){const plan=fileReview(current);this.review(plan);return;}if(!['allow','deny'].includes(message.decision))throw new Error('Invalid operation decision');if(message.grantResource!==undefined&&typeof message.grantResource!=='boolean')throw new Error('Invalid saved permission choice');if(message.decision==='allow'&&current.tool==='patch_file')this.review(fileReview(current));const sessionScopedApproval=!!sessionPermission&&current.run_id!==this.runId&&!this.children.has(current.run_id),grantResource=message.grantResource===true;if(grantResource){
        await ApprovalHistory.verifyGrant(this.client,this.session,observed,message.decision);
        if(!this.current(version))return;
        await this.client.replySessionPermission(this.session,current.id,message.decision,true);
      }else if(sessionScopedApproval)await this.client.replySessionPermission(this.session,current.id,message.decision);else await this.client.decide(current.id,message.decision,{session_id:this.session,run_id:current.run_id});if(sessionScopedApproval){await this.refreshSessionPermissions(version);return;}if(grantResource)await this.refreshSessionPermissions(version);await this.poll();return;
    }
  }
}
// Only store local receipt times. A replay after reload is not new progress.
// The native sequence is shared by all runs in this workspace.
function activityReceipts(storage,workspace,now=Date.now){
  const key='xmind.activity.clock:'+workspace,seen=new Map();
  let dirty=false,written;
  try{
    const rows=JSON.parse(storage.getItem(key));
    if(Array.isArray(rows))for(const row of rows.slice(-12)){
      if(Array.isArray(row)&&(row.length===3||row.length===4)&&typeof row[0]==='string'&&row[0].length<=128&&
         Number.isSafeInteger(row[1])&&row[1]>0&&Number.isSafeInteger(row[2])&&row[2]>0&&row[2]<=now()){
        const starts=Array.isArray(row[3])?row[3].slice(-100).filter(pair=>Array.isArray(pair)&&pair.length===2&&
          Number.isSafeInteger(pair[0])&&pair[0]>0&&pair[0]<=row[1]&&
          Number.isSafeInteger(pair[1])&&pair[1]>0&&pair[1]<=row[2]):[];
        seen.set(row[0],[row[0],row[1],row[2],starts]);
      }
    }
  }catch{/* Storage may be unavailable. */}
  function flush(){
    if(!dirty)return;
    try{storage.setItem(key,JSON.stringify([...seen.values()]));}catch{}
    dirty=false;written=now();
  }
  function stamp(message){
    if(message.event?.kind==='agent.provider_traffic')return message;
    if(!['event','owned-event','graph-event'].includes(message.type))return message;
    const {run_id:id,seq}=message.event||{};
    if(typeof id!=='string'||!id||id.length>128||!Number.isSafeInteger(seq)||seq<=0)return message;
    const time=now(),previous=seen.get(id);
    // Store only sequence and local observation time. Execution can start
    // much later than the tool request, after the user reviews the operation.
    const stampKey=message.event.kind==='tool.started'?'toolStartedMs':
      message.event.kind==='operation.executing'?'executionObservedMs':undefined;
    const starts=previous&&previous[2]<=time?previous[3]:[];
    if(previous&&seq<=previous[1]&&previous[2]<=time){
      const observed=stampKey&&starts.find(pair=>pair[0]===seq);
      return {...message,lastObservedMs:previous[2],...(observed?{[stampKey]:observed[1]}:{})};
    }
    if(stampKey){
      starts.push([seq,time]);
      if(starts.length>100)starts.shift();
    }
    seen.delete(id);seen.set(id,[id,seq,time,starts]);dirty=true;
    if(seen.size>12)seen.delete(seen.keys().next().value);
    if(stampKey||written===undefined||time-written>=1000)flush();
    return {...message,lastObservedMs:time,...(stampKey?{[stampKey]:time}:{})};
  }
  return {stamp,flush};
}
if(typeof module!=='undefined'&&module.exports)module.exports={BrowserController,BrowserSessionClient,activityReceipts};
else {
  let controller,connectionAttempt,connectionGeneration=0,workspaceBusy=false,selectedWorkspaceId,browserTerminal,terminalGeneration=0,terminalToggle;const element=id=>document.getElementById(id),dialog=element('connection');
  const refreshNotice=document.createElement('div');
  refreshNotice.id='refresh-notice';
  refreshNotice.className='inbox-status';
  refreshNotice.setAttribute('role','status');
  refreshNotice.hidden=true;
  element('status').after(refreshNotice);
  function warnUnconfirmedStop(workspace,run){
    const notice=document.createElement('div'),label=document.createElement('span'),dismiss=document.createElement('button');
    notice.className='approval-notice workspace-stop-warning';
    notice.setAttribute('role','alert');
    label.textContent='Stop unconfirmed in '+workspace+' · Run '+run.slice(0,8)+' may still be running. Check Activity there before trying again.';
    label.title=run;
    dismiss.type='button';dismiss.textContent='Dismiss';
    dismiss.onclick=()=>notice.remove();
    notice.append(label,dismiss);
    element('failure-notice').before(notice);
  }
  function showRefreshNotice({sessions,permissions}={}){
    const subject=sessions?(permissions?'Session and approval':'Session'):permissions?'Approval':'';
    refreshNotice.hidden=!subject;
    refreshNotice.textContent=subject?subject+' updates interrupted. Retrying…':'';
  }
  const post=data=>{
    if(data?.type==='background-refresh'){showRefreshNotice(data);return;}
    if(data?.type==='sessions'){const source=element('sessions');source.dataset.archivedSessionIds=JSON.stringify(data.sessions.filter(item=>item.archived===true).map(item=>item.id));source.dataset.archiveAvailable=String(data.archive_capability===true);}if(data?.type==='sessions'&&terminalToggle)terminalToggle.disabled=typeof data.selected!=='string';window.dispatchEvent(new MessageEvent('message',{data,origin:location.origin,source:window}));};
  const divider=element('sidebar-divider');let drag;
  function resizeSidebar(width,remember=false){const minimum=280,maximum=Math.max(minimum,innerWidth-320),value=Math.round(Math.min(maximum,Math.max(minimum,width)));document.documentElement.style.setProperty('--xmind-sidebar-width',value+'px');divider.setAttribute('aria-valuemin',minimum);divider.setAttribute('aria-valuemax',maximum);divider.setAttribute('aria-valuenow',value);if(remember)try{localStorage.setItem('xmind.view.sidebarWidth',String(value));}catch{}return value;}
  let preferredWidth=420;try{const saved=Number(localStorage.getItem('xmind.view.sidebarWidth'));if(Number.isFinite(saved)&&saved>=280)preferredWidth=saved;}catch{}resizeSidebar(preferredWidth);
  window.addEventListener('resize',()=>resizeSidebar(preferredWidth));
  divider.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();drag={pointer:event.pointerId,x:event.clientX,width:Number(divider.getAttribute('aria-valuenow'))};divider.setPointerCapture(event.pointerId);divider.classList.add('dragging');};
  divider.onpointermove=event=>{if(!drag||drag.pointer!==event.pointerId)return;preferredWidth=resizeSidebar(drag.width+drag.x-event.clientX);};
  const finishResize=()=>{if(!drag)return;drag=undefined;divider.classList.remove('dragging');resizeSidebar(preferredWidth,true);};divider.onpointerup=finishResize;divider.onpointercancel=finishResize;divider.onlostpointercapture=finishResize;
  divider.onkeydown=event=>{let width=Number(divider.getAttribute('aria-valuenow')),step=event.shiftKey?40:16;if(event.key==='ArrowLeft')width+=step;else if(event.key==='ArrowRight')width-=step;else if(event.key==='Home')width=280;else if(event.key==='End')width=innerWidth-320;else return;event.preventDefault();preferredWidth=resizeSidebar(width,true);};
  const abortConnection=()=>{connectionGeneration++;connectionAttempt?.abort.abort();connectionAttempt=undefined;dialog.querySelector('button[type="submit"]').disabled=false;};
  const cancelConnection=()=>{abortConnection();element('connection-error').textContent='';dialog.close();if(!controller)post({type:'status',text:'Local xMind is disconnected · retry when ready'});};
  element('connection-cancel').onclick=cancelConnection;element('connection-close').onclick=cancelConnection;dialog.addEventListener('cancel',event=>{event.preventDefault();cancelConnection();});
  let stagedWorkspaceFiles=[];
  const browserFileInput=document.createElement('input');browserFileInput.type='file';browserFileInput.multiple=true;browserFileInput.hidden=true;browserFileInput.id='browser-attachment-files';document.body.append(browserFileInput);
  browserFileInput.onchange=()=>{if(browserFileInput.files?.length)post({type:'error',text:'Local files selected, but this xMind backend does not support browser uploads yet. No file has been uploaded or sent.'});browserFileInput.value='';};
  globalThis.xMindView={postMessage(message){
    if(message.type==='workspace-session-list'){void readWorkspaceSessions(message.workspace_id);return;}
    if(message.type==='workspace-session-select'){void openWorkspaceSession(message.workspace_id,message.id);return;}
    if(message.type==='ready'&&!controller){post({type:'status',text:'Restoring saved provider settings from the local xMind backend…'});connect();return;}if(message.type==='select'&&message.id!==controller?.session)void closeBrowserTerminal('Conversation changed · terminal closed');if(message.type==='prompt-files-change'){if(Array.isArray(message.files)&&message.files.length<=32&&message.files.every(file=>file&&typeof file.path==='string'&&typeof file.folder_id==='string')){stagedWorkspaceFiles=message.files.map(file=>({...file}));for(const button of workspaceFiles?.querySelectorAll('.workspace-file-attach')||[])button.setAttribute('aria-pressed',String(stagedWorkspaceFiles.some(item=>item.folder_id===button.dataset.folderId&&item.path===button.dataset.workspacePath)));}return;}if(message.type==='attach-files'){browserFileInput.value='';browserFileInput.click();return;}if(!controller&&message.type==='cancel'){post({type:'cancel-error',run_id:message.run_id});return;}
    if(!controller&&message.type==='new'){
      post({type:'creation-settled',creationTicket:message.creationTicket});
      post({type:'error',text:'Connect to the local runtime before creating a conversation.'});return;
    }
    if(!controller&&message.type==='select'){
      post({type:'selection-result',id:message.id,selectionTicket:message.selectionTicket,ready:false});return;
    }
    if(!controller&&message.type==='send'){
      post({type:'submission-result',ticket:message.ticket,accepted:false});
      post({type:'error',text:'Connect to the local runtime before sending. Your draft is kept.'});return;
    }
    controller?.handle(message);}};
  terminalToggle=element('workspace-terminal-toggle');const terminalPanel=element('browser-terminal-panel'),terminalHost=element('browser-terminal-host'),terminalStatus=element('browser-terminal-status');
  async function closeBrowserTerminal(status='Terminal is closed.'){const current=browserTerminal;browserTerminal=undefined;terminalGeneration++;terminalPanel.hidden=true;terminalToggle?.setAttribute('aria-pressed','false');terminalToggle.textContent='Terminal';terminalStatus.textContent=status;if(current)await current.close();}
  async function openBrowserTerminal(){if(browserTerminal){await closeBrowserTerminal();return;}const selected=controller?.session,client=activeWorkspaceClient,workspaceId=activeWorkspaceId,generation=connectionGeneration;if(!selected||!client||workspaceBusy)return;const terminalModule=globalThis.Terminal,Terminal=typeof terminalModule==='function'?terminalModule:terminalModule?.Terminal,FitAddon=globalThis.FitAddon?.FitAddon;if(!Terminal||!FitAddon){terminalStatus.textContent='The terminal renderer did not load. Reload the xMind browser view.';return;}const serial=++terminalGeneration;terminalPanel.hidden=false;terminalToggle.setAttribute('aria-pressed','true');terminalToggle.textContent='Hide terminal';terminalStatus.textContent='Starting native terminal…';terminalHost.replaceChildren();const view=new BrowserTerminalView({client,session:selected,host:terminalHost,Terminal,FitAddon,current:()=>serial===terminalGeneration&&generation===connectionGeneration&&controller?.session===selected&&activeWorkspaceClient===client&&activeWorkspaceId===workspaceId,onStatus:text=>{if(serial===terminalGeneration)terminalStatus.textContent=text;},onFinish:()=>{if(serial!==terminalGeneration)return;browserTerminal=undefined;terminalPanel.hidden=true;terminalToggle.setAttribute('aria-pressed','false');terminalToggle.textContent='Terminal';}});browserTerminal=view;try{await view.open();}catch(error){await closeBrowserTerminal('Terminal failed to start.');terminalStatus.textContent=error?.message||'Terminal failed to start.';}}
  terminalToggle.onclick=()=>void openBrowserTerminal();element('browser-terminal-close').onclick=()=>void closeBrowserTerminal();
  element('connect-view').onclick=()=>connect();
  const picker=element('workspace-picker'),workspaceControl=element('workspace-control'),workspaceLabel=element('workspace-label'),workspaceConfigDialog=element('workspace-config-dialog'),workspaceConfigFolders=element('workspace-config-folders-list'),workspaceConfigError=element('workspace-config-error'),addWorkspace=element('add-workspace'),addWorkspaceFolder=element('add-workspace-folder'),addWorkspaceDialog=element('workspace-add-dialog'),workspaceCanvas=element('workspace-canvas'),workspaceFiles=element('workspace-files'),workspaceFindForm=element('workspace-find-form'),workspaceFindQuery=element('workspace-find-query'),workspaceFindSubmit=element('workspace-find-submit'),workspaceFindStatus=element('workspace-find-status'),fileTitle=element('file-title'),fileContent=element('file-content'),fileState=element('file-state'),workspaceRefresh=element('workspace-refresh'),workspaceVcsStatus=element('workspace-vcs-status'),workspaceVcsInit=element('workspace-vcs-init'),workspaceVcsState=element('workspace-vcs-state'),workspaceVcsFolder=element('workspace-vcs-folder'),workspaceVcsMode=element('workspace-vcs-mode'),workspaceVcsBase=element('workspace-vcs-base'),workspaceVcsDiff=element('workspace-vcs-diff'),workspaceVcsFiles=element('workspace-vcs-files'),workspaceVcsPatch=element('workspace-vcs-patch');let activeWorkspaceClient,activeWorkspaceId,workspaceDiffRows=[],workspaceDialogMode='create',workspaceCanRename=false,workspaceFolders=[],workspaceFolderAware=false;
  function readSaved(key){try{return JSON.parse(sessionStorage.getItem(key)||'null');}catch{return null;}}
  // Workspace creation can come from another CLI, REST client or browser.
  // Keep selection and drafts local even when the catalogue changes beneath us.
  let workspaceSignature, catalogueRead;
  async function refreshWorkspaceList(){
    if(!controller||workspaceBusy||connectionAttempt||catalogueRead||document.hidden||
       workspaceConfigDialog.open||addWorkspaceDialog.open)return;
    const version=connectionGeneration,prior=workspaceSignature;
    const read=catalogueRead=new window.AbortController();
    const deadline=setTimeout(()=>read.abort(),10000);
    try{
      const latest=await workspaceCatalogue(read.signal);
      if(controller&&version===connectionGeneration&&!workspaceBusy&&!connectionAttempt&&
         !workspaceConfigDialog.open&&!addWorkspaceDialog.open&&prior===workspaceSignature&&
         latest.selected_workspace_id===activeWorkspaceId&&JSON.stringify(latest)!==prior)
        showWorkspaceCatalogue(latest);
    }catch{/* Keep the last known list while normal connection recovery runs. */}
    finally{clearTimeout(deadline);if(catalogueRead===read)catalogueRead=undefined;}
  }
  const catalogueClock=window.setInterval?.(refreshWorkspaceList,5000);
  document.addEventListener?.('visibilitychange',refreshWorkspaceList);
  window.addEventListener('pagehide',()=>{
    window.clearInterval?.(catalogueClock);catalogueRead?.abort();
    document.removeEventListener?.('visibilitychange',refreshWorkspaceList);
  });
  async function workspaceCatalogue(signal){const response=await browserFetch('/ui/workspaces',{credentials:'same-origin',redirect:'error',signal:typeof signal==='function'?signal():signal});if(!response.ok)throw new Error(response.status===404?'Update xMind to enable native workspace selection.':`The native workspace catalogue is unavailable (HTTP ${response.status}).`);const value=await response.json(),validId=id=>typeof id==='string'&&/^(?:windows|posix)-local-file-v1:[A-Za-z0-9:._-]{1,200}$/.test(id);if(!value||!Array.isArray(value.workspaces)||value.workspaces.length>256||typeof value.selected_workspace_id!=='string'||value.can_add!==undefined&&typeof value.can_add!=='boolean'||value.workspaces.some(item=>!item||!validId(item.workspace_id)||typeof item.name!=='string'||typeof item.root!=='string'||item.folders!==undefined&&(!Array.isArray(item.folders)||!item.folders.length||item.folders.length>256||item.folders.some((folder,index)=>!folder||!validId(folder.folder_id)||typeof folder.name!=='string'||typeof folder.root!=='string'||folder.ordinal!==index))))throw new Error('The native host returned an invalid workspace catalogue.');if(!value.workspaces.some(item=>item.workspace_id===value.selected_workspace_id))throw new Error('The selected workspace is absent from the native catalogue.');return value;}
  function syncVcsFolderChoices(){const selected=workspaceVcsFolder.value,primary=workspaceFolders[0]?.folder_id;workspaceVcsFolder.replaceChildren();for(const folder of workspaceFolders){const option=document.createElement('option');option.value=folder.folder_id;option.textContent=folder.name+(folder.ordinal===0?' · Primary':'');workspaceVcsFolder.appendChild(option);}workspaceVcsFolder.value=workspaceFolders.some(folder=>folder.folder_id===selected)?selected:primary||'';workspaceVcsFolder.disabled=workspaceFolders.length<2||!controller;}
  function vcsFolderQuery(id=workspaceVcsFolder.value){if(!workspaceFolders.some(folder=>folder.folder_id===id))throw new Error('Select a folder registered in this workspace.');const query=new URLSearchParams();if(id!==workspaceFolders[0]?.folder_id)query.set('folder_id',id);return query;}
  function showWorkspaceCatalogue(value){
    const settings=element('provider-settings');
    if(settings?.dataset)settings.dataset.storage=typeof value.storage==='string'?value.storage:'';
    workspaceSignature=JSON.stringify(value);workspaceCanRename=value.can_rename===true;element('workspace-config-title').textContent=workspaceCanRename?'Workspace':'Folders';while(picker.firstChild)picker.removeChild(picker.firstChild);for(const item of value.workspaces){const option=document.createElement('option');option.value=item.workspace_id;const folderCount=Array.isArray(item.folders)?item.folders.length:1;option.dataset.workspaceName=item.name;option.textContent=item.name+(folderCount>1?' · '+folderCount+' folders':'')+' · '+item.root;picker.appendChild(option);}selectedWorkspaceId=value.selected_workspace_id;const selected=value.workspaces.find(item=>item.workspace_id===selectedWorkspaceId);workspaceFolders=selected?.folders||[{folder_id:selectedWorkspaceId,name:selected?.name||'Workspace',root:selected?.root||'',ordinal:0}];workspaceFolderAware=value.can_add===true&&Array.isArray(selected?.folders)&&selected.folders.length>1;syncVcsFolderChoices();workspaceCatalogueCount=value.workspaces.length;workspaceCanAdd=value.can_add===true;picker.value=selectedWorkspaceId;picker.disabled=value.workspaces.length<2;const switchNote=element('workspace-switch-note');switchNote.hidden=value.workspaces.length>1||value.can_add!==true;switchNote.textContent=switchNote.hidden?'':'Only one workspace is registered on this computer. Create a new workspace from another folder to enable switching, or add folders to this workspace.';workspaceLabel.textContent=selected?.name||'Workspace';element('workspace-name-form').hidden=!workspaceCanRename;element('workspace-name').value=selected?.name||'';element('workspace-name').dataset.expectedName=selected?.name||'';element('workspace-name-save').disabled=true;workspaceLabel.title=selected?.root||'';workspaceConfigFolders.replaceChildren();for(const folder of workspaceFolders){const row=document.createElement('li'),name=document.createElement('strong'),path=document.createElement('small');name.textContent=folder.name+(workspaceFolders.length>1&&folder.ordinal===0?' · Default':'');path.textContent=folder.root;row.append(name,path);workspaceConfigFolders.append(row);}addWorkspace.disabled=value.can_add!==true;addWorkspaceFolder.disabled=value.can_add!==true;addWorkspace.title=addWorkspace.disabled?'Open the local xMind browser to create a workspace.':'';addWorkspaceFolder.title=addWorkspaceFolder.disabled?'Open the local xMind browser to attach a folder.':'';element('workspace-config-open').disabled=false;element('workspace-label-open').disabled=false;workspaceControl.hidden=false;updateWorkspaceModeNote(value);}
  function updateWorkspaceModeNote(value){const note=element('workspace-mode-note'),membership=element('workspace-membership-note');if(note){note.hidden=value.can_add===true;note.textContent=note.hidden?'':value.require_workspace_header===true?'Choose a registered workspace in the sidebar. The launcher manages the list.':'This attached view cannot add or switch workspaces or folders. Open the local xMind browser on this computer to configure them.';}if(membership){const selected=value.workspaces.find(item=>item.workspace_id===value.selected_workspace_id),folders=selected?.folders;membership.hidden=!Array.isArray(folders)||folders.length<2;membership.textContent=membership.hidden?'':`${folders.length} folders are available to the file explorer and agent in this workspace.`;}}
  let filePreviewGeneration=0,fileFindGeneration=0,workspaceCanvasGeneration=0,workspacePreviewSelection,workspaceAutoRefreshTimer;
  function canvasNote(target,message){const note=document.createElement('li');note.className='tree-note';note.textContent=message;target.appendChild(note);}
  function toggleWorkspaceAttachment(file){const index=stagedWorkspaceFiles.findIndex(item=>item.folder_id===file.folder_id&&item.path===file.path);if(index>=0)stagedWorkspaceFiles.splice(index,1);else{if(stagedWorkspaceFiles.length>=32){fileState.textContent='A message can include up to 32 files.';return;}stagedWorkspaceFiles.push(file);}post({type:'prompt-files',files:stagedWorkspaceFiles.map(item=>({...item}))});fileState.textContent=stagedWorkspaceFiles.length?`${stagedWorkspaceFiles.length} workspace file${stagedWorkspaceFiles.length===1?'':'s'} attached to the next message.`:'No workspace files attached.';}
  function workspaceBrowseFailure(error){if(error?.status===401||error?.status===404)return 'This xMind runtime needs an update to browse workspace files.';return error?.message||'Workspace files could not be loaded.';}
  async function loadWorkspaceDirectory(client,workspaceId,generation,folderId,path,target,expanded=new Set(),canvasVersion=workspaceCanvasGeneration){
    target.replaceChildren();target.setAttribute('aria-busy','true');
    try{
      const value=await client.workspaceFiles(path,folderId,workspaceFolderAware);if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||canvasVersion!==workspaceCanvasGeneration)return;
      if(!value||value.workspace_id!==workspaceId||value.path!==path||!Array.isArray(value.entries)||typeof value.truncated!=='boolean'||value.entries.length>1000||workspaceFolderAware&&(value.folder_id!==folderId||!Number.isSafeInteger(value.revision)))throw new Error('The native host returned an invalid workspace directory.');
      for(const entry of value.entries){if(canvasVersion!==workspaceCanvasGeneration)return;if(!entry||typeof entry.name!=='string'||!entry.name||entry.name==='.'||entry.name==='..'||entry.name.length>255||/[\\/\0]/.test(entry.name)||!['file','directory','link'].includes(entry.kind))throw new Error('The native host returned an invalid workspace entry.');const row=document.createElement('li'),button=document.createElement('button'),icon=document.createElement('span'),label=document.createElement('span');button.type='button';button.title=entry.name;button.dataset.folderId=folderId;button.dataset.workspacePath=path==='.'?entry.name:path+'/'+entry.name;button.dataset.kind=entry.kind;icon.className='file-kind';icon.textContent=entry.kind==='directory'?'▸':entry.kind==='link'?'↗':'·';label.className='file-name';label.textContent=entry.name;button.append(icon,label);row.appendChild(button);target.appendChild(row);
        if(entry.kind==='directory'){const children=document.createElement('ul');children.hidden=true;button.setAttribute('aria-expanded','false');let loaded=false;button.onclick=async()=>{if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||canvasVersion!==workspaceCanvasGeneration)return;const open=children.hidden;children.hidden=!open;button.setAttribute('aria-expanded',String(open));icon.textContent=open?'▾':'▸';if(open&&!loaded){loaded=true;await loadWorkspaceDirectory(client,workspaceId,generation,folderId,path==='.'?entry.name:path+'/'+entry.name,children,expanded,canvasVersion);}};row.appendChild(children);if(expanded.has(JSON.stringify([folderId,button.dataset.workspacePath]))){children.hidden=false;button.setAttribute('aria-expanded','true');icon.textContent='▾';loaded=true;await loadWorkspaceDirectory(client,workspaceId,generation,folderId,button.dataset.workspacePath,children,expanded,canvasVersion);}}
        else if(entry.kind==='file'){row.classList.add('workspace-file-row');const filePath=path==='.'?entry.name:path+'/'+entry.name,attach=document.createElement('button');button.onclick=()=>showWorkspaceFile(client,workspaceId,generation,folderId,filePath,button);attach.type='button';attach.className='workspace-file-attach';attach.dataset.workspacePath=filePath;attach.dataset.folderId=folderId;attach.textContent='＋';attach.title='Attach '+filePath+' to the next message';attach.setAttribute('aria-label','Attach '+filePath);attach.setAttribute('aria-pressed',String(stagedWorkspaceFiles.some(item=>item.folder_id===folderId&&item.path===filePath)));attach.onclick=event=>{event.stopPropagation();toggleWorkspaceAttachment({path:filePath,folder_id:folderId,name:entry.name});attach.setAttribute('aria-pressed',String(stagedWorkspaceFiles.some(item=>item.folder_id===folderId&&item.path===filePath)));};row.appendChild(attach);}
        else{button.disabled=true;button.title='Links are not opened by the workspace viewer.';}
      }
      if(value.truncated)canvasNote(target,'Directory listing is truncated at the native result limit.');if(value.entries.length===0)canvasNote(target,'This folder is empty.');
    }catch(error){if(generation===connectionGeneration&&canvasVersion===workspaceCanvasGeneration){target.replaceChildren();canvasNote(target,workspaceBrowseFailure(error));}}
    finally{target.removeAttribute('aria-busy');}
  }
  async function showWorkspaceFile(client,workspaceId,generation,folderId,path,button){
    workspacePreviewSelection={folderId,path};const preview=++filePreviewGeneration,folder=workspaceFolders.find(item=>item.folder_id===folderId);fileTitle.textContent=(workspaceFolderAware?`${folder?.name||'Folder'} / `:'')+path;fileState.textContent='Loading file…';fileContent.textContent='';for(const selected of workspaceFiles.querySelectorAll('button[aria-current="true"]'))selected.removeAttribute('aria-current');button?.setAttribute('aria-current','true');window.dispatchEvent(new Event('workspace-file-preview'));
    try{const value=await client.workspaceFile(path,folderId,workspaceFolderAware);if(generation!==connectionGeneration||preview!==filePreviewGeneration||workspaceId!==selectedWorkspaceId)return;if(!value||value.workspace_id!==workspaceId||value.path!==path||typeof value.content!=='string'||workspaceFolderAware&&(value.folder_id!==folderId||!Number.isSafeInteger(value.revision)))throw new Error('The native host returned an invalid workspace file.');fileContent.textContent=value.content;fileState.textContent='Read-only preview';}
    catch(error){if(generation===connectionGeneration&&preview===filePreviewGeneration){fileContent.textContent=error.message||'This file cannot be previewed.';fileState.textContent='Preview unavailable';}}
  }
  async function findWorkspaceFiles(query){
    const client=activeWorkspaceClient,workspaceId=activeWorkspaceId,generation=connectionGeneration;if(!client||!controller||!workspaceId||workspaceBusy)return;
    const requestId=++fileFindGeneration;++workspaceCanvasGeneration;++filePreviewGeneration;workspacePreviewSelection=undefined;workspaceFindStatus.hidden=false;workspaceFindStatus.textContent='Searching workspace file names…';workspaceFiles.replaceChildren();fileTitle.textContent='Find files';fileContent.textContent='Select a result to preview the file.';fileState.textContent='';
    try{
      const folders=workspaceFolders.length?workspaceFolders:[{folder_id:workspaceId,name:'Workspace',ordinal:0}],results=await Promise.all(folders.map(async folder=>{const value=await client.workspaceFind(query,'.',folder.folder_id,workspaceFolderAware);if(generation!==connectionGeneration||requestId!==fileFindGeneration||workspaceId!==selectedWorkspaceId)return undefined;if(!value||value.workspace_id!==workspaceId||value.path!=='.'||!Array.isArray(value.entries)||value.entries.length>100||typeof value.truncated!=='boolean'||!Array.isArray(value.limits)||value.limits.length>16||value.limits.some(item=>typeof item!=='string'||item.length>64)||workspaceFolderAware&&(value.folder_id!==folder.folder_id||!Number.isSafeInteger(value.revision)))throw new Error('The native host returned invalid filename search results.');if(value.entries.some(item=>!item||typeof item.path!=='string'||!item.path||item.path.length>32768||item.path.startsWith('/')||item.path.split('/').some(part=>part==='.'||part==='..')||item.type!=='file'))throw new Error('The native host returned an invalid filename search result.');return {folder,value};}));
      if(generation!==connectionGeneration||requestId!==fileFindGeneration||workspaceId!==selectedWorkspaceId)return;let found=0,rendered=0,truncated=0;const displayLimit=1000;
      for(const result of results){if(!result)continue;const {folder,value}=result;found+=value.entries.length;if(!value.entries.length&&!value.truncated)continue;const entries=value.entries.slice(0,Math.max(0,displayLimit-rendered));rendered+=entries.length;const viewLimited=entries.length<value.entries.length;if(value.truncated||viewLimited)truncated++;const section=document.createElement('li'),heading=document.createElement('div'),tree=document.createElement('ul');section.className='workspace-find-results';heading.className='workspace-folder-heading';const title=document.createElement('strong');title.textContent=folder.name;heading.title=folder.root;heading.appendChild(title);if(folder.ordinal===0){const badge=document.createElement('span');badge.className='workspace-primary-badge';badge.textContent='Primary';heading.appendChild(badge);}section.append(heading,tree);workspaceFiles.appendChild(section);for(const item of entries){const row=document.createElement('li'),button=document.createElement('button'),icon=document.createElement('span'),label=document.createElement('span');button.type='button';button.className='workspace-find-result';button.title=item.path;button.dataset.folderId=folder.folder_id;button.dataset.workspacePath=item.path;icon.className='file-kind';icon.textContent='·';label.className='file-name';label.textContent=item.path;button.append(icon,label);button.onclick=()=>showWorkspaceFile(client,workspaceId,generation,folder.folder_id,item.path,button);row.appendChild(button);tree.appendChild(row);}if(value.truncated||viewLimited)canvasNote(tree,`Results are limited (${viewLimited?'workspace display cap, ':''}${value.limits.join(', ')||'native search limit'}).`);}
      if(!found)canvasNote(workspaceFiles,'No matching files.');workspaceFindStatus.textContent=`${found} file${found===1?'':'s'} found${rendered<found?` · showing ${rendered}`:''}${truncated?` · ${truncated} folder${truncated===1?'':'s'} limited`:''}.`;
    }catch(error){if(generation===connectionGeneration&&requestId===fileFindGeneration){workspaceFiles.replaceChildren();workspaceFindStatus.textContent=workspaceBrowseFailure(error);}}
  }
  async function refreshWorkspaceCanvas(client=activeWorkspaceClient,workspaceId=activeWorkspaceId,preserveView=false){
    if(!client||!workspaceId)return;const generation=connectionGeneration,selection=preserveView?workspacePreviewSelection:undefined,query=preserveView?workspaceFindQuery.value.trim():'',scroll=workspaceFiles.scrollTop;
    const expanded=new Set(preserveView?[...workspaceFiles.querySelectorAll('button[aria-expanded="true"]')].map(button=>JSON.stringify([button.dataset.folderId,button.dataset.workspacePath])):[]);
    const canvasVersion=++workspaceCanvasGeneration,previewVersion=++filePreviewGeneration;++fileFindGeneration;workspacePreviewSelection=selection;
    workspaceFindQuery.value=query;workspaceFindQuery.disabled=false;workspaceFindSubmit.disabled=false;workspaceFindStatus.hidden=true;workspaceFindStatus.textContent='';workspaceCanvas.hidden=false;workspaceRefresh.disabled=true;workspaceFiles.replaceChildren();
    if(!selection){workspaceCanvas.dataset.preview='false';fileTitle.textContent='Select a file';fileContent.textContent='Choose a file from the workspace tree to preview it here.';fileState.textContent='Files are read from the selected workspace folders.';}
    try{
      if(query){const expectedFind=fileFindGeneration+1;await findWorkspaceFiles(query);if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||fileFindGeneration!==expectedFind||workspaceFindQuery.value.trim()!==query)return;if(selection&&!workspacePreviewSelection){const button=[...workspaceFiles.querySelectorAll('button[data-workspace-path]')].find(button=>button.dataset.folderId===selection.folderId&&button.dataset.workspacePath===selection.path);await showWorkspaceFile(client,workspaceId,generation,selection.folderId,selection.path,button);}return;}
      for(const folder of workspaceFolders){
        if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||canvasVersion!==workspaceCanvasGeneration)return;
        const section=document.createElement('li'),heading=document.createElement('div'),tree=document.createElement('ul');section.className='workspace-folder-tree';heading.className='workspace-folder-heading';const title=document.createElement('strong');title.textContent=folder.name;heading.title=folder.root;heading.appendChild(title);if(folder.ordinal===0){const badge=document.createElement('span');badge.textContent='Primary';badge.className='workspace-primary-badge';heading.appendChild(badge);}const path=document.createElement('small');path.textContent=folder.root;heading.appendChild(path);section.append(heading,tree);workspaceFiles.appendChild(section);
        await loadWorkspaceDirectory(client,workspaceId,generation,folder.folder_id,'.',tree,expanded,canvasVersion);
      }
      if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||canvasVersion!==workspaceCanvasGeneration)return;
      workspaceFiles.scrollTop=scroll;
      if(selection&&workspacePreviewSelection===selection&&filePreviewGeneration===previewVersion){const button=[...workspaceFiles.querySelectorAll('button[data-kind="file"]')].find(button=>button.dataset.folderId===selection.folderId&&button.dataset.workspacePath===selection.path);await showWorkspaceFile(client,workspaceId,generation,selection.folderId,selection.path,button);}
    }finally{if(generation===connectionGeneration&&workspaceId===selectedWorkspaceId)workspaceRefresh.disabled=workspaceBusy;}
  }
  function scheduleWorkspaceRefresh(client,generation){
    if(workspaceAutoRefreshTimer||generation!==connectionGeneration||client!==activeWorkspaceClient)return;
    const workspaceId=activeWorkspaceId;
    workspaceAutoRefreshTimer=setTimeout(()=>{workspaceAutoRefreshTimer=undefined;if(generation!==connectionGeneration||client!==activeWorkspaceClient||workspaceId!==selectedWorkspaceId)return;if(workspaceBusy||workspaceRefresh.disabled){scheduleWorkspaceRefresh(client,generation);return;}void refreshWorkspaceCanvas(client,workspaceId,true).catch(error=>{if(generation===connectionGeneration)fileState.textContent=workspaceBrowseFailure(error);});},100);
  }
  function validateWorkspaceDiff(value){if(!Array.isArray(value)||value.length>4096||value.some(item=>!item||typeof item.file!=='string'||!item.file||item.file.length>32768||typeof item.patch!=='string'||item.patch.length>4*1024*1024||!Number.isSafeInteger(item.additions)||item.additions<0||!Number.isSafeInteger(item.deletions)||item.deletions<0||!['added','deleted','modified'].includes(item.status)))throw new Error('The native host returned an invalid Git diff.');return value;}
  function displayWorkspaceDiff(){const index=Number(workspaceVcsFiles.value),item=workspaceDiffRows[index];if(!item){workspaceVcsPatch.hidden=true;workspaceVcsPatch.textContent='';return;}workspaceVcsPatch.hidden=false;workspaceVcsPatch.textContent=item.patch;}
  async function refreshWorkspaceDiff(){const client=activeWorkspaceClient,workspaceId=activeWorkspaceId,generation=connectionGeneration;if(!controller||!client||!workspaceId||workspaceBusy||workspaceVcsDiff.disabled)return;const folderId=workspaceVcsFolder.value;workspaceVcsDiff.disabled=true;workspaceVcsState.hidden=false;workspaceVcsState.textContent='Preparing Git comparison…';workspaceVcsFiles.disabled=true;workspaceVcsPatch.hidden=true;workspaceVcsPatch.textContent='';workspaceDiffRows=[];try{const mode=workspaceVcsMode.value;if(!['working','branch','committed'].includes(mode))throw new Error('Select a supported Git comparison.');let base=workspaceVcsBase.value.trim();if(base.length>1024||/[\r\n\0]/.test(base))throw new Error('Git base reference must be at most 1,024 characters on one line.');if(mode!=='working'&&!base){const folderQuery=vcsFolderQuery(folderId),inferred=await client.request('/v1/vcs/base'+(folderQuery.size?'?'+folderQuery:''));if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||folderId!==workspaceVcsFolder.value)return;if(inferred!==null&&(!inferred||typeof inferred!=='object'||Array.isArray(inferred)||Object.keys(inferred).length!==3||typeof inferred.name!=='string'||!inferred.name||typeof inferred.ref!=='string'||!/^[a-f0-9]{40,64}$/.test(inferred.ref)||!['default','reflog'].includes(inferred.source)))throw new Error('The native host returned an invalid Git review base.');if(!inferred)throw new Error('xMind could not infer a review base for this branch. Enter a branch or commit in Base.');base=inferred.ref;}const query=new URLSearchParams({mode,context:'3'}),folderQuery=vcsFolderQuery(folderId);if(mode!=='working'&&base)query.set('base',base);for(const [key,value]of folderQuery)query.set(key,value);const rows=validateWorkspaceDiff(await client.request('/v1/vcs/diff?'+query.toString()));if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||folderId!==workspaceVcsFolder.value)return;workspaceDiffRows=rows;workspaceVcsFiles.replaceChildren();if(!rows.length){const option=document.createElement('option');option.value='';option.textContent='No changes in this comparison';workspaceVcsFiles.appendChild(option);workspaceVcsFiles.disabled=true;workspaceVcsState.textContent=`No ${mode==='working'?'working-tree':mode} changes reported by Git.`;return;}for(const [index,item]of rows.entries()){const option=document.createElement('option');option.value=String(index);option.textContent=`${item.status}  ${item.file}  (+${item.additions} −${item.deletions})`;workspaceVcsFiles.appendChild(option);}workspaceVcsFiles.disabled=false;workspaceVcsState.textContent=`Git ${mode} diff · ${rows.length} file${rows.length===1?'':'s'} · +${rows.reduce((sum,item)=>sum+item.additions,0)} −${rows.reduce((sum,item)=>sum+item.deletions,0)}`;displayWorkspaceDiff();}catch(error){if(generation===connectionGeneration&&workspaceId===selectedWorkspaceId)workspaceVcsState.textContent=error?.status===404?'Git diff requires a newer xMind runtime.':error?.message||'Git diff could not be read.';}finally{if(generation===connectionGeneration&&!workspaceBusy)workspaceVcsDiff.disabled=false;}}
  async function refreshVcsStatus(){const client=activeWorkspaceClient,workspaceId=activeWorkspaceId,generation=connectionGeneration;if(!controller||!client||!workspaceId||workspaceVcsStatus.disabled)return;const folderId=workspaceVcsFolder.value;workspaceVcsStatus.disabled=true;workspaceVcsState.hidden=false;workspaceVcsState.textContent='Reading Git status…';try{const folderQuery=vcsFolderQuery(folderId),folderSuffix=folderQuery.size?'?'+folderQuery:'', [values,infoResult]=await Promise.all([client.request('/v1/vcs/status'+folderSuffix),client.request('/v1/vcs/info'+folderSuffix).then(value=>({value}),error=>({error}))]);if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId||folderId!==workspaceVcsFolder.value)return;if(infoResult.error&&infoResult.error.status!==404)throw infoResult.error;const info=infoResult.value,validBranch=branch=>typeof branch==='string'&&branch.length>0&&branch.length<=1024&&!/[\r\n\0]/.test(branch);if(!Array.isArray(values)||values.length>4096||values.some(item=>!item||typeof item.file!=='string'||!item.file||item.file.length>32768||!Number.isSafeInteger(item.additions)||item.additions<0||!Number.isSafeInteger(item.deletions)||item.deletions<0||!['added','deleted','modified'].includes(item.status)))throw new Error('The native host returned an invalid Git status.');if(info&&(!info||typeof info!=='object'||Array.isArray(info)||Object.keys(info).some(key=>!['provider','branch'].includes(key))||(info.provider!==undefined&&info.provider!=='git')||!info.branch||typeof info.branch!=='object'||Array.isArray(info.branch)||Object.keys(info.branch).some(key=>!['current','default'].includes(key))||(info.branch.current!==undefined&&!validBranch(info.branch.current))||(info.branch.default!==undefined&&!validBranch(info.branch.default))))throw new Error('The native host returned invalid Git metadata.');const additions=values.reduce((sum,item)=>sum+item.additions,0),deletions=values.reduce((sum,item)=>sum+item.deletions,0);if(!info){workspaceVcsState.textContent=values.length?`Git · ${values.length} changed file${values.length===1?'':'s'} · +${additions} −${deletions}\n${values.map(item=>`${item.status}  ${item.file}  (+${item.additions} −${item.deletions})`).join('\n')}`:'No changed files reported by Git. A repository may not be initialized.';return;}if(!info.provider){if(values.length)throw new Error('Git status reported changes for a workspace without a repository.');workspaceVcsState.textContent='Git repository is not initialized.';return;}const branch=info.branch.current?`branch ${info.branch.current}`:'detached HEAD',defaultBranch=info.branch.default&&info.branch.default!==info.branch.current?` · default ${info.branch.default}`:'';workspaceVcsState.textContent=values.length?`Git · ${branch}${defaultBranch} · ${values.length} changed file${values.length===1?'':'s'} · +${additions} −${deletions}\n${values.map(item=>`${item.status}  ${item.file}  (+${item.additions} −${item.deletions})`).join('\n')}`:`Git · ${branch}${defaultBranch} · working tree clean`;}catch(error){if(generation===connectionGeneration&&workspaceId===selectedWorkspaceId)workspaceVcsState.textContent=error?.status===404?'Git status requires a newer xMind runtime.':error?.message||'Git status could not be read.';}finally{if(generation===connectionGeneration)workspaceVcsStatus.disabled=false;}}
  workspaceFindForm.onsubmit=event=>{event.preventDefault();const query=workspaceFindQuery.value.trim();if(!query){refreshWorkspaceCanvas();return;}void findWorkspaceFiles(query);};workspaceVcsStatus.onclick=()=>refreshVcsStatus();workspaceVcsDiff.onclick=()=>refreshWorkspaceDiff();workspaceVcsFiles.onchange=displayWorkspaceDiff;workspaceVcsFolder.onchange=()=>{workspaceDiffRows=[];workspaceVcsFiles.replaceChildren();workspaceVcsFiles.disabled=true;workspaceVcsPatch.hidden=true;workspaceVcsPatch.textContent='';workspaceVcsState.hidden=true;};workspaceRefresh.onclick=()=>refreshWorkspaceCanvas();
  workspaceVcsInit.onclick=async()=>{const client=activeWorkspaceClient,workspaceId=activeWorkspaceId,generation=connectionGeneration;if(!controller||!client||!workspaceId||workspaceBusy)return;const folder=workspaceFolders.find(item=>item.folder_id===workspaceVcsFolder.value);if(!folder)throw new Error('Select a folder registered in this workspace.');if(!window.confirm('Initialize a Git repository in '+folder.name+'? This creates .git metadata in that folder.'))return;workspaceBusy=true;picker.disabled=true;addWorkspace.disabled=true;addWorkspaceFolder.disabled=true;workspaceRefresh.disabled=true;workspaceVcsInit.disabled=true;workspaceVcsState.hidden=false;workspaceVcsState.textContent='Initializing Git in the selected workspace…';try{await client.request('/v1/vcs/init',{provider:'git',folder_id:folder.folder_id});if(generation!==connectionGeneration||workspaceId!==selectedWorkspaceId)return;workspaceVcsState.textContent='Git repository initialized in the selected workspace.';}catch(error){if(generation===connectionGeneration&&workspaceId===selectedWorkspaceId)workspaceVcsState.textContent=error.status===409?'This workspace already contains version-control metadata.':error.message||'Git initialization failed.';}finally{workspaceBusy=false;if(generation===connectionGeneration&&controller){picker.disabled=workspaceCatalogueCount<2;addWorkspace.disabled=workspaceCanAdd!==true;addWorkspaceFolder.disabled=workspaceCanAdd!==true;workspaceRefresh.disabled=false;workspaceVcsInit.disabled=false;}}};
  let workspaceCatalogueCount=0,workspaceCanAdd=false;
  function clearWorkspaceUi(){for(const notice of document.querySelectorAll(".workspace-stop-warning"))notice.remove();clearTimeout(workspaceAutoRefreshTimer);workspaceAutoRefreshTimer=undefined;++workspaceCanvasGeneration;workspacePreviewSelection=undefined;void closeBrowserTerminal('Workspace disconnected · terminal closed');terminalToggle.disabled=true;stagedWorkspaceFiles=[];post({type:'prompt-files',files:[]});selectedWorkspaceId=undefined;activeWorkspaceId=undefined;activeWorkspaceClient=undefined;workspaceCatalogueCount=0;workspaceCanAdd=false;workspaceFolders=[];workspaceFolderAware=false;workspaceDiffRows=[];workspaceVcsMode.value='working';workspaceVcsBase.value='';workspaceVcsFiles.replaceChildren();workspaceVcsFiles.disabled=true;workspaceVcsPatch.hidden=true;workspaceVcsPatch.textContent='';++filePreviewGeneration;++fileFindGeneration;workspaceFindQuery.value='';workspaceFindQuery.disabled=true;workspaceFindSubmit.disabled=true;workspaceFindStatus.hidden=true;workspaceFindStatus.textContent='';workspaceCanvas.hidden=true;workspaceRefresh.disabled=true;workspaceVcsStatus.disabled=true;workspaceVcsInit.disabled=true;workspaceVcsDiff.disabled=true;workspaceVcsFolder.disabled=true;workspaceVcsFolder.replaceChildren();workspaceVcsMode.disabled=true;workspaceVcsBase.disabled=true;workspaceVcsState.hidden=true;workspaceVcsState.textContent='';picker.disabled=true;addWorkspace.disabled=true;addWorkspaceFolder.disabled=true;picker.replaceChildren();workspaceConfigFolders.replaceChildren();workspaceLabel.textContent='';workspaceConfigError.textContent='';element('workspace-config-open').disabled=true;element('workspace-label-open').disabled=true;workspaceControl.hidden=true;workspaceConfigDialog.close();}
  function resetObservedWorkspace(){workspaceVcsState.hidden=true;workspaceVcsState.textContent='';workspaceVcsMode.value='working';workspaceVcsBase.value='';clearTimeout(workspaceAutoRefreshTimer);workspaceAutoRefreshTimer=undefined;++workspaceCanvasGeneration;workspacePreviewSelection=undefined;stagedWorkspaceFiles=[];post({type:'prompt-files',files:[]});workspaceDiffRows=[];workspaceVcsFiles.replaceChildren();workspaceVcsFiles.disabled=true;workspaceVcsPatch.hidden=true;workspaceVcsPatch.textContent='';workspaceVcsDiff.disabled=true;post({type:'provider-clear'});post({type:'capabilities',execution:false,models:[]});post({type:'graph-clear'});post({type:'operations',operations:[]});post({type:'history',history:[]});post({type:'sessions',sessions:[],selected:undefined});post({type:'runs',runs:[],selected:undefined,busy:false});post({type:'status',text:'Workspace changed · runs continue on their original backend'});}
  const workspaceSessionVersions=new Map();
  async function workspaceSessionCatalogue(id){
    const response=await browserFetch('/ui/workspaces/sessions?workspace_id='+encodeURIComponent(id),{credentials:'same-origin',redirect:'error',signal:browserTimeoutSignal(15000)}),value=await response.json();
    if(!response.ok)throw new Error(value.detail||'Could not load workspace sessions');
    if(value?.workspace_id!==id||!Array.isArray(value.sessions)||value.sessions.length>10000||value.sessions.some(item=>!item||typeof item.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(item.id)||typeof item.title!=='string'||item.title.length>4096||typeof item.active!=='boolean'||typeof item.archived!=='boolean')||new Set(value.sessions.map(item=>item.id)).size!==value.sessions.length)throw new Error('Session catalogue belongs to a different workspace or is invalid');
    return value;
  }
  async function readWorkspaceSessions(id){
    if(![...picker.options].some(option=>option.value===id))return;
    const version=(workspaceSessionVersions.get(id)||0)+1;workspaceSessionVersions.set(id,version);
    try{
      const value=await workspaceSessionCatalogue(id);
      if(workspaceSessionVersions.get(id)!==version)return;
      post({type:'workspace-session-catalogue',...value});
    }catch(error){if(workspaceSessionVersions.get(id)===version)post({type:'workspace-session-catalogue',workspace_id:id,error:error.message});}
  }
  async function openWorkspaceSession(workspaceId,id){
    if(workspaceBusy||![...picker.options].some(option=>option.value===workspaceId)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id))return;
    try{
      if(activeWorkspaceId!==workspaceId){picker.value=workspaceId;await picker.onchange();}
      if(activeWorkspaceId!==workspaceId||!controller||workspaceBusy||controller.session===id)return;
      const sessions=element('sessions');if(![...sessions.options].some(option=>option.value===id))throw new Error('This conversation is no longer in the workspace');
      sessions.value=id;sessions.dispatchEvent(new Event('change',{bubbles:true}));
    }catch(error){post({type:'error',text:'Could not open conversation · '+error.message});}
  }
  let receiptClock;
  window.addEventListener('pagehide',()=>receiptClock?.flush());
  function makeController(client,generation,pending,workspaceId){
    receiptClock?.flush();
    const receipts=receiptClock=activityReceipts(sessionStorage,workspaceId);
    let published=false;
    const scopedPost=data=>{if(generation!==connectionGeneration||published&&(client!==activeWorkspaceClient||workspaceBusy&&picker.value!==workspaceId))return;if(data.type==='sessions'){workspaceSessionVersions.set(workspaceId,(workspaceSessionVersions.get(workspaceId)||0)+1);data={...data,workspace_id:workspaceId};}data=receipts.stamp(data);if(published)post(data);else pending.push(data);};
    const next=new BrowserController(client,scopedPost,{workspaceId,workspaceChanged:operations=>{if(published&&generation===connectionGeneration&&client===activeWorkspaceClient&&operations.some(item=>item.workspace_id===activeWorkspaceId))scheduleWorkspaceRefresh(client,generation);},save:value=>{if(generation===connectionGeneration)sessionStorage.setItem('xmind.view.selection:'+workspaceId,JSON.stringify(value));},copy:text=>navigator.clipboard.writeText(text),link:url=>window.open(url,'_blank','noopener,noreferrer'),confirm:message=>window.confirm(message),clearReview:()=>{element('browser-review').hidden=true;element('review-title').textContent='Change comparison';element('review-before-label').textContent='Before';element('review-after-label').textContent='After';element('review-before').textContent='';element('review-after').textContent='';},review:plan=>{element('browser-review').hidden=false;element('review-title').textContent='Proposed '+(plan.action||'file change')+': '+plan.path+(plan.destination_path?' → '+plan.destination_path:'');element('review-before-label').textContent=plan.before_exists===false?'Before · absent':'Before';element('review-after-label').textContent=plan.after_exists===false?'After · absent':'After';element('review-before').textContent=plan.before_content;element('review-after').textContent=plan.after_content;}});return {next,publish(){published=true;pending.forEach(post);}};
  }
  function savedWorkspacePreference(){try{const id=localStorage.getItem('xmind.view.workspace');return typeof id==='string'&&/^(?:windows|posix)-local-file-v1:[A-Za-z0-9:._-]{1,200}$/.test(id)?id:undefined;}catch{return undefined;}}
  function rememberWorkspacePreference(id){try{localStorage.setItem('xmind.view.workspace',id);}catch{}}
  async function restoreWorkspacePreference(catalogue,generation,signal){
    const id=savedWorkspacePreference();
    if(!id||id===catalogue.selected_workspace_id||!catalogue.workspaces.some(item=>item.workspace_id===id))return catalogue;
    const response=await browserFetch('/ui/workspaces/select',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace_id:id}),credentials:'same-origin',redirect:'error',signal:signal()});
    if(generation!==connectionGeneration)return catalogue;
    if(!response.ok){const failure=await response.json().catch(()=>({}));throw new Error('Could not restore saved workspace · '+(failure.detail||'Choose it again in workspace settings.'));}
    const selected=await response.json();if(!selected.connected||selected.workspace?.workspace_id!==id)throw new Error('The native host did not restore the saved workspace.');
    const restored=await workspaceCatalogue(signal());if(restored.selected_workspace_id!==id)throw new Error('The saved workspace changed while reconnecting.');return restored;
  }
  async function activateWorkspace(generation,signal,restorePreferred=false){
    const client=new BrowserSessionClient(location.origin,{requestSignal:signal,onOwnerSessionLost:rejectedAdmission=>{
      if(generation!==connectionGeneration||!controller||connectionAttempt)return;
      const priorSession=controller.session,priorWorkspace=activeWorkspaceId;
      post({type:'submission-disconnected',rejectedAdmission});controller.dispose();controller=undefined;showRefreshNotice();
      post({type:'capabilities',execution:false,models:[]});
      post({type:'status',text:'Reconnecting to xMind…'});
      // The renderer owns the draft. Copying the old text into an empty
      // composer here could expose it to a different restored session.
      void connect().then(()=>{
        if(!controller)return;
        const same=activeWorkspaceId===priorWorkspace&&controller.session===priorSession;
        post({type:'status',text:same?'Connection restored. Check the conversation before retrying.'
          :'Connection restored. The selected conversation changed. Your previous draft was kept separate.'});
      });
    }});
    // Observe metadata while authenticating the activation, rather than
    // serializing a second connection capture on every unchanged reload.
    // A restored workspace change must discard this earlier observation.
    const [observedHealth,initialCatalogue,observedWorkspace]=await Promise.all([client.health(),workspaceCatalogue(signal),client.workspace()]);
    if(generation!==connectionGeneration)return;
    let catalogue=initialCatalogue;if(restorePreferred)catalogue=await restoreWorkspacePreference(catalogue,generation,signal);
    if(generation!==connectionGeneration)return;
    // After a selection change, even the metadata refresh can require a
    // connection binding. Pin it before issuing any more workspace requests.
    if(catalogue.require_workspace_header===true)client.workspaceHeader=catalogue.selected_workspace_id;
    const workspace=catalogue.selected_workspace_id===initialCatalogue.selected_workspace_id?observedWorkspace:await client.workspace();
    if(!workspace.configured||workspace.workspace_id!==catalogue.selected_workspace_id)throw new Error('The browser session and native workspace catalogue disagree.');
    showWorkspaceCatalogue(catalogue);workspaceControl.dataset.switching='true';picker.disabled=true;element('workspace-config-open').disabled=true;
    const health=catalogue.selected_workspace_id===initialCatalogue.selected_workspace_id?observedHealth:await client.health();
    if(generation!==connectionGeneration)return;
    client.bindTurnStore(workspace.workspace_id,{
      authority:workspace.authority_id,
      onDispatch:(...args)=>made.next.onSendDispatch?.(...args),
      get:key=>sessionStorage.getItem(key),
      update:(key,value)=>value===undefined?sessionStorage.removeItem(key):sessionStorage.setItem(key,value),
      current:()=>generation===connectionGeneration&&activeWorkspaceClient===client&&!workspaceBusy
    });
    client.workspaceSessionCatalogue=()=>workspaceSessionCatalogue(workspace.workspace_id);
    const pending=[],made=makeController(client,generation,pending,workspace.workspace_id),saved=readSaved('xmind.view.selection:'+workspace.workspace_id);
    let signalReady;const ready=new Promise(resolve=>{signalReady=resolve;});
    // Restore the validated chat/selection before ancillary run inspection and
    // skill metadata. Those reads remain owned by this controller/generation.
    const initialization=made.next.initialize(saved,{onReady:signalReady,health});
    try{await Promise.race([ready,initialization]);}catch(error){made.next.dispose();throw error;}
    if(generation!==connectionGeneration){made.next.dispose();return;}
    controller?.dispose();controller=made.next;showRefreshNotice();activeWorkspaceClient=client;activeWorkspaceId=workspace.workspace_id;rememberWorkspacePreference(workspace.workspace_id);
    terminalToggle.disabled=!controller.session;syncVcsFolderChoices();workspaceVcsStatus.disabled=false;workspaceVcsInit.disabled=false;workspaceVcsDiff.disabled=false;workspaceVcsMode.disabled=false;workspaceVcsBase.disabled=false;
    made.publish();finishWorkspaceChange();dialog.close();element('connection-error').textContent='';element('connect-view').hidden=true;element('disconnect-view').hidden=false;element('workspace-info').textContent='';element('workspace-info').title=workspace.root;
    void initialization.catch(error=>{if(generation===connectionGeneration&&controller===made.next)post({type:'error',text:'Workspace details could not be loaded · '+error.message});});
    void refreshWorkspaceCanvas(client,workspace.workspace_id).catch(error=>{if(generation===connectionGeneration&&client===activeWorkspaceClient)fileState.textContent=workspaceBrowseFailure(error);});
  }
  const browserPanel=document.createElement('details');
  browserPanel.className='settings-advanced browser-use';
  browserPanel.innerHTML=`<summary>Browser use</summary>
    <p>Share one tab with this session. Page text can be sent to your model provider and saved in history. Use test data only.</p>
    <fieldset>
      <div data-setup>
        <p>To share a tab you already have open, choose Existing browser, then Find tabs. Choose the tab to share with this session. A managed browser has its own sign-in.</p>
        <label><input type="checkbox" name="vision"> Allow approved screenshots to go to a vision-capable chat model</label>
        <label>Search engine <select name="engine"><option value="google">Google</option><option value="bing">Bing</option></select></label>
        <label>Browser mode <select name="mode"><option value="launch">Managed browser</option><option value="discover">Existing browser</option></select></label>
        <div data-managed>
          <label>Browser <select name="browser"><option value="edge">Microsoft Edge</option><option value="chrome">Google Chrome</option></select></label>
          <label><input type="checkbox" name="headless"> Run without a window</label>
          <label><input type="checkbox" name="remember"> Remember logins in a separate xMind profile</label>
          <button type="button" data-action="launch">Start browser</button>
        </div>
        <div data-existing hidden>
          <p>Use Edge or Chrome with local remote debugging enabled. Approve access in the browser if prompted. Only connect a trusted test profile.</p>
          <label>Local debugging port <input type="number" name="port" min="1024" max="65535" value="9222"></label>
          <button type="button" data-action="discover">Find tabs</button>
        </div>
      </div>
      <div data-live hidden>
        <p data-downloads hidden></p>
        <div data-upload hidden>
          <label>Stage one file for upload (512 KiB maximum) <input type="file" name="upload"></label>
          <button type="button" data-action="stage">Stage selected file</button>
        </div>
        <label>Available tabs <select name="target"></select></label>
        <div class="browser-actions">
          <button type="button" data-action="select">Use selected tab</button>
          <button type="button" data-action="preview">Preview tab</button>
          <button type="button" data-action="preview_text" hidden>Preview text</button>
          <button type="button" data-action="detach">Leave open and detach</button>
          <button type="button" data-action="disconnect">Disconnect</button>
        </div>
      </div>
      <button type="button" data-action="status">Refresh browser status</button>
    </fieldset>
    <p role="status"></p><pre hidden data-preview-text></pre><img hidden alt="Connected browser tab preview">`;
  element('connection-settings').append(browserPanel);
  const shareTab=document.createElement('button');
  shareTab.id='browser-sharing';
  shareTab.type='button';
  shareTab.setAttribute('aria-haspopup','dialog');
  function showSharing(result){
    const shared=result?.connected&&!result.offline;
    shareTab.textContent=shared?'Tab shared':result?'Share tab':'Browser';
    shareTab.title=shared?'Manage the browser tab shared with this conversation':
      'Check or share a browser tab for this conversation';
    shareTab.dataset.shared=String(Boolean(shared));
  }
  showSharing();
  document.querySelector('.browser-bar').append(shareTab);
  shareTab.onclick=()=>{
    element('settings').click();
    element('settings-tab-connection-settings').click();
    browserPanel.open=true;
    browserPanel.scrollIntoView?.({block:'nearest'});
    browserPanel.querySelector('summary').focus();
  };
  // Never carry a previous conversation's sharing indicator into a new one.
  // Opening the panel checks live status without connecting a tab automatically.
  let sharingSession,sharingClient;
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin||event.data?.type!=='sessions')return;
    if(sharingSession===event.data.selected&&sharingClient===activeWorkspaceClient)return;
    sharingSession=event.data.selected;
    sharingClient=activeWorkspaceClient;
    showSharing();
  });
  const part=selector=>browserPanel.querySelector(selector), input=name=>part('[name="'+name+'"]');
  input('mode').onchange=()=>{
    part('[data-managed]').hidden=input('mode').value!=='launch';
    part('[data-existing]').hidden=input('mode').value==='launch';
  };
  let binding,browserRequest=0;
  function clearTextPreview(){
    const preview=part('[data-preview-text]');
    preview.hidden=true;preview.textContent='';
  }
  function resetBrowserPanel(){
    clearTextPreview();
    ++browserRequest;
    binding=undefined;
    input('upload').value='';
    input('target').replaceChildren();
    part('[data-downloads]').textContent='';
    part('[data-live]').hidden=true;
    part('[data-setup]').hidden=false;
    part('img').hidden=true;
    part('img').removeAttribute('src');
    part('fieldset').disabled=false;
    part('[role=status]').textContent='';
  }
  async function browserCommand(action){
    const status=part('[role=status]'),image=part('img'),session=controller?.session;
    const client=activeWorkspaceClient,request=++browserRequest;
    const current=()=>request===browserRequest&&controller?.session===session&&activeWorkspaceClient===client;
    clearTextPreview();image.hidden=true;image.removeAttribute('src');
    if(!session){status.textContent='Select a session first.';return;}
    status.textContent='Connecting…';part('fieldset').disabled=true;
    try{
      const payload={session,binding,action};
      if(action==='launch'||action==='discover')Object.assign(payload,{engine:input('engine').value,vision:input('vision').checked});
      if(action==='stage'){
        const file=input('upload').files[0];
        if(!file||file.size>524288)throw new Error('Choose a file no larger than 512 KiB.');
        payload.name=file.name;
        const bytes=new Uint8Array(await file.arrayBuffer());
        let raw='';
        for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
        payload.data=btoa(raw);
      }
      if(action==='launch')Object.assign(payload,{browser:input('browser').value,headless:input('headless').checked,remember:input('remember').checked});
      if(action==='discover')payload.port=Number(input('port').value);
      if(action==='select')payload.target=input('target').value;
      if(action==='detach')Object.assign(payload,{action:'disconnect',keep:true});
      if(!current())return;
      const result=await client.request('/v1/browser',payload,25000);
      if(!current())return;
      if(result.error)throw new Error(result.error);
      if(typeof result.connected==='boolean')showSharing(result);
      if(result.staged){binding=result.binding;input('upload').value='';status.textContent='Staged for one approved upload · '+result.staged;return;}
      if(typeof result.preview_text==='string'){
        const preview=part('[data-preview-text]');
        preview.textContent=[...(result.selected||[]).map(row=>row.label+' · '+JSON.stringify(row.selected)),result.preview_text].join('\n');
        preview.hidden=false;status.textContent='Local preview · Not sent to the model';
        return;
      }
      if(result.image){
        image.src='data:image/jpeg;base64,'+result.image;image.hidden=false;
        status.textContent='Preview · '+(result.title||'Blank tab');return;
      }
      binding=result.binding;
      part('[data-upload]').hidden=!result.connected;
      part('[data-downloads]').hidden=!result.downloads;
      part('[data-downloads]').textContent=result.downloads?'Managed downloads · '+result.downloads:'';
      input('upload').value='';
      part('[data-setup]').hidden=Boolean(binding||result.busy);
      part('[data-live]').hidden=!binding;
      if(result.port)input('port').value=result.port;
      input('target').replaceChildren(...(result.tabs||[]).map(tab=>new Option(tab.title||'Blank tab',tab.id,false,tab.id===result.target)));
      part('[data-action="select"]').disabled=!input('target').value;
      part('[data-action="preview_text"]').hidden=part('[data-action="preview"]').hidden=!result.connected||result.offline;
      part('[data-action="detach"]').hidden=!result.managed||result.headless;
      part('[data-action="disconnect"]').textContent=result.managed?'Close managed browser':'Disconnect';
      status.textContent=result.busy?'Another session has the browser. Disconnect it there first.':
        result.checkWindow?'Disconnected. Check whether the window closed.':
        result.offline?'Browser unavailable. Disconnect and try again.':
        !binding?'Disconnected':(result.connected?'Connected':'Choose a tab to share')+' · '+(result.managed?'Managed':'Existing')+' · '+(result.engine==='bing'?'Bing':'Google')+' · 127.0.0.1:'+result.port;
    }catch(error){if(current()){showSharing();status.textContent=error.message;}}
    finally{
      if(current())part('fieldset').disabled=false;
      else if(request===browserRequest)resetBrowserPanel();
    }
  }
  browserPanel.ontoggle=()=>{resetBrowserPanel();if(browserPanel.open)void browserCommand('status');};
  browserPanel.onclick=event=>{if(event.target.dataset.action)void browserCommand(event.target.dataset.action);};
  element('provider-settings').addEventListener('close',()=>{browserPanel.open=false;resetBrowserPanel();});
  element('disconnect-view').onclick=async()=>{await closeBrowserTerminal('View disconnected · terminal closed');abortConnection();controller?.dispose();controller=undefined;showRefreshNotice();post({type:'provider-clear'});post({type:'capabilities',execution:false,models:[]});post({type:'graph-clear'});post({type:'operations',operations:[]});post({type:'history',history:[]});post({type:'status',text:'View disconnected · backend runs continue'});element('disconnect-view').hidden=true;element('connect-view').hidden=false;element('workspace-info').textContent='Connect to local xMind on this computer.';clearWorkspaceUi();try{await browserFetch('/ui/session/disconnect',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin'});}catch{element('connection-error').textContent='Connection ended; local session cleanup could not be confirmed.';}};
  const openWorkspaceConfig=()=>{if(!controller||workspaceBusy)return;element('workspace-name').value=element('workspace-name').dataset.expectedName||'';element('workspace-name-save').disabled=true;element('workspace-name-status').hidden=true;workspaceConfigError.textContent='';workspaceConfigDialog.showModal();};element('workspace-config-open').onclick=openWorkspaceConfig;element('workspace-label-open').onclick=openWorkspaceConfig;const closeWorkspaceConfig=()=>{if(!workspaceBusy)workspaceConfigDialog.close();};element('workspace-config-close').onclick=closeWorkspaceConfig;workspaceConfigDialog.addEventListener('cancel',event=>{if(workspaceBusy){event.preventDefault();return;}workspaceConfigDialog.close();});
  function finishWorkspaceChange(){
    workspaceBusy=false;workspaceControl.dataset.switching='false';
    const ready=!!controller&&!!activeWorkspaceClient&&activeWorkspaceId===selectedWorkspaceId;
    element('workspace-config-open').disabled=!ready;
    workspaceRefresh.disabled=!ready;
    picker.disabled=!ready||workspaceCatalogueCount<2;
    addWorkspace.disabled=!ready||workspaceCanAdd!==true;
    addWorkspaceFolder.disabled=!ready||workspaceCanAdd!==true;
  }
  picker.onchange=async()=>{
    const requested=picker.value;
    if(!controller||workspaceBusy)return;
    if(requested===selectedWorkspaceId){
      // A highlighted row describes this tab, not the cookie shared by
      // all tabs. Rebind only on an explicit click after a scope change.
      // A healthy selection must keep its live controller and drafts.
      const current=controller,version=connectionGeneration;
      const stillSelected=()=>version===connectionGeneration&&controller===current&&
        !workspaceBusy&&picker.value===requested&&selectedWorkspaceId===requested;
      try{
        const catalogue=await workspaceCatalogue(browserTimeoutSignal(10000));
        if(!stillSelected()||catalogue.selected_workspace_id===requested)return;
      }catch(error){
        if(stillSelected())post({type:'error',text:'Could not verify the current workspace · '+error.message});
        return;
      }
    }
    const previousWorkspaceId=selectedWorkspaceId;
    const previousWorkspaceName=workspaceLabel.textContent;
    workspaceBusy=true;workspaceControl.dataset.switching='true';
    workspaceConfigError.textContent='Switching workspace…';picker.disabled=true;
    // Once the selection changes, late acknowledgements are discarded.
    // Preserve the dispatched ID in the old draft before losing that owner.
    post({type:'submission-disconnected'});
    const generation=++connectionGeneration,signal=()=>browserTimeoutSignal(30000);
    // Retire the old owner before awaiting terminal shutdown or the switch.
    // In-flight proposal reads must not dispatch a decision after selection changes.
    const pendingStops=controller.dispose();controller=undefined;showRefreshNotice();
    const activationSignal=()=>generation===connectionGeneration?browserTimeoutSignal(15000):browserAbortedSignal();
    try{
      await closeBrowserTerminal('Workspace changed · terminal closed');
      // Native selection changes the session cookie's workspace. A delayed
      // cancellation sent under the previous scope would otherwise get 409.
      const unconfirmed=pendingStops?await pendingStops:[];
      if(generation!==connectionGeneration)return;
      for(const id of unconfirmed)warnUnconfirmedStop(previousWorkspaceName,id);
      const response=await browserFetch('/ui/workspaces/select',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace_id:requested}),
        credentials:'same-origin',redirect:'error',signal:signal()
      });
      if(!response.ok){
        const failure=await response.json().catch(()=>({}));
        throw new Error(failure.detail||'Native workspace switch failed.');
      }
      const selected=await response.json();
      if(generation!==connectionGeneration)return;
      if(!selected.connected||selected.workspace?.workspace_id!==requested)
        throw new Error('The native host selected a different workspace.');
      resetObservedWorkspace();
      await activateWorkspace(generation,activationSignal);
      if(generation===connectionGeneration)workspaceConfigError.textContent='Workspace switched. The file explorer and agent now use this workspace.';
    }catch(error){
      if(generation!==connectionGeneration)return;
      workspaceConfigError.textContent=error.message;
      post({type:'error',text:'Workspace switch failed · '+error.message});
      // The old controller no longer owns this generation. Even a rejected
      // switch must rebind its event stream before enabling Send again.
      controller?.dispose();controller=undefined;showRefreshNotice();
      try{
        const catalogue=await workspaceCatalogue(signal());
        if(generation!==connectionGeneration)return;
        if(catalogue.selected_workspace_id!==previousWorkspaceId)resetObservedWorkspace();
        await activateWorkspace(generation,activationSignal);
      }catch(reconnectError){
        if(generation!==connectionGeneration)return;
        post({type:'capabilities',execution:false,models:[]});
        element('connection-error').textContent=reconnectError.message;
        if(!dialog.open)dialog.showModal();
      }
    }finally{
      if(generation===connectionGeneration)finishWorkspaceChange();
    }
  };
  const nameInput=element('workspace-name'),nameSave=element('workspace-name-save'),nameStatus=element('workspace-name-status');
  nameInput.oninput=()=>{nameSave.disabled=workspaceBusy||!nameInput.value.trim()||nameInput.value.trim()===nameInput.dataset.expectedName;nameStatus.hidden=true;};
  element('workspace-name-form').onsubmit=async event=>{
    event.preventDefault();if(!controller||workspaceBusy||!workspaceCanRename)return;const workspaceId=selectedWorkspaceId,generation=connectionGeneration,name=nameInput.value.trim(),expectedName=nameInput.dataset.expectedName;if(!name||name===expectedName)return;
    workspaceBusy=true;nameInput.disabled=true;nameSave.disabled=true;nameStatus.hidden=true;
    try{const response=await browserFetch('/ui/workspaces/rename',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace_id:workspaceId,name,expected_name:expectedName}),credentials:'same-origin',redirect:'error',signal:browserTimeoutSignal(15000)});const result=await response.json();if(!response.ok)throw new Error(result.detail||'Could not save workspace name.');if(generation!==connectionGeneration)return;if(result.workspace_id!==workspaceId||result.name!==name)throw new Error('The workspace changed before its name was saved.');const catalogue=await workspaceCatalogue(()=>browserTimeoutSignal(15000));if(generation!==connectionGeneration||catalogue.selected_workspace_id!==workspaceId)return;showWorkspaceCatalogue(catalogue);nameStatus.textContent='Saved';nameStatus.hidden=false;}
    catch(error){if(generation===connectionGeneration){nameStatus.textContent=error.message;nameStatus.hidden=false;}}
    finally{workspaceBusy=false;nameInput.disabled=false;nameSave.disabled=!nameInput.value.trim()||nameInput.value.trim()===nameInput.dataset.expectedName;}
  };
  const updateDefaultWorkspaceName=()=>{const root=element('workspace-root-input').value.trim().replace(/[\\/]+$/,'');element('workspace-create-name').placeholder=root.split(/[\\/]/).at(-1)||'Folder name';};
  element('workspace-root-input').addEventListener('input',updateDefaultWorkspaceName);
  let returnToWorkspaceSettings=false;
  const closeWorkspaceDialog=()=>{if(workspaceBusy)return;addWorkspaceDialog.close();element('workspace-add-error').textContent='';if(controller&&returnToWorkspaceSettings)workspaceConfigDialog.showModal();returnToWorkspaceSettings=false;};element('workspace-add-cancel').onclick=closeWorkspaceDialog;element('workspace-add-close').onclick=closeWorkspaceDialog;addWorkspaceDialog.addEventListener('cancel',event=>{if(workspaceBusy){event.preventDefault();return;}closeWorkspaceDialog();});
  const openWorkspaceDialog=mode=>{if(!controller||workspaceBusy)return;workspaceDialogMode=mode;element('workspace-create-name-group').hidden=mode==='add'||!workspaceCanRename;element('workspace-create-name').value='';element('workspace-create-name').placeholder='Folder name';returnToWorkspaceSettings=workspaceConfigDialog.open;workspaceConfigDialog.close();workspaceConfigError.textContent='';element('workspace-root-input').value='';element('workspace-add-error').textContent='';element('workspace-add-title').textContent=mode==='add'?'Add folder':'Create workspace';element('workspace-add-description').textContent=mode==='add'?'Add a folder to this workspace.':'Choose a project folder.';element('workspace-add-form').querySelector('button[type="submit"]').textContent=mode==='add'?'Add folder':'Create workspace';addWorkspaceDialog.showModal();element('workspace-root-input').focus();};
  addWorkspace.onclick=()=>openWorkspaceDialog('create');addWorkspaceFolder.onclick=()=>openWorkspaceDialog('add');
  element('workspace-browse').onclick=async()=>{if(!controller||workspaceBusy)return;const generation=connectionGeneration,browse=element('workspace-browse');browse.disabled=true;element('workspace-add-error').textContent='';try{const response=await browserFetch('/ui/workspaces/pick',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',redirect:'error',signal:browserTimeoutSignal(120000)});if(!response.ok){const failure=await response.json().catch(()=>({}));throw new Error(failure.detail||'The native folder picker is unavailable.');}const selection=await response.json();if(generation!==connectionGeneration)return;if(!selection||typeof selection.cancelled!=='boolean'||selection.cancelled&&selection.root!==null||!selection.cancelled&&(typeof selection.root!=='string'||!selection.root||selection.root.length>32760||/[\u0000-\u001f]/.test(selection.root)))throw new Error('The native host returned an invalid folder selection.');if(!selection.cancelled){element('workspace-root-input').value=selection.root;updateDefaultWorkspaceName();}}catch(error){if(generation===connectionGeneration)element('workspace-add-error').textContent=error.message;}finally{browse.disabled=false;}};
  element('workspace-add-form').onsubmit=async event=>{event.preventDefault();if(!controller||workspaceBusy)return;const root=element('workspace-root-input').value.trim(),requestedName=workspaceCanRename?element('workspace-create-name').value.trim():'';if(!root){element('workspace-add-error').textContent='Enter an existing folder path.';return;}const previousWorkspaceId=selectedWorkspaceId,mode=workspaceDialogMode;workspaceBusy=true;picker.disabled=true;addWorkspace.disabled=true;addWorkspaceFolder.disabled=true;const submit=addWorkspaceDialog.querySelector('button[type="submit"]'),cancel=element('workspace-add-cancel'),close=element('workspace-add-close');submit.disabled=true;cancel.disabled=true;close.disabled=true;submit.textContent=mode==='add'?'Adding…':'Creating…';if(mode==='add'){const generation=connectionGeneration;try{const response=await browserFetch('/ui/workspaces/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspace_id:previousWorkspaceId,root}),credentials:'same-origin',redirect:'error',signal:browserTimeoutSignal(60000)});if(!response.ok){const failure=await response.json().catch(()=>({}));throw new Error(failure.detail||'Folder attachment failed.');}const attached=await response.json();if(generation!==connectionGeneration)return;if(attached.workspace_id!==previousWorkspaceId||!Array.isArray(attached.folders)||!Number.isSafeInteger(attached.revision))throw new Error('The native host did not confirm this folder attachment.');const catalogue=await workspaceCatalogue(()=>browserTimeoutSignal(15000));if(catalogue.selected_workspace_id!==previousWorkspaceId)throw new Error('The active workspace changed while the folder was being attached.');showWorkspaceCatalogue(catalogue);await refreshWorkspaceCanvas();addWorkspaceDialog.close();workspaceConfigError.textContent='Folder added to this workspace.';workspaceConfigDialog.showModal();element('workspace-add-error').textContent='';return;}catch(error){if(generation===connectionGeneration){element('workspace-add-error').textContent=error.message;try{showWorkspaceCatalogue(await workspaceCatalogue(()=>browserTimeoutSignal(15000)));}catch{}}}finally{submit.disabled=false;cancel.disabled=false;close.disabled=false;submit.textContent='Add folder';finishWorkspaceChange();}return;}await closeBrowserTerminal('Workspace changed · terminal closed');const generation=++connectionGeneration;try{const response=await browserFetch('/ui/workspaces/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({root,...(requestedName?{name:requestedName}:{})}),credentials:'same-origin',redirect:'error',signal:browserTimeoutSignal(60000)});if(!response.ok){const failure=await response.json().catch(()=>({}));throw new Error(failure.detail||'Native workspace creation failed.');}const selected=await response.json();if(generation!==connectionGeneration)return;if(!selected.connected||!selected.workspace?.workspace_id)throw new Error('The native host did not confirm the new workspace.');controller?.dispose();controller=undefined;showRefreshNotice();resetObservedWorkspace();addWorkspaceDialog.close();const signalNow=()=>generation===connectionGeneration?browserTimeoutSignal(15000):browserAbortedSignal();await activateWorkspace(generation,signalNow);workspaceConfigError.textContent='New workspace created and selected.';workspaceConfigDialog.showModal();}catch(error){if(generation===connectionGeneration){element('workspace-add-error').textContent=error.message;try{const catalogue=await workspaceCatalogue(()=>browserTimeoutSignal(15000));if(catalogue.selected_workspace_id!==previousWorkspaceId){controller?.dispose();controller=undefined;showRefreshNotice();resetObservedWorkspace();const signalNow=()=>generation===connectionGeneration?browserTimeoutSignal(15000):browserAbortedSignal();await activateWorkspace(generation,signalNow);addWorkspaceDialog.close();}else showWorkspaceCatalogue(catalogue);}catch{if(controller)picker.disabled=false;}if(addWorkspaceDialog.open)addWorkspaceDialog.showModal();}}finally{submit.disabled=false;cancel.disabled=false;close.disabled=false;submit.textContent='Create workspace';finishWorkspaceChange();}};
  async function connect(){if(connectionAttempt)return;const attempt={abort:new window.AbortController()},generation=++connectionGeneration;connectionAttempt=attempt;dialog.querySelector('button[type="submit"]').disabled=true;const signal=()=>attempt.abort.signal;try{
    const headers={'Content-Type':'application/json'};
    const response=await browserFetch('/ui/session',{method:'POST',headers,body:'{}',credentials:'same-origin',redirect:'error',signal:signal()});if(!response.ok){if(response.status===401)throw new Error('The local xMind runtime did not accept this page. Reopen the page from xMind or the VS Code xMind command.');const failure=await response.json().catch(()=>({}));throw new Error(failure.error_code==='invalid_view_session'?'The local xMind runtime and browser view need matching updates. Restart xMind and reopen this page.':'The local xMind runtime could not be reached. Check that it is running and retry.');}if(generation!==connectionGeneration)return;
    await activateWorkspace(generation,signal,true);
  }catch(error){if(generation===connectionGeneration){element('connection-error').textContent=error.message;if(!dialog.open)dialog.showModal();}}finally{if(connectionAttempt===attempt){connectionAttempt=undefined;dialog.querySelector('button[type="submit"]').disabled=false;if(generation===connectionGeneration)finishWorkspaceChange();}}}
  element('connection-form').onsubmit=event=>{event.preventDefault();connect();};
  window.addEventListener('pagehide',()=>{clearTimeout(workspaceAutoRefreshTimer);workspaceAutoRefreshTimer=undefined;void closeBrowserTerminal('Browser view closed · terminal closed');abortConnection();controller?.dispose();});
  // Restore the bounded HttpOnly browser session after reload without retaining the server master token.
  connect();
}
})();

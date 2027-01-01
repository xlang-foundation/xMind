'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { BackendClient,SessionHistoryPager,parseWorkspaceCommand,EventStreamSubscription } = require('../client');
const { canRestoreFileOperation } = require('../patch-review');
const {SkillViewController,validateSessionSkills}=require('../client');
const skillWorkspace='windows-local-file-v1:synthetic-test-workspace',skillAuthority='a'.repeat(32);
test('graph discovery skips disabled catalogues and rechecks availability on reconnect',async()=>{
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long');
 let health={graph_catalogue:false,agent_execution:true},requests=0;
 const catalogue={graphs:[{id:'read',revision:1,executable:true}]};
 client.request=async path=>{
  if(path==='/v1/health')return health;
  assert.equal(path,'/v1/graphs');requests++;return catalogue;
 };
 await client.health();
 assert.deepEqual(await client.graphs(),{graphs:[]});
 assert.equal(requests,0);
 health={graph_catalogue:true,agent_execution:false};
 await client.health();
 assert.deepEqual(await client.graphs(),catalogue);
 health={graph_catalogue:false};
 await client.health();
 assert.deepEqual(await client.graphs(),{graphs:[]});
 health={};
 await client.health();
 assert.deepEqual(await client.graphs(),catalogue);
 assert.equal(requests,2);
});
const skillState=(ids=[],revision=0,editable=true)=>({session_id:'session',workspace_id:skillWorkspace,authority_id:skillAuthority,revision,ids,manual_ids:ids,editable});
const skillCatalogue={workspace_id:skillWorkspace,authority_id:skillAuthority,skills:[{id:'manual',name:'User guide',path:'.agents/skills/manual.md',model_invocable:false}]};
test('process reconciliation validates UTF-8 byte limits before sending an audit note',async()=>{
 const requests=[],client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{
   const body=JSON.parse(options.body);requests.push(body);
   return {ok:true,json:async()=>({id:'operation',tool:'run_process',run_id:'run',state:'failed',
     result_json:JSON.stringify({process_tree_retired:true,output_artifact:{operation_id:'operation',state:'complete'},
       reconciliation:{actor:'local-owner',note:body.note,acknowledges_possible_side_effects:true,reconciled_unix_ms:1}})})};
 });
 for(const note of ['已检查工作区及输出','é'.repeat(512),'x'.repeat(1024)]){
   await client.reconcileProcess('operation',note,'run');
   assert.deepEqual(requests.at(-1),{note,expected_tool:'run_process',expected_run_id:'run',acknowledge_possible_side_effects:true});
 }
 const sent=requests.length;
 for(const note of ['短注释','é'.repeat(513),'x'.repeat(1025),'Audit note with\nnewline','Audit note with\rreturn','Audit note with\0null'])assert.throws(()=>client.reconcileProcess('operation',note,'run'),/16.*1,024.*UTF-8/);
 assert.equal(requests.length,sent,'Invalid notes must not reach the backend');
});
test('workspace slash commands resolve exact catalogue IDs and preserve raw arguments',()=>{
 const catalogue={commands:[{id:'review/security'},{id:'review'}]};
 assert.deepEqual(parseWorkspaceCommand('/review/security "src/app file.cpp" --strict',catalogue),{id:'review/security',arguments:'"src/app file.cpp" --strict'});
 assert.equal(parseWorkspaceCommand('Please review this file',catalogue),undefined);
 assert.throws(()=>parseWorkspaceCommand('/review/missing now',catalogue),/not found/);
 assert.throws(()=>parseWorkspaceCommand('/review//security',catalogue),/Use \/command/);
 assert.throws(()=>parseWorkspaceCommand('/review',{}),/catalogue is invalid/);
 for(const id of ['help','HELP','new','NEW','usage','Usage','Activity','metrics','files','changes','server','SERVER','MCP','skills'])
  assert.throws(()=>parseWorkspaceCommand('/'+id+' argument',{commands:[{id}]}),/reserved/);
});
test('restore eligibility accepts only successful, receipt-bound native file changes',()=>{
 const binding={workspace_id:'workspace',folder_id:'folder',workspace_revision:3,target_workspace_id:'folder'};
 const make=(id,tool,action)=>{const operationId=tool==='patch_file'?id+'-0':id,path=action==='move'?'source.txt':'target.txt',destination='moved.txt',fileId='file-identity',before='a'.repeat(64),after='b'.repeat(64),saved={...binding,path};let receipt;
  if(action==='update'){Object.assign(saved,{file_id:fileId,before_content:'before\n',after_content:'after\n',before_sha256:before,after_sha256:after});receipt=tool==='patch_file'?{operation_id:operationId,state:'succeeded',action,path,file_id:fileId,before_sha256:before,after_sha256:after}:{path,file_id:fileId,after_sha256:after};}
  else if(action==='add'){Object.assign(saved,{action,before_exists:false,after_exists:true,parent_id:'parent',before_content:'',after_content:'added\n',after_sha256:after,create_directories:[]});receipt=tool==='patch_file'?{operation_id:operationId,state:'succeeded',action,path,file_id:fileId,after_sha256:after}:{path,file_id:fileId,after_sha256:after};}
  else if(action==='delete'){Object.assign(saved,{action,before_exists:true,after_exists:false,parent_id:'parent',file_id:fileId,before_content:'before\n',before_sha256:before,after_content:''});receipt={operation_id:operationId,state:'succeeded',action,path,file_id:fileId,removed_sha256:before};}
  else{Object.assign(saved,{action,before_exists:true,after_exists:true,parent_id:'parent',file_id:fileId,before_content:'before\n',before_sha256:before,after_content:'after\n',after_sha256:after,destination_path:destination,destination_parent_id:'destination-parent',create_directories:[]});receipt={operation_id:operationId,state:'succeeded',action,path:destination,source_path:path,file_id:fileId,before_sha256:before,after_sha256:after};}
  if(tool==='patch_file'){saved.patch_id=id;saved.patch_index=0;saved.patch_file_count=1;saved.action=action;saved.before_exists=action!=='add';saved.after_exists=action!=='delete';saved.parent_id='parent';}
  return{id:operationId,workspace_id:'workspace',tool,state:'succeeded',arguments_json:JSON.stringify(saved),result_json:JSON.stringify(receipt)};
 };
 for(const operation of [make('edit','replace_file','update'),make('create','create_file','add'),...['update','add','delete','move'].map(action=>make('patch-'+action,'patch_file',action))])assert.equal(canRestoreFileOperation(operation),true,operation.id);
 for(const change of [{state:'uncertain'},{tool:'run_process'},{result_json:'{}'},{arguments_json:'{}'},{workspace_id:'foreign'}])assert.equal(canRestoreFileOperation({...make('patch-update','patch_file','update'),...change}),false);
 const mismatched=make('patch-add','patch_file','add');mismatched.result_json=JSON.stringify({...JSON.parse(mismatched.result_json),operation_id:'another-operation'});assert.equal(canRestoreFileOperation(mismatched),false);
});
test('workspace command submission carries fresh workspace, provider and graph authority to native backend',async()=>{
 const requests=[],workspace={configured:true,root:'D:\\TestProj',workspace_id:skillWorkspace,authority_id:skillAuthority},client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>workspace};});
 const result=await client.command('session-command','review/security','src/app.cpp','model-id',{provider_profile_id:'profile-a',expected_provider_revision:4},workspace,{id:'review-flow',revision:3});
 assert.deepEqual(result,workspace);assert.equal(new URL(requests[0].url).pathname,'/v1/sessions/session-command/commands');assert.equal(requests[0].options.method,'POST');
 assert.deepEqual(JSON.parse(requests[0].options.body),{command_id:'review/security',arguments:'src/app.cpp',model_id:'model-id',provider_profile_id:'profile-a',expected_provider_revision:4,graph_id:'review-flow',graph_revision:3,expected_workspace_id:skillWorkspace,expected_workspace_authority_id:skillAuthority});
});
test('opened workspace folder attachment preserves the native primary workspace identity',async()=>{
 const workspace={configured:true,root:'D:\\TestProj',workspace_id:'windows-local-file-v1:1:testproj',authority_id:'a'.repeat(32)},requests=[];
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});if(url.endsWith('/v1/workspace'))return{ok:true,json:async()=>workspace};return{ok:true,json:async()=>({workspace_id:workspace.workspace_id,revision:2,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root},{folder_id:'windows-local-file-v1:2:shared',root:'D:\\\\Shared'}]})};});
 const result=await client.addWorkspaceFolder('D:\\\\Shared');assert.equal(result.revision,2);assert.equal(result.folders.length,2);assert.deepEqual(requests.map(value=>[new URL(value.url).pathname,value.options.method]),[['/v1/workspace','GET'],['/v1/workspaces/add','POST']]);assert.deepEqual(JSON.parse(requests[1].options.body),{workspace_id:workspace.workspace_id,root:'D:\\\\Shared'});
 await assert.rejects(client.addWorkspaceFolder('relative-folder'),/absolute local or UNC/);
});
test('native workspace membership is validated and enriched for editor folder selection',async()=>{
 const workspace={configured:true,root:'D:\\TestProj',workspace_id:'windows-local-file-v1:1:testproj',authority_id:'a'.repeat(32)},nativeGroup={workspace_id:workspace.workspace_id,revision:3,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root},{folder_id:'windows-local-file-v1:2:shared',root:'D:\\Shared'}]},group={...nativeGroup,name:'TestProj',root:workspace.root,folders:[{...nativeGroup.folders[0],name:'TestProj',ordinal:0},{...nativeGroup.folders[1],name:'Shared',ordinal:1}]},requests=[];let response=nativeGroup;
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async url=>{requests.push(url);return{ok:true,json:async()=>url.endsWith('/v1/workspace')?workspace:response};});
 assert.deepEqual(await client.workspaceMembership(),group);assert.deepEqual(requests.map(url=>new URL(url).pathname),['/v1/workspace','/v1/workspace/membership']);
 response=group;assert.deepEqual(await client.workspaceMembership(workspace),group,'Native hosts may return the already enriched, exact membership record.');
 response={...group,name:'Git feature acceptance λ'};assert.deepEqual(await client.workspaceMembership(workspace),response,'A saved workspace name is display metadata, independent of its primary folder name.');
 for(const mutate of [value=>{value.name='';},value=>{value.name='   ';},value=>{value.name='λ'.repeat(513);},value=>{value.name='Other\x7f';},value=>{value.name=42;},value=>{value.root='D:\\Other';},value=>{value.workspace_id='windows-local-file-v1:2:other';},value=>{value.folders[1].ordinal=0;},value=>{value.unexpected=true;}]){const malformed=structuredClone(group);mutate(malformed);response=malformed;await assert.rejects(client.workspaceMembership(workspace));}
 const invalid=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async url=>({ok:true,json:async()=>url.endsWith('/v1/workspace')?workspace:{...nativeGroup,folders:[...nativeGroup.folders,{folder_id:nativeGroup.folders[0].folder_id,root:'D:\\Other'}]}}));
 await assert.rejects(invalid.workspaceMembership(),/invalid workspace folder/i);
});
test('process output client validates paginated byte artifacts without text coercion',async()=>{
 const requests=[],page={operation_id:'process-op',run_id:'run-root',state:'complete',channel:'stderr',encoding:'hex',data:'ff0080',offset:12,total_bytes:15,next_offset:15,complete:true};
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>page};});
 assert.deepEqual(await client.processOutput('process-op','stderr',12,64),page);assert.equal(new URL(requests[0].url).pathname,'/v1/operations/process-op/output');assert.equal(new URL(requests[0].url).search,'?channel=stderr&after=12&limit=64');
 for(const args of [['process-op','input',0,64],['process-op','stdout',-1,64],['process-op','stdout',0,262144]])await assert.rejects(client.processOutput(...args),/process output/i);page.next_offset=16;await assert.rejects(client.processOutput('process-op','stderr',12,64),/native process output page/i);
});
test('direct restore client binds the returned native graph run to its conversation',async()=>{
 const requests=[],run={id:'restore-run',session_id:'session',state:'queued',parent_id:'',node_id:'',graph_root:true};const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>run};});
 assert.deepEqual(await client.restoreOperation('saved-edit','session'),run);assert.equal(new URL(requests[0].url).pathname,'/v1/operations/saved-edit/restore');assert.deepEqual(JSON.parse(requests[0].options.body),{session_id:'session'});
 const local={...run,graph_root:false};
 const direct=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async()=>({ok:true,json:async()=>({...local,restored_operation_id:'saved-edit'})}));
 assert.deepEqual(await direct.restoreOperation('saved-edit','session'),local);
 for(const invalid of [{...run,session_id:'other'},{...run,parent_id:'foreign-run'},local,{...local,restored_operation_id:'other'},{...local,node_id:'child',restored_operation_id:'saved-edit'}]){const changed=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async()=>({ok:true,json:async()=>invalid}));await assert.rejects(changed.restoreOperation('saved-edit','session'),/conversation/);}
});
test('session history page client validates bounded chronological pages and cursor shape',async()=>{
 const requests=[],page={messages:[8,9].map(seq=>({id:`msg_${seq}`,seq,role:'user',data:{content:`m${seq}`}})),has_more:true,next_before:'msg_8'};
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>page};});
 assert.deepEqual(await client.historyPage('session',2),page);assert.equal(new URL(requests[0].url).pathname,'/v1/sessions/session/messages');assert.equal(new URL(requests[0].url).search,'?limit=2');
 await assert.rejects(client.historyPage('session',2,'msg_8'),/cursor response/);assert.equal(new URL(requests[1].url).search,'?limit=2&before=msg_8');
 await assert.rejects(client.historyPage('session',0),/page size/);await assert.rejects(client.historyPage('session',1001),/page size/);await assert.rejects(client.historyPage('session',10,'msg_bad'),/cursor/);
 page.next_before='msg_7';await assert.rejects(client.historyPage('session',2),/history page/);
});
test('session archive client validates portable v1/v2 records and uses native import/export routes',async()=>{
 const requests=[],archive={format:'xmind.session',version:2,session:{title:'Portable session',agent:{id:'reviewer',name:'Repository Reviewer',description:'Reviews changes.',revision:2,model_id:'openai/gpt-5.6',instructions:'Review carefully',tools:['read_file'],permissions:[{action:'read_file',resource:'**/.env*',effect:'deny'}]}},messages:[{role:'user',data:{content:'Inspect the project'}},{role:'assistant',data:{content:'Ready'}}]};
 archive.session.agent.permissions.push({action:'read_file',resource:'.env.example',effect:'allow'});
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>new URL(url).pathname.endsWith('/export')?archive:{id:'imported-1',title:'Portable session'}};});
 assert.deepEqual(await client.exportSession('session-1'),archive);assert.equal(new URL(requests[0].url).pathname,'/v1/sessions/session-1/export');assert.equal(requests[0].options.method,'GET');
 assert.deepEqual(await client.importSession(archive),{id:'imported-1',title:'Portable session'});assert.equal(new URL(requests[1].url).pathname,'/v1/sessions/import');assert.equal(requests[1].options.method,'POST');assert.deepEqual(JSON.parse(requests[1].options.body),{archive});
 const legacy={format:'xmind.session',version:1,session:{title:'Old archive'},messages:[]};assert.deepEqual(await client.importSession(legacy),{id:'imported-1',title:'Portable session'});const legacyAgent={...archive,session:{title:'Old v2 archive',agent:{id:'reviewer',revision:2,model_id:'openai/gpt-5.6',instructions:'Review carefully',tools:['read_file']}}};assert.deepEqual(await client.importSession(legacyAgent),{id:'imported-1',title:'Portable session'});
 const count=requests.length;for(const invalid of [{...archive,extra:true},{...archive,messages:[{role:'system',data:{content:'not an allowed imported role'}}]},{...archive,messages:[{role:'user',data:{content:'x'.repeat(262145)}}]},{...legacy,session:{title:'Old archive',agent:null}},{...archive,session:{...archive.session,agent:{...archive.session.agent,tools:Array(65).fill('read_file')}}},{...archive,session:{...archive.session,agent:{...archive.session.agent,permissions:[{action:'*',resource:'**',effect:'ask'}]}}}])await assert.rejects(client.importSession(invalid));assert.equal(requests.length,count,'Malformed archives are rejected before they reach the backend');
 const malformed=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async()=>({ok:true,json:async()=>({...archive,version:3})}));await assert.rejects(malformed.exportSession('session-1'),/archive/i);
});
test('default session history load is bounded to forty recent messages',async()=>{
 const requests=[],client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push(url);return{ok:true,json:async()=>({messages:[],has_more:false,next_before:null})};});
 await client.historyPage('session');assert.equal(new URL(requests[0]).search,'?limit=40');
 const all=Array.from({length:41},(_,i)=>({id:`msg_${i+1}`,seq:i+1,role:'user',data:{content:`m${i+1}`}}));
 const pager=new SessionHistoryPager({historyPage:async(_session,limit,before)=>{assert.equal(limit,40);const end=before?Number(before.slice(4))-1:all.length,start=Math.max(0,end-limit);return{messages:all.slice(start,end),has_more:start>0,next_before:start>0?all[start].id:null};}});
 let page=await pager.select('session');assert.equal(page.history.length,40);assert.equal(page.history[0].seq,2);assert.equal(page.historyHasMore,true);
 page=await pager.older();assert.equal(page.history.length,41);assert.equal(page.history[0].seq,1);assert.equal(page.historyHasMore,false);
});
test('session history pager merges live snapshots and prepends older pages without gaps',async()=>{
 const all=Array.from({length:5},(_,i)=>({id:`msg_${i+1}`,seq:i+1,role:'user',data:{content:`m${i+1}`}})),calls=[];
 const client={historyPage:async(session,limit,before)=>{calls.push({session,limit,before});const end=before?Number(before.slice(4))-1:all.length,start=Math.max(0,end-limit);return{messages:all.slice(start,end),has_more:start>0,next_before:start>0?all[start].id:null};}};
 const pager=new SessionHistoryPager(client,2);let view=await pager.select('session');assert.deepEqual(view.history.map(item=>item.seq),[4,5]);assert.equal(view.historyHasMore,true);
 view=await pager.older();assert.deepEqual(view.history.map(item=>item.seq),[2,3,4,5]);assert.equal(view.historyHasMore,true);
 view=await pager.refresh();assert.deepEqual(view.history.map(item=>item.seq),[2,3,4,5]);assert.equal(view.historyHasMore,true);
 view=await pager.older();assert.deepEqual(view.history.map(item=>item.seq),[1,2,3,4,5]);assert.equal(view.historyHasMore,false);
 all.push({id:'msg_6',seq:6,role:'assistant',data:{content:'m6'}});view=await pager.refresh();assert.deepEqual(view.history.map(item=>item.seq),[1,2,3,4,5,6]);assert.equal(view.historyHasMore,false);
 assert.deepEqual(calls.map(call=>call.before),[undefined,'msg_4',undefined,'msg_2',undefined]);
});
test('session history pager ignores a page response retired by a session switch',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),client={historyPage:session=>session==='old'?pending:Promise.resolve({messages:[{id:'msg_1',seq:1,role:'user',data:{content:'new'}}],has_more:false,next_before:null})};
 const pager=new SessionHistoryPager(client,10),old=pager.select('old'),fresh=await pager.select('new');release({messages:[{id:'msg_9',seq:9,role:'user',data:{content:'old'}}],has_more:false,next_before:null});await old;assert.equal(fresh.history[0].id,'msg_1');assert.equal(pager.snapshot().history[0].id,'msg_1');
});
test('session deletion uses the exact native DELETE identity route without a body and accepts 204',async()=>{
 const requests=[],client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,status:204,json:async()=>{throw Error('A 204 response must not be decoded as JSON');}};});assert.deepEqual(await client.deleteSession('session-1'),{});assert.equal(new URL(requests[0].url).pathname,'/v1/sessions/session-1');assert.equal(requests[0].options.method,'DELETE');assert.equal(requests[0].options.body,undefined);assert.throws(()=>client.deleteSession('../other'),/identity/i);assert.equal(requests.length,1);
});
test('clearing a deleted session retires late history responses and leaves an empty snapshot',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),pager=new SessionHistoryPager({historyPage:()=>pending});const old=pager.select('deleted');const empty=pager.clear();assert.deepEqual(empty,{history:[],historyHasMore:false,historyLoading:false});release({messages:[{id:'msg_1',seq:1,role:'user',data:{content:'deleted history'}}],has_more:false,next_before:null});await old;assert.equal(pager.session,undefined);assert.deepEqual(pager.snapshot(),empty);
});
test('session fork client binds the selected source and exact before-message boundary',async()=>{
 const requests=[],receipt={id:'forked',title:'Saved session (fork #1)',parent_id:'saved',fork:{session_id:'saved',boundary_type:'before',message_id:'msg_9'}};
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>receipt};});
 assert.deepEqual(await client.forkSession('saved','msg_9'),receipt);assert.equal(new URL(requests[0].url).pathname,'/v1/sessions/saved/fork');assert.deepEqual(JSON.parse(requests[0].options.body),{before:'msg_9'});assert.equal(requests[0].options.method,'POST');
 await assert.rejects(client.forkSession('saved','foreign'),/fork boundary/i);assert.equal(requests.length,1);
 const malformed=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async()=>({ok:true,json:async()=>({...receipt,parent_id:'other'})}));await assert.rejects(malformed.forkSession('saved','msg_9'),/fork session receipt/i);
});
test('single-message lookup is session-scoped, validated and uses the read-only browser route',async()=>{
 const requests=[],message={id:'msg_9',seq:9,role:'assistant',data:{content:'Saved answer'}},client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>message};});
 assert.deepEqual(await client.sessionMessage('saved','msg_9'),message);assert.equal(new URL(requests[0].url).pathname,'/v1/sessions/saved/messages/msg_9');assert.equal(requests[0].options.method,'GET');
 await assert.rejects(client.sessionMessage('saved','msg_0'),/message ID/i);await assert.rejects(client.sessionMessage('saved','msg_9007199254740992'),/message ID/i);assert.equal(requests.length,1);
 const malformed=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async()=>({ok:true,json:async()=>({...message,seq:8})}));await assert.rejects(malformed.sessionMessage('saved','msg_9'),/native session message/i);
});
test('language-server formatting carries bounded options and workspace authority',async()=>{
 const requests=[],binding={expected_workspace_id:skillWorkspace,expected_workspace_authority_id:skillAuthority},client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({server_id:'rust',language_id:'rust',path:'src/lib.rs',method:'formatting',result:[],diagnostics:[]})};});
 await client.languageServerQuery({path:'src/lib.rs',method:'formatting',documentText:'fn main(){}',formattingOptions:{tabSize:2,insertSpaces:true}},binding);
 assert.deepEqual(JSON.parse(requests[0].options.body),{path:'src/lib.rs',method:'formatting',line:0,character:0,document_text:'fn main(){}',formatting_options:{tab_size:2,insert_spaces:true},expected_workspace_id:skillWorkspace,expected_workspace_authority_id:skillAuthority});
 await assert.rejects(client.languageServerQuery({path:'src/lib.rs',method:'formatting',formattingOptions:{tabSize:0,insertSpaces:true}},binding),/formatting/i);await assert.rejects(client.languageServerQuery({path:'src/lib.rs',method:'hover',formattingOptions:{tabSize:2,insertSpaces:true}},binding),/formatting/i);assert.equal(requests.length,1);
});
test('language-server query binds an optional registered folder ID and checks the echoed identity',async()=>{
 const folderId='windows-local-file-v1:attached',requests=[],binding={expected_workspace_id:skillWorkspace,expected_workspace_authority_id:skillAuthority},client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({server_id:'rust',language_id:'rust',path:'src/lib.rs',method:'diagnostics',result:{kind:'full',items:[]},diagnostics:[],folder_id:folderId})};});
 await client.languageServerQuery({path:'src/lib.rs',method:'diagnostics',folderId},binding);
 assert.deepEqual(JSON.parse(requests[0].options.body),{path:'src/lib.rs',method:'diagnostics',line:0,character:0,folder_id:folderId,expected_workspace_id:skillWorkspace,expected_workspace_authority_id:skillAuthority});
 await assert.rejects(client.languageServerQuery({path:'src/lib.rs',method:'diagnostics',folderId:'D:\\Outside'},binding),/language-server query/i);
 const wrong=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async()=>({ok:true,json:async()=>({server_id:'rust',language_id:'rust',path:'src/lib.rs',method:'diagnostics',result:null,diagnostics:[],folder_id:'windows-local-file-v1:other'})}));
 await assert.rejects(wrong.languageServerQuery({path:'src/lib.rs',method:'diagnostics',folderId},binding),/language-server response/i);
});
test('terminal client authenticates each session-bound lifecycle request and validates byte cursors',async()=>{
 const id='e'.repeat(32),requests=[],metadata={id,session_id:'session-one',title:'Terminal',rows:24,columns:80,running:true,exit_code:null,output_sequence:7};
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{
  requests.push({url,options});const route=new URL(url).pathname;
  const value=route.endsWith('/terminals')&&options.method==='GET'?{terminals:[metadata]}:route.endsWith('/terminals')?metadata:route.endsWith('/output')?{encoding:'hex',data:'f09f',next_sequence:9,truncated:false,running:true,exit_code:null}:route.endsWith('/input')?{written:true}:route.endsWith('/resize')?{...metadata,rows:30,columns:100}:route.endsWith('/close')?{closed:true}:metadata;
  return{ok:true,json:async()=>value};
 });
 assert.deepEqual(await client.terminals('session-one'),[metadata]);
 await client.createTerminal('session-one','Terminal',24,80);const output=await client.terminalOutput(id,7);assert.equal(output.next_sequence,9);
 await client.terminalInput(id,'echo hi\r');await client.resizeTerminal(id,30,100);await client.closeTerminal(id);
 assert.deepEqual(requests.map(value=>new URL(value.url).pathname),[
  '/v1/sessions/session-one/terminals','/v1/sessions/session-one/terminals',`/v1/terminals/${id}/output`,`/v1/terminals/${id}/input`,`/v1/terminals/${id}/resize`,`/v1/terminals/${id}/close`
 ]);
 assert.ok(requests.every(value=>value.options.headers.Authorization==='Bearer synthetic-client-token-32-bytes-long'));
 assert.equal(requests[2].url.endsWith('?after=7'),true);assert.deepEqual(JSON.parse(requests[4].options.body),{rows:30,columns:100});
 await assert.rejects(client.terminalOutput(id,-1),/invalid/i);await assert.rejects(client.terminalInput(id,'\0'),/invalid/i);assert.equal(requests.length,6);
});
test('session skill client posts only exact revision, ids and workspace authority',async()=>{
 const requests=[],client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>skillState(['manual'],1)};});
 const result=await client.replaceSessionSkills('session',['manual'],skillState());assert.equal(result.revision,1);assert.deepEqual(JSON.parse(requests[0].options.body),{ids:['manual'],expected_revision:0,expected_workspace_id:skillWorkspace,expected_workspace_authority_id:skillAuthority});assert.equal(requests[0].options.method,'POST');assert.equal(requests[0].url,'http://127.0.0.1:8765/v1/sessions/session/skills');
 await assert.rejects(client.replaceSessionSkills('session',['manual','manual'],skillState()),/distinct/);await assert.rejects(client.replaceSessionSkills('session',[],skillState(['manual'],1,false)),/idle/);assert.equal(requests.length,1);assert.throws(()=>validateSessionSkills({...skillState(),manual_ids:['foreign']},'session'),/provenance/);
});
test('session skills accept POSIX scope only with numeric device and inode',()=>{
 const state={...skillState(['manual'],1),workspace_id:'posix-local-file-v1:16777232:83812'};
 assert.deepEqual(validateSessionSkills(state,'session'),state);
 for(const workspace_id of ['posix-local-file-v1:1:2:3','posix-local-file-v1:0:../3','posix-local-file-v1:2:'])
  assert.throws(()=>validateSessionSkills({...state,workspace_id},'session'),/scope/);
});
test('catalogue-only runtimes never request session skills or authorize attachment',async()=>{
 const posted=[],scope={session:'session',generation:1,enabled:true,readOnly:true};
 const posix={...skillCatalogue,workspace_id:"posix-local-file-v1:16777232:83812"};
 const controller=new SkillViewController({skills:async()=>posix},m=>posted.push(m),()=>({...scope}));
 await controller.read();
 assert.equal(posted[0].readOnly,true);assert.equal(posted[0].selection,undefined);
 assert.deepEqual(posted[0].catalogue,posix);
 controller.client.skills=async()=>({...posix,workspace_id:"posix-local-file-v1:1:../2"});
 await assert.rejects(controller.read(),/catalogue/);
 await assert.rejects(controller.change({session:'session',ids:['manual'],revision:0}),/Refresh/);
});
test('skill controller publishes acknowledged manual attachment and removal without model prompts',async()=>{
 let state=skillState();const commands=[],posted=[];const client={skills:async()=>skillCatalogue,sessionSkills:async()=>state,replaceSessionSkills:async(session,ids,previous)=>{commands.push({session,ids,previous});state=skillState(ids,previous.revision+1);return state;}};
 const controller=new SkillViewController(client,m=>posted.push(m),()=>({session:'session',generation:1,enabled:true}));await controller.read();await controller.change({session:'session',revision:0,ids:['manual']});await controller.change({session:'session',revision:1,ids:[]});assert.deepEqual(commands.map(c=>c.ids),[['manual'],[]]);assert.equal(posted.at(-1).selection.revision,2);assert.deepEqual(posted.at(-1).selection.ids,[]);assert.ok(posted.every(m=>m.type==='skills'));
 await assert.rejects(controller.change({session:'session',revision:1,ids:['manual']}),/Refresh/);await assert.rejects(controller.change({session:'session',revision:2,ids:['unknown']}),/catalogue/);assert.equal(commands.length,2);
});
test('skill reads discard responses from a previous conversation generation',async()=>{
 let release,scope={session:'session',generation:1,enabled:true};const posted=[];const controller=new SkillViewController({sessionSkills:()=>new Promise(yes=>release=yes),skills:async()=>skillCatalogue},m=>posted.push(m),()=>scope);
 const pending=controller.read();scope={session:'other',generation:2,enabled:true};controller.invalidate();release(skillState());await pending;assert.equal(controller.record,undefined);assert.ok(!posted.some(m=>m.type==='skills'));
});
test('skill acknowledgements cannot publish into a newly selected conversation',async()=>{
 let release,scope={session:'session',generation:1,enabled:true};const posted=[];const controller=new SkillViewController({sessionSkills:async()=>skillState(),skills:async()=>skillCatalogue,replaceSessionSkills:()=>new Promise(yes=>release=yes)},m=>posted.push(m),()=>scope);await controller.read();const pending=controller.change({session:'session',revision:0,ids:['manual']});scope={session:'other',generation:2,enabled:true};controller.invalidate();release(skillState(['manual'],1));await pending;assert.equal(controller.record,undefined);assert.equal(posted.filter(m=>m.type==='skills').length,1);
});
test('malformed catalogue metadata cannot enter a skill chooser, while source conflicts allow only clearing',async()=>{
 const invalid=new SkillViewController({sessionSkills:async()=>skillState(),skills:async()=>({...skillCatalogue,skills:[{...skillCatalogue.skills[0],body:'Untrusted injected guide'}]})},()=>{},()=>({session:'session',generation:1,enabled:true}));await assert.rejects(invalid.read(),/catalogue entry/);assert.equal(invalid.record,undefined);
 const posted=[];let changed=0;const conflict=Object.assign(new Error('Ambiguous current skill sources'),{status:409});const client={sessionSkills:async()=>skillState(['manual'],1),skills:async()=>{throw conflict;},replaceSessionSkills:async()=>{changed++;return skillState([],2);}};const controller=new SkillViewController(client,m=>posted.push(m),()=>({session:'session',generation:1,enabled:true}));await controller.read();assert.equal(posted.at(-1).catalogueError,conflict.message);await assert.rejects(controller.change({session:'session',revision:1,ids:['manual']}),/catalogue/);await controller.change({session:'session',revision:1,ids:[]});assert.equal(changed,1);assert.deepEqual(posted.at(-1).selection.ids,[]);
});
test('provider enrollment accepts only matching approved OpenAI wire and endpoint pairs',()=>{
  const {providerEnrollmentWire}=require('../client'),base={provider:'openai',revision:1,endpoint:'https://api.openai.com/v1/chat/completions'};
  assert.equal(providerEnrollmentWire(base),'chat-completions');assert.equal(providerEnrollmentWire({...base,wire:'responses',endpoint:'https://api.openai.com/v1/responses'}),'responses');
  for(const changed of [{wire:'responses'},{endpoint:'https://api.openai.com/v1/responses'},{wire:'unknown'},{endpoint:'https://unapproved.invalid/v1/responses',wire:'responses'},{revision:-1}])assert.throws(()=>providerEnrollmentWire({...base,...changed}),/policy/);
});
const token = 'native-client-contract-token-32-bytes';
// Synthetic native SSE frames: parser/ownership/cursor behavior only.
// No native runtime, provider or agent execution is supplied by these fixtures.
const streamRoot=(changed={})=>({id:'root',session_id:'session',state:'completed',parent_id:'',node_id:'',graph_root:false,...changed});
const streamEvent=(seq,run_id='root')=>({seq,run_id,kind:'model.text',data:{text:'Synthetic stream 雪'}});
const streamFrame=(type,data,id)=>`${id===undefined?'':'id: '+id+'\n'}event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const streamWire=(events=[],{scope='run',after=0,run=streamRoot(),reason='terminal'}={})=>streamFrame('observation',{run,scope,after})+events.map(e=>streamFrame('committed',e,e.seq)).join('')+streamFrame('end',{reason,after:events.at(-1)?.seq??after});
function streamResponse(text,step=7){const bytes=new TextEncoder().encode(text);return new Response(new ReadableStream({start(controller){for(let i=0;i<bytes.length;i+=step)controller.enqueue(bytes.subarray(i,i+step));controller.close();}}),{headers:{'Content-Type':'text/event-stream'}});}
function subscriptionHarness(peer,callbacks={}){const {EventStreamSubscription}=require('../client'),tasks=[],errors=[],delivered=[],ended=[],client={baseUrl:'http://127.0.0.1:8765',eventStream:peer};let live=true;const subscription=new EventStreamSubscription({current:()=>live,onEvent:e=>delivered.push(e),onEnd:e=>ended.push(e),onError:e=>errors.push(e),schedule:(callback,delay)=>{const item={callback,delay};tasks.push(item);return item;},unschedule:item=>{const at=tasks.indexOf(item);if(at!==-1)tasks.splice(at,1);},...callbacks});return {subscription,client,tasks,errors,delivered,ended,binding:{client,root:'root',session:'session',scope:'run',generation:1,after:0},retire:()=>live=false};}
const subscriptionTick=()=>new Promise(resolve=>setImmediate(resolve));
test('subscription rotates using its delivered cursor without duplicating a matching watch',async()=>{
 const calls=[],h=subscriptionHarness(async(id,options)=>{calls.push({id,options});const seq=options.after+1;await options.onEvent(streamEvent(seq));return {reason:calls.length===1?'reconnect':'terminal',cursor:seq};});h.subscription.watch(h.binding);await subscriptionTick();assert.equal(calls.length,1);assert.equal(h.tasks.length,1);assert.equal(h.tasks[0].delay,0);h.subscription.watch({...h.binding,after:99});assert.equal(calls.length,1);h.tasks.shift().callback();await subscriptionTick();assert.equal(calls.length,2);assert.equal(calls[1].options.after,1);assert.deepEqual(h.delivered.map(e=>e.seq),[1,2]);assert.equal(h.ended.length,1);assert.equal(h.tasks.length,0);h.subscription.dispose();
});
test('subscription replacement aborts stale observation and cannot deliver its event or terminal outcome',async()=>{
 const calls=[],h=subscriptionHarness((id,options)=>new Promise(resolve=>calls.push({id,options,resolve})));h.subscription.watch(h.binding);await subscriptionTick();h.subscription.watch({...h.binding,root:'next',generation:2});await subscriptionTick();assert.equal(calls.length,2);assert.equal(calls[0].options.signal.aborted,true);await assert.rejects(calls[0].options.onEvent(streamEvent(1)),/retired/);calls[0].resolve({reason:'terminal',cursor:0});await subscriptionTick();assert.deepEqual(h.delivered,[]);assert.deepEqual(h.ended,[]);await calls[1].options.onEvent(streamEvent(1,'next'));calls[1].resolve({reason:'terminal',cursor:1});await subscriptionTick();assert.equal(h.delivered.length,1);assert.equal(h.delivered[0].run_id,'next');assert.equal(h.ended.length,1);h.subscription.dispose();
});
test('subscription retirement, origin change and disposal prevent delayed retries',async()=>{
 for(const retire of [h=>h.retire(),h=>h.client.baseUrl='http://127.0.0.1:8766',h=>h.subscription.dispose()]){let calls=0;const h=subscriptionHarness(async()=>{calls++;return {reason:'reconnect',cursor:0};});h.subscription.watch(h.binding);await subscriptionTick();assert.equal(h.tasks.length,1);const task=h.tasks.shift();retire(h);task.callback();await subscriptionTick();assert.equal(calls,1);assert.equal(h.errors.length,0);h.subscription.dispose();}
});
test('action error scope omits provider keys, submitted answers and remote messages',()=>{
 const {actionError}=require('../client');
 for(const type of ['plan-input','plan-resume','graph-input','graph-resume','context-compact','saveProviderKey',
                    'inspect-a2a-task','resubscribe-a2a-task','cancel-a2a-task','follow-up-a2a-task']){
  const result=actionError({type,id:'op',root:'run',request:'question',input_json:'PRIVATE',key:'PRIVATE',message:'PRIVATE'},'Rejected');
  assert.equal(result.action.type,type);assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
 }
 for(const type of ['decide','check-decision']){
  const result=actionError({type,id:'op',decision:'allow',grantResource:true,ticket:'t',key:'PRIVATE'},'Failed');
  assert.deepEqual(result.action,type==='decide'?{type,id:'op'}:{type,id:'op',ticket:'t'});
 }
 assert.deepEqual(actionError({type:'send'},'Failed'),{type:'error',text:'Failed'});
});

test('stream health permits snapshot checks during sustained capacity failures and clears on validated delivery',async()=>{
 for(const recovery of ['observation','event','auth']){
  const states=[],after=[];
  const h=subscriptionHarness(async(id,options)=>{
   after.push(options.after);
   if(after.length===1)await options.onEvent(streamEvent(7));
   if(after.length<=4)throw Object.assign(Error('private'),{status:503});
   if(recovery==='auth')throw Object.assign(Error('private'),{status:401});
   if(recovery==='observation')await options.onObservation({run:streamRoot(),scope:'run',after:7});
   else await options.onEvent(streamEvent(8));
   return {reason:'reconnect',cursor:recovery==='event'?8:7};
  },{onStreamState:(state,pin)=>states.push([state,pin.root])});
  try{
   h.subscription.watch(h.binding);await subscriptionTick();
   for(let i=1;i<=4;i++){
    assert.equal(h.subscription.snapshotFallback,i>=3);
    h.tasks.shift().callback();await subscriptionTick();
   }
   assert.deepEqual(after,[0,7,7,7,7]);
   assert.equal(h.subscription.snapshotFallback,false);
   assert.deepEqual(states.map(([state])=>state),['retrying','polling',recovery==='auth'?'interrupted':'live']);
   assert.ok(states.every(([,root])=>root==='root'));
   assert.equal(h.errors.length,recovery==='auth'?1:0);
  }finally{h.subscription.dispose();}
 }
});

test('subscription backs off repeated stream-busy errors and never retries authentication or malformed acknowledgements',async()=>{
 let calls=0;const busy=subscriptionHarness(async()=>{calls++;const error=Error('Synthetic stream busy');error.status=503;throw error;});busy.subscription.watch(busy.binding);await subscriptionTick();for(const delay of [500,1000,2000,4000,8000,8000]){assert.equal(busy.tasks.length,1);const task=busy.tasks.shift();assert.equal(task.delay,delay);task.callback();await subscriptionTick();}assert.equal(calls,7);assert.equal(busy.tasks.length,1,'A lease may become available later; retries remain rate-limited');assert.equal(busy.errors.length,0);busy.subscription.dispose();assert.equal(busy.tasks.length,0,'Disposal cancels the pending retry');
 for(const response of [{reason:'reauthenticate',cursor:0},{reason:'interrupted',cursor:0},{reason:'terminal',cursor:7},undefined]){const h=subscriptionHarness(async()=>response);h.subscription.watch(h.binding);await subscriptionTick();assert.equal(h.tasks.length,0);assert.equal(h.errors.length,1);assert.equal(h.ended.length,0);h.subscription.dispose();}
});
test('a consumer TypeError stops the subscription without acknowledging or retrying its event',async()=>{
 const h=subscriptionHarness(async(id,options)=>{await options.onEvent(streamEvent(1));return {reason:'reconnect',cursor:1};},{onEvent(){throw new TypeError('Synthetic consumer rejected delivery');}});h.subscription.watch(h.binding);await subscriptionTick();assert.equal(h.subscription.cursor,0);assert.equal(h.tasks.length,0);assert.equal(h.errors.length,1);assert.equal(h.errors[0].eventConsumerFailure,true);h.subscription.dispose();
});
test('subscription refuses invalid bindings before opening or scheduling a connection',()=>{
 let calls=0;const h=subscriptionHarness(async()=>{calls++;});for(const changed of [{root:'invalid/root'},{session:'invalid/session'},{scope:'unknown'},{generation:-1},{after:-1}])assert.throws(()=>h.subscription.watch({...h.binding,...changed}));assert.equal(calls,0);assert.equal(h.tasks.length,0);h.subscription.dispose();h.subscription.watch(h.binding);assert.equal(calls,0);
});
test('committed stream reader handles split UTF-8 and CRLF using one authenticated read-only request',async()=>{
 const observed=[],sent=[],events=[streamEvent(1),streamEvent(2)],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push({url,options});return streamResponse(': keepalive\r\n\r\n'+streamWire(events).replaceAll('\n','\r\n'),1);});
 const result=await client.eventStream('root',{session_id:'session',onEvent:e=>observed.push(e)});assert.deepEqual(observed,events);assert.equal(result.reason,'terminal');assert.equal(result.cursor,2);assert.equal(result.observation.run.id,'root');assert.equal(sent.length,1);assert.equal(sent[0].url,'http://127.0.0.1:8765/v1/runs/root/events/stream?after=0');assert.equal(sent[0].options.method,'GET');assert.equal(sent[0].options.headers.Authorization,'Bearer '+token);assert.equal(sent[0].options.body,undefined);assert.equal(sent[0].options.redirect,'error');
});
const graphStreamRecord=node=>({run:streamRoot({graph_root:true}),spec:{nodes:[{id:node,type:'agent'}]}});
test('graph stream validates owned child conversation before delivering its event',async()=>{
 const sent=[],observed=[],events=[streamEvent(1,'child')],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push({url,options});if(url.endsWith('/children'))return new Response(JSON.stringify([streamRoot({id:'child',parent_id:'root',node_id:'worker'})]),{headers:{'Content-Type':'application/json'}});if(url.endsWith('/root'))return new Response(JSON.stringify(graphStreamRecord('worker')));return streamResponse(streamWire(events,{scope:'graph',run:streamRoot({graph_root:true})}));});
 assert.equal((await client.eventStream('root',{scope:'graph',session_id:'session',onEvent:e=>observed.push(e)})).cursor,1);assert.deepEqual(observed,events);assert.deepEqual(sent.map(s=>new URL(s.url).pathname),['/v1/graph-runs/root/events/stream','/v1/graph-runs/root','/v1/graph-runs/root/children']);assert.ok(sent.every(s=>s.options.method==='GET'&&s.options.body===undefined));
 for(const children of [[],[streamRoot({id:'child',parent_id:'foreign',node_id:'worker'})],[streamRoot({id:'child',parent_id:'root',session_id:'foreign',node_id:'worker'})]]){const delivered=[],invalid=new BackendClient('http://localhost:8765',()=>token,async url=>url.endsWith('/children')?new Response(JSON.stringify(children)):url.endsWith('/root')?new Response(JSON.stringify(graphStreamRecord('worker'))):streamResponse(streamWire(events,{scope:'graph',run:streamRoot({graph_root:true})})));await assert.rejects(invalid.eventStream('root',{scope:'graph',session_id:'session',onEvent:e=>delivered.push(e)}),error=>/Unowned|identity/.test(error.message)&&error.eventCursor===0);assert.deepEqual(delivered,[]);}
});
test('native delegated node IDs keep the tree subscription alive through parent completion',async()=>{
 const events=[streamEvent(1,'child'),{...streamEvent(2),kind:'run.completed',data:{}}],observed=[],ended=[],errors=[];
 const client=new BackendClient('http://localhost:8765',()=>token,async url=>url.endsWith('/children')?new Response(JSON.stringify([{run:streamRoot({id:'child',parent_id:'root',node_id:'d.'+'a'.repeat(32)})}])):streamResponse(streamWire(events,{scope:'tree'})));
 const subscription=new EventStreamSubscription({current:()=>true,onEvent:event=>observed.push(event),onEnd:value=>ended.push(value),onError:error=>errors.push(error)});
 try{subscription.watch({client,root:'root',session:'session',scope:'tree',generation:0,after:0});await subscriptionTick();assert.deepEqual(errors,[]);assert.deepEqual(observed,events);assert.equal(ended.length,1);assert.equal(ended[0].reason,'terminal');assert.equal(ended[0].cursor,2);}finally{subscription.dispose();}
});

test('dotted graph node labels retain their declared parent and session ownership',async()=>{
 const observed=[],events=[streamEvent(1,'child')],client=new BackendClient('http://localhost:8765',()=>token,async url=>url.endsWith('/children')?new Response(JSON.stringify([streamRoot({id:'child',parent_id:'root',node_id:'build.docs'})])):url.endsWith('/root')?new Response(JSON.stringify(graphStreamRecord('build.docs'))):streamResponse(streamWire(events,{scope:'graph',run:streamRoot({graph_root:true})})));
 const result=await client.eventStream('root',{scope:'graph',session_id:'session',onEvent:event=>observed.push(event)});assert.deepEqual(observed,events);assert.equal(result.reason,'terminal');assert.equal(result.cursor,1);
});

test('node metadata validation preserves route identity and ownership rejection',async()=>{
 const node='d.'+'a'.repeat(32),invalid=[...['bad/node','bad\\node','bad node','bad\0node','a'.repeat(129),'d.'+'a'.repeat(63),null,7].map(node_id=>({node_id})),{id:'child.bad'},{session_id:'foreign'},{parent_id:'foreign'},{graph_root:true}];
 for(const changed of invalid){const observed=[],child=streamRoot({id:'child',parent_id:'root',node_id:node,...changed}),client=new BackendClient('http://localhost:8765',()=>token,async url=>url.endsWith('/children')?new Response(JSON.stringify([{run:child}])):streamResponse(streamWire([streamEvent(1,'child')],{scope:'tree'})));await assert.rejects(client.eventStream('root',{scope:'tree',session_id:'session',onEvent:event=>observed.push(event)}),error=>error.eventCursor===0);assert.deepEqual(observed,[]);}
});

test('stream rejects changed root/session/scope and events without an initial observation',async()=>{
 for(const source of [streamWire([streamEvent(1)],{run:streamRoot({id:'foreign'})}),streamWire([streamEvent(1)],{run:streamRoot({session_id:'foreign'})}),streamWire([streamEvent(1)],{scope:'tree'}),streamFrame('committed',streamEvent(1),1)]){const events=[],client=new BackendClient('http://localhost:8765',()=>token,async()=>streamResponse(source));await assert.rejects(client.eventStream('root',{session_id:'session',onEvent:e=>events.push(e)}),error=>/identity|observation/.test(error.message)&&error.eventCursor===0);assert.deepEqual(events,[]);}
});
test('stream cursor advances only after delivery and rejects duplicate IDs and conflicting end cursors',async()=>{
 const initial=streamFrame('observation',{run:streamRoot(),scope:'run',after:0});
 for(const [source,cursor,count]of [[initial+streamFrame('committed',streamEvent(1),'01'),0,0],[initial+streamFrame('committed',streamEvent(1),2),0,0],[streamWire([streamEvent(1),streamEvent(1)]),1,1],[initial+streamFrame('committed',streamEvent(1),1)+streamFrame('end',{reason:'terminal',after:4}),1,1]]){let delivered=0;const client=new BackendClient('http://localhost:8765',()=>token,async()=>streamResponse(source));await assert.rejects(client.eventStream('root',{session_id:'session',onEvent:()=>delivered++}),error=>/cursor/.test(error.message)&&error.eventCursor===cursor);assert.equal(delivered,count);}
});
test('stream validates admission values and an abort during token lookup cannot send a request',async()=>{
 let fetched=0,tokens=0;const client=new BackendClient('http://localhost:8765',()=>{tokens++;return token;},async()=>{fetched++;throw Error('No request permitted');});
 for(const changed of [{after:-1},{after:1.5},{after:Number.MAX_SAFE_INTEGER+1},{scope:'unknown'},{session_id:'foreign/session'}])await assert.rejects(client.eventStream('root',{session_id:'session',onEvent(){},...changed}));assert.equal(tokens,0);assert.equal(fetched,0);
 let release;const lookup=new Promise(yes=>release=yes),abort=new AbortController(),pendingClient=new BackendClient('http://localhost:8765',()=>lookup,async()=>{fetched++;throw Error('Retired connection must not fetch');}),pending=pendingClient.eventStream('root',{session_id:'session',signal:abort.signal,onEvent(){}});abort.abort();release(token);await assert.rejects(pending,{name:'AbortError'});assert.equal(fetched,0);
});
test('stream detach preserves delivered cursor and a rejected callback never acknowledges its event',async()=>{
 const abort=new AbortController(),sent=[],source=streamWire([streamEvent(1),streamEvent(2)]),client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push({url,options});return streamResponse(source);});let delivered=0;
 await assert.rejects(client.eventStream('root',{session_id:'session',signal:abort.signal,onEvent(){delivered++;abort.abort();}}),error=>error.name==='AbortError'&&error.eventCursor===1);assert.equal(delivered,1);assert.equal(sent.length,1);assert.equal(sent[0].options.method,'GET');
 await assert.rejects(client.eventStream('root',{session_id:'session',onEvent(){throw Error('Consumer rejected delivery');}}),error=>error.message==='Consumer rejected delivery'&&error.eventCursor===0);assert.equal(sent.length,2);
});
test('EOF, malformed JSON and unsupported frames retain the last accepted cursor',async()=>{
 const initial=streamFrame('observation',{run:streamRoot(),scope:'run',after:0}),committed=streamFrame('committed',streamEvent(1),1);
 for(const tail of ['', 'event: committed\ndata: {\n\n','event: unknown\ndata: {}\n\n','event: end\nevent: end\ndata: {}\n\n','event: committed\ndata: {']){const events=[],client=new BackendClient('http://localhost:8765',()=>token,async()=>streamResponse(initial+committed+tail));await assert.rejects(client.eventStream('root',{session_id:'session',onEvent:e=>events.push(e)}),error=>error.eventCursor===1&&(!tail.endsWith('\n\n')?error.eventTransportUnavailable===true:!error.eventTransportUnavailable));assert.equal(events.length,1);}
});

test('actual reader and subscription reconnect clean EOF at the accepted cursor without replaying commands or events',async()=>{
 const {EventStreamSubscription}=require('../client'),requests=[],events=[],errors=[],tasks=[],ended=[];
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{requests.push({url,options});const after=Number(new URL(url).searchParams.get('after'));return streamResponse(requests.length===1?streamFrame('observation',{run:streamRoot({state:'running'}),scope:'run',after})+streamFrame('committed',streamEvent(7),7):streamWire([streamEvent(8)],{after}));});
 const subscription=new EventStreamSubscription({current:()=>true,onEvent:event=>events.push(event),onEnd:value=>ended.push(value),onError:error=>errors.push(error),schedule:(callback,delay)=>{tasks.push({callback,delay});return callback;},unschedule:()=>{}});
 try{subscription.watch({client,root:'root',session:'session',scope:'run',generation:1,after:0});await subscriptionTick();assert.equal(subscription.cursor,7);assert.equal(tasks.length,1);assert.equal(tasks[0].delay,500);tasks.shift().callback();await subscriptionTick();assert.deepEqual(requests.map(value=>new URL(value.url).searchParams.get('after')),['0','7']);assert.deepEqual(events.map(event=>event.seq),[7,8]);assert.equal(ended[0].cursor,8);assert.equal(errors.length,0);assert.equal(tasks.length,0);assert.ok(requests.every(value=>value.options.method==='GET'&&new URL(value.url).pathname==='/v1/runs/root/events/stream'));
 }finally{subscription.dispose();}
});

test('clean EOF retry stops after its bounded attempts while preserving the acknowledged cursor',async()=>{
 const {EventStreamSubscription}=require('../client'),requests=[],tasks=[],errors=[];const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{requests.push({url,options});return streamResponse(streamFrame('observation',{run:streamRoot({state:'paused'}),scope:'run',after:7}));});
 const subscription=new EventStreamSubscription({current:()=>true,onEvent:()=>{throw Error('No new event permitted');},onError:error=>errors.push(error),schedule:(callback,delay)=>{tasks.push({callback,delay});return callback;},unschedule:()=>{}});
 try{subscription.watch({client,root:'root',session:'session',scope:'run',generation:1,after:7});await subscriptionTick();const delays=[];while(tasks.length){const task=tasks.shift();delays.push(task.delay);task.callback();await subscriptionTick();}assert.deepEqual(delays,[500,1000,2000]);assert.equal(requests.length,4);assert.equal(errors.length,1);assert.equal(errors[0].eventCursor,7);assert.equal(subscription.cursor,7);assert.equal(subscription.finished,true);assert.ok(requests.every(value=>value.options.method==='GET'&&value.url.endsWith('/events/stream?after=7')));
 }finally{subscription.dispose();}
});

test('truncated SSE frames reconnect at the accepted cursor, including a split UTF-8 character',async()=>{
 const {EventStreamSubscription}=require('../client'),encoder=new TextEncoder();
 const complete=encoder.encode(streamFrame('committed',streamEvent(8),8)),snow=encoder.encode('雪');
 const snowStart=Buffer.from(complete).indexOf(Buffer.from(snow));assert.ok(snowStart>0);
 for(const partial of [complete.subarray(0,12),complete.subarray(0,complete.length-1),complete.subarray(0,snowStart+1),complete.subarray(0,snowStart+2)]){
  const requests=[],events=[],errors=[],tasks=[],ended=[];
  const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
   requests.push({url,options});const after=Number(new URL(url).searchParams.get('after'));
   if(requests.length>1)return streamResponse(streamWire([streamEvent(8)],{after}));
   return new Response(new ReadableStream({start(controller){controller.enqueue(encoder.encode(streamFrame('observation',{run:streamRoot({state:'running'}),scope:'run',after})+streamFrame('committed',streamEvent(7),7)));controller.enqueue(partial);controller.close();}}),{headers:{'Content-Type':'text/event-stream'}});
  });
  const subscription=new EventStreamSubscription({current:()=>true,onEvent:event=>events.push(event),onEnd:value=>ended.push(value),onError:error=>errors.push(error),schedule:(callback,delay)=>{tasks.push({callback,delay});return callback;},unschedule:()=>{}});
  try{
   subscription.watch({client,root:'root',session:'session',scope:'run',generation:1,after:0});await subscriptionTick();
   assert.equal(subscription.cursor,7);assert.equal(tasks.length,1,'Incomplete transport bytes must not permanently stop observation');assert.equal(tasks[0].delay,500);
   tasks.shift().callback();await subscriptionTick();assert.deepEqual(requests.map(value=>new URL(value.url).searchParams.get('after')),['0','7']);
   assert.deepEqual(events.map(event=>event.seq),[7,8]);assert.equal(ended[0].cursor,8);assert.equal(errors.length,0);assert.equal(tasks.length,0);
   assert.ok(requests.every(value=>value.options.method==='GET'&&new URL(value.url).pathname==='/v1/runs/root/events/stream'));
  }finally{subscription.dispose();}
 }
});

test('invalid UTF-8 bytes remain a protocol failure rather than a reconnectable truncation',async()=>{
 const {EventStreamSubscription}=require('../client'),events=[],errors=[],tasks=[];
 const client=new BackendClient('http://localhost:8765',()=>token,async()=>new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(streamFrame('observation',{run:streamRoot(),scope:'run',after:0})+streamFrame('committed',streamEvent(7),7)));controller.enqueue(new Uint8Array([0xc3,0x28]));controller.close();}}),{headers:{'Content-Type':'text/event-stream'}}));
 const subscription=new EventStreamSubscription({current:()=>true,onEvent:event=>events.push(event),onError:error=>errors.push(error),schedule:(callback,delay)=>{tasks.push({callback,delay});return callback;},unschedule:()=>{}});
 try{subscription.watch({client,root:'root',session:'session',scope:'run',generation:1,after:0});await subscriptionTick();assert.deepEqual(events.map(event=>event.seq),[7]);assert.equal(subscription.cursor,7);assert.equal(subscription.finished,true);assert.equal(errors.length,1);assert.equal(errors[0].eventTransportUnavailable,undefined);assert.equal(tasks.length,0);}finally{subscription.dispose();}
});
test('resume uses the accepted scoped cursor and HTTP rejection does not trigger a fallback or command',async()=>{
 const sent=[],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push({url,options});return streamResponse(streamWire([streamEvent(8)],{scope:'tree',after:7,reason:'reconnect'}));});const result=await client.eventStream('root',{session_id:'session',scope:'tree',after:7,onEvent(){}});assert.equal(result.reason,'reconnect');assert.equal(result.cursor,8);assert.equal(sent[0].url,'http://127.0.0.1:8765/v1/runs/root/tree-events/stream?after=7');
 let rejectedCalls=0;const rejected=new BackendClient('http://localhost:8765',()=>token,async()=>{rejectedCalls++;return new Response(JSON.stringify({detail:'Stream busy'}),{status:503,headers:{'Content-Type':'application/json'}});});await assert.rejects(rejected.eventStream('root',{session_id:'session',onEvent(){throw Error('No event permitted');}}),error=>error.status===503);assert.equal(rejectedCalls,1);
});
test('workspace skill inspection uses the native read-only catalogue without inventing activation',async()=>{
 const catalogue={workspace_id:'synthetic-workspace',authority_id:'a'.repeat(32),skills:[{id:'disabled',model_invocable:false}]},sent=[];
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push({url,options});return {ok:true,json:async()=>catalogue};});
 assert.deepEqual(await client.skills(),catalogue);assert.equal(sent.length,1);assert.equal(sent[0].url,'http://127.0.0.1:8765/v1/workspace/skills');assert.equal(sent[0].options.method,'GET');assert.equal(sent[0].options.body,undefined);
});
test('owned-child client keeps parent scope and validates the committed tree cursor',async()=>{
 const sent=[],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push({url,options});return {ok:true,json:async()=>[]};});
 await client.ownedChildren('parent');await client.ownedChildHistory('parent','opaque/child');await client.treeEvents('parent',12);await client.delegation();
 assert.deepEqual(sent.map(value=>value.url),['/v1/runs/parent/children','/v1/runs/parent/children/opaque%2Fchild/history','/v1/runs/parent/tree-events?after=12','/v1/agent/delegation'].map(path=>'http://127.0.0.1:8765'+path));
 assert.ok(sent.every(value=>value.options.method==='GET'&&value.options.headers.Authorization==='Bearer '+token));for(const cursor of [-1,1.5,NaN,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>client.treeEvents('parent',cursor));assert.equal(sent.length,4);
});
test('owned observation covers concurrent admission and paged events without inventing aggregate usage',async()=>{
 const {observeOwnedRun}=require('../client'),run={id:'parent',session_id:'session',parent_id:'',graph_root:false,state:'completed'},child={run:{id:'leaf',parent_id:'parent',session_id:'session',state:'completed',graph_root:false},kind:'delegated_leaf',batch_id:'batch',task_id:'inspect',preset_id:'workspace.inspect',preset_revision:1},calls=[];
 const history=[{role:'assistant',data:{content:'Synthetic observed leaf fixture',usage:{prompt_tokens:4,completion_tokens:2}}}];
 const client={treeEvents:async(id,after)=>{calls.push(['events',after]);return Array.from({length:after===0?256:2},(_,index)=>({seq:after+index+1,run_id:index%2?'leaf':'parent',kind:'model.usage',data:{prompt_tokens:4}}));},ownedChildren:async()=>{calls.push(['children']);return [child];},ownedChildHistory:async(parent,id)=>{calls.push(['history',parent,id]);return history;},operations:async()=>[]};
 const result=await observeOwnedRun(client,run,'session',0);assert.deepEqual(calls.slice(0,3),[['events',0],['events',256],['children']]);assert.equal(result.cursor,258);assert.equal(result.caughtUp,true);assert.deepEqual(result.histories.leaf,history);assert.equal(result.usage,undefined);assert.equal(history[0].data.usage.total_tokens,undefined);
 const bounded=await observeOwnedRun({...client,treeEvents:async(id,after)=>Array.from({length:256},(_,index)=>({seq:after+index+1,run_id:'parent',kind:'model.text',data:{text:'synthetic'}}))},run,'session',0);assert.equal(bounded.cursor,4096);assert.equal(bounded.caughtUp,false,'A full bounded page cannot be mistaken for a caught-up terminal cursor');
});
test('owned observation rejects foreign children and events before requesting private child history',async()=>{
 const {observeOwnedRun}=require('../client'),run={id:'parent',session_id:'session'},child={run:{id:'leaf',parent_id:'parent',session_id:'session'},kind:'delegated_leaf',batch_id:'batch',task_id:'inspect',preset_id:'workspace.inspect',preset_revision:1};let histories=0;
 const base={treeEvents:async()=>[],ownedChildren:async()=>[child],ownedChildHistory:async()=>{histories++;return [];},operations:async()=>[]};
 await assert.rejects(observeOwnedRun({...base,ownedChildren:async()=>[{...child,run:{...child.run,session_id:'foreign'}}]},run,'session',0),/identity/);
 await assert.rejects(observeOwnedRun({...base,treeEvents:async()=>[{seq:1,run_id:'foreign',kind:'model.text'}]},run,'session',0),/Unowned/);assert.equal(histories,0);
});
test('agent and graph requests preserve the observed profile binding without silently acquiring a newer revision',async()=>{
 const sent=[],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{sent.push(JSON.parse(options.body));return {ok:true,json:async()=>({})};});
 const binding={provider_profile_id:'openai-account',expected_provider_revision:7};await client.run('session','Task','same-model',binding);await client.graphRun('session','review',2,'Review','same-model',binding);assert.equal(sent[0].provider_profile_id,'openai-account');assert.equal(sent[0].expected_provider_revision,7);assert.equal(sent[1].expected_provider_revision,7);assert.throws(()=>client.run('session','Task','same-model',{provider_profile_id:'openai-account'}));assert.equal(sent.length,2);
 await client.graphRun('session','review',2,'Model-free',undefined,{provider_profile_id:'',expected_provider_revision:0});assert.equal(sent[2].provider_profile_id,'');
});
test('agent file attachments carry only workspace-relative names and the current native authority',async()=>{
 const workspace={configured:true,root:'D:\\TestProj',workspace_id:'windows-local-file-v1:1:testproj',authority_id:'b'.repeat(32)},requests=[];
 const membership={workspace_id:workspace.workspace_id,revision:9,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root}]};
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>url.endsWith('/v1/workspace')?workspace:url.endsWith('/v1/workspace/membership')?membership:{id:'attached-run'}};});
 const files=[{path:'src/app.cpp',folder_id:workspace.workspace_id,name:'app.cpp'}];const result=await client.run('session','Inspect this file','model',{provider_profile_id:'profile-a',expected_provider_revision:5},undefined,files,membership.revision);
 assert.deepEqual(result,{id:'attached-run'});assert.deepEqual(requests.map(value=>new URL(value.url).pathname),['/v1/workspace','/v1/workspace/membership','/v1/runs']);assert.deepEqual(JSON.parse(requests[2].options.body),{session_id:'session',prompt:'Inspect this file',files,expected_workspace_id:workspace.workspace_id,expected_workspace_authority_id:workspace.authority_id,expected_workspace_revision:membership.revision,model_id:'model',provider_profile_id:'profile-a',expected_provider_revision:5});
 await assert.rejects(client.run('session','Bad attachment','model',undefined,undefined,[{path:'../outside'}]),/workspace-relative|invalid/i);
});
test('graph file attachments carry workspace identity and observed membership revision',async()=>{
 const workspace={configured:true,root:'D:\\TestProj',workspace_id:'windows-local-file-v1:1:testproj',authority_id:'c'.repeat(32)},membership={workspace_id:workspace.workspace_id,revision:12,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root}]},requests=[];
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>url.endsWith('/v1/workspace')?workspace:url.endsWith('/v1/workspace/membership')?membership:{id:'graph-run'}};});const files=[{path:'src/app.cpp',folder_id:workspace.workspace_id,name:'app.cpp'}];
 assert.deepEqual(await client.graphRun('session','review',3,'Inspect attached source','model',{provider_profile_id:'profile-a',expected_provider_revision:8},files,membership.revision),{id:'graph-run'});assert.deepEqual(requests.map(value=>new URL(value.url).pathname),['/v1/workspace','/v1/workspace/membership','/v1/graph-runs']);assert.deepEqual(JSON.parse(requests[2].options.body),{session_id:'session',graph_id:'review',graph_revision:3,prompt:'Inspect attached source',files,expected_workspace_id:workspace.workspace_id,expected_workspace_authority_id:workspace.authority_id,expected_workspace_revision:12,model_id:'model',provider_profile_id:'profile-a',expected_provider_revision:8});
 await assert.rejects(client.graphRun('session','review',3,'Stale attachment','model',undefined,files,11),/membership changed/i);
});
const profileState=()=>({revision:1,active:'openai',profiles:[{id:'openai',route_id:'openai.responses',provider:'openai',model:'fixture-model',revision:1}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]});
test('model list retry binds the active saved revision without taking over a Settings draft',async()=>{
 const {ProviderProfileController}=require('../client'),calls=[],posted=[];
 const controller=new ProviderProfileController({providerProfiles:async()=>profileState(),
  discoverProfileModels:async(...args)=>{calls.push(args);return {models:[{id:'fixture-model'}]};}
 },m=>posted.push(m));
 const lookup={id:'openai',route:'openai.responses',revision:1};
 let restored=0;
 const retry=fields=>controller.retrySavedList({...lookup,...fields},()=>restored++);
 try{
  await controller.refresh();
  await retry({revision:0});await retry({id:'other'});await retry({route:'anthropic.messages'});
  assert.equal(calls.length,0);
  await retry({key:'IGNORED'});
  assert.deepEqual(calls,[['openai','openai.responses',undefined,1]]);
  assert.equal(restored,1);
  await controller.discover('UNSAVED',lookup.id,lookup.route);
  await retry({});
  assert.equal(controller.draft.key,'UNSAVED');
  assert.equal(calls.length,2);
  assert.doesNotMatch(JSON.stringify(posted),/UNSAVED|IGNORED/);
 }finally{controller.dispose();}
});
test('client accepts only an advertised GenerateContent route and carries its native wire through profile admission',async()=>{
 const {ProviderProfileController,providerEnrollmentWire}=require('../client'),state=profileState();state.active='fixture-gemini';state.profiles.push({id:state.active,route_id:'fixture.custom-gemini',provider:'gemini',model:'fixture-gemini-model',revision:1});state.routes.push({id:'fixture.custom-gemini',provider:'gemini',wire:'gemini-generate-content',discovery:true});
 const requests=[],posted=[],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>state};}),controller=new ProviderProfileController(client,message=>posted.push(message));
 try{await controller.refresh();assert.deepEqual(controller.state,state);assert.equal(controller.wire('fixture-gemini'),'gemini-generate-content');assert.deepEqual(await controller.admission(),{provider_profile_id:'fixture-gemini',expected_provider_revision:1});assert.equal(requests.length,1);assert.equal(requests[0].url,'http://127.0.0.1:8765/v1/provider/profiles');assert.equal(requests[0].options.headers.Authorization,'Bearer '+token);assert.equal(posted[0].routes.length,3);assert.equal(profileState().routes.some(route=>route.wire==='gemini-generate-content'),false,'Client must not add an unavailable default route');
 assert.throws(()=>providerEnrollmentWire({provider:'gemini',wire:'gemini-generate-content',revision:1,endpoint:'https://generativelanguage.googleapis.com/v1beta'}),/policy/,'Legacy OpenAI enrollment must not acquire a new provider policy');
 for(const bad of [value=>{value.routes[2].wire='gemini_generate_content';},value=>{value.routes[2].api_key='synthetic-private-key';},value=>{value.profiles[1].provider='google';}]){const changed=structuredClone(state);bad(changed);const rejected=new BackendClient('http://localhost:8765',()=>token,async()=>({ok:true,json:async()=>changed}));await assert.rejects(rejected.providerProfiles());}
 }finally{controller.dispose();}
});
test('native provider profile client preserves route, key omission, activation and revision at its authenticated origin',async()=>{
 const requests=[];const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{requests.push({url,options,body:options.body?JSON.parse(options.body):undefined});return {ok:true,json:async()=>url.endsWith('/models')?{models:[{id:'fixture-model'}]}:profileState()};});
 await client.providerProfiles();await client.discoverProfileModels('openai','openai.responses',undefined,1);await client.saveProviderProfile('claude','anthropic.messages','fixture-claude','synthetic-claude-key',1,true);await client.selectProviderProfile('openai',2);
 assert.deepEqual(requests.map(request=>request.url),['/v1/provider/profiles','/v1/provider/profiles/models','/v1/provider/profiles','/v1/provider/profiles/select'].map(path=>'http://127.0.0.1:8765'+path));
 assert.deepEqual(requests[1].body,{id:'openai',route_id:'openai.responses',expected_revision:1});assert.deepEqual(requests[2].body,{id:'claude',route_id:'anthropic.messages',model:'fixture-claude',api_key:'synthetic-claude-key',expected_revision:1,activate:true});assert.deepEqual(requests[3].body,{id:'openai',expected_revision:2});
 assert.ok(requests.every(request=>request.options.headers.Authorization==='Bearer '+token&&request.options.redirect==='error'));assert.ok(!requests.some(request=>request.url.includes('synthetic-claude-key')));
});

test('advertised Gemini Settings discovery keeps full model resources and publishes a profile only after footer selection',async()=>{
 // Host/API fixtures verify the thin adapter. The native backend owns encrypted
 // credential storage; this fixture does not claim encryption or live inference.
 const {ProviderProfileController}=require('../client'),key='synthetic-gemini-settings-key',model='models/fixture-gemini',alternate='models/fixture-gemini-next',requests=[],posted=[];
 let state=profileState();state.routes.push({id:'gemini.generate-content',provider:'gemini',wire:'gemini-generate-content',discovery:true});
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  const body=options.body?JSON.parse(options.body):undefined;requests.push({url,options,body});
  if(url.endsWith('/profiles/models'))return {ok:true,json:async()=>({models:[{id:model},{id:alternate}]})};
  if(body){assert.equal(body.route_id,'gemini.generate-content');assert.ok([model,alternate].includes(body.model));assert.equal(body.expected_revision,state.revision);state={...state,revision:state.revision+1,active:body.id,profiles:[state.profiles[0],{id:body.id,route_id:body.route_id,provider:'gemini',model:body.model,revision:state.revision+1}]};}
  return {ok:true,json:async()=>structuredClone(state)};
 }),controller=new ProviderProfileController(client,value=>posted.push(value));
 try{
  await controller.refresh();await controller.discover(key,'','gemini.generate-content');
  assert.equal(requests.length,2,'Discovery cannot save or activate a draft profile');assert.equal(controller.state.active,'openai');
  const discovery=requests[1];assert.equal(discovery.url,'http://127.0.0.1:8765/v1/provider/profiles/models');assert.match(discovery.body.id,/^gemini-[0-9a-f-]{36}$/);assert.deepEqual(discovery.body,{id:discovery.body.id,route_id:'gemini.generate-content',api_key:key,expected_revision:1});
  assert.deepEqual(posted.findLast(value=>value.type==='model-list').models,[{id:model},{id:alternate}]);assert.equal(controller.draft.key,key);assert.ok(Number.isFinite(controller.draft.expires));assert.ok(!JSON.stringify(posted).includes(key),'The renderer receives model metadata without the private draft key');
  await assert.rejects(controller.save('fixture-gemini'),/returned model/);assert.equal(requests.length,2,'A shortened or invented alias cannot replace the discovered resource');
  await controller.save(model);assert.equal(requests[2].options.method,'GET');assert.equal(requests[2].url,'http://127.0.0.1:8765/v1/provider/profiles');assert.equal(requests[2].body,undefined);const saved=requests[3];assert.deepEqual(saved.body,{id:discovery.body.id,route_id:'gemini.generate-content',model,api_key:key,expected_revision:1,activate:true});assert.equal(controller.draft.key,undefined);assert.equal(controller.draft.expires,Infinity);
  assert.equal(controller.state.profiles[1].model,model);assert.deepEqual(await controller.admission(),{provider_profile_id:discovery.body.id,expected_provider_revision:2});assert.equal(controller.wire(discovery.body.id),'gemini-generate-content');assert.deepEqual(posted.findLast(value=>value.type==='model-list'),{type:'model-list',models:[{id:model},{id:alternate}],model});assert.deepEqual(posted.findLast(value=>value.type==='provider-wire'),{type:'provider-wire',wire:'gemini-generate-content'});
  await controller.save(alternate);assert.equal(requests.length,6);assert.equal(requests[4].options.method,'GET');assert.equal(requests[4].url,'http://127.0.0.1:8765/v1/provider/profiles');assert.equal(requests[4].body,undefined);assert.deepEqual(requests[5].body,{id:discovery.body.id,route_id:'gemini.generate-content',model:alternate,expected_revision:2,activate:true});assert.equal(controller.state.profiles[1].model,alternate);assert.equal(controller.state.profiles[0].model,'fixture-model');
  assert.ok(requests.every(request=>request.options.headers.Authorization==='Bearer '+token&&request.options.redirect==='error'));assert.ok(!requests.some(request=>request.url.includes(key)));assert.ok(!JSON.stringify(posted).includes(key));assert.ok(!JSON.stringify(controller.state).includes(key));
 }finally{controller.dispose();}
});

test('Gemini Settings cannot discover through absent, disabled or foreign advertised routes',async()=>{
 const {ProviderProfileController}=require('../client'),key='synthetic-unavailable-gemini-key';
 for(const variant of ['absent','disabled','foreign']){
  const state=profileState(),requests=[],posted=[];let profile='';
  if(variant!=='absent')state.routes.push({id:'gemini.generate-content',provider:'gemini',wire:'gemini-generate-content',discovery:variant!=='disabled'});
  if(variant==='foreign'){profile='saved-gemini';state.profiles.push({id:profile,route_id:'gemini.generate-content',provider:'gemini',model:'models/fixture-gemini',revision:1});}
  const client=new BackendClient('http://localhost:8765',()=>token,async(url)=>{requests.push(url);return {ok:true,json:async()=>structuredClone(state)};}),controller=new ProviderProfileController(client,value=>posted.push(value));
  try{await assert.rejects(controller.discover(key,profile,variant==='foreign'?'openai.responses':'gemini.generate-content'),/available route/);assert.deepEqual(requests,['http://127.0.0.1:8765/v1/provider/profiles']);assert.equal(controller.draft,undefined);assert.ok(!posted.some(value=>value.type==='model-list'));assert.ok(!JSON.stringify(posted).includes(key));}
  finally{controller.dispose();}
 }
});
test('profile metadata rejects secret references, duplicate identities and inconsistent backend route families',async()=>{
 const variants=[state=>{state.credential_id='private';},state=>{state.profiles[0].api_key='private';},state=>{state.profiles.push({...state.profiles[0]});},state=>{state.routes[0].provider='anthropic';},state=>{state.active='unknown';},state=>{state.revision=0;},state=>{state.routes[0].wire='unrecognized';},state=>{state.profiles[0].model='sk-private';},state=>{state.profiles[0].revision=2;}];
 for(const modify of variants){const state=profileState();modify(state);const client=new BackendClient('http://localhost:8765',()=>token,async()=>({ok:true,json:async()=>state}));await assert.rejects(client.providerProfiles());}
 const state=profileState();state.profiles[0].model='';const client=new BackendClient('http://localhost:8765',()=>token,async()=>({ok:true,json:async()=>state}));assert.equal((await client.providerProfiles()).profiles[0].model,'','Trusted key-only migration metadata must remain repairable');
});
test('invalid profile mutations never leave the client and discovery rejects key reflection',async()=>{
 let sent=0;const client=new BackendClient('http://localhost:8765',()=>token,async()=>{sent++;return {ok:true,json:async()=>({models:[{id:'prefix-fixture-private-key'}]})};});
 await assert.rejects(client.selectProviderProfile('../profile?',1));await assert.rejects(client.selectProviderProfile('openai',Number.MAX_SAFE_INTEGER+1));await assert.rejects(client.saveProviderProfile('openai','openai.responses','fixture-model','key with space',0));await assert.rejects(client.saveProviderProfile('openai','openai.responses','fixture-private-key','fixture-private-key',0));assert.equal(sent,0);
 await assert.rejects(client.discoverProfileModels('openai','openai.responses','fixture-private-key',0));assert.equal(sent,1);
});
test('graph access adapter preserves backend identity, revision and raw human JSON',async()=>{
 const requests=[];const client=new BackendClient('http://127.0.0.1:8765',()=>token,async(url,options)=>{requests.push({url,body:options.body?JSON.parse(options.body):undefined});return {ok:true,json:async()=>({})};});
 await client.graphRun('session','workflow',3,'Task');await client.graphInput('root','answer.step','{"answer":1,"answer":2}',7);await client.graphChildHistory('root','child/opaque');
 assert.deepEqual(requests[0].body,{session_id:'session',graph_id:'workflow',graph_revision:3,prompt:'Task'});assert.deepEqual(requests[1].body,{input_json:'{"answer":1,"answer":2}',expected_checkpoint_revision:7});assert.ok(requests[2].url.endsWith('/v1/graph-runs/root/children/child%2Fopaque/history'));
});

test('session discovery, URL encoding, error handling and origin boundaries', async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== `Bearer ${token}`) { res.statusCode = 401; res.end('{"detail":"Authentication required"}'); return; }
    if (req.url === '/v1/sessions') res.end(JSON.stringify([{ id: 'session-1', title: '<script>untrusted</script>' }]));
    else if (req.url === '/v1/runs/run%2F1/events?after=12') res.end(JSON.stringify([{ seq: 13, kind: 'run.completed' }]));
    else { res.statusCode = 409; res.end(JSON.stringify({ detail: 'Session already active' })); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const client = new BackendClient(`http://127.0.0.1:${server.address().port}`, () => token);
    assert.equal((await client.sessions())[0].title, '<script>untrusted</script>');
    assert.equal((await client.events('run/1', 12))[0].seq, 13);
    await assert.rejects(client.cancel('active'), /Session already active/);
    assert.throws(() => new BackendClient('https://remote.example'), /loopback/);
    assert.throws(() => new BackendClient('http://user:password@localhost'), /loopback/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('origin-scoped authentication and native request bodies', async () => {
  let current = token;
  const requests = [];
  const client = new BackendClient('http://localhost:8765', async () => current, async (url,options) => {
    requests.push({url,options});return {ok:true,json:async()=>url.endsWith('/cancel')?{id:'run',cancellation_requested:true}:{state:'queued'}};
  });
  await client.run('session','Real prompt');
  assert.equal(requests[0].url,'http://127.0.0.1:8765/v1/runs');
  assert.equal(requests[0].options.headers.Authorization,`Bearer ${token}`);
  assert.deepEqual(JSON.parse(requests[0].options.body),{session_id:'session',prompt:'Real prompt'});
  current = 'rotated-native-client-token-32-bytes';
  await client.cancel('run');
  assert.equal(requests[1].options.headers.Authorization,`Bearer ${current}`);
  assert.equal(requests[1].options.body,'{}');
  assert.equal(requests[1].options.redirect,'error');
  current = 'invalid';
  await assert.rejects(client.sessions(),/authentication token/);
  assert.equal(requests.length,2,'Invalid token must not leave the extension host');
  for (const url of ['http://localhost/path','http://localhost?query=1','http://localhost/#fragment','http://[::1]:8765']) {
    assert.throws(()=>new BackendClient(url,()=>token),/origin/);
  }
});

test('Local/Nexus connection catalog validates metadata and uses revision-checked public writes',async()=>{
 const {validateConnectionProfiles}=require('../client'),requests=[];let state={revision:1,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true}]};
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  const body=options.body?JSON.parse(options.body):undefined;requests.push({url,options,body});
  if(!body)return{ok:true,json:async()=>structuredClone(state)};
  assert.equal(body.expected_revision,state.revision);assert.ok(!Object.hasOwn(body,'access_token'));
  const old=new Map(state.profiles.map(value=>[value.id,value]));state={revision:state.revision+1,active_id:state.active_id,profiles:body.profiles.map(value=>value.id==='local'?{...old.get('local'),name:value.name}:{...value,revision:old.get(value.id)?.revision||state.revision+1,status:'not_connected',command_routing:false,authenticated:false})};
  return{ok:true,json:async()=>structuredClone(state)};
 });
 assert.deepEqual(await client.connectionProfiles(),state);
 const saved=await client.saveConnectionProfile('engineering','CantorAI Nexus','https://nexus.example.com/xmind');assert.equal(saved.revision,2);assert.equal(saved.active_id,'local');assert.equal(saved.profiles[1].status,'not_connected');
 assert.deepEqual(requests.map(value=>[new URL(value.url).pathname,value.options.method]),[['/v1/connections','GET'],['/v1/connections','GET'],['/v1/connections','POST']]);assert.deepEqual(requests[2].body,{profiles:[{id:'local',name:'Local',kind:'local',origin:''},{id:'engineering',name:'CantorAI Nexus',kind:'nexus',origin:'https://nexus.example.com/xmind'}],expected_revision:1});
 const removed=await client.removeConnectionProfile('engineering');assert.equal(removed.profiles.length,1);assert.equal(removed.revision,3);
 assert.throws(()=>validateConnectionProfiles({...state,profiles:[...state.profiles,{id:'not-ready',name:'Not ready',kind:'nexus',origin:'https://nexus.example.com',revision:1,status:'connected',command_routing:true,authenticated:true}]}),/Nexus connection state/);
 await assert.rejects(client.saveConnectionProfile('bad','Bad','http://nexus.example.com'),/HTTPS server URL/);await assert.rejects(client.removeConnectionProfile('local'),/cannot be removed/);
});


test('graph stream validates pinned invocation ancestry before delivering a deep child event',async()=>{
 const leafSpec={nodes:[{id:'worker',type:'agent'}]},root={run:streamRoot({graph_root:true}),spec:{nodes:[{id:'call',type:'graph',graph_id:'child-flow',graph_revision:1,graph_spec:leafSpec}]}},child=streamRoot({id:'graph-child',parent_id:'root',node_id:'call',graph_root:true}),nested={run:child,graph_id:'child-flow',graph_revision:1,spec:leafSpec},leaf=streamRoot({id:'leaf',parent_id:'graph-child',node_id:'worker'}),events=[streamEvent(1,'leaf')],observed=[];
 const client=new BackendClient('http://localhost:8765',()=>token,async url=>{const path=new URL(url).pathname;if(path.endsWith('/events/stream'))return streamResponse(streamWire(events,{scope:'graph',run:streamRoot({graph_root:true})}));return new Response(JSON.stringify(path.endsWith('/root/children')?[child]:path.endsWith('/graph-child/children')?[leaf]:path.endsWith('/root')?root:nested));});
 const result=await client.eventStream('root',{scope:'graph',session_id:'session',onEvent:event=>observed.push(event)});assert.deepEqual(observed,events);assert.equal(result.cursor,1);
});

test('nested graph input keeps owner identity both revisions and raw JSON on its versioned route',async()=>{
 const calls=[],client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({})};});await client.graphTreeInput('root','child','answer','{"x":1,"x":2}',4,99);assert.equal(new URL(calls[0].url).pathname,'/v1/graph-runs/root/invocations/child/human/answer');assert.deepEqual(JSON.parse(calls[0].options.body),{input_json:'{"x":1,"x":2}',expected_checkpoint_revision:4,expected_owner_checkpoint_revision:99});
});
function capturedAdmissionFixture({supported=true,failRun=false,mismatch=false}={}){
 const identity={connection_id:'local',profile_revision:1,server_id:'local-'+'a'.repeat(64),backend_generation:'fixture-generation',protocol_version:1,kind:'local'},handle='1'.repeat(32),requests=[];
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-captured-client-token-32-bytes',async(url,options)=>{
  const path=new URL(url).pathname,input=options.body?JSON.parse(options.body):undefined;requests.push({path,method:options.method,input});let data,status=200;
  if(path==='/v1/health')data=supported?{status:'ok',local_connection_admission:1}:{status:'ok'};
  else if(path==='/v1/connections')data={revision:1,active_id:'local',profiles:[{id:'local',name:'Local',kind:'local',origin:'',revision:1,status:'connected',command_routing:true,authenticated:true}]};
  else if(path==='/v1/connection-bindings')data={binding_id:handle,identity};
  else if(path.endsWith('/sessions')&&path.includes(handle))data={binding:identity,session:{id:input.id,title:input.title,parent_id:''}};
  else if(path.endsWith('/runs')&&path.includes(handle)){if(failRun){status=409;data={detail:'Captured connection profile revision changed'};}else data={binding:mismatch?{...identity,server_id:'local-'+'b'.repeat(64)}:identity,run:{id:input.id,session_id:input.session_id,state:'queued',parent_id:'',node_id:'',graph_root:false}};}
  else if(path==='/v1/connection-bindings/'+handle&&options.method==='DELETE')data={closed:true};
  else if(path==='/v1/sessions')data={id:'legacy-session',title:input.title};
  else throw new Error('Unexpected fixture route '+path);
  return {ok:status<400,status,json:async()=>structuredClone(data)};
 });return {client,requests,identity,handle};
}
test('captured Local admission is lazy, preserves full prompt options and carries workspace guard fields',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();await client.health();assert.deepEqual(requests.map(r=>r.path),['/v1/health']);
 client.bindWorkspace({prepare:async()=>({origin:client.baseUrl,fields:{expected_workspace_id:'fixture-workspace',expected_workspace_authority_id:'a'.repeat(32),expected_workspace_revision:9}}),assert:()=>{}});
 const session=await client.createSession('Captured conversation');assert.match(session.id,/^[a-f0-9]{32}$/);assert.equal(session.title,'Captured conversation');
 client.workspace=async()=>({configured:true,workspace_id:'fixture-workspace',authority_id:'a'.repeat(32)});client.workspaceMembership=async()=>({revision:9});
 const files=[{path:'input.txt',folder_id:'primary',name:'input.txt',description:'Observed attachment',mention:'@input'}];const run=await client.run(session.id,'Observed prompt','selected-model',{provider_profile_id:'selected-provider',expected_provider_revision:7},'queued-input',files,9);assert.match(run.id,/^[a-f0-9]{32}$/);
 const sent=requests.find(r=>r.path==='/v1/connection-bindings/'+handle+'/runs').input;assert.equal(sent.session_id,session.id);assert.equal(sent.model_id,'selected-model');assert.equal(sent.provider_profile_id,'selected-provider');assert.equal(sent.expected_provider_revision,7);assert.equal(sent.inbox_id,'queued-input');assert.equal(sent.expected_workspace_revision,9);assert.equal(sent.expected_workspace_authority_id,'a'.repeat(32));assert.deepEqual(sent.files,files);assert.equal(requests.filter(r=>r.path==='/v1/connection-bindings').length,1);assert.equal(requests.some(r=>r.path==='/v1/runs'),false);
 await Promise.all([client.closeConnection(),client.closeConnection()]);assert.equal(requests.filter(r=>r.method==='DELETE').length,1);assert.equal(identity.connection_id,'local');
});
test('stale or mismatched captured admission never retries through a new or legacy context',async()=>{
 for(const settings of [{failRun:true},{mismatch:true}]){
  const {client,requests}=capturedAdmissionFixture(settings);await client.health();let failure;try{await client.run('session','Observed prompt');}catch(error){failure=error;}assert(failure);assert.match(failure.admissionId,/^[a-f0-9]{32}$/);assert.equal(failure.connectionBinding.connection_id,'local');
  assert.equal(requests.filter(r=>r.path==='/v1/connection-bindings').length,1);assert.equal(requests.filter(r=>r.path.endsWith('/runs')).length,1);assert.equal(requests.some(r=>r.path==='/v1/runs'),false);await client.closeConnection();const before=requests.length;await assert.rejects(client.run('session','Must reconnect'),/closed/);assert.equal(requests.length,before);
 }
});
test('malformed new session receipts never become a selection or trigger a second POST',async()=>{
 for(const value of [null,[],[{id:'old'}],{}, {id:'a/b'}, {id:'old',title:'Other'}, {id:'old',parent_id:'parent'}]){
  let calls=0;
  const client=new BackendClient('http://127.0.0.1:12345',()=>token,async(url,init)=>{
   assert.equal(init.method,'POST');++calls;
   return {ok:true,status:200,json:async()=>value};
  });
  await assert.rejects(client.createSession('New'),/Check the conversation list/);
  assert.equal(calls,1);
 }
});

test('older Local backend health keeps the existing session path without a binding request',async()=>{
 const {client,requests}=capturedAdmissionFixture({supported:false});await client.health();assert.deepEqual(await client.createSession('Existing Local flow'),{id:'legacy-session',title:'Existing Local flow'});assert.deepEqual(requests.map(r=>r.path),['/v1/health','/v1/sessions']);
});

test('captured operations require explicit scope and reject mismatched receipts without legacy retry',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const baseFetch=client.fetch;let mismatch=false,missing=false;
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>missing?{local_connection_admission:1}:{local_connection_admission:1,local_connection_operations:1}};
 if(path.includes('/operations')){requests.push({path,method:options.method,input:options.body?JSON.parse(options.body):undefined});const operation={id:'operation',run_id:mismatch?'foreign':'run',arguments_json:'{"x": 1}',state:options.body?'ready':'awaiting_approval'};return {ok:true,status:200,json:async()=>path.endsWith('/operations')?{binding:identity,session_id:'session',run_id:'run',operations:[operation]}:{binding:identity,operation}};}return baseFetch(url,options);};
 await client.health();assert.equal((await client.operations('run','session')).length,1);assert.equal((await client.operation('operation',{session_id:'session',run_id:'run'})).arguments_json,'{"x": 1}');assert.equal((await client.decide('operation','allow',{session_id:'session',run_id:'run'})).state,'ready');
 const decision=requests.find(r=>r.path.endsWith('/decision'));assert.equal(decision.path,'/v1/connection-bindings/'+handle+'/sessions/session/runs/run/operations/operation/decision');assert.deepEqual(decision.input,{decision:'allow'});
 const before=requests.length;await assert.rejects(client.operation('operation'),/identity/i);assert.equal(requests.length,before);
 mismatch=true;await assert.rejects(client.operations('run','session'),/another run/);await assert.rejects(client.decide('operation','deny',{session_id:'session',run_id:'run'}),/another run/);assert.equal(requests.some(r=>r.path==='/v1/operations/operation/decision'),false);
 missing=true;await assert.rejects(client.health(),/protocol changed/);await client.closeConnection();await assert.rejects(client.operations('run','session'),/closed/);
});

test('captured run inspection and cancellation retain the original binding and never retry',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const baseFetch=client.fetch;let mismatch=false,failCancel=false;
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path.endsWith('/runs/run')||path.endsWith('/runs/run/cancel')){requests.push({path,method:options.method,input:options.body?JSON.parse(options.body):undefined});const cancel=path.endsWith('/cancel');return {ok:!(cancel&&failCancel),status:cancel&&failCancel?409:200,json:async()=>cancel?(failCancel?{detail:'Captured run cancellation refused'}:{cancel_requested:true}):{binding:mismatch?{...identity,backend_generation:'foreign'}:identity,run:{id:'run',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false}}};}return baseFetch(url,options);};
 await client.health();assert.equal((await client.status('run')).id,'run');assert.deepEqual(await client.cancel('run'),{cancel_requested:true});const path='/v1/connection-bindings/'+handle+'/runs/run';assert(requests.some(r=>r.path===path));assert(requests.some(r=>r.path===path+'/cancel'&&r.method==='POST'&&Object.keys(r.input).length===0));
 mismatch=true;await assert.rejects(client.status('run'),/another connection/);failCancel=true;await assert.rejects(client.cancel('run'),/refused/);assert(!requests.some(r=>r.path==='/v1/runs/run'||r.path==='/v1/runs/run/cancel'));await client.closeConnection();const before=requests.length;await assert.rejects(client.status('run'),/closed/);assert.equal(requests.length,before);
});

test('captured history pages retain connection and session identity without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const baseFetch=client.fetch;let wrongSession=false,wrongBinding=false,unsupported=false;
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_history:1}};
 if(path.endsWith('/sessions/session/messages')){const input=JSON.parse(options.body);requests.push({path,method:options.method,input});return {ok:true,status:200,json:async()=>({binding:wrongBinding?{...identity,server_id:'local-'+'b'.repeat(64)}:identity,session_id:wrongSession?'foreign':'session',messages:[{id:'msg_1',seq:1,role:'user',data:{content:'Exact history'}}],has_more:false,next_before:null})};}return baseFetch(url,options);};
 await client.health();assert.deepEqual(await client.historyPage('session',2),{messages:[{id:'msg_1',seq:1,role:'user',data:{content:'Exact history'}}],has_more:false,next_before:null});await client.historyPage('session',2,'msg_9');assert.deepEqual(requests.filter(r=>r.path.endsWith('/messages')).map(r=>r.input),[{before_sequence:0,count:2},{before_sequence:9,count:2}]);assert(requests.some(r=>r.path==='/v1/connection-bindings/'+handle+'/sessions/session/messages'));
 wrongSession=true;await assert.rejects(client.historyPage('session'),/another connection or conversation/);wrongSession=false;wrongBinding=true;await assert.rejects(client.historyPage('session'),/another connection or conversation/);assert(!requests.some(r=>r.path==='/v1/sessions/session/messages'));
 const count=requests.length;await assert.rejects(client.historyPage('session',2,'msg_9007199254740992'),/cursor/);assert.equal(requests.length,count);unsupported=true;await assert.rejects(client.health(),/history protocol changed/);await client.closeConnection();await assert.rejects(client.historyPage('session'),/closed/);
});

test('captured graph and owned child histories retain parent session and binding without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const baseFetch=client.fetch;let mismatch='',unsupported=false;
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_child_history:1}};
 if(path.endsWith('/children/child/history')){requests.push({path,method:options.method,body:JSON.parse(options.body)});return {ok:true,status:200,json:async()=>({binding:mismatch==='binding'?{...identity,server_id:'local-'+'b'.repeat(64)}:identity,session_id:mismatch==='session'?'foreign':'session',parent_id:mismatch==='parent'?'foreign':'parent',child_id:mismatch==='child'?'foreign':'child',messages:[{id:'msg_1',seq:1,role:'user',data:{content:'Child only'}}]})};}return baseFetch(url,options);};
 await client.health();for(const method of ['ownedChildHistory','graphChildHistory']){assert.equal((await client[method]('parent','child','session'))[0].data.content,'Child only');for(const wrong of ['binding','session','parent','child']){mismatch=wrong;await assert.rejects(client[method]('parent','child','session'),/another connection or owner/);}mismatch='';}
 const expected='/v1/connection-bindings/'+handle+'/sessions/session/runs/parent/children/child/history';assert(requests.filter(r=>r.path.endsWith('/children/child/history')).every(r=>r.path===expected&&r.method==='POST'&&Object.keys(r.body).length===0));unsupported=true;await assert.rejects(client.health(),/child history protocol changed/);await client.closeConnection();const before=requests.length;await assert.rejects(client.ownedChildHistory('parent','child','session'),/closed/);assert.equal(requests.length,before);
});

test('graph admission uses captured native graph service and refuses receipt or protocol drift',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,unsupported=false;
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_graph_admission:1}};
 if(path.endsWith('/graph-runs')){const input=JSON.parse(options.body);requests.push({path,method:options.method,input});return {ok:true,status:202,json:async()=>({binding:identity,run:{id:input.id,session_id:input.session_id,state:'queued',parent_id:'',node_id:'',graph_root:!wrong}})};}return original(url,options);};
 await client.health();const run=await client.graphRun('session','fixture-graph',7,'Graph objective','selected-model',{provider_profile_id:'selected-provider',expected_provider_revision:3});assert.equal(run.graph_root,true);const request=requests.findLast(r=>r.path.endsWith('/graph-runs'));assert.equal(request.path,'/v1/connection-bindings/'+handle+'/graph-runs');assert.equal(request.input.graph_id,'fixture-graph');assert.equal(request.input.graph_revision,7);assert.equal(request.input.provider_profile_id,'selected-provider');assert.equal(request.input.expected_provider_revision,3);
 wrong=true;await assert.rejects(client.graphRun('session','fixture-graph',7,'Graph objective'),/not its admitted root/);assert(!requests.some(r=>r.path==='/v1/graph-runs'));unsupported=true;await assert.rejects(client.health(),/graph admission protocol changed/);await client.closeConnection();await assert.rejects(client.graphRun('session','fixture-graph',7,'Graph objective'),/closed/);
});

test('captured graph catalog and detail reads retain connection and root identity without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrongBinding=false,wrongRun=false,unsupported=false;
 const graph={run:{id:'root',session_id:'session',state:'paused',parent_id:'',node_id:'',graph_root:true},graph_id:'fixture',graph_revision:1,checkpoint_revision:2,spec:{nodes:[]},checkpoint:{nodes:[]},input:null,context:{enabled:false,resumable:false,remaining_active_ms:null}},graphs=[{id:'fixture',revision:1,node_count:0,executable:true}];
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_graph_read:1}};if(path.endsWith('/graphs')||path.endsWith('/graph-runs/root')){requests.push({path,method:options.method});return {ok:true,status:200,json:async()=>({binding:wrongBinding?{...identity,backend_generation:'foreign'}:identity,...(path.endsWith('/graphs')?{graphs}:{graph:wrongRun?{...graph,run:{...graph.run,id:'foreign'}}:graph})})};}return original(url,options);};
 await client.health();assert.deepEqual(await client.graphs(),{graphs});assert.deepEqual(await client.graph('root'),graph);assert(requests.some(r=>r.path==='/v1/connection-bindings/'+handle+'/graphs'&&r.method==='GET'));wrongBinding=true;await assert.rejects(client.graphs(),/another connection/);await assert.rejects(client.graph('root'),/another connection/);wrongBinding=false;wrongRun=true;await assert.rejects(client.graph('root'),/another run/);assert(!requests.some(r=>r.path==='/v1/graphs'||r.path==='/v1/graph-runs/root'));unsupported=true;await assert.rejects(client.health(),/graph read protocol changed/);await client.closeConnection();await assert.rejects(client.graphs(),/closed/);
});

test('captured graph input tree-input and resume preserve guards and refuse control drift without retry',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,refuse=false,unsupported=false;const root={id:'root',session_id:'session',state:'paused',parent_id:'',node_id:'',graph_root:true};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_graph_control:1}};if(path.includes('/graph-runs/root/')){const input=JSON.parse(options.body);requests.push({path,input});return {ok:!refuse,status:refuse?409:200,json:async()=>refuse?{detail:'Observed checkpoint changed'}:{binding:wrong?{...identity,backend_generation:'foreign'}:identity,...(path.endsWith('/resume')?{run:root}:{graph:{run:root,checkpoint_revision:2}})}};}return original(url,options);};
 await client.health();const raw='{"answer":1, "answer":2}';await client.graphInput('root','answer',raw,1);await client.graphTreeInput('root','owner','answer',raw,2,3);await client.resumeGraph('root',4);assert.equal(requests.find(r=>r.path.endsWith('/human/answer')).input.input_json,raw);assert(requests.some(r=>r.input?.expected_owner_checkpoint_revision===3));assert(requests.filter(r=>r.path.includes('/graph-runs/root/')).every(r=>r.path.startsWith('/v1/connection-bindings/'+handle+'/')));
 wrong=true;await assert.rejects(client.graphInput('root','answer',raw,1),/another connection/);wrong=false;refuse=true;const before=requests.length;await assert.rejects(client.resumeGraph('root',4),/checkpoint changed/);assert.equal(requests.length,before+1);unsupported=true;await assert.rejects(client.health(),/graph control protocol changed/);await client.closeConnection();await assert.rejects(client.graphInput('root','answer',raw,1),/closed/);
});

test('captured graph children retain binding session and immediate owner without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let bad='',unsupported=false;const child={id:'child',session_id:'session',state:'paused',parent_id:'root',node_id:'invoke',graph_root:true};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_graph_children:1}};if(path.endsWith('/graph-runs/root/children')){requests.push({path,method:options.method});return {ok:true,status:200,json:async()=>({binding:bad==='binding'?{...identity,backend_generation:'foreign'}:identity,root_id:bad==='root'?'other':'root',session_id:'session',children:bad==='duplicate'?[child,child]:[{...child,...(bad==='parent'?{parent_id:'other'}:bad==='session'?{session_id:'foreign'}:{})}]})};}return original(url,options);};
 await client.health();assert.deepEqual(await client.graphChildren('root'),[child]);assert(requests.some(r=>r.path==='/v1/connection-bindings/'+handle+'/graph-runs/root/children'&&r.method==='GET'));for(const value of ['binding','root','parent','session','duplicate']){bad=value;await assert.rejects(client.graphChildren('root'));}assert(!requests.some(r=>r.path==='/v1/graph-runs/root/children'));unsupported=true;await assert.rejects(client.health(),/graph children protocol changed/);await client.closeConnection();const before=requests.length;await assert.rejects(client.graphChildren('root'),/closed/);assert.equal(requests.length,before);
});

test('captured run graph and tree streams pin observation identity and never retry legacy routes',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,unsupported=false,refuse=false;client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>unsupported?{local_connection_admission:1}:{local_connection_admission:1,local_connection_tree_stream:1,local_connection_run_stream:1}};if(path.endsWith('/stream')){requests.push({path,after:new URL(url).searchParams.get('after')});if(refuse)return new Response(JSON.stringify({detail:'Original stream refused'}),{status:409});const scope=path.includes('/graph-events/')?'graph':path.includes('/tree-events/')?'tree':'run';return streamResponse(streamFrame('observation',{run:streamRoot({graph_root:scope==='graph'}),scope,after:4,binding:wrong?{...identity,backend_generation:'foreign'}:identity})+streamFrame('end',{reason:'terminal',after:4}));}return original(url,options);};
 await client.health();for(const scope of ['run','graph','tree']){const result=await client.eventStream('root',{session_id:'session',scope,after:4,onEvent:()=>assert.fail('No committed event expected')});assert.equal(result.reason,'terminal');assert.equal(result.cursor,4);}assert(requests.filter(r=>r.path.endsWith('/stream')).every(r=>r.path.startsWith('/v1/connection-bindings/'+handle+'/sessions/session/runs/root/')&&r.after==='4'));wrong=true;await assert.rejects(client.eventStream('root',{session_id:'session',scope:'graph',after:4,onEvent:()=>{}}),/another connection/);wrong=false;refuse=true;const before=requests.length;await assert.rejects(client.eventStream('root',{session_id:'session',scope:'tree',after:4,onEvent:()=>{}}),/Original stream refused/);assert.equal(requests.length,before+1);unsupported=true;await assert.rejects(client.health(),/run stream protocol changed/);await client.closeConnection();await assert.rejects(client.eventStream('root',{session_id:'session',scope:'graph',onEvent:()=>{}}),/closed/);
});

test('captured model catalog retains identity default and uniqueness without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let invalid='',downgrade=false;client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_models:1}};if(path.endsWith('/models')){requests.push({path,method:options.method});return {ok:true,status:200,json:async()=>({binding:invalid==='binding'?{...identity,server_id:'foreign'}:identity,default_model:invalid==='default'?'other':'fixture',models:invalid==='duplicate'?[{id:'fixture'},{id:'fixture'}]:[{id:invalid==='entry'?'':'fixture'}]})};}return original(url,options);};await client.health();assert.deepEqual(await client.models(),{default_model:'fixture',models:[{id:'fixture'}]});assert(requests.some(r=>r.path==='/v1/connection-bindings/'+handle+'/models'));for(const value of ['binding','default','duplicate','entry']){invalid=value;await assert.rejects(client.models());}assert(!requests.some(r=>r.path==='/v1/models'));downgrade=true;await assert.rejects(client.health(),/model catalog protocol changed/);await client.closeConnection();const count=requests.length;await assert.rejects(client.models(),/closed/);assert.equal(requests.length,count);
});

test('captured session model read and selection keep binding and revision without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,downgrade=false,refuse=false;let state={session_id:'session',revision:0,editable:true,selected:null};client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_model_selection:1}};if(path.endsWith('/model')){requests.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'Stale provider'})};if(options.method==='POST'){const body=JSON.parse(options.body);assert.equal(body.expected_revision,state.revision);assert.equal(body.expected_provider_revision,7);state={...state,revision:1,selected:{model_id:body.model_id,provider_profile_id:body.provider_profile_id,provider_route_id:'openai.chat'}};}return {ok:true,status:200,json:async()=>({binding:wrong?{...identity,backend_generation:'foreign'}:identity,model:state})};}return original(url,options);};await client.health();const observed=await client.sessionModel('session');const selected=await client.replaceSessionModel('session','fixture',{provider_profile_id:'openai',expected_provider_revision:7},observed);assert.equal(selected.selected.model_id,'fixture');assert(requests.filter(r=>r.path.endsWith('/model')).every(r=>r.path==='/v1/connection-bindings/'+handle+'/sessions/session/model'));wrong=true;await assert.rejects(client.sessionModel('session'),/another connection/);wrong=false;refuse=true;const count=requests.length;await assert.rejects(client.replaceSessionModel('session','other',{provider_profile_id:'openai',expected_provider_revision:7},selected),/Stale provider/);assert.equal(requests.length,count+1);downgrade=true;await assert.rejects(client.health(),/model selection protocol changed/);await client.closeConnection();await assert.rejects(client.sessionModel('session'),/closed/);assert(!requests.some(r=>r.path==='/v1/sessions/session/model'));
});

test('captured commands pin catalog and invocation binding without legacy replay',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,downgrade=false,refuse=false;const workspace={workspace_id:'workspace',authority_id:'a'.repeat(32)};client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_commands:1}};if(path.endsWith('/commands')){requests.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'Command admission refused'})};return {ok:true,status:200,json:async()=>options.method==='POST'?{binding:wrong?{...identity,backend_generation:'foreign'}:identity,run:streamRoot()}:{binding:wrong?{...identity,backend_generation:'foreign'}:identity,commands:[],...workspace}};}return original(url,options);};await client.health();assert.deepEqual(await client.commands(),{commands:[],...workspace});const run=await client.command('session','review','literal $2','',undefined,workspace);assert.equal(run.session_id,'session');assert(requests.some(r=>r.path==='/v1/connection-bindings/'+handle+'/sessions/session/commands'&&r.body.arguments==='literal $2'));wrong=true;await assert.rejects(client.commands(),/another connection/);await assert.rejects(client.command('session','review','',null,undefined,workspace),/another connection/);wrong=false;refuse=true;const count=requests.length;await assert.rejects(client.command('session','review','',null,undefined,workspace),/Command admission refused/);assert.equal(requests.length,count+1);downgrade=true;await assert.rejects(client.health(),/command protocol changed/);await client.closeConnection();await assert.rejects(client.commands(),/closed/);assert(!requests.some(r=>r.path==='/v1/workspace/commands'||r.path==='/v1/sessions/session/commands'));
});

test('captured workspace metadata and membership retain binding without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,downgrade=false;const workspace={configured:true,root:'C:/fixture',workspace_id:'windows-local-file-v1:fixture',authority_id:'a'.repeat(32)},membership={workspace_id:workspace.workspace_id,revision:1,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root}]};client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_workspace:1}};if(path.endsWith('/workspace')||path.endsWith('/workspace/membership')){requests.push({path});return {ok:true,status:200,json:async()=>({binding:wrong?{...identity,backend_generation:'foreign'}:identity,...(path.endsWith('/membership')?{membership}:{workspace})})};}return original(url,options);};await client.health();assert.deepEqual(await client.workspace(),workspace);const observed=await client.workspaceMembership(workspace);assert.equal(observed.workspace_id,workspace.workspace_id);assert.equal(observed.folders[0].root,workspace.root);assert(requests.some(r=>r.path==='/v1/connection-bindings/'+handle+'/workspace/membership'));wrong=true;await assert.rejects(client.workspace(),/another connection/);await assert.rejects(client.workspaceMembership(workspace),/another connection/);downgrade=true;await assert.rejects(client.health(),/workspace protocol changed/);await client.closeConnection();await assert.rejects(client.workspace(),/closed/);assert(!requests.some(r=>r.path==='/v1/workspace'||r.path==='/v1/workspace/membership'));
});

test('captured workspace file reads retain folder revision and binding without legacy retry',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong='',downgrade=false;const workspace={configured:true,root:'C:/fixture',workspace_id:'windows-local-file-v1:fixture',authority_id:'a'.repeat(32)},membership={workspace_id:workspace.workspace_id,revision:3,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root}]};client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_workspace:1,local_connection_workspace_files:1}};if(path.endsWith('/workspace')||path.endsWith('/workspace/membership'))return {ok:true,status:200,json:async()=>({binding:identity,...(path.endsWith('/membership')?{membership}:{workspace})})};if(/\/workspace\/(files|file|find)$/.test(path)){const body=JSON.parse(options.body);requests.push({path,body});assert.equal(body.expected_workspace_revision,3);return {ok:true,status:200,json:async()=>({binding:wrong==='binding'?{...identity,backend_generation:'foreign'}:identity,workspace_id:workspace.workspace_id,folder_id:wrong==='folder'?'foreign':body.folder_id,revision:wrong==='revision'?4:3,path:body.path,...(path.endsWith('/file')?{content:'actual bytes'}:{entries:[],truncated:false,...(path.endsWith('/find')?{limits:[]}: {})})})};}return original(url,options);};await client.health();assert.equal((await client.workspaceFile('note.txt')).content,'actual bytes');await client.workspaceFiles('.');await client.workspaceFind('note');for(const value of ['binding','folder','revision']){wrong=value;await assert.rejects(client.workspaceFile('note.txt'));}assert(requests.filter(value=>/\/workspace\/(files|file|find)$/.test(value.path)).every(value=>value.path.startsWith('/v1/connection-bindings/'+handle+'/workspace/')));assert(!requests.some(value=>/^\/v1\/workspace\/(files|file|find)$/.test(value.path)));downgrade=true;await assert.rejects(client.health(),/workspace file protocol changed/);await client.closeConnection();await assert.rejects(client.workspaceFile('note.txt'),/closed/);
});

test('captured providers retain identity and revision and never retry refused selection',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,downgrade=false,refuse=false;const state={revision:1,active:'openai',profiles:[{id:'openai',route_id:'openai.chat',provider:'openai',model:'fixture',revision:1}],routes:[{id:'openai.chat',provider:'openai',wire:'chat-completions',discovery:true}]};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_providers:1}};if(path.startsWith('/v1/connection-bindings/'+handle+'/providers')){requests.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'stale provider revision'})};return {ok:true,status:200,json:async()=>({binding:wrong?{...identity,backend_generation:'foreign'}:identity,providers:state})};}return original(url,options);};await client.health();assert.deepEqual(await client.providerProfiles(),state);await client.selectProviderProfile('openai',1);assert.deepEqual(requests.at(-1).body,{id:'openai',expected_revision:1});wrong=true;await assert.rejects(client.providerProfiles(),/another connection/);await assert.rejects(client.selectProviderProfile('openai',1),/another connection/);wrong=false;refuse=true;const count=requests.length;await assert.rejects(client.selectProviderProfile('openai',1));assert.equal(requests.length,count+1);assert(!requests.some(r=>r.path.startsWith('/v1/provider/')));downgrade=true;await assert.rejects(client.health(),/provider protocol changed/);await client.closeConnection();const before=requests.length;await assert.rejects(client.providerProfiles(),/closed/);assert.equal(requests.length,before);
});

test('captured provider setup pins save discovery and import without legacy retry',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong=false,downgrade=false,refuse=false;const state=profileState();
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_provider_setup:1}};if(path.startsWith('/v1/connection-bindings/'+handle+'/providers/')){requests.push({path,body:JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'stale setup revision'})};return {ok:true,status:200,json:async()=>({binding:wrong?{...identity,backend_generation:'foreign'}:identity,...(path.endsWith('/models')?{models:[{id:'fixture-model'}]}:{providers:state})})};}return original(url,options);};await client.health();await client.saveProviderProfile('openai','openai.responses','fixture-model',undefined,1);assert.equal(Object.hasOwn(requests.at(-1).body,'api_key'),false);assert.deepEqual(await client.discoverProfileModels('openai','openai.responses',undefined,1),{models:[{id:'fixture-model'}]});await client.importProviderConfiguration('D:/fixture/providers.yaml',1);assert.equal(requests.at(-1).body.path,'D:/fixture/providers.yaml');wrong=true;await assert.rejects(client.saveProviderProfile('openai','openai.responses','fixture-model',undefined,1),/another connection/);wrong=false;refuse=true;const before=requests.length;await assert.rejects(client.discoverProfileModels('openai','openai.responses',undefined,1));assert.equal(requests.length,before+1);assert(!requests.some(r=>r.path.startsWith('/v1/provider/')));downgrade=true;await assert.rejects(client.health(),/provider setup protocol changed/);await client.closeConnection();await assert.rejects(client.importProviderConfiguration('D:/fixture/providers.yaml',1),/closed/);
});

test('captured permission catalog retains session identity and revision without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong='',downgrade=false,refuse=false;const grant={id:'grant_fixture',workspace_id:'fixture-workspace',action:'read_file',resource:'note.txt',policy_binding:'policy',created_unix_ms:123};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_permission_catalog:1}};if(path.startsWith('/v1/connection-bindings/'+handle+'/sessions/session/')){requests.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'stale grant revision'})};return {ok:true,status:200,json:async()=>({binding:wrong==='binding'?{...identity,backend_generation:'foreign'}:identity,session_id:wrong==='session'?'foreign':'session',...(path.endsWith('/permissions')?{requests:[]}:{revision:options.method==='DELETE'?2:1,grants:options.method==='DELETE'?[]:[grant]})})};}return original(url,options);};await client.health();assert.deepEqual(await client.sessionPermissions('session'),{session_id:'session',requests:[]});assert.equal((await client.sessionPermissionGrants('session')).grants[0].id,grant.id);await client.revokeSessionPermissionGrant('session',grant.id,1);assert.equal(requests.at(-1).method,'DELETE');assert.deepEqual(requests.at(-1).body,{expected_revision:1});for(const value of ['binding','session']){wrong=value;await assert.rejects(client.sessionPermissions('session'),/another connection or session/);await assert.rejects(client.sessionPermissionGrants('session'),/another connection or session/);}wrong='';refuse=true;const before=requests.length;await assert.rejects(client.revokeSessionPermissionGrant('session',grant.id,1));assert.equal(requests.length,before+1);assert(!requests.some(r=>r.path.startsWith('/v1/sessions/')));downgrade=true;await assert.rejects(client.health(),/permission catalog protocol changed/);await client.closeConnection();await assert.rejects(client.sessionPermissions('session'),/closed/);
});

test('captured permission replies retain request scope and never retry a refused decision',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture();const original=client.fetch;let wrong='',refuse=false,downgrade=false;client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_permission_reply:1}};if(path.endsWith('/permissions/request/reply')){const body=JSON.parse(options.body);requests.push({path,body});if(refuse)return {ok:false,status:409,json:async()=>({detail:'request already settled'})};return {ok:true,status:200,json:async()=>({binding:wrong==='binding'?{...identity,backend_generation:'foreign'}:identity,session_id:wrong==='session'?'foreign':'session',operation:{id:wrong==='request'?'other':'request',state:body.decision==='allow'?'ready':'denied'}})};}return original(url,options);};await client.health();await client.replySessionPermission('session','request','allow',true);assert.equal(requests.at(-1).path,'/v1/connection-bindings/'+handle+'/sessions/session/permissions/request/reply');assert.deepEqual(requests.at(-1).body,{decision:'allow',grant_resource:true});for(const value of ['binding','session','request']){wrong=value;await assert.rejects(client.replySessionPermission('session','request','deny'),/another connection, session or request/);}wrong='';refuse=true;const before=requests.length;await assert.rejects(client.replySessionPermission('session','request','allow'));assert.equal(requests.length,before+1);assert(!requests.some(r=>r.path.startsWith('/v1/sessions/')));downgrade=true;await assert.rejects(client.health(),/permission reply protocol changed/);await client.closeConnection();await assert.rejects(client.replySessionPermission('session','request','deny'),/closed/);
});

test('captured named-agent catalogue and selection retain binding and refuse compatibility replay',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture(),original=client.fetch;const agent={id:'reader',revision:1,model_id:'fixture',name:'Reader',description:'',mode:'all',hidden:false,default:false,permissions:[]};let state={session_id:'session',revision:0,editable:true,selected:null},wrong='',refuse=false,downgrade=false;
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_agents:1}};if(path.endsWith('/agents')||path.endsWith('/agent')){requests.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'Stale agent profile'})};if(options.method==='POST'){const body=JSON.parse(options.body);assert.equal(body.expected_revision,state.revision);assert.equal(body.agent_revision,body.agent_id?1:0);state={...state,revision:state.revision+1,selected:body.agent_id?agent:null};}const binding=wrong==='binding'?{...identity,backend_generation:'foreign'}:identity;return {ok:true,status:200,json:async()=>path.endsWith('/agents')?{binding,agents:[agent]}:{binding,...state,...(wrong==='session'?{session_id:'foreign'}:{})}};}return original(url,options);};
 await client.health();const catalogue=await client.agentDefinitions(),observed=await client.sessionAgent('session',catalogue),selected=await client.replaceSessionAgent('session',agent,observed,catalogue);assert.equal(selected.selected.id,'reader');assert.equal(selected.revision,1);wrong='binding';await assert.rejects(client.agentDefinitions(),/another connection/);wrong='session';await assert.rejects(client.sessionAgent('session',catalogue),/conversation agent state/);wrong='';refuse=true;const count=requests.length;await assert.rejects(client.replaceSessionAgent('session',undefined,selected,catalogue),/Stale agent profile/);assert.equal(requests.length,count+1);assert(requests.filter(r=>r.path.endsWith('/agents')||r.path.endsWith('/agent')).every(r=>r.path.startsWith('/v1/connection-bindings/'+handle+'/')));assert(!requests.some(r=>r.path==='/v1/agents'||r.path==='/v1/sessions/session/agent'));downgrade=true;await assert.rejects(client.health(),/agent protocol changed/);await client.closeConnection();const closedCount=requests.length;await assert.rejects(client.agentDefinitions(),/closed/);assert.equal(requests.length,closedCount);
});

test('captured named-agent protocol rejects unsupported versions and missing admission before any agent request',async()=>{for(const health of [{local_connection_admission:1,local_connection_agents:0},{local_connection_admission:1,local_connection_agents:2},{local_connection_admission:1,local_connection_agents:'1'},{local_connection_agents:1}]){const {client,requests}=capturedAdmissionFixture();client.fetch=async()=>({ok:true,status:200,json:async()=>health});await assert.rejects(client.health(),/Unsupported captured agent protocol/);assert.equal(requests.length,0);}});

test('captured context pins observation and compaction to one binding without retry',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture(),original=client.fetch;let wrong='',refuse=false,downgrade=false;const context={session_id:'session',model_id:'fixture',enabled:true,automatic:false,head_revision:7,source_watermark:4,manual:null,checkpoint:null};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_context:1}};if(path.includes('/context')){requests.push({path,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'stale context head'})};const binding=wrong==='binding'?{...identity,backend_generation:'foreign'}:identity,session_id=wrong==='session'?'foreign':'session';return {ok:true,status:200,json:async()=>path.endsWith('/context')?{binding,context:{...context,session_id}}:{binding,session_id,request:{id:wrong==='request'?'other':'compact-request',state:'pending'}}};}return original(url,options);};
 await client.health();assert.equal((await client.context('session','fixture')).head_revision,7);await client.compactContext('session','compact-request',7,'fixture');assert.deepEqual(requests.at(-1).body,{id:'compact-request',expected_head_revision:7,model_id:'fixture'});await client.contextRequest('session','compact-request','fixture');for(const state of ['binding','session']){wrong=state;await assert.rejects(client.context('session','fixture'),/another connection or session/);}wrong='request';await assert.rejects(client.contextRequest('session','compact-request','fixture'));wrong='';refuse=true;const n=requests.length;await assert.rejects(client.compactContext('session','compact-request',7,'fixture'),/stale context head/);assert.equal(requests.length,n+1);assert(requests.filter(r=>r.path.includes('/context')).every(r=>r.path.startsWith('/v1/connection-bindings/'+handle+'/')));downgrade=true;await assert.rejects(client.health(),/context protocol changed/);await client.closeConnection();await assert.rejects(client.context('session','fixture'),/closed/);
});

test('captured skills retain workspace and session revisions without fallback',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture(),original=client.fetch;let wrong='',refuse=false;const scope={workspace_id:'windows-local-file-v1:fixture',authority_id:'a'.repeat(32)},state={...scope,session_id:'session',revision:0,ids:[],manual_ids:[],editable:true};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>({local_connection_admission:1,local_connection_skills:1})};if(path.endsWith('/skills')){requests.push({path,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'stale skills'})};const binding=wrong==='binding'?{...identity,backend_generation:'foreign'}:identity;return {ok:true,status:200,json:async()=>path.endsWith('/sessions/session/skills')?{binding,skills:{...state,revision:options.method==='POST'?1:0,...(wrong==='session'?{session_id:'foreign'}:{})}}:{binding,catalogue:{...scope,skills:[]}}};}return original(url,options);};
 await client.health();assert.equal((await client.skills()).skills.length,0);const observed=await client.sessionSkills('session');await client.replaceSessionSkills('session',[],observed);assert.equal(requests.at(-1).body.expected_workspace_authority_id,scope.authority_id);wrong='binding';await assert.rejects(client.skills(),/another connection or session/);wrong='session';await assert.rejects(client.sessionSkills('session'),/another connection or session/);wrong='';refuse=true;const n=requests.length;await assert.rejects(client.replaceSessionSkills('session',[],observed),/stale skills/);assert.equal(requests.length,n+1);assert(requests.filter(r=>r.path.endsWith('/skills')).every(r=>r.path.startsWith('/v1/connection-bindings/'+handle+'/')));await client.closeConnection();await assert.rejects(client.skills(),/closed/);
});

test('captured context and skill protocols reject unsupported versions or missing admission',async()=>{for(const key of ['local_connection_context','local_connection_skills'])for(const value of [0,2,'1',1]){const {client}=capturedAdmissionFixture();client.fetch=async()=>({ok:true,status:200,json:async()=>({...((value===1)?{}:{local_connection_admission:1}),[key]:value})});await assert.rejects(client.health(),/Unsupported captured (context|skill) protocol/);}});

test('captured inbox retains session input identity and never retries a refused enqueue',async()=>{
 const {client,requests,identity,handle}=capturedAdmissionFixture(),original=client.fetch;let wrong='',refuse=false,downgrade=false;const item={id:'input',session_id:'session',content:'Controlled queued prompt',state:'queued',created_ms:1};
 client.fetch=async(url,options)=>{const path=new URL(url).pathname;if(path==='/v1/health')return {ok:true,status:200,json:async()=>downgrade?{local_connection_admission:1}:{local_connection_admission:1,local_connection_inbox:1}};if(path.includes('/inbox')){requests.push({path,method:options.method,body:options.body&&JSON.parse(options.body)});if(refuse)return {ok:false,status:409,json:async()=>({detail:'queue identity conflict'})};const binding=wrong==='binding'?{...identity,backend_generation:'foreign'}:identity,session_id=wrong==='session'?'foreign':'session';return {ok:true,status:200,json:async()=>({binding,session_id,...(options.method==='DELETE'?{id:wrong==='input'?'other':'input',cancellation_requested:true}:options.method==='POST'?{item:{...item,id:wrong==='input'?'other':'input'}}:{items:[{...item,session_id}]})})};}return original(url,options);};
 await client.health();assert.equal((await client.sessionInbox('session')).items[0].id,'input');
 item.hold_reason='workspace_changed';
 assert.equal((await client.sessionInbox('session')).items[0].hold_reason,'workspace_changed');
 item.hold_reason='previous_turn_failed';
 assert.equal((await client.sessionInbox('session')).items[0].hold_reason,'previous_turn_failed');
 item.hold_reason='provider_key_unavailable';
 assert.equal((await client.sessionInbox('session')).items[0].hold_reason,'provider_key_unavailable');
 item.hold_reason='unexpected';
 await assert.rejects(client.sessionInbox('session'),/Invalid inbox hold reason/);
 delete item.hold_reason;
 assert.equal((await client.enqueueSessionInput('session',item.content,'input')).id,'input');await client.cancelSessionInput('session','input');assert.equal(requests.at(-1).method,'DELETE');for(const state of ['binding','session']){wrong=state;await assert.rejects(client.sessionInbox('session'),/another connection or session/);}wrong='input';await assert.rejects(client.enqueueSessionInput('session',item.content,'input'),/another input/);await assert.rejects(client.cancelSessionInput('session','input'),/another input/);wrong='';refuse=true;const n=requests.length;await assert.rejects(client.enqueueSessionInput('session',item.content,'input'),/queue identity conflict/);assert.equal(requests.length,n+1);assert(requests.filter(r=>r.path.includes('/inbox')).every(r=>r.path.startsWith('/v1/connection-bindings/'+handle+'/')));downgrade=true;await assert.rejects(client.health(),/inbox protocol changed/);await client.closeConnection();await assert.rejects(client.sessionInbox('session'),/closed/);
});

test('captured inbox negotiation rejects unsupported protocols and unbound admission',async()=>{for(const health of [{local_connection_admission:1,local_connection_inbox:0},{local_connection_admission:1,local_connection_inbox:2},{local_connection_admission:1,local_connection_inbox:'1'},{local_connection_inbox:1}]){const {client}=capturedAdmissionFixture();client.fetch=async()=>({ok:true,status:200,json:async()=>health});await assert.rejects(client.health(),/Unsupported captured inbox protocol/);}});

test('remote authentication client pins profile revisions and masks credential-bearing failures',async()=>{
 const credential='synthetic-remote-ui-secret',calls=[];const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{const input=options.body?JSON.parse(options.body):undefined;calls.push({url,input});if(url.endsWith('/capabilities'))return{ok:true,json:async()=>({remote_authentication:1,remote_authentication_status:1})};if(url.endsWith('/authentication'))return{ok:true,json:async()=>({connection_id:'remote',profile_revision:2,credential_revision:0,state:'absent',server_id:null,protocol_version:null,expires_at:null,command_routing:false})};return{ok:false,status:502,json:async()=>({detail:credential})};});
 assert.equal((await client.connectionAuthentication('remote',2)).state,'absent');await assert.rejects(client.authenticateConnection('remote',2,0,credential),error=>!error.message.includes(credential)&&/Check stored status/.test(error.message));assert.equal(calls.filter(c=>c.url.endsWith('/authenticate')).length,1);assert.deepEqual(calls.at(-1).input,{id:'remote',expected_profile_revision:2,expected_credential_revision:0,credential});assert.ok(calls.every(c=>!c.url.includes(credential)));
 const before=calls.length;await assert.rejects(client.authenticateConnection('remote',2,0,credential+'\nextra'));assert.equal(calls.length,before);
});
test('remote authentication handler clears credential messages and discards retired-view replies',async()=>{
 const {handleConnectionAuthentication}=require('../client'),posted=[];let current=true,release;const message={type:'connection-authenticate',id:'remote',revision:2,credential_revision:0,credential:'synthetic-message-secret'};const client={authenticateConnection:async()=>{await new Promise(resolve=>release=resolve);},connectionAuthentication:async()=>({state:'stored'})};const work=handleConnectionAuthentication(client,message,value=>posted.push(value),()=>current);await new Promise(resolve=>setImmediate(resolve));current=false;release();await work;assert.equal(message.credential,undefined);assert.equal(posted.length,1);assert.equal(posted[0].busy,true);assert.ok(!JSON.stringify(posted).includes('synthetic-message-secret'));
});

test('empty error bodies preserve event observation HTTP status',async()=>{
 for(const status of [503,401,403,500]){let calls=0;const client=new BackendClient('http://localhost:8765',()=>token,async()=>{calls++;return new Response('',{status,headers:{'Content-Type':'application/json'}});});await assert.rejects(client.eventStream('root',{session_id:'session',onEvent(){throw Error('No event permitted');}}),error=>error.status===status&&!/Unexpected end/.test(error.message));assert.equal(calls,1);}
});
test('empty stream-busy response uses existing observation backoff and reaches terminal without mutation',async()=>{
 let calls=0;const methods=[],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{methods.push(options.method);return ++calls===1?new Response('',{status:503,headers:{'Content-Type':'application/json'}}):streamResponse(streamWire());}),h=subscriptionHarness((id,options)=>client.eventStream(id,options));
 try{h.subscription.watch(h.binding);await subscriptionTick();await subscriptionTick();assert.equal(h.errors.length,0);assert.equal(h.tasks.length,1);assert.equal(h.tasks[0].delay,500);h.tasks.shift().callback();for(let n=0;n<20&&!h.ended.length;n++)await subscriptionTick();assert.equal(h.ended.length,1);assert.equal(calls,2);assert.deepEqual(methods,['GET','GET']);assert.equal(h.errors.length,0);}finally{h.subscription.dispose();}
});
function snapshotClientFixture(){
 const resource={id:'remote',expected_profile_revision:2,scope_id:'scope:a',session_id:'session:a',run_id:'run:a',consumer_id:'consumer:a'},binding={connection_id:'remote',profile_revision:2,credential_revision:1,server_id:'server:a',protocol_version:1,scope_id:'scope:a',backend_generation:'a'.repeat(32),command_routing:false},accepted={connection_id:'remote',server_id:'server:a',scope_id:'scope:a',session_id:'session:a',run_id:'run:a',epoch:'',sequence:0,backend_generation:binding.backend_generation},cursor={...accepted,epoch:'epoch:a',sequence:20};
 const baseline={binding,consumer_id:resource.consumer_id,checkpoint_revision:1,accepted},state={...baseline,snapshot_id:'snapshot:a',revision:1,cursor,total_records:2,records:[{kind:'run',id:'run:a',revision:1,payload:{state:'completed'}},{kind:'message',id:'message:a',revision:1,payload:{text:'Observed'}}],complete:true,digest:'b'.repeat(64)},reset={binding,checkpoint:{consumer_id:resource.consumer_id,revision:2,accepted:cursor,pending:null},snapshot_reset:{snapshot_id:state.snapshot_id,digest:state.digest,snapshot_revision:1,checkpoint_revision:1}},calls=[];
 const fixture={resource,binding,baseline,state,reset,calls,capability:1,reply:null};fixture.client=new BackendClient('http://localhost:8765',()=>'a'.repeat(64),async(url,options)=>{calls.push({url,method:options.method,body:options.body&&JSON.parse(options.body)});const value=url.endsWith('/capabilities')?{remote_run_snapshots:fixture.capability}:fixture.reply??(url.endsWith('-open')?baseline:url.endsWith('-reset')?reset:state);return{ok:true,status:200,json:async()=>structuredClone(value)};});return fixture;
}
test('snapshot client sends explicit bound read/observe/reset and refuses partial acknowledgement',async()=>{
 const f=snapshotClientFixture(),{client,resource}=f;const baseline=await client.openRemoteSnapshot(resource,1),state=await client.readRemoteSnapshot(resource,baseline,'snapshot:a',0);assert.deepEqual(state,f.state);assert.deepEqual(await client.observeRemoteSnapshot(resource,baseline.binding,state.snapshot_id),state);assert.deepEqual(await client.resetRemoteSnapshot(resource,state),f.reset);assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>new URL(c.url).pathname.split('-').at(-1)),['open','read','observe','reset']);assert.deepEqual(f.calls.filter(c=>c.method==='POST')[1].body,{...resource,expected_checkpoint_revision:1,snapshot_id:'snapshot:a',expected_assembly_revision:0,expected_backend_generation:f.binding.backend_generation});const count=f.calls.length;await assert.rejects(client.resetRemoteSnapshot(resource,{...state,total_records:3,complete:false}),/complete snapshot/);await assert.rejects(client.openRemoteSnapshot({...resource,id:'local'},1));await assert.rejects(client.readRemoteSnapshot(resource,baseline,null,true));await assert.rejects(client.readRemoteSnapshot(resource,{...baseline,consumer_id:"foreign"},null,0));await assert.rejects(client.readRemoteSnapshot(resource,baseline,null,1));assert.equal(f.calls.length,count);
});
test('snapshot client refuses foreign bindings, malformed records and unconfirmed reset receipts',async()=>{
 const f=snapshotClientFixture();for(const change of [v=>v.binding.server_id='foreign',v=>v.binding.backend_generation='foreign',v=>v.consumer_id='foreign',v=>v.cursor.session_id='foreign',v=>v.accepted.sequence=1,v=>v.revision=true,v=>v.digest='invalid',v=>v.records[1].kind='run',v=>v.records.push(v.records[1]),v=>v.records[1].payload=[],v=>v.extra=true]){f.reply=structuredClone(f.state);change(f.reply);await assert.rejects(f.client.observeRemoteSnapshot(f.resource,f.binding,'snapshot:a'));}f.reply={...structuredClone(f.state),complete:false,total_records:3};await assert.rejects(f.client.readRemoteSnapshot(f.resource,f.baseline,'snapshot:a',1),/differs/);f.reply=structuredClone(f.reset);f.reply.snapshot_reset.digest='c'.repeat(64);await assert.rejects(f.client.resetRemoteSnapshot(f.resource,f.state),/not confirmed/);assert.equal(f.calls.filter(c=>c.url.endsWith('-reset')).length,1);
});
test('snapshot client discards replies after origin change or close without another request',async()=>{
 for(const phase of ['capability','response']){const f=snapshotClientFixture();let release;f.client.fetch=async(url,options)=>{f.calls.push({url,method:options.method});if((phase==='capability'&&url.endsWith('/capabilities'))||(phase==='response'&&url.endsWith('-observe')))await new Promise(resolve=>release=resolve);return{ok:true,status:200,json:async()=>url.endsWith('/capabilities')?{remote_run_snapshots:1}:structuredClone(f.state)};};const work=f.client.observeRemoteSnapshot(f.resource,f.binding,'snapshot:a');while(!release)await new Promise(resolve=>setImmediate(resolve));if(phase==='capability')f.client.baseUrl='http://localhost:8766';else await f.client.closeConnection();release();await assert.rejects(work,/changed or closed/);assert.equal(f.calls.filter(c=>c.method==='POST').length,phase==='capability'?0:1);}
});
test('snapshot client refuses unavailable protocol without posting or resetting',async()=>{for(const capability of [undefined,0,2,'1']){const f=snapshotClientFixture();f.capability=capability;await assert.rejects(f.client.openRemoteSnapshot(f.resource,1),/unavailable/);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);}});
test('authorized scope inspection validates bound public actions and rejects malformed or expired scopes',async()=>{
 const state={connection_id:'remote',profile_revision:2,credential_revision:1,state:'stored',server_id:'server:a',protocol_version:1,expires_at:4102444800,command_routing:false,scopes:[{id:'scope:a',actions:['sessions.read','snapshots.read']}]};let reply=state;const requests=[];const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{requests.push({url,body:options.body});return{ok:true,json:async()=>url.endsWith('/capabilities')?{remote_authorized_scopes:1}:structuredClone(reply)};});assert.deepEqual(await client.connectionAuthorizedScopes('remote',2),state);for(const mutate of [s=>s.connection_id='foreign',s=>s.scopes.push(s.scopes[0]),s=>s.scopes[0].actions.push('sessions.read'),s=>s.scopes[0].actions.push('<script>'),s=>s.state='expired',s=>s.scopes[0].extra=true]){reply=structuredClone(state);mutate(reply);await assert.rejects(client.connectionAuthorizedScopes('remote',2));}const count=requests.length;await assert.rejects(client.connectionAuthorizedScopes('local',1));await client.closeConnection();await assert.rejects(client.connectionAuthorizedScopes('remote',2));assert.equal(requests.length,count);assert.ok(requests.every(r=>!r.url.endsWith('/select')));
});
test('authorized scope inspection discards an origin change before posting',async()=>{let release,calls=0;const client=new BackendClient('http://localhost:8765',()=>token,async()=>{calls++;await new Promise(resolve=>release=resolve);return{ok:true,json:async()=>({remote_authorized_scopes:1})};});const work=client.connectionAuthorizedScopes('remote',2);while(!release)await new Promise(resolve=>setImmediate(resolve));client.baseUrl='http://localhost:8766';release();await assert.rejects(work,/changed/);assert.equal(calls,1);});
test('remote run inspection validates captured binding and exact run metadata',async()=>{
 const f=snapshotClientFixture(),{consumer_id,...resource}=f.resource;const result={binding:f.binding,run:{id:resource.run_id,session_id:resource.session_id,root_id:'root:a',state:'completed',revision:7}};let reply=result,calls=0;f.client.fetch=async(url,options)=>{calls++;if(!url.endsWith('/capabilities'))assert.deepEqual(JSON.parse(options.body),resource);return{ok:true,json:async()=>url.endsWith('/capabilities')?{remote_scoped_run_read:1}:structuredClone(reply)};};assert.deepEqual(await f.client.inspectRemoteRun(resource),result);for(const mutate of [r=>r.binding.scope_id='foreign',r=>r.run.id='foreign',r=>r.run.session_id='foreign',r=>r.run.state='unknown',r=>r.run.revision=true,r=>r.run.extra=true]){reply=structuredClone(result);mutate(reply);await assert.rejects(f.client.inspectRemoteRun(resource));}const count=calls;await assert.rejects(f.client.inspectRemoteRun({...resource,id:'local'}));await f.client.closeConnection();await assert.rejects(f.client.inspectRemoteRun(resource));assert.equal(calls,count);
});
test('remote run inspection host drops stale results and hides upstream diagnostics',async()=>{const {handleRemoteRunInspection}=require('../client');let current=true,release;const posted=[],message={type:'connection-run-inspect',id:'remote',revision:2,scope_id:'scope:a',session_id:'session:a',run_id:'run:a',request_id:'view-request'};const work=handleRemoteRunInspection({inspectRemoteRun:async()=>{await new Promise(resolve=>release=resolve);return{run:{}};}},message,value=>posted.push(value),()=>current);while(!release)await new Promise(resolve=>setImmediate(resolve));current=false;release();await work;assert.equal(posted.length,1);assert.equal(posted[0].busy,true);current=true;await handleRemoteRunInspection({inspectRemoteRun:async()=>{throw Error('private-upstream-marker');}},message,value=>posted.push(value),()=>current);assert.ok(posted.at(-1).error.includes('not confirmed'));assert.ok(!JSON.stringify(posted).includes('private-upstream-marker'));});

function snapshotReaderFixture(){
 const f=snapshotClientFixture(),fetch=f.client.fetch;
 f.reader={binding:f.binding,consumer_id:f.resource.consumer_id,revision:1,accepted:f.baseline.accepted,pending:null};
 f.client.fetch=async(url,options)=>{
  if(url.endsWith('/capabilities'))return{ok:true,status:200,json:async()=>({remote_event_consumers:1,remote_run_snapshots:1})};
  if(url.endsWith('scope-run-event-consumer-open')){f.calls.push({url,method:options.method,body:JSON.parse(options.body)});return{ok:true,status:200,json:async()=>structuredClone(f.reader)};}
  return fetch(url,options);
 };return f;
}
test('snapshot reader captures the actual checkpoint without caller-supplied revisions and refuses foreign pending state',async()=>{
 const f=snapshotReaderFixture();assert.deepEqual(await f.client.openRemoteSnapshotReader(f.resource),f.baseline);assert.deepEqual(f.calls.filter(c=>c.method==='POST').map(c=>new URL(c.url).pathname),['/v1/connections/scope-run-event-consumer-open','/v1/connections/scope-run-snapshot-open']);
 for(const mutate of [r=>r.consumer_id='foreign',r=>r.accepted.run_id='foreign',r=>r.extra=true,r=>r.pending={cursor:f.state.cursor,events:[{sequence:20,run_id:'foreign',kind:'run.updated',payload:{}}]}]){const bad=snapshotReaderFixture();mutate(bad.reader);await assert.rejects(bad.client.openRemoteSnapshotReader(bad.resource));assert.equal(bad.calls.filter(c=>c.url.endsWith('scope-run-snapshot-open')).length,0);}
 const pending=snapshotReaderFixture();pending.reader.pending={cursor:pending.state.cursor,events:[{sequence:20,run_id:pending.resource.run_id,kind:'run.updated',payload:{state:'completed'}}]};assert.deepEqual(await pending.client.openRemoteSnapshotReader(pending.resource),pending.baseline);const empty=snapshotReaderFixture();empty.reader.pending={cursor:{...empty.state.cursor,sequence:0},events:[]};assert.deepEqual(await empty.client.openRemoteSnapshotReader(empty.resource),empty.baseline);const unsupported=snapshotReaderFixture();unsupported.client.fetch=async()=>({ok:true,status:200,json:async()=>({remote_event_consumers:1})});await assert.rejects(unsupported.client.openRemoteSnapshotReader(unsupported.resource));assert.equal(unsupported.calls.length,0);const changed=snapshotReaderFixture();changed.reply={...structuredClone(changed.baseline),binding:{...changed.binding,backend_generation:'foreign'}};await assert.rejects(changed.client.openRemoteSnapshotReader(changed.resource));
});
test('snapshot host dispatches explicit actions only, fences stale responses and hides private upstream errors',async()=>{
 const {handleRemoteSnapshotInspection}=require('../client'),f=snapshotReaderFixture(),posted=[],message={id:f.resource.id,revision:2,scope_id:f.resource.scope_id,session_id:f.resource.session_id,run_id:f.resource.run_id,consumer_id:f.resource.consumer_id,request_id:'request:a',action:'open'};
 await handleRemoteSnapshotInspection(f.client,message,v=>posted.push(v),()=>true);assert.deepEqual(posted.at(-1).result,f.baseline);assert.equal(f.calls.filter(c=>c.url.endsWith('scope-run-snapshot-read')||c.url.endsWith('scope-run-snapshot-reset')).length,0);
 let active=true,release;const work=handleRemoteSnapshotInspection({observeRemoteSnapshot:async()=>{await new Promise(r=>release=r);return f.state;}},{...message,action:'observe',baseline:f.baseline,snapshot_id:'snapshot:a'},v=>posted.push(v),()=>active);while(!release)await new Promise(r=>setImmediate(r));const count=posted.length;active=false;release();await work;assert.equal(posted.length,count);
 await handleRemoteSnapshotInspection({resetRemoteSnapshot:async()=>{throw Error('private-snapshot-upstream');}},{...message,action:'reset',snapshot:f.state},v=>posted.push(v),()=>true);assert.match(posted.at(-1).error,/not confirmed/);assert.ok(!JSON.stringify(posted).includes('private-snapshot-upstream'));
});

test('session usage spans history pages and clears on conversation changes',async()=>{
 const turn_metrics=[{first:1,last:2,state:'completed',requests:[{input:12,output:4,cache:0}]}];
 const pager=new SessionHistoryPager({historyPage:async(session,limit,before)=>{
  if(session==='empty')return {messages:[],has_more:false,next_before:null};
  if(before)return {messages:[{seq:1,id:'msg_1'}],has_more:false,next_before:null};
  return {messages:[{seq:2,id:'msg_2'}],has_more:true,next_before:'msg_2',turn_metrics};
 }},1);
 assert.deepEqual((await pager.select('full')).turnMetrics,turn_metrics);
 assert.deepEqual((await pager.older()).turnMetrics,turn_metrics);
 assert.equal((await pager.refresh()).turnMetrics.length,1);
 assert.equal((await pager.select('empty')).turnMetrics,undefined);
});

test('POSIX folder membership binds only matching native identities and absolute paths',async()=>{
 const workspace={configured:true,root:'/tmp/Project 雪',workspace_id:'posix-local-file-v1:42:1',authority_id:'a'.repeat(32)};
 const group={workspace_id:workspace.workspace_id,revision:1,primary_folder_id:workspace.workspace_id,folders:[{folder_id:workspace.workspace_id,root:workspace.root}]};
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long',async url=>({ok:true,json:async()=>url.endsWith('/v1/workspace')?workspace:group}));
 assert.equal((await client.workspaceMembership()).folders[0].name,'Project 雪');
 for(const [folder_id,root] of [['windows-local-file-v1:42:2','D:\\Other'],['posix-local-file-v1:42:2','../escape'],['posix-local-file-v1:42:2','/tmp/../escape'],['posix-local-file-v1:42:bad','/tmp/other']]){
   group.folders[1]={folder_id,root};await assert.rejects(client.workspaceMembership(),/invalid workspace folder/i);
 }
});

function submissionStore(){
 const records=new Map();
 return {records,get:key=>records.get(key),update:(key,value)=>value===undefined?records.delete(key):records.set(key,value)};
}
test('observation never creates a turn and preserves attachment and workspace checks',async()=>{
 const store=submissionStore(),calls=[];let run,ready=false;
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  calls.push(options.method);
  if(options.method==='POST'){
   const {id,session_id}=JSON.parse(options.body);
   run={id,session_id,state:'running',parent_id:'',node_id:'',graph_root:false};
   throw new Error('lost response');
  }
  return ready?Response.json(run):new Response('{}',{status:404});
 });
 client.bindTurnStore('workspace',store);
 client.workspace=async()=>({configured:true,workspace_id:'workspace',authority_id:'local'});
 client.workspaceMembership=async()=>({revision:7});
 const files=[{path:'example.ts'}],observe=revision=>client.recoverSubmittedTurn('saved','Review',files,revision);
 assert.equal(await observe(7),undefined);assert.deepEqual(calls,[]);
 await assert.rejects(client.run('saved','Review',undefined,undefined,undefined,files,7,true),/Could not confirm/);
 ready=true;
 await assert.rejects(observe(6),/membership changed/);assert.equal(store.records.size,1);
 await assert.rejects(client.recoverSubmittedTurn('saved','Review',files,7,'b'.repeat(32)),/original receipt is unavailable/);
 assert.equal(store.records.size,1);
 assert.equal(await client.recoverSubmittedTurn('other','Review'),undefined);
 assert.deepEqual(await observe(7),run);assert.equal(store.records.size,0);
 assert.equal(await observe(7),undefined);assert.deepEqual(calls,['POST','GET','GET']);
});
test('a duplicate run conflict reconciles the original ID and never admits a fresh run',async()=>{
 const store=submissionStore(),client=new BackendClient('http://127.0.0.1:12345',()=>token,async(url,init)=>{
  if(init.method==='POST'){
   ++writes;
   const {id,session_id}=JSON.parse(init.body);
   run={id,session_id,state:'running',parent_id:'',node_id:'',graph_root:false};
   return {ok:false,status:409,json:async()=>({detail:'Run already exists'})};
  }
  assert.equal(new URL(url).pathname,'/v1/runs/'+run.id);
  return {ok:true,status:200,json:async()=>++reads===1?{...run,session_id:'other'}:run};
 });
 let writes=0,reads=0,run;
 client.bindTurnStore('workspace',store);
 const send=()=>client.run('saved','Review the current branch',undefined,undefined,undefined,[],undefined,true);
 await assert.rejects(send(),e=>e.code==='unconfirmed_run'&&e.admissionId===run.id);
 assert.deepEqual([...store.records.values()],[run.id]);
 assert.deepEqual(await send(),run);
 assert.equal(store.records.size,0);
 assert.equal(writes,1);
 assert.equal(reads,2);
});
test('a committed turn survives a dropped HTTP response and a new client without replaying POST',async()=>{
 const store=submissionStore(),calls=[];let run,mode='missing';
 const server=http.createServer(async(req,res)=>{
  calls.push(req.method+' '+req.url);
  if(req.method==='POST'){
   let raw='';for await(const bytes of req)raw+=bytes;
   const {id,session_id}=JSON.parse(raw);
   run={id,session_id,state:'completed',parent_id:'',node_id:'',graph_root:false};
   res.destroy();return;
  }
  if(mode==='missing'){res.writeHead(404);res.end('{}');return;}
  res.end(JSON.stringify(mode==='wrong'?{...run,session_id:'other'}:run));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  function open(){
   const client=new BackendClient('http://127.0.0.1:'+server.address().port,()=>token);
   client.bindTurnStore('workspace',store);return client;
  }
  const prompt='Inspect order.ts with no changes',send=client=>client.run('saved',prompt,'model',undefined,undefined,[],undefined,true);
  await assert.rejects(send(open()),error=>error.code==='unconfirmed_run'&&error.admissionId===run.id);
  assert.match(run.id,/^[a-f0-9]{32}$/);assert.deepEqual([...store.records.values()],[run.id]);
  assert.match([...store.records.keys()][0],/^xmind\.pendingTurn\.[0-9a-f]{64}$/);
  await assert.rejects(open().checkBeforeQueue('saved',prompt),/Nothing was queued/);
  mode='wrong';await assert.rejects(send(open()),/Could not confirm/);
  mode='ready';assert.deepEqual(await send(open()),run);assert.equal(store.records.size,0);
  assert.deepEqual(calls,['POST /v1/runs',...Array(3).fill('GET /v1/runs/'+run.id)]);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('tracked admission preserves the captured binding and caller-generated run id',async()=>{
 const {client,requests,handle}=capturedAdmissionFixture();await client.health();
 const store=submissionStore();client.bindTurnStore('workspace',store);
 const result=await client.run('session','Inspect',undefined,undefined,undefined,[],undefined,true);
 assert.equal(requests.at(-1).input.id,result.id);assert.equal(requests.at(-1).path,'/v1/connection-bindings/'+handle+'/runs');
 assert.equal(store.records.size,0);
});
test('failed workspace preparation and definitive admission rejection release the draft for correction',async()=>{
 const store=submissionStore();let calls=0;
 const client=new BackendClient('http://localhost:8765',()=>token,async()=>{calls++;return new Response('{"detail":"Select a model"}',{status:409});});
 client.bindTurnStore('workspace',store);
 const send=()=>client.run('saved','Build',undefined,undefined,undefined,[],undefined,true);
 await assert.rejects(send(),/Select a model/);assert.equal(store.records.size,0);
 client.bindWorkspace({prepare:async()=>{throw new Error('Workspace moved');},assert(){}});
 await assert.rejects(send(),/Workspace moved/);assert.equal(store.records.size,0);assert.equal(calls,1);
});

test('Stop validates the acknowledgement against its selected run without replay',async()=>{
 for(const ack of [{id:'wrong',cancellation_requested:true},{id:'root',cancellation_requested:false},{}]){
  let requests=0;
  const client=new BackendClient('http://localhost:8765',()=>token,async()=>{requests++;return new Response(JSON.stringify(ack));});
  await assert.rejects(client.cancel('root'),/not acknowledged/);
  assert.equal(requests,1);
 }
});

test('queued text carries the observed workspace authority and rejects stale clients',async()=>{
 const {client}=capturedAdmissionFixture(),calls=[];
 const scope='posix-local-file-v1:3:4',authority='a'.repeat(32);
 let current=true;
 client.bindTurnStore(scope,{authority,current:()=>current,get(){},update(){}});
 client.request=async(path,body)=>{calls.push({path,body});return {id:body.id,session_id:'session',state:'queued',content:body.content,workspace_id:scope,workspace_revision:1,created_ms:1};};
 await client.enqueueSessionInput('session','Work here','queued');
 assert.deepEqual(calls[0].body,{id:'queued',content:'Work here',expected_workspace_id:scope,expected_workspace_authority_id:authority});
 current=false;
 await assert.rejects(client.enqueueSessionInput('session','Another','other'),/Workspace changed/);
 assert.equal(calls.length,1);
});

test('lost queue acknowledgement is recovered through a read after restart, even after a claim',async()=>{
 const store=submissionStore(),scope='posix-local-file-v1:8:42',prompt='Review 年度.ts',calls=[];
 let item,mode='missing';
 const server=http.createServer(async(req,res)=>{
  calls.push(req.method+' '+req.url);
  if(req.method==='POST'){
   let raw='';for await(const bytes of req)raw+=bytes;
   const body=JSON.parse(raw);
   item={id:body.id,content:body.content,session_id:'saved',state:'claimed',run_id:'turn',created_ms:1,workspace_id:scope,workspace_revision:1};
   res.destroy();return;
  }
  const items=mode==='missing'?[]:mode==='other'?[{...item,workspace_id:'posix-local-file-v1:8:43'}]:mode==='files'?[{...item,files:[{path:'foreign',folder_id:'root',name:'foreign'}]}]:[item];
  res.end(JSON.stringify({items}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const open=()=>{const client=new BackendClient('http://127.0.0.1:'+server.address().port,()=>token);client.bindTurnStore(scope,store);return client;};
  const uncertain=error=>error.code==='unconfirmed_queue'&&error.admissionId==='inbox_saved';
  await assert.rejects(open().enqueueSessionInput('saved',prompt,'inbox_saved'),uncertain);
  assert.deepEqual([...store.records.values()],['inbox_saved']);
  assert.match([...store.records.keys()][0],/^xmind\.pendingQueue\.[a-f0-9]{64}$/);
  await assert.rejects(open().run('saved',prompt,undefined,undefined,undefined,[],undefined,true),/unconfirmed queue receipt/);
  mode='other';await assert.rejects(open().enqueueSessionInput('saved',prompt,'inbox_new'),uncertain);
  mode='files';await assert.rejects(open().recoverQueuedInput('saved',prompt),uncertain);
  mode='ready';
  await assert.rejects(open().recoverQueuedInput('saved',prompt,[],'other'),/original queue receipt/);
  assert.deepEqual(await open().recoverQueuedInput('saved',prompt,[],'inbox_saved'),item);
  await assert.rejects(open().recoverQueuedInput('saved',prompt,[],'inbox_saved'),/original queue receipt/);
  assert.equal(store.records.size,0);
  assert.deepEqual(calls,['POST /v1/sessions/saved/inbox',...Array(4).fill('GET /v1/sessions/saved/inbox')]);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('missing inbox resource keeps the draft retryable without replaying a POST',async()=>{
 const store=submissionStore(),calls=[];
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  calls.push(options.method);
  return new Response('{"detail":"Resource not found"}',{status:404});
 });
 client.bindTurnStore('posix-local-file-v1:1:2',store);
 await assert.rejects(client.enqueueSessionInput('saved','Build','one'),{status:404,rejection:'queue_missing'});
 assert.equal(store.records.size,0);
 assert.deepEqual(calls,['POST']);
});

test('queue rejection releases its identity and confirmed cancellation clears only the matching receipt',async()=>{
 const store=submissionStore(),scope='posix-local-file-v1:1:2';
 let mode='refused';
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  if(options.method==='DELETE')return new Response('{}');
  if(mode==='refused')return new Response('{"detail":"Queue full"}',{status:409});
  throw Error('disconnected');
 });
 client.bindTurnStore(scope,store);
 await assert.rejects(client.enqueueSessionInput('saved','Build','one'),/Queue full/);
 assert.equal(store.records.size,0);
 mode='lost';await assert.rejects(client.enqueueSessionInput('saved','Build','two'),/Could not confirm/);
 const item={id:'two',session_id:'saved',content:'Build'};
 await client.cancelSessionInput('saved','one',{...item,id:'one'});
 assert.deepEqual([...store.records.values()],['two']);
 await client.cancelSessionInput('saved','two',item);
 assert.equal(store.records.size,0);
});

test('overlapping Queue and Send calls on a single client cannot both dispatch',async()=>{
 const store=submissionStore(),scope='posix-local-file-v1:3:4';
 let writes=0;
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  writes++;
  const body=JSON.parse(options.body);
  return new Response(JSON.stringify({id:body.id,session_id:'saved',content:body.content,state:'queued',created_ms:1,workspace_id:scope,workspace_revision:1}));
 });
 client.bindTurnStore(scope,store);
 const queued=client.enqueueSessionInput('saved','Review');
 await Promise.all([
  assert.rejects(client.enqueueSessionInput('saved','Review'),/already being submitted/),
  assert.rejects(client.run('saved','Review',undefined,undefined,undefined,[],undefined,true),/already being submitted/)
 ]);
 assert.match((await queued).id,/^inbox_[a-f0-9]{32}$/);
 assert.equal(writes,1);assert.equal(store.records.size,0);
});

test('late run acknowledgement after a workspace switch leaves a read-only receipt for the returning tab',async()=>{
 const store=submissionStore();let run,posts=0,active=true;
 const open=()=>{
  const client=new BackendClient('http://localhost:8123',()=>token,async(url,options)=>{
   if(options.method==='POST'){
    ++posts;
    const {id,session_id}=JSON.parse(options.body);
    run={id,session_id,state:'running',parent_id:'',node_id:'',graph_root:false};
    active=false;
   }
   return Response.json(run);
  });
  client.bindTurnStore('workspace',{...store,current:()=>active});
  return client;
 };
 await assert.rejects(open().run('saved','Review',undefined,undefined,undefined,[],undefined,true),
  error=>error.code==='unconfirmed_run'&&error.admissionId===run.id);
 assert.equal(store.records.size,1);
 active=true;
 assert.deepEqual(await open().recoverSubmittedTurn('saved','Review',[],undefined,run.id),run);
 assert.equal(store.records.size,0);
 assert.equal(posts,1);
});

test('a new loopback port reconciles a lost turn before queue or direct admission',async()=>{
 const store=submissionStore();let run,posts=0,ready=false;
 function open(port){
  const client=new BackendClient('http://localhost:'+port,()=>token,async(url,options)=>{
   if(options.method==='POST'){
    posts++;const {id,session_id}=JSON.parse(options.body);
    run={id,session_id,state:'completed',parent_id:'',node_id:'',graph_root:false};
    throw new Error('lost response');
   }
   return ready?Response.json(run):new Response('{}',{status:404});
  });
  client.bindTurnStore('workspace',store);
  client.workspace=async()=>({configured:true,workspace_id:'workspace',authority_id:'local'});
  client.workspaceMembership=async()=>({revision:7});
  return client;
 }
 const send=(client,path)=>client.run('saved','Review',undefined,undefined,undefined,path?[{path}]:[],undefined,true);
 const first=open(8123),second=open(8124);
 await assert.rejects(send(first,'private.ts'),/Could not confirm/);
 assert.equal(JSON.stringify([...store.records]).includes('private.ts'),false);
 await assert.rejects(second.checkBeforeQueue('saved','Review'),/Nothing was queued/);
 await assert.rejects(send(second,'other.ts'),/Could not confirm/);
 ready=true;
 await assert.rejects(send(second,undefined),/different attachments/);
 assert.equal(store.records.size,0);assert.equal(posts,1);
 ready=false;await assert.rejects(send(first,'private.ts'),/Could not confirm/);
 ready=true;
 await assert.rejects(second.recoverSubmittedTurn('saved','Review',[{path:'other.ts'}],undefined,run.id),/different attachments/);
 assert.equal(store.records.size,1,'explicit lookup must leave the original ID recoverable');
 assert.deepEqual(await second.recoverSubmittedTurn('saved','Review',[{path:'private.ts'}],undefined,run.id),run);
 assert.equal(posts,2);assert.equal(store.records.size,0);
 ready=false;await assert.rejects(send(first,'private.ts'),/Could not confirm/);
 ready=true;assert.deepEqual(await send(second,'private.ts'),run);
 assert.equal(posts,3);assert.equal(store.records.size,0);
});

for(const queue of [false,true])test('ambiguous capacity reply preserves '+(queue?'Queue':'Send')+' identity',async()=>{
 for(const [status,body] of [[503,{detail:'Agent queue is full',admitted:true}],[503,{}],[408,{}],[425,{}]]){
  const store=submissionStore();let posts=0;
  const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
   if(options.method!=='POST')return Response.json({},{status:404});
   posts++;return Response.json(body,{status});
  });
  client.bindTurnStore('workspace',store);
  const send=()=>queue?client.enqueueSessionInput('saved','Build','queued'):
   client.run('saved','Build',undefined,undefined,undefined,[],undefined,true);
  await assert.rejects(send(),/Could not confirm/);
  await assert.rejects(send(),/Could not confirm/);
  assert.equal(posts,1);assert.equal(store.records.size,1);
 }
});

test('unreadable provider key leaves the same draft ready for explicit retry',async()=>{
 const store=submissionStore(),posts=[];
 const detail='xMind could not unlock the saved provider key. Restore access to the key or save it again in Settings, then retry.';
 const client=new BackendClient('http://localhost:8124',()=>token,async(url,options)=>{
  assert.equal(options.method,'POST');
  const {id,session_id,prompt}=JSON.parse(options.body);
  posts.push({id,prompt});
  if(posts.length===1)return Response.json({detail,code:'provider_key_unavailable'},{status:409});
  return Response.json({id,session_id,state:'queued',parent_id:'',node_id:'',graph_root:false});
 });
 client.bindTurnStore('workspace',store);
 const send=()=>client.run('current','Run tests',undefined,undefined,undefined,[],undefined,true);
 await assert.rejects(send(),{message:detail,status:409,rejection:'rejected'});
 assert.equal(posts.length,1);
 assert.equal(store.records.size,0);
 assert.equal((await send()).state,'queued');
 assert.equal(posts.length,2);
 assert.equal(posts[0].prompt,posts[1].prompt);
 assert.notEqual(posts[0].id,posts[1].id);
 assert.equal(store.records.size,0);
});

test('only a definite queue rejection releases the prompt after HTTP 503',async()=>{
 const store=submissionStore();let mode='full',posts=0;
 const client=new BackendClient('http://localhost:8124',()=>token,async(url,options)=>{
  if(options.method!=='POST')return new Response('{}',{status:404});
  posts++;
  const {id,session_id}=JSON.parse(options.body);
  if(mode==='accepted')return Response.json({id,session_id,state:'queued',parent_id:'',node_id:'',graph_root:false});
  return Response.json({detail:mode==='full'?'Agent queue is full':'Upstream unavailable'},{status:503});
 });
 client.bindTurnStore('workspace',store);
 const send=()=>client.run('current','Run tests',undefined,undefined,undefined,[],undefined,true);
 await assert.rejects(send(),/workspace is busy/i);
 assert.equal(store.records.size,0);
 mode='accepted';assert.equal((await send()).state,'queued');
 mode='unknown';await assert.rejects(send(),/Could not confirm/);
 mode='accepted';await assert.rejects(send(),/Could not confirm/);
 assert.equal(posts,3);assert.equal(store.records.size,1);
});

test('only exhausted transport retries allow snapshot recovery for this binding',async()=>{
 const cursors=[],h=subscriptionHarness(async(id,options)=>{
  cursors.push(options.after);
  if(cursors.length===1)await options.onEvent(streamEvent(9));
  throw Object.assign(new Error('Transport disconnected'),{eventTransportUnavailable:true});
 });
 try{
  h.subscription.watch(h.binding);await subscriptionTick();
  for(const delay of [500,1000,2000]){
   assert.equal(h.subscription.snapshotFallback,false);
   const task=h.tasks.shift();assert.equal(task.delay,delay);task.callback();await subscriptionTick();
  }
  assert.deepEqual(cursors,[0,9,9,9]);
  assert.equal(h.tasks.length,0);assert.equal(h.errors.length,1);
  assert.equal(h.subscription.snapshotFallback,true);
  h.subscription.stop();
  assert.equal(h.subscription.snapshotFallback,false);
 }finally{h.subscription.dispose();}
});

test('silent event body times out at the delivered cursor even if transport cleanup hangs',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let cancelled=0;
 const source=streamFrame('observation',{run:streamRoot(),scope:'run',after:0})+
  streamFrame('committed',streamEvent(7),7)+'event: committed\ndata: {"seq":8';
 const client=new BackendClient('http://localhost:8765',()=>token,async()=>new Response(new ReadableStream({
  start(controller){controller.enqueue(new TextEncoder().encode(source));},
  cancel(){cancelled++;return new Promise(()=>{});}
 }),{headers:{'Content-Type':'text/event-stream'}}));
 const delivered=[],pending=client.eventStream('root',{session_id:'session',onEvent:event=>delivered.push(event.seq)});
 const result=pending.catch(error=>error);
 await subscriptionTick();assert.deepEqual(delivered,[7]);
 t.mock.timers.tick(4999);await subscriptionTick();assert.equal(cancelled,0);
 t.mock.timers.tick(1);await subscriptionTick();assert.equal(cancelled,1);
 const error=await result;assert.equal(error.name,'TimeoutError');assert.equal(error.eventCursor,7);
 assert.equal(error.eventTransportUnavailable,true);assert.deepEqual(delivered,[7]);
});

test('a silent event handshake aborts the read request and leaves the subscription live',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let connection;
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  connection=options.signal;return new Promise((_,reject)=>connection.addEventListener('abort',()=>reject(connection.reason)));
 });
 const owner=new AbortController();
 const outcome=client.eventStream('root',{session_id:'session',signal:owner.signal,after:9,onEvent(){}}).catch(error=>error);
 await subscriptionTick();t.mock.timers.tick(5000);await subscriptionTick();
 assert.equal(connection.aborted,true);assert.equal(owner.signal.aborted,false);
 const error=await outcome;assert.equal(error.name,'TimeoutError');assert.equal(error.eventTransportUnavailable,true);
});

test('healthy event heartbeats and delayed UI delivery do not consume the idle window',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let send,release;
 const client=new BackendClient('http://localhost:8765',()=>token,async()=>new Response(new ReadableStream({
  start(controller){send=text=>controller.enqueue(new TextEncoder().encode(text));}
 }),{headers:{'Content-Type':'text/event-stream'}}));
 const pending=client.eventStream('root',{session_id:'session',onEvent:()=>new Promise(resolve=>{release=resolve;})});
 await subscriptionTick();send(streamFrame('observation',{run:streamRoot(),scope:'run',after:0}));
 for(let i=0;i<4;i++){await subscriptionTick();t.mock.timers.tick(4000);send(': keepalive\n\n');}
 send(streamFrame('committed',streamEvent(4),4));await subscriptionTick();
 t.mock.timers.tick(9000);release();await subscriptionTick();
 send(streamFrame('end',{reason:'terminal',after:4}));
 assert.equal((await pending).cursor,4);
});

test('a stalled authentication error keeps the HTTP status and stops observation',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const client=new BackendClient('http://localhost:8765',()=>token,async()=>new Response(new ReadableStream(),{status:401}));
 const h=subscriptionHarness(client.eventStream.bind(client));
 try{
  h.subscription.watch(h.binding);await subscriptionTick();
  t.mock.timers.tick(5000);await subscriptionTick();
  assert.equal(h.errors[0].status,401);assert.equal(h.tasks.length,0);assert.equal(h.subscription.snapshotFallback,false);
 }finally{h.subscription.dispose();}
});

for(const captured of [false,true])test('lost claim outside the inbox window verifies prompt, workspace and run, captured='+captured,async()=>{
 const {client,identity,handle}=capturedAdmissionFixture(),original=client.fetch;
 const scope='posix-local-file-v1:8:42',store=submissionStore(),id='pending',content='Build 雪';
 const receipt={id,session_id:'saved',workspace_id:scope,workspace_revision:1,created_ms:10,state:'claimed',run_id:'original'};
 const prefix=captured?'/v1/connection-bindings/'+handle:'/v1',base=prefix+'/sessions/saved/inbox';
 const requests=[];
 let mode='missing';
 client.fetch=async(url,options)=>{
  const {pathname,search}=new URL(url);
  if(pathname==='/v1/health')return Response.json({inbox_receipts:true,inbox_claim_lookup:true,
   ...(captured?{local_connection_admission:1,local_connection_inbox:1}:{})});
  if(!pathname.includes('/inbox')&&!pathname.endsWith('/runs/original'))return original(url,options);
  requests.push([options.method,pathname+search]);
  if(options.method==='POST')throw new TypeError('lost acknowledgement');
  const binding=mode==='foreign'&&search?{...identity,backend_generation:'other'}:identity;
  if(pathname===prefix+'/runs/original'){
   const run={id:'original',session_id:'saved',parent_id:mode==='child'?'other':'',node_id:'',graph_root:false,state:'completed'};
   return Response.json(captured?{binding,run}:run);
  }
  if(pathname===base+'/'+id)return Response.json(captured?{binding,session_id:'saved',item:receipt}:receipt);
  if(pathname!==base||search&&search!=='?claimed_id=pending')throw Error('Unexpected query');
  const items=search?(mode==='missing'?[]:[{...receipt,content,...(typeof mode==='object'?mode:{})}]):
   Array.from({length:128},(_,i)=>({...receipt,id:'later_'+i,run_id:'run_'+i,content:'Later'}));
  return Response.json(captured?{binding,session_id:'saved',items}:{items});
 };
 await client.health();client.bindTurnStore(scope,store);
 const check=()=>client.recoverQueuedInput('saved',content,[],id);
 const uncertain=e=>e.code==='unconfirmed_queue'&&e.admissionId===id;
 await assert.rejects(client.enqueueSessionInput('saved',content,id),uncertain);
 for(mode of [{content:'other'},{id:'other'},{session_id:'other'},{created_ms:11},{run_id:'other'},
              {workspace_revision:2},{workspace_id:'posix-local-file-v1:8:43'},
              {files:[{path:'notes',folder_id:'root',name:'notes'}]},'child',...(captured?['foreign']:[])]){
  await assert.rejects(check(),uncertain);
  assert.deepEqual([...store.records.values()],[id]);
 }
 mode='valid';
 assert.deepEqual(await check(),{...receipt,content});
 assert.equal(store.records.size,0);
 await assert.rejects(check(),/original queue receipt/);
 assert.deepEqual(requests.filter(([method])=>method!=='GET'),[['POST',base]]);
 assert.deepEqual(requests.slice(-2),[['GET',base+'?claimed_id=pending'],['GET',prefix+'/runs/original']]);
});

for(const captured of [false,true])test('lost enqueue reconciles another client cancellation by ID without replay, captured='+captured,async()=>{
 const {client,identity,handle}=capturedAdmissionFixture(),original=client.fetch;
 const scope='posix-local-file-v1:8:42',store=submissionStore(),requests=[];
 const receipt={id:'pending',session_id:'saved',workspace_id:scope,workspace_revision:1,created_ms:10,state:'cancelled'};
 const base=(captured?'/v1/connection-bindings/'+handle:'/v1')+'/sessions/saved/inbox';
 let mode='absent';
 client.fetch=async(url,options)=>{
  const path=new URL(url).pathname;
  if(path==='/v1/health')return Response.json({inbox_receipts:true,...(captured?{local_connection_admission:1,local_connection_inbox:1}:{})});
  if(!path.includes('/inbox'))return original(url,options);
  requests.push([options.method,path]);
  if(options.method==='POST')throw new TypeError('post reply lost');
  const binding=mode==='foreign'?{...identity,backend_generation:'other'}:identity;
  if(path===base)return Response.json(captured?{binding:identity,session_id:'saved',items:[]}:{items:[]});
  if(mode==='absent')return new Response('{}',{status:404});
  const item={...receipt,...(typeof mode==='object'?mode:{})};
  return Response.json(captured?{binding,session_id:'saved',item}:item);
 };
 await client.health();client.bindTurnStore(scope,store);
 const uncertain=e=>e.code==='unconfirmed_queue'&&e.admissionId==='pending';
 await assert.rejects(client.enqueueSessionInput('saved','Build','pending'),uncertain);
 for(mode of [{session_id:'other'},{id:'other'},{workspace_id:'other'},{workspace_revision:0},{state:'claimed',run_id:'finished'},
               {content:'unexpected'},{state:'queued'},...(captured?['foreign']:[])]){
  await assert.rejects(client.recoverQueuedInput('saved','Build'),uncertain);
  assert.deepEqual([...store.records.values()],['pending']);
 }
 mode='cancelled';
 await assert.rejects(client.recoverQueuedInput('saved','Build'),e=>e.code==='queue_cancelled');
 assert.equal(store.records.size,0);
 assert.deepEqual(requests.filter(([method])=>method!=='GET'),[['POST',base]]);
 assert.ok(requests.every(([,path])=>path===base||path===base+'/pending'));
});

test('cancellation checks the actual claim, including after loss of the DELETE reply',async()=>{
 const calls=[],item={id:'entry',session_id:'saved',workspace_id:'posix-local-file-v1:1:2',workspace_revision:1,created_ms:3};
 let state='claimed',drop=false,hold;
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
  if(url.endsWith('/health'))return Response.json({inbox_receipts:true});
  calls.push(options.method);
  if(options.method==='DELETE'){if(drop)throw new TypeError('reply lost');return new Response(null,{status:204});}
  return Response.json({...item,state,...(state==='claimed'?{run_id:'live'}:{}),...(hold?{hold_reason:hold}:{})});
 });
 await client.health();
 const cancel=async()=>{
  const start=calls.length;
  try{return await client.cancelSessionInput('saved','entry',item);}
  finally{assert.deepEqual(calls.slice(start),['DELETE','GET']);}
 };
 await assert.rejects(cancel(),{message:/already started/,claimedRunId:'live'});
 drop=true;state='queued';await assert.rejects(cancel(),/not confirmed/);
 for(hold of ['workspace_changed','workspace_unverified','previous_turn_failed','goal_changed','earlier_prompt','provider_key_unavailable'])
  await assert.rejects(cancel(),/not confirmed/);
 hold='invalid';await assert.rejects(cancel(),/Invalid inbox hold reason/);
 state='cancelled';hold='earlier_prompt';await assert.rejects(cancel(),/Invalid inbox hold reason/);
 hold=undefined;assert.deepEqual(await cancel(),{...item,state:'cancelled'});
});

test('refresh bridges disjoint history pages by message ID and keeps the latest metrics',async()=>{
 const rows=[],calls=[];
 // Other sessions consume sequence numbers between these messages.
 const append=n=>{while(rows.length<n){const seq=rows.length*3+1;rows.push({seq,id:'msg_'+seq});}};
 const pager=new SessionHistoryPager({async historyPage(session,limit,before){
   calls.push(before);
   const end=before?rows.findIndex(m=>m.id===before):rows.length,start=Math.max(0,end-limit);
   return {messages:rows.slice(start,end),has_more:start>0,next_before:start?rows[start].id:null,
     ...(!before?{turn_metrics:[{last:rows.at(-1)?.seq}]}:{})};
 }},3);
 append(6);await pager.select('one');await pager.older();
 append(13);let view=await pager.refresh();
 assert.deepEqual(view.history,rows);
 assert.deepEqual(view.turnMetrics,[{last:37}]);
 assert.equal(view.historyHasMore,false);
 assert.deepEqual(calls.slice(-3),[undefined,'msg_31','msg_22']);
 // A prolonged absence must not create an unbounded chain of reads.
 append(30);calls.length=0;view=await pager.refresh();
 assert.equal(calls.length,3);
 assert.deepEqual(view.history,rows.slice(-9));
 assert.equal(view.historyHasMore,true);
 while(view.historyHasMore)view=await pager.older();
 assert.deepEqual(view.history,rows);
 assert.deepEqual(view.turnMetrics,[{last:88}]);
});
test('a session switch retires an in-flight history bridge before it can publish anything',async()=>{
 let release,signal;
 const waiting=new Promise(resolve=>signal=resolve);
 const page=(seq,more)=>({messages:[{seq,id:'msg_'+seq}],has_more:more,next_before:more?'msg_'+seq:null,turn_metrics:[{last:seq}]});
 let first=true;
 const pager=new SessionHistoryPager({async historyPage(session,limit,before){
   if(session==='new')return page(8,false);
   if(first){first=false;return page(1,false);}
   if(!before)return page(5,true);
   signal();return new Promise(resolve=>release=resolve);
 }},1);
 await pager.select('old');const refresh=pager.refresh();
 await waiting;
 assert.deepEqual(pager.snapshot().turnMetrics,[{last:1}]);
 const selected=await pager.select('new');release(page(3,true));
 assert.deepEqual(await refresh,selected);assert.deepEqual(pager.snapshot(),selected);
});
test('empty sessions acquire a cursor and a failed catch-up never mixes snapshots',async()=>{
 let phase=0;
 const page=(seq,more)=>({messages:seq.map(n=>({seq:n,id:'msg_'+n})),has_more:more,
   next_before:more?'msg_'+seq[0]:null,turn_metrics:[{last:seq.at(-1)}]});
 const pager=new SessionHistoryPager({async historyPage(session,limit,before){
   if(!phase)return page([],false);
   if(phase===1)return page([3,4],true);
   if(!before)return page([6,7],true);
   if(phase===2)throw Error('Offline');
   if(phase===3)return page([5,6],true);
   return before==='msg_6'?page([4,5],true):page([1,2],false);
 }},2);
 await pager.select('session');
 phase=1;const initial=await pager.refresh();assert.equal(initial.historyHasMore,true);
 phase=2;await assert.rejects(pager.refresh(),/Offline/);assert.deepEqual(pager.snapshot(),initial);
 phase=3;await assert.rejects(pager.refresh(),/cursor response/);assert.deepEqual(pager.snapshot(),initial);
 phase=4;const recovered=await pager.refresh();
 assert.deepEqual(recovered.history.map(m=>m.seq),[3,4,5,6,7]);
 assert.deepEqual((await pager.older()).history.map(m=>m.seq),[1,2,3,4,5,6,7]);
 assert.deepEqual(pager.snapshot().turnMetrics,[{last:7}]);
});

test('external selection follows only newly admitted roots when idle',()=>{
 const {QueuedRunSelection}=require('../client');
 const old={session_id:'s',id:'old',state:'completed'},failed={...old,id:'failed',state:'failed'};
 const last={...old,id:'last',state:'cancelled'};
 const target=runs=>QueuedRunSelection.externalTarget('s',[old,failed],runs);
 assert.equal(target([old,failed,{...old,id:'middle'},last]),last);
 assert.equal(target([old,{...failed,state:'completed'}]),undefined);
 assert.equal(target([old]),undefined);
 assert.equal(target([old,failed,{...last,session_id:'other'}]),undefined);
 assert.equal(target([old,failed,{...last,parent_id:'old'}]),undefined);
});

test('a legacy DELETE response cannot stand in for a verified cancellation receipt',async()=>{
 const item={id:'entry',session_id:'saved',workspace_id:'posix-local-file-v1:1:2',workspace_revision:1,created_ms:3};
 const client=new BackendClient('http://localhost:8765',()=>token,async()=>Response.json({...item,state:'cancelled'}));
 assert.equal(await client.cancelSessionInput('saved','entry',item),undefined);
});

test('history recovery validates the expired handle, shares renewal and pins local identity',async()=>{
 for(const mode of ['expired','live','foreign']){
  const {client,handle,identity}=capturedAdmissionFixture(),base=client.fetch,next='2'.repeat(32);
  let opens=0,probes=0,reads=0,closed=0;
  const renewed={...identity,backend_generation:'new-generation',...(mode==='foreign'?{server_id:'local-'+'c'.repeat(64)}:{})};
  client.fetch=async(url,options)=>{
   const path=new URL(url).pathname,reply=(data,status=200)=>({ok:status===200,status,json:async()=>data});
   if(path==='/v1/health')return reply({local_connection_admission:1,local_connection_history:1,local_connection_workspace:1});
   if(path==='/v1/connection-bindings'&&++opens>1)return reply({binding_id:next,identity:renewed});
   if(path.endsWith('/workspace')){probes++;return mode==='live'?reply({binding:identity,workspace:{}}):reply({},404);}
   if(path.endsWith('/messages')){
    reads++;
    return path.includes(handle)?reply({},404):reply({binding:renewed,session_id:'saved',messages:[],has_more:false,next_before:null});
   }
   if(path.endsWith(next)&&options.method==='DELETE'){closed++;return reply({closed:true});}
   return base(url,options);
  };
  await client.health();
  await assert.rejects(client.historyPage('saved'),{status:404});
  if(mode==='foreign'){
   await assert.rejects(client.recoverHistoryConnection(),/connection changed/);
   assert.equal(closed,1);
  }else{
   const ok=mode==='expired';
   assert.deepEqual(await Promise.all([client.recoverHistoryConnection(),client.recoverHistoryConnection()]),[ok,ok]);
   if(ok)assert.deepEqual((await client.historyPage('saved')).messages,[]);
  }
  assert.equal(opens,mode==='live'?1:2);assert.equal(probes,1);assert.equal(reads,mode==='expired'?2:1);
  await client.closeConnection();
 }
});

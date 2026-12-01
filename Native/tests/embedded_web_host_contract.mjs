// Actual managed xmind.exe main-process ASGI host and SDK workspace routing.
// A fixed read-only graph exercises persistence with zero model requests.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
const execute=promisify(execFile),require=createRequire(import.meta.url);
const {BackendClient}=require('../../extensions/vscode/client.js');
const {verifyNativeWebRuntime}=require('../../extensions/vscode/native-runtime.js');
const [runtimeArg,assetsArg]=process.argv.slice(2),runtime=path.resolve(runtimeArg),sourceAssets=path.resolve(assetsArg);
const verified=await verifyNativeWebRuntime(runtime),exe=path.join(runtime,'xmind.exe');
const repository=path.resolve(import.meta.dirname,'../..');
const root=path.join(repository,'build/skill-state-native','ewc-'+randomBytes(4).toString('hex'));
const first=path.join(root,'a'),second=path.join(root,'b'),third=path.join(root,'c');
const profiles=path.join(root,'p'),assets=path.join(root,'ui'),replacementAssets=path.join(root,'ui2'),graphs=path.join(root,'config/graphs.json');
await fs.mkdir(first,{recursive:true});await fs.mkdir(second);await fs.mkdir(third);await fs.cp(sourceAssets,assets,{recursive:true});
const content='Native ASGI document: café 雪\n';for(const folder of [first,second])await fs.writeFile(path.join(folder,'note.txt'),content);
await fs.mkdir(path.dirname(graphs));await fs.writeFile(graphs,JSON.stringify({graphs:[{id:'fixture.read',spec:{nodes:[{id:'read',type:'tool',tool:'read_file',arguments:{path:'note.txt'}}]}}]}));
const env={...process.env};for(const key of Object.keys(env))if(key.startsWith('XMIND_UI_')||['XMIND_API_KEY','XMIND_AUTH_TOKEN','XMIND_VIEW_TOKEN'].includes(key))delete env[key];
const owners=new Map();let passed=false;
async function cli(args){const result=await execute(exe,args,{cwd:first,env,windowsHide:true,maxBuffer:65536});return JSON.parse(result.stdout);}
const launch=directory=>cli(['web','--workspace',first,'--profile-root',profiles,'--assets',directory,'--graphs-config',graphs,'--agent-execution','process-code','--upgrade-backend']);
const profileInfo=(workspace,options=[])=>cli(['--workspace',workspace,'--profile-root',profiles,...options,'profile-info']);
async function inspect(pid){return cli(['admin','inspect-owner-process',String(pid)]);}
async function remember(metadata){owners.set(metadata.process_id,await inspect(metadata.process_id));}
async function until(read,label){const end=Date.now()+15000;for(;;){try{const value=await read();if(value)return value;}catch(error){if(Date.now()>=end)throw error;}if(Date.now()>=end)throw new Error(label);await new Promise(resolve=>setTimeout(resolve,20));}}
async function retireOwned(record){
  // Hold the Windows process handle before checking birth/image and stopping.
  const ps="$ErrorActionPreference='Stop'; $owned=Get-Process -Id "+record.process_id+"; $held=$owned.SafeHandle; if($owned.StartTime.ToFileTimeUtc().ToString() -ne '"+record.process_birth+"'){throw 'Process birth differs'}; $image=$owned.Path; if(-not $image.StartsWith('"+profiles.replaceAll("'","''")+"',[System.StringComparison]::OrdinalIgnoreCase)){throw 'Image escaped fixture'}; $owned.Kill(); if(-not $owned.WaitForExit(10000)){throw 'Exit unresolved'}";
  await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{env,windowsHide:true});
  owners.delete(record.process_id);
}
try{
  const original=await launch(assets);await remember(original);const origin=new URL(original.url).origin;
  await until(async()=>{const response=await fetch(original.url);return response.status===200;},'ASGI readiness');
  const processObservation=JSON.parse((await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Get-CimInstance Win32_Process -Filter 'ProcessId=${original.process_id}' | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress`],{env,windowsHide:true})).stdout);
  assert.match(processObservation.CommandLine,/"serve"/);assert.match(processObservation.CommandLine,/--web-assets/);assert.match(processObservation.CommandLine,/--db/);
  assert.match(processObservation.CommandLine,/"--agent-execution" "process-code"/);
  assert.match(processObservation.CommandLine,/"--workspace-edits" "approved"/);
  let cookie='';const request=async(route,body,method,credential=cookie)=>{
    const response=await fetch(origin+route,{method:method||(body===undefined?'GET':'POST'),headers:{'Sec-Fetch-Site':'same-origin',...(credential?{Cookie:credential}:{}),...(body!==undefined?{Origin:origin,'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const replacement=response.headers.get('set-cookie');if(replacement)cookie=replacement.split(';')[0];return response;
  };
  assert.equal((await request('/ui/session',{})).status,200);assert(cookie);
  const fetchImpl=async(url,options={})=>request(new URL(url).pathname+new URL(url).search,options.body===undefined?undefined:JSON.parse(options.body),options.method);
  const makeClient=()=>new BackendClient(origin,()=> 'fixture-only-unused-owner-token'.padEnd(64,'x'),fetchImpl);let client=makeClient();
  const session=await client.createSession('Native main-process restoration');const catalogue=await client.graphs(),definition=catalogue.graphs.find(item=>item.id==='fixture.read');assert(definition?.executable);
  const run=await client.graphRun(session.id,definition.id,definition.revision,'fixture.read');
  const graph=await until(async()=>{const value=await client.graph(run.id);return value.run.state==='completed'&&value;},'Read-only native graph completion');
  assert.equal(graph.checkpoint.nodes[0].output.content,content);
  const events=await client.graphEvents(run.id,0);assert(!JSON.stringify(events).includes('model_call.started'));
  const beforeCreate=await (await request('/ui/workspaces')).json();
  assert.equal(beforeCreate.workspaces.length,1,'The second root must have no managed profile before browser Create');
  const created=await request('/ui/workspaces/create',{root:second});assert.equal(created.status,200);
  const initialPeer=await profileInfo(second);await remember(initialPeer);client=makeClient();
  assert.notEqual(initialPeer.process_id,original.process_id);assert.equal((await client.workspace()).root,await fs.realpath(second));
  assert.equal(initialPeer.started,false,'Browser Create must have already started the new profile');
  assert.equal(initialPeer.agent_execution,'process-code','Fresh profile must inherit the active native execution mode');
  assert.equal(initialPeer.workspace_edits,'approved','Fresh profile must inherit the active native edit policy');
  const catalogueBefore=await (await request('/ui/workspaces')).json();assert.equal(catalogueBefore.workspaces.length,2);
  const firstId=catalogueBefore.workspaces.find(item=>path.resolve(item.root)===path.resolve(first)).workspace_id;
  const secondId=catalogueBefore.workspaces.find(item=>path.resolve(item.root)===path.resolve(second)).workspace_id,cookieBeforeCatalogue=cookie;
  const [firstCatalogue,secondCatalogue]=await Promise.all([request('/ui/workspaces/sessions?workspace_id='+encodeURIComponent(firstId)),request('/ui/workspaces/sessions?workspace_id='+encodeURIComponent(secondId))]);
  assert.equal(firstCatalogue.status,200);assert.equal(secondCatalogue.status,200);assert.equal(cookie,cookieBeforeCatalogue,'Expanding workspaces must not replace the browser cookie');
  assert.equal((await firstCatalogue.json()).sessions[0].id,session.id);assert.deepEqual((await secondCatalogue.json()).sessions,[]);assert.equal((await (await request('/ui/workspaces')).json()).selected_workspace_id,secondId);
  assert.equal((await request('/ui/workspaces/sessions?workspace_id=windows-local-file-v1:missing')).status,404);

  // Seed native conversation history on the selected peer without issuing a run.
  const peerArchive={format:'xmind.session',version:2,session:{title:'Peer history across owner replacement',agent:null},messages:[
    {role:'user',data:{content:'Keep this exact peer history.\n'}},
    {role:'assistant',data:{content:'Peer history with café 雪.\n'}}
  ]};
  const peerSession=await client.importSession(peerArchive);
  const peerHistory=await client.history(peerSession.id);
  assert.deepEqual(peerHistory.map(({role,data})=>({role,data})),peerArchive.messages);
  const boundPeerCookie=cookie,retiredPeer=owners.get(initialPeer.process_id);
  await retireOwned(retiredPeer);

  const unavailable=await request('/ui/session',{});
  assert.equal(unavailable.status,502,'The stale binding must fail closed before there is a ready replacement');
  assert(!unavailable.headers.has('set-cookie')&&cookie===boundPeerCookie,'The browser must keep its old cookie while the peer is unavailable');

  const replacementPeer=await profileInfo(second);await remember(replacementPeer);
  const replacementPeerBirth=owners.get(replacementPeer.process_id).process_birth;
  assert.equal(replacementPeer.started,true,'Only the explicit profile attach should start the replacement');
  assert.notEqual(replacementPeer.process_id,initialPeer.process_id);
  assert.notEqual(replacementPeerBirth,retiredPeer.process_birth);
  assert.equal(replacementPeer.profile_directory,initialPeer.profile_directory);
  assert.equal(replacementPeer.workspace,initialPeer.workspace);
  assert.equal(replacementPeer.agent_execution,initialPeer.agent_execution);
  assert.equal(replacementPeer.workspace_edits,initialPeer.workspace_edits);

  const recovered=await request('/ui/session',{});
  assert.equal(recovered.status,200,'The surviving browser must recover while presenting its old peer cookie');
  assert.deepEqual(await recovered.json(),{connected:true});
  assert(recovered.headers.has('set-cookie')&&cookie!==boundPeerCookie,'Recovery must issue a fresh host cookie');
  const rejected=await request('/ui/workspaces',undefined,'GET',boundPeerCookie);
  assert.equal(rejected.status,401,'The retired peer cookie must no longer authorize workspace reads');
  assert(!rejected.headers.has('set-cookie'));
  assert.equal((await inspect(original.process_id)).process_birth,original.process_birth,'Peer recovery must leave the browser host alive');

  // Restore the browser's remembered workspace through its ordinary select route.
  const hostCookie=cookie;
  const reselected=await request('/ui/workspaces/select',{workspace_id:secondId});
  assert.equal(reselected.status,200);
  assert(reselected.headers.has('set-cookie')&&cookie!==hostCookie&&cookie!==boundPeerCookie,'Restored workspace needs a fresh peer cookie');
  client=makeClient();
  assert.equal((await client.workspace()).root,await fs.realpath(second));
  assert.equal((await (await request('/ui/workspaces')).json()).selected_workspace_id,secondId);
  assert((await client.sessions()).some(item=>item.id===peerSession.id&&item.title===peerArchive.session.title));
  assert.deepEqual(await client.history(peerSession.id),peerHistory,'The replacement peer must restore the exact message IDs, order and data');
  assert.deepEqual(await client.runs(peerSession.id),[],'Reconnecting the view must not create or replay a run');

  // Re-select a replaced destination while the browser is still bound to the live host workspace.
  const cachedPeerCookie=cookie;
  const selectedSource=await request('/ui/workspaces/select',{workspace_id:firstId});
  assert.equal(selectedSource.status,200);
  assert(selectedSource.headers.has('set-cookie')&&cookie!==cachedPeerCookie);
  const sourceCookie=cookie;
  const cachedPeer=owners.get(replacementPeer.process_id);
  await retireOwned(cachedPeer);
  const unavailableSelection=await request('/ui/workspaces/select',{workspace_id:secondId});
  assert.equal(unavailableSelection.status,503,'Selecting the unavailable cached destination must fail');
  assert(!unavailableSelection.headers.has('set-cookie')&&cookie===sourceCookie,'An unavailable destination must leave the source browser session intact');
  const stillOnSource=await request('/ui/workspaces');
  assert.equal(stillOnSource.status,200);
  assert.equal((await stillOnSource.json()).selected_workspace_id,firstId);
  assert.deepEqual(await client.graph(run.id),graph);

  const destinationPeer=await profileInfo(second);await remember(destinationPeer);
  const destinationPeerBirth=owners.get(destinationPeer.process_id).process_birth;
  assert.equal(destinationPeer.started,true,'Failed selection must leave starting the destination to explicit profile attach');
  assert.notEqual(destinationPeer.process_id,cachedPeer.process_id);
  assert.notEqual(destinationPeerBirth,cachedPeer.process_birth);
  for(const field of ['profile_directory','workspace','agent_execution','workspace_edits'])assert.equal(destinationPeer[field],replacementPeer[field]);

  const selectedDestination=await request('/ui/workspaces/select',{workspace_id:secondId});
  assert.equal(selectedDestination.status,200,'Selection must reconnect a cached destination with a verified ready owner');
  assert(selectedDestination.headers.has('set-cookie')&&cookie!==sourceCookie&&cookie!==cachedPeerCookie,'Selection must issue a fresh destination cookie');
  client=makeClient();
  assert.equal((await client.workspace()).root,await fs.realpath(second));
  assert.equal((await (await request('/ui/workspaces')).json()).selected_workspace_id,secondId);
  assert.deepEqual(await client.history(peerSession.id),peerHistory,'Selecting the new destination owner must restore the exact prior history');
  assert.deepEqual(await client.runs(peerSession.id),[],'Selecting the new owner must create no runs');
  for(const staleCookie of [cachedPeerCookie,sourceCookie]){
    const stale=await request('/ui/workspaces',undefined,'GET',staleCookie);
    assert.equal(stale.status,401,'Old browser bindings must stay revoked after selecting the new owner');
    assert(!stale.headers.has('set-cookie'));
  }

  // Connect to a profiled root through Create while the browser is on the process-code peer.
  const preexisting=await profileInfo(third,['--agent-execution','thread','--read-only']);await remember(preexisting);
  assert.equal(preexisting.started,true);
  assert.equal(preexisting.agent_execution,'thread');assert.equal(preexisting.workspace_edits,'read_only');
  assert.equal((await request('/ui/workspaces/create',{root:third})).status,200);
  client=makeClient();
  assert.equal((await client.workspace()).root,await fs.realpath(third));
  const reused=await profileInfo(third);
  assert.equal(reused.started,false);
  assert.equal(reused.process_id,preexisting.process_id);
  assert.equal((await inspect(reused.process_id)).process_birth,owners.get(preexisting.process_id).process_birth);
  assert.equal(reused.agent_execution,'thread','Create must preserve the existing native execution mode');
  assert.equal(reused.workspace_edits,'read_only','Create must preserve the existing native edit policy');

  assert.equal((await request('/ui/workspaces/select',{workspace_id:firstId})).status,200);
  client=makeClient();
  assert.deepEqual(await client.graph(run.id),graph);
  // Replacing the prebuilt asset directory is an explicit managed web update.
  await fs.cp(assets,replacementAssets,{recursive:true});const replacement=await launch(replacementAssets);await remember(replacement);
  assert.equal(replacement.url,original.url);assert.notEqual(replacement.process_id,original.process_id);
  const exited=await cli(['admin','observe-owner-exit',String(original.process_id),original.process_birth,'10000']);assert.equal(exited.exited,true);owners.delete(original.process_id);
  await until(async()=>{try{return (await request('/ui/session',{})).status===200;}catch{return false;}},'Automatic cookie recovery');
  client=makeClient();
  assert((await client.sessions()).some(item=>item.id===session.id&&item.title==='Native main-process restoration'));
  assert.deepEqual(await client.graph(run.id),graph);assert.equal((await (await request('/ui/workspaces')).json()).workspaces.length,3);
  assert.equal((await inspect(destinationPeer.process_id)).process_birth,destinationPeerBirth,'The other workspace owner must survive the main-host handoff');
  assert.equal((await inspect(preexisting.process_id)).process_birth,owners.get(preexisting.process_id).process_birth,'The preexisting workspace owner must survive the main-host handoff');
  const after=await verifyNativeWebRuntime(runtime);assert.equal(after.manifestSha256,verified.manifestSha256);
  console.log(JSON.stringify({passed:true,scope:'Actual main-process FastAPI, standard SDK workspace routing, Create profile policy, active and cached peer recovery, and managed handoff; zero-model graph; no rendered UI claim',url:replacement.url,initialOwner:original.process_id,replacementOwner:replacement.process_id,previousPeerOwner:initialPeer.process_id,activeReconnectPeerOwner:replacementPeer.process_id,peerOwner:destinationPeer.process_id,peerSession:peerSession.id,preexistingOwner:preexisting.process_id,session:session.id,root:run.id,paidInference:false,neverReplay:true}));passed=true;
}finally{
  if(passed){for(const record of [...owners.values()])await retireOwned(record);
    const resolved=await fs.realpath(root),parent=await fs.realpath(path.join(repository,'build/skill-state-native'));assert.equal(path.dirname(resolved),parent);assert(path.basename(resolved).startsWith('ewc-'));
    await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Remove-Item -LiteralPath '"+resolved.replaceAll("'","''")+"' -Recurse -Force"],{env,windowsHide:true});
  }else console.error('Native web fixture and exact owned identities preserved:',JSON.stringify({root,owners:[...owners.values()]}));
}

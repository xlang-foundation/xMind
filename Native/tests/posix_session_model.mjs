// Exercise the production POSIX web owner against an isolated database.
// No provider calls are required. Pass executable, modules, stdlib, UI,
// workspace, packages and browser module directory, in that order. Optionally supply a second existing project root.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile,rm,stat,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
const [program,modules,stdlib,assets,root,packages,browser,secondary]=process.argv.slice(2);
const fresh=()=>randomBytes(24).toString('hex');
const db=resolve('model-'+fresh()+'.sqlite'),key=fresh(),token=fresh();
const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key'};
const locked={code:'provider_key_unavailable',detail:'xMind could not unlock the saved provider key. Restore access to the key or save it again in Settings, then retry.'};
async function checkDiagnostics(){
 const peer=createServer((req,res)=>{
  req.resume();
  assert.equal(req.url,'/v1/provider/profiles/models');
  assert.equal(req.method,'POST');
  res.writeHead(409,{'Content-Type':'application/json'});
  res.end(JSON.stringify({code:locked.code,detail:key,provider_error_code:token}));
 });
 peer.listen(0,'127.0.0.1');
 await once(peer,'listening');
 try{
  const child=spawn(program,['--port',String(peer.address().port),'profile-models','local','openai.compatible','1'],
    {env,stdio:['ignore','pipe','pipe'],timeout:10000});
  let out='',err='';
  child.stdout.on('data',chunk=>out+=chunk);
  child.stderr.on('data',chunk=>err+=chunk);
  const [status]=await once(child,'close');
  assert.ok(![key,token].some(secret=>(out+err).includes(secret)));
  assert.equal(status,1);assert.equal(out,'');
  assert.deepEqual(JSON.parse(err.split(/\r?\n/)[0]),locked);
 }finally{peer.close();peer.closeAllConnections();}
}
await checkDiagnostics();
let session,secondarySession,secondaryDb,consoleSession,otherSession;
if(secondary){
 const info=await stat(secondary,{bigint:true});
 secondaryDb=db+'.posix-local-file-v1:'+info.dev+':'+info.ino+'.sqlite';
 await writeFile(db+'.json',JSON.stringify([secondary]),{flag:'wx',mode:0o600});
}
const material=randomBytes(64);
const unlock=()=>writeFile(db+'.key',material,{flag:'wx',mode:0o600});
await unlock();
try{
 for(let pass=0;pass<2;pass++){
  const server=spawn(program,['serve',...(secondary?['--web-workspaces',db+'.json']:[]),'--db',db,'--modules',modules,'--stdlib',stdlib,'--workspace',root,
   '--web-assets',assets,'--web-packages',packages,'--web-module-dir',browser,'--web-port','0','--port','0',
   '--web-provider-base','https://127.0.0.1:1/v1','--web-commands','approved'],{env,stdio:['ignore','pipe','pipe']});
  let streamError=false,buffer='';
  server.stderr.on('data',chunk=>{
   buffer+=chunk;
   if(/Exception in ASGI application|asyncio\.exceptions\.CancelledError/.test(buffer))streamError=true;
   buffer=buffer.slice(-80);
  });
  const done=once(server,'close');
  try{
   let origin,primaryWorkspace;
   const port=await new Promise((ok,fail)=>{
    let data='';
    const timer=setTimeout(()=>fail(Error('startup timeout')),12000);
    done.then(()=>{clearTimeout(timer);fail(Error('server exited'));});
    server.stdout.on('data',x=>{
     data+=x;
     const match=data.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
     origin=data.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
     if(match&&origin){clearTimeout(timer);ok(match[1]);}
    });
   });
   const api=async(path,body,status=path==='sessions'?201:200)=>{
    const res=await fetch('http://127.0.0.1:'+port+'/v1/'+path,{method:body?'POST':'GET',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    const raw=await res.text();
    assert.ok(!raw.includes(key)&&!raw.includes(token));
    assert.equal(res.status,status,path+' HTTP '+res.status);
    return JSON.parse(raw);
   };
   assert.equal((await api('health')).session_model_selection,true);
   const binding={provider_profile_id:'local',expected_provider_revision:1};
   const change=(model_id,expected_revision)=>({...binding,model_id,expected_revision});
   if(!pass){
    const missing=spawnSync(program,['--port',port,'exec','--workspace',root,'--stdin','--jsonl','--protocol','1'],
      {env,input:JSON.stringify({request_id:'missingProvider',prompt:'Read the project.'}),encoding:'utf8',timeout:10000});
    assert.equal(missing.status,1);
    assert.equal(missing.stdout,'');
    assert.equal(missing.stderr.trim(),'provider_not_configured (request missingProvider)');
    console.log('CLI missing provider rejected before admission');
    const configure=async()=>api('provider/profiles',{id:'local',route_id:'openai.compatible',model:'original',api_key:key,activate:true,expected_revision:0});
    if(secondary)await configure();
    else{
     // Use a separate on-disk parent database. A restart must not turn
     // an offline lookup into a second submission after setup.
     const {DatabaseSync}=await import('node:sqlite');
     const {applicationStore}=await import('../../Tools/application-store-v1.mjs');
     const Ajv=createRequire(import.meta.url)('../../extensions/vscode/node_modules/ajv');
     const validate=new Ajv({strict:false}).compile(JSON.parse(await readFile(new URL('../../doc/watch-v1.schema.json',import.meta.url),'utf8')));
     const hostFile=db+'.host';
     const open=async task=>{
      const parent=new DatabaseSync(hostFile);
      try{return await task(applicationStore(parent,{backend:'fixture',caller:'editor',workspace:root,validate}));}
      finally{parent.close();}
     };
     const request_id='setupRecovery',connection={program:resolve(program),port:Number(port),token};
     const rejected=await open(store=>store.start(connection,{request_id,prompt:'/server'}));
     assert.deepEqual(rejected,{code:1,providerError:'provider_not_configured',admitted:false});
     assert.deepEqual(await api('sessions',undefined,200),[]);
     await assert.rejects(open(store=>store.retryProvider(connection,request_id)),{code:'provider_not_configured'});
     assert.deepEqual(await open(store=>store.resume({},request_id)),rejected);
     await configure();
     assert.deepEqual(await open(store=>store.resume({},request_id)),rejected);
     assert.deepEqual(await api('sessions',undefined,200),[]);
     const recovered=await open(store=>store.retryProvider(connection,request_id));
     assert.equal(recovered.terminal,'run.completed');
     assert.equal((await open(store=>store.resume({},request_id))).terminal,'run.completed');
     const sessions=await api('sessions',undefined,200);
     assert.equal(sessions.length,1);
     const runs=await api('sessions/'+sessions[0].id+'/runs');
     assert.deepEqual(runs.map(row=>row.id),[recovered.checkpoint.run_id]);
     console.log('Reopened host recovered one local run after provider selection');
    }
    session=(await api('sessions',{title:'Model selection'})).id;
   }
   if(secondary){
    let cookie='';
    const web=async(path,body,scope,status=200,credential=cookie)=>{
     const res=await fetch(origin+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(5000),
      headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',
       ...(credential?{Cookie:credential}:{}),...(scope?{'X-XMind-Workspace':scope}:{})},body:JSON.stringify(body)});
     assert.equal(res.status,status,path+' HTTP '+res.status);
     const next=res.headers.get('set-cookie');
     if(next)cookie=next.split(';')[0];
     const raw=await res.text();
     assert.ok(!raw.includes(key)&&!raw.includes(token));
     return JSON.parse(raw);
    };
    await web('/ui/session',{});
    const catalogue=await web('/ui/workspaces');
    assert.equal(catalogue.require_workspace_header,true);
    const first=catalogue.selected_workspace_id;primaryWorkspace=first;
    const second=catalogue.workspaces.find(w=>w.workspace_id!==first).workspace_id;
    assert.equal(catalogue.workspaces.length,2);
    const old=cookie;
    await web('/ui/workspaces/select',{workspace_id:second});
    assert.ok(cookie&&cookie!==old);
    await web('/v1/sessions',undefined,first,401,old);
    await web('/v1/sessions',{title:'Wrong workspace'},first,409);
    await web('/v1/sessions',{title:'Missing workspace'},undefined,409);
    assert.equal((await web('/v1/provider/profiles',undefined,second)).active,'local');
    const list=async id=>(await web('/ui/workspaces/sessions?workspace_id='+id)).sessions;
    assert.equal((await list(second)).length,pass*2);
    if(!pass){
     secondarySession=(await web('/v1/sessions',{title:'Second workspace'},second,201)).id;
     await web('/v1/sessions/'+secondarySession+'/model',change('secondary-model',0),second);
    }
    assert.ok((await list(second)).some(row=>row.id===secondarySession));
    assert.ok(!(await list(first)).some(row=>row.id===secondarySession));
    assert.equal((await web('/v1/sessions/'+secondarySession+'/model',undefined,second)).selected.model_id,'secondary-model');
    await web('/ui/workspaces/select',{workspace_id:first});
    await web('/v1/sessions',{title:'Stale second tab'},second,409);
    assert.equal((await web('/v1/workspace',undefined,first)).workspace_id,first);
    const cli=(workspace,args,denied=false)=>{
     const r=spawnSync(program,['--port',port,'--workspace',workspace,...args],
      {env,timeout:8000,encoding:'utf8'});
     assert.ifError(r.error);
     for(const value of [r.stdout,r.stderr])assert.ok(!value.includes(key)&&!value.includes(token));
     if(denied){assert.ok(r.status>0);assert.equal(r.stdout,'');return;}
     assert.equal(r.status,0,r.stderr);
     return JSON.parse(r.stdout);
    };
    const caps=cli(secondary,['capabilities','--json']);
    assert.equal(caps.workspace.workspace_id,second);
    assert.equal(cli(root,['capabilities','--json']).workspace.workspace_id,first);
    if(!pass)consoleSession=cli(secondary,['create-session','CLI secondary 雪']).id;
    const temporary=cli(secondary,['create-session','Disposable CLI fixture']).id;
    assert.ok(temporary&&temporary!==consoleSession&&temporary!==secondarySession);
    assert.ok((await list(second)).some(row=>row.id===temporary));
    assert.deepEqual(cli(secondary,['delete-session',temporary]),{deleted:true,session_id:temporary});
    cli(process.cwd(),['create-session','Unregistered'],true);
    const ids=rows=>rows.map(s=>s.id).sort();
    assert.deepEqual(ids(cli(secondary,['sessions','--json'])),[secondarySession,consoleSession].sort());
    assert.deepEqual(ids(await list(second)),[secondarySession,consoleSession].sort());
    const primary=pass?[session,otherSession].sort():[session];
    assert.deepEqual(ids(cli(root,['sessions','--json'])),primary);
    assert.deepEqual(ids(await list(first)),primary);
    assert.equal((await web('/v1/workspace',undefined,first)).workspace_id,first);
    const mounted='/v1/console-workspaces/'+second+'/v1/sessions';
    for(const [headers,status] of [[{},401],[{Authorization:'Bearer '+token,Origin:origin},403]]){
     const r=await fetch('http://127.0.0.1:'+port+mounted,{headers,signal:AbortSignal.timeout(5000)});
     assert.equal(r.status,status);await r.text();
    }
    await web(mounted,undefined,first,404);
    console.log('Workspace isolation and stale cookie/header checks passed',pass);
   }
   assert.deepEqual(await api('browser',{action:'status',session}),{connected:false});
   await api('browser',{action:'status',session:'unknown_browser_session'},404);
   const path='sessions/'+session+'/model';
   if(!pass){
    assert.equal((await api(path)).revision,0);
    await api(path,change('invalid model',0),400);
    await api(path,change('prefix-'+key,0),400);
    await api(path,{...change('next',0),expected_provider_revision:0},409);
    await api(path,change('next',0));
    await api(path,change(null,0),409);
    const other=await api('sessions',{title:'Independent conversation'});
    otherSession=other.id;
    assert.equal((await api('sessions/'+other.id+'/model')).selected,null);
   }
   const state=await api(path);
   assert.deepEqual(state,{session_id:session,revision:1,editable:true,
     selected:{model_id:'next',provider_profile_id:'local',provider_route_id:'openai.compatible'}});
   await api('runs',{session_id:session,prompt:'stale selection',...binding,model_id:'original'},409);
   await api('runs',{session_id:session,prompt:'unbound selection'},409);
   assert.deepEqual(await api('sessions/'+session+'/runs'),[]);
   if(pass){
    // Disable only this fixture's key. Local help must still enforce the
    // session selection and profile revision without decrypting a credential.
    await rm(db+'.key');
    const local={session_id:session,prompt:'/server',...binding,model_id:'next'};
    await api('runs',{...local,model_id:'original'},409);
    await api('runs',{...local,expected_provider_revision:0},409);
    await api('runs',{session_id:session,prompt:'/server'},409);
    assert.deepEqual(await api('runs',{...local,prompt:'ordinary model request'},409),locked);
    assert.deepEqual(await api(path,change('other',1),409),locked);
    const discovery={id:'local',route_id:'openai.compatible',expected_revision:1};
    assert.deepEqual(await api('provider/profiles/models',discovery,409),locked);
    const inspect=(args,input='')=>{
     const result=spawnSync(program,['--port',port,...args],{cwd:root,input,env:{...env,XMIND_CLI_OUTPUT:'json'},timeout:10000,encoding:'utf8'});
     assert.ifError(result.error);
     const output=result.stdout+result.stderr;
     assert.ok(!output.includes(key)&&!output.includes(token)&&!output.includes(db+'.key'));
     assert.equal(result.status,1,args[0]+' exit');
     return result;
    };
    for(const args of [['provider-models'],['profile-models','local','openai.compatible','1']]){
     const rejected=inspect(args);
     assert.equal(rejected.stdout,'');
     assert.deepEqual(JSON.parse(rejected.stderr.split(/\r?\n/)[0]),locked);
    }
    const records=inspect(['chat',session],'/provider-models\nordinary model request\n/exit\n')
      .stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
    const rejected=records.find(row=>row.type==='provider_models_rejected');
    assert.equal(rejected.http_status,409);
    assert.deepEqual(rejected.error,locked);
    const admission=records.find(row=>row.type==='run_rejected');
    assert.equal(admission.http_status,409);
    assert.deepEqual(admission.error,locked);
    await api('provider/profiles/models',{...discovery,id:'new'},400);
    assert.deepEqual(await api(path),state);
    assert.deepEqual(await api('sessions/'+session+'/runs'),[]);
    const run=await api('runs',local,202);
    let result;
    for(let i=0;i<100;i++){
     result=await api('runs/'+run.id);
     if(!['queued','running'].includes(result.state))break;
     await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.equal(result.state,'completed');
    // Replay a completed turn through the real browser transport. Alternate
    // clean EOF and early disconnects, then check the original run survived.
    const login=await fetch(origin+'/ui/session',{method:'POST',body:'{}',
     headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},
     signal:AbortSignal.timeout(5000)});
    assert.equal(login.status,200);
    await login.arrayBuffer();
    const headers={Cookie:login.headers.get('set-cookie').split(';')[0],'Sec-Fetch-Site':'same-origin'};
    if(secondary)headers["X-XMind-Workspace"]=primaryWorkspace;
    for(let index=0;index<8;index++){
     const feed=await fetch(origin+'/v1/runs/'+run.id+'/events/stream?after=0',{
      headers,signal:AbortSignal.timeout(5000)});
     assert.equal(feed.status,200);
     assert.match(feed.headers.get('content-type'),/^text\/event-stream/);
     if(index%2)await feed.body.cancel();
     else assert.match(await feed.text(),/run\.completed/);
    }
    assert.equal((await api('runs/'+run.id)).state,'completed');
    const reset=await api(path,change(null,1));
    assert.equal(reset.selected,null);assert.equal(reset.revision,2);
    await api('runs',{session_id:session,prompt:'stale after reset',...binding,model_id:'next'},409);
    const inbox='sessions/'+session+'/inbox';
    const head=await api(inbox,{content:'Explain this project.'},202);
    const tail=await api(inbox,{content:'/server'},202);
    let items;
    for(let i=0;i<100;i++){
     items=(await api(inbox)).items.filter(item=>item.state==='queued');
     if(items[0]?.hold_reason)break;
     await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.deepEqual(items.map(item=>[item.id,item.hold_reason]),
     [[head.id,'provider_key_unavailable'],[tail.id,'earlier_prompt']]);
    const cancelled=await fetch('http://127.0.0.1:'+port+'/v1/'+inbox+'/'+head.id,
     {method:'DELETE',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
    assert.equal(cancelled.status,204);
    for(let i=0;i<60;i++){
     items=(await api(inbox)).items;
     if(items.some(item=>item.id===tail.id&&item.state==='claimed'))break;
     await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.ok(items.some(item=>item.id===tail.id&&item.state==='claimed'));
    assert.equal((await api('sessions/'+session+'/runs')).length,2);
    await unlock();
    const after=inspect(['provider-models']);
    assert.match(after.stderr,/HTTP 502/);
    assert.doesNotMatch(after.stderr,/provider_key_unavailable/);
    assert.equal((await api('sessions/'+session+'/runs')).length,2);
    console.log('CLI locked-key diagnostic, rejected admission and saved-key recovery passed');
   }
   assert.equal((await api('provider/profiles')).profiles[0].model,'original');
  }finally{
   if(server.exitCode===null&&server.signalCode===null)server.kill();
   await done;
  }
  assert.equal(streamError,false,'ASGI raised an exception during stream teardown');
 }
 console.log('POSIX session model persistence, isolation, conflicts, reset and redaction passed');
}finally{
 for(const file of [db,secondaryDb,db+'.host'].filter(Boolean))
  for(const suffix of ['','-wal','-shm','.key','.json','-journal','.backend-lock'])await rm(file+suffix,{force:true});
}

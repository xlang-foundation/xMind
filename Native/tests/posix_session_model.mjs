// Exercise the production POSIX web owner against an isolated database.
// No provider calls are required. Pass executable, modules, stdlib, UI,
// workspace, packages and browser module directory, in that order.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {rm,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const [program,modules,stdlib,assets,root,packages,browser]=process.argv.slice(2);
const fresh=()=>randomBytes(24).toString('hex');
const db=resolve('model-'+fresh()+'.sqlite'),key=fresh(),token=fresh();
const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key'};
let session;
await writeFile(db+'.key',randomBytes(64),{flag:'wx',mode:0o600});
try{
 for(let pass=0;pass<2;pass++){
  const server=spawn(program,['serve','--db',db,'--modules',modules,'--stdlib',stdlib,'--workspace',root,
   '--web-assets',assets,'--web-packages',packages,'--web-module-dir',browser,'--web-port','0','--port','0',
   '--web-provider-base','https://127.0.0.1:1/v1','--web-commands','approved'],{env,stdio:['ignore','pipe','ignore']});
  const done=once(server,'close');
  try{
   const port=await new Promise((ok,fail)=>{
    let data='';
    const timer=setTimeout(()=>fail(Error('startup timeout')),12000);
    done.then(()=>{clearTimeout(timer);fail(Error('server exited'));});
    server.stdout.on('data',x=>{
     data+=x;
     const match=data.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
     if(match&&data.includes('Browser listening')){clearTimeout(timer);ok(match[1]);}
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
    await api('provider/profiles',{id:'local',route_id:'openai.compatible',model:'original',api_key:key,activate:true,expected_revision:0});
    session=(await api('sessions',{title:'Model selection'})).id;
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
    const locked={code:'provider_key_unavailable',detail:'xMind could not unlock the saved provider key. Restore access to the key or save it again in Settings, then retry.'};
    assert.deepEqual(await api('runs',{...local,prompt:'ordinary model request'},409),locked);
    assert.deepEqual(await api(path,change('other',1),409),locked);
    const discovery={id:'local',route_id:'openai.compatible',expected_revision:1};
    assert.deepEqual(await api('provider/profiles/models',discovery,409),locked);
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
   }
   assert.equal((await api('provider/profiles')).profiles[0].model,'original');
  }finally{
   if(server.exitCode===null&&server.signalCode===null)server.kill();
   await done;
  }
 }
 console.log('POSIX session model persistence, isolation, conflicts, reset and redaction passed');
}finally{
 for(const suffix of ['','-wal','-shm','.key','-journal','.backend-lock'])await rm(db+suffix,{force:true});
}

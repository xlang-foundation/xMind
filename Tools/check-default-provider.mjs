// POSIX integration check. Use only a disposable local database and test key.
// No discovery call, prompt, model request or workspace write.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,realpathSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';

const [exe,runtime,assets,workspace]=process.argv.slice(2).map(p=>realpathSync(p));
assert.ok(['linux','darwin'].includes(process.platform));
const scheme=process.platform==='darwin'?'macos-keyfile-aes256-hmac-v2':'linux-keyfile-aes256-gcm-v1';
assert.ok(readFileSync(exe).includes(scheme),
  'The fixture requires a build supporting file-based test credentials');
const db=join(process.cwd(),'default-provider-'+randomUUID()+'.sqlite');
const key=db+'.key',secret=randomBytes(32).toString('hex');
const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.cwd(),LANG:'en_US.UTF-8',
  XMIND_AUTH_TOKEN:randomBytes(32).toString('hex'),XMIND_CREDENTIAL_KEY_FILE:key};

async function check(file,base,inspect,edits=false){
  const child=spawn(exe,['serve','--db',file,'--modules',runtime==='/'?runtime:join(runtime,'modules'),'--stdlib',join(runtime,'stdlib'),
    '--workspace',workspace,'--web-assets',assets,'--web-module-dir',join(runtime,'web'),
    '--web-packages',join(runtime,'packages'),...(edits?['--workspace-edits','approved']:[]),'--port','0','--web-port','0',
    ...(base?['--web-provider-base',base]:[])],{env,stdio:['ignore','pipe','ignore']});
  const stopped=new Promise(done=>child.once('close',done));
  let timer;
  try{
    const port=await new Promise((resolve,reject)=>{
      let text='';
      timer=setTimeout(()=>reject(Error('No native server receipt')),15000);
      child.once('error',reject);
      stopped.then(()=>reject(Error('Early server exit')));
      child.stdout.on('data',chunk=>{
        text+=chunk;
        const api=text.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if(api&&text.includes('Browser listening on '))resolve(api[1]);
      });
    });
    clearTimeout(timer);
    const read=async(route='provider/profiles')=>{
      const result=await fetch('http://127.0.0.1:'+port+'/v1/'+route,{
        headers:{Authorization:'Bearer '+env.XMIND_AUTH_TOKEN},signal:AbortSignal.timeout(5000)});
      const text=await result.text();
      assert.ok(!text.includes(secret)&&!text.includes(env.XMIND_AUTH_TOKEN));
      assert.equal(result.status,200);
      return JSON.parse(text);
    };
    const capabilities=async()=>{
      const health=await read('health');
      assert.equal(health.provider_profile_admission,true);
      assert.equal(health.file_edit_proposals,edits);
      assert.ok(!health.dev_servers&&!health.server_browser_checks&&!health.mcp_access_control);
      return health;
    };
    await inspect(read,port,capabilities);
    await capabilities();
  }finally{
    clearTimeout(timer);
    if(child.pid&&child.exitCode===null&&child.signalCode===null)child.kill();
    await stopped;
  }
}

process.umask(0o077);
writeFileSync(key,randomBytes(64),{flag:'wx',mode:0o600});
try{
  let saved;
  await check(db,null,async(read,port,capabilities)=>{
    assert.equal((await capabilities()).agent_execution,false);
    const fresh=await read();
    assert.equal(fresh.active,'');assert.deepEqual(fresh.profiles,[]);
    assert.deepEqual(fresh.routes,[{id:'openai.compatible',provider:'cantorserve',wire:'chat-completions',discovery:true}]);
    const result=spawnSync(exe,['--port',port,'save-profile','fixture','openai.compatible','fixture-model','0','FIXTURE_KEY','--activate'],
      {env:{...env,FIXTURE_KEY:secret},timeout:15000,encoding:'utf8'});
    assert.equal(result.status,0);assert.ok(!result.stdout.includes(secret)&&!result.stderr.includes(secret));
    saved=await read();
    assert.equal(saved.active,'fixture');assert.equal(saved.profiles[0].provider,'cantorserve');
    assert.equal(saved.profiles[0].model,'fixture-model');
  });
  let encrypted=false;
  for(const suffix of ['','-wal'])if(existsSync(db+suffix)){
    const bytes=readFileSync(db+suffix);
    assert.ok(!bytes.includes(secret));
    encrypted ||= bytes.includes(scheme);
  }
  assert.ok(encrypted,'The selected storage mode was not recorded');
  await check(db,null,async(read,port,capabilities)=>{
    assert.deepEqual(await read(),saved);
    assert.equal((await capabilities()).agent_execution,true);
  });
  await check(db,null,async read=>assert.deepEqual(await read(),saved),true);
  await check(db+'.other','https://fixture.invalid/v1',async read=>{
    const fresh=await read();
    assert.equal(fresh.routes.length,1);assert.equal(fresh.routes[0].provider,'openai-compatible');
    assert.deepEqual(fresh.profiles,[]);
  });
  console.log('Default CantorServe, CLI profile persistence and explicit endpoint override passed');
}finally{
  for(const file of [db,db+'.other'])for(const suffix of ['','-wal','-shm','.backend-lock','-journal'])
    rmSync(file+suffix,{force:true});
  rmSync(key,{force:true});
}

// An embedding caller uses only the executable, stdin/stdout and process status.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {rm} from 'node:fs/promises';
import {resolve} from 'node:path';
const [program,modules,stdlib]=process.argv.slice(2);
const db=resolve('cli-'+randomBytes(12).toString('hex')+'.sqlite');
const token=randomBytes(32).toString('hex');
const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key'};
const server=spawn(program,['serve','--db',db,'--modules',modules,'--stdlib',stdlib,'--port','0'],{env,stdio:['ignore','pipe','pipe']});
const closed=once(server,'close');
let output='',errors='';
server.stderr.on('data',chunk=>errors+=chunk);
try{
  const port=await new Promise((accept,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Backend did not start')),12000);
    server.stdout.on('data',chunk=>{
      output+=chunk;
      const match=output.match(/listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if(match){clearTimeout(timeout);accept(match[1]);}
    });
    closed.then(()=>{clearTimeout(timeout);reject(Error('Backend stopped '+errors));},reject);
  });
  function invoke(args,code=0,auth=token){
    const child=spawnSync(program,['--port',port,...args],{encoding:'utf8',timeout:8000,
      env:{...env,XMIND_AUTH_TOKEN:auth,XMIND_CLI_OUTPUT:'human'},input:''});
    assert.ifError(child.error);
    assert.equal(child.status,code,child.stderr);
    assert.ok(!child.stdout.includes(token)&&!child.stderr.includes(token));
    if(code){assert.equal(child.stdout,'');return;}
    assert.ok(!child.stdout.includes('\x1b'));
    return JSON.parse(child.stdout);
  }
  const caps=invoke(['capabilities','--json']);
  assert.equal(caps.schema_version,1);
  assert.equal(caps.backend_api,'v1');
  assert.equal(caps.status,'ok');
  assert.equal(caps.features.agent_execution,false);
  assert.deepEqual(caps.json_commands,['capabilities','sessions','status']);
  assert.deepEqual(invoke(['sessions','--json']),[]);
  invoke(['capabilities'],2);
  invoke(['capabilities','--json'],3,randomBytes(32).toString('hex'));
  assert.deepEqual(invoke(['sessions','--json']),[]);
  const session=invoke(['create-session','Terminal caller 雪']);
  assert.equal(invoke(['sessions','--json'])[0].id,session.id);
  invoke(['status','no-such-run','--json'],1);
  assert.deepEqual(invoke(['runs',session.id]),[]);
  console.log('Application CLI discovery, access denial and session isolation passed');
}finally{
  if(server.exitCode===null&&server.signalCode===null)server.kill();
  await closed;
  for(const suffix of ['','-wal','-shm','.key','-journal','.backend-lock'])await rm(db+suffix,{force:true});
}

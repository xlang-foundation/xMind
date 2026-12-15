// An embedding caller uses only the executable, stdin/stdout and process status.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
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
  assert.deepEqual(caps.json_commands,['capabilities','sessions','status','cancel']);
  assert.deepEqual(invoke(['sessions','--json']),[]);
  invoke(['capabilities'],2);
  invoke(['capabilities','--json'],3,randomBytes(32).toString('hex'));
  assert.deepEqual(invoke(['sessions','--json']),[]);
  const session=invoke(['create-session','Terminal caller 雪']);
  assert.equal(invoke(['sessions','--json'])[0].id,session.id);
  invoke(['status','no-such-run','--json'],1);
  invoke(['cancel','no-such-run','--json'],1);
  invoke(['cancel','--json'],2);
  invoke(['cancel','no-such-run','--json'],3,randomBytes(32).toString('hex'));
  assert.deepEqual(invoke(['runs',session.id]),[]);
  console.log('Application CLI discovery, access denial and session isolation passed');
}finally{
  if(server.exitCode===null&&server.signalCode===null)server.kill();
  await closed;
  for(const suffix of ['','-wal','-shm','.key','-journal','.backend-lock'])await rm(db+suffix,{force:true});
}

// Control the exact race between receipt and observation on a loopback peer.
for(const mode of ['pending','cancelled','finished','already','lost','unconfirmed','mismatch','deny']){
 let posts=0,reads=0;
 const peer=createServer((req,res)=>{
  assert.equal(req.headers.authorization,'Bearer '+token);
  res.setHeader('Content-Type','application/json');
  if(req.method==='GET'){
   assert.equal(req.url,'/v1/runs/selected');reads++;
   const state=mode==='already'||(posts&&['cancelled','lost'].includes(mode))?'cancelled':mode==='finished'&&posts?'completed':'running';
   res.end(JSON.stringify({id:mode==='mismatch'?'wrong':'selected',state,secret:token}));return;
  }
  assert.equal(req.method,'POST');assert.equal(req.url,'/v1/runs/selected/cancel');posts++;
  if(['lost','unconfirmed'].includes(mode)){res.destroy();return;}
  res.statusCode=mode==='deny'?403:mode==='finished'?409:202;
  res.end(JSON.stringify({id:'selected',cancellation_requested:true,secret:token}));
 });
 await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));
 try{
  const p=spawn(program,['--port',String(peer.address().port),'cancel','selected','--json'],{env,stdio:['ignore','pipe','pipe']});
  let out='',err='';p.stdout.on('data',chunk=>out+=chunk);p.stderr.on('data',chunk=>err+=chunk);
  const [code]=await once(p,'close');
  assert.ok(!(out+err).includes(token));assert.equal(posts,['already','mismatch'].includes(mode)?0:1);
  assert.equal(reads,['already','mismatch','deny'].includes(mode)?1:2);
  assert.equal(code,mode==='deny'?3:mode==='mismatch'?1:mode==='unconfirmed'?7:0,mode);
  if(['deny','mismatch'].includes(mode)){assert.equal(out,'');continue;}
  const data=JSON.parse(out);
  assert.equal(data.schema_version,1);assert.equal(data.run_id,'selected');
  assert.deepEqual(data.status_command,['status','selected','--json']);
  assert.equal(data.confirmed,['already','cancelled','lost'].includes(mode));
  assert.equal(data.outcome,mode==='finished'?'already_terminal':data.confirmed?'cancelled':mode);
 }finally{await new Promise(resolve=>peer.close(resolve));}
}
console.log('CLI cancellation status, lost acknowledgement, denial and ownership passed');

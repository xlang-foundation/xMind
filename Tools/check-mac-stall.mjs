// Trusted local benchmark only. A separate short-lived owner and relay.
import {providerStall} from './provider-stall.mjs';
import {createServer,connect} from 'node:net';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {writeFileSync,unlinkSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const [exe,sdk,ui,web,workspace,dir]=process.argv.slice(2);
assert.equal(basename(exe),'xmind-stall-only');
assert.equal(process.platform,'darwin');
process.umask(0o077);
const file=join(dir,'stall-'+process.pid+'.sqlite');
const key=file+'.key';
const peers=new Set();
let stall,id=0;
const relay=createServer(client=>{
  if(!stall)return client.destroy();
  const n=++id;
  stall.accept(n);
  const remote=connect(443,'serve.cantorai.com');
  peers.add(client);
  client.pipe(remote);
  remote.on('data',chunk=>{
    if(!stall.hold(n)&&!client.write(chunk)){
      remote.pause();
      client.once('drain',()=>remote.resume());
    }
  });
  remote.on('error',()=>remote.destroy());
  remote.on('close',()=>{if(!client.destroyed&&!stall.hold(n))client.end()});
  client.on('error',()=>client.destroy());
  client.on('close',()=>{peers.delete(client);remote.destroy();stall.close(n)});
});
relay.listen(56387,'127.0.0.1');
await once(relay,'listening');
writeFileSync(key,randomBytes(64),{flag:'wx',mode:0o600});
const child=spawn(exe,['serve','--workspace',workspace,'--db',file,
  '--modules',sdk+'/modules','--stdlib',sdk+'/lib/python3.14','--web-assets',ui,
  '--web-module-dir',web,'--web-packages',sdk+'/lib/worldsense-site-packages',
  '--web-provider-base','https://serve.cantorai.com/v1','--port','0','--web-port','56385'],{env:{...process.env,XMIND_AUTH_TOKEN:randomBytes(32).toString('hex'),
  XMIND_CREDENTIAL_KEY_FILE:key},stdio:['ignore','pipe','inherit']});
const done=once(child,'close');
const stop=()=>child.kill();
const deadline=setTimeout(stop,900000);
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
try{
  let log='';
  child.stdout.on('data',chunk=>{
    if(stall)return;
    log+=chunk;
    if(log.includes('http://127.0.0.1:56385/ui/')){
      stall=providerStall(file);
      console.log('MAC STALL READY',process.pid,'http://127.0.0.1:56385/ui/');
    }
  });
  await done;
  assert.ok(stall);
  stall.audit();
  const db=new DatabaseSync(file,{readOnly:true});
  const rows=db.prepare('SELECT DISTINCT session_id FROM runs').all();
  db.close();
  assert.equal(rows.length,1);
  execFileSync(process.execPath,[fileURLToPath(new URL('./check-vue-timeout.mjs',import.meta.url)),
    file,rows[0].session_id,workspace,'--stall'],{stdio:'inherit'});
  console.log('MAC STALL PASS',rows[0].session_id);
}finally{
  clearTimeout(deadline);
  relay.close();
  for(const peer of peers)peer.destroy();
  unlinkSync(key);
}

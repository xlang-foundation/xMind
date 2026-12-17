// Authenticated POSIX child process with a fresh store in the existing test area.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {realpathSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const [program,sdk,assets,workspace,scratch]=process.argv.slice(2);
const db=join(scratch,'mcp-cli-'+randomBytes(12).toString('hex')+'.sqlite');
const peer=fileURLToPath(new URL('./mcp_release_note_peer.mjs',import.meta.url));
const modules=fileURLToPath(new URL('../../views/browser',import.meta.url));
const root=realpathSync(workspace);
const config={servers:[{id:'release',enabled:true,revision:1,transport:'stdio',
  working_directory:root,executable:realpathSync(process.execPath),arguments:[peer]}]};
async function verify(restarted){
  const token=randomBytes(32).toString('hex');
  const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key',
    XMIND_MCP_CONFIG:JSON.stringify(config)};
  const server=spawn(program,['serve','--db',db,'--modules',join(sdk,'modules'),
    '--stdlib',join(sdk,'lib/python3.14'),'--workspace',root,'--workspace-edits','approved',
    '--web-commands','approved','--port','0','--web-port','0','--web-assets',assets,
    '--web-module-dir',modules,'--web-packages',join(sdk,'lib/worldsense-site-packages')],
    {env,stdio:['ignore','pipe','pipe']});
  const closed=once(server,'close');
  let output='',errors='';
  server.stderr.on('data',chunk=>errors+=chunk);
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Backend startup timeout')),12000);
      server.stdout.on('data',chunk=>{
        output+=chunk;
        const match=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if(match&&output.includes('Browser listening on')){clearTimeout(timer);resolve(match[1]);}
      });
      closed.then(()=>{clearTimeout(timer);reject(Error('Backend stopped '+errors.replaceAll(token,'[redacted]')));},reject);
    });
    function run(args,code=0,auth=token){
      const child=spawnSync(program,['--port',port,...args,'--json'],{
        env:{...env,XMIND_AUTH_TOKEN:auth},encoding:'utf8',timeout:16000,input:''});
      assert.ifError(child.error);
      for(const secret of [token,auth,peer,root])assert.ok(!(child.stdout+child.stderr).includes(secret));
      assert.equal(child.status,code,child.stderr);
      if(code){
        assert.equal(child.stdout,'');
        if(code===5)assert.deepEqual(JSON.parse(child.stderr),{error:'refresh_mcp_servers',http_status:409});
        return;
      }
      return JSON.parse(child.stdout);
    }
    const commands=run(['capabilities']).json_commands;
    for(const name of ['mcp-servers','mcp-enable','mcp-check'])assert.ok(commands.includes(name));
    function list(enabled,revision){
      assert.deepEqual(run(['mcp-servers']),{runtime_state:'per_run',servers:[
        {id:'release',enabled,revision:1,access_revision:revision,prompt_selection:true,transport:'stdio'}]});
    }
    const check=['mcp-check','release','1'];
    const change=['mcp-enable','release','false','1','1'];
    if(!restarted){
      list(true,1);
      run(change,3,randomBytes(32).toString('hex'));
      run(['mcp-check','../release','1'],2);
      run(['mcp-check','release','0'],2);
      run(['mcp-enable','release','yes','1','1'],2);
      run(['mcp-enable','release','false','1','9007199254740992'],2);
      run(['mcp-enable','release','false','2','1'],5);
      list(true,1);
      assert.deepEqual(run(check).entries,[{kind:'tool',name:'save_release_note'}]);
      assert.deepEqual(run(change),{server_id:'release',enabled:false,revision:1,access_revision:2});
      run(change,5);
      list(false,2);
      console.log('Discovery, invalid arguments, authentication, disable and stale writes passed.');
    }else{
      list(false,2);
      run(check,5);
      assert.deepEqual(run(['mcp-enable','release','true','1','2']),
        {server_id:'release',enabled:true,revision:1,access_revision:3});
      list(true,3);
      assert.equal(run(check).state,'available');
      console.log('Persisted denial, re-enable and rediscovery passed.');
    }
  }finally{
    if(server.exitCode===null&&server.signalCode===null)server.kill();
    await closed;
  }
}
await verify(false);
await verify(true);
for(const suffix of ['','-wal','-shm','.key'])rmSync(db+suffix,{force:true});

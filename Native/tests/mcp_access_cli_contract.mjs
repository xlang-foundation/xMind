// Authenticated POSIX child process with a fresh store in the existing test area.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {constants,existsSync,lstatSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {open} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createInterface} from 'node:readline/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import editor from '../../extensions/vscode/client.js';

const [program,sdk,assets,workspace,scratch]=process.argv.slice(2);
const db=join(scratch,'mcp-cli-'+randomBytes(12).toString('hex')+'.sqlite');
const peer=fileURLToPath(new URL('./mcp_release_note_peer.mjs',import.meta.url));
const modules=fileURLToPath(new URL('../../views/browser',import.meta.url));
const root=realpathSync(workspace);
const editorPipe=process.argv[7]==='--editor'?process.argv[8]:undefined;
const interactive=process.argv[7]==='--edge'||!!editorPipe;
assert.ok(process.argv.length===7||(interactive&&process.argv.length===(editorPipe?9:8)),'Choose --edge or --editor PRIVATE_FIFO');
const marker=db+'.listing';
const config={servers:[{id:'release',enabled:true,revision:1,transport:'stdio',
  working_directory:root,executable:realpathSync(process.execPath),arguments:[peer]}]};
if(interactive)config.servers[0].arguments.push('--hold-first-list',marker);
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
    if(interactive){
      list(true,1);
      if(editorPipe){
        const info=lstatSync(editorPipe);
        assert.ok(info.isFIFO()&&info.uid===process.getuid()&&!(info.mode&0o077));
        console.log('Editor backend origin http://127.0.0.1:'+port);
        const pipe=await open(editorPipe,constants.O_WRONLY|constants.O_NOFOLLOW);
        try{
          const actual=await pipe.stat();
          assert.ok(actual.dev===info.dev&&actual.ino===info.ino);
          rmSync(editorPipe);
          await pipe.writeFile(token);
        }finally{await pipe.close();}
      }else{
        const url=output.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/)[1];
        console.log('Open',url,'in Edge.');
      }
      console.log('Open MCP settings and click Check connection once.');
      while(!existsSync(marker)){
        assert.equal(server.exitCode,null);
        assert.equal(server.signalCode,null);
        await delay(40);
      }
      run(change);
      list(false,2);
      writeFileSync(marker+'.released','disabled',{flag:'wx',mode:0o600});
      const input=createInterface({input:process.stdin,output:process.stdout});
      try{
        await input.question('Confirm disabled controls, enable and check again. Press Enter when done.\n');
        assert.ok(existsSync(marker+'.resumed'));
        list(true,3);
        console.log('CLI disabled during discovery and confirmed restored revision 3.');
      }finally{input.close();}
      return;
    }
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
      const client=new editor.BackendClient('http://127.0.0.1:'+port,()=>token);
      const messages=[];
      const controller=new editor.McpAuthorizationController(client,message=>messages.push(message));
      try{
        await controller.read();
        assert.equal(messages.at(-1).promptServers[0].access_revision,3);
        const discover=client.checkMcpServer.bind(client);
        let checks=0;
        // Hold a real successful response until the CLI has changed access.
        client.checkMcpServer=async(...args)=>{
          const report=await discover(...args);
          assert.equal(report.state,'available');
          if(++checks===1)run(['mcp-enable','release','false','1','3']);
          return report;
        };
        await controller.check('release',1);
        assert.equal(checks,1);
        assert.equal(messages.at(-1).check,undefined);
        assert.match(messages.at(-1).error,/changed/);
        assert.deepEqual(messages.at(-1).promptServers,
          [{id:'release',revision:1,enabled:false,access_revision:4}]);
        await controller.setEnabled({server:'release',revision:1,enabled:true,access:4});
        list(true,5);
        await controller.check('release',1);
        assert.equal(checks,2);
        assert.deepEqual(messages.at(-1).check.entries,[{kind:'tool',name:'save_release_note'}]);
        console.log('CLI revocation superseded delayed editor discovery. Editor re-enable visible to CLI.');
      }finally{controller.dispose();}
    }
  }finally{
    if(server.exitCode===null&&server.signalCode===null)server.kill();
    await closed;
  }
}
await verify(false);
if(!interactive)await verify(true);
if(interactive)for(const suffix of ['','.released','.resumed'])rmSync(marker+suffix,{force:true});
for(const suffix of ['','-wal','-shm','.key'])rmSync(db+suffix,{force:true});

// An embedding caller uses only the executable, stdin/stdout and process status.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {channel} from 'node:diagnostics_channel';
import {existsSync} from 'node:fs';
import {readFile,realpath,rm,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {followTurn,readSessionUsage,readWatchIdentity} from '../../Tools/application-client-v1.mjs';
import {checkSubscriptionIds} from './cli_a2a_resubscribe.mjs';
const [program,modules,...rest]=process.argv.slice(2);
const bundled=modules==='--bundled';
const [stdlib,assets,workspace,packages,ajv,webModuleDir]=bundled?
  [undefined,undefined,rest[0],undefined,rest[1]]:rest;
// CTest can run without npm. Prefer the supplied validator, then the extension's installed copy.
const localAjv=fileURLToPath(new URL('../../extensions/vscode/node_modules/ajv',import.meta.url));
function fixtureRecord(value){
 return value?.schema_version===1&&Number.isSafeInteger(value.seq)&&value.seq>0&&
   Number.isSafeInteger(value.observed_ms)&&value.observed_ms>0&&
   typeof value.kind==='string'&&!!value.payload&&typeof value.payload==='object'&&
   [value.request_id,value.run_id,value.session_id].every(v=>typeof v==='string'&&v.length>0);
}
const runtime=bundled?[]:['--modules',modules,'--stdlib',stdlib];
const web=bundled?['--web-port','0','--workspace',workspace]:assets?['--web-port','0','--web-assets',assets,'--workspace',workspace,'--web-packages',packages,
  '--web-module-dir',webModuleDir??fileURLToPath(new URL('../../views/browser/',import.meta.url))]:[];
let validate,validateUsage;
if(ajv||existsSync(localAjv)){
  const Ajv=createRequire(import.meta.url)(ajv||localAjv);
  validate=new Ajv({strict:false}).compile(JSON.parse(await readFile(new URL('../../doc/watch-v1.schema.json',import.meta.url),'utf8')));
  validateUsage=new Ajv({strict:false}).compile(JSON.parse(await readFile(new URL('../../doc/session-usage-v1.schema.json',import.meta.url),'utf8')));
}
const db=resolve('cli-'+randomBytes(12).toString('hex')+'.sqlite');
const token=randomBytes(32).toString('hex');
const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key'};
if(bundled){
  assert.ok(workspace);
  for(const [args,message] of [
    [['--web-port','0'],/requires --workspace/],
    [['--modules',workspace],/together/],
    [['--stdlib',workspace],/together/],
    [['--web-assets',workspace],/Custom web paths/]
  ]){
    const failed=spawnSync(program,['serve','--db',db,'--port','0',...args],{env,encoding:'utf8',timeout:5000});
    assert.equal(failed.status,1);
    assert.match(failed.stderr,message);
    assert.ok(!failed.stderr.includes(token));
    await assert.rejects(stat(db),{code:'ENOENT'});
  }
  console.log('Incomplete package options rejected before database creation');
}
const server=spawn(program,['serve','--db',db,...runtime,'--port','0',...web],{env,stdio:['ignore','pipe','pipe']});
const closed=once(server,'close');
let output='',errors='';
server.stderr.on('data',chunk=>errors+=chunk);
try{
  const port=await new Promise((accept,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Backend did not start')),12000);
    server.stdout.on('data',chunk=>{
      output+=chunk;
      const match=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if(web.length&&!output.includes('Browser listening on'))return;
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
  if(web.length){
    const ui=output.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/)[1];
    const response=await fetch(ui,{signal:AbortSignal.timeout(5000)});
    assert.equal(response.status,200);await response.arrayBuffer();
    assert.equal((await fetch('http://127.0.0.1:'+port+'/v1/health',{signal:AbortSignal.timeout(5000)})).status,401);
  }
  const caps=invoke(['capabilities','--json']);
  assert.equal(caps.schema_version,1);
  assert.equal(caps.backend_api,'v1');
  assert.equal(caps.status,'ok');
  assert.equal(caps.features.agent_execution,false);
  assert.equal(caps.features.watch_stop_on_input,true);
  assert.equal(caps.features.watch_diagnostics,true);
  assert.equal(caps.features.watch_attempt_times,true);
  assert.equal(caps.features.watch_response_times,true);
  assert.equal(caps.features.watch_rejected_times,true);
  assert.equal(caps.features.watch_action_failures,true);
  assert.equal(caps.features.watch_legacy_receipts,true);
  assert.equal(caps.features.watch_tool_receipts,true);
  assert.equal(caps.workspace,undefined);
  const schema=JSON.parse(await readFile(new URL('../../doc/watch-v1.schema.json',import.meta.url),'utf8'));
  const retrySchema=schema.oneOf.find(branch=>branch.properties.kind.const==='agent.incomplete_action_retry');
  assert.deepEqual([...retrySchema.properties.payload.properties.action_error.enum].sort(),
    ['empty','invalid_action','invalid_block','invalid_edit','invalid_sequence','missing_field','missing_plan','output_limit']);
  const kinds=schema.oneOf.flatMap(({properties:{kind}})=>kind.enum??[kind.const]);
  assert.equal(caps.watch.schema_version,1);
  assert.equal(caps.watch.page_size,32);
  assert.equal(caps.watch.max_cursor,Number.MAX_SAFE_INTEGER);
  assert.deepEqual([...caps.watch.event_types,...caps.watch.diagnostic_event_types].sort(),kinds.sort());
  assert.deepEqual([...caps.watch.diagnostic_event_types].sort(),[
    'agent.command_evidence_required','agent.command_repeat_skipped','agent.command_report_corrected','agent.edit_repeat_skipped','agent.incomplete_action_retry','agent.model_call_limits','agent.provider_traffic','agent.read_answer_retry','agent.test_evidence_restored','agent.work_plan','budget.model_call.interrupted','worker.model.provider_error','worker.model.request_timeout'
  ]);
  invoke(['watch','selected','--after','0','--jsonl','--diagnostics','--diagnostics'],2);
  invoke(['watch','no-such-run','--after','0','--jsonl','--stop-on-input','--diagnostics'],1);
  invoke(['watch','selected','--after','0','--jsonl','--unknown'],2);
  assert.deepEqual(caps.jsonl_commands,['watch']);
  for(const bad of ['-1','1.2','9007199254740992',''])invoke(['watch','selected','--after',bad,'--jsonl'],2);
  invoke(['watch','no-such-run','--after','0','--jsonl'],1);
  invoke(['watch','no-such-run','--after','0','--jsonl'],3,randomBytes(32).toString('hex'));
  assert.deepEqual(caps.json_commands,['capabilities','sessions','status','cancel','mcp-servers',
    ...(web.length?['enqueue','inbox','cancel-input','review','decide']:[])]);
  // Catalogue discovery is available even without a configured server.
  // This fixture grants no permission to change MCP access.
  assert.deepEqual(invoke(['mcp-servers','--json']),{servers:[],runtime_state:'per_run'});
  invoke(['mcp-servers','--json'],3,randomBytes(32).toString('hex'));
  invoke(['outcomes','selected','--json'],2);
  invoke(['usage','selected','--json'],2);
  invoke(['usage','selected','--limits','--json'],2);
  invoke(['usage','selected','--timing','--json'],2);
  invoke(['--workspace',workspace||process.cwd(),'usage','selected','--timing','--timing','--json'],2);
  invoke(['--workspace',workspace||process.cwd(),'usage','selected','--limits','--limits','--json'],2);
  invoke(['--workspace',workspace||process.cwd(),'usage','selected','--unknown','--json'],2);
  assert.equal(caps.features.usage_limits,undefined);
  assert.equal(caps.features.usage_timing,undefined);
  assert.equal(caps.features.usage_diagnostics,undefined);
  invoke(['--workspace',workspace||process.cwd(),'usage','selected','--diagnostics','--diagnostics','--json'],2);
  invoke(['--workspace',workspace||process.cwd(),'usage','../bad','--json'],2);
  invoke(['review','missing','op','--json'],web.length?1:5);
  invoke(['review','missing','op','--json'],3,randomBytes(32).toString('hex'));
  invoke(['decide','missing','op','--stdin','--json'],2);
  assert.deepEqual(invoke(['sessions','--json']),[]);
  invoke(['capabilities'],2);
  invoke(['capabilities','--json'],3,randomBytes(32).toString('hex'));
  assert.deepEqual(invoke(['sessions','--json']),[]);
  const session=invoke(['create-session','Terminal caller 雪']);
  invoke(['commands',session.id,'--json'],2);
  invoke(['--workspace',workspace||process.cwd(),'commands','../bad','--json'],2);
  assert.equal(invoke(['sessions','--json'])[0].id,session.id);
  invoke(['status','no-such-run','--json'],1);
  invoke(['cancel','no-such-run','--json'],1);
  invoke(['cancel','--json'],2);
  invoke(['cancel','no-such-run','--json'],3,randomBytes(32).toString('hex'));
  assert.deepEqual(invoke(['runs',session.id]),[]);
  console.log('Application CLI discovery, access denial and session isolation passed');
  if(['darwin','linux'].includes(process.platform)){
    server.kill();
    await closed;
    await checkHeadlessRestart(workspace||process.cwd());
  }
}finally{
  if(server.exitCode===null&&server.signalCode===null)server.kill();
  await closed;
  for(const suffix of ['','-wal','-shm','.key','-journal','.backend-lock'])await rm(db+suffix,{force:true});
}

async function checkHeadlessRestart(folder){
  const root=await realpath(folder),info=await stat(root,{bigint:true});
  let port=0,authority,envelope;
  for(let attempt=0;attempt<2;attempt++){
    const child=spawn(program,['serve','--db',db,...runtime,
      '--workspace',root,'--port',String(port)],{env,stdio:['ignore','pipe','ignore']});
    const done=once(child,'close');
    try{
      let text='';
      const bound=await new Promise((accept,reject)=>{
        const timeout=setTimeout(()=>reject(Error('Headless startup timed out')),12000);
        done.then(()=>{clearTimeout(timeout);reject(Error('Headless server exited'));},reject);
        child.stdout.on('data',chunk=>{
          text+=chunk;
          const match=text.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
          if(match){clearTimeout(timeout);accept(Number(match[1]));}
        });
      });
      if(port)assert.equal(bound,port);
      port=bound;
      const url='http://127.0.0.1:'+port+'/v1/workspace';
      assert.equal((await fetch(url,{signal:AbortSignal.timeout(5000)})).status,401);
      const response=await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
      assert.equal(response.status,200);
      const metadata=await response.json();
      assert.equal(metadata.configured,true,'headless --workspace must be bound');
      assert.equal(metadata.root,root);
      assert.equal(metadata.workspace_id,'posix-local-file-v1:'+info.dev+':'+info.ino);
      const listing=await fetch(url+'/membership',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
      assert.equal(listing.status,200,'the editor needs membership even without a provider');
      const membership=await listing.json();
      assert.equal(membership.primary_folder_id,metadata.workspace_id);
      assert.equal(membership.workspace_id,metadata.workspace_id);
      assert.equal(membership.revision,1);
      assert.equal(membership.folders.length,1);
      assert.equal(membership.folders[0].root,root);
      assert.match(metadata.authority_id,/^[a-f0-9]{32}$/);
      assert.notEqual(metadata.authority_id,authority);
      const previousAuthority=authority;
      authority=metadata.authority_id;
      const cli=(...args)=>JSON.parse(spawnSync(program,['--port',String(port),...args],{env,encoding:'utf8',timeout:5000}).stdout);
      assert.equal(cli('capabilities','--json').features.agent_execution,false);
      const scoped=cli('--workspace',root,'capabilities','--json');
      assert.deepEqual(scoped.workspace,{workspace_id:metadata.workspace_id,workspace_revision:membership.revision});
      assert.ok(!JSON.stringify(scoped).includes(metadata.authority_id));
      const attached=(args=[],cwd=root,selected=String(port),auth=token)=>{
        const child=spawnSync(resolve(program),args,{cwd,input:'/exit\n',encoding:'utf8',timeout:5000,
          env:{...env,XMIND_CLI_OUTPUT:'human',XMIND_BACKEND_PORT:selected,XMIND_AUTH_TOKEN:auth}});
        assert.ifError(child.error);
        assert.ok(!(child.stdout+child.stderr).includes(token));
        return child;
      };
      const interactive=attached();
      assert.equal(interactive.status,0,interactive.stderr);
      assert.match(interactive.stderr,/xMind chat/);
      const caps=['capabilities','--json'];
      assert.deepEqual(JSON.parse(attached(caps).stdout).workspace,scoped.workspace);
      assert.equal(attached(caps,resolve(root,'..')).status,3);
      assert.deepEqual(JSON.parse(attached(['--workspace',root,...caps],resolve(root,'..')).stdout).workspace,scoped.workspace);
      assert.equal(attached(caps,root,String(port),randomBytes(32).toString('hex')).status,3);
      assert.equal(attached(caps,root,String(port),'').status,2);
      for(const bad of ['','0','-1','65536','12junk','localhost:80']){
        const invalid=attached(caps,root,bad);
        assert.equal(invalid.status,2);
        assert.equal(invalid.stdout,'');
      }
      assert.equal(attached(['--profile-root',root,...caps]).status,2);
      assert.equal(attached(['--port',String(port),'--workspace',root,...caps],root,'bad').status,0);
      const usage=attached(['--help']).stdout;
      assert.match(usage,/XMIND_BACKEND_PORT/);
      assert.doesNotMatch(usage,/discovers or starts its persistent local workspace profile/);
      const denied=spawnSync(program,['--port',String(port),'--workspace',resolve(root,'..'),'capabilities','--json'],
        {env,encoding:'utf8',timeout:5000});
      assert.equal(denied.status,3);assert.equal(denied.stdout,'');
      assert.ok(!denied.stderr.includes(root)&&!denied.stderr.includes(token));
      const session=cli('sessions','--json')[0];
      assert.equal(session.title,'Terminal caller 雪');
      assert.ok(scoped.json_commands.includes('outcomes'));
      assert.ok(scoped.json_commands.includes('commands'));
      assert.ok(scoped.json_commands.includes('usage'));
      assert.equal(scoped.features.usage_limits,true);
      assert.equal(scoped.features.usage_timing,true);
      assert.equal(scoped.features.usage_diagnostics,true);
      const emptyUsage=cli('--workspace',root,'usage',session.id,'--json');
      assert.equal(emptyUsage.schema_version,1);
      assert.equal(emptyUsage.session_id,session.id);
      assert.deepEqual(emptyUsage.turns,[]);
      assert.equal(emptyUsage.summary.requests,0);
      assert.equal(emptyUsage.summary.total.value,null);
      const usageConnection={program:resolve(program),workspace:root,port:Number(port),token,
        validateUsage:report=>report.type==='session_usage'};
      assert.deepEqual(await readSessionUsage(usageConnection,session.id),emptyUsage);
      assert.deepEqual(await readSessionUsage({...usageConnection,limits:true},session.id),emptyUsage);
      const emptyTimed=await readSessionUsage({...usageConnection,timing:true},session.id);
      assert.deepEqual(emptyTimed.summary.timing,{paired_requests:0,to_first_token_ms:null,after_first_token_ms:null,longest_wait:null});
      delete emptyTimed.summary.timing;
      assert.deepEqual(emptyTimed,emptyUsage);
      await assert.rejects(readSessionUsage({...usageConnection,timing:1},session.id),/scoped session/);
      await assert.rejects(readSessionUsage({...usageConnection,validateUsage:()=>false},session.id),/Invalid session/);
      await assert.rejects(readSessionUsage(usageConnection,'--help'),/scoped session/);
      const menu=cli('--workspace',root,'commands',session.id,'--json');
      assert.equal(menu.schema_version,1);
      assert.deepEqual(menu.workspace,scoped.workspace);
      assert.equal(menu.session_id,session.id);
      assert.equal(menu.access_mode,'default');
      assert.ok(Number.isSafeInteger(menu.access_revision));
      const byId=new Map(menu.commands.map(item=>[item.id,item]));
      assert.equal(byId.size,menu.commands.length);
      for(const id of ['help','activity','metrics','usage','files','changes','mcp']){
        assert.deepEqual(byId.get(id),{id,action:'open_view',available:true,arguments:[]});
      }
      assert.equal(scoped.features.skill_catalogue,true);
      assert.equal(scoped.features.skill_controls,false);
      assert.equal(byId.get('skills').available,true);
      const catalogue=cli('--workspace',root,'skills');
      assert.equal(catalogue.workspace_id,metadata.workspace_id);
      assert.deepEqual(byId.get('skills').arguments[0].enum,catalogue.skills.map(skill=>skill.id));
      assert.equal(byId.get('server').available,!!scoped.features.dev_servers);
      assert.equal(byId.get('server').action,'prepare_draft');
      for(const secret of [root,metadata.authority_id,token,session.title])assert.ok(!JSON.stringify(menu).includes(secret));
      assert.deepEqual(cli('runs',session.id),[]);
      for(const [dir,id] of [[resolve(root,'..'),session.id],[root,'missing']]){
        const rejected=spawnSync(program,['--port',String(port),'--workspace',dir,'commands',id,'--json'],
          {env,encoding:'utf8',timeout:5000});
        assert.ok(rejected.status>0);
        assert.equal(rejected.stdout,'');
      }
      const commands=cli('capabilities','--json').json_commands;
      for(const name of ['enqueue','inbox','cancel-input'])assert.ok(commands.includes(name));
      const queue=(args,input,status=0,auth=token)=>{
        const result=spawnSync(program,['--port',String(port),'--workspace',root,...args,'--json'],{
          env:{...env,XMIND_AUTH_TOKEN:auth},input,encoding:'utf8',timeout:5000
        });
        assert.doesNotMatch(result.stdout+result.stderr,/private draft|Check the build 雪/);
        assert.equal(result.status,status,args[0]+' '+result.stderr.slice(0,100));
        if(status){assert.equal(result.stdout,'');return;}
        const receipt=JSON.parse(result.stdout);
        assert.equal(receipt.session_id,session.id);
        assert.equal(receipt.schema_version,1);
        assert.equal(receipt.workspace_id,metadata.workspace_id);
        assert.equal(receipt.workspace_revision,membership.revision);
        return receipt;
      };
      const list=['inbox',session.id],submit=['enqueue',session.id,'--stdin'];
      const lookup=[...list,'host_request'],cancel=['cancel-input',session.id,'host_request'];
      if(!attempt){
        const scope=queue(list);
        assert.deepEqual(scope.items,[]);
        envelope={request_id:'host_request',prompt:'private draft 雪',workspace_id:scope.workspace_id,
          workspace_revision:scope.workspace_revision};
        queue(submit,JSON.stringify({...envelope,workspace_revision:2}),3);
        queue(submit,JSON.stringify({...envelope,workspace_id:'other'}),3);
        queue(submit,JSON.stringify(envelope).replace('{','{"prompt":"duplicate",'),2);
        queue(submit,JSON.stringify(envelope),3,randomBytes(32).toString('hex'));
        queue(lookup,undefined,1);
        assert.equal(queue(submit,JSON.stringify(envelope)).item.state,'queued');
      }else{
        assert.equal(queue(lookup).item.state,'queued');
        assert.equal(queue(submit,JSON.stringify(envelope)).item.request_id,'host_request');
        queue(submit,JSON.stringify({...envelope,prompt:'different'}),1);
        assert.deepEqual(queue(list).items.map(item=>item.request_id),['host_request','queued_restart']);
        assert.equal(queue(cancel).item.state,'cancelled');
        assert.equal(queue(cancel).item.state,'cancelled');
        queue(submit,JSON.stringify(envelope),1);
        assert.equal(queue(lookup).item.state,'cancelled');
      }
      const inbox='http://127.0.0.1:'+port+'/v1/sessions/'+session.id+'/inbox';
      const request=(method,body,path='')=>fetch(inbox+path,{
        method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(5000)
      });
      const prompt={id:'queued_restart',content:'Check the build 雪'};
      if(!attempt){
        assert.equal((await request('POST',prompt)).status,202);
      }else{
        const stale={id:'stale',content:'Should never run',expected_workspace_id:metadata.workspace_id,
          expected_workspace_authority_id:previousAuthority,expected_workspace_revision:membership.revision};
        assert.equal((await request('POST',stale)).status,409);
        assert.equal((await request('POST',prompt)).status,202);
      }
      const snapshot=await (await request('GET')).json();
      assert.equal(snapshot.items.length,attempt?1:2);
      const items=snapshot.items.filter(item=>item.id===prompt.id);
      assert.equal(items.length,1);
      assert.equal(items[0].id,prompt.id);
      assert.equal(items[0].content,prompt.content);
      assert.equal(items[0].workspace_id,metadata.workspace_id);
      assert.equal(items[0].workspace_revision,membership.revision);
      assert.equal(items[0].state,'queued');
      assert.equal(items[0].hold_reason,undefined);
      if(attempt){
        assert.equal((await request('DELETE',undefined,'/'+prompt.id)).status,204);
        const receipt=await (await request('GET',undefined,'/'+prompt.id)).json();
        assert.deepEqual(receipt,{id:prompt.id,session_id:session.id,state:'cancelled',created_ms:items[0].created_ms,
          workspace_id:metadata.workspace_id,workspace_revision:membership.revision});
        assert.equal((await request('GET',undefined,'/'+prompt.id+'?extra=1')).status,400);
        assert.equal((await request('POST',prompt)).status,409,'a late retry must not revive cancelled input');
        assert.deepEqual((await (await request('GET')).json()).items,[]);
        assert.deepEqual(cli('runs',session.id),[]);
      }
      assert.doesNotMatch(text,/Browser listening/);
    }finally{
      if(child.exitCode===null&&child.signalCode===null)child.kill();
      await done;
    }
  }
  console.log('Headless restart, authority rotation, queue deduplication and cancellation passed');
}

// Only public catalogue fields may cross the parent process boundary.
{
 const server={id:'release',revision:2,enabled:true,transport:'stdio'};
 const catalog=servers=>({servers,runtime_state:'per_run'});
 let reply,status,requests=0;
 const peer=createServer((req,res)=>{
  assert.equal(req.headers.authorization,'Bearer '+token);
  assert.equal(req.method,'GET');assert.equal(req.url,'/v1/mcp/servers');
  requests++;res.writeHead(status,{'Content-Type':'application/json'});res.end(reply);
 });
 await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));
 try{
  for(const [http,body,expected] of [
    [200,catalog([server,{...server,id:'docs',transport:'http',prompt_selection:true,access_revision:1}]),0],
    [200,catalog([{...server,prompt_selection:true,enabled:false}]),0],
    [200,catalog([{...server,credentials:token}]),5],
    [200,catalog([server,server]),5],
    [200,catalog([{...server,revision:0}]),5],
    [200,catalog([{...server,prompt_selection:true}]),5],
    [200,'{"servers":[],"servers":[],"runtime_state":"per_run"}',5],
    [403,{detail:token},3],[503,{detail:token},5]
  ]){
   status=http;reply=typeof body==='string'?body:JSON.stringify(body);requests=0;
   const p=spawn(program,['--port',String(peer.address().port),'mcp-servers','--json'],{env,stdio:['ignore','pipe','pipe']});
   let out='',err='';p.stdout.on('data',chunk=>out+=chunk);p.stderr.on('data',chunk=>err+=chunk);
   const [code]=await once(p,'close');
   assert.ok(!(out+err).includes(token));assert.equal(code,expected);assert.equal(requests,1);
   if(expected)assert.equal(out,'');else assert.deepEqual(JSON.parse(out),body);
  }
 }finally{peer.close();}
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
await checkSubscriptionIds(program);
console.log('A2A task and subscription IDs accept digits and reject embedded NUL, CR and LF');

// A parent application deliberately owns only pipes. A controlled peer lets
// us schedule a disconnect or a transition between status and event reads.
const row=(seq,kind,payload={})=>({seq,kind,run_id:'selected',payload});
const watchArgs=after=>['watch','selected','--after',String(after),'--jsonl'];
const saved=[
 row(4,'run.queued'),row(8,'run.running'),row(10,'budget.model_call.started',{attempt_id:'attempt'}),
 row(11,'model.reasoning',{text:token}),row(12,'model.text',{pending:true,text:token}),
 row(13,'tool.started',{operation_id:'op',name:'read_file',arguments:{path:token}}),
 row(14,'model.usage',{prompt_tokens:23,completion_tokens:4,prompt_tokens_details:{cached_tokens:18,secret:token}}),
 row(16,'conversation.assistant',{content:'雪\nsecond line',provider_context:{secret:token},elapsed_ms:150}),
 row(19,'run.completed',{raw:token})
];
const binding={generation:'a'.repeat(32),attempt_id:'b'.repeat(32)};
const limited={reason:'provider_http_error',status:429,provider_error_code:'rate_limit_exceeded',retry_at_ms:1900000000000};
const stalled={reason:'provider_timeout',timeout_kind:'idle',idle_ms:30000,deadline_ms:90000,elapsed_ms:31000,received_output:false};
let mode='disconnect',seen=[],detach,frozenWatch;
const observer=createServer((req,res)=>{
 assert.equal(req.method,'GET');
 assert.equal(req.headers.authorization,'Bearer '+token);
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/v1/health')return res.end(JSON.stringify({api_version:'v1',status:'ok',watch_jsonl:true,watch_tool_receipts:mode!=='receiptUnsupported',watch_search_coverage:mode==='coverage'}));
 if(url.pathname==='/v1/info')return res.end(JSON.stringify({version:'test'}));
 if(url.pathname==='/v1/operations/op'||url.pathname==='/v1/runs/selected/operations'){
  const op={run_id:mode==='approvalWrong'?'foreign':'selected',id:'op',arguments_json:token,
    state:mode==='approvalResolved'?'ready':'awaiting_approval'};
  if(mode==='approvalDenied'){res.writeHead(403);return res.end(token);}
  return res.end(JSON.stringify(url.pathname.endsWith('/operations')?[op]:op));
 }
 assert.equal(url.pathname,'/v1/runs/selected/event-page');
 const after=Number(url.searchParams.get('after'));
 seen.push(after);
 if(mode==='idle'){
  if(frozenWatch){
   assert.ok(frozenWatch.kill('SIGSTOP'));
   setTimeout(()=>detach.abort(),100);
  }else detach.abort();
  const timer=setTimeout(()=>res.destroy(),3000);
  res.once('close',()=>clearTimeout(timer));
  return;
 }
 if(mode==='disconnect'&&after){res.destroy();return;}
 if(mode==='silentPage'&&after){
  // Leave the response open in the middle of a valid page. The CLI must
  // time out before the peer's backstop and checkpoint only the prior page.
  const body=JSON.stringify({schema_version:1,run_id:'selected',session_id:'session',
   after,after_terminal:false,state:'completed',events:saved.filter(e=>e.seq>after)});
  res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)});
  res.write(body.slice(0,-1));
  const timer=setTimeout(()=>res.destroy(),25000);
  res.once('close',()=>clearTimeout(timer));
  return;
 }
 if(mode==='expired'){res.writeHead(409);res.end('{}');return;}
 const page={schema_version:1,run_id:'selected',session_id:'session',after,after_terminal:after===19,state:'completed',events:saved.filter(e=>e.seq>after)};
 if(mode.startsWith('approval')&&seen.length===1){
  page.state=mode==='approvalPaused'?'paused':'running';
  page.events=after===11?[row(12,'operation.awaiting_approval',{operation_id:'op',tool:'create_file',arguments:token})]:[];
 }
 if(mode==='disconnect'||mode==='silentPage'){page.state='running';page.events=saved.slice(0,4);}
 if(mode==='race'&&seen.length===1)page.state='running';
 if(mode==='owner')page.session_id='';
 if(mode==='foreign')page.events=[{...row(30,'model.text',{text:token}),run_id:'different'}];
 if(mode==='backwards')page.events=[row(after,'model.text',{text:token})];
 if(mode==='missing')page.events=[];
 if(mode==='deniedCancellation'||mode==='unrelatedCancellation'){
  page.state='cancelled';
  page.events=[row(21,'run.cancelled',{reason:mode==='deniedCancellation'?'permission_denied':token,message:token})];
 }
 if(mode==='cancelled'||mode==='failed'){page.state=mode;page.events=[row(21,'run.'+mode)];}
 if(mode.startsWith('diagnostic')){
  assert.equal(req.headers['x-xmind-watch-diagnostics'],mode==='diagnosticDefault'?undefined:'1');
  page.state='failed';
  const failure=mode.startsWith('diagnosticServer_')?{reason:mode.slice('diagnosticServer_'.length),message:token,status:200}:
   mode.startsWith('diagnosticChat_')?{reason:'provider_protocol_error',protocol_error_code:mode.slice('diagnosticChat_'.length),message:token,status:200}:
   mode==='diagnosticStream'?{reason:'provider_protocol_error',protocol_error_code:'chat_tool_truncated',status:200}:
   mode==='diagnosticPrivate'?{reason:'model_protocol_error',protocol_error_code:token}:
   mode==='diagnosticUncertain'?{reason:'mcp_effect_uncertain',status:503,retry_at_ms:55,protocol_error_code:'chat_rate_limit'}:
   mode==='diagnosticTimeout'?{...stalled,phase:'response_headers',response_format:'json',status:429,retry_at_ms:55}:
   mode==='diagnosticTimeoutInvalid'?{...stalled,phase:token,response_format:[token],first_token_ms:8}:
   mode==='diagnosticTimeoutBody'?{...stalled,phase:'response_body',response_format:'stream',received_output:true,first_token_ms:0}:
   mode==='diagnosticUnknown'?{reason:token,status:503,retry_at_ms:5}:
   mode==='diagnosticConcurrency'?{...limited,provider_error_code:'concurrency_limit_exceeded'}:
   mode==='diagnosticWrongStatus'?{...limited,status:503,provider_error_code:'concurrency_limit_exceeded'}:
   mode==='diagnosticMalformed'?{...limited,provider_error_code:token,retry_at_ms:'60'}:limited;
  page.events=[
   row(12,'worker.model.provider_error',{...binding,status:503,code:'model_unavailable',retry_at_ms:1000,body:token}),
   row(13,'worker.model.request_timeout',{...binding,source:'native_operation',phase:'response_body',raw:token}),
   row(14,'worker.model.provider_error',{...binding,generation:token,status:503}),
   row(15,'run.failed',{...failure,message:token,headers:token})
  ].filter(e=>e.seq>after);
  if(mode==='diagnosticRestart')page.events=[
   row(12,'budget.model_call.interrupted',{attempt_id:'attempt',was_started:true,reason:'server_restart',body:token}),
   row(13,'budget.model_call.interrupted',{attempt_id:'reserved',was_started:false,reason:token}),
   row(14,'budget.model_call.interrupted',{attempt_id:'invalid',was_started:token}),
   row(15,'run.failed',{reason:'server_restart',message:token})
  ].filter(e=>e.seq>after);
 }
 if(mode==='retryPage'||mode==='retryResume'||mode==='retryBasic'){
  assert.equal(req.headers['x-xmind-watch-diagnostics'],mode==='retryBasic'?undefined:'1');
  if(mode==='retryPage'&&after){res.destroy();return;}
  const first={attempt_id:'1'.repeat(32)},second={attempt_id:'2'.repeat(32)};
  const retry={rejected_attempt:first.attempt_id,action_error:'empty',retry_format:'json',raw:token};
  const usage={prompt_tokens:12,completion_tokens:4,prompt_tokens_details:{cached_tokens:6}};
  page.events=[row(1,'run.running'),row(2,'budget.model_call.started',first),row(3,'model.usage',usage),
   row(4,'budget.model_call.finished',first),row(5,'agent.incomplete_action_retry',retry),
   row(6,'budget.model_call.started',second),row(7,'model.usage',usage),row(8,'budget.model_call.finished',second),
   row(9,'conversation.assistant',{content:'Recovered',usage}),row(19,'run.completed')].filter(e=>e.seq>after);
  if(mode==='retryPage'){page.state='running';page.events=page.events.slice(0,5);}
 }
 if(mode==='attemptTimes'||mode==='attemptBasic'){
  const attempt_id='1'.repeat(32);
  page.events=[...[1000,0,-1,1.5,'123',253402300800000].map((at_ms,i)=>
   row(i+1,'budget.model_call.started',{attempt_id,at_ms,private:token})),
   row(7,'budget.model_call.finished',{at_ms:1500,elapsed_ms:400}),
   row(8,'budget.model_call.finished',{attempt_id,elapsed_ms:485,first_token_ms:180,private:token}),
   row(9,'budget.model_call.finished',{attempt_id,elapsed_ms:0,first_token_ms:1}),
   row(10,'budget.model_call.started',{attempt_id,elapsed_ms:150}),
   row(11,'budget.model_call.finished',{attempt_id,elapsed_ms:-1}),row(19,'run.completed')];
 }
 if(mode==='commandEvidence'||mode==='commandEvidenceBasic'){
  assert.equal(req.headers['x-xmind-watch-diagnostics'],mode==='commandEvidence'? '1':undefined);
  page.events=[row(1,'agent.command_evidence_required',{text:token,arguments:[token]}),
               row(2,'agent.command_report_corrected',{draft:token,reason:'private'}),row(19,'run.completed')].filter(e=>e.seq>after);
 }
 if(mode.startsWith('editSkip')){
  const enabled=mode!=='editSkipBasic';
  assert.equal(req.headers['x-xmind-watch-edit-skips'],enabled?'1':undefined);
  if(mode==='editSkipPage'&&after){res.destroy();return;}
  const previous_operation_id='a'.repeat(32),activity_id='b'.repeat(32);
  const skip={previous_operation_id,activity_id,path:token,new_text:token};
  page.events=[row(1,'operation.succeeded',{operation_id:previous_operation_id}),
   row(2,'tool.started',{activity_id,name:'edit_file'}),
   enabled?row(3,'agent.edit_repeat_skipped',skip):row(3,'tool.completed',{activity_id,name:'edit_file'}),
   ...[{previous_operation_id:null},{activity_id:123},{previous_operation_id:activity_id},
    {activity_id:activity_id.toUpperCase()},{previous_operation_id:previous_operation_id.slice(1)}]
    .map((bad,i)=>row(4+i,'agent.edit_repeat_skipped',{...skip,...bad})),
   row(19,'run.completed')].filter(e=>e.seq>after);
  if(mode==='editSkipPage'){page.state='running';page.events=page.events.slice(0,3);}
 }
 if(mode==='skipPage'||mode==='skipResume'||mode==='skipBasic'){
  assert.equal(req.headers['x-xmind-watch-diagnostics'],mode==='skipBasic'?undefined:'1');
  if(mode==='skipPage'&&after){res.destroy();return;}
  const id='ab'.repeat(16);
  page.events=[row(1,'operation.succeeded',{operation_id:id}),
   ...[id,id.toUpperCase(),id.slice(1),id+'0',null,42,undefined].map((previous_operation_id,i)=>
    row(i+2,'agent.command_repeat_skipped',{previous_operation_id,arguments:[token],stdout:token,reason:'http_error'})),
   row(19,'run.completed')].filter(e=>e.seq>after);
  if(mode==='skipPage'){page.state='running';page.events=page.events.slice(0,2);}
 }
 if(mode==='scope'||mode==='scopeBasic'){
  const usage={input_tokens_scope:'uncached',input_tokens:2,cache_creation_input_tokens:13,cache_read_input_tokens:21,raw:token};
  page.events=[row(1,'model.usage',usage),row(2,'conversation.assistant',{content:'ok',usage}),
    row(3,'model.usage',{input_tokens_scope:token,prompt_tokens:1}),row(19,'run.completed')];
 }
 if(mode==='plans'||mode==='plansBasic'){
  assert.equal(req.headers['x-xmind-watch-work-plans'],mode==='plans'?'1':undefined);
  const plan={revision:1,current:1,steps:['inspect','edit','test'],private:token};
  page.events=[{}, {revision:0},{current:4},{current:1.5},{steps:[token,'test']},{revision:9},
    {steps:['inspect']},{steps:Array(9).fill('test')},{steps:['inspect',{}]},{revision:2,current:2}]
    .map((override,i)=>row(i+1,'agent.work_plan',{...plan,...override}));
  page.events.push(row(19,'run.completed'));
  page.events=page.events.filter(e=>e.seq>after);
 }
 if(mode==='traffic'||mode==='trafficBasic'){
  assert.equal(req.headers['x-xmind-watch-provider-traffic'],mode==='traffic'?'1':undefined);
  const sample={attempt_id:'c'.repeat(32),at_ms:1700000010000,private:token,sse_comment:token};
  page.events=[{}, {attempt_id:token},{attempt_id:'A'.repeat(32)},{at_ms:0},{at_ms:2.5},
    {at_ms:253402300800000},{at_ms:token},{at_ms:null}]
    .map((override,i)=>row(i+1,'agent.provider_traffic',{...sample,...override}));
  page.events.push(row(9,'agent.provider_traffic',{...sample,at_ms:1700000020000,sse_comment:true}),row(19,'run.completed'));
  page.events=page.events.filter(e=>e.seq>after);
 }
 if(mode==='limits'||mode==='limitsBasic'){
  const limits={attempt_id:'a'.repeat(32),deadline_ms:10000,first_output_ms:8000,idle_ms:90000,remaining_ms:1700000,run_ms:1800000,raw:token};
  page.events=[{}, {deadline_ms:10001,remaining_ms:10000},{remaining_ms:1800001},{idle_ms:0},{run_ms:1.2},{attempt_id:token},{first_output_ms:0},{first_output_ms:10001},{first_output_ms:token}]
   .map((override,i)=>row(i+1,'agent.model_call_limits',{...limits,...override}));
  page.events.push(row(19,'run.completed'));
 }
 if(mode==='readRetry'){
  const retry={rejected_attempt:'1'.repeat(32),timeout_kind:'deadline'};
  page.events=[row(1,'agent.read_answer_retry',retry),
   row(2,'agent.read_answer_retry',{...retry,timeout_kind:'idle'}),
   row(3,'agent.read_answer_retry',{...retry,private:token}),
   row(4,'agent.read_answer_retry',{...retry,timeout_kind:'unknown'}),
   row(5,'agent.read_answer_retry',{...retry,rejected_attempt:token}),row(19,'run.completed')];
 }
 if(mode==='badRetry'){
  const retry={rejected_attempt:'1'.repeat(32),action_error:'invalid_action',retry_format:'stream',raw:token};
  page.events=[{}, {rejected_attempt:token},{action_error:token},{retry_format:token},{retry_format:'json'}]
    .map((override,i)=>row(i+1,'agent.incomplete_action_retry',{...retry,...override}));
  page.events.push(row(6,'agent.incomplete_action_retry',{rejected_attempt:retry.rejected_attempt,action_error:'empty'}),
    row(7,'agent.incomplete_action_retry',{...retry,action_error:'invalid_edit'}),row(19,'run.completed'));
 }
 if(mode==='coverage'){
  assert.equal(req.headers['x-xmind-watch-tool-receipts'],'1');
  assert.equal(req.headers['x-xmind-watch-search-coverage'],'1');
  const data={matches:0,scanned_files:8,truncated:true,limits:['time',token,'time'],query:token};
  page.events=[
   row(12,'tool.completed',{name:'search_files',data}),
   row(13,'tool.completed',{name:'search_files',data:{...data,matches:41}}),
   row(14,'tool.failed',{name:'search_files',data}),
   row(15,'tool.completed',{name:'read_file',data}),
   row(19,'run.completed')
  ];
 }
 if(mode==='receipt'||mode==='receiptDefault'){
  assert.equal(req.headers['x-xmind-watch-tool-receipts'],mode==='receipt'?'1':undefined);
  const data={exit_code:2,elapsed_ms:93,stdout:token,stderr:token};
  page.events=[
   row(12,'tool.failed',{name:'run_validation',data}),
   row(13,'tool.started',{name:'run_command',data}),
   row(14,'tool.completed',{name:'read_file',data}),
   row(15,'tool.failed',{name:'run_command',data:{exit_code:4294967296,elapsed_ms:-1}}),
   row(16,'tool.completed',{name:'run_command',data:{exit_code:0,elapsed_ms:0}}),
   row(19,'run.completed')
  ].filter(e=>e.seq>after);
 }
 if(mode==='malformed'){res.end('invalid '+token);return;}
 if(mode==='slow'){
  const n=after+1;
  page.events=Array.from({length:Math.min(32,66-n)},(_,i)=>n+i===65?row(65,'run.completed'):row(n+i,'model.text',{text:'a'.repeat(8192)}));
  page.after_terminal=false;
 }
 res.end(JSON.stringify(page));
});
await new Promise(resolve=>observer.listen(0,'127.0.0.1',resolve));
async function observe(scenario,after,exit,extra=[]){
 mode=scenario;seen=[];
 const child=spawn(program,['--port',String(observer.address().port),...watchArgs(after),...extra],{
  env:{...env,XMIND_CLI_OUTPUT:'human'},stdio:['ignore','pipe','pipe']});
 let out='',err='';
 if(scenario==='slow'){child.stdout.pause();setTimeout(()=>child.stdout.resume(),180);}
 child.stdout.setEncoding('utf8');child.stdout.on('data',chunk=>out+=chunk);
 child.stderr.on('data',chunk=>err+=chunk);
 const [code]=await once(child,'close');
 assert.equal(code,exit,scenario+' '+err);
 assert.ok(!(out+err).includes(token));
 if(!exit)assert.equal(err,'');
 if(out)assert.ok(out.endsWith('\n')&&!out.includes('\x1b'));
 const records=out?out.trimEnd().split('\n').map(line=>JSON.parse(line)):[];
 for(const r of records){
  if(validate)assert.ok(validate(r),JSON.stringify(validate.errors));
  assert.equal(r.schema_version,1);assert.equal(r.run_id,'selected');assert.equal(r.request_id,'selected');
  assert.equal(r.session_id,'session');assert.ok(Number.isSafeInteger(r.observed_ms)&&r.observed_ms>0);
  assert.ok(Number.isSafeInteger(r.seq)&&r.seq>after);after=r.seq;
 }
 return {records,err};
}
try{
 const splitUsage=await observe('scope',0,0,['--diagnostics']);
 assert.deepEqual(splitUsage.records[0].payload,{input_tokens_scope:'uncached',input_tokens:2,cache_creation_input_tokens:13,cache_read_input_tokens:21});
 assert.deepEqual(splitUsage.records[1].payload.usage,splitUsage.records[0].payload);
 assert.deepEqual(splitUsage.records[2].payload,{prompt_tokens:1});
 assert.equal((await observe('scopeBasic',0,0)).records[0].payload.input_tokens_scope,undefined);
 const plans=await observe('plans',0,0,['--diagnostics']);
 assert.deepEqual(plans.records.map(e=>e.kind),['agent.work_plan',...Array(8).fill('progress'),'agent.work_plan','run.completed']);
 assert.deepEqual(plans.records[0].payload,{revision:1,current:1,steps:['inspect','edit','test']});
 const replayPlan=({observed_ms,...record})=>record;
 assert.deepEqual((await observe('plans',9,0,['--diagnostics'])).records.map(replayPlan),plans.records.slice(9).map(replayPlan));
 assert.deepEqual((await observe('plansBasic',0,0)).records.slice(0,-1).map(e=>e.kind),Array(10).fill('progress'));
 const traffic=await observe('traffic',0,0,['--diagnostics']);
 assert.deepEqual(traffic.records.map(e=>e.kind),['agent.provider_traffic',...Array(7).fill('progress'),'agent.provider_traffic','run.completed']);
 assert.deepEqual(traffic.records[0].payload,{attempt_id:'c'.repeat(32),at_ms:1700000010000});
 const resumedTraffic=await observe('traffic',8,0,['--diagnostics']);
 assert.deepEqual(resumedTraffic.records.map(e=>e.seq),[9,19]);
 assert.deepEqual(resumedTraffic.records[0].payload,traffic.records[8].payload);
 assert.deepEqual(traffic.records[8].payload,{attempt_id:'c'.repeat(32),at_ms:1700000020000,sse_comment:true});
 assert.deepEqual((await observe('trafficBasic',0,0)).records.slice(0,-1).map(e=>e.kind),Array(9).fill('progress'));
 const limits=await observe('limits',0,0,['--diagnostics']);
 assert.deepEqual(limits.records.map(e=>e.kind),['agent.model_call_limits',...Array(8).fill('progress'),'run.completed']);
 assert.deepEqual(limits.records[0].payload,{attempt_id:'a'.repeat(32),deadline_ms:10000,first_output_ms:8000,idle_ms:90000,remaining_ms:1700000,run_ms:1800000});
 assert.equal((await observe('limitsBasic',0,0)).records[0].kind,'progress');
 const times=await observe('attemptTimes',0,0,['--diagnostics']);
 assert.deepEqual(times.records.slice(0,7).map(e=>e.payload.at_ms),[1000,...Array(6).fill(undefined)]);
 assert.deepEqual(times.records.slice(6,11).map(e=>[e.payload.elapsed_ms,e.payload.first_token_ms]),
   [[undefined,undefined],[485,180],[0,undefined],[undefined,undefined],[undefined,undefined]]);
 const basicTimes=await observe('attemptBasic',0,0);
 assert.ok(basicTimes.records.every(e=>!('at_ms' in e.payload||'elapsed_ms' in e.payload||'first_token_ms' in e.payload)));
 const evidence=await observe('commandEvidence',0,0,['--diagnostics']);
 assert.deepEqual(evidence.records.slice(0,2).map(e=>[e.kind,e.payload]),
   [['agent.command_evidence_required',{}],['agent.command_report_corrected',{}]]);
 assert.deepEqual((await observe('commandEvidence',1,0,['--diagnostics'])).records.map(e=>e.kind),
   ['agent.command_report_corrected','run.completed']);
 assert.deepEqual((await observe('commandEvidenceBasic',0,0)).records.map(e=>e.kind),['progress','progress','run.completed']);
 const editPage=await observe('editSkipPage',0,5,['--diagnostics','--tool-receipts']);
 const editNotice=editPage.records.at(-1);
 assert.equal(editNotice.kind,'agent.edit_repeat_skipped');
 assert.deepEqual(editNotice.payload,{activity_id:editPage.records[1].payload.activity_id,
   previous_operation_id:editPage.records[0].payload.operation_id});
 const editResume=await observe('editSkipResume',editNotice.seq,0,['--diagnostics']);
 assert.deepEqual(seen,[3]);
 assert.deepEqual(editResume.records.map(e=>e.kind),[...Array(5).fill('progress'),'run.completed']);
 assert.ok(editResume.records.slice(0,-1).every(e=>Object.keys(e.payload).length===0));
 assert.equal((await observe('editSkipBasic',0,0)).records[2].kind,'tool.completed');
 console.log('Resumed after one skipped edit with no repeated notice or file contents');
 const skipped=await observe('skipPage',0,5,['--diagnostics']);
 const notice=skipped.records.at(-1);
 assert.equal(notice.kind,'agent.command_repeat_skipped');
 assert.deepEqual(notice.payload,{previous_operation_id:skipped.records[0].payload.operation_id});
 const afterSkip=await observe('skipResume',notice.seq,0,['--diagnostics']);
 assert.deepEqual(seen,[2]);
 assert.deepEqual(afterSkip.records.map(e=>e.kind),[...Array(6).fill('progress'),'run.completed']);
 assert.ok(afterSkip.records.slice(0,-1).every(e=>Object.keys(e.payload).length===0));
 assert.equal((await observe('skipBasic',0,0)).records[1].kind,'progress');
 console.log('Recovered after a skipped command without exposing command details or repeating the notice');
 const firstPage=await observe('retryPage',0,5,['--diagnostics']);
 const retry=firstPage.records.at(-1);
 assert.equal(retry.kind,'agent.incomplete_action_retry');
 assert.deepEqual(retry.payload,{rejected_attempt:'1'.repeat(32),retry_format:'json',action_error:'empty'});
 const secondPage=await observe('retryResume',retry.seq,0,['--diagnostics']);
 assert.deepEqual(seen,[5]);
 const replay=await observe('retryResume',secondPage.records.at(-1).seq,0,['--diagnostics']);
 assert.deepEqual(replay.records,[]);
 const turn=[...firstPage.records,...secondPage.records];
 assert.deepEqual(turn.filter(e=>e.kind==='budget.model_call.started').map(e=>e.payload.attempt_id),['1'.repeat(32),'2'.repeat(32)]);
 const usage=turn.filter(e=>e.kind==='model.usage').map(e=>e.payload);
 assert.deepEqual(usage.reduce(([i,o,c],r)=>[i+r.prompt_tokens,o+r.completion_tokens,c+r.prompt_tokens_details.cached_tokens],[0,0,0]),[24,8,12]);
 assert.equal(turn.filter(e=>e.kind==='run.completed').length,1);
 assert.equal((await observe('retryBasic',0,0)).records[4].kind,'progress');
 const readRetry=await observe('readRetry',0,0,['--diagnostics']);
 assert.deepEqual(readRetry.records.map(e=>e.kind),['agent.read_answer_retry','agent.read_answer_retry','progress','progress','progress','run.completed']);
 assert.deepEqual(readRetry.records[0].payload,{rejected_attempt:'1'.repeat(32),timeout_kind:'deadline'});
 assert.equal(readRetry.records[1].payload.timeout_kind,'idle');
 assert.deepEqual((await observe('readRetry',0,0)).records.map(e=>e.kind),[...Array(5).fill('progress'),'run.completed']);
 const bad=await observe('badRetry',0,0,['--diagnostics']);
 assert.deepEqual(bad.records.map(e=>e.kind),['agent.incomplete_action_retry','progress','progress','progress','progress','agent.incomplete_action_retry','agent.incomplete_action_retry','run.completed']);
 assert.deepEqual(bad.records[6].payload,{rejected_attempt:'1'.repeat(32),action_error:'invalid_edit',retry_format:'stream'});
 assert.deepEqual(bad.records[5].payload,{rejected_attempt:'1'.repeat(32),action_error:'empty'});
 console.log('Recovered a two-request turn from the rejected attempt cursor with distinct usage receipts');
 const partial=await observe('disconnect',0,5);
 const events=[];
 const follow=checkpoint=>followTurn({program:resolve(program),port:observer.address().port,token,
   checkpoint,validate:validate??fixtureRecord,commit:async record=>events.push(record)});
 const detached=await follow({request_id:'selected',run_id:'selected',session_id:'session',seq:0});
 assert.equal(detached.code,5);assert.equal(detached.terminal,undefined);
 assert.equal(detached.checkpoint.seq,11);
 mode='resume';seen=[];
 const finished=await follow(detached.checkpoint);
 assert.equal(finished.code,0);assert.equal(finished.terminal,'run.completed');
 assert.deepEqual(seen,[11]);assert.deepEqual(events.map(e=>e.seq),saved.map(e=>e.seq));
 assert.equal(events.at(-2).payload.content,'雪\nsecond line');
 assert.equal(events.find(e=>e.kind==='model.usage').payload.prompt_tokens_details.cached_tokens,18);
 const empty=await follow(finished.checkpoint);
 assert.equal(empty.code,0);assert.equal(empty.terminal,undefined);
 {
  mode='silentPage';seen=[];
  const records=[];
  const read=checkpoint=>followTurn({program:resolve(program),port:observer.address().port,token,
   checkpoint,validate:validate??fixtureRecord,commit:record=>records.push(record)});
  const start=performance.now();
  const interrupted=await read({request_id:'selected',run_id:'selected',session_id:'session',seq:0});
  const elapsed=performance.now()-start;
  assert.ok(elapsed>=14000&&elapsed<24000,'Expected the 15-second CLI read timeout, observed '+elapsed+' ms');
  assert.equal(interrupted.code,5);assert.equal(interrupted.terminal,undefined);
  assert.deepEqual(interrupted.checkpoint,detached.checkpoint);
  assert.deepEqual(seen,[0,11]);assert.deepEqual(records.map(e=>e.seq),[4,8,10,11]);
  mode='resume';seen=[];
  const recovered=await read(interrupted.checkpoint);
  assert.equal(recovered.code,0);assert.equal(recovered.terminal,'run.completed');
  assert.deepEqual(seen,[11]);assert.deepEqual(records.map(e=>e.seq),saved.map(e=>e.seq));
  console.log('Silent event page detached after '+Math.round(elapsed)+' ms and resumed once from sequence 11');
 }
 {
  const connection={program:resolve(program),port:observer.address().port,token,
   checkpoint:detached.checkpoint,validate:validate??fixtureRecord};
  detach=new AbortController();mode='idle';seen=[];
  const idle=()=>followTurn({...connection,signal:detach.signal,commit:()=>assert.fail()});
  await assert.rejects(idle(),{name:'AbortError'});
  await assert.rejects(idle(),{name:'AbortError'});
  assert.deepEqual(seen,[11]);
  if(process.platform!=='win32'){
   // Stop only our watch subprocess after the backend receives its GET.
   // Linux can leave SIGTERM pending while stopped. macOS may exit immediately.
   const children=channel('child_process');
   const capture=({process:child})=>child.once('spawn',()=>{
    if(child.spawnfile===connection.program&&child.spawnargs.includes('watch'))frozenWatch=child;
   });
   let rescued=false;
   const rescue=setTimeout(()=>{rescued=true;frozenWatch?.kill('SIGKILL');},4000);
   children.subscribe(capture);
   try{
    detach=new AbortController();seen=[];
    await assert.rejects(idle(),{name:'AbortError'});
    assert.deepEqual(seen,[11]);
    assert.equal(rescued,false,'Host hung waiting for a stopped observer');
    assert.ok(['SIGTERM','SIGKILL'].includes(frozenWatch?.signalCode));
    console.log('Stopped watch subprocess detached without cancelling the backend run',frozenWatch.signalCode);
   }finally{
    children.unsubscribe(capture);clearTimeout(rescue);frozenWatch=undefined;
   }
  }
  mode='resume';seen=[];detach=new AbortController();
  const committed=[];
  await assert.rejects(followTurn({...connection,signal:detach.signal,commit:async(event,cursor)=>{
   committed.push(cursor);detach.abort();
  }}),{name:'AbortError'});
  assert.deepEqual(committed.map(c=>c.seq),[12]);
  const resumed=await followTurn({...connection,checkpoint:committed[0],commit:(_,c)=>committed.push(c)});
  assert.equal(resumed.terminal,'run.completed');
  assert.deepEqual(seen,[11,12]);
  assert.deepEqual(committed.map(c=>c.seq),[12,13,14,16,19]);
  console.log('Abort detached a waiting observer and preserved the last transaction without cancelling the run');
 }
 assert.deepEqual(empty.checkpoint,finished.checkpoint);assert.equal(events.length,saved.length);
 {
  const committed=[];
  const reconnect=(scenario,seq,stopOnInput=true)=>{
   mode=scenario;seen=[];
   return followTurn({program:resolve(program),port:observer.address().port,token,stopOnInput,
    checkpoint:{...detached.checkpoint,seq},validate:validate??fixtureRecord,
    signal:AbortSignal.timeout(5000),commit:record=>{
      assert.ok(!JSON.stringify(record).includes(token));committed.push(record.seq);
    }});
  };
  const pending=await reconnect('approval',11);
  assert.equal(pending.code,4);assert.equal(pending.checkpoint.seq,12);
  assert.deepEqual(seen,[11]);
  for(const [name,exit] of [['approval',4],['approvalPaused',4],['approvalWrong',5],['approvalDenied',3]]){
   const again=await reconnect(name,12);
   assert.equal(again.code,exit);assert.deepEqual(again.checkpoint,pending.checkpoint);
   assert.deepEqual(seen,[12]);assert.deepEqual(committed,[12]);
  }
  assert.equal((await reconnect('approvalResolved',11)).terminal,'run.completed');
  assert.deepEqual(seen,[11,12]);
  assert.equal((await reconnect('approval',12,false)).terminal,'run.completed');
  assert.deepEqual(seen,[12,12]);
  assert.equal((await reconnect('approvalDenied',11)).code,3);
  assert.deepEqual(seen,[11]);
  console.log('Approval replay, saved proposal, pause, identity, denial and continuous watch passed');
 }
 console.log('Versioned caller detached on transport loss, resumed Unicode and usage, and kept the terminal cursor');
 assert.deepEqual(partial.records.map(r=>r.seq),[4,8,10,11]);
 assert.equal(partial.records.at(-1).kind,'progress');
 assert.match(partial.err,/after 11/);
 const resumed=await observe('resume',11,0);
 assert.deepEqual(seen,[11]);assert.deepEqual(resumed.records.map(r=>r.seq),[12,13,14,16,19]);
 assert.deepEqual(resumed.records[0].payload,{pending:true});
 assert.equal(resumed.records[1].payload.operation_id,'op');
 assert.deepEqual(resumed.records[2].payload,{prompt_tokens:23,completion_tokens:4,prompt_tokens_details:{cached_tokens:18}});
 assert.equal(resumed.records[3].payload.content,'雪\nsecond line');
 assert.equal(resumed.records.at(-1).kind,'run.completed');
 assert.deepEqual((await observe('terminal',19,0)).records,[]);
 assert.match((await observe('expired',9,2)).err,/cursor_unavailable/);
 for(const name of ['owner','foreign','backwards','missing','malformed'])assert.deepEqual((await observe(name,16,5)).records,[]);
 const race=await observe('race',0,0);assert.deepEqual(seen,[0,16]);assert.deepEqual(race.records.map(r=>r.seq),saved.map(r=>r.seq));
 assert.equal((await observe('cancelled',0,130)).records[0].kind,'run.cancelled');
 for(const mode of ['cancelled','deniedCancellation','unrelatedCancellation']){
  for(const flags of [[],['--diagnostics']]){
   const [event]=(await observe(mode,0,130,flags)).records;
   assert.deepEqual(event.payload,flags.length&&mode==='deniedCancellation'
    ?{state:'cancelled',reason:'permission_denied'}:{state:'cancelled'});
  }
 }
 assert.equal((await observe('failed',0,1)).records[0].kind,'run.failed');
 await observe('receiptUnsupported',11,5,['--tool-receipts']);assert.deepEqual(seen,[]);
 const flags=['--tool-receipts','--search-coverage'];
 await observe('coverageUnsupported',11,5,flags);assert.deepEqual(seen,[]);
 const covered=await observe('coverage',11,0,flags);
 const summary={matches:0,scanned_files:8,truncated:true,limits:['time']};
 assert.deepEqual(covered.records.map(r=>r.payload.data),[summary,undefined,undefined,undefined,undefined]);
 if(validate){
  const r=covered.records[0];
  assert.equal(validate({...r,kind:'tool.failed'}),false);
  assert.equal(validate({...r,payload:{...r.payload,name:'read_file'}}),false);
  for(const data of [{matches:1},{...summary,truncated:false},{...summary,limits:['private']},{...summary,matches:41}])
   assert.equal(validate({...r,payload:{...r.payload,data}}),false);
 }
 const plain=await observe('receiptDefault',11,0,['--diagnostics']);
 assert.ok(plain.records.every(r=>!r.payload.data));
 const observed=await observe('receipt',11,0,['--stop-on-input','--diagnostics','--tool-receipts']);
 assert.deepEqual(observed.records.map(r=>r.payload.data),[
  {exit_code:2,elapsed_ms:93},undefined,{elapsed_ms:93},undefined,{exit_code:0,elapsed_ms:0},undefined
 ]);
 if(validate){
  const failed=observed.records[0];
  assert.equal(validate({...failed,kind:'tool.started'}),false);
  assert.equal(validate({...failed,payload:{...failed.payload,name:'read_file'}}),false);
 }
 const later=await observe('receipt',14,0,['--tool-receipts']);
 assert.deepEqual(later.records.map(r=>r.payload),observed.records.slice(3).map(r=>r.payload));
 const basic=await observe('diagnosticDefault',11,1);
 assert.deepEqual(basic.records.map(r=>r.kind),['progress','progress','progress','run.failed']);
 assert.deepEqual(basic.records.at(-1).payload,{state:'failed'});
 const restarted=await observe('diagnosticRestart',11,1,['--diagnostics']);
 assert.deepEqual(restarted.records.map(r=>r.kind),['budget.model_call.interrupted','budget.model_call.interrupted','progress','run.failed']);
 assert.deepEqual(restarted.records.map(r=>r.payload),[
  {attempt_id:'attempt',was_started:true,reason:'server_restart'},
  {attempt_id:'reserved',was_started:false},{},{state:'failed',reason:'server_restart'}
 ]);
 const details=await observe('diagnosticLimit',11,1,['--diagnostics']);
 assert.deepEqual(details.records.map(r=>r.payload),[
  {...binding,status:503,code:'model_unavailable',retry_at_ms:1000},
  {...binding,source:'native_operation',phase:'response_body'},{},{state:'failed',...limited}
 ]);
 for(const [name,fields] of [['Stream',{reason:'provider_protocol_error',protocol_error_code:'chat_tool_truncated'}],
  ...['attachment_required','server_invalid_command','server_command_restricted','server_browser_disabled','server_commands_disabled',
      'browser_tab_unavailable','browser_binding_changed','browser_origin_changed','browser_challenge','browser_results_unavailable','browser_dispatch_blocked','browser_evidence_missing','read_evidence_missing','command_evidence_missing','process_timeout_uncertain','process_effect_uncertain','xlang_source_changed','trusted_callable_effect_uncertain','desktop_status_unavailable',
      'repeated_read','repeated_edit_conflict','repeated_command','file_version_conflict','command_input_changed','repository_guidance_unavailable','repository_guidance_changed',
      'skill_guidance_unavailable','skill_guidance_changed','permission_denied','permission_expired',
      'execution_budget_exhausted','model_turn_limit','context_capacity_exceeded','context_unavailable']
    .map(reason=>['Server_'+reason,{reason}]),
  ...['chat_quota_exhausted','chat_concurrency_limit','chat_authentication','chat_model_unavailable','chat_context_limit']
    .map(protocol_error_code=>['Chat_'+protocol_error_code,{reason:'provider_protocol_error',protocol_error_code}]),
  ['Concurrency',{...limited,provider_error_code:'concurrency_limit_exceeded'}],
  ['WrongStatus',{reason:'provider_http_error',status:503,retry_at_ms:limited.retry_at_ms}],
  ['Private',{reason:'model_protocol_error'}],['Limit',limited],['Timeout',{...stalled,phase:'response_headers',response_format:'json'}],
  ['TimeoutBody',{...stalled,phase:'response_body',response_format:'stream',received_output:true,first_token_ms:0}],['TimeoutInvalid',stalled],['Uncertain',{reason:'mcp_effect_uncertain'}],['Unknown',{}],['Malformed',{reason:'provider_http_error',status:429}]]){
  const replay=await observe('diagnostic'+name,14,1,['--stop-on-input','--diagnostics']);
  assert.deepEqual(replay.records.map(r=>r.payload),[{state:'failed',...fields}]);
 }
 assert.equal((await observe('slow',0,0)).records.length,65);assert.deepEqual(seen,[0,32,64]);
}finally{await new Promise(resolve=>observer.close(resolve));}
console.log('Read-only JSONL replay, disconnect, projection, terminal races and backpressure passed');
if(validate)console.log('Validated emitted JSONL records against watch-v1.schema.json');

// Simulate a pinned local backend without a model. The real converter,
// workspace checks, stdin parser and subprocess protocol run in the binary.
if(process.platform!=='win32'){
 const {realpathSync,statSync}=await import('node:fs');
 const root=realpathSync(workspace||process.cwd()),folder=statSync(root,{bigint:true});
 const workspace_id='posix-local-file-v1:'+folder.dev+':'+folder.ino,authority_id='a'.repeat(32);
 const request_id='app_test',session_id='selected',run_id='app_run',prompt='Read src/年 度.ts\nReturn only the name';
 const input={request_id,session_id,prompt,workspace_revision:1};
 const recoveredRun='app_'+createHash('sha256').update('xmind.exec.v1/'+request_id).digest('hex');
 const recoveryPath='/v1/runs/'+recoveredRun+'/event-page?after=0';
 let scenario,calls=[],writes=0,holdDiscovery;
 const controls=[];
 const backend=createServer(async(req,res)=>{
  calls.push(req.method+' '+req.url);
  assert.ok(req.headers.authorization==='Bearer '+token);
  const send=(body,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  if(scenario.startsWith('chatScope')){
   const post='POST /v1/operations/op/decision';
   if(scenario==='chatScopeAllow'&&req.method==='POST'){
    assert.equal(calls.at(-1),post);
    let body='';for await(const part of req)body+=part;
    assert.deepEqual(JSON.parse(body),{decision:'allow'});
    return send({state:'ready'});
   }
   assert.equal(req.method,'GET');
   if(req.url==='/v1/sessions/'+session_id+'/history')return send([]);
   if(req.url==='/v1/runs/'+run_id)return send({id:run_id,session_id,state:calls.includes(post)?'completed':'running',graph_root:false,parent_id:''});
   if(req.url.startsWith('/v1/runs/'+run_id+'/events?after='))return send([]);
   const row={id:'op',run_id,state:'awaiting_approval',tool:'create_file',workspace_id,arguments_json:'{"path":"review-marker"}'};
   if(req.url==='/v1/operations/op')return send(scenario==='chatScopeAllow'?row:scenario==='chatScopeResolved'?
    {...row,state:'denied'}:{...row,arguments_json:'{"path":"changed-marker"}'});
   if(req.url==='/v1/runs/'+run_id+'/operations'){
    if(['chatScopeValid','chatScopeAllow','chatScopeResolved','chatScopeEdited'].includes(scenario))return send([row]);
    if(scenario==='chatScopeDuplicate')return send([row,{...row,tool:'replace_file'}]);
    if(scenario==='chatScopeInvalid')return send([row,{...row,id:'../invalid'}]);
    return send([row,{...row,id:'op2',workspace_id:scenario==='chatScopeMissing'?undefined:'foreign'}]);
   }
  }
  if(scenario==='literalControls'){
   if(req.url==='/v1/runs/'+run_id)return send({id:run_id,session_id,state:'running',graph_root:false,parent_id:''});
   if(req.url.startsWith('/v1/runs/'+run_id+'/events?after=')||req.url==='/v1/runs/'+run_id+'/operations')return send([]);
   if(req.method==='POST'){
    let body='';for await(const chunk of req)body+=chunk;
    if(req.url==='/v1/runs/'+run_id+'/cancel'){controls.push('cancel');return send({state:'running'});}
    assert.equal(req.url,'/v1/sessions/'+session_id+'/inbox');
    const item=JSON.parse(body);controls.push(['queued',item.content]);
    assert.equal(item.expected_workspace_id,workspace_id);
    assert.equal(item.expected_workspace_authority_id,authority_id);
    assert.equal(item.expected_workspace_revision,1);
    assert.match(item.id,/^inbox_[a-f0-9]{32}$/);
    return send({id:item.id,content:item.content,session_id,state:'queued',created_ms:123,
     workspace_id,workspace_revision:1},202);
   }
  }
  if(scenario==='failedServerWatch'){
   assert.equal(req.method,'GET');
   if(req.url==='/v1/runs/'+run_id)return send({id:run_id,session_id,state:'failed',graph_root:false,parent_id:''});
   if(req.url==='/v1/sessions/'+session_id+'/history')return send([]);
   if(req.url.startsWith('/v1/runs/'+run_id+'/events?after='))
    return send(req.url.endsWith('=0')?[{seq:1,run_id,kind:'run.failed',data:{
     reason:'no_server_in_session',port:5179,message:token
    }}]:[]);
  }
  if(scenario.startsWith('humanWatch')||scenario==='literalControls'||scenario.startsWith('chatScope')){
   const timed=scenario.startsWith('humanWatchTimeout'),state=timed?'failed':'completed';
   assert.equal(req.method,'GET');
   if(req.url==='/v1/health')return send({api_version:'v1',status:'ok',agent_execution:true,
    provider_profile_admission:true,session_model_selection:true,session_access_modes:true,active_session_map:true,session_usage:true});
   if(req.url==='/v1/sessions/'+session_id+'/usage')return send({session_id,turns:[
    {session_id,run_id,state:'completed',elapsed_ms:512,requests:[
     {kind:'reply',status:'completed',input:30,output:10,cache:0,ms:490,secret:token}]}]});
   if(req.url==='/v1/provider/profiles')return send({active:'test',revision:1,profiles:[
    {id:'test',provider:'cantorserve',route_id:'local',model:'default-model',private:token}]});
   if(req.url==='/v1/sessions/'+session_id+'/model')return send({session_id,revision:5,editable:true,
    selected:{model_id:'saved-model',provider_profile_id:'test',provider_route_id:'local'}});
   if(req.url==='/v1/sessions/'+session_id+'/access')return send({session_id,workspace_id,mode:'full',revision:2});
   if(req.url==='/v1/sessions/'+session_id+'/runs')return send([
    {id:run_id,session_id,state,parent_id:''},{id:'other',session_id,state:'running',parent_id:'',private:token}]);
   if(req.url==='/v1/sessions/'+session_id+'/history')return send([{role:'user',data:{content:token}}]);
   if(req.url==='/v1/sessions/'+session_id+'/inbox')return send({items:[]});
   if(req.url==='/v1/runs/'+run_id)return send({id:run_id,session_id,state,graph_root:false,parent_id:'',private:token});
   if(req.url.startsWith('/v1/runs/'+run_id+'/events?after=')){
    const after=Number(req.url.split('=').at(-1));
    if(timed){
     const attempt_id='a'.repeat(32),next='b'.repeat(32);
     const rows=[
      ['budget.model_call.started',{attempt_id,at_ms:1000}],
      ['agent.model_call_limits',{attempt_id,deadline_ms:480000,first_output_ms:300000,idle_ms:60000,remaining_ms:500000,run_ms:600000}],
      ['budget.model_call.finished',{attempt_id:scenario.endsWith('Mismatch')?next:attempt_id,at_ms:301100}]
     ];
     if(scenario.endsWith('Next'))rows.push(['budget.model_call.started',{attempt_id:next,at_ms:301200}]);
     rows.push(['run.failed',{reason:'provider_timeout',response_format:'stream',timeout_kind:'deadline',
      received_output:scenario.endsWith('Output'),deadline_ms:scenario.endsWith('Call')?480000:300000,elapsed_ms:300100,private:token}]);
     return send(rows.map(([kind,data],i)=>({seq:i+1,run_id,kind,data})).filter(row=>row.seq>after));
    }
    const tool=(seq,kind,name,exit_code)=>({seq,run_id,kind,data:{name,arguments:{private:token},data:{exit_code,elapsed_ms:11,stdout:token}}});
    const killed=tool(1,'tool.failed','run_command',134),ordinary=tool(2,'tool.completed','run_validation',0);
    killed.data.data.termination_signal=6;
    ordinary.data.data.termination_signal=9;
    return send([killed,ordinary,
     tool(3,'tool.completed','read_file',77),tool(4,'tool.failed','run_command',token),
     tool(5,'tool.completed','run_command',4294967296),
     {seq:6,run_id,kind:'budget.model_call.started',data:{attempt_id:'a'.repeat(32),at_ms:1000}},
     {seq:7,run_id,kind:'agent.model_call_limits',data:{attempt_id:'a'.repeat(32),deadline_ms:300000,first_output_ms:200000,idle_ms:60000,remaining_ms:400000,run_ms:600000}},
     {seq:8,run_id,kind:'agent.provider_traffic',data:{attempt_id:'b'.repeat(32),at_ms:2000}},
     {seq:9,run_id,kind:'agent.provider_traffic',data:{attempt_id:'a'.repeat(32),at_ms:11000,private:token,sse_comment:true}},
     {seq:10,run_id,kind:'agent.provider_traffic',data:{attempt_id:'a'.repeat(32),at_ms:10000}},
     {seq:11,run_id,kind:'budget.model_call.finished',data:{attempt_id:'a'.repeat(32),at_ms:12000}},
     {seq:12,run_id,kind:'agent.provider_traffic',data:{attempt_id:'a'.repeat(32),at_ms:22000}},
     {seq:13,run_id,kind:'agent.incomplete_action_retry',data:{rejected_attempt:'a'.repeat(32),action_error:'empty',retry_format:'json'}},
     {seq:14,run_id,kind:'model.text',data:{pending:true,text:token}},
     {seq:15,run_id,kind:'model.refusal',data:{pending:true,text:token}},
     {seq:16,run_id,kind:'agent.work_plan',data:{revision:2,steps:['inspect','test'],current:2,raw:token}},
     {seq:17,run_id,kind:'agent.work_plan',data:{revision:3,steps:['inspect',token],current:1}},
     {seq:18,run_id,kind:'agent.work_plan',data:{revision:1,steps:['inspect','edit'],current:1}},
     {seq:19,run_id,kind:'agent.invalid_proposal',data:{shape:'rebuild_required',text:token}},
     {seq:20,run_id,kind:'run.completed',data:{}}].filter(row=>row.seq>after));
   }
  }
  if(scenario?.startsWith('menu')){
   assert.equal(req.method,'GET');
   if(req.url==='/v1/health')return send({api_version:'v1',status:'ok',application_inbox:true,
    session_access_modes:true,skill_controls:true,workspace_commands:true,agent_execution:true});
   if(req.url==='/v1/sessions/'+session_id+'/access')return send({session_id,workspace_id,mode:'full',
    revision:scenario==='menuRace'&&calls.includes('GET /v1/workspace/commands')?3:2});
   if(req.url==='/v1/workspace/skills')return send({workspace_id,authority_id,skills:[{id:'guide',description:token}]});
   if(req.url==='/v1/workspace/commands'){
    if(scenario==='menuDenied')return send({error:token},403);
    return send({workspace_id,authority_id:scenario==='menuForeign'?'b'.repeat(32):authority_id,
     commands:[{id:'MCP'},{id:'team/build',description:token},{id:'Team/build'}]});
   }
  }
  if(req.url==='/v1/health'&&holdDiscovery){
   const hold=holdDiscovery;holdDiscovery=undefined;
   await new Promise(resolve=>hold(resolve));
  }
  if(req.url==='/v1/health')return send({api_version:'v1',status:'ok',watch_jsonl:true,application_inbox:scenario.startsWith('queue')||scenario.startsWith('outcome'),
   session_usage:scenario.startsWith('sessionUsage'),watch_call_limits:scenario==='sessionUsageLimits',
   watch_tool_receipts:scenario.startsWith('outcome')||['diagnostic','hostApproval','hostRestart'].includes(scenario),watch_diagnostics:scenario.startsWith('retryDisk')||['diagnostic','hostApproval','hostRestart','hostUsage'].includes(scenario),exec_jsonl:scenario!=='readonly'});
  if(req.url==='/v1/info')return send({version:'test'});
  if(req.url==='/v1/workspace')return send({configured:true,root,workspace_id:scenario==='wrong'?'foreign':workspace_id,
   authority_id:scenario==='changedApproval'&&calls.includes('GET '+recoveryPath)?'b'.repeat(32):authority_id});
  if(req.url==='/v1/workspace/membership')return send({workspace_id,revision:1});
  if(scenario.startsWith('sessionUsage')){
   assert.equal(req.method,'GET');assert.equal(req.url,'/v1/sessions/'+session_id+'/usage');
   if(scenario==='sessionUsageDenied')return send({detail:token},403);
   if(scenario==='sessionUsageMissing')return send({detail:token},404);
   const rows=[{run_id,session_id,state:'completed',elapsed_ms:5000,content:token,requests:[
    {kind:'retry',status:'retried',retry_reason:'incomplete_action',action_error:'empty',response_format:'stream',retry_format:'json',content_state:token,input:12,output:4,cache:0,ms:1300,ttft:500,model:'model-1',secret:token},
    {kind:'reply',status:'completed',input:15,input_partial:true,output:5,cache:6,ms:1400}]},
    {run_id:'second',session_id,state:'failed',requests:[{kind:'attempt',status:'failed',failure:'provider_timeout',ms:100,phase:'response_body',received_output:true,ttft:0,timeout_kind:'deadline',response_format:token}]},
    {run_id:'local',session_id,state:'completed',elapsed_ms:30,requests:[]}];
   if(scenario==='sessionUsageIncomplete')rows[1].requests[0]={kind:'attempt',status:'failed',failure:'provider_incomplete_action',action_error:'invalid_action',ms:100,content:token};
   const limits={deadline_ms:2000,idle_ms:500,remaining_ms:3000,run_ms:4000,first_output_ms:1000,private:token};
   rows[0].requests[0].limits=limits;
   rows[0].requests[1].limits={...limits,remaining_ms:1000};
   rows[1].requests[0].limits={...limits,first_output_ms:2001};
   if(scenario==='sessionUsageLimits')rows[0].requests[1].limits={deadline_ms:900,idle_ms:500,remaining_ms:1800000,run_ms:1800000};
   rows[0].failure_reason='repeated_read';
   rows[1].failure_reason=scenario==='sessionUsageIncomplete'?token:'provider_timeout';
   if(scenario.startsWith('sessionUsageProtocol')){
    const request={kind:'attempt',status:'failed',failure:'provider_protocol_error',protocol_error_code:'chat_stream_error',message:token};
    rows[1].failure_reason='provider_protocol_error';
    rows[1].requests=[{...request},request];
    if(scenario==='sessionUsageProtocolPrivate')request.protocol_error_code=token;
    if(scenario==='sessionUsageProtocolStale')rows[1].failure_reason='provider_http_error';
   }
   if(scenario.startsWith('sessionUsageHttp')){
    const request={kind:'attempt',status:'failed',failure:'provider_http_error',http_status:429,
     provider_error_code:'concurrency_limit_exceeded',retry_at_ms:1900000000000,body:token,headers:token};
    rows[1].failure_reason='provider_http_error';
    rows[1].requests=[{...request},request];
    if(scenario==='sessionUsageHttpBad')Object.assign(request,{http_status:400,retry_at_ms:60000});
    if(scenario==='sessionUsageHttpPrivate')Object.assign(request,{provider_error_code:token,retry_at_ms:253402300800000});
    if(scenario==='sessionUsageHttpStale')rows[1].failure_reason='server_restart';
   }
   if(scenario==='sessionUsageEmpty'){
    const retry=rows[0].requests[0];
    retry.content_state='empty';
    rows[0].requests[1].content_state='null';
    rows[1].failure_reason='provider_incomplete_action';
    const failure={kind:'attempt',status:'failed',failure:'provider_incomplete_action',action_error:'empty',response_format:'json'};
    rows[1].requests=['missing','null','whitespace',token,null].map(content_state=>({...failure,content_state}));
    rows[1].requests.push({...failure,action_error:'invalid_edit',content_state:'empty'},
      {...failure,response_format:token,content_state:'empty'});
   }
   if(scenario==='sessionUsageMismatch')rows[1].session_id='other';
   if(scenario==='sessionUsageDuplicate')rows.push(rows[0]);
   if(scenario==='sessionUsageNegative')rows[0].requests[0].input=-1;
   if(scenario==='sessionUsageTiming'){
    rows[0].requests[0].ttft=1400;
    rows[0].requests[1].ttft=900;
    rows[1].cancellation_reason='permission_denied';
    rows.push({run_id:'cancelled',session_id,state:'cancelled',cancellation_reason:'permission_denied',requests:[{kind:'attempt',status:'unconfirmed',ms:100}]});
    rows.push({run_id:'partial',session_id,state:'running',requests:[{kind:'attempt',status:'running',ttft:900}]});
   }
   if(scenario==='sessionUsageOverflow')rows[0].requests[0].input=Number.MAX_SAFE_INTEGER;
   return send({session_id,turns:rows,unused:token});
  }
  if(scenario.startsWith('outcome')){
   assert.equal(req.method,'GET');
   if(req.url==='/v1/runs/'+run_id){
    if(scenario==='outcomeMissing')return send({detail:token},404);
    if(scenario==='outcomeDenied')return send({detail:token},403);
    return send({id:run_id,session_id:scenario==='outcomeSession'?'other':session_id,
     state:scenario==='outcomeLive'?'running':['outcomeSession','outcomeHost'].includes(scenario)?'completed':'failed',
     parent_id:scenario==='outcomeChild'?'parent':'',node_id:'',graph_root:false});
   }
   assert.equal(req.url,'/v1/runs/'+run_id+'/operations');
   const path='src/年 度.ts',folder_id='folder',after_sha256='b'.repeat(64),before_sha256='a'.repeat(64);
   const file={workspace_id,path,file_id:'file',after_sha256,before_sha256};
   const entry=(id,tool,plan,result,state='succeeded')=>({id,run_id,tool,state,workspace_id,
    arguments_json:JSON.stringify({...plan,private:token}),result_json:JSON.stringify({...result,private:token})});
   const plan={...file,folder_id,workspace_revision:1,target_workspace_id:workspace_id};
   const edit=entry('edit','replace_file',plan,file);
   if(scenario==='outcomeScope')edit.workspace_id='foreign';
   if(scenario==='outcomeRun')edit.run_id='foreign';
   if(scenario==='outcomeDuplicate')return send([edit,edit]);
   if(scenario==='outcomeRemoval'){
    const before_content='備忘 '+token,removed_size=Buffer.byteLength(before_content);
    const removed_sha256=createHash('sha256').update(before_content).digest('hex');
    const removal=(n,changes={},receipt={})=>{
     const patch_id=n.toString(16).padStart(32,'0'),operation_id=patch_id+'-0';
     return entry(operation_id,'patch_file',{
      path,workspace_id,folder_id:workspace_id,target_workspace_id:workspace_id,workspace_revision:1,
      file_id:'file',parent_id:'dir',action:'delete',posix_removal_version:1,
      patch_id,patch_index:0,patch_file_count:1,before_exists:true,after_exists:false,
      before_content,before_sha256:removed_sha256,after_content:'',...changes
     },{operation_id,state:'succeeded',action:'delete',workspace_id,path,file_id:'file',
       parent_id:'dir',after_exists:false,removed_size,removed_sha256,...receipt});
    };
    return send([removal(1),removal(2,{patch_id:'abc'}),removal(3,{posix_removal_version:undefined}),
     removal(4,{patch_file_count:2}),removal(5,{patch_index:1}),removal(6,{folder_id:'other'}),
     removal(7,{before_exists:false}),removal(8,{after_content:'conflict'}),removal(9,{posix_removal_version:2}),
     removal(10,{},{removed_size:before_content.length}),removal(11,{},{parent_id:'other'}),
     removal(12,{},{file_id:'other'}),removal(13,{},{removed_sha256:'c'.repeat(64)}),
     removal(14,{},{operation_id:'stale'}),removal(15,{},{patch_index:0}),removal(16,{},{after_exists:true}),
     removal(17,{},{path:'other'}),removal(18,{},{state:'failed'}),removal(19,{},{patch_id:'extra'})]);
   }
   const output=scenario==='outcomeHost'?token+'\nTest project /private\n1/2 Test #1: pass ...   Passed    0.01 sec\n'+
     '2/2 Test #2: hidden ...***Failed    0.01 sec\n50% tests passed, 1 tests failed out of 2\n'+
     'Total Test time (real) =   0.02 sec\nThe following tests FAILED:\n2 - hidden (Failed)\n':token+'\nTest Files  1 failed (1)\nTests  1 failed | 2 passed (3)\nStart at  11:00:00\nDuration  2s\n';
   const stdout={encoding:'utf-8',data:output,byte_count:Buffer.byteLength(output),retained_bytes:Buffer.byteLength(output)};
   const aborted='ℹ tests 2\nℹ suites 0\nℹ pass 1\nℹ fail 0\nℹ cancelled 1\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 2.73\n'+
     '\n✖ failing tests:\n\ntest at [eval]:1:75\n✖ abort (0.08ms)\n  AbortError: '+token+'\n';
   const process={operation_id:'cmd',profile_id:'build',exit_code:1,elapsed_ms:0,termination:'exited',process_tree_retired:true};
   const command=(id,overrides,state)=>entry(id,'run_process',{workspace_id,profile_id:'build',arguments:[token]},
    {...process,operation_id:id,stdout:token,...overrides},state);
   const channel=data=>({encoding:'utf-8',data,byte_count:Buffer.byteLength(data),retained_bytes:Buffer.byteLength(data)});
   const empty={exit_code:0,truncated:false,stdout:channel('Test project /private/'+token+'\n'),
     stderr:channel('No tests were found!!!\n')};
   const suite=(id,exit_code,passed,failed,skipped,state)=>command(id,{
    exit_code,truncated:false,stdout:channel('ℹ tests 2\nℹ suites 0\nℹ pass '+passed+'\nℹ fail '+failed+
      '\nℹ cancelled 0\nℹ skipped '+skipped+'\nℹ todo 0\nℹ duration_ms 2.73\n')},state);
   const patch={patch_id:'patch',patch_index:0,action:'move'};
   const to='src/new.ts';
   const check=(id,observation,overrides={},rpc={})=>{
    const plan={peer_tool:'browser_check',server_config_id:'xmind-browser',config_revision:1,
      arguments_json:JSON.stringify({url:'http://127.0.0.1:5173/',expect:token})};
    const response={jsonrpc:'2.0',id:'req',result:{content:[{type:'text',text:typeof observation==='string'?observation:JSON.stringify(observation)}]},...rpc};
    return entry(id,'mcp_tool',plan,{operation_id:id,acknowledged_by_peer:true,request_id:'req',
      server_config_id:plan.server_config_id,config_revision:1,response_json:JSON.stringify(response),...overrides});
   };
   const ok={passed:true,matched:true,typed:false,clicked:false,errors:0,status:200,text:token};
   const saved=(id,source={},counts={})=>({
    ...command(id,{truncated:true,stdout:{byte_count:33450},output_artifact:{operation_id:id,state:'complete',stdout_bytes:33450}}),
    test_output:{run_id,operation_id:id,stdout_bytes:33450,...source},
    reported_tests:{runner:'CTest',total:62,passed:42,failed:20,skipped:0,todo:0,private:token,...counts}});
   return send([edit,entry('move','patch_file',{...plan,...patch,destination_path:to},
    {...file,...patch,path:to,source_path:path,operation_id:'move',state:'succeeded'}),
    entry('mismatch','replace_file',plan,{...file,after_sha256:'0'.repeat(64)}),
    entry('escape','replace_file',{...plan,path:'../'+token},{...file,path:'../'+token}),
    command('cmd',{stdout,truncated:false}),command('bad',{operation_id:'foreign'}),command('timeout',{termination:'timed_out',exit_code:137},'uncertain'),
    command('negative',{elapsed_ms:-1}),command('live',{process_tree_retired:false},'executing'),
    entry('external','mcp_tool',{},{},'uncertain'),
    check('page',ok),check('missing',{passed:false,reason:'expect'}),check('unknown',{passed:false,reason:token}),
    check('wrongop',ok,{operation_id:'other'}),check('wrongserver',ok,{server_config_id:'other'}),
    check('wrongrevision',ok,{config_revision:2}),check('wrongrequest',ok,{request_id:'other'}),
    check('unconfirmed',ok,{acknowledged_by_peer:false}),check('rpcerror',ok,{},{error:{message:token}}),
    check('unmatched',{...ok,matched:false}),check('pageerrors',{...ok,errors:1}),
    check('badstatus',{...ok,status:404}),check('duplicate','{"passed":true,"passed":false}'),
    entry('ordinary','mcp_tool',{peer_tool:'other'},{}),
    command('aborted',{truncated:false,stdout:{encoding:'utf-8',data:aborted,
      byte_count:Buffer.byteLength(aborted),retained_bytes:Buffer.byteLength(aborted)}}),
    command('no-match',empty),command('partial',{...empty,truncated:true}),
    saved('saved'),saved('other-run',{run_id:'other'}),saved('bad-total',{},{total:63}),
    saved('partial-size',{stdout_bytes:33449}),saved('foreign',{operation_id:'other'}),
    saved('rust',{},{runner:'Rust',total:3,passed:1,failed:1,skipped:1}),
    ...(scenario==='outcomeHost'?[
     suite('all-pass',0,2,0,0),suite('nonzero',1,2,0,0),suite('some-skipped',0,1,0,1),
     suite('all-skipped',0,0,0,2),suite('failed-assertion',0,1,1,0),suite('op-failed',0,2,0,0,'failed')
    ]:[])]);
  }
  const inboxPath='/v1/sessions/'+session_id+'/inbox';
  if(req.url===inboxPath){
   assert.equal(req.method,'POST');writes++;
   let raw='';req.setEncoding('utf8');for await(const chunk of req)raw+=chunk;
   assert.deepEqual(JSON.parse(raw),{id:request_id,content:prompt,expected_workspace_id:workspace_id,
     expected_workspace_revision:1,expected_workspace_authority_id:authority_id});
   if(scenario==='queueLost')return res.destroy();
   if(scenario==='queueFull')return send({detail:'Agent queue is full'},503);
   if(scenario==='queueUnknown')return send({detail:token},503);
   const receipt={id:request_id,session_id,workspace_id,workspace_revision:1,state:'queued',content:prompt};
   res.writeHead(202,{'Content-Type':'application/json'});
   return res.end(JSON.stringify(receipt).replace('{','{"id":"wrong",'));
  }
  if(req.url===inboxPath+'/'+request_id){
   if(req.method==='DELETE'){writes++;res.writeHead(204);return res.end();}
   assert.equal(req.method,'GET');
   if(scenario==='queueCancelled')return send({id:request_id,session_id,workspace_id,workspace_revision:1,state:'cancelled'});
   if(scenario==='queueOld')return send({id:request_id,session_id,workspace_id,workspace_revision:2,state:'claimed',run_id});
   if(scenario==='queueHeld'||scenario.startsWith('queueHold-'))return send({id:request_id,session_id,workspace_id,workspace_revision:1,state:'queued',
     hold_reason:scenario==='queueHeld'?'previous_turn_failed':scenario.slice('queueHold-'.length)});
   return send({id:request_id,session_id:scenario==='queueForeign'?'other':session_id,
    workspace_id,workspace_revision:1,state:'claimed',run_id});
  }
  if(req.url===recoveryPath){
   assert.equal(req.method,'GET');
   if(scenario==='missing')return send({},404);
   if(['recoverApproval','changedApproval'].includes(scenario))return send({schema_version:1,run_id:recoveredRun,session_id,
    request_id,after:0,after_terminal:false,state:'running',
    events:[{run_id:recoveredRun,seq:1,kind:'operation.awaiting_approval',payload:{operation_id:'op'}}]});
   return send({schema_version:1,run_id:recoveredRun,session_id,
    request_id:scenario==='unrelated'?'other':request_id,after:0,after_terminal:false,state:'completed',
    events:['run.queued','run.completed'].map((kind,i)=>({run_id:recoveredRun,seq:i+1,kind,payload:{}}))});
  }
  if(req.url==='/v1/application-runs'){
   assert.equal(req.method,'POST');writes++;
   let raw='';req.setEncoding('utf8');for await(const chunk of req)raw+=chunk;
   assert.deepEqual(JSON.parse(raw),{request_id,session_id,prompt,protocol:1,expected_workspace_id:workspace_id,
    expected_workspace_authority_id:authority_id,expected_workspace_revision:1});
   if(scenario==='lost'){res.destroy();return;}
   if(scenario==='conflict')return send({detail:token},409);
   if(scenario==='duplicateProvider'){
    res.writeHead(409,{'Content-Type':'application/json'});
    return res.end('{"code":"unrelated","code":"provider_not_configured","detail":"invalid"}');
   }
   if(scenario==='noProvider')return send({code:'provider_not_configured',detail:token},409);
   if(scenario==='lockedKey')return send({code:'provider_key_unavailable',detail:token},409);
   if(scenario.startsWith('busy')){
    const rejection={schema_version:1,request_id,workspace_id,workspace_revision:1,admitted:false,reason:'capacity_full'};
    if(scenario==='busyDuplicate'){
     res.writeHead(503,{'Content-Type':'application/json'});
     return res.end(JSON.stringify(rejection).replace('{','{"admitted":true,'));
    }
    if(scenario==='busyGeneric')return send({detail:token},503);
    const changes={busyForeign:{request_id:'other'},busyWorkspace:{workspace_id:'foreign'},
      busyRevision:{workspace_revision:2},busyExtra:{extra:token},busyAdmitted:{admitted:true},
      busyType:{admitted:0},busyReason:{reason:'unavailable'}};
    return send({...rejection,...changes[scenario]},503);
   }
   return send({schema_version:1,run_id,session_id,request_id:scenario==='mismatch'?'different':request_id,workspace_id,workspace_revision:1},202);
  }
  if(req.url==='/v1/operations/op')return send({run_id:scenario==='recoverApproval'?recoveredRun:run_id,id:'op',state:'awaiting_approval',arguments_json:token});
  if(req.url==='/v1/runs/'+run_id+'/event-page?after=12'&&scenario==='hostRestart'){
   assert.equal(req.headers['x-xmind-watch-tool-receipts'],'1');
   assert.equal(req.method,'GET');
   return send({schema_version:1,run_id,session_id,request_id,after:12,after_terminal:false,state:'failed',
    events:[{run_id,seq:13,kind:'budget.model_call.interrupted',payload:{attempt_id:'attempt',was_started:true,reason:'server_restart',body:token}},
     {run_id,seq:14,kind:'run.failed',payload:{reason:'server_restart',message:token}}]});
  }
  if(req.url==='/v1/runs/'+run_id+'/event-page?after=9'){
   assert.equal(req.method,'GET');
   return send({schema_version:1,run_id,session_id,request_id:scenario==='foreign'?'other':request_id,
    after:9,after_terminal:false,state:'completed',events:[{run_id,seq:14,kind:'run.completed',payload:{}}]});
  }

  if(scenario.startsWith('retryDisk')){
   assert.equal(req.headers['x-xmind-watch-diagnostics'],'1');
   assert.equal(req.headers['x-xmind-watch-action-failures'],'1');
   assert.equal(req.method,'GET');
   const after=req.url.endsWith('after=0')?0:4;
   assert.equal(req.url,'/v1/runs/'+run_id+'/event-page?after='+after);
   if(after&&scenario.endsWith('Drop'))return res.destroy();
   const timeout=scenario.startsWith('retryDiskTimeout');
   const http=scenario.startsWith('retryDiskHttp');
   const fail=http||timeout||scenario.startsWith('retryDiskProtocol')||scenario.startsWith('retryDiskFail');
   const edit=scenario.startsWith('retryDiskEdit');
   const attempt_id=(after?'2':'1').repeat(32);
   const usage={prompt_tokens:12,completion_tokens:4,prompt_tokens_details:{cached_tokens:6}};
   const events=[
    ['budget.model_call.started',{attempt_id,at_ms:after?5000:1000}],
    ['model.usage',usage],
    ['budget.model_call.finished',{attempt_id,at_ms:after?6500:4500,...(after&&!fail?{elapsed_ms:1483,first_token_ms:1200}:{})}]
   ];
   if(!after)events.push(['agent.incomplete_action_retry',{rejected_attempt:attempt_id,
    action_error:edit?'invalid_edit':scenario.startsWith('retryDiskPlan')?'missing_plan':'empty',retry_format:edit||scenario.startsWith('retryDiskStream')?'stream':'json'}]);
   else if(scenario.startsWith('retryDiskProtocol')){
    events.push(['run.failed',{reason:'provider_protocol_error',protocol_error_code:scenario==='retryDiskProtocol'?'chat_stream_error':token,
     status:503,provider_error_code:'model_unavailable',retry_at_ms:1900000000000,body:token}]);
   }
   else if(http){
    events.splice(1,1); // The failed HTTP request has no token receipt.
    const failure=scenario==='retryDiskHttpLimit'?limited:{reason:'provider_http_error',status:503,
     provider_error_code:scenario==='retryDiskHttpMismatch'?'insufficient_quota':scenario==='retryDiskHttpService'?'service_unavailable':'model_unavailable',
     retry_at_ms:scenario==='retryDiskHttpMismatch'?'30000':1900000000001};
    events.push(['run.failed',{...failure,body:token}]);
   }
   else if(timeout)events.push(['run.failed',{reason:'provider_timeout',timeout_kind:'idle',phase:'response_body',
    response_format:'json',idle_ms:1000,deadline_ms:30000,elapsed_ms:1490,received_output:true,first_token_ms:420,private:token}]);
   else if(fail)events.push(['run.failed',{reason:'provider_incomplete_action',
    action_error:scenario==='retryDiskFailEmpty'?'empty':scenario==='retryDiskFailMalformed'?token:'output_limit',
    content_state:'empty',private:token}]);
   else events.push(['conversation.assistant',{content:'Recovered',usage}],['run.completed',{}]);
   return send({schema_version:1,request_id,run_id,session_id,after,after_terminal:false,
    state:!after?'running':fail?'failed':'completed',
    events:events.map(([kind,payload],i)=>({run_id,seq:after+i+1,kind,payload}))});
  }
  if(scenario==='hostUsage'){
   assert.equal(req.headers['x-xmind-watch-diagnostics'],'1');
   const events=[], first={attempt_id:'1'.repeat(32)},second={attempt_id:'2'.repeat(32)};
   const add=(kind,payload)=>events.push({run_id,seq:events.length+1,kind,payload});
   const usage={prompt_tokens:12,completion_tokens:4,prompt_tokens_details:{cached_tokens:6}};
   add('budget.model_call.started',{...first,at_ms:1000});
   add('model.usage',{...usage,completion_tokens:1});
   add('agent.model_call_limits',{...first,deadline_ms:300000,first_output_ms:200000,idle_ms:60000,remaining_ms:1500000,run_ms:1800000});
   add('agent.provider_traffic',{...first,at_ms:3000,raw:token,sse_comment:true});
   add('agent.provider_traffic',{...first,at_ms:2000});
   add('agent.provider_traffic',{...second,at_ms:4000});
   for(let n=0;n<96;n++)add('model.text',{text:'x'});
   add('model.usage',usage);
   add('budget.model_call.finished',{...first,at_ms:4500});
   add('agent.incomplete_action_retry',{rejected_attempt:first.attempt_id,action_error:'empty',retry_format:'json'});
   add('budget.model_call.started',{...second,at_ms:5000});
   add('model.usage',usage);
   add('budget.model_call.finished',{...second,at_ms:6500});
   add('conversation.assistant',{content:'Recovered',usage});
   add('run.completed',{});
   const after=Number(new URL(req.url,'http://localhost').searchParams.get('after'));
   assert.ok([0,32,64,96].includes(after));
   assert.equal(req.method,'GET');
   assert.equal(req.url,'/v1/runs/'+run_id+'/event-page?after='+after);
   return send({schema_version:1,request_id,run_id,session_id,after,after_terminal:false,
    state:after===96?'completed':'running',events:events.slice(after,after+32)});
  }
  assert.equal(req.method,'GET');assert.equal(req.url,'/v1/runs/'+run_id+'/event-page?after=0');
  if(scenario==='diagnostic'){
   assert.equal(req.headers['x-xmind-watch-tool-receipts'],'1');
   assert.equal(req.headers['x-xmind-watch-diagnostics'],'1');
   return send({schema_version:1,run_id,session_id,request_id,after:0,after_terminal:false,state:'failed',
    events:[{run_id,seq:9,kind:'run.failed',payload:{...limited,message:token}}]});
  }
  const approval=scenario==='approval'||scenario==='hostApproval';
  send({schema_version:1,request_id:scenario==='foreign_stream'?'other':scenario==='queueRecovered'?run_id:request_id,run_id,session_id,after:0,after_terminal:false,
   state:approval?'running':'completed',events:[{run_id,seq:9,kind:'run.queued',payload:{}},approval?
    {run_id,seq:12,kind:'operation.awaiting_approval',payload:{operation_id:'op',tool:'create_file',arguments:token}}:
    {run_id,seq:14,kind:'run.completed',payload:{secret:token}}]});
 });
 await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));
 async function submit(name,expected,body=input,protocol='1'){
  scenario=name;calls=[];writes=0;
  const args=['--port',String(backend.address().port),'exec','--workspace',root,'--stdin','--jsonl','--protocol',protocol];
  if(name==='noReceipts')args.push('--tool-receipts');
  const child=spawn(program,args,{env,stdio:['pipe','pipe','pipe']});
  const done=once(child,'close');let out='',err='';
  child.stdout.on('data',chunk=>out+=chunk);child.stderr.on('data',chunk=>err+=chunk);
  child.stdin.end(typeof body==='string'?body:JSON.stringify(body));
  const [code]=await done;
  assert.equal(code,expected,name+' '+err);
  assert.ok(!(out+err).includes(token)&&!(out+err).includes('年 度.ts'));
  if(name==='noProvider')assert.match(err,/^provider_not_configured \(request /);
  if(name==='lockedKey')assert.match(err,/^provider_key_unavailable \(request /);
  if(name==='invalid')assert.deepEqual(calls,[]);
  assert.equal(writes,['invalid','stale','wrong','noReceipts'].includes(name)?0:1);
  if(!['approval','accepted'].includes(name)){assert.equal(out,'');return;}
  const rows=out.trimEnd().split('\n').map(x=>JSON.parse(x));
  assert.equal(rows.length,2);
  for(const record of rows){
   if(validate)assert.ok(validate(record),JSON.stringify(validate.errors));
   assert.equal(record.request_id,request_id);assert.equal(record.session_id,session_id);assert.equal(record.run_id,run_id);
  }
  if(name==='approval'){
   assert.match(err,/watch app_run --after 12 --jsonl/);
   assert.equal(rows.at(-1).kind,'operation.awaiting_approval');
  }else assert.equal(rows.at(-1).kind,'run.completed');
 }
 try{
  for(const name of ['chatScopeForeign','chatScopeMissing','chatScopeDuplicate','chatScopeInvalid','chatScopeResolved','chatScopeEdited','chatScopeAllow','chatScopeValid']){
   scenario=name;calls=[];
   const human=['chatScopeMissing','chatScopeInvalid','chatScopeResolved'].includes(name);
   const answer=['chatScopeResolved','chatScopeAllow'].includes(name)?'/allow op':name==='chatScopeEdited'?'/deny op':'/exit';
   const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'chat'],
    {env:{...env,XMIND_CLI_OUTPUT:human?'human':'json'},stdio:['pipe','pipe','pipe'],timeout:5000});
   let out='',err='';
   child.stdout.on('data',x=>out+=x);
   child.stderr.on('data',x=>{
    err+=x;
    if(err.includes('/exit to detach.')&&!child.stdin.writableEnded)child.stdin.end(answer+'\n');
   });
   child.stdin.write('/watch '+run_id+'\n');
   const [code]=await once(child,'close');
   if(name==='chatScopeAllow'){
    assert.equal(code,0,err);
    assert.match(out,/operation_decision_result/);
    assert.deepEqual(calls.filter(c=>!c.startsWith('GET ')),['POST /v1/operations/op/decision']);
    assert.ok(calls.indexOf('GET /v1/operations/op')>=0);
    assert.ok(calls.indexOf('GET /v1/operations/op')<calls.indexOf('POST /v1/operations/op/decision'));
    continue;
   }
   assert.ok(calls.every(c=>c.startsWith('GET ')));
   if(name==='chatScopeValid'){
    assert.equal(code,0,err);
    assert.match(out,/operation_review/);
    assert.match(out,/review-marker/);
   }else if(answer!=='/exit'){
    assert.ok(code>0);
    assert.match(err,/Approval changed. No decision sent/);
    assert.doesNotMatch(out+err,/changed-marker/);
    assert.equal(calls.filter(c=>c==='GET /v1/operations/op').length,1);
   }else{
    assert.doesNotMatch(out+err,/operation_review|review-marker|Enter \/allow/);
    assert.match(err,['chatScopeDuplicate','chatScopeInvalid'].includes(name)?
     /Invalid approval identity/:/Approval workspace mismatch/);
    assert.ok(code>0);
   }
  }
  {
   scenario='literalControls';calls=[];
   const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'chat'],
    {env,stdio:['pipe','pipe','pipe'],timeout:8000});
   const done=once(child,'close');let err='';
   child.stdout.resume();child.stderr.on('data',x=>err+=x);
   // Keep stdin open so these lines take the live interactive path.
   child.stdin.write('//server stop 5173\n/watch '+run_id+'\n//cancel\n//exit\n//SERVER\tstop 5173\n///path\n/cancel\n/exit\n');
   const [code]=await done;
   assert.equal(code,0,err);
   assert.deepEqual(controls,[['queued','/cancel'],['queued','/exit'],['queued','//path'],'cancel']);
   assert.equal(calls.filter(call=>call.startsWith('GET /v1/sessions/'+session_id+'/inbox/')).length,0);
   assert.equal(err.match(/Cannot send \/\/server/g)?.length,2);
   assert.match(err,/Detached from run/);
  }
  {
   scenario='failedServerWatch';calls=[];
   const child=spawn(program,['--port',String(backend.address().port),'watch',run_id],
    {env:{...env,XMIND_CLI_OUTPUT:'human'},stdio:['ignore','pipe','pipe'],timeout:5000});
   let out='',err='';
   child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
   const [code]=await once(child,'close');
   assert.equal(code,1);
   assert.equal(out,'');
   assert.ok(calls.every(c=>c.startsWith('GET ')));
   assert.ok(!err.includes(token));
   assert.match(err,/does not own a server on port 5179.*\/server start 5179 \/path PROGRAM/);
  }
  {
   for(const suffix of ['','Next','Call','Mismatch','Output']){
    scenario='humanWatchTimeout'+suffix;calls=[];
    const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'chat'],
     {env:{...env,XMIND_CLI_OUTPUT:'human'},stdio:['pipe','pipe','pipe']});
    let out='',err='';
    child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
    child.stdin.end('/watch '+run_id+'\n/exit\n');
    assert.equal((await once(child,'close'))[0],1);
    assert.ok(calls.every(c=>c.startsWith('GET ')));
    assert.ok(!(out+err).includes(token));
    assert.match(err,suffix?/Provider call deadline reached/:/Provider first output limit reached after 300100 ms/);
   }
   scenario='humanWatch';calls=[];
   const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'chat'],
    {env:{...env,XMIND_CLI_OUTPUT:'human'},stdio:['pipe','pipe','pipe']});
   let out='',err='';
   child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
   child.stdin.end('/watch '+run_id+'\n/usage\n/exit\n');
   const [code]=await once(child,'close');
   assert.equal(code,0);
   assert.ok(calls.every(c=>c.startsWith('GET ')));
   assert.ok(!(out+err).includes(token));
   assert.match(err,/Attached to run app_run in session selected/);
   assert.match(out,/Input 30  Output 10  Cached 0  Total 40/);
   assert.match(out,/Model ms 490  Elapsed ms 512/);
   assert.ok(calls.includes('GET /v1/sessions/selected/model'));
   assert.ok(err.includes('Workspace  '+root));
   assert.match(err,/CantorServe · default-model/);
   assert.match(err,/CantorServe · saved-model/);
   assert.match(err,/Access  full · Active  other/);
   assert.deepEqual(err.match(/Work plan .*$/gm),['Work plan · intent only · 2 of 2 · inspect · [test]']);
   assert.match(err,/First output limit 200000 ms · Call limit 300000 ms · Network idle limit 60000 ms/);
   assert.deepEqual(err.match(/Provider (?:data|stream comment) received .*$/gm),['Provider stream comment received · 10s into request']);
   assert.match(err,/Incomplete reply skipped/);
   assert.match(err,/Command · signal 6 · status 134 · tool time 11 ms/);
   assert.match(err,/Skipped the executable because its source changed. Rebuild before testing/);
   assert.doesNotMatch(err,/signal 9/);
   assert.match(err,/Validation · exit 0 · tool time 11 ms/);
   assert.match(err,/Observed command exits · 1 zero · 1 nonzero · 2 unavailable/);
   assert.doesNotMatch(out+err,/exit 77|4294967296|run_attached|turn_finished/);
   const machine=spawn(program,['--port',String(backend.address().port),'--workspace',root,'chat'],
    {env:{...env,XMIND_CLI_OUTPUT:'json'},stdio:['pipe','pipe','pipe']});
   let lines='',notes='';
   machine.stdout.on('data',x=>lines+=x);machine.stderr.on('data',x=>notes+=x);
   machine.stdin.end('/watch '+run_id+'\n/usage\n/metrics\n/exit\n');
   assert.equal((await once(machine,'close'))[0],0);
   const json=lines.trim().split(/\r?\n/).map(JSON.parse);
   assert.deepEqual(json.slice(0,3).map(x=>x.type),['session','history','run_attached']);
   assert.equal(json.at(-3).type,'turn_finished');
   assert.deepEqual(json.at(-2),json.at(-1));
   assert.equal(json.at(-1).type,'session_usage');
   assert.equal(json.at(-1).summary.total.value,40);
   assert.ok(!JSON.stringify(json.at(-1)).includes(token));
   assert.equal(json.filter(x=>x.kind==='tool.failed').length,2);
   assert.doesNotMatch(notes,/Observed command exits|Attached to run/);
   assert.ok(calls.every(c=>c.startsWith('GET ')));
  }
  const budgetClient={program:resolve(program),workspace:root,port:backend.address().port,token,
   limits:true,validateUsage:validateUsage??(report=>report.type==='session_usage')};
  const diagnosticClient={...budgetClient,diagnostics:true,limits:false,timing:true};
  await assert.rejects(readSessionUsage({...diagnosticClient,diagnostics:1},session_id),/scoped session/);
  for(const [suffix,expected] of [['',{http_status:429,provider_error_code:'concurrency_limit_exceeded',retry_at_ms:1900000000000}],
    ['Bad',{http_status:400}],['Private',{http_status:429}],['Stale',{}]]){
   scenario='sessionUsageHttp'+suffix;calls=[];
   const report=await readSessionUsage(diagnosticClient,session_id);
   const base={kind:'attempt',status:'failed',failure:'provider_http_error'};
   assert.deepEqual(report.turns[1].requests,[base,{...base,...expected}]);
   assert.ok(!JSON.stringify(report).includes(token));
   assert.deepEqual((await readSessionUsage({...diagnosticClient,diagnostics:false},session_id)).turns[1].requests,[base,base]);
   assert.ok(calls.every(call=>call.startsWith('GET ')));
   if(validateUsage&&suffix===''){
    const request=report.turns[1].requests[1];
    request.http_status=503;assert.equal(validateUsage(report),false);
    request.http_status=429;request.status='completed';assert.equal(validateUsage(report),false);
   }
  }
  console.log('Scoped usage HTTP diagnostics passed');
  for(const suffix of ['','Private','Stale']){
   scenario='sessionUsageProtocol'+suffix;calls=[];
   const report=await readSessionUsage(diagnosticClient,session_id);
   const base={kind:'attempt',status:'failed',failure:'provider_protocol_error'};
   assert.deepEqual(report.turns[1].requests,[base,suffix?base:{...base,protocol_error_code:'chat_stream_error'}]);
   assert.ok(!JSON.stringify(report).includes(token));
   assert.deepEqual((await readSessionUsage({...diagnosticClient,diagnostics:false},session_id)).turns[1].requests,[base,base]);
   assert.ok(calls.every(call=>call.startsWith('GET ')));
   if(validateUsage&&!suffix){
    const last=report.turns[1].requests[1];
    assert.ok(validateUsage(report));
    last.protocol_error_code=token;assert.equal(validateUsage(report),false);
    last.protocol_error_code='chat_stream_error';last.failure='provider_timeout';assert.equal(validateUsage(report),false);
   }
  }
  console.log('Scoped usage protocol diagnostics passed');
  scenario='sessionUsageEmpty';calls=[];
  const emptyUsage=await readSessionUsage(diagnosticClient,session_id);
  assert.deepEqual(emptyUsage.turns[0].requests.map(r=>r.content_state),['empty',undefined]);
  assert.deepEqual(emptyUsage.turns[1].requests.map(r=>r.content_state),
    ['missing','null','whitespace',undefined,undefined,undefined,undefined]);
  assert.ok(!JSON.stringify(emptyUsage).includes(token));
  const plainUsage=await readSessionUsage({...budgetClient,limits:false},session_id);
  assert.ok(plainUsage.turns.every(t=>t.requests.every(r=>!Object.hasOwn(r,'content_state'))));
  assert.ok(calls.every(c=>c.startsWith('GET ')));
  console.log('Scoped empty reply diagnostics passed');
  scenario='sessionUsageValid';calls=[];
  await assert.rejects(readSessionUsage(budgetClient,session_id),/Scoped usage limits unavailable/);
  assert.ok(!calls.some(call=>call.endsWith('/usage')));
  scenario='sessionUsageLimits';calls=[];
  const withLimits=await readSessionUsage(budgetClient,session_id);
  assert.equal(withLimits.turns[0].requests[0].limits.first_output_ms,1000);
  assert.equal(withLimits.turns[0].requests[1].limits.first_output_ms,undefined);
  assert.equal(withLimits.summary.timing,undefined);
  const timed=await readSessionUsage({...budgetClient,timing:true},session_id);
  assert.deepEqual(timed.summary.timing,{paired_requests:2,to_first_token_ms:500,after_first_token_ms:900,
    longest_wait:{run_id,request:1,ttft_ms:500}});
  assert.deepEqual(timed.turns[1].summary.timing,{paired_requests:1,to_first_token_ms:0,after_first_token_ms:100,
    longest_wait:{run_id:'second',request:1,ttft_ms:0}});
  const unknownTiming={paired_requests:0,to_first_token_ms:null,after_first_token_ms:null,longest_wait:null};
  assert.deepEqual(timed.turns[2].summary.timing,unknownTiming);
  // These changes preserve JSON shape but contradict individual receipts.
  for(const corrupt of [
    report=>report.summary.failed++,
    report=>report.turns[0].summary.retries++,
    report=>report.summary.input.value++,
    report=>report.turns[0].summary.cache.reported++,
    report=>report.summary.total.partial=!report.summary.total.partial,
    report=>report.summary.model_ms.value++,
    report=>report.summary.elapsed_ms.value++,
    report=>report.summary.cache_rate_requests++,
    report=>report.turns[0].summary.timing.longest_wait.request++,
    report=>report.summary.timing.after_first_token_ms++
  ]){
    await assert.rejects(readSessionUsage({...budgetClient,timing:true,validateUsage(report){
      corrupt(report);
      assert.equal(budgetClient.validateUsage(report),true);
      return true;
    }},session_id),/Invalid session usage snapshot/);
  }
  delete timed.summary.timing;
  for(const turn of timed.turns)delete turn.summary.timing;
  assert.deepEqual(timed,withLimits);
  scenario='sessionUsageTiming';calls=[];
  const partialTime=await readSessionUsage({...budgetClient,limits:false,timing:true},session_id);
  assert.deepEqual(partialTime.summary.timing,{paired_requests:2,to_first_token_ms:900,after_first_token_ms:600,
    longest_wait:{run_id,request:2,ttft_ms:900}});
  assert.equal(partialTime.turns[1].cancellation_reason,undefined);
  assert.equal(partialTime.turns[3].cancellation_reason,undefined);
  assert.deepEqual(partialTime.turns[3].summary.timing,unknownTiming);
  assert.deepEqual(partialTime.turns[4].summary.timing,{...unknownTiming,longest_wait:{run_id:'partial',request:1,ttft_ms:900}});
  assert.ok(calls.every(c=>c.startsWith('GET ')));
  for(const [name,status] of Object.entries({sessionUsageValid:0,sessionUsageLimits:0,sessionUsageBadLimits:0,sessionUsageIncomplete:0,sessionUsageMissing:1,sessionUsageDenied:3,
   sessionUsageMismatch:5,sessionUsageDuplicate:5,sessionUsageNegative:5,sessionUsageOverflow:5})){
   scenario=name;calls=[];
   const limits=name.endsWith('Limits');
   const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'usage',session_id,...(limits?['--limits']:[]),'--json'],
    {env,stdio:['ignore','pipe','pipe']});
   let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
   assert.equal((await once(child,'close'))[0],status,name+' '+err);
   assert.ok(calls.every(c=>c.startsWith('GET ')));assert.ok(!(out+err).includes(token));
   if(status){assert.equal(out,'');continue;}
   const result=JSON.parse(out),s=result.summary;
   if(validateUsage)assert.ok(validateUsage(result),JSON.stringify(validateUsage.errors));
   assert.equal(result.workspace_id,workspace_id);assert.equal(result.session_id,session_id);
   assert.equal(s.turns,3);assert.equal(s.requests,3);assert.equal(s.failed,1);assert.equal(s.retries,1);
   assert.deepEqual(s.input,{value:27,partial:true,reported:2});
   assert.deepEqual(s.total,{value:36,partial:true,reported:2});
   assert.equal(s.cache.value,6);assert.equal(s.cache_rate_percent,0);assert.equal(s.cache_rate_requests,1);
   assert.deepEqual(s.model_ms,{value:2800,partial:false,reported:3});
   assert.deepEqual(s.elapsed_ms,{value:5030,partial:true,reported:2});
   assert.equal(result.turns[0].requests[0].model,'model-1');
   assert.deepEqual(result.turns[0].requests[0].limits,limits?
     {deadline_ms:2000,idle_ms:500,remaining_ms:3000,run_ms:4000,first_output_ms:1000}:undefined);
   assert.deepEqual(result.turns[0].requests[1].limits,name==='sessionUsageLimits'?
     {deadline_ms:900,idle_ms:500,remaining_ms:1800000,run_ms:1800000}:undefined);
   assert.equal(result.turns[0].failure_reason,undefined);
   assert.equal(result.turns[1].failure_reason,name==='sessionUsageIncomplete'?undefined:'provider_timeout');
   assert.equal(result.turns[0].requests[0].ttft,500);
   if(name==='sessionUsageIncomplete')assert.deepEqual(result.turns[1].requests[0],{kind:'attempt',status:'failed',failure:'provider_incomplete_action',action_error:'invalid_action',ms:100});
   else assert.deepEqual(result.turns[1].requests[0],{kind:'attempt',status:'failed',failure:'provider_timeout',ms:100,ttft:0,phase:'response_body',received_output:true,timeout_kind:'deadline'});
   assert.equal(result.turns[0].requests[0].action_error,'empty');
   assert.equal(result.turns[0].requests[0].response_format,'stream');
   assert.equal(result.turns[0].requests[0].retry_format,'json');
   assert.equal(result.turns[0].summary.output.value,9);
   assert.equal(result.turns[0].summary.input.partial,true);
   assert.equal(result.turns[2].summary.total.value,null);
  }
  for(const [name,status] of Object.entries({outcomeMissing:1,outcomeDenied:3,outcomeLive:5,outcomeChild:5,
    outcomeScope:3,outcomeRun:5,outcomeDuplicate:5,outcomeRemoval:0,outcomeValid:0})){
   scenario=name;calls=[];
   const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'outcomes',run_id,'--json'],
    {env,stdio:['ignore','pipe','pipe']});
   let out='',err='';
   child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
   const [code]=await once(child,'close');
   assert.equal(code,status,name+' '+err);assert.ok(calls.every(c=>c.startsWith('GET ')));
   assert.ok(!(out+err).includes(token));assert.ok(!out.includes('\x1b'));
   if(status){assert.equal(out,'');continue;}
   const result=JSON.parse(out);
   assert.equal(result.run_id,run_id);assert.equal(result.session_id,session_id);
   assert.equal(result.state,'failed');assert.equal(result.workspace_id,workspace_id);
   const rows=result.operations;
   if(name==='outcomeRemoval'){
    assert.equal(rows.length,19);
    assert.deepEqual(rows[0].change,{action:'delete',path:'src/年 度.ts',folder_id:workspace_id,workspace_revision:1});
    for(const row of rows.slice(1))assert.equal(row.change,null,row.operation_id);
    continue;
   }
   assert.equal(rows.length,33);
   assert.deepEqual(rows[27].process.reported_tests,{runner:'CTest',total:62,passed:42,failed:20,skipped:0,todo:0});
   for(const row of rows.slice(28,32))assert.equal(row.process.reported_tests,undefined);
   assert.deepEqual(rows[32].process.reported_tests,{runner:'Rust',total:3,passed:1,failed:1,skipped:1,todo:0});
   assert.deepEqual(rows[25].process,{exit_code:0,elapsed_ms:0,termination:'exited',
    reported_tests:{runner:'CTest',total:0,passed:0,failed:0,skipped:0,todo:0}});
   assert.equal(rows[26].process.reported_tests,undefined);
   assert.deepEqual(rows[24].process.reported_tests,{runner:'Node',total:2,passed:1,failed:0,cancelled:1,skipped:0,todo:0});
   assert.deepEqual(rows[0].change,{action:'update',path:'src/年 度.ts',folder_id:'folder',workspace_revision:1});
   assert.deepEqual(rows[1].change,{action:'move',source_path:'src/年 度.ts',path:'src/new.ts',folder_id:'folder',workspace_revision:1});
   assert.equal(rows[2].change,null);assert.equal(rows[3].change,null);
   assert.deepEqual(rows[4],{operation_id:'cmd',tool:'run_process',state:'succeeded',process:{exit_code:1,elapsed_ms:0,termination:'exited',
    reported_tests:{runner:'Vitest',total:3,passed:2,failed:1,skipped:0,todo:0}}});
   assert.equal(rows[5].process,null);assert.equal(rows[6].state,'uncertain');assert.equal(rows[6].process.termination,'timed_out');
   assert.equal(rows[7].process,null);assert.equal(rows[8].process,undefined);
   assert.deepEqual(rows[9],{operation_id:'external',state:'uncertain',tool:'mcp_tool'});
   assert.deepEqual(rows[10].browser_check,{passed:true});
   assert.deepEqual(rows[11],{operation_id:'missing',state:'succeeded',tool:'mcp_tool',browser_check:{passed:false,reason:'expect'}});
   assert.deepEqual(rows[12].browser_check,{passed:false});
   for(const row of rows.slice(13,23))assert.equal(row.browser_check,null,row.operation_id);
   assert.equal(rows[23].browser_check,undefined);
  }
  console.log('Scoped terminal operation outcomes, changed paths, uncertainty and redaction passed');
  for(const [name,status] of [['menu',0],['menuDenied',3],['menuForeign',1],['menuRace',1]]){
   scenario=name;calls=[];
   const child=spawn(program,['--port',String(backend.address().port),'--workspace',root,'commands',session_id,'--json'],
    {env,stdio:['ignore','pipe','pipe']});
   let out='',err='';
   child.stdout.on('data',data=>out+=data);child.stderr.on('data',data=>err+=data);
   const [code]=await once(child,'close');
   assert.equal(code,status,name+' '+err);
   for(const secret of [token,authority_id,root])assert.ok(!(out+err).includes(secret));
   if(status){assert.equal(out,'');continue;}
   const menu=JSON.parse(out);
   assert.equal(menu.access_mode,'full');assert.equal(menu.access_revision,2);
   assert.deepEqual(menu.commands.find(c=>c.id==='skills').arguments[0].enum,['guide']);
   assert.deepEqual(menu.commands.filter(c=>c.action==='submit_workspace_command').map(c=>c.id),['team/build']);
  }
  console.log('Scoped command discovery, authority, shadowing and access races passed');
  for(const [name,status,action] of [['queueLost',7,'enqueue'],['queueRecovered',0,'inbox'],['queueHeld',0,'inbox'],
      ['queueFull',8,'enqueue'],['queueUnknown',7,'enqueue'],['queueDuplicate',7,'enqueue'],
      ['queueForeign',7,'cancel-input'],['queueClaimed',0,'cancel-input']]){
   scenario=name;calls=[];writes=0;
   const args=['--port',String(backend.address().port),'--workspace',root,action,session_id,
    action==='enqueue'?'--stdin':request_id,'--json'];
   const child=spawn(program,args,{env,stdio:['pipe','pipe','pipe']});
   const done=once(child,'close');let out='',err='';
   child.stdout.on('data',chunk=>out+=chunk);child.stderr.on('data',chunk=>err+=chunk);
   child.stdin.end(action==='enqueue'?JSON.stringify({workspace_id,workspace_revision:1,prompt,request_id}):'');
   assert.equal((await done)[0],status,name);
   assert.equal(writes,action==='inbox'?0:1);
   assert.ok(!(out+err).includes(token)&&!(out+err).includes('年 度.ts'));
   if(status)assert.equal(out,'');
   else if(name==='queueHeld')assert.deepEqual(JSON.parse(out).item,{workspace_id,workspace_revision:1,request_id,state:'queued',hold_reason:'previous_turn_failed'});
   else assert.deepEqual(JSON.parse(out).item,{workspace_id,workspace_revision:1,request_id,state:'claimed',run_id});
  }
  console.log('Queue lost receipt, read-only recovery, capacity and cancellation race passed');
  for(const invalid of ['','{','{}{}','{"request_id":"app","prompt":"x","prompt":"y"}',{...input,prompt:' '},
     {...input,workspace_revision:1.1},{...input,request_id:'a/b'},{...input,permission:'full'},{...input,prompt:{text:token}}])
   await submit('invalid',2,invalid);
  await submit('invalid',2,input,'2');
  await submit('stale',3,{...input,workspace_revision:2});
  await submit('wrong',3);
  await submit('lost',7);
  await submit('mismatch',7);
  await submit('conflict',1);
  await submit('noProvider',1);
  await submit('lockedKey',1);
  await submit('busy',8);
  for(const fault of ['Generic','Duplicate','Foreign','Workspace','Revision','Extra','Admitted','Type','Reason'])
    await submit('busy'+fault,7);
  await submit('noReceipts',5);
  await submit('foreign_stream',5);
  await submit('approval',4);
  await submit('accepted',0);
  {
   const connection={program:resolve(program),port:backend.address().port,token,validate:validate??fixtureRecord};
   const diagnostics=[];
   const monitor=()=>followTurn({...connection,workspace:root,input,diagnostics:true,toolReceipts:true,commit:r=>diagnostics.push(r)});
   scenario='unsupported';writes=0;
   await assert.rejects(monitor(),/protocol unavailable/);
   assert.equal(writes,0);
   scenario='diagnostic';
   const failure=await monitor();
   assert.equal(failure.code,1);assert.equal(failure.terminal,'run.failed');
   assert.deepEqual(diagnostics.map(r=>r.payload),[{state:'failed',...limited}]);
   assert.equal(writes,1);
   const received=[];let checkpoint;
   const commit=async(record,next)=>{
    if(scenario==='interrupt'&&record.seq===14)throw Error('Application transaction interrupted');
    received.push(record.seq);checkpoint=next;
   };
   const start=()=>followTurn({...connection,input,workspace:root,commit});
   const resume=()=>followTurn({...connection,checkpoint,commit});
   writes=0;scenario='readonly';
   await assert.rejects(start(),/protocol unavailable/);assert.equal(writes,0);
   scenario='interrupt';
   await assert.rejects(start(),/transaction interrupted/);
   assert.deepEqual(checkpoint,{run_id,session_id,request_id,seq:9});
   assert.deepEqual(received,[9]);assert.equal(writes,1);
   scenario='foreign';
   await assert.rejects(resume(),/event identity/);
   assert.deepEqual(received,[9]);
   calls=[];scenario='readonly';
   const result=await resume();
   assert.equal(result.code,0);assert.equal(result.terminal,'run.completed');
   assert.equal(result.checkpoint.seq,14);assert.deepEqual(received,[9,14]);
   assert.deepEqual(calls,['GET /v1/health','GET /v1/info','GET /v1/runs/app_run/event-page?after=9']);
   assert.equal(writes,1);
   for(const [fault,exit] of [['mismatch',7],['foreign_stream',5],['conflict',1],['stale',3]]){
    scenario=fault;writes=0;
    const result=await followTurn({...connection,workspace:root,
     input:fault==='stale'?{...input,workspace_revision:2}:input,commit:()=>assert.fail('Unexpected event')});
    assert.equal(result.code,exit,fault);
    assert.equal(result.unconfirmed,exit===7||exit===5?true:undefined,fault);
    assert.equal(result.checkpoint,undefined);
    assert.equal(writes,fault==='stale'?0:1);
   }
   writes=0;scenario='lost';
   const uncertain=await start();
   assert.equal(uncertain.unconfirmed,true);
   assert.equal(uncertain.code,7);assert.equal(uncertain.checkpoint,undefined);
   assert.equal(uncertain.terminal,undefined);assert.equal(writes,1);
   const recovered=[];
   const lookup=(recover,extra={})=>followTurn({...connection,workspace:root,recover,
    commit:event=>recovered.push(event.seq),...extra});
   calls=[];scenario='readonly';
   await assert.rejects(lookup({request_id},{input}),/Supply one/);
   await assert.rejects(lookup({request_id},{workspace:undefined}),/Supply one/);
   await assert.rejects(lookup({request_id,prompt}),/Supply one/);
   assert.deepEqual(calls,[]);
   const found=await lookup({request_id,session_id});
   assert.equal(found.terminal,'run.completed');
   assert.deepEqual(found.checkpoint,{request_id,session_id,run_id:recoveredRun,seq:2});
   assert.deepEqual(calls,['GET /v1/health','GET /v1/info','GET /v1/workspace','GET '+recoveryPath]);
   const target={session_id,run_id:recoveredRun};
   const identify=(run=target)=>readWatchIdentity({...connection,workspace:root},run);
   calls=[];
   await assert.rejects(identify({...target,prompt}),/scoped run/);
   assert.deepEqual(calls,[]);
   assert.deepEqual(await identify(),{...target,request_id});
   await assert.rejects(identify({...target,session_id:'different'}),/watch identity/);
   scenario='unrelated';await assert.rejects(identify(),/watch identity/);
   scenario='missing';await assert.rejects(identify(),/identity unavailable/);
   assert.ok(calls.every(c=>c.startsWith('GET ')));
   scenario='readonly';
   await assert.rejects(lookup({request_id,session_id:'different'}),/event identity/);
   scenario='unrelated';await assert.rejects(lookup({request_id}),/event identity/);
   scenario='missing';
   const absent=await lookup({request_id});
   assert.equal(absent.unconfirmed,true);assert.equal(absent.checkpoint,undefined);
   scenario='wrong';calls=[];
   const wrong=await lookup({request_id});
   assert.equal(wrong.unconfirmed,true);assert.equal(wrong.checkpoint,undefined);
   assert.equal(calls.some(c=>c.includes('event-page')),false);
   assert.deepEqual(recovered,[1,2]);assert.equal(writes,1);
   scenario='recoverApproval';calls=[];
   const waiting=await lookup({request_id,session_id},{stopOnInput:true,signal:AbortSignal.timeout(5000)});
   assert.equal(waiting.code,4);assert.equal(waiting.checkpoint.seq,1);assert.equal(writes,1);
   const untilReview=['GET /v1/health','GET /v1/info','GET /v1/workspace','GET '+recoveryPath,'GET /v1/workspace'];
   assert.deepEqual(calls,[...untilReview,'GET /v1/operations/op']);
   scenario='changedApproval';calls=[];
   const changed=await lookup({request_id,session_id},{stopOnInput:true,signal:AbortSignal.timeout(5000)});
   assert.equal(changed.code,5);assert.deepEqual(calls,untilReview);assert.equal(writes,1);
   console.log('Lost admission recovered by request ID without a second submission');
   // Exercise the host's public restart path with a real CLI and a lost
   // response. The optional host example requires Node's SQLite API.
   if(process.getBuiltinModule?.('node:sqlite')?.DatabaseSync){
    const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
    const {applicationStore}=await import('../../Tools/application-store-v1.mjs');
    const db=new DatabaseSync(':memory:');
    try{
     if(db.isTransaction===false){
      const open=()=>applicationStore(db,{backend:'fixture',caller:'parent',workspace:root,validate:connection.validate});
      {
       const saved={request_id,session_id,workspace_id,workspace_revision:1};
       const recover=(identity=saved)=>open().followQueued(connection,identity);
       calls=[];writes=0;
       await assert.rejects(recover({...saved,prompt}),/saved queue identity/);
       assert.deepEqual(calls,[]);
       for(const hold_reason of ['previous_turn_failed','goal_changed','earlier_prompt','workspace_unverified','workspace_changed','provider_key_unavailable']){
        scenario='queueHold-'+hold_reason;
        assert.deepEqual(await recover(),{item:{...saved,state:'queued',hold_reason}});
       }
       scenario='queueHold-private';
       await assert.rejects(recover(),/Queue receipt unavailable/);
       assert.equal(writes,0);
       scenario='queueCancelled';
       assert.deepEqual(await recover(),{item:{...saved,state:'cancelled'}});
       scenario='queueOld';
       await assert.rejects(recover(),/saved scope/);
       scenario='queueRecovered';
       await assert.rejects(recover({...saved,workspace_revision:2}),/saved scope/);
       assert.ok(!calls.some(c=>c.includes('/event-page?')));
       const claimed=await recover();
       assert.deepEqual(claimed.item,{...saved,state:'claimed',run_id});
       assert.equal(claimed.result.terminal,'run.completed');
       assert.equal(claimed.result.checkpoint.request_id,run_id);
       assert.deepEqual(await recover(),claimed);
       assert.equal(calls.filter(c=>c.includes('/event-page?')).length,1);
       assert.equal(writes,0);
       assert.throws(()=>open().state(request_id),/Unknown request/);
      }
      for(const name of ['retryDiskProtocol','retryDiskProtocolMalformed','retryDiskHttpLimit','retryDiskHttpUnavailable','retryDiskHttpService','retryDiskHttpMismatch','retryDiskSuccess','retryDiskFail','retryDiskFailEmpty','retryDiskFailMalformed','retryDiskTimeout','retryDiskEdit','retryDiskPlan','retryDiskStream']){
       const file=resolve('cli-retry-'+randomBytes(12).toString('hex')+'.sqlite');
       let disk;
       const reopenHost=()=>{
        disk?.close();
        disk=new DatabaseSync(file);
        return applicationStore(disk,{backend:'fixture',caller:'parent',workspace:root,validate:connection.validate});
       };
       try{
        const http=name.startsWith('retryDiskHttp'),protocol=name.startsWith('retryDiskProtocol'),timeout=name==='retryDiskTimeout';
        const fail=protocol||http||timeout||name.startsWith('retryDiskFail'),edit=name==='retryDiskEdit';
        scenario=name+'Drop';calls=[];writes=0;
        const lost=await reopenHost().start({...connection,diagnostics:true},input);
        assert.equal(lost.code,5);
        assert.equal(lost.checkpoint.seq,4);
        const host=reopenHost();
        const before=host.usage(request_id);
        assert.equal(before.model_ms,3500);
        assert.equal(before.requests[0].retry_reason,'incomplete_action');
        assert.equal(before.requests[0].action_error,edit?'invalid_edit':name==='retryDiskPlan'?'missing_plan':'empty');
        assert.equal(before.requests[0].retry_format,edit||name==='retryDiskStream'?'stream':'json');
        scenario=name;
        const startResume=calls.length;
        const result=await host.resume(connection,request_id);
        assert.equal(result.code,fail?1:0);
        assert.deepEqual(calls.slice(startResume).filter(c=>c.includes('/event-page?')),['GET /v1/runs/'+run_id+'/event-page?after=4']);
        assert.equal(writes,1);
        assert.equal(calls.filter(c=>c.endsWith('event-page?after=0')).length,1);
        const saved=host.usage(request_id);
        assert.deepEqual(saved.requests[0],before.requests[0]);
        assert.deepEqual(saved.requests.map(r=>r.attempt_id),['1'.repeat(32),'2'.repeat(32)]);
        assert.deepEqual(saved.requests.map(r=>[r.status,r.elapsed_ms]),[['retried',3500],[fail?'failed':'finished',fail?1500:1483]]);
        if(protocol){
         const row=saved.requests[1];
         assert.equal(row.failure,'provider_protocol_error');
         assert.equal(row.protocol_error_code,name==='retryDiskProtocol'?'chat_stream_error':undefined);
         for(const key of ['http_status','provider_error_code','retry_at_ms'])assert.ok(!Object.hasOwn(row,key));
         assert.ok(!JSON.stringify(host.events(request_id)).includes(token));
        }else if(http){
         const row=saved.requests[1],limited=name==='retryDiskHttpLimit',bad=name==='retryDiskHttpMismatch';
         assert.equal(row.failure,'provider_http_error');
         assert.equal(row.http_status,limited?429:503);
         assert.equal(row.provider_error_code,bad?undefined:limited?'rate_limit_exceeded':name==='retryDiskHttpService'?'service_unavailable':'model_unavailable');
         assert.equal(row.retry_at_ms,bad?undefined:limited?1900000000000:1900000000001);
         assert.equal(row.input,undefined);
         assert.equal(row.output,undefined);
         assert.equal(row.cache,undefined);
         assert.ok(!JSON.stringify(host.events(request_id)).includes(token));
        }else if(timeout){
         const row=saved.requests[1];
         assert.equal(row.failure,'provider_timeout');
         assert.equal(row.phase,'response_body');
         assert.equal(row.response_format,'json');
         assert.equal(row.timeout_kind,'idle');
         assert.equal(row.received_output,true);
         assert.equal(row.idle_ms,1000);
         assert.equal(row.deadline_ms,30000);
         assert.ok(!JSON.stringify(saved).includes(token));
        }else if(fail){
         const row=saved.requests[1];
         assert.equal(row.failure,'provider_incomplete_action');
         assert.equal(row.action_error,name==='retryDiskFailEmpty'?'empty':name==='retryDiskFail'?'output_limit':undefined);
         assert.equal(row.content_state,name==='retryDiskFailEmpty'?'empty':undefined);
         assert.ok(!JSON.stringify(host.events(request_id)).includes(token));
        }
        assert.equal(saved.model_ms,fail?5000:4983);
        assert.equal(saved.requests[1].first_token_ms,timeout?420:fail?undefined:1200);
        assert.equal(saved.recorded_retries,1);
        assert.deepEqual(saved.totals,http?{input:12,output:4,cache:6,total:16,input_partial:true,output_partial:true,cache_partial:true,total_partial:true}:{input:24,output:8,cache:12,total:32});
        assert.equal(saved.terminal,fail?'run.failed':'run.completed');
        const history=host.events(request_id);
        assert.deepEqual(history.filter(e=>e.kind.startsWith('run.')).map(e=>e.kind),[saved.terminal]);
        assert.ok(!history.some(e=>/^(operation|tool)\./.test(e.kind)));
        calls=[];
        const offline=reopenHost();
        assert.equal((await offline.resume({},request_id)).terminal,saved.terminal);
        assert.deepEqual(offline.usage(request_id),saved);
        assert.deepEqual(calls,[]);
       }finally{
        disk?.close();
        for(const suffix of ['','-journal','-wal','-shm'])await rm(file+suffix,{force:true});
       }
      }
      console.log('Disk restart after rejected replies preserved both requests and a single submission on success and failure');
      {
       const file=resolve('cli-attach-'+randomBytes(12).toString('hex')+'.sqlite');
       let disk;
       const reopen=(caller='parent')=>{
        disk?.close();
        disk=new DatabaseSync(file);
        return applicationStore(disk,{backend:'fixture',caller,workspace:root,validate:connection.validate});
       };
       try{
        const target={request_id,session_id,run_id};
        const host=reopen();
        calls=[];writes=0;scenario='unsupported';
        for(const invalid of [input,{...target,prompt},{...target,seq:1},{...target,session_id:''}])
         await assert.rejects(host.attach(connection,invalid),/Expected only/);
        assert.deepEqual(calls,[]);
        await assert.rejects(host.attach({...connection,diagnostics:true,toolReceipts:true},target),/protocol unavailable/);
        assert.deepEqual(host.state(request_id),{checkpoint:{...target,seq:0}});
        assert.deepEqual(host.events(request_id),[]);
        await assert.rejects(host.retryBusy(connection,request_id),/No confirmed capacity/);
        await assert.rejects(host.start(connection,input),/UNIQUE/);
        assert.throws(()=>reopen('foreign').state(request_id),/Unknown request/);
        scenario='hostApproval';
        const paused=await reopen().resume(connection,request_id);
        assert.equal(paused.code,4);
        assert.deepEqual(paused.checkpoint,{...target,seq:12});
        scenario='hostRestart';
        const terminal=await reopen().resume(connection,request_id);
        assert.equal(terminal.terminal,'run.failed');
        assert.equal(writes,0);
        assert.deepEqual(calls.filter(c=>c.includes('/event-page?')),[
         'GET /v1/runs/'+run_id+'/event-page?after=0','GET /v1/runs/'+run_id+'/event-page?after=12']);
        calls=[];
        assert.equal((await reopen().resume({},request_id)).terminal,'run.failed');
        assert.deepEqual(calls,[]);
       }finally{
        disk?.close();
        for(const suffix of ['','-journal','-wal','-shm'])await rm(file+suffix,{force:true});
       }
      }
      const usageDb=new DatabaseSync(':memory:');
      try{
       const host=(caller='parent')=>applicationStore(usageDb,{backend:'fixture',caller,workspace:root,validate:connection.validate});
       scenario='hostUsage';writes=0;
       const observed=[];
       const result=await host().start({...connection,diagnostics:true,onCommit:cursor=>{
        if([2,105,106].includes(cursor.seq))observed.push(host().usage(request_id));
       }},input);
       assert.equal(result.code,0);
       assert.equal(observed[0].totals.output,1);
       assert.deepEqual(observed[1].totals,{input:12,output:4,cache:6,total:16});
       assert.equal(observed[2].totals.input_partial,true);
       assert.equal(observed[2].totals.input,12);
       const saved=host().usage(request_id);
       assert.deepEqual(saved.requests.map(r=>r.attempt_id),['1'.repeat(32),'2'.repeat(32)]);
       assert.equal(observed[0].requests[0].status,'running');
       assert.equal(observed[1].requests[0].retry_reason,'incomplete_action');
       assert.equal(observed[0].requests[0].last_provider_data_ms,undefined);
       for(const result of [observed[1],observed[2],saved]){
        assert.equal(result.requests[0].last_provider_data_ms,3000);
        assert.equal(result.requests[0].last_provider_comment_ms,3000);
        assert.deepEqual(result.requests[0].limits,{deadline_ms:300000,first_output_ms:200000,idle_ms:60000,remaining_ms:1500000,run_ms:1800000});
        assert.equal(result.requests[1]?.last_provider_data_ms,undefined);
        assert.equal(result.requests[1]?.limits,undefined);
       }
       for(const snapshot of [observed[1],observed[2],saved]){
        assert.equal(snapshot.requests[0].action_error,'empty');
        assert.equal(snapshot.requests[0].retry_format,'json');
       }
       assert.equal(saved.requests[1].retry_format,undefined);
       assert.equal(observed[2].model_ms_partial,true);
       assert.equal(observed[2].model_ms,3500);
       assert.equal(saved.model_ms,5000);
       assert.equal(saved.model_ms_partial,false);
       assert.equal(saved.recorded_retries,1);
       assert.deepEqual(saved.requests.map(r=>[r.status,r.elapsed_ms]),[['retried',3500],['finished',1500]]);
       assert.deepEqual(saved.totals,{input:24,output:8,cache:12,total:32});
       assert.equal(saved.terminal,'run.completed');
       assert.throws(()=>host('foreign').usage(request_id),/Unknown request/);
       calls=[];
       await host().resume({},request_id);
       assert.deepEqual(host().usage(request_id),saved);
       assert.deepEqual(calls,[]);
       assert.equal(writes,1);
       scenario='outcomeHost';
       const outcomes=await host().outcomes(connection,request_id);
       assert.equal(outcomes.state,'completed');
       assert.equal(outcomes.operations[1].change.source_path,'src/年 度.ts');
       assert.equal(outcomes.operations[4].process.exit_code,1);
       assert.equal(outcomes.operations[4].process.test_status,'failed');
       assert.equal(outcomes.operations[24].process.test_status,'cancelled');
       assert.equal(outcomes.operations[25].process.test_status,'no_tests_run');
       assert.equal(outcomes.operations[26].process.test_status,undefined);
       assert.deepEqual(outcomes.operations.slice(33).map(op=>op.process?.test_status),
        ['passed','failed','partial','no_tests_run','failed','failed']);
       assert.equal(outcomes.operations[24].process.termination,'exited');
       assert.deepEqual(outcomes.operations[24].process.reported_tests,{runner:'Node',total:2,passed:1,failed:0,cancelled:1,skipped:0,todo:0});
       assert.deepEqual(outcomes.operations[4].process.reported_tests,{runner:'CTest',total:2,passed:1,failed:1,skipped:0,todo:0});
       assert.equal(outcomes.operations[25].process.exit_code,0);
       assert.deepEqual(outcomes.operations[25].process.reported_tests,{runner:'CTest',total:0,passed:0,failed:0,skipped:0,todo:0});
       assert.equal(outcomes.operations[26].process.reported_tests,undefined);
       assert.deepEqual(outcomes.operations[32].process.reported_tests,{runner:'Rust',total:3,passed:1,failed:1,skipped:1,todo:0});
       assert.equal(outcomes.operations[6].state,'uncertain');
       assert.equal(outcomes.operations[2].change,null);
       assert.deepEqual(outcomes.operations[10].browser_check,{passed:true});
       assert.deepEqual(outcomes.operations[11].browser_check,{passed:false,reason:'expect'});
       assert.equal(outcomes.operations[13].browser_check,null);
       assert.ok(!JSON.stringify(outcomes).includes(token));
       for(const mode of ['outcomeSession','outcomeValid']){
         scenario=mode;
         await assert.rejects(host().outcomes(connection,request_id),/disagree/);
       }
       scenario='outcomeDenied';
       await assert.rejects(host().outcomes(connection,request_id),{code:3});
       assert.ok(calls.every(c=>c.startsWith('GET ')));
       calls=[];
       await assert.rejects(host('foreign').outcomes(connection,request_id),/Unknown request/);
       assert.deepEqual(calls,[]);
       assert.deepEqual(host().usage(request_id),saved);
       scenario='hostUsage';
       console.log('Terminal host outcomes verified against saved turn without resubmission');
       const change=usageDb.prepare("UPDATE host_events_v1 SET event=json_set(event,'$.kind',?,'$.payload',json(?)) WHERE seq=?");
       change.run('agent.command_evidence_required','{}',105);
       assert.equal(host().usage(request_id).requests[0].retry_reason,'command_evidence');
       change.run('agent.command_report_corrected','{}',105);
       assert.equal(host().usage(request_id).recorded_retries,0);
       const attempt_id='2'.repeat(32);
       for(const at_ms of [undefined,4999,5000]){
        change.run('budget.model_call.finished',JSON.stringify({attempt_id,at_ms}),108);
        const report=host().usage(request_id);
        assert.equal(report.model_ms_partial,at_ms!==5000);
        assert.equal(report.requests[1].elapsed_ms,at_ms===5000?0:undefined);
       }
       change.run('budget.model_call.interrupted',JSON.stringify({attempt_id,was_started:true,reason:'server_restart'}),108);
       assert.equal(host().usage(request_id).requests[1].status,'interrupted');
       change.run('budget.model_call.finished',JSON.stringify({attempt_id,at_ms:6500}),108);
       usageDb.exec('DELETE FROM host_events_v1 WHERE seq=109');
       change.run('run.failed',JSON.stringify({state:'failed',reason:'provider_timeout'}),110);
       assert.equal(host().usage(request_id).requests[1].failure,'provider_timeout');
       // Only the final attempt can supply an unfinished preview. No previous
       // text, hidden actions, or other caller's data may appear.
       assert.equal(host().unfinishedReply(request_id),undefined);
       assert.throws(()=>host('other').unfinishedReply(request_id),/Unknown request/);
       const fragment='<b>unclosed 雪';
       change.run('model.text',JSON.stringify({text:fragment}),107);
       const preview=()=>host().unfinishedReply(request_id);
       assert.deepEqual(preview(),{attempt_id,reason:'provider_timeout',text:fragment,truncated:false});
       for(const protocol_error_code of ['chat_stream_error','chat_quota_exhausted','chat_concurrency_limit',
         'chat_authentication','chat_model_unavailable','chat_context_limit']){
         change.run('run.failed',JSON.stringify({state:'failed',reason:'provider_protocol_error',protocol_error_code}),110);
         assert.deepEqual(preview(),{attempt_id,reason:'provider_protocol_error',text:fragment,truncated:false});
       }
       change.run('run.failed',JSON.stringify({state:'failed',reason:'provider_protocol_error',protocol_error_code:'chat_tool_invalid'}),110);
       assert.equal(preview(),undefined);
       change.run('run.failed',JSON.stringify({state:'failed',reason:'server_restart'}),110);
       assert.equal(preview(),undefined);
       const interrupt=(id,started)=>change.run('budget.model_call.interrupted',
         JSON.stringify({attempt_id:id,was_started:started,reason:'server_restart'}),108);
       interrupt(attempt_id,false);assert.equal(preview(),undefined);
       interrupt('1'.repeat(32),true);assert.equal(preview(),undefined);
       interrupt(attempt_id,true);
       assert.deepEqual(preview(),{attempt_id,reason:'server_restart',text:fragment,truncated:false});
       change.run('model.text',JSON.stringify({pending:true}),107);
       assert.equal(preview(),undefined);
       change.run('model.text',JSON.stringify({text:'x'.repeat(16383)+'😀'}),107);
       assert.equal(preview().text,'x'.repeat(16383));assert.equal(preview().truncated,true);
       change.run('model.usage',JSON.stringify({prompt_tokens:12,completion_tokens:4,prompt_tokens_details:{cached_tokens:6}}),107);
       change.run('budget.model_call.finished',JSON.stringify({attempt_id,at_ms:6500}),108);
       for(const reason of ['permission_denied',undefined]){
        change.run('run.cancelled',JSON.stringify({state:'cancelled',reason}),110);
        const cancelled=host().usage(request_id);
        assert.equal(cancelled.terminal,'run.cancelled');
        assert.equal(cancelled.cancellation_reason,reason);
        assert.equal(cancelled.failure_reason,undefined);
       }
       change.run('run.failed',JSON.stringify({state:'failed',reason:'port_in_use'}),110);
       assert.equal(host().usage(request_id).cancellation_reason,undefined);
       assert.equal(host().usage(request_id).requests[1].status,'finished');
       usageDb.exec('DELETE FROM host_events_v1 WHERE seq=108');
       assert.equal(host().usage(request_id).requests[1].status,'unconfirmed');
       const replace=usageDb.prepare("UPDATE host_events_v1 SET event=json_set(event,'$.payload',json(?)) WHERE seq=107");
       const gemini={promptTokenCount:21,candidatesTokenCount:8,totalTokenCount:32,cachedContentTokenCount:7,thoughtsTokenCount:3};
       replace.run(JSON.stringify(gemini));
       assert.deepEqual(host().usage(request_id).totals,{input:33,output:12,cache:13,total:48});
       replace.run(JSON.stringify({...gemini,prompt_tokens:0,completion_tokens:0,total_tokens:0,cached_tokens:0}));
       assert.deepEqual(host().usage(request_id).totals,{input:12,output:4,cache:6,total:16});
       const split={input_tokens_scope:'uncached',input_tokens:2,cache_read_input_tokens:21,output_tokens:5};
       replace.run(JSON.stringify(split));
       assert.deepEqual(host().usage(request_id).totals,{input:35,input_partial:true,output:9,cache:27,total:44,total_partial:true});
       replace.run(JSON.stringify({...split,cache_creation_input_tokens:13}));
       assert.deepEqual(host().usage(request_id).totals,{input:48,output:9,cache:27,total:57});
       replace.run(JSON.stringify({prompt_tokens:Number.MAX_SAFE_INTEGER}));
       assert.throws(()=>host().usage(request_id),/safe integer range/);
       console.log('Host usage reconciled paged retries, cumulative counters, split cache receipts and offline replay');
      }finally{usageDb.close();}
      for(const invalid of [false,true]){
       const providerDb=new DatabaseSync(':memory:');
       try{
        const host=(caller='parent')=>applicationStore(providerDb,{backend:'fixture',caller,workspace:root,validate:connection.validate});
        writes=0;scenario=invalid?'duplicateProvider':'noProvider';
        const start=await host().start(connection,input);
        if(invalid){
         assert.equal(start.providerError,undefined);
         await assert.rejects(host().retryProvider(connection,request_id),/No confirmed/);
         assert.equal(writes,1);
         continue;
        }
        assert.deepEqual(start,{code:1,providerError:'provider_not_configured',admitted:false});
        assert.deepEqual(await host().resume({},request_id),start);
        await assert.rejects(host().retryBusy(connection,request_id),/No confirmed/);
        await assert.rejects(host('other').retryProvider(connection,request_id),/Unknown request/);
        await assert.rejects(host().retryProvider({...connection,signal:AbortSignal.abort()},request_id),{name:'AbortError'});
        assert.equal(writes,1);
        scenario='lockedKey';
        const locked=await host().retryProvider(connection,request_id);
        assert.deepEqual(locked,{code:1,providerError:'provider_key_unavailable',admitted:false});
        assert.deepEqual(host().state(request_id),locked);
        assert.equal(writes,2);
        scenario='accepted';
        const attempts=await Promise.allSettled([host().retryProvider(connection,request_id),host().retryProvider(connection,request_id)]);
        assert.deepEqual(attempts.filter(x=>x.status==='fulfilled').map(x=>x.value.terminal),['run.completed']);
        assert.match(attempts.find(x=>x.status==='rejected').reason.message,/No confirmed/);
        await assert.rejects(host().retryProvider(connection,request_id),/No confirmed/);
        assert.equal(host().state(request_id).terminal,'run.completed');
        assert.equal(writes,3);
        console.log('Provider setup retry preserved scope and dispatched once after concurrent repair');
       }finally{providerDb.close();}
      }
      const busyDb=new DatabaseSync(':memory:');
      try{
       const host=(caller='parent')=>applicationStore(busyDb,{backend:'fixture',caller,workspace:root,validate:connection.validate});
       const rejected={code:8,busy:true,admitted:false};
       writes=0;scenario='busy';
       assert.deepEqual(await host().start(connection,input),rejected);
       assert.deepEqual(host().state(request_id),rejected);
       assert.throws(()=>host().usage(request_id),/requires diagnostics/);
       assert.deepEqual(host().events(request_id),[]);
       await assert.rejects(host().retryBusy({...connection,onCommit:true},request_id),/Invalid commit observer/);
       await assert.rejects(host().retryBusy({...connection,toolReceipts:true},request_id),/Tool receipt mode/);
       await assert.rejects(host().retryBusy({...connection,diagnostics:true},request_id),/Diagnostics mode/);
       assert.deepEqual(await host().resume({},request_id),rejected);
       await assert.rejects(host('other').retryBusy(connection,request_id),/Unknown request/);
       scenario='readonly';
       await assert.rejects(host().retryBusy(connection,request_id),/protocol unavailable/);
       assert.deepEqual(host().state(request_id),rejected);
       await assert.rejects(host().retryBusy({...connection,signal:AbortSignal.abort()},request_id),{name:'AbortError'});
       assert.deepEqual(host().state(request_id),rejected);
       assert.equal(writes,1);
       scenario='busy';
       const holdRetry=async signal=>{
        const held=new Promise(resolve=>{holdDiscovery=resolve;});
        const pending=host().retryBusy({...connection,signal},request_id);
        const release=await Promise.race([held,pending.then(()=>assert.fail('Expected discovery'))]);
        return {pending,release};
       };
       const detachRetry=new AbortController();
       const interrupted=await holdRetry(AbortSignal.any([detachRetry.signal,AbortSignal.timeout(10000)]));
       try{
        detachRetry.abort();
        await assert.rejects(interrupted.pending,{name:'AbortError'});
        assert.deepEqual(host().state(request_id),rejected);
        assert.equal(writes,1);
       }finally{interrupted.release();}
       // Window A is still discovering when window B retries and receives
       // a second rejection. A must never consume that newer receipt.
       const {pending:stale,release}=await holdRetry(AbortSignal.timeout(10000));
       try{
        assert.deepEqual(await host().retryBusy(connection,request_id),rejected);
       }finally{release();}
       await assert.rejects(stale,/No confirmed/);
       assert.equal(writes,2);
       assert.deepEqual(host().state(request_id),rejected);
       scenario='lost';
       const attempts=await Promise.allSettled([host().retryBusy(connection,request_id),host().retryBusy(connection,request_id)]);
       assert.deepEqual(attempts.filter(a=>a.status==='fulfilled').map(a=>a.value),[{code:7,unconfirmed:true}]);
       assert.match(attempts.find(a=>a.status==='rejected').reason.message,/No confirmed/);
       await assert.rejects(host().retryBusy(connection,request_id),/No confirmed/);
       scenario='readonly';
       assert.equal((await host().resume(connection,request_id)).terminal,'run.completed');
       assert.equal(writes,3);
       console.log('Capacity retry survived discovery detach, rejected stale and concurrent claims and recovered a lost reply');
      }finally{busyDb.close();}
      // Use separate OS processes and connections. Hold a short write lock
      // through both discoveries, like a third window committing an event.
      const shared=resolve('cli-host-'+randomBytes(12).toString('hex')+'.sqlite');
      const writer=new DatabaseSync(shared);
      try{
       const scope={backend:'fixture',caller:'parent',workspace:root,validate:connection.validate};
       const timeout=()=>writer.prepare('PRAGMA busy_timeout').get().timeout;
       for(const busyTimeoutMs of [-1,0.2,'1000',2147483648])
        assert.throws(()=>applicationStore(writer,{...scope,busyTimeoutMs}),/Invalid host busy timeout/);
       applicationStore(writer,{...scope,busyTimeoutMs:0});
       assert.equal(timeout(),0);
       writer.exec('PRAGMA busy_timeout=543');
       const host=applicationStore(writer,scope);
       assert.equal(timeout(),543);
       writes=0;scenario='busy';
       assert.equal((await host.start(connection,input)).busy,true);
       assert.equal(writes,1);
       scenario='lost';
       // An expired wait must leave the claim available. Exercise the same
       // receipt again below with independently launched parent processes.
       const impatient=new DatabaseSync(shared);
       try{
        const contender=applicationStore(impatient,{...scope,busyTimeoutMs:25});
        writer.exec('BEGIN IMMEDIATE');
        try{
         await assert.rejects(contender.retryBusy(connection,request_id),
          error=>error.errcode===5 && /locked/.test(error.message));
         assert.equal(contender.state(request_id).busy,true);
         assert.equal(writes,1);
        }finally{writer.exec('ROLLBACK');}
       }finally{impatient.close();}
       const retry=async()=>{
        const worker=fileURLToPath(new URL('./cli_host_retry.mjs',import.meta.url));
        const child=spawn(process.execPath,[worker,shared,root,connection.program,String(connection.port),request_id],
          {env:{...process.env,XMIND_AUTH_TOKEN:token},stdio:['ignore','pipe','pipe']});
        let out='',err='';
        child.stdout.on('data',data=>out+=data);
        child.stderr.on('data',data=>err+=data);
        const [code]=await once(child,'close');
        assert.ok(!(out+err).includes(token));
        assert.equal(code,0,err.slice(0,500));
        return JSON.parse(out);
       };
       const releases=[];
       let unlock;
       const barrier=release=>{
        releases.push(release);
        if(releases.length===1){holdDiscovery=barrier;return;}
        writer.exec('BEGIN IMMEDIATE');
        unlock=setTimeout(()=>writer.exec('COMMIT'),200);
        for(const resume of releases)resume();
       };
       holdDiscovery=barrier;
       let outcomes;
       try{
        outcomes=await Promise.allSettled([retry(),retry()]);
       }finally{
        clearTimeout(unlock);
        if(writer.isTransaction)writer.exec('COMMIT');
        holdDiscovery=undefined;
        for(const resume of releases)resume();
       }
       for(const outcome of outcomes)if(outcome.status==='rejected')throw outcome.reason;
       assert.equal(releases.length,2);
       assert.deepEqual(outcomes.map(o=>o.value).sort((a,b)=>Number(!!a.code)-Number(!!b.code)),
        [{claimed:false},{code:7,unconfirmed:true}]);
       assert.equal(writes,2);
       scenario='readonly';
       const reopened=new DatabaseSync(shared);
       try{
        const recovered=applicationStore(reopened,scope);
        assert.equal(reopened.prepare('PRAGMA busy_timeout').get().timeout,1000);
        assert.equal((await recovered.resume(connection,request_id)).terminal,'run.completed');
        assert.deepEqual(host.events(request_id).map(r=>r.seq),[1,2]);
        assert.equal(writes,2);
       }finally{reopened.close();}
       console.log('Two parent processes sharing SQLite dispatched once under contention and recovered offline history');
      }finally{
       writer.close();
       for(const suffix of ['','-journal','-wal','-shm'])await rm(shared+suffix,{force:true});
      }
      scenario='lost';calls=[];writes=0;
      assert.deepEqual(await open().start(connection,input),{code:7,unconfirmed:true});
      assert.equal(writes,1);
      assert.deepEqual(open().state(request_id),{recover:{request_id,session_id}});
      calls=[];scenario='missing';
      await assert.rejects(open().resume({...connection,diagnostics:true},request_id),/Diagnostics mode/);
      assert.deepEqual(calls,[]);
      assert.equal((await open().resume(connection,request_id)).unconfirmed,true);
      scenario='readonly';
      const result=await open().resume(connection,request_id);
      assert.equal(result.terminal,'run.completed');
      assert.deepEqual(await open().resume({},request_id),result);
      assert.equal(calls.filter(c=>c==='GET '+recoveryPath).length,2);
      assert.ok(calls.every(c=>c.startsWith('GET ')));
      assert.equal(writes,1);
      console.log('Host reconciled a lost receipt through two read-only lookups and offline replay');
      const diagnosticDb=new DatabaseSync(':memory:');
      try{
       const reopen=()=>applicationStore(diagnosticDb,{backend:'fixture',caller:'parent',workspace:root,validate:connection.validate});
       const store=reopen();
       assert.throws(()=>store.reserve(input,{diagnostics:'yes'}),/Invalid diagnostics/);
       diagnosticDb.exec(`CREATE TEMP TRIGGER fail_option BEFORE INSERT ON host_observation_v1
        BEGIN SELECT RAISE(ABORT, 'simulated storage failure'); END;`);
       assert.throws(()=>store.reserve(input,{diagnostics:true}),/simulated storage failure/);
       assert.throws(()=>store.state(request_id),/Unknown request/);
       diagnosticDb.exec('DROP TRIGGER fail_option');
       scenario='hostApproval';writes=0;
       await assert.rejects(store.start({...connection,onCommit:42},input),/Invalid commit observer/);
       const observed=[];
       const onCommit=async cursor=>{
        assert.equal(diagnosticDb.isTransaction,false);
        assert.deepEqual(store.state(request_id).checkpoint,cursor);
        const records=store.events(request_id,{after:observed.at(-1)??0,limit:1});
        assert.equal(records[0].seq,cursor.seq);
        observed.push(cursor.seq);
       };
       const paused=await reopen().start({...connection,diagnostics:true,toolReceipts:true,onCommit},input);
       assert.equal(paused.code,4);
       assert.equal(paused.checkpoint.seq,12);
       assert.equal(observed.at(-1),12);
       assert.deepEqual(store.events(request_id).map(e=>e.seq),observed);
       for(const options of [{limit:0},{limit:101},{after:-1},{after:1.5},{after:2**53}])
        assert.throws(()=>store.events(request_id,options),/Invalid event page/);
       calls=[];scenario='unsupported';
       await assert.rejects(reopen().resume({...connection,toolReceipts:false},request_id),/Tool receipt mode/);
       await assert.rejects(reopen().resume({...connection,diagnostics:false},request_id),/Diagnostics mode/);
       assert.deepEqual(calls,[]);
       await assert.rejects(reopen().resume(connection,request_id),/protocol unavailable/);
       assert.deepEqual(calls,['GET /v1/health','GET /v1/info']);
       assert.deepEqual(reopen().state(request_id).checkpoint,paused.checkpoint);
       scenario='hostRestart';
       const finished=await reopen().resume(connection,request_id);
       assert.equal(finished.terminal,'run.failed');
       assert.deepEqual(await reopen().resume({},request_id),finished);
       const tail=reopen().events(request_id,{after:12});
       assert.deepEqual(reopen().events(request_id,{after:14}),[]);
       assert.deepEqual(tail.map(e=>e.kind),['budget.model_call.interrupted','run.failed']);
       assert.deepEqual(tail.map(e=>e.payload),[{attempt_id:'attempt',was_started:true,reason:'server_restart'},
        {state:'failed',reason:'server_restart'}]);
       assert.ok(calls.every(c=>c.startsWith('GET ')));
       assert.equal(writes,1);
       diagnosticDb.prepare("UPDATE host_events_v1 SET event=json_set(event,'$.session_id','foreign') WHERE seq=13").run();
       assert.throws(()=>reopen().events(request_id,{after:12}),/Invalid stored event/);
       console.log('Host retained interruption diagnostics across checkpoint resume');
      }finally{diagnosticDb.close();}
     }
    }finally{db.close();}
   }
   writes=0;scenario='approval';
   const pending=await start();
   assert.equal(pending.code,4);assert.equal(pending.terminal,undefined);
   assert.equal(pending.checkpoint.seq,12);assert.equal(writes,1);
   console.log('Versioned caller preserved the last committed cursor and resumed without another admission');
  }
 }finally{await new Promise(resolve=>backend.close(resolve));}
 console.log('Application exec input, scope, single dispatch, approval and receipt identity passed');
}

// Decisions carry a server-issued digest. A failed acknowledgement never
// causes the CLI to submit again or to report that the effect succeeded.
{
 const review_id='b'.repeat(64),run_id='selected',operation_id='op';
 const proposal={schema_version:1,run_id,operation_id,review_id,session_id:'session',workspace_id:'root',
   workspace_revision:3,expires_unix_ms:Date.now()+60000,resources:[],tool:'create_file',arguments_json:'{"path":"年 度.ts"}'};
 let scenario,calls;
 const peer=createServer(async(req,res)=>{
   calls++;
   assert.equal(req.headers.authorization,'Bearer '+token);
   const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
   const path='/v1/application-runs/selected/operations/op';
   if(req.method==='GET'){
     assert.equal(req.url,path);
     return send(scenario==='review'?proposal:{...proposal,run_id:'other',arguments_json:token});
   }
   assert.equal(req.method,'POST');assert.equal(req.url,path+'/decision');
   let raw='';for await(const chunk of req)raw+=chunk;
   const decision=scenario==='deny'?'deny':'allow';
   assert.deepEqual(JSON.parse(raw),{review_id,decision});
   if(scenario==='lost')return res.destroy();
   if(scenario==='stale')return send({detail:token},409);
   if(scenario==='denied')return send({detail:token},403);
   const receipt={schema_version:1,run_id,operation_id,review_id,decision,state:decision==='allow'?'ready':'denied'};
   if(scenario==='wrong')receipt.review_id='a'.repeat(64);
   if(scenario==='foreign')receipt.operation_id='other';
   if(scenario==='extra')receipt.secret=token;
   send(receipt);
 });
 await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));
 async function check(name,expected,input){
   scenario=name;calls=0;
   const review=name.startsWith('review');
   const args=review?['review',run_id,operation_id,'--json']:['decide',run_id,operation_id,'--stdin','--json'];
   const child=spawn(program,['--port',String(peer.address().port),...args],{env,stdio:['pipe','pipe','pipe']});
   const done=once(child,'close');let out='',err='';
   child.stdout.on('data',chunk=>out+=chunk);child.stderr.on('data',chunk=>err+=chunk);
   child.stdin.end(input??JSON.stringify({review_id,decision:name==='deny'?'deny':'allow'}));
   const [code]=await done;
   assert.equal(code,expected,name+' '+err);assert.equal(calls,expected===2?0:1);
   assert.ok(!(out+err).includes(token));
   if(expected)assert.equal(out,'');
   else if(review)assert.deepEqual(JSON.parse(out),proposal);
   else assert.equal(JSON.parse(out).decision,name);
 }
 try{
   for(const bad of ['{}','null','{"decision":"allow","decision":"deny","review_id":"'+review_id+'"}',
      JSON.stringify({decision:'allow',actor:token,review_id}),JSON.stringify({decision:'always',review_id}),
      JSON.stringify({decision:'allow',review_id:'x'}),' '.repeat(4097)])await check('invalid',2,bad);
   for(const [name,code] of Object.entries({review:0,reviewForeign:5,allow:0,deny:0,wrong:7,foreign:7,extra:7,lost:7,denied:3,stale:1}))
     await check(name,code);
 }finally{peer.close();}
 console.log('Application review, decision identity, denial and lost acknowledgement passed');
}

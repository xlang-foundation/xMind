'use strict';
// Synthetic DTO/transport fixtures verify thin-client boundaries only.
const test=require('node:test'),assert=require('node:assert/strict');
const {BackendClient,validateMcpAuthorizationServers,validateMcpAuthorizationAttempt}=require('../client');
const token='synthetic-mcp-authorization-owner'.padEnd(64,'x');
const server=()=>({id:'tools.peer',config_revision:3,credential_revision:0,enabled:true,configured:true,state:'needs_login',expires_unix_ms:null});
const attempt=()=>({id:'login-1',server_id:'tools.peer',state:'discovering',config_revision:3,credential_revision:0,authorization_url:null,expires_unix_ms:9999999999999,reason:null,cancellation_requested:false});
test('MCP renewal uses exact existing-grant revision and rejects absent grants before dispatch',async()=>{
 const calls=[],client=new BackendClient('http://127.0.0.1:8765',()=>token,async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({...attempt(),credential_revision:7,state:'failed',reason:'refresh_uncertain'})};});
 await assert.rejects(client.renewMcpAuthorization('tools.peer',3,0,'login-1'));assert.equal(calls.length,0);
 const result=await client.renewMcpAuthorization('tools.peer',3,7,'login-1');assert.equal(result.reason,'refresh_uncertain');assert.equal(calls[0].url,client.baseUrl+'/v1/mcp/authorization/renewals');assert.deepEqual(JSON.parse(calls[0].options.body),{server_id:'tools.peer',expected_config_revision:3,expected_credential_revision:7,request_id:'login-1'});
});
test('MCP setup client sends exact authenticated commands and binds observations to the request owner',async()=>{
  const seen=[],client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{seen.push({url,options});return {ok:true,json:async()=>url.endsWith('/servers')?{servers:[server()]}:attempt()};});
  await client.mcpAuthorizationServers();await client.startMcpAuthorization('tools.peer',3,0,'login-1');await client.mcpAuthorization('login-1',{server_id:'tools.peer',config_revision:3,credential_revision:0});await client.cancelMcpAuthorization('login-1',{server_id:'tools.peer',config_revision:3,credential_revision:0});
  assert.deepEqual(seen.map(({url,options})=>[url.replace(client.baseUrl,''),options.method]),[['/v1/mcp/authorization/servers','GET'],['/v1/mcp/authorization/attempts','POST'],['/v1/mcp/authorization/attempts/login-1','GET'],['/v1/mcp/authorization/attempts/login-1/cancel','POST']]);
  assert.deepEqual(JSON.parse(seen[1].options.body),{server_id:'tools.peer',expected_config_revision:3,expected_credential_revision:0,request_id:'login-1'});assert.deepEqual(JSON.parse(seen[3].options.body),{});
  assert.ok(seen.every(({options})=>options.headers.Authorization==='Bearer '+token&&options.redirect==='error'));
});
test('MCP invalid destinations, identities and revisions never dispatch',async()=>{
  let calls=0;const client=new BackendClient('http://127.0.0.1:8765',()=>token,async()=>{calls++;throw new Error('unexpected dispatch');});
  for(const args of [['tools/peer',3,0,'login-1'],['tools.peer',0,0,'login-1'],['tools.peer',3,-1,'login-1'],['tools.peer',3,Number.MAX_SAFE_INTEGER+1,'login-1'],['tools.peer',3,0,'../login-1'],['tools.peer',3,0,'x'.repeat(129)]])await assert.rejects(client.startMcpAuthorization(...args));
  await assert.rejects(client.mcpAuthorization('foreign/id'));await assert.rejects(client.cancelMcpAuthorization('login?key'));assert.equal(calls,0);
});
test('MCP public metadata rejects private fields, duplicate servers and unsupported states',()=>{
  assert.equal(validateMcpAuthorizationServers({servers:[server()]}).servers[0].state,'needs_login');
  for(const mutate of [v=>v.servers[0].access_token='private',v=>v.servers.push(server()),v=>v.servers[0].credential_revision=-1,v=>v.servers[0].state='ready',v=>v.servers[0].enabled=1,v=>v.servers[0].expires_unix_ms=1.2]){const value={servers:[server()]};mutate(value);assert.throws(()=>validateMcpAuthorizationServers(value));}
  assert.throws(()=>validateMcpAuthorizationAttempt({...attempt(),refresh_token:'private'}));
});
test('MCP authorization links are HTTPS and confined to the actual callback-wait phase',()=>{
  const value={...attempt(),state:'awaiting_callback',authorization_url:'https://issuer.example.test/authorize?state=synthetic&code_challenge=synthetic'};assert.equal(validateMcpAuthorizationAttempt(value).state,'awaiting_callback');
  for(const url of ['http://issuer.example.test/authorize','javascript:alert(1)','https://name:secret@issuer.example.test/authorize','https://issuer.example.test/authorize#fragment','https://issuer.example.test/authorize\n','https://issuer.example.test/authorize x'])assert.throws(()=>validateMcpAuthorizationAttempt({...value,authorization_url:url}));
  assert.throws(()=>validateMcpAuthorizationAttempt({...value,authorization_url:null}));assert.throws(()=>validateMcpAuthorizationAttempt({...value,state:'connected',credential_revision:1}));
  assert.throws(()=>validateMcpAuthorizationAttempt({...attempt(),state:'failed',reason:'raw provider secret'}));
  assert.equal(validateMcpAuthorizationAttempt({...attempt(),state:'denied',reason:'access_denied'}).reason,'access_denied');
});
test('MCP responses cannot switch server, attempt or configuration, or invent a successful credential revision',async()=>{
  const binding={id:'login-1',server_id:'tools.peer',config_revision:3,credential_revision:0};
  for(const fields of [{id:'foreign'},{server_id:'foreign'},{config_revision:4},{credential_revision:1},{state:'connected',credential_revision:0}])assert.throws(()=>validateMcpAuthorizationAttempt({...attempt(),...fields},binding));
  assert.equal(validateMcpAuthorizationAttempt({...attempt(),state:'connected',credential_revision:1},binding).credential_revision,1);
  const client=new BackendClient('http://127.0.0.1:8765',()=>token,async()=>({ok:true,json:async()=>({...attempt(),id:'foreign'})}));await assert.rejects(client.startMcpAuthorization('tools.peer',3,0,'login-1'),/ownership/);
});

test('MCP selection uses backend metadata alone and rejects private or ambiguous fields',async()=>{
  const configured={id:'docs',revision:3,transport:'stdio',enabled:true,prompt_selection:true};
  let servers=[configured,{id:'old',revision:2,enabled:true,transport:'stdio'}];
  const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
    assert.equal(url,client.baseUrl+'/v1/mcp/servers');assert.equal(options.method,'GET');
    return {ok:true,json:async()=>({runtime_state:'per_run',servers})};
  });
  assert.deepEqual(await client.mcpPromptServers(),[{id:'docs',revision:3,enabled:true}]);
  servers=[{...configured,transport:'http'}];
  assert.deepEqual(await client.mcpPromptServers(),[{id:'docs',revision:3,enabled:true,transport:'http'}]);
  for(const fields of [{id:'<script>'},{revision:0},{enabled:1},{arguments:['private']},{transport:'socket'},{transport:'http',bearer_file:'private'},{transport:'http',url:'private'},{executable:'/bin/sh'}]){
    servers=[{...configured,...fields}];await assert.rejects(client.mcpPromptServers());
  }
  servers=[configured,configured];await assert.rejects(client.mcpPromptServers());
});

test('MCP check uses a selected revision and accepts only matching display metadata',async()=>{
 const expected={server_id:'docs',revision:3,state:'available',protocol:'2026-07-28',capabilities:['tools'],entries:[{kind:'tool',name:'lookup'}]};
 let result=expected;
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
   assert.equal(url,client.baseUrl+'/v1/mcp/servers/check');assert.equal(options.method,'POST');
   assert.deepEqual(JSON.parse(options.body),{server_id:'docs',expected_config_revision:3});
   return {ok:true,json:async()=>result};
 });
 assert.deepEqual(await client.checkMcpServer('docs',3),expected);
 for(const extra of [{server_id:'wrong'},{revision:2},{state:'unknown'},{instructions:'private'},
   {entries:[{kind:'tool',name:'a\u202eb'}]},{entries:[{name:'ok',kind:'tool',arguments:'private'}]}]){
   result={...expected,...extra};await assert.rejects(client.checkMcpServer('docs',3));
 }
 result={server_id:'docs',revision:3,state:'unavailable'};
 assert.deepEqual(await client.checkMcpServer('docs',3),result);
});

test('MCP checks ignore stale and disabled choices, serialize and drop late replies',async()=>{
 const {McpAuthorizationController}=require('../client');
 const posted=[];let finish,requests=0;
 const controller=new McpAuthorizationController({
   mcpPromptServers:async()=>[{id:'docs',enabled:true,revision:3},{id:'off',enabled:false,revision:1}],
   mcpAuthorizationServers:async()=>({servers:[]}),
   checkMcpServer:()=>{requests++;return new Promise(resolve=>{finish=resolve;});}
 },message=>posted.push(message));
 await controller.read();
 await controller.check('off',1);await controller.check('docs',2);assert.equal(requests,0);
 const check=controller.check('docs',3);
 await controller.check('docs',3);assert.equal(requests,1);assert.equal(posted.at(-1).checking,'docs');
 const count=posted.length;controller.dispose();finish({server_id:'docs',revision:3,state:'unavailable'});
 await check;assert.equal(posted.length,count);
});

test('MCP access uses both revisions and discards stale controls on an unconfirmed response',async()=>{
 const {McpAuthorizationController}=require('../client');
 const posted=[],changes=[];
 const peer={id:'release',transport:'stdio',prompt_selection:true,revision:7,access_revision:2,enabled:true};
 const client=new BackendClient('http://localhost:8765',()=>token,async(url,options)=>{
   if(url.endsWith('/authorization/servers'))return {ok:true,json:async()=>({servers:[]})};
   if(url.endsWith('/mcp/servers'))return {ok:true,json:async()=>({servers:[peer],runtime_state:'per_run'})};
   assert.equal(url,client.baseUrl+'/v1/mcp/servers/enabled');assert.equal(options.method,'POST');
   const body=JSON.parse(options.body);changes.push(body);
   return {ok:true,json:async()=>({server_id:'release',revision:7,access_revision:3,enabled:body.enabled})};
 });
 const controller=new McpAuthorizationController(client,message=>posted.push(message));
 await controller.read();
 const change={server:'release',revision:7,access:2,enabled:false};
 await controller.setEnabled({...change,access:1});await controller.setEnabled({...change,revision:8});
 await controller.setEnabled({...change,enabled:true});assert.equal(changes.length,0);
 await controller.setEnabled(change);
 assert.deepEqual(changes,[{server_id:'release',expected_config_revision:7,expected_access_revision:2,enabled:false}]);
 assert.deepEqual(posted.at(-1).promptServers,[{id:'release',revision:7,access_revision:3,enabled:false}]);
 await controller.setEnabled({...change,enabled:true,access:3});
 assert.deepEqual(posted.at(-1).promptServers,[]);
 assert.match(posted.at(-1).error,/Refresh/);
 controller.dispose();
});

test('MCP discovery rechecks access after a concurrent change without replaying the check',async()=>{
 const {McpAuthorizationController}=require('../client');
 for(const mode of ['disabled','re-enabled','removed','conflict','offline','unchanged']){
   const original={id:'release',revision:7,access_revision:2,enabled:true};
   let peers=[original],checks=0,reads=0,finish;
   const posted=[];
   const controller=new McpAuthorizationController({
     async mcpPromptServers(){
       if(++reads>1&&mode==='offline')throw new Error('private transport detail');
       return peers;
     },
     async mcpAuthorizationServers(){return {servers:[]};},
     checkMcpServer(){
       checks++;
       return new Promise((resolve,reject)=>{
         finish=()=>mode==='conflict'?reject(Object.assign(Error('conflict'),{status:409})):
           resolve({server_id:'release',revision:7,state:'available'});
       });
     }
   },message=>posted.push(message));
   await controller.read();
   const pending=controller.check('release',7);
   if(mode==='removed')peers=[];
   else if(mode!=='unchanged')peers=[{...original,enabled:mode==='re-enabled',access_revision:mode==='re-enabled'?4:3}];
   finish();await pending;
   const result=posted.at(-1);
   assert.equal(result.busy,false);
   assert.equal(checks,1);
   assert.deepEqual(result.promptServers,mode==='offline'?[]:peers,mode);
   if(mode==='unchanged')assert.equal(result.check.state,'available');
   else{
     assert.equal(result.check,undefined,mode);
     assert.match(result.error,/changed|Refresh/);
     assert.doesNotMatch(result.error,/private/);
   }
   assert.equal(reads,2);
   controller.dispose();
 }
});

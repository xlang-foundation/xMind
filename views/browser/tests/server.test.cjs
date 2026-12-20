'use strict';

// Synthetic native access peer: verifies only the thin HTTP adapter's wire
// behavior. It is not evidence of C++ persistence or real model execution.
const test=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('node:http'),{resolve}=require('node:path');
test('missing native host rejects readiness and can be closed twice',{timeout:5000},async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs');
 const previous=process.env.XMIND_BROWSER_TEST_HOST;
 let view;
 try{
  process.env.XMIND_BROWSER_TEST_HOST=resolve(__dirname,'missing-asgi-host');
  view=await createNativeBrowserFixture({backend:'http://127.0.0.1:1',assetRoot:__dirname});
 }finally{
  if(previous===undefined)delete process.env.XMIND_BROWSER_TEST_HOST;
  else process.env.XMIND_BROWSER_TEST_HOST=previous;
 }
 try{await assert.rejects(view.listen(),{code:'ENOENT'});}
 finally{await view.close();await view.close();}
});
test('closing during owner lookup prevents duplicate and late fixture launches',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs');
 let release;
 const view=await createNativeBrowserFixture({backend:'http://127.0.0.1:1',assetRoot:__dirname,
  localAccessToken:()=>new Promise(done=>{release=done;})});
 const pending=view.listen();
 await assert.rejects(view.listen(),/already started/);
 await view.close();
 release('fixture');
 await assert.rejects(pending,/closed before owner readiness/);
 assert.equal(view.processId,undefined);
});
test('browser Git observation queries retain native parameters and reject invalid shapes',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs');
 const master='git-query-fixture-owner'.padEnd(64,'x'),credential='a'.repeat(64)+'.'+'b'.repeat(64),observed=[];
 let view;
 const peer=createServer(async(request,response)=>{
  for await(const _ of request){}
  response.setHeader('Content-Type','application/json');
  if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){response.end(JSON.stringify({credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800}));return;}
  assert.equal(request.headers.authorization,'View '+credential);
  observed.push(request.url);response.end(JSON.stringify({target:request.url}));
 });
 try{
  await new Promise(ready=>peer.listen(0,'127.0.0.1',ready));
  view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot:resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),localAccessToken:master});
  const origin=await view.listen(),login=await fetch(origin+'/ui/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'},body:'{}'});
  assert.equal(login.status,200);const headers={Cookie:login.headers.get('set-cookie').split(';')[0],'Sec-Fetch-Site':'same-origin'};
  const folder=encodeURIComponent('windows-local-file-v1:git-fixture');
  const routes=[...['status','info','branches','base'].map(name=>'/v1/vcs/'+name+'?folder_id='+folder),
   '/v1/vcs/diff?mode=working&context=3',
   '/v1/vcs/diff?mode=branch&base=main&context=0&folder_id='+folder,
   '/v1/vcs/diff?mode=committed&base=HEAD~1&context=1000'];
  for(const route of routes){const response=await fetch(origin+route,{headers});assert.equal(response.status,200,route+' '+await response.clone().text());assert.deepEqual(await response.json(),{target:route});assert.equal(observed.at(-1),route);}
  const count=observed.length;
  const invalid=[...['status','info','branches','base'].flatMap(name=>['folder_id=','folder_id=unregistered-path','folder_id='+folder+'&folder_id='+folder,'extra=x'].map(query=>'/v1/vcs/'+name+'?'+query)),
   ...['','mode=','mode=unknown','mode=working&mode=branch','mode=working&context=-1','mode=working&context=1001','mode=working&context=abc','mode=working&context=3&context=4','mode=branch&base=','mode=branch&base=x%0Ay','mode=branch&base=x%00y','mode=branch&base='+'x'.repeat(1025),'mode=working&folder_id=bad','mode=working&extra=x'].map(query=>'/v1/vcs/diff'+(query?'?'+query:''))];
  for(const route of invalid)assert.equal((await fetch(origin+route,{headers})).status,400,route);
  assert.equal(observed.length,count,'Invalid Git queries must be rejected before native dispatch');
 }finally{await view?.close();peer.closeAllConnections();await new Promise(done=>peer.close(done));}
});
test('public entry permits top-level navigation while API and session origins stay exact',async()=>{
 const {request}=require('node:http'),{createNativeBrowserFixture}=await import('./native-host.mjs');let view;
 const peer=createServer((request,response)=>{response.writeHead(500);response.end();});
 const get=(url,headers)=>new Promise((resolve,reject)=>{const req=request(url,{headers},response=>{response.resume();response.on('end',()=>resolve(response.statusCode));});req.on('error',reject);req.end();});
 try{
  await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot:resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets')});const origin=await view.listen();
  const navigation={Origin:'http://127.0.0.1:1','Sec-Fetch-Site':'same-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
  assert.equal(await get(origin+'/ui/',navigation),200);
  assert.equal(await get(origin+'/ui/?unexpected=1',navigation),403);
  assert.equal(await get(origin+'/v1/health',navigation),403);
  assert.equal(await get(origin+'/ui/session',navigation),403);
  assert.equal(await get(origin+'/ui/',{...navigation,'Sec-Fetch-Dest':'iframe'}),403);
  assert.equal(await get(origin+'/ui/',{...navigation,'Sec-Fetch-Mode':'cors'}),403);
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('inactive workspace session reads preserve their explicit scope and reject malformed or mutating requests',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs');const credential='a'.repeat(64)+'.'+'b'.repeat(64),seen=[];let view;
 const peer=createServer(async(request,response)=>{for await(const _ of request){}if(request.url==='/v1/view-sessions')response.end(JSON.stringify({credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800}));else{seen.push([request.method,request.url]);response.end(JSON.stringify({workspace_id:'windows-local-file-v1:other',sessions:[],archive_capability:true}));}});
 await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));
 try{
  view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot:resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),localAccessToken:'synthetic-catalogue-owner-'.padEnd(64,'x')});const origin=await view.listen(),session=await fetch(origin+'/ui/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'}),cookie=session.headers.get('set-cookie').split(';')[0],headers={Cookie:cookie,'Sec-Fetch-Site':'same-origin'};
  const route='/ui/workspaces/sessions?workspace_id=windows-local-file-v1%3Aother',result=await fetch(origin+route,{headers});assert.equal(result.status,200);assert.equal(result.headers.get('set-cookie'),null);assert.equal((await result.json()).workspace_id,'windows-local-file-v1:other');assert.deepEqual(seen,[['GET','/v1/workspaces/sessions?workspace_id=windows-local-file-v1:other']]);
  for(const query of ['','?workspace_id=invalid','?workspace_id=windows-local-file-v1:other&workspace_id=windows-local-file-v1:other','?workspace_id=windows-local-file-v1:other&extra=x'])assert.equal((await fetch(origin+'/ui/workspaces/sessions'+query,{headers})).status,400);
  assert.equal((await fetch(origin+route,{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,400);assert.equal(seen.length,1);
 }finally{await view?.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('production native jobs leave the ASGI event loop responsive while a backend read is blocked',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs');
 const credential='a'.repeat(64)+'.'+'b'.repeat(64);let release,entered;const held=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});let view,slow;
 const peer=createServer(async(request,response)=>{
  for await(const _ of request){}
  if(request.url==='/v1/view-sessions')response.end(JSON.stringify({credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800}));
  else if(request.url==='/v1/health'){entered();await held;response.end(JSON.stringify({agent_execution:false}));}
  else{response.writeHead(404);response.end('{}');}
 });
 await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));
 try{
  view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot:resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),localAccessToken:'synthetic-async-owner-'.padEnd(64,'x'),productionAsync:true});
  const origin=await view.listen(),session=await fetch(origin+'/ui/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});assert.equal(session.status,200);const cookie=session.headers.get('set-cookie').split(';')[0];
  let backendFinished=false;slow=fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'},signal:AbortSignal.timeout(10000)}).then(response=>{backendFinished=true;return response;});
  await Promise.race([started,slow.then(()=>{throw new Error('Native read completed before the peer barrier');})]);
  const css=await fetch(origin+'/ui/layout.css',{signal:AbortSignal.timeout(3000)});
  assert.equal(css.status,200);assert.match(await css.text(),/workspace/);assert.equal(backendFinished,false,'UI assets required the blocked native read to finish');
  release();assert.equal((await slow).status,200);
 }finally{release();await slow?.catch(()=>{});await view?.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('browser adapter forwards durable native view credentials across restart without retaining the master token',async()=>{
  const {createNativeBrowserFixture}=await import('./native-host.mjs');
  const assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
  const master='synthetic-master-token-'.padEnd(64,'x'),credential='a'.repeat(64)+'.'+'b'.repeat(64),observed=[];
  let active=false,boundOrigin,mode='ok',view;
  const peer=createServer(async(request,response)=>{
    let input='';for await(const chunk of request)input+=chunk;
    observed.push({path:request.url,authorization:request.headers.authorization,origin:request.headers['x-xmind-view-origin'],input});
    const reply=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(data));};
    if(request.url==='/v1/view-sessions'){
      if(request.headers.authorization!=='Bearer '+master){reply(401,{});return;}
      assert.deepEqual(Object.keys(JSON.parse(input)),['origin']);boundOrigin=JSON.parse(input).origin;
      active=true;reply(200,{credential:mode==='invalid'?'invalid':credential,expires_unix_ms:Date.now()+28800000+(mode==='clock-ahead'?5000:mode==='clock-behind'?-5000:0),max_age_seconds:mode==='excessive-lifetime'?28801:mode==='missing-lifetime'?undefined:28800});return;
    }
    if(request.headers.authorization!=='View '+credential||request.headers['x-xmind-view-origin']!==boundOrigin||!active){reply(401,{});return;}
    if(request.url==='/v1/view-sessions/current'){reply(mode==='unavailable'?503:200,{connected:true});return;}
    if(request.url==='/v1/view-sessions/revoke'){active=false;reply(200,{connected:false});return;}
    if(['/v1/connections/scope-run-event-consumer-open','/v1/connections/scope-run','/v1/connections/authorized-scopes',...['open','read','observe','reset'].map(operation=>'/v1/connections/scope-run-snapshot-'+operation)].includes(request.url)){assert.equal(request.method,'POST');reply(200,{forwarded:JSON.parse(input)});return;}
    if(request.url==='/v1/health'){reply(200,{status:'ok'});return;}
    if(request.url==='/v1/sessions/session'&&request.method==='DELETE'){assert.equal(input,'','Session deletion is forwarded without inventing a request body');response.writeHead(204);response.end();return;}
    if(request.url==='/v1/sessions/session/messages?limit=40'||request.url==='/v1/sessions/session/messages?limit=40&before=msg_12'){assert.equal(request.method,'GET');reply(200,{messages:[{id:'msg_1',seq:1,role:'user',data:{content:'Actual paginated history fixture'}}],has_more:false,next_before:null});return;}
    if(request.url==='/v1/sessions/session/inbox'){if(request.method==='GET'){reply(200,{items:[]});return;}assert.equal(request.method,'POST');assert.deepEqual(JSON.parse(input),{id:'inbox-item',content:'Queued while the run is active'});reply(202,{id:'inbox-item',session_id:'session',content:'Queued while the run is active',state:'queued',created_ms:1});return;}
    if(request.url==='/v1/sessions/session/messages/msg_1'){assert.equal(request.method,'GET');reply(200,{id:'msg_1',seq:1,role:'user',data:{content:'Actual single-message fixture'}});return;}
    if(request.url==='/v1/workspace/membership'){assert.equal(request.method,'GET');reply(200,{workspace_id:'windows-local-file-v1:synthetic',revision:2,primary_folder_id:'windows-local-file-v1:synthetic',folders:[{folder_id:'windows-local-file-v1:synthetic',root:'C:/synthetic'}]});return;}
    if(request.url==='/v1/workspace/files?path=src'){assert.equal(request.method,'GET');reply(200,{path:'src',workspace_id:'windows-local-file-v1:synthetic',entries:[{name:'main.js',kind:'file'}],truncated:false});return;}
    if(request.url==='/v1/workspace/find?query=main&type=file'){assert.equal(request.method,'GET');reply(200,{path:'.',workspace_id:'windows-local-file-v1:synthetic',entries:[{path:'src/main.js',type:'file'}],truncated:false,limits:[]});return;}
    if(request.url==='/v1/workspace/folders/find?folder_id=windows-local-file-v1%3Asynthetic&query=main&type=file'){assert.equal(request.method,'GET');reply(200,{path:'.',workspace_id:'windows-local-file-v1:synthetic',folder_id:'windows-local-file-v1:synthetic',revision:2,entries:[{path:'src/main.js',type:'file'}],truncated:false,limits:[]});return;}
    if(request.url==='/v1/operations/process-op/output?channel=stdout&after=0&limit=65536'){assert.equal(request.method,'GET');reply(200,{operation_id:'process-op',run_id:'run-root',state:'complete',channel:'stdout',encoding:'hex',data:'ff00',offset:0,total_bytes:2,next_offset:2,complete:true});return;}
    if(['/v1/agent/delegation','/v1/runs/parent/children','/v1/runs/parent/children/leaf/history','/v1/runs/parent/tree-events?after=12'].includes(request.url)){assert.equal(request.method,'GET');reply(200,[]);return;}reply(404,{});
  });
  try{
    await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));const backend='http://127.0.0.1:'+peer.address().port;
    view=await createNativeBrowserFixture({backend,assetRoot});const origin=await view.listen();
    const headers={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};
    const login=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Authorization:'Bearer '+master},body:'{}'});assert.equal(login.status,200);assert.deepEqual(await login.json(),{connected:true});
    const cookie=login.headers.get('set-cookie').split(';')[0];assert.ok(!cookie.includes(master));assert.match(login.headers.get('set-cookie'),/(?=.*;\s*HttpOnly(?:;|$))(?=.*;\s*SameSite=Strict(?:;|$))/i);
    assert.equal((await fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,200);
    assert.equal(observed.at(-1).authorization,'View '+credential);assert.equal(observed.at(-1).origin,origin);
    for(const route of ['/v1/connections/scope-run-event-consumer-open','/v1/connections/scope-run','/v1/connections/authorized-scopes',...['open','read','observe','reset'].map(operation=>'/v1/connections/scope-run-snapshot-'+operation)]){const body={id:'remote',expected_profile_revision:2};const forwarded=await fetch(origin+route,{method:'POST',headers:{...headers,Cookie:cookie},body:JSON.stringify(body)});assert.equal(forwarded.status,200);assert.deepEqual(await forwarded.json(),{forwarded:body});assert.equal(observed.at(-1).authorization,'View '+credential);assert.equal(observed.at(-1).origin,origin);}
    const deleted=await fetch(origin+'/v1/sessions/session',{method:'DELETE',headers:{Cookie:cookie,Origin:origin,'Sec-Fetch-Site':'same-origin'}});assert.equal(deleted.status,204);assert.equal(await deleted.text(),'');assert.equal(observed.at(-1).authorization,'View '+credential);assert.equal(observed.at(-1).input,'');
    const membership=await fetch(origin+'/v1/workspace/membership',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(membership.status,200);assert.equal((await membership.json()).revision,2);assert.equal(observed.at(-1).authorization,'View '+credential);assert.equal(observed.at(-1).origin,origin);
    const browsed=await fetch(origin+'/v1/workspace/files?path=src',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(browsed.status,200);assert.deepEqual(await browsed.json(),{path:'src',workspace_id:'windows-local-file-v1:synthetic',entries:[{name:'main.js',kind:'file'}],truncated:false});assert.equal(observed.at(-1).path,'/v1/workspace/files?path=src');assert.equal(observed.at(-1).authorization,'View '+credential);
    const found=await fetch(origin+'/v1/workspace/find?query=main&type=file',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(found.status,200);assert.deepEqual((await found.json()).entries,[{path:'src/main.js',type:'file'}]);assert.equal(observed.at(-1).authorization,'View '+credential);
    const folderFound=await fetch(origin+'/v1/workspace/folders/find?folder_id=windows-local-file-v1%3Asynthetic&query=main&type=file',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(folderFound.status,200);assert.equal((await folderFound.json()).folder_id,'windows-local-file-v1:synthetic');assert.equal(observed.at(-1).authorization,'View '+credential);
    const outputPage=await fetch(origin+'/v1/operations/process-op/output?channel=stdout&after=0&limit=65536',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(outputPage.status,200);assert.equal((await outputPage.json()).data,'ff00');assert.equal(observed.at(-1).authorization,'View '+credential);
    for(const query of ['limit=40','limit=40&before=msg_12']){const historyPage=await fetch(origin+'/v1/sessions/session/messages?'+query,{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(historyPage.status,200);assert.equal((await historyPage.json()).messages[0].data.content,'Actual paginated history fixture');assert.equal(observed.at(-1).path,'/v1/sessions/session/messages?'+query);assert.equal(observed.at(-1).authorization,'View '+credential);}
    const singleMessage=await fetch(origin+'/v1/sessions/session/messages/msg_1',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(singleMessage.status,200);assert.equal((await singleMessage.json()).data.content,'Actual single-message fixture');assert.equal(observed.at(-1).path,'/v1/sessions/session/messages/msg_1');assert.equal(observed.at(-1).authorization,'View '+credential);const beforeInvalidMessage=observed.length;assert.equal((await fetch(origin+'/v1/sessions/session/messages/msg_1?extra=1',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal((await fetch(origin+'/v1/sessions/session/messages/msg_1',{method:'POST',headers:{...headers,Cookie:cookie},body:'{}'})).status,404);assert.equal(observed.length,beforeInvalidMessage,'Single-message reads reject queries and writes before forwarding');
    assert.equal((await fetch(origin+'/v1/sessions/session/inbox',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,200);assert.equal(observed.at(-1).authorization,'View '+credential);const queuedInput=await fetch(origin+'/v1/sessions/session/inbox',{method:'POST',headers:{...headers,Cookie:cookie},body:JSON.stringify({id:'inbox-item',content:'Queued while the run is active'})});assert.equal(queuedInput.status,202);assert.equal((await queuedInput.json()).state,'queued');assert.equal(observed.at(-1).authorization,'View '+credential);
    const forwardedCount=observed.length;assert.equal((await fetch(origin+'/v1/workspace/files?path=.&path=src',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal((await fetch(origin+'/v1/workspace/find?query=main&query=src',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal((await fetch(origin+'/v1/workspace/find?query=main&hidden=yes',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal((await fetch(origin+'/v1/workspace/folders/find?folder_id=windows-local-file-v1%3Asynthetic&query=main&query=src',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal((await fetch(origin+'/v1/workspace/files?path=src')).status,401);assert.equal(observed.length,forwardedCount,'Invalid or unauthenticated workspace browse requests are not forwarded');
    for(const query of ['limit=0','limit=1001','limit=40&limit=41','limit=40&before=msg_0','limit=40&before=msg_9007199254740992','limit=40&before=msg_12&before=msg_13','limit=40&unexpected=x'])assert.equal((await fetch(origin+'/v1/sessions/session/messages?'+query,{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400,query);assert.equal(observed.length,forwardedCount,'Invalid history cursors and page sizes must not reach the native server');
    assert.equal((await fetch(origin+'/v1/operations/process-op/output?channel=stdout&after=0&limit=65536&unexpected=x',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal((await fetch(origin+'/v1/operations/process-op/output?channel=stdout&channel=stderr&after=0&limit=65536',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal(observed.length,forwardedCount,'Malformed process-output queries cannot reach the native server');
    for(const path of ['/v1/agent/delegation','/v1/runs/parent/children','/v1/runs/parent/children/leaf/history','/v1/runs/parent/tree-events?after=12']){const result=await fetch(origin+path,{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(result.status,200);assert.equal(observed.at(-1).path,path);assert.equal(observed.at(-1).authorization,'View '+credential);}
    const beforeReadOnly=observed.length;assert.equal((await fetch(origin+'/v1/runs/parent/children',{method:'POST',headers:{...headers,Cookie:cookie},body:'{}'})).status,404);assert.equal((await fetch(origin+'/v1/runs/parent/tree-events?after=12&after=13',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,400);assert.equal(observed.length,beforeReadOnly,'Read-only child metadata cannot spawn children or forward an ambiguous cursor');
    const count=observed.length;
    assert.equal((await fetch(origin+'/v1/health',{headers:{Cookie:cookie+'; '+cookie,'Sec-Fetch-Site':'same-origin'}})).status,401);
    assert.equal((await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Cookie:cookie,Origin:'https://untrusted.invalid'},body:'{}'})).status,403);assert.equal(observed.length,count);
    await view.close();view=null;view=await createNativeBrowserFixture({backend,assetRoot});assert.equal(await view.listen(Number(new URL(origin).port)),origin);
    const restored=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Cookie:cookie},body:'{}'});assert.equal(restored.status,200);assert.equal(restored.headers.get('set-cookie'),null);
    assert.equal(observed.at(-1).path,'/v1/view-sessions/current');assert.equal(observed.at(-1).authorization,'View '+credential);
    mode='unavailable';assert.equal((await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Cookie:cookie},body:'{}'})).status,502);mode='ok';
    const badLogin=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Cookie:cookie,Authorization:'Bearer '+'z'.repeat(64)},body:'{}'});assert.equal(badLogin.status,401);assert.equal(badLogin.headers.get('set-cookie'),null);assert.ok(active);
    mode='invalid';const invalid=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Authorization:'Bearer '+master},body:'{}'});assert.equal(invalid.status,502);assert.equal(invalid.headers.get('set-cookie'),null);mode='ok';
    for(const clockMode of ['clock-ahead','clock-behind']){mode=clockMode;const enrolled=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Authorization:'Bearer '+master},body:'{}'});assert.equal(enrolled.status,200);assert.match(enrolled.headers.get('set-cookie'),/Max-Age=28800(?:;|$)/);}
    for(const invalidMode of ['excessive-lifetime','missing-lifetime']){mode=invalidMode;const rejected=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Authorization:'Bearer '+master},body:'{}'});assert.equal(rejected.status,502);assert.equal((await rejected.json()).error_code,'invalid_view_session');assert.equal(rejected.headers.get('set-cookie'),null);}mode='ok';
    const disconnected=await fetch(origin+'/ui/session/disconnect',{method:'POST',headers:{...headers,Cookie:cookie},body:'{}'});assert.equal(disconnected.status,200);assert.match(disconnected.headers.get('set-cookie'),/Max-Age=0/);assert.equal(observed.at(-1).path,'/v1/view-sessions/revoke');assert.equal(observed.at(-1).authorization,'View '+credential);
    assert.equal((await fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,401);
    assert.equal(observed.filter(item=>item.authorization==='Bearer '+master).length,6,'Master token is sent only for explicit enrollment');
    assert.ok(observed.every(item=>!item.input.includes(master)),'Master token cannot enter session JSON');
  }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('browser terminal routes forward through the enrolled HttpOnly view session only',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
 const master='terminal-browser-master-token'.padEnd(64,'x'),credential='1'.repeat(64)+'.'+'2'.repeat(64),terminalId='0123456789abcdef0123456789abcdef',observed=[];let view;
 const peer=createServer(async(request,response)=>{let body='';for await(const chunk of request)body+=chunk;observed.push({path:request.url,method:request.method,authorization:request.headers.authorization,origin:request.headers['x-xmind-view-origin'],body});const reply=(status,value)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(value));};if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){reply(200,{credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}if(request.headers.authorization!=='View '+credential){reply(401,{});return;}if(request.url==='/v1/view-sessions/current'){reply(200,{connected:true});return;}if(request.url==='/v1/sessions/session/terminals'&&request.method==='POST'){reply(201,{id:terminalId,session_id:'session',title:'xMind Browser Terminal',rows:24,columns:80,running:true,exit_code:null,output_sequence:0});return;}if(request.url===`/v1/terminals/${terminalId}/output?after=0`){reply(200,{encoding:'hex',data:'e99baa',next_sequence:3,truncated:false,running:true,exit_code:null});return;}if(request.url===`/v1/terminals/${terminalId}/input`){reply(200,{written:true});return;}if(request.url===`/v1/terminals/${terminalId}/resize`){reply(200,{id:terminalId,session_id:'session',title:'xMind Browser Terminal',rows:30,columns:100,running:true,exit_code:null,output_sequence:3});return;}if(request.url===`/v1/terminals/${terminalId}/close`){reply(200,{closed:true});return;}reply(404,{});});
 try{
  await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot});const origin=await view.listen(),headers={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};const login=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Authorization:'Bearer '+master},body:'{}'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0],viewHeaders={Cookie:cookie,'Sec-Fetch-Site':'same-origin',Origin:origin,'Content-Type':'application/json'};
  const create=await fetch(origin+'/v1/sessions/session/terminals',{method:'POST',headers:viewHeaders,body:JSON.stringify({title:'xMind Browser Terminal',rows:24,columns:80})});assert.equal(create.status,201);assert.equal((await create.json()).id,terminalId);
  const output=await fetch(origin+`/v1/terminals/${terminalId}/output?after=0`,{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(output.status,200);assert.equal((await output.json()).data,'e99baa');
  assert.equal((await fetch(origin+`/v1/terminals/${terminalId}/input`,{method:'POST',headers:viewHeaders,body:JSON.stringify({data:'npm run build\r'})})).status,200);assert.equal((await fetch(origin+`/v1/terminals/${terminalId}/resize`,{method:'POST',headers:viewHeaders,body:JSON.stringify({rows:30,columns:100})})).status,200);assert.deepEqual(await(await fetch(origin+`/v1/terminals/${terminalId}/close`,{method:'POST',headers:viewHeaders,body:'{}'})).json(),{closed:true});
  assert.equal((await fetch(origin+`/v1/terminals/${terminalId}/close/extra`,{method:'POST',headers:viewHeaders,body:'{}'})).status,404);assert.equal(observed.filter(item=>item.path.includes('/v1/terminals/')).length,4);assert.ok(observed.filter(item=>item.path.includes('/terminals/')).every(item=>item.authorization==='View '+credential&&item.origin===origin));assert.equal(observed.find(item=>item.path.endsWith('/input')).body,'{"data":"npm run build\\r"}');
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('profile-aware local browser session connects without asking the page for its server token',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
 const master='e'.repeat(64),credential='c'.repeat(64)+'.'+'d'.repeat(64),observed=[];let view;
 const peer=createServer(async(request,response)=>{for await(const _ of request){}observed.push({path:request.url,authorization:request.headers.authorization});const reply=(status,value)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(value));};if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){reply(200,{credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}if(request.url==='/v1/health'&&request.headers.authorization==='View '+credential){reply(200,{status:'ok'});return;}reply(401,{});});
 try{
  await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:master});const origin=await view.listen(),headers={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};
  const pageRequest=await fetch(origin+'/ui/session',{method:'POST',headers,body:'{}'});assert.equal(pageRequest.status,200);assert.deepEqual(await pageRequest.json(),{connected:true});assert.equal(pageRequest.headers.get('set-cookie').includes(master),false);assert.equal(observed[0].path,'/v1/view-sessions');assert.equal(observed[0].authorization,'Bearer '+master);
  const cookie=pageRequest.headers.get('set-cookie').split(';')[0],health=await fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(health.status,200);assert.equal(observed[1].authorization,'View '+credential);
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('native browser readiness waits for its local owner credential',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
 const master='7'.repeat(64),credential='8'.repeat(64)+'.'+'9'.repeat(64);let publishOwner,view;const observed=[];
 const peer=createServer(async(request,response)=>{for await(const _ of request){}observed.push(request.headers.authorization);response.writeHead(200,{'Content-Type':'application/json'});if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){response.end(JSON.stringify({credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800}));return;}if(request.url==='/v1/health'&&request.headers.authorization==='View '+credential){response.end(JSON.stringify({status:'ok'}));return;}response.statusCode=401;response.end('{}');});
 try{
  await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:()=>new Promise(resolve=>{publishOwner=resolve;})});const opening=view.listen();assert.equal(view.processId,undefined,'The webpage must not start before native owner readiness');publishOwner(master);const origin=await opening,headers={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};
  const connected=await fetch(origin+'/ui/session',{method:'POST',headers,body:'{}'});assert.equal(connected.status,200);assert.deepEqual(await connected.json(),{connected:true});assert.equal(connected.headers.get('set-cookie').includes(master),false);assert.equal(observed[0],'Bearer '+master);
  const cookie=connected.headers.get('set-cookie').split(';')[0],health=await fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(health.status,200);assert.equal(observed[1],'View '+credential);
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('local browser silently renews a stale same-machine session after the native owner restarts',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),master='f'.repeat(64),credentials=['a'.repeat(64)+'.'+'b'.repeat(64),'c'.repeat(64)+'.'+'d'.repeat(64)],observed=[];let issued=0,view;
 const peer=createServer(async(request,response)=>{for await(const _ of request){}observed.push({path:request.url,authorization:request.headers.authorization});const reply=(status,value)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(value));};if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){const credential=credentials[issued++];reply(200,{credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}if(request.url==='/v1/view-sessions/current'&&request.headers.authorization==='View '+credentials[0]){reply(401,{});return;}if(request.url==='/v1/view-sessions/current'&&request.headers.authorization==='View '+credentials[1]){reply(200,{connected:true});return;}reply(401,{});});
 try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:master});const origin=await view.listen(),headers={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};const initial=await fetch(origin+'/ui/session',{method:'POST',headers,body:'{}'});assert.equal(initial.status,200);const oldCookie=initial.headers.get('set-cookie').split(';')[0];const refreshed=await fetch(origin+'/ui/session',{method:'POST',headers:{...headers,Cookie:oldCookie},body:'{}'});assert.equal(refreshed.status,200);const freshCookie=refreshed.headers.get('set-cookie').split(';')[0];assert.notEqual(freshCookie,oldCookie);assert.equal(observed.map(value=>value.path).join(','),'/v1/view-sessions,/v1/view-sessions/current,/v1/view-sessions');assert.equal(observed.at(-1).authorization,'Bearer '+master);assert.ok(!refreshed.headers.get('set-cookie').includes(master));
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('local browser forwards saved A2A task inspection through its HttpOnly view session',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),master='synthetic-local-a2a-view-token'.padEnd(64,'x'),credential='a'.repeat(64)+'.'+'b'.repeat(64),observed=[];let view;
 const peer=createServer(async(request,response)=>{let input='';for await(const chunk of request)input+=chunk;observed.push({path:request.url,authorization:request.headers.authorization,body:input});const reply=(status,value)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(value));};if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){reply(200,{credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}if(request.url==='/v1/operations/a2a-operation/a2a/inspect'&&request.headers.authorization==='View '+credential){reply(200,{operation_id:'a2a-operation',agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_COMPLETED'}},inspected_unix_ms:Date.now(),cancel_state:'not_attempted',follow_up_sequence:0,follow_up_state:'none'});return;}if(request.url==='/v1/operations/a2a-operation/a2a/resubscribe'&&request.headers.authorization==='View '+credential){assert.deepEqual(JSON.parse(input),{});reply(200,{operation_id:'a2a-operation',agent_id:'research.peer',task_id:'remote-task',subscription_id:'subscription-1',subscription_state:'closed',events:[{statusUpdate:{taskId:'remote-task',final:true}}]});return;}if(request.url==='/v1/operations/a2a-operation/a2a/follow-up'&&request.headers.authorization==='View '+credential){assert.deepEqual(JSON.parse(input),{sequence:1,message:'synthetic user reply'});reply(200,{operation_id:'a2a-operation',agent_id:'research.peer',task_id:'remote-task',sequence:1,task:{id:'remote-task',status:{state:'working'}},follow_up_state:'acknowledged',requested_unix_ms:Date.now()});return;}if(request.url==='/v1/operations/a2a-operation/a2a/cancel'&&request.headers.authorization==='View '+credential){reply(200,{operation_id:'a2a-operation',agent_id:'research.peer',task_id:'remote-task',task:{id:'remote-task',status:{state:'TASK_STATE_CANCELED'}},cancel_state:'acknowledged',requested_unix_ms:Date.now()});return;}reply(401,{});});
 try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:master});const origin=await view.listen(),base={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};const login=await fetch(origin+'/ui/session',{method:'POST',headers:base,body:'{}'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const response=await fetch(origin+'/v1/operations/a2a-operation/a2a/inspect',{method:'POST',headers:{...base,Cookie:cookie},body:'{}'});assert.equal(response.status,200);assert.equal((await response.json()).task.status.state,'TASK_STATE_COMPLETED');const resumed=await fetch(origin+'/v1/operations/a2a-operation/a2a/resubscribe',{method:'POST',headers:{...base,Cookie:cookie},body:'{}'});assert.equal(resumed.status,200);assert.equal((await resumed.json()).events[0].statusUpdate.taskId,'remote-task');const followed=await fetch(origin+'/v1/operations/a2a-operation/a2a/follow-up',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({sequence:1,message:'synthetic user reply'})});assert.equal(followed.status,200);assert.equal((await followed.json()).follow_up_state,'acknowledged');const canceled=await fetch(origin+'/v1/operations/a2a-operation/a2a/cancel',{method:'POST',headers:{...base,Cookie:cookie},body:'{}'});assert.equal(canceled.status,200);assert.equal((await canceled.json()).cancel_state,'acknowledged');assert.equal(observed.length,5);for(const index of [1,2,3,4])assert.equal(observed[index].authorization,'View '+credential);assert.equal(observed[1].path,'/v1/operations/a2a-operation/a2a/inspect');assert.equal(observed[2].path,'/v1/operations/a2a-operation/a2a/resubscribe');assert.equal(observed[3].path,'/v1/operations/a2a-operation/a2a/follow-up');assert.equal(observed[4].path,'/v1/operations/a2a-operation/a2a/cancel');}
 finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('local browser preserves native VCS status and no-content initialization responses',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),master='vcs-view-master-token'.padEnd(64,'x'),credential='a'.repeat(64)+'.'+'b'.repeat(64);let view;
 const peer=createServer(async(request,response)=>{for await(const _ of request){}if(request.url==='/v1/view-sessions'&&request.headers.authorization==='Bearer '+master){response.writeHead(200,{'Content-Type':'application/json'});response.end(JSON.stringify({credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800}));return;}if(request.url==='/v1/vcs/init'&&request.method==='POST'&&request.headers.authorization==='View '+credential){response.writeHead(204);response.end();return;}if(request.url==='/v1/vcs/status'&&request.method==='GET'&&request.headers.authorization==='View '+credential){response.writeHead(200,{'Content-Type':'application/json'});response.end(JSON.stringify([{file:'src/main.js',additions:3,deletions:1,status:'modified'}]));return;}response.writeHead(401,{'Content-Type':'application/json'});response.end('{}');});
 try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:master});const origin=await view.listen(),base={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'},login=await fetch(origin+'/ui/session',{method:'POST',headers:base,body:'{}'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0],result=await fetch(origin+'/v1/vcs/init',{method:'POST',headers:{...base,Cookie:cookie},body:'{}'});assert.equal(result.status,204);assert.equal(await result.text(),'');const status=await fetch(origin+'/v1/vcs/status',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(status.status,200);assert.deepEqual(await status.json(),[{file:'src/main.js',additions:3,deletions:1,status:'modified'}]);}
 finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('workspace catalogue and switch stay native and rotate the HttpOnly profile credential',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
 const master='workspace-switch-master-token'.padEnd(64,'x'),first='1'.repeat(64)+'.'+'2'.repeat(64),second='3'.repeat(64)+'.'+'4'.repeat(64),third='5'.repeat(64)+'.'+'6'.repeat(64),idA='windows-local-file-v1:alpha',idB='windows-local-file-v1:beta',idC='windows-local-file-v1:gamma';let active=first,selected=idA,view,forwardedPicks=0;
 const profiles=[{workspace_id:idA,name:'Alpha',root:'D:\\Projects\\Alpha'},{workspace_id:idB,name:'Beta',root:'D:\\Projects\\Beta'}];
 const peer=createServer(async(request,response)=>{let input='';for await(const chunk of request)input+=chunk;const reply=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(data));};
  if(request.url==='/v1/view-sessions'){if(request.headers.authorization!=='Bearer '+master){reply(401,{});return;}active=first;reply(200,{credential:first,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}
  if(request.headers.authorization!=='View '+active||request.headers['x-xmind-view-origin']!==viewOrigin){reply(401,{});return;}
  if(request.url==='/v1/workspaces'&&request.method==='GET'){reply(200,{can_add:true,selected_workspace_id:selected,workspaces:profiles});return;}
  if(request.url==='/v1/workspaces/select'&&request.method==='POST'){const body=JSON.parse(input);assert.equal(Object.keys(body).length,1);if(body.workspace_id!==idB){reply(404,{});return;}selected=idB;active=second;reply(200,{credential:second,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800,workspace:{configured:true,root:profiles[1].root,workspace_id:idB,authority_id:'b'.repeat(32)}});return;}
  if(request.url==='/v1/workspaces/pick'&&request.method==='POST'){++forwardedPicks;assert.equal(request.headers.origin,undefined);assert.deepEqual(JSON.parse(input),{});reply(200,{cancelled:false,root:'D:\\Projects\\Picked'});return;}
  if(request.url==='/v1/workspaces/create'&&request.method==='POST'){assert.equal(request.headers.origin,undefined);const body=JSON.parse(input);assert.deepEqual(body,{root:'D:\\Projects\\Gamma'});selected=idC;active=third;profiles.push({workspace_id:idC,name:'Gamma',root:body.root});reply(200,{credential:third,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800,workspace:{configured:true,root:body.root,workspace_id:idC,authority_id:'c'.repeat(32)}});return;}
  if(request.url==='/v1/health'){reply(200,{status:'ok'});return;}if(request.url==='/v1/view-sessions/revoke'){reply(200,{revoked:true});return;}reply(404,{});
 });let viewOrigin;
 try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot});viewOrigin=await view.listen();
  const base={Origin:viewOrigin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'},login=await fetch(viewOrigin+'/ui/session',{method:'POST',headers:{...base,Authorization:'Bearer '+master},body:'{}'});assert.equal(login.status,200);let cookie=login.headers.get('set-cookie').split(';')[0];
  const list=await fetch(viewOrigin+'/ui/workspaces',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(list.status,200);assert.deepEqual(await list.json(),{can_add:true,selected_workspace_id:idA,workspaces:profiles});
  const picked=await fetch(viewOrigin+'/ui/workspaces/pick',{method:'POST',headers:{...base,Cookie:cookie},body:'{}'});assert.equal(picked.status,200);assert.deepEqual(await picked.json(),{cancelled:false,root:'D:\\Projects\\Picked'});assert.equal(picked.headers.get('set-cookie'),null,'Folder selection alone must not rotate or expose the native session credential');
  const forwardedBeforeInvalidPick=forwardedPicks,invalidPick=await fetch(viewOrigin+'/ui/workspaces/pick',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({root:'D:\\Projects\\Other'})});assert.equal(invalidPick.status,400);assert.equal(forwardedPicks,forwardedBeforeInvalidPick,'The local folder picker accepts no caller-supplied path');
  assert.equal((await fetch(viewOrigin+'/ui/workspaces',{headers:{Cookie:cookie,Origin:'https://untrusted.invalid','Sec-Fetch-Site':'same-origin'}})).status,403);
  const switched=await fetch(viewOrigin+'/ui/workspaces/select',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({workspace_id:idB})});assert.equal(switched.status,200);const result=await switched.json();assert.deepEqual(result,{connected:true,workspace:{configured:true,root:profiles[1].root,workspace_id:idB,authority_id:'b'.repeat(32)}});assert.ok(!JSON.stringify(result).includes(second));const replacement=switched.headers.get('set-cookie');assert.match(replacement,/(?=.*;\s*HttpOnly(?:;|$))(?=.*;\s*SameSite=Strict(?:;|$))/i);cookie=replacement.split(';')[0];
  assert.equal((await fetch(viewOrigin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,200);
  assert.equal((await fetch(viewOrigin+'/v1/health',{headers:{Cookie:login.headers.get('set-cookie').split(';')[0],'Sec-Fetch-Site':'same-origin'}})).status,401);
  assert.equal((await fetch(viewOrigin+'/ui/workspaces/select',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({workspace_id:'windows-local-file-v1:unknown'})})).status,404);
  assert.equal((await fetch(viewOrigin+'/v1/workspaces/select',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({workspace_id:idA})})).status,404,'Workspace credentials must be rotated only through the HttpOnly adapter route');
  assert.equal((await fetch(viewOrigin+'/v1/workspaces/create',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({root:'D:\\Projects\\Gamma'})})).status,404,'Workspace creation credentials must not be exposed through the generic API proxy');
  const added=await fetch(viewOrigin+'/ui/workspaces/create',{method:'POST',headers:{...base,Cookie:cookie},body:JSON.stringify({root:'D:\\Projects\\Gamma'})});assert.equal(added.status,200);const addResult=await added.json();assert.deepEqual(addResult,{connected:true,workspace:{configured:true,root:'D:\\Projects\\Gamma',workspace_id:idC,authority_id:'c'.repeat(32)}});assert.ok(!JSON.stringify(addResult).includes(third));const addedCookie=added.headers.get('set-cookie');assert.match(addedCookie,/(?=.*;\s*HttpOnly(?:;|$))(?=.*;\s*SameSite=Strict(?:;|$))/i);assert.notEqual(addedCookie.split(';')[0],cookie);assert.equal((await fetch(viewOrigin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,401);cookie=addedCookie.split(';')[0];assert.equal((await fetch(viewOrigin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})).status,200);
  assert.equal((await fetch(viewOrigin+'/ui/workspaces/create',{method:'POST',headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:JSON.stringify({root:'D:\\Projects\\Gamma'})})).status,403,'Workspace creation requires the exact same-origin request header');
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('native catalogue failures stay authoritative without invented workspace registration',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
 const master='single-workspace-master-token'.padEnd(64,'x'),credential='a'.repeat(64)+'.'+'b'.repeat(64),id='windows-local-file-v1:attached',root='D:\\Projects\\Attached',observed=[];let view;
 const peer=createServer(async(request,response)=>{observed.push(request.url);for await(const _ of request){}const reply=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(data));};
  if(request.url==='/v1/view-sessions'&&request.method==='POST'){assert.equal(request.headers.authorization,'Bearer '+master);reply(200,{credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}
  if(request.headers.authorization!=='View '+credential){reply(401,{});return;}
  if(request.url==='/v1/workspaces'){reply(401,{detail:'Workspace catalogue is unavailable on this server'});return;}
  if(request.url==='/v1/workspace'){reply(200,{configured:true,root,workspace_id:id,authority_id:'c'.repeat(32)});return;}
  reply(404,{});
 });
 try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot});const origin=await view.listen(),base={Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};
  const login=await fetch(origin+'/ui/session',{method:'POST',headers:{...base,Authorization:'Bearer '+master},body:'{}'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
  const response=await fetch(origin+'/ui/workspaces',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(response.status,401);assert.deepEqual(await response.json(),{detail:'Workspace catalogue is unavailable on this server'});assert.equal(observed.at(-1),'/v1/workspaces');assert.equal(observed.includes('/v1/workspace'),false);
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('event stream routes are read-only and exclude foreign path encodings',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs');
 for(const method of ['GET','POST'])assert.equal(allowedApiRoute('/v1/session-archives',method),true);
 for(const method of ['DELETE','PUT','PATCH','HEAD'])assert.equal(allowedApiRoute('/v1/session-archives',method),false);
 assert.equal(allowedApiRoute('/v1/sessions/session_1/messages','GET'),true,'The local browser may retrieve bounded native transcript pages');
 assert.equal(allowedApiRoute('/v1/sessions/session_1','DELETE'),true,'The local browser may delete an explicitly selected native session');for(const method of ['GET','POST','PUT','PATCH','HEAD'])assert.equal(allowedApiRoute('/v1/sessions/session_1',method),false,'Session identity routes expose only the exact delete operation');assert.equal(allowedApiRoute('/v1/sessions/session_1/extra','DELETE'),false,'Session deletion cannot be extended to child routes');
 assert.equal(allowedApiRoute('/v1/sessions/session_1/fork','POST'),true,'The browser may create a native fork at an exact saved-message boundary');for(const method of ['GET','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute('/v1/sessions/session_1/fork',method),false,'Conversation forks expose only the native POST operation');assert.equal(allowedApiRoute('/v1/sessions/session_1/fork/extra','POST'),false,'Fork requests cannot be extended to child routes');
 assert.equal(allowedApiRoute('/v1/sessions/active','GET'),true,'The local browser may inspect active native runs');for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute('/v1/sessions/active',method),false);
 const terminalId='0123456789abcdef0123456789abcdef',terminalRoutes=[['/v1/sessions/session_1/terminals','GET'],['/v1/sessions/session_1/terminals','POST'],[`/v1/terminals/${terminalId}`,'GET'],[`/v1/terminals/${terminalId}/output`,'GET'],[`/v1/terminals/${terminalId}/input`,'POST'],[`/v1/terminals/${terminalId}/resize`,'POST'],[`/v1/terminals/${terminalId}/close`,'POST']];for(const [route,method]of terminalRoutes)assert.equal(allowedApiRoute(route,method),true,`Authenticated browser terminal route ${method} ${route} is available`);for(const [route,method]of [['/v1/sessions/session_1/terminals','DELETE'],[`/v1/terminals/${terminalId}`,'POST'],[`/v1/terminals/${terminalId}/output`,'POST'],[`/v1/terminals/${terminalId}/input`,'GET'],[`/v1/terminals/${terminalId}/resize/extra`,'POST'],['/v1/terminals/0123456789abcdef/close','POST'],['/v1/terminals/0123456789abcdef0123456789abcdef/close/extra','POST']])assert.equal(allowedApiRoute(route,method),false,`Browser terminal allowlist rejects ${method} ${route}`);
 assert.equal(allowedApiRoute('/v1/workspace/membership','GET'),true,'The attachment client can read captured native workspace membership');for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute('/v1/workspace/membership',method),false,'Membership observation is read-only');assert.equal(allowedApiRoute('/v1/workspace/membership/extra','GET'),false);
 assert.equal(allowedApiRoute('/v1/workspace/commands','GET'),true,'The local browser may read the native workspace command catalogue');
 assert.equal(allowedApiRoute('/v1/workspace/commands','POST'),false,'The command catalogue is read-only');
 assert.equal(allowedApiRoute('/v1/sessions/session_1/commands','POST'),true,'The local browser may invoke a workspace prompt command through the native run service');
 assert.equal(allowedApiRoute('/v1/sessions/session_1/commands','GET'),false,'Command invocation does not expose unsupported methods');
 assert.equal(allowedApiRoute('/v1/sessions/session_1/model','GET'),true,'The local browser may read the durable provider-bound session model');assert.equal(allowedApiRoute('/v1/sessions/session_1/model','POST'),true,'The local browser may revision-update its selected model');for(const method of ['PUT','PATCH','DELETE'])assert.equal(allowedApiRoute('/v1/sessions/session_1/model',method),false);
 assert.equal(allowedApiRoute('/v1/sessions/session_1/export','GET'),true,'The local browser may export an idle native conversation');assert.equal(allowedApiRoute('/v1/sessions/session_1/export','POST'),false);assert.equal(allowedApiRoute('/v1/sessions/import','POST'),true,'The local browser may import a user-selected xMind archive');for(const method of ['GET','PUT','PATCH','DELETE'])assert.equal(allowedApiRoute('/v1/sessions/import',method),false);assert.equal(allowedApiRoute('/v1/sessions/import/extra','POST'),false);
 assert.equal(allowedApiRoute('/v1/sessions/session_1/inbox','GET'),true);assert.equal(allowedApiRoute('/v1/sessions/session_1/inbox','POST'),true);assert.equal(allowedApiRoute('/v1/sessions/session_1/inbox/item_1','DELETE'),true);assert.equal(allowedApiRoute('/v1/sessions/session_1/inbox/item_1','GET'),true);for(const method of ['PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute('/v1/sessions/session_1/inbox',method),false);assert.equal(allowedApiRoute('/v1/sessions/session_1/inbox/item_1','POST'),false);
 assert.equal(allowedApiRoute('/v1/sessions/session_1/messages/msg_7','GET'),true,'The local browser may retrieve one native transcript message');assert.equal(allowedApiRoute('/v1/sessions/session_1/messages/msg_7','POST'),false,'Single-message lookup is read-only');assert.equal(allowedApiRoute('/v1/sessions/session_1/messages/msg_7/parts','GET'),false,'Unimplemented message part routes stay closed');
 assert.equal(allowedApiRoute('/v1/sessions/session_1/permissions','GET'),true,'The local browser may inspect pending requests for the selected conversation');assert.equal(allowedApiRoute('/v1/sessions/session_1/permissions/request_1/reply','POST'),true,'The local browser may submit an exact permission reply');for(const method of ['PUT','PATCH','DELETE'])assert.equal(allowedApiRoute('/v1/sessions/session_1/permissions',method),false);assert.equal(allowedApiRoute('/v1/sessions/session_1/permissions/request_1/reply','GET'),false);assert.equal(allowedApiRoute('/v1/sessions/session_1/permissions/request_1/extra','POST'),false);
 assert.equal(allowedApiRoute('/v1/sessions/session_1/permission-grants','GET'),true,'The local browser may inspect saved grants for the selected conversation');assert.equal(allowedApiRoute('/v1/sessions/session_1/permission-grants/grant_1','DELETE'),true,'The local owner may revoke one saved grant');for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal(allowedApiRoute('/v1/sessions/session_1/permission-grants',method),false);assert.equal(allowedApiRoute('/v1/sessions/session_1/permission-grants/grant_1','POST'),false);
 assert.equal(allowedApiRoute('/v1/workspaces/select','POST'),false,'Profile switch credentials are handled only by the HttpOnly UI adapter');assert.equal(allowedApiRoute('/v1/workspaces/create','POST'),false,'Workspace creation credentials are handled only by the HttpOnly UI adapter');assert.equal(allowedApiRoute('/v1/workspaces/add','POST'),false,'The folder-attachment route is not exposed before native workspace membership exists');assert.equal(allowedApiRoute('/v1/workspaces/pick','POST'),false,'Native picker access is handled only by the same-origin UI adapter');
 const captured='/v1/connection-bindings/'+'a'.repeat(32);for(const [suffix,method] of [['/graphs','GET'],['/graph-runs/root','GET'],['/graph-runs/root/children','GET'],['/graph-runs','POST'],['/graph-runs/root/human/answer.step','POST'],['/graph-runs/root/invocations/owner/human/answer','POST'],['/graph-runs/root/resume','POST'],['/sessions/session/runs/root/history','POST'],['/sessions/session/runs/root/children/child/history','POST']]){for(const candidate of ['GET','POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute(captured+suffix,candidate),candidate===method);assert.equal(allowedApiRoute(captured+suffix+'/extra',method),false);}for(const suffix of ['/graph-runs/a%2Fb','/graph-runs/root/invocations/a%2Fb/human/answer','/sessions/session/runs/root/children/a%2Fb/history'])for(const method of ['GET','POST'])assert.equal(allowedApiRoute(captured+suffix,method),false);
 for(const [route,method]of [['/v1/connections/capabilities','GET'],['/v1/connections/authentication','POST'],['/v1/connections/authenticate','POST'],...['/v1/connections/scope-run-event-consumer-open','/v1/connections/scope-run','/v1/connections/authorized-scopes',...['open','read','observe','reset'].map(operation=>'/v1/connections/scope-run-snapshot-'+operation)].map(route=>[route,'POST'])]){assert.equal(allowedApiRoute(route,method),true);for(const other of ['GET','POST','PUT','PATCH','DELETE','HEAD'].filter(value=>value!==method))assert.equal(allowedApiRoute(route,other),false);assert.equal(allowedApiRoute(route+'/extra',method),false);}
 assert.equal(allowedApiRoute('/v1/connections','GET'),true,'The browser may inspect the authenticated local connection catalog');assert.equal(allowedApiRoute('/v1/connections','POST'),true,'The browser may save public connection metadata through the local catalog CAS');assert.equal(allowedApiRoute('/v1/connections','DELETE'),false);assert.equal(allowedApiRoute('/v1/connections/select','POST'),false,'Remote selection waits for an authenticated server binding');
 assert.equal(allowedApiRoute('/v1/workspace/files','GET'),true);assert.equal(allowedApiRoute('/v1/workspace/file','GET'),true);assert.equal(allowedApiRoute('/v1/workspace/file','POST'),false,'Workspace browsing is read-only');assert.equal(allowedApiRoute('/v1/vcs/init','POST'),true,'The local owner may initialize VCS in the opened workspace');for(const method of ['GET','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute('/v1/vcs/init',method),false);for(const route of ['/v1/vcs/status','/v1/vcs/info','/v1/vcs/branches','/v1/vcs/base','/v1/vcs/diff']){assert.equal(allowedApiRoute(route,'GET'),true);for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute(route,method),false,route+' is a read-only opened-workspace view');}
 assert.equal(allowedApiRoute('/v1/process/profiles','GET'),true,'The local browser may inspect trusted backend process-profile availability');for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute('/v1/process/profiles',method),false,'Trusted process configuration is not mutable through the browser API');
 assert.equal(allowedApiRoute('/v1/agents','GET'),true);assert.equal(allowedApiRoute('/v1/agents','POST'),false,'Named agent definitions are a read-only browser catalogue');assert.equal(allowedApiRoute('/v1/agents/reviewer.v1','GET'),true);assert.equal(allowedApiRoute('/v1/agents/reviewer.v1','POST'),false);assert.equal(allowedApiRoute('/v1/agents/../provider/profiles','GET'),false);assert.equal(allowedApiRoute('/v1/sessions/session_1/agent','GET'),true);assert.equal(allowedApiRoute('/v1/sessions/session_1/agent','POST'),true);assert.equal(allowedApiRoute('/v1/sessions/session_1/agent?x=y','POST'),false);
 assert.equal(allowedApiRoute('/v1/workspace/find','GET'),true);assert.equal(allowedApiRoute('/v1/workspace/find','POST'),false);assert.equal(allowedApiRoute('/v1/workspace/find/extra','GET'),false);assert.equal(allowedApiRoute('/v1/workspace/folders/find','GET'),true);assert.equal(allowedApiRoute('/v1/workspace/folders/find','POST'),false);
 assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/inspect','POST'),true,'Saved A2A tasks can be explicitly inspected through the local browser session');assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/resubscribe','POST'),true,'Saved A2A tasks can explicitly resume the remote event stream through the local browser session');assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/cancel','POST'),true,'Saved A2A tasks can only be cancelled through the explicit local-owner route');assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/follow-up','POST'),true,'Input-required A2A tasks can receive owner-authorized follow-up messages');for(const method of ['GET','PUT','PATCH','DELETE','HEAD']){assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/inspect',method),false);assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/resubscribe',method),false);assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/cancel',method),false);assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/follow-up',method),false);}assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/inspect/extra','POST'),false);assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/resubscribe/extra','POST'),false);assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/cancel/extra','POST'),false);assert.equal(allowedApiRoute('/v1/operations/effect-1/a2a/follow-up/extra','POST'),false);
 for(const route of ['/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/runs/root/graph-events/stream','/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/runs/root/tree-events/stream','/v1/runs/root/events/stream','/v1/runs/root/tree-events/stream','/v1/graph-runs/root/events/stream'])for(const method of ['GET','POST','HEAD','PUT','DELETE'])assert.equal(allowedApiRoute(route,method),method==='GET');
 for(const method of ['GET','POST','HEAD','PUT','DELETE'])assert.equal(allowedApiRoute('/v1/graph-runs/root/invocations/child/human/answer',method),method==='POST');for(const route of ['/v1/graph-runs/root/invocations/a%2Fb/human/answer','/v1/graph-runs/root/invocations/child/human/answer/extra'])assert.equal(allowedApiRoute(route,'POST'),false);
 for(const route of ['/v1/runs/root/events/stream/extra','/v1/graph-runs/root/tree-events/stream','/v1/runs/a%2Fb/events/stream'])assert.equal(allowedApiRoute(route,'GET'),false);
});
test('synthetic stream peer forwards bytes before completion and detaches without a cancel command',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),observed=[];
 const token='synthetic-event-stream-token-'.padEnd(64,'x'),frame='id: 8\nevent: committed\ndata: {"seq":8,"run_id":"root","kind":"fixture","data":{"text":"雪"}}\n\n';let upstream,view,detached=false;
 const peer=createServer(async(request,response)=>{observed.push({path:request.url,authorization:request.headers.authorization,cursor:request.headers['last-event-id']});if(request.url!=='/v1/runs/root/events/stream?after=7'){response.writeHead(404,{'Content-Type':'application/json'});response.end('{}');return;}assert.equal(request.headers.authorization,'Bearer '+token);assert.equal(request.headers['last-event-id'],'7');upstream=response;response.on('close',()=>detached=true);response.writeHead(200,{'Content-Type':'text/event-stream'});response.write(frame);});
 try{
  await new Promise(yes=>peer.listen(0,'127.0.0.1',yes));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot});const origin=await view.listen(),abort=new AbortController();
  const response=await fetch(origin+'/v1/runs/root/events/stream?after=7',{headers:{Authorization:'Bearer '+token,'Last-Event-ID':'7'},signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'text/event-stream');
  const reader=response.body.getReader(),decoder=new TextDecoder();let bytes='';while(!bytes.includes('\n\n')){const result=await reader.read();assert.equal(result.done,false);bytes+=decoder.decode(result.value,{stream:true});}assert.equal(bytes,frame);assert.equal(upstream.writableEnded,false,'The browser must receive the frame while the native peer remains open');abort.abort();
  const until=Date.now()+2000;while(!detached&&Date.now()<until)await new Promise(yes=>setTimeout(yes,10));assert.equal(detached,true);assert.deepEqual(observed.map(value=>value.path),['/v1/runs/root/events/stream?after=7']);
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(yes=>peer.close(yes));}
});
test('event stream completion and observer detach do not cancel the ASGI request owner',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs');
 const token='stream-close-fixture-'.padEnd(64,'x');
 const route='/v1/runs/root/events/stream?after=7';
 const frame='id: 8\nevent: committed\ndata: {"seq":8}\n\n';
 let opened=0,closed=0,view;
 const peer=createServer((request,response)=>{
  assert.equal(request.method,'GET');
  assert.equal(request.url,route);
  response.on('close',()=>closed++);
  response.writeHead(200,{'Content-Type':'text/event-stream'});
  if(++opened%2)response.end(frame);
  else response.write(frame);
 });
 try{
  await new Promise(yes=>peer.listen(0,'127.0.0.1',yes));
  view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,
    assetRoot:resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets')});
  const origin=await view.listen();
  for(let i=0;i<8;i++){
   const abort=new AbortController();
   const response=await fetch(origin+route,{headers:{Authorization:'Bearer '+token,'Last-Event-ID':'7'},
     signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});
   assert.equal(response.status,200);
   if(i%2){
    assert.equal((await response.body.getReader().read()).done,false);
    abort.abort();
   }else assert.equal(await response.text(),frame);
  }
  const deadline=Date.now()+3000;
  while(closed<8&&Date.now()<deadline)await new Promise(yes=>setTimeout(yes,10));
  assert.equal(closed,8);
  assert.equal(opened,8);
  const response=await fetch(origin+'/ui/',{signal:AbortSignal.timeout(3000)});
  assert.equal(response.status,200);
  await response.arrayBuffer();
  assert.equal(view.asgiFailure,false,'stream teardown raised an ASGI exception');
 }finally{
  if(view)await view.close();
  peer.closeAllConnections();
  await new Promise(yes=>peer.close(yes));
 }
});
test('local browser allows only authenticated POST reconciliation for saved process operations',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs'),path='/v1/operations/process-1/reconcile';
 assert.equal(allowedApiRoute(path,'POST'),true);for(const method of ['GET','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute(path,method),false);
 for(const invalid of ['/v1/operations/process-1/reconcile/extra','/v1/operations/a%2Fb/reconcile','/v1/operations/process-1/decision/reconcile'])assert.equal(allowedApiRoute(invalid,'POST'),false);
});
test('local browser exposes only POST for an exact saved-file restore route',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs'),path='/v1/operations/saved-edit/restore';assert.equal(allowedApiRoute(path,'POST'),true);for(const method of ['GET','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute(path,method),false);
 for(const invalid of ['/v1/operations/saved-edit/restore/extra','/v1/operations/a%2Fb/restore','/v1/operations/saved-edit/decision/restore'])assert.equal(allowedApiRoute(invalid,'POST'),false);
});
test('browser forwards revision-bound permission-grant DELETE bodies and blocks cross-origin revocation',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets'),master='permission-grant-proxy-master'.padEnd(64,'x'),credential='a'.repeat(64)+'.'+'b'.repeat(64);let view,viewOrigin,revocations=0;
 const peer=createServer(async(request,response)=>{let input='';for await(const chunk of request)input+=chunk;const reply=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(data));};
  if(request.url==='/v1/view-sessions'){assert.equal(request.headers.authorization,'Bearer '+master);reply(200,{credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800});return;}
  if(request.url==='/v1/sessions/session-a/permission-grants/grant_a'){assert.equal(request.method,'DELETE');assert.equal(request.headers.authorization,'View '+credential);assert.equal(request.headers['x-xmind-view-origin'],viewOrigin);assert.deepEqual(JSON.parse(input),{expected_revision:7});revocations++;reply(200,{session_id:'session-a',revision:8,grants:[]});return;}
  reply(404,{detail:'Unexpected fixture route'});
 });
 try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:master});viewOrigin=await view.listen();const base={Origin:viewOrigin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'},login=await fetch(viewOrigin+'/ui/session',{method:'POST',headers:base,body:'{}'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
  const foreign=await fetch(viewOrigin+'/v1/sessions/session-a/permission-grants/grant_a',{method:'DELETE',headers:{Cookie:cookie,Origin:'http://foreign.example','Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:'{"expected_revision":7}'});assert.equal(foreign.status,403);assert.equal(revocations,0);
  const result=await fetch(viewOrigin+'/v1/sessions/session-a/permission-grants/grant_a',{method:'DELETE',headers:{Cookie:cookie,Origin:viewOrigin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:'{"expected_revision":7}'});assert.equal(result.status,200);assert.deepEqual(await result.json(),{session_id:'session-a',revision:8,grants:[]});assert.equal(revocations,1);
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});
test('captured connection proxy routes are explicit about handle shape and HTTP method',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32);
 for(const [path,method]of [['/v1/connection-bindings','POST'],[base,'DELETE'],[base+'/identity','GET'],[base+'/sessions','POST'],[base+'/sessions/session','GET'],[base+'/runs','POST'],[base+'/runs/run','GET'],[base+'/runs/run/cancel','POST'],[base+'/events','POST']])assert.equal(allowedApiRoute(path,method),true,path+' '+method);
 for(const [path,method]of [['/v1/connection-bindings','GET'],[base,'POST'],[base+'/identity','POST'],[base+'/events','GET'],[base+'/sessions/session','DELETE'],[base+'/owner','GET'],['/v1/connection-bindings/not-a-handle/identity','GET']])assert.equal(allowedApiRoute(path,method),false,path+' '+method);
});

test('captured operation proxy routes restrict methods and scope shape',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/runs/run/operations';
 for(const path of [base,base+'/operation']){assert.equal(allowedApiRoute(path,'GET'),true);assert.equal(allowedApiRoute(path,'POST'),false);assert.equal(allowedApiRoute(path,'DELETE'),false);}
 assert.equal(allowedApiRoute(base+'/operation/decision','POST'),true);assert.equal(allowedApiRoute(base+'/operation/decision','GET'),false);assert.equal(allowedApiRoute(base+'/operation/actor','POST'),false);
});

test('captured history proxy permits only scoped message POST',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs');const path='/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/messages';assert.equal(allowedApiRoute(path,'POST'),true);for(const method of ['GET','DELETE','PUT'])assert.equal(allowedApiRoute(path,method),false);assert.equal(allowedApiRoute(path+'/foreign','POST'),false);
});

test('captured provider proxy permits metadata GET and explicit selection POST only',async()=>{
 const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32)+'/providers';for(const [path,method]of [[base,'GET'],...[ 'select','save','models','import'].map(action=>[base+'/'+action,'POST'])]){for(const candidate of ['GET','POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute(path,candidate),candidate===method);assert.equal(allowedApiRoute(path+'/extra',method),false);}assert.equal(allowedApiRoute('/v1/connection-bindings/invalid/providers','GET'),false);
});

test('captured permission catalog gateway restricts scope and methods',async()=>{const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session';for(const [suffix,method]of [['/permissions','GET'],['/permission-grants','GET'],['/permission-grants/grant_fixture','DELETE']]){for(const candidate of ['GET','POST','DELETE','PUT','PATCH','HEAD'])assert.equal(allowedApiRoute(base+suffix,candidate),candidate===method);assert.equal(allowedApiRoute(base+suffix+'/extra',method),false);}assert.equal(allowedApiRoute(base+'/permission-grants/a%2Fb','DELETE'),false);});

test('captured permission reply gateway permits only exact POST decisions',async()=>{const {allowedApiRoute}=await import('./native-host.mjs');const path='/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/permissions/request/reply';for(const method of ['GET','POST','PUT','PATCH','DELETE','HEAD'])assert.equal(allowedApiRoute(path,method),method==='POST');assert.equal(allowedApiRoute(path+'/extra','POST'),false);});

test('captured named-agent gateway limits definitions and session selection to exact methods',async()=>{const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32);for(const suffix of ['/agents','/agents/reader.v1'])for(const method of ['GET','POST','PUT','DELETE','HEAD'])assert.equal(allowedApiRoute(base+suffix,method),method==='GET');for(const method of ['GET','POST','PUT','DELETE','HEAD'])assert.equal(allowedApiRoute(base+'/sessions/session/agent',method),['GET','POST'].includes(method));for(const suffix of ['/agents/reader/extra','/agents/a%2Fb','/sessions/session/agent/extra'])assert.equal(allowedApiRoute(base+suffix,'GET'),false);});

test('captured context and skills gateway permits only exact service methods',async()=>{const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32);for(const [suffix,methods]of [['/skills',['GET']],['/sessions/session/skills',['GET','POST']],['/sessions/session/context',['GET']],['/sessions/session/context/requests/request',['GET']],['/sessions/session/context/compact',['POST']]]){for(const method of ['GET','POST','PUT','DELETE','HEAD'])assert.equal(allowedApiRoute(base+suffix,method),methods.includes(method));assert.equal(allowedApiRoute(base+suffix+'/extra','GET'),false);}assert.equal(allowedApiRoute(base+'/sessions/session/context/requests/a%2Fb','GET'),false);});

test('captured inbox gateway limits queue and cancellation to exact methods',async()=>{const {allowedApiRoute}=await import('./native-host.mjs');const base='/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/inbox';for(const method of ['GET','POST','PUT','DELETE','HEAD']){assert.equal(allowedApiRoute(base,method),['GET','POST'].includes(method));assert.equal(allowedApiRoute(base+'/input',method),['GET','DELETE'].includes(method));assert.equal(allowedApiRoute(base+'/input/extra',method),false);}assert.equal(allowedApiRoute(base+'/a%2Fb','DELETE'),false);});

test('captured context gateway forwards only one validated model query',async()=>{const {createNativeBrowserFixture}=await import('./native-host.mjs');const observed=[],peer=createServer((request,response)=>{observed.push(request.url);response.writeHead(200,{'Content-Type':'application/json'});response.end('{}');});let view;try{await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot:resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets')});const origin=await view.listen(0),path='/v1/connection-bindings/'+'a'.repeat(32)+'/sessions/session/context',headers={Authorization:'Bearer '+'x'.repeat(64)};assert.equal((await fetch(origin+path+'?model_id=fixed-model',{headers})).status,200);assert.equal((await fetch(origin+path+'/requests/request?model_id=fixed-model',{headers})).status,200);for(const query of ['?unexpected=x','?model_id=a&model_id=b','?model_id=','?model_id=a%20b'])assert.equal((await fetch(origin+path+query,{headers})).status,400);assert.equal(observed.length,2);assert.equal(observed[0],path+'?model_id=fixed-model');}finally{if(view)await view.close();await new Promise(resolve=>peer.close(resolve));}});

test('finite browser JSON responses declare exact UTF-8 framing across success and refusal',async()=>{
 const {createNativeBrowserFixture}=await import('./native-host.mjs'),assetRoot=resolve(process.env.XMIND_BROWSER_TEST_ASSETS||'.agentflow/browser-assets');
 const master='f'.repeat(64),credential='a'.repeat(64)+'.'+'b'.repeat(64),value={message:'雪 🌍',items:[1,2,3]},wire=Buffer.from(JSON.stringify(value));let view,empty=false;
 const peer=createServer(async(request,response)=>{for await(const chunk of request){}response.setHeader('Content-Type','application/json');if(request.url==='/v1/view-sessions'){response.end(JSON.stringify({credential,expires_unix_ms:Date.now()+28800000,max_age_seconds:28800}));return;}if(request.url==='/v1/health'){if(empty){response.end();return;}response.write(wire.subarray(0,13));response.end(wire.subarray(13));return;}response.writeHead(404);response.end('{}');});
 try{
  await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));view=await createNativeBrowserFixture({backend:'http://127.0.0.1:'+peer.address().port,assetRoot,localAccessToken:master});const origin=await view.listen();
  const login=await fetch(origin+'/ui/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'}),cookie=login.headers.get('set-cookie').split(';')[0];
  const verify=async(response,expected)=>{const bytes=Buffer.from(await response.arrayBuffer());assert.equal(Number(response.headers.get('content-length')),bytes.length);assert.equal(response.headers.get('transfer-encoding'),null);assert.deepEqual(JSON.parse(bytes.toString('utf8')),expected);};
  await verify(login,{connected:true});
  for(let i=0;i<3;i++)await verify(await fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}}),value);
  empty=true;const incomplete=await fetch(origin+'/v1/health',{headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}});assert.equal(incomplete.status,502);await verify(incomplete,{detail:'Native request unavailable; no replay was attempted'});
  const refused=await fetch(origin+'/not-an-api');assert.equal(refused.status,404);await verify(refused,{detail:'View route not found'});
 }finally{if(view)await view.close();peer.closeAllConnections();await new Promise(resolve=>peer.close(resolve));}
});



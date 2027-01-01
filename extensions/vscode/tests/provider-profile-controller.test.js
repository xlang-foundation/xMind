'use strict';
// Host-controller fixtures only; actual native API/persistence has independent
// contracts. These tests never install credentials into the product preview.
const test=require('node:test'),assert=require('node:assert/strict');
const {ProviderProfileController}=require(process.env.XMIND_TEST_RENDERER_ROOT?
 require('node:path').resolve(process.env.XMIND_TEST_RENDERER_ROOT,'client.js'):'../client');
const registry=()=>({revision:4,active:'openai',profiles:[{id:'openai',route_id:'openai.responses',provider:'openai',model:'fixture-openai',revision:4}],routes:[{id:'openai.responses',provider:'openai',wire:'responses',discovery:true},{id:'openai.chat',provider:'openai',wire:'chat-completions',discovery:true},{id:'anthropic.messages',provider:'anthropic',wire:'anthropic-messages',discovery:true}]});

test('same-session run adoption retains only current active saved model discovery',async()=>{
 for(const mode of ['saved','other-session','draft','revision','discard']){
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const state=registry(),posted=[];
  const owner=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:()=>gate},m=>posted.push(m));
  try{
   await owner.refresh();
   const pending=owner.discover(mode==='draft'?'unsaved':undefined);
   if(mode==='revision')state.revision++;
   if(mode==='discard')owner.discardDiscovery();
   owner.invalidate({sameSession:mode!=='other-session'});
   release({models:[{id:'alternate'}]});
   await pending;
   assert.equal(posted.some(m=>m.type==='model-list'&&m.models.some(item=>item.id==='alternate')),mode==='saved',mode);
   assert.equal(owner.draft?.key,undefined);
  }finally{owner.dispose();}
 }
});
test('new workspace with imported keys asks for a saved provider without discovery, activation or another key',async()=>{
 const state={...registry(),active:'',profiles:[{...registry().profiles[0],model:''},{id:'claude',route_id:'anthropic.messages',provider:'anthropic',model:'',revision:1}]},posted=[],calls=[];
 const controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async()=>{calls.push('discover');},selectProviderProfile:async()=>{calls.push('select');},saveProviderProfile:async()=>{calls.push('save');}},value=>posted.push(value));
 try{assert.equal(await controller.discover(),true);assert.deepEqual(calls,[]);assert.equal(controller.state.active,'');assert.equal(controller.draft,undefined);assert.equal(controller.savedCatalogue,undefined);assert.match(posted.findLast(value=>value.type==='status').text,/Choose a saved provider below/);assert.match(posted.findLast(value=>value.type==='settings-state').text,/saved key will be used/);assert.equal(posted.findLast(value=>value.type==='settings-state').busy,false);assert.deepEqual(posted.findLast(value=>value.type==='model-list').models,[]);
  await assert.rejects(controller.discover(undefined,'','anthropic.messages'),/Enter a key for the new provider profile/);assert.deepEqual(calls,[]);
 }finally{controller.dispose();}
});

for(const revision of [0,4])test(`empty workspace provider view at owner revision ${revision} gives setup guidance without discovery or an implicit enrollment`,async()=>{
 const state={revision,active:'',profiles:[],routes:registry().routes},posted=[],calls=[];
 const controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async()=>calls.push('discover'),saveProviderProfile:async()=>calls.push('save')},value=>posted.push(value));
 try{assert.equal(await controller.discover(),true);assert.deepEqual(calls,[]);assert.match(posted.findLast(value=>value.type==='settings-state').text,/Open Settings to add a provider/);assert.ok(!posted.some(value=>/failed|Enter a key/.test(value.text||'')));assert.equal(controller.draft,undefined);
  await assert.rejects(controller.discover(undefined,'','openai.responses'),/Enter a key for the new provider profile/);assert.deepEqual(calls,[]);
 }finally{controller.dispose();}
});

test('new discovery prefers an available CantorServe chat route without replacing a saved or explicit route',async()=>{
 for(const route of ['cantorserve.chat','openai.compatible']){
  const state=registry(),calls=[];
  state.routes.unshift({id:'disabled.chat',provider:'cantorserve',wire:'chat-completions',discovery:false});
  state.routes.push({id:route,provider:'cantorserve',wire:'chat-completions',discovery:true});
  const controller=new ProviderProfileController({providerProfiles:async()=>state,
    discoverProfileModels:async(id,route,key)=>{calls.push([route,key!==undefined]);return {models:[{id:'fixture'}]};}},()=>{});
  try{
   await controller.discover();
   await controller.discover('synthetic-new-key','');
   await controller.discover('synthetic-other-key','','anthropic.messages');
   assert.deepEqual(calls,[['openai.responses',false],[route,true],['anthropic.messages',true]]);
   assert.equal(controller.state.active,'openai');
   assert.equal(controller.state.profiles[0].model,'fixture-openai');
  }finally{controller.dispose();}
 }
});

test('an unconfigured backend omits provider admission until a profile is selected',async()=>{
 const state={revision:0,active:'',profiles:[],routes:registry().routes},controller=new ProviderProfileController({providerProfiles:async()=>state},()=>{});
 try{await controller.refresh();assert.equal(await controller.admission(),undefined);}finally{controller.dispose();}
});

test('saved-provider guidance cannot publish after its workspace attachment is retired',async()=>{
 let current=true;const posted=[],state={...registry(),active:''};
 const controller=new ProviderProfileController({providerProfiles:async()=>state},value=>posted.push(value),()=>current);
 try{await controller.refresh();const count=posted.length;current=false;assert.equal(await controller.discover(),true);assert.equal(posted.length,count);assert.equal(controller.state.active,'');}finally{controller.dispose();}
});

test('saved key-only provider selection is a native CAS followed by discovery, with model enrollment only on explicit selection',async()=>{
 let state=registry();state={...state,profiles:[...state.profiles,{id:'claude-key-only',route_id:'anthropic.messages',provider:'anthropic',model:'',revision:1}]};const calls=[],posted=[];
 const controller=new ProviderProfileController({providerProfiles:async()=>state,selectProviderProfile:async(...args)=>{calls.push(['select',...args]);state={...state,revision:5,active:args[0]};return state;},discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models:[{id:'fixture-claude'}]};},saveProviderProfile:async(...args)=>{calls.push(['save',...args]);state={...state,revision:6,profiles:state.profiles.map(value=>value.id===args[0]?{...value,model:args[2],revision:2}:value)};return state;}},value=>posted.push(value));
 try{await controller.refresh();await controller.select('claude-key-only');assert.deepEqual(calls,[['select','claude-key-only',4]]);assert.equal(state.profiles[1].model,'');await controller.discover();assert.deepEqual(calls[1],['discover','claude-key-only','anthropic.messages',undefined,5]);assert.equal(calls.length,2);assert.equal(Object.hasOwn(controller.savedCatalogue,'key'),false);assert.match(posted.findLast(value=>value.type==='settings-state').text,/Fetched 1 anthropic models using this profile's saved key/);assert.match(posted.findLast(value=>value.type==='status').text,/key stays in local xMind/);controller.invalidate();await controller.save('fixture-claude');assert.deepEqual(calls[2],['save','claude-key-only','anthropic.messages','fixture-claude',undefined,5,true]);assert.equal(state.profiles[0].model,'fixture-openai');assert.equal(posted.findLast(value=>value.type==='provider-wire').wire,'anthropic-messages');}finally{controller.dispose();}
});

test('conflicting provider selection reads fresh metadata once without replaying the native selection',async()=>{
 let state=registry(),calls=0;const posted=[],controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async()=>({models:[{id:'discovered-only'}]}),selectProviderProfile:async()=>{calls++;state={...state,revision:5,active:''};throw Object.assign(new Error('Provider revision conflict'),{status:409});}},value=>posted.push(value));
 try{await controller.discover();await assert.rejects(controller.select('openai'),error=>error.status===409);assert.equal(calls,1);assert.equal(controller.savedCatalogue,undefined);assert.equal(controller.state.revision,5);assert.equal(posted.findLast(value=>value.type==='provider-profiles').active,'');}finally{controller.dispose();}
});

test('selection conflict refreshes host capabilities only when the active binding changes',async()=>{
 for(const change of ['active','profile','route','inactive','busy']){
  let state=registry(),selections=0,refreshes=0;
  const conflict=Object.assign(new Error('Selection conflict'),{status:409});
  const controller=new ProviderProfileController({providerProfiles:async()=>state,selectProviderProfile:async()=>{
   selections++;
   if(change==='active')state={...state,revision:5,active:''};
   if(change==='profile')state={...state,revision:5,profiles:[{...state.profiles[0],revision:5,model:'another-model'}]};
   if(change==='route')state={...state,revision:5,routes:state.routes.map(route=>route.id==='openai.responses'?{...route,discovery:false}:route)};
   if(change==='inactive')state={...state,revision:5};
   throw conflict;
  }},()=>{});
  try{await controller.refresh();await assert.rejects(controller.selectAndRefresh('openai',async()=>{refreshes++;}),error=>error===conflict);assert.equal(selections,1);assert.equal(refreshes,['active','profile','route'].includes(change)?1:0,change);}
  finally{controller.dispose();}
 }
});

test('retired provider selection cannot refresh capabilities for a replacement view',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),controller=new ProviderProfileController({providerProfiles:async()=>registry(),selectProviderProfile:()=>pending},()=>{});let refreshes=0;
 try{await controller.refresh();const selection=controller.selectAndRefresh('openai',async()=>{refreshes++;});controller.dispose();release(registry());await selection;assert.equal(refreshes,0);}
 finally{controller.dispose();release(registry());}
});

test('a saved account offers session choices without writing the provider default',async()=>{
 const state=registry(),controller=new ProviderProfileController({providerProfiles:async()=>state,
   discoverProfileModels:async()=>({models:[{id:'alternate'}]})},()=>{});
 try{
  await controller.discover();
  assert.equal(controller.sessionChoice('alternate'),true);
  assert.throws(()=>controller.sessionChoice('unlisted'),/returned model/);
  controller.invalidate();
  assert.equal(controller.sessionChoice('alternate'),true);
  assert.equal(state.profiles[0].model,'fixture-openai');
 }finally{controller.dispose();}
});

test('saved-credential discovery survives close and conversation discard, with exact native CAS and no retained key',async()=>{
 let state=registry();const posted=[],calls=[],models=Array.from({length:135},(_,n)=>({id:'fixture-model-'+n}));
 const client={baseUrl:'http://127.0.0.1:8765',providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models};},saveProviderProfile:async(...args)=>{calls.push(['save',...args]);state={...state,revision:state.revision+1,profiles:[{...state.profiles[0],model:args[2],revision:state.profiles[0].revision+1}]};return state;}};
 const controller=new ProviderProfileController(client,value=>posted.push(value));
 try{await controller.discover();assert.equal(controller.savedCatalogue.ids.length,135);assert.equal(Object.hasOwn(controller.savedCatalogue,'key'),false);assert.match(posted.findLast(value=>value.type==='status').text,/Fetched 135 openai models using this profile's saved key\. The key stays in local xMind\./);controller.invalidate();assert.equal(controller.draft,undefined);assert.equal(posted.at(-1).models.length,135);
  await controller.refresh();controller.invalidate();await controller.save('fixture-model-134');assert.deepEqual(calls,[['discover','openai','openai.responses',undefined,4],['save','openai','openai.responses','fixture-model-134',undefined,4,true]]);assert.equal(posted.findLast(value=>value.type==='model-list').models.length,135);
  controller.invalidate();await controller.save('fixture-model-133');assert.equal(calls.length,3);assert.equal(calls[2][5],5);assert.equal(controller.state.revision,6);assert.equal(controller.savedCatalogue.profile_revision,6);assert.equal(Object.hasOwn(controller.savedCatalogue,'key'),false);
 }finally{controller.dispose();}assert.equal(controller.savedCatalogue,undefined);
});

test('an unavailable local key does not trigger a second discovery or revision refresh',async()=>{
 const posted=[];let reads=0,calls=0;
 const error=require('../client').BackendClient.responseError(409,{code:'provider_key_unavailable',detail:'Restore access to the saved key.'});
 const controller=new ProviderProfileController({
  providerProfiles:async()=>{reads++;return registry();},
  discoverProfileModels:async()=>{calls++;throw error;}
 },value=>posted.push(value));
 try{
  await assert.rejects(controller.discover(),{code:'provider_key_unavailable'});
  assert.equal(await controller.reconcileAdmission({provider_profile_id:'openai',expected_provider_revision:4},error),false);
  assert.equal(reads,1);assert.equal(calls,1);
  assert.equal(posted.findLast(value=>value.type==='status').text,error.message);
  assert.equal(posted.findLast(value=>value.type==='settings-state').busy,false);
 }finally{controller.dispose();}
});

test('saved-key discovery refreshes one stale profile revision and retries without changing identity',async()=>{
 let state=registry();const posted=[],calls=[];
 const controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(args);if(calls.length===1){state={...state,revision:5,profiles:[{...state.profiles[0],revision:5}]};throw Object.assign(new Error('Provider profile discovery revision changed'),{status:409});}return {models:[{id:'fresh-model'}]};}},value=>posted.push(value));
 try{await controller.discover();assert.deepEqual(calls,[['openai','openai.responses',undefined,4],['openai','openai.responses',undefined,5]]);assert.deepEqual(controller.savedCatalogue.ids,['fresh-model']);assert.equal(Object.hasOwn(controller.savedCatalogue,'key'),false);assert.match(posted.findLast(value=>value.type==='settings-state').text,/Fetched 1 openai models using this profile's saved key/);}
 finally{controller.dispose();}
});

test('saved-profile first-use discovery retries transient native/provider failures with bounded backoff',async()=>{
 const posted=[],calls=[];let transientFailures=2;
 const controller=new ProviderProfileController({providerProfiles:async()=>registry(),discoverProfileModels:async(...args)=>{calls.push(args);if(transientFailures-- > 0)throw Object.assign(new Error('Provider temporarily unavailable'),{status:503});return {models:[{id:'recovered-model'}]};}},value=>posted.push(value));
 try{await controller.discover();assert.equal(calls.length,3);assert.deepEqual(controller.savedCatalogue.ids,['recovered-model']);assert.ok(posted.some(value=>value.type==='status'&&/Fetched 1 openai models/.test(value.text)));}
 finally{controller.dispose();}
 const rejected=[],permanent=new ProviderProfileController({providerProfiles:async()=>registry(),discoverProfileModels:async()=>{throw Object.assign(new Error('Provider rejected the saved credential'),{status:401});}},value=>rejected.push(value));
 try{await assert.rejects(permanent.discover(),/rejected the saved credential/);assert.match(rejected.findLast(value=>value.type==='status').text,/Model discovery failed: Provider rejected the saved credential.*Open Settings to retry/);}
 finally{permanent.dispose();}
});

test('saved-key discovery does not retry after the selected profile identity changes',async()=>{
 let state=registry();const calls=[],controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(args);state={...state,revision:5,active:''};throw Object.assign(new Error('Provider profile discovery revision changed'),{status:409});}},()=>{});
 try{await assert.rejects(controller.discover(),/Review the selected profile/);assert.equal(calls.length,1);assert.equal(controller.state.active,'');assert.equal(controller.savedCatalogue,undefined);}
 finally{controller.dispose();}
});

test('external profile, registry, route or backend identity changes retire saved catalogue without a model write',async()=>{
 for(const change of [s=>({...s,revision:5}),s=>({...s,active:''}),s=>({...s,profiles:[{...s.profiles[0],revision:5}]}),s=>({...s,profiles:[{...s.profiles[0],route_id:'openai.chat'}]}),s=>({...s,routes:s.routes.map(r=>r.id==='openai.responses'?{...r,wire:'chat-completions'}:r)})]){
  let state=registry(),writes=0;const controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async()=>({models:[{id:'discovered-only'}]}),saveProviderProfile:async()=>{writes++;}},()=>{});
  try{await controller.discover();controller.invalidate();state=change(state);await assert.rejects(controller.save('discovered-only'),/settings changed/);assert.equal(writes,0);assert.equal(controller.savedCatalogue,undefined);assert.equal(controller.draft,undefined);}finally{controller.dispose();}
 }
 let writes=0;const first={baseUrl:'http://127.0.0.1:8765',providerProfiles:async()=>registry(),discoverProfileModels:async()=>({models:[{id:'discovered-only'}]}),saveProviderProfile:async()=>{writes++;}},controller=new ProviderProfileController(first,()=>{});
 try{await controller.discover();controller.client={...first};await controller.refresh();assert.equal(controller.savedCatalogue,undefined);assert.equal(await controller.save('discovered-only'),false);assert.equal(writes,0);}finally{controller.dispose();}
});

test('unsaved keys never enter retained catalogue and discard or expiry removes their selection authority',async()=>{
 const posted=[],writes=[],controller=new ProviderProfileController({providerProfiles:async()=>registry(),discoverProfileModels:async()=>({models:[{id:'draft-only'}]}),saveProviderProfile:async(...args)=>writes.push(args)},value=>posted.push(value));
 const originalTimer=global.setTimeout;let expire;global.setTimeout=callback=>{expire=callback;return undefined;};
 try{await controller.discover('synthetic-unsaved-only','','anthropic.messages');assert.equal(controller.savedCatalogue,undefined);const draft=controller.draft;controller.invalidate();assert.equal(draft.key,undefined);assert.equal(await controller.save('draft-only'),false);
  await controller.discover('synthetic-expiring-only','','anthropic.messages');expire();assert.equal(controller.draft,undefined);assert.equal(controller.savedCatalogue,undefined);assert.equal(await controller.save('draft-only'),false);assert.equal(writes.length,0);assert.ok(!JSON.stringify(posted).includes('synthetic-unsaved-only'));assert.ok(!JSON.stringify(posted).includes('synthetic-expiring-only'));
 }finally{global.setTimeout=originalTimer;controller.dispose();}
});

test('older metadata reads cannot erase the newer saved-profile observation or republish its catalogue',async()=>{
 let state=registry(),resolve,hold=false;const controller=new ProviderProfileController({providerProfiles:()=>hold?new Promise(yes=>resolve=yes):Promise.resolve(state),discoverProfileModels:async()=>({models:[{id:'discovered-only'}]})},()=>{});
 try{await controller.discover();hold=true;const old=controller.refresh();hold=false;state={...state,revision:5};await controller.refresh();resolve(registry());await old;assert.equal(controller.state.revision,5);assert.equal(controller.savedCatalogue,undefined);}finally{controller.dispose();}
});
test('admission reconciliation refreshes changed metadata and discards pending keys without replay',async()=>{
 let state=registry(),reads=0;const posted=[],controller=new ProviderProfileController({providerProfiles:async()=>{reads++;return state;}},value=>posted.push(value));
 try{await controller.refresh();const binding=await controller.admission();controller.draft={key:'synthetic-pending-key'};state={...state,revision:5};
 assert.equal(await controller.reconcileAdmission(binding,{status:409}),true);assert.equal(controller.draft,undefined);assert.deepEqual(await controller.admission(),{provider_profile_id:'openai',expected_provider_revision:5});assert.equal(reads,2);assert.ok(!JSON.stringify(posted).includes('synthetic-pending-key'));
 assert.equal(await controller.reconcileAdmission(await controller.admission(),{status:409}),false);assert.equal(await controller.reconcileAdmission(binding,{status:503}),false);assert.equal(reads,3);}finally{controller.dispose();}
});
test('retired admission reconciliation cannot publish a late metadata response',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),posted=[],controller=new ProviderProfileController({providerProfiles:()=>pending},value=>posted.push(value));
 const request=controller.reconcileAdmission({provider_profile_id:'openai',expected_provider_revision:4},{status:409});controller.dispose();release({...registry(),revision:5});assert.equal(await request,false);assert.deepEqual(posted,[]);
});
test('admission uses the profile snapshot already shown in this view and does not refresh past an external change',async()=>{
 let reads=0;const controller=new ProviderProfileController({providerProfiles:async()=>{reads++;return registry();}},()=>{});
 try{await controller.refresh();const binding=await controller.admission();assert.deepEqual(binding,{provider_profile_id:'openai',expected_provider_revision:4});assert.equal(reads,1);controller.invalidate();assert.deepEqual(await controller.admission(),binding);assert.equal(reads,1);}finally{controller.dispose();}
});
test('profile setup discovers privately, rejects forged models and enrolls only on footer selection',async()=>{
 const posted=[],calls=[],state=registry(),key='synthetic-profile-controller-key';
 const controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(['discover',...args]);return {models:[{id:'fixture-claude'}]};},saveProviderProfile:async(...args)=>{calls.push(['save',...args]);return {...state,revision:5,active:args[0],profiles:[...state.profiles,{id:args[0],route_id:args[1],provider:'anthropic',model:args[2],revision:1}]};}},value=>posted.push(value));
 try{await controller.discover(key,'','anthropic.messages');assert.equal(calls.length,1);assert.ok(!JSON.stringify(posted).includes(key));await assert.rejects(controller.save('forged-model'));assert.equal(calls.length,1);await controller.save('fixture-claude');assert.equal(calls[1][2],'anthropic.messages');assert.equal(calls[1][4],key);assert.equal(calls[1][5],4);assert.equal(calls[1][6],true);assert.equal(controller.draft.key,undefined);assert.equal(controller.state.profiles[0].model,'fixture-openai');assert.equal(posted.findLast(value=>value.type==='provider-wire').wire,'anthropic-messages');}finally{controller.dispose();}
});
test('saved-key discovery stays on its owned route while native save can rebind within the family',async()=>{
 const calls=[],state=registry(),controller=new ProviderProfileController({providerProfiles:async()=>state,discoverProfileModels:async(...args)=>{calls.push(args);return {models:[{id:'fixture-chat'}]};},saveProviderProfile:async(...args)=>{calls.push(args);return {...state,revision:5,profiles:[{...state.profiles[0],route_id:args[1],model:args[2],revision:5}]};}},()=>{});
 try{await controller.discover(undefined,'openai','openai.chat');assert.deepEqual(calls[0],['openai','openai.responses',undefined,4]);await controller.save('fixture-chat');assert.equal(calls[1][1],'openai.chat');assert.equal(calls[1][3],undefined);assert.equal(controller.savedCatalogue,undefined);assert.equal(controller.draft,undefined);await assert.rejects(controller.discover(undefined,'openai','anthropic.messages'));assert.equal(calls.length,2);}finally{controller.dispose();}
});
test('disposing or changing backend cannot publish late discovery or send a pending key in enrollment',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),posted=[];let writes=0,current=true;
 const controller=new ProviderProfileController({providerProfiles:async()=>registry(),discoverProfileModels:()=>pending,saveProviderProfile:async()=>{writes++;}},value=>posted.push(value),()=>current);
 const discovery=controller.discover('synthetic-pending-key','','anthropic.messages');await new Promise(resolve=>setImmediate(resolve));const count=posted.length;current=false;release({models:[{id:'fixture-claude'}]});await discovery;assert.equal(posted.length,count);assert.equal(controller.draft,undefined);assert.equal(writes,0);controller.dispose();
});

test('a discarded discovery cannot replace a newer catalogue or retry a late failure',async()=>{
 for(const failure of [false,true]){
  const posted=[];let finish,calls=0;
  const first=new Promise((resolve,reject)=>{finish=()=>failure?reject(Object.assign(Error('late'),{status:503})):resolve({models:[{id:'old'}]});});
  const controller=new ProviderProfileController({providerProfiles:async()=>registry(),discoverProfileModels:async()=>++calls===1?first:{models:[{id:'current'}]}},m=>posted.push(m));
  try{
   await controller.refresh();
   const lookup=controller.discover(undefined,'openai','openai.responses');
   controller.discardDiscovery();
   await lookup;await controller.discover(undefined,'openai','openai.responses');
   const count=posted.length;finish();await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(controller.choice().ids,['current']);assert.equal(calls,2);assert.equal(posted.length,count);
  }finally{finish();controller.dispose();}
 }
});

test('startup and manual discovery share one saved-profile lookup until discard',async()=>{
 const waits=[],posted=[];
 const controller=new ProviderProfileController({providerProfiles:async()=>registry(),
   discoverProfileModels:()=>{const wait=Promise.withResolvers();waits.push(wait);return wait.promise;}
 },value=>posted.push(value));
 try{
  await controller.refresh();
  const startup=controller.discover();
  const manual=controller.discover(undefined,'openai','openai.responses');
  assert.equal(waits.length,1);
  controller.discardDiscovery();
  await Promise.all([startup,manual]);
  const fresh=controller.discover();
  assert.equal(waits.length,2);
  waits[1].resolve({models:[{id:'new'}]});await fresh;
  waits[0].resolve({models:[{id:'stale'}]});await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(controller.choice().ids,['new']);
  assert.equal(posted.filter(m=>m.type==='settings-state'&&m.complete).length,1);
 }finally{controller.dispose();for(const wait of waits)wait.resolve({models:[]});}
});

test('model discovery stops at native timeout and wrapped authentication or quota failures',async()=>{
 const {BackendClient}=require('../client');
 const cases=[BackendClient.responseError(504,{detail:'Model discovery timed out'}),
  new DOMException('Request expired','TimeoutError'),
  ...[401,403,429].map(provider_status=>BackendClient.responseError(502,{provider_status,detail:'Provider refused'}))];
 await Promise.all(cases.map(async error=>{
  let calls=0;
  const controller=new ProviderProfileController({providerProfiles:async()=>registry(),
    discoverProfileModels:async()=>{calls++;throw error;}
  },()=>{});
  try{await assert.rejects(controller.discover(),e=>e===error);assert.equal(calls,1);}
  finally{controller.dispose();}
 }));
});

test('legacy and saved-profile model listing allow the full native discovery budget',async()=>{
 const {BackendClient}=require('../client');
 const client=new BackendClient('http://127.0.0.1:8765',()=> 'synthetic-client-token-32-bytes-long');
 const requests=[];
 client.request=async(path,body,timeout)=>{requests.push([path,timeout]);return {models:[]};};
 await client.discoverProviderModels(undefined,1);
 await client.discoverProfileModels('saved','openai.compatible',undefined,1);
 assert.deepEqual(requests,[['/v1/provider/models',35000],['/v1/provider/profiles/models',35000]]);
});

test('slow service errors do not start another full catalogue wait',async t=>{
 const {BackendClient}=require('../client');
 let now=0,calls=0;
 t.mock.method(performance,'now',()=>now);
 const error=BackendClient.responseError(502,{provider_status:503,detail:'Provider unavailable'});
 const controller=new ProviderProfileController({providerProfiles:async()=>registry(),
   discoverProfileModels:async()=>{calls++;now+=29000;throw error;}
 },()=>{});
 try{await assert.rejects(controller.discover(),e=>e===error);assert.equal(calls,1);}
 finally{controller.dispose();}
});

test('saved model discovery shows each transient retry and stops on a wrapped refusal',async()=>{
 const {BackendClient}=require('../client');
 const posted=[];let calls=0;
 const controller=new ProviderProfileController({providerProfiles:async()=>registry(),
  discoverProfileModels:async()=>{calls++;throw BackendClient.responseError(502,{provider_status:calls===1?503:429,detail:'Lookup failed'});}
 },m=>posted.push(m));
 try{
  await assert.rejects(controller.discover(),/Lookup failed/);
  assert.equal(calls,2);
  assert.ok(posted.some(m=>m.type==='settings-state'&&m.busy&&/503.*2 of 4/.test(m.text)));
 }finally{controller.dispose();}
});

test('pending discovery cannot absorb a replacement key, route or profile revision',async()=>{
 for(const change of ['key','route','revision']){
  const first=Promise.withResolvers();let calls=0,state=registry();
  const controller=new ProviderProfileController({providerProfiles:async()=>state,
    discoverProfileModels:async()=>++calls===1?first.promise:{models:[{id:'replacement'}]}
  },()=>{});
  try{
   await controller.refresh();
   const old=controller.discover();
   if(change==='revision'){state={...state,revision:5};await controller.refresh();}
   const next=controller.discover(change==='key'?'fixture-secret':undefined,'openai',change==='route'?'openai.chat':'openai.responses');
   assert.equal(calls,2);
   first.resolve({models:[{id:'stale'}]});
   await Promise.all([old,next]);
   assert.deepEqual(controller.choice().ids,['replacement']);
  }finally{first.resolve({models:[]});controller.dispose();}
 }
});

test('only saved active credential discovery can report a background timeout',async()=>{
 const posted=[],error=new DOMException('Expired','TimeoutError');
 const controller=new ProviderProfileController({providerProfiles:async()=>registry(),
   discoverProfileModels:async()=>{throw error;}
 },m=>posted.push(m));
 try{
  await assert.rejects(controller.discover(),e=>e===error);
  const terminal=()=>posted.findLast(m=>m.type==='settings-state'&&!m.busy);
  assert.deepEqual(terminal().activeLookup,{id:'openai',route:'openai.responses',revision:4});
  assert.equal(terminal().timedOut,true);
  await assert.rejects(controller.discover('temporary-key','openai','openai.responses'),e=>e===error);
  assert.equal(terminal().activeLookup,undefined);
  assert.ok(!JSON.stringify(posted).includes('temporary-key'));
 }finally{controller.dispose();}
});

test('a provider retry deadline suppresses automatic and early manual model lookups for the same saved revision',async t=>{
 const {BackendClient}=require('../client');
 let now=1900000000000;
 t.mock.method(Date,'now',()=>now);
 for(const status of [503,429]){
  const posted=[],until=now+120000;
  const error=BackendClient.responseError(502,{provider_status:status,retry_at_ms:until,detail:'Temporary refusal'});
  let calls=0;
  const owner=new ProviderProfileController({providerProfiles:async()=>registry(),
   discoverProfileModels:async()=>{if(++calls===1)throw error;return {models:[{id:'recovered'}]};}
  },m=>posted.push(m));
  try{
   await assert.rejects(owner.discover(),e=>e===error);
   assert.equal(calls,1);
   const result=posted.find(m=>m.type==='settings-state'&&!m.busy&&m.activeLookup);
   assert.equal(result.retryAtMs,until);
   assert.equal(result.providerStatus,status);
   await owner.retrySavedList(result.activeLookup,()=>assert.fail('early restore'));
   assert.equal(calls,1);
   now=until;
   let restored=false;
   await owner.retrySavedList(result.activeLookup,()=>{restored=true;});
   assert.equal(calls,2);
   assert.ok(restored);
  }finally{owner.dispose();}
 }
});

test('a busy model lookup stays manual and does not trigger revision recovery',async()=>{
 const {BackendClient}=require('../client');
 for(const data of [{detail:'Model discovery already in progress for this profile'},{code:'provider_discovery_busy'}]){
  let calls=0;
  const posted=[],error=BackendClient.responseError(409,data);
  const owner=new ProviderProfileController({providerProfiles:async()=>registry(),
   discoverProfileModels:async()=>{if(++calls===1)throw error;return {models:[{id:'recovered'}]};}
  },m=>posted.push(m));
  try{
   await assert.rejects(owner.discover(),e=>e===error);
   assert.equal(calls,1);
   const result=posted.find(m=>m.type==='settings-state'&&!m.busy&&m.activeLookup);
   assert.equal(result.lookupBusy,true);
   let restored=false;
   await owner.retrySavedList(result.activeLookup,()=>{restored=true;});
   assert.equal(calls,2);
   assert.ok(restored);
  }finally{owner.dispose();}
 }
});

test('catalogue retry without a deadline excludes credentials and exhausted quota',async()=>{
 const {BackendClient}=require('../client');
 for(const [status,quota,expected] of [[429,false,429],[504,false,504],[401,false],[429,true],[503,true]]){
  const posted=[];
  let calls=0;
  const error=BackendClient.responseError(502,{provider_status:status,
    ...(quota?{provider_error_code:'insufficient_quota'}:{})});
  const owner=new ProviderProfileController({providerProfiles:async()=>registry(),
   discoverProfileModels:async()=>{calls++;throw error;}},m=>posted.push(m));
  try{
   await assert.rejects(owner.discover(),e=>e===error);
   assert.equal(calls,1);
   const result=posted.find(m=>m.type==='settings-state'&&!m.busy&&m.activeLookup);
   assert.equal(result.providerStatus,expected);
   assert.equal(result.retryAtMs,undefined);
   assert.equal(result.timedOut,false);
  }finally{owner.dispose();}
 }
});

test('discovery deadlines exclude malformed hints and permanent quota refusals',()=>{
 const {BackendClient}=require('../client');
 for(const fields of [{retry_at_ms:1.2},{retry_at_ms:'PRIVATE'},{retry_at_ms:0},{retry_at_ms:1e15},
  {provider_status:401},{provider_error_code:'insufficient_quota',provider_status:429}]){
  const error=BackendClient.responseError(502,{provider_status:503,retry_at_ms:1900000000000,...fields});
  assert.equal(error.retryAtMs,undefined);
 }
});

test('discovery wait does not capture another saved revision or an explicit replacement key',async()=>{
 const {BackendClient}=require('../client');
 for(const change of ['revision','key']){
  const state=registry(),posted=[];
  let calls=0;
  const owner=new ProviderProfileController({providerProfiles:async()=>structuredClone(state),
   discoverProfileModels:async(id,route,key)=>{
    if(++calls===1)throw BackendClient.responseError(502,{provider_status:503,retry_at_ms:Date.now()+60000});
    assert.equal(key,change==='key'?'replacement-key':undefined);
    return {models:[{id:'recovered'}]};
   }
  },m=>posted.push(m));
  try{
   await assert.rejects(owner.discover());
   if(change==='revision'){
    state.profiles[0].revision++;
    state.revision++;
    await owner.refresh();
   }
   await owner.discover(change==='key'?'replacement-key':undefined,'openai','openai.responses');
   assert.equal(calls,2);
   assert.equal(posted.findLast(m=>m.type==='settings-state').complete,true);
   assert.ok(!JSON.stringify(posted).includes('replacement-key'));
  }finally{owner.dispose();}
 }
});

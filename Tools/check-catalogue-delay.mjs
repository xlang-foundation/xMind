// Private benchmark state or diskless Linux VM only. The local TLS server
// withholds catalogue access while continuing to serve chat.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:https';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const linux=process.platform==='linux';
if(linux){
 assert.equal(process.ppid,1);
 const {prepare}=await import('./linux-browser-guest.mjs');
 prepare();
 fs.copyFileSync('/outage.crt','/etc/ssl/certs/ca-certificates.crt');
 fs.mkdirSync('/tmp/vue-benchmark');
 fs.copyFileSync('/package.json','/tmp/vue-benchmark/package.json');
}else assert.equal(process.platform,'darwin');
const [sdk,web,certificate,privateKey]=process.argv.slice(2);
const ca=linux?'/outage.crt':certificate;
const base=linux?'/tmp':process.cwd();
const {chromium}=createRequire(join(linux?'/':base,'package.json'))('playwright-core');
const key=randomBytes(24).toString('hex'),token=randomBytes(32).toString('hex');
const workspace=join(base,'vue-benchmark'),db=join(base,'catalogue-'+randomBytes(8).toString('hex')+'.sqlite');
let first=0,reads=0,chats=0;
const peer=createServer({key:fs.readFileSync(linux?'/outage.key':privateKey),cert:fs.readFileSync(ca)},async(req,res)=>{
 assert.ok(req.headers.authorization==='Bearer '+key);
 if(req.method==='GET'&&req.url==='/v1/models'){
  if(++reads===1){
   first=Date.now();
   res.writeHead(503,{'Content-Type':'application/json','Retry-After':'5'});
   res.end('{"error":{"message":"PRIVATE_FIXTURE"}}');
  }else{
   assert.equal(reads,2);
   assert.ok(Date.now()>=first+5000);
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end(JSON.stringify({object:'list',data:['handoff-test','alternate-test'].map(id=>({object:'model',id}))}));
  }
  return;
 }
 assert.equal(req.url,'/v1/chat/completions');
 assert.equal(++chats,1);
 let body='';
 for await(const piece of req)body+=piece;
 const request=JSON.parse(body);
 assert.ok(request.messages.at(-1).content.includes('17 plus 6'));
 assert.equal(request.tools?.length??0,0);
 res.writeHead(200,{'Content-Type':'text/event-stream'});
 for(const event of [{choices:[{index:0,delta:{content:'The sum is 23.'},finish_reason:null}]},
  {choices:[{index:0,delta:{},finish_reason:'stop'}]},
  {choices:[],usage:{prompt_tokens:100,completion_tokens:10,total_tokens:110,prompt_tokens_details:{cached_tokens:20}}}])
  res.write('data: '+JSON.stringify(event)+'\n\n');
 res.end('data: [DONE]\n\n');
});
peer.listen(0,'127.0.0.1');
await once(peer,'listening');
fs.writeFileSync(db+'.key',randomBytes(64),{mode:0o600,flag:'wx'});
const owner=spawn(linux?'/xmind':join(base,'xmind-handoff-only'),['serve','--db',db,'--port','0','--web-port','0',
 '--modules',linux?'/':sdk+'/modules','--stdlib',linux?'/stdlib':sdk+'/lib/python3.14',
 '--web-module-dir',linux?'/web':web,'--web-packages',linux?'/packages':sdk+'/lib/worldsense-site-packages',
 '--workspace',workspace,'--web-assets',linux?'/ui':base+'/ui','--web-commands','approved',
 '--web-provider-base','https://127.0.0.1:'+peer.address().port+'/v1'],
 {env:{HOME:process.env.HOME,PATH:'/usr/bin:/bin',TMPDIR:base,LANG:'en_US.UTF-8',
 XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key',XMIND_HANDOFF_CA:ca},stdio:['ignore','pipe',2]});
const closed=once(owner,'close');
let browser,store;
try{
 const [api,ui]=await new Promise((ok,fail)=>{
  let output='';
  const timer=setTimeout(()=>fail(Error('Startup timeout')),15000);
  closed.then(()=>{clearTimeout(timer);fail(Error('Unexpected shutdown'));},fail);
  owner.stdout.on('data',part=>{
   output+=part;
   const api=output.match(/Server listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
   const ui=output.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/)?.[1];
   if(api&&ui){clearTimeout(timer);ok([api,ui]);}
  });
 });
 const configured=await fetch(api+'/v1/provider/profiles',{method:'POST',
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({id:'local',route_id:'openai.compatible',model:'handoff-test',api_key:key,activate:true,expected_revision:0})});
 assert.equal(configured.status,200);
 browser=await chromium.launch(linux?{executablePath:'/usr/bin/chromium',headless:true}:
  {channel:'msedge',headless:true,args:['--use-mock-keychain']});
 const page=await browser.newPage({viewport:{width:1520,height:920}});
 page.setDefaultTimeout(11000);
 const q=id=>page.locator('#'+id);
 const response=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/provider/profiles/models'));
 await page.goto(ui);
 const failed=await response;
 assert.equal(failed.status(),502);
 const detail=await failed.json();
 assert.equal(detail.provider_status,503);
 assert.ok(detail.retry_at_ms>=first+5000&&detail.retry_at_ms<=Date.now()+5000);
 assert.ok(!JSON.stringify(detail).includes('PRIVATE_FIXTURE'));
 // A new controller has no local deadline. The launcher must honour it.
 const replay=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/provider/profiles/models'));
 await page.reload();
 const held=await replay;
 assert.equal(held.status(),502);
 assert.equal((await held.json()).retry_at_ms,detail.retry_at_ms);
 assert.equal(reads,1);
 const banner=q('catalogue-timeout'),retry=banner.getByRole('button',{name:'Retry model list'});
 await banner.waitFor();
 assert.match(await banner.innerText(),/HTTP 503.*Retry after/);
 assert.ok(await retry.isDisabled());
 const selected=await q('model').inputValue();
 await q('prompt').fill('No tools. What is 17 plus 6?');
 assert.ok(await q('send').isEnabled());
 await q('send').click();
 await page.getByText('The sum is 23.',{exact:true}).first().waitFor();
 assert.ok(Date.now()<detail.retry_at_ms,'Chat must finish during the provider delay');
 await q('prompt').fill('Keep this unsent draft');
 await page.waitForFunction(()=>document.querySelector('#catalogue-timeout button')?.disabled===false);
 assert.equal(reads,1);
 await retry.click();
 await banner.waitFor({state:'hidden'});
 assert.equal(reads,2);
 assert.equal(chats,1);
 assert.equal(await q('model').inputValue(),selected);
 assert.ok((await q('model').locator('option').allTextContents()).includes('alternate-test'));
 assert.equal(await q('prompt').inputValue(),'Keep this unsent draft');
 store=new DatabaseSync(db,{readOnly:true});
 assert.deepEqual(store.prepare('select state from runs').all().map(r=>r.state),['completed']);
 assert.equal(store.prepare('select count(*) n from operations').get().n,0);
 console.error('CATALOGUE DELAY PASS',process.platform,browser.version(),reads,'catalogue calls',chats,'chat');
}finally{
 store?.close();
 await browser?.close();
 if(owner.exitCode===null)owner.kill();
 await closed;
 peer.closeAllConnections();
 peer.close();
 fs.unlinkSync(db+'.key');
}

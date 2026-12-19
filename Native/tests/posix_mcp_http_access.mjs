// Local independent HTTP peer and real xMind launcher. All credentials are ephemeral.
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {writeFileSync,rmSync,renameSync,chmodSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const [exe,sdk,assets,workspace,scratch,mode]=process.argv.slice(2);
const nonce=()=>randomBytes(32).toString('hex');
let bearer=nonce(),rotateDuring;
const token=nonce(),db=join(scratch,'http-mcp-'+nonce()+'.sqlite'),file=db+'.bearer';
const seen=[];
let invalid=false;
const peer=createServer(async(req,res)=>{
  try{
    assert.ok(req.headers.authorization==='Bearer '+bearer);
    assert.equal(req.method,'POST');
    let body='';for await(const chunk of req)body+=chunk;
    const {id,method}=JSON.parse(body);
    assert.equal(req.headers['mcp-method'],method);
    assert.equal(req.headers['mcp-protocol-version'],'2026-07-28');
    seen.push(req.url+' '+method);
    if(req.url==='/expired'){res.writeHead(401,{'WWW-Authenticate':'Bearer error="invalid_token"'});return res.end();}
    if(req.url==='/redirect'){res.writeHead(307,{Location:'/forbidden'});return res.end();}
    assert.ok(['/active','/reflection'].includes(req.url));
    if(rotateDuring===method){
      rotateDuring=undefined;
      rotate();
    }
    const tool={name:'lookup',description:req.url==='/reflection'?bearer:'Find record',
      inputSchema:{type:'object',properties:{name:{type:'string'}},required:['name'],additionalProperties:false}};
    const result=method==='server/discover'?{supportedVersions:['2026-07-28'],capabilities:{tools:{}}}:
      method==='tools/list'?{resultType:'complete',tools:[tool]}:null;
    assert.ok(result);
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({jsonrpc:'2.0',id,result}));
  }catch{invalid=true;res.writeHead(500);res.end();}
});
peer.listen(0,'127.0.0.1');await once(peer,'listening');
const base='http://127.0.0.1:'+peer.address().port;
const ids=['active','expired','redirect','reflection'];
const servers=ids.map(id=>({id,enabled:true,revision:1,transport:'http',url:base+'/'+id,bearer_file:file}));
const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CREDENTIAL_KEY_FILE:db+'.key',
  XMIND_MCP_CONFIG:JSON.stringify({servers})};
writeFileSync(file,bearer+'\n',{mode:0o600,flag:'wx'});
const host=spawn(exe,['serve','--db',db,'--modules',join(sdk,'modules'),'--stdlib',join(sdk,'lib/python3.14'),
  '--workspace',workspace,'--workspace-edits','approved','--web-commands','approved','--port','0','--web-port','0',
  '--web-assets',assets,'--web-module-dir',fileURLToPath(new URL('../../views/browser',import.meta.url)),
  '--web-packages',join(sdk,'lib/worldsense-site-packages')],{env,stdio:['ignore','pipe','pipe']});
const closed=once(host,'close');
let output='',error='';
const privateValues=[token,bearer,file,base];
function rotate(){
  bearer=nonce();
  privateValues.push(bearer);
  writeFileSync(file+'.next',bearer+'\n',{mode:0o600,flag:'wx'});
  renameSync(file+'.next',file);
}
function redaction(text){assert.ok(privateValues.every(value=>!text.includes(value)),'private value exposed');}
host.stderr.on('data',chunk=>error+=chunk);
try{
  const [port,url]=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('startup timeout')),15000);
    host.stdout.on('data',chunk=>{
      output+=chunk;
      const native=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
      const web=output.match(/Browser listening on (http:\/\/127\.0\.0\.1:\d+\/ui\/)/);
      if(native&&web){clearTimeout(timer);resolve([native[1],web[1]]);}
    });
    closed.then(()=>{clearTimeout(timer);reject(Error('backend stopped'));});
  });
  async function cli(args,code=0){
    const result=await promisify(execFile)(exe,['--port',port,...args,'--json'],{env:{...process.env,XMIND_AUTH_TOKEN:token},timeout:15000}).catch(e=>e);
    redaction(result.stdout+result.stderr);
    assert.equal(result.code??0,code);
    return JSON.parse(result.stdout);
  }
  const list=await cli(['mcp-servers']);
  assert.deepEqual(list.servers.map(s=>s.id).sort(),ids.slice().sort());
  assert.ok(list.servers.every(s=>s.prompt_selection&&s.enabled&&s.transport==='http'));
  const check=await cli(['mcp-check','active','1']);
  assert.deepEqual(check.entries,[{kind:'tool',name:'lookup'}]);
  for(const id of ids.slice(1))assert.deepEqual(await cli(['mcp-check',id,'1'],5),{state:'unavailable',server_id:id,revision:1});
  assert.deepEqual(seen,['/active server/discover','/active tools/list','/expired server/discover',
    '/redirect server/discover','/reflection server/discover','/reflection tools/list']);
  console.log('Bearer, failed authentication, redirect refusal and credential reflection passed.');
  const discover=(code=0)=>cli(['mcp-check','active','1'],code);
  for(const phase of ['server/discover','tools/list']){
    const before=seen.length;
    rotateDuring=phase;
    assert.equal((await discover(5)).state,'unavailable');
    assert.equal(rotateDuring,undefined);
    assert.equal(seen.length-before,phase==='server/discover'?1:2);
    assert.deepEqual((await discover()).entries,check.entries);
  }
  const before=seen.length;
  chmodSync(file,0o644);
  assert.equal((await discover(5)).state,'unavailable');
  rmSync(file);
  assert.equal((await discover(5)).state,'unavailable');
  assert.equal(seen.length,before);
  rotate();
  assert.deepEqual((await discover()).entries,check.entries);
  console.log('Rotation during handshake and listing, revoked file access and fresh discovery passed.');
  const edgeStart=seen.length;
  if(mode==='--edge'){
    const {chromium}=createRequire(join(scratch,'package.json'))('playwright-core');
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-mock-keychain']});
    try{
      const p=await browser.newPage();p.setDefaultTimeout(8000);
      await p.goto(url);await p.locator('#settings').click();
      const row=p.locator('#mcp-servers .mcp-server').filter({has:p.getByText('active',{exact:true})});
      await row.waitFor({state:'attached'});
      for(const summary of await p.locator('details:not([open])').filter({has:row}).locator(':scope > summary').all())
        await summary.click();
      assert.match(await row.innerText(),/Streamable HTTP/);
      await row.getByRole('button',{name:'Check connection'}).click();
      await row.getByText(/tool · lookup/).waitFor();
      redaction(await p.locator('#mcp-settings').innerText());
      assert.deepEqual(seen.slice(edgeStart),['/active server/discover','/active tools/list']);
      console.log('Installed Edge',browser.version(),'displayed the authenticated HTTP catalogue.');
    }finally{await browser.close();}
  }
  assert.equal(invalid,false);
}finally{
  if(host.exitCode===null&&host.signalCode===null)host.kill();
  await closed;
  await new Promise(resolve=>peer.close(resolve));
  for(const suffix of ['','-wal','-shm','.key','.bearer','.bearer.next','.backend-lock'])rmSync(db+suffix,{force:true});
  redaction(output+error);
}

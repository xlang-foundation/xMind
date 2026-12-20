// Guest-only deterministic outage. No real account or upstream relay.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {readFileSync,copyFileSync,existsSync} from 'node:fs';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {spawnSync,execFile} from 'node:child_process';

// Use asynchronous subprocesses so the same guest can answer HTTPS requests.
async function verifyCliDiscovery(port,auth,key,reads){
  function run(args,input='',expected=0){
    return new Promise((resolve,reject)=>{
      const child=execFile('/xmind',['--port',port,...args],{
        timeout:15000,env:{...process.env,XMIND_AUTH_TOKEN:auth,XMIND_CLI_OUTPUT:'json'}
      },(error,stdout,stderr)=>{
        try{
          assert.ok(![auth,key,'Test throttling'].some(text=>(stdout+stderr).includes(text)));
          assert.equal(error?.code??0,expected,args[0]+' exit');
          resolve({stdout,stderr});
        }catch(failure){reject(failure);}
      });
      child.stdin.end(input);
    });
  }
  const before=JSON.parse((await run(['provider-profiles'])).stdout);
  const sessions=(await run(['sessions'])).stdout;
  const rejected=await run(['provider-models'],'',1);
  assert.equal(rejected.stdout,'');
  assert.equal(JSON.parse(rejected.stderr.split(/\r?\n/)[0]).provider_status,429);
  assert.equal(reads(),3);
  const catalogue=JSON.parse((await run(['provider-models'])).stdout);
  assert.deepEqual(catalogue.models.map(m=>m.id).sort(),['alternate-test','outage-test']);
  assert.equal(reads(),4);
  const chat=await run(['chat'],'/provider-models\n/provider-models\n/exit\n');
  const records=chat.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const replies=records.filter(row=>row.type.startsWith('provider_models'));
  assert.deepEqual(replies.map(row=>row.type),['provider_models_rejected','provider_models']);
  assert.equal(replies[0].http_status,502);
  assert.equal(replies[0].error.provider_status,429);
  assert.deepEqual(replies[1].catalogue,catalogue);
  assert.equal(reads(),6);
  assert.deepEqual(JSON.parse((await run(['provider-profiles'])).stdout),before);
  assert.equal((await run(['sessions'])).stdout,sessions);
  console.error('LINUX CLI CATALOGUE PASS 4 reads 0 profile or session changes');
}

export async function outage(){
  const key=randomBytes(32).toString('hex'),secondKey=randomBytes(32).toString('hex');
  let calls=0,port;
  const catalogueCheck=existsSync('/catalogue-check');
  const retryTime=catalogueCheck&&readFileSync('/catalogue-check','utf8').trim()==='retry-time';
  const retry=existsSync('/check-restored-usage.mjs');
  const slowCatalogue=existsSync('/slow-catalogue');
  const refetch=slowCatalogue&&readFileSync('/slow-catalogue','utf8').trim()==='--cleared-refetch';
  let catalogues=0,secondReads=0,lateReply=false;
  copyFileSync('/outage.crt','/etc/ssl/certs/ca-certificates.crt');
  const peer=createServer({key:readFileSync('/outage.key'),cert:readFileSync('/outage.crt')},(req,res)=>{

    if(req.method==='GET'&&req.url==='/v1/models'){
      req.resume();
      if(catalogueCheck&&!retryTime){
        if(req.headers.authorization==='Bearer '+secondKey){
          assert.equal(catalogues,2);
          assert.equal(++secondReads,1);
          res.writeHead(403,{'Content-Type':'application/json'});
          res.end('{"error":{"message":"Fixture access denied"}}');
          return;
        }
        assert.ok(req.headers.authorization==='Bearer '+key);
        if(++catalogues%2===1){
          // Allow Settings to join the startup request before the upstream refusal.
          setTimeout(()=>{
            res.writeHead(429,{'Content-Type':'application/json'});
            res.end('{"error":{"message":"Test throttling","type":"rate_limit_error"}}');
          },catalogues===1?3000:0);
          return;
        }
      }
      if(slowCatalogue&&++catalogues===2){
        console.error('VUE CATALOGUE pending '+Date.now());
        setTimeout(()=>{
          res.writeHead(200,{'Content-Type':'application/json'});
          res.end(JSON.stringify({object:'list',data:[{id:'retired-test',object:'model'}]}));
          lateReply=true;
          console.error('VUE CATALOGUE retired reply '+Date.now());
        },12000);
        return;
      }
      const data=[{id:'outage-test',object:'model'}];
      if(catalogueCheck)data.push({id:'alternate-test',object:'model'});
      if(refetch&&catalogues>=3){
        data.unshift({id:'alternate-test',object:'model'});
        if(catalogues===3)console.error('VUE CATALOGUE replacement '+Date.now());
      }
      const sendModels=()=>{
        res.writeHead(200,{'Content-Type':'application/json'});
        res.end(JSON.stringify({object:'list',data}));
      };
      if(catalogueCheck&&catalogues===2)setTimeout(sendModels,12000);
      else sendModels();
      return;
    }
    assert.equal(req.method,'POST');
    assert.equal(req.url,'/v1/chat/completions');
    assert.ok(req.headers.authorization==='Bearer '+key);
    calls++;
    if(retryTime){
      req.resume();
      res.writeHead(503,{'Content-Type':'application/json','Retry-After':'120','X-Request-ID':'123456789abcdef0123456789abcdef0'});
      res.end('{"error":{"code":"model_unavailable","message":"Private fixture diagnostic"}}');
      return;
    }
    if(retry&&calls===2){
      let body='';
      req.setEncoding('utf8');
      req.on('data',chunk=>{body+=chunk;assert.ok(body.length<1048576);});
      req.on('end',()=>{
        const request=JSON.parse(body);
        assert.ok(request.stream&&request.model==='outage-test');
        const target=JSON.parse(readFileSync('/tmp/vue-benchmark/tsconfig.json','utf8')).compilerOptions.target;
        assert.ok(request.messages.some(m=>typeof m.content==='string'&&m.content.includes(target)),
          'Manual retry did not include the requested source');
        const usage={prompt_tokens:135,completion_tokens:5,total_tokens:140,prompt_tokens_details:{cached_tokens:80}};
        res.writeHead(200,{'Content-Type':'text/event-stream','X-Request-ID':randomBytes(16).toString('hex')});
        const delta={content:'The TypeScript target is '+target+'.'};
        res.write('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\n');
        res.end('data: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
      });
      return;
    }
    req.resume();
    // A reverse proxy may reject a request before assigning a request ID.
    res.writeHead(503,{'Content-Type':'application/json'});
    const finish=()=>res.end('{"error":{"message":"Controlled test outage","type":"server_error"}}');
    if(retry){
      // Keep the response open past Activity's 15-second silence threshold.
      res.flushHeaders();
      setTimeout(finish,20000);
    }else finish();
  });
  peer.listen(0,'127.0.0.1');
  await once(peer,'listening');
  return {
    retry,
    base:'https://127.0.0.1:'+peer.address().port+'/v1',
    auth:randomBytes(32).toString('hex'),
    async configure(child){
      let output='';
      for await(const chunk of child.stdout.iterator({destroyOnReturn:false})){
        output+=chunk;
        const match=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if(!match)continue;
        port=match[1];
        const save=spawnSync('/xmind',['--port',port,'save-profile','outage','openai.compatible','outage-test','0','TEST_KEY','--activate'],
          {env:{...process.env,XMIND_AUTH_TOKEN:this.auth,TEST_KEY:key},timeout:15000});
        assert.equal(save.status,0,'could not activate isolated test profile');
        if(catalogueCheck&&!retryTime){
          const extra=spawnSync('/xmind',['--port',port,'save-profile','test-18bc019f-968a-43fb-bfa2-445656e13589',
            'openai.compatible','outage-test','1','TEST_KEY'],
            {env:{...process.env,XMIND_AUTH_TOKEN:this.auth,TEST_KEY:secondKey},timeout:15000});
          assert.equal(extra.status,0,'could not save second isolated profile');
        }
        child.stdout.resume();return;
      }
      throw Error('Missing native port');
    },
    async close(){
      if(retryTime){
        peer.close();peer.closeAllConnections();
        assert.equal(calls,1);
        console.error('LINUX RETRY TIME PASS 1 inference call');
        return;
      }
      if(catalogueCheck){
        assert.equal(catalogues,2);
        assert.equal(calls,0);
        assert.equal(secondReads,1);
        console.error('LINUX CATALOGUE PASS 2 active reads 1 alternate read 0 inference calls');
        try{
          await verifyCliDiscovery(port,this.auth,key,()=>catalogues);
          assert.equal(calls,0);
        }finally{peer.close();peer.closeAllConnections();}
        return;
      }
      peer.close();peer.closeAllConnections();
      assert.equal(calls,retry?2:1);
      if(slowCatalogue)assert.ok(lateReply&&catalogues>=2,'missing delayed catalogue');
      if(retry)(await import('./check-restored-usage.mjs')).verifyUsage(port,this.auth);
    }
  };
}

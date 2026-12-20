// Guest-only deterministic outage. No real account or upstream relay.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {readFileSync,copyFileSync,existsSync} from 'node:fs';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';

export async function outage(){
  const key=randomBytes(32).toString('hex');
  let calls=0,port;
  const catalogueCheck=existsSync('/catalogue-check');
  const retry=existsSync('/check-restored-usage.mjs');
  const slowCatalogue=existsSync('/slow-catalogue');
  const refetch=slowCatalogue&&readFileSync('/slow-catalogue','utf8').trim()==='--cleared-refetch';
  let catalogues=0,lateReply=false;
  copyFileSync('/outage.crt','/etc/ssl/certs/ca-certificates.crt');
  const peer=createServer({key:readFileSync('/outage.key'),cert:readFileSync('/outage.crt')},(req,res)=>{

    if(req.method==='GET'&&req.url==='/v1/models'){
      req.resume();
      if(catalogueCheck){
        assert.equal(req.headers.authorization,'Bearer '+key);
        if(++catalogues===1){
          // Allow Settings to join the startup request before the upstream refusal.
          setTimeout(()=>{
            res.writeHead(429,{'Content-Type':'application/json'});
            res.end('{"error":{"message":"Test throttling","type":"rate_limit_error"}}');
          },3000);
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
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({object:'list',data}));
      return;
    }
    assert.equal(req.method,'POST');
    assert.equal(req.url,'/v1/chat/completions');
    assert.ok(req.headers.authorization==='Bearer '+key);
    calls++;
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
        child.stdout.resume();return;
      }
      throw Error('Missing native port');
    },
    async close(){
      peer.close();peer.closeAllConnections();
      if(catalogueCheck){
        assert.equal(catalogues,2);
        assert.equal(calls,0);
        console.error('LINUX CATALOGUE PASS 2 reads 0 inference calls');
        return;
      }
      assert.equal(calls,retry?2:1);
      if(slowCatalogue)assert.ok(lateReply&&catalogues>=2,'missing delayed catalogue');
      if(retry)(await import('./check-restored-usage.mjs')).verifyUsage(port,this.auth);
    }
  };
}

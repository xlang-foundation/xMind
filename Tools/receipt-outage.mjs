// Guest-only deterministic outage. No real account or upstream relay.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {readFileSync,copyFileSync} from 'node:fs';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';

export async function outage(){
  const key=randomBytes(32).toString('hex');
  let calls=0;
  copyFileSync('/outage.crt','/etc/ssl/certs/ca-certificates.crt');
  const peer=createServer({key:readFileSync('/outage.key'),cert:readFileSync('/outage.crt')},(req,res)=>{
    req.resume();
    if(req.method==='GET'&&req.url==='/v1/models'){
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({object:'list',data:[{id:'outage-test',object:'model'}]}));
      return;
    }
    assert.equal(req.method,'POST');
    assert.equal(req.url,'/v1/chat/completions');
    assert.ok(req.headers.authorization==='Bearer '+key);
    calls++;
    // A reverse proxy may reject a request before assigning a request ID.
    res.writeHead(503,{'Content-Type':'application/json'});
    res.end('{"error":{"message":"Controlled test outage","type":"server_error"}}');
  });
  peer.listen(0,'127.0.0.1');
  await once(peer,'listening');
  return {
    base:'https://127.0.0.1:'+peer.address().port+'/v1',
    auth:randomBytes(32).toString('hex'),
    async configure(child){
      let output='';
      for await(const chunk of child.stdout.iterator({destroyOnReturn:false})){
        output+=chunk;
        const port=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if(!port)continue;
        const save=spawnSync('/xmind',['--port',port[1],'save-profile','outage','openai.compatible','outage-test','0','TEST_KEY','--activate'],
          {env:{...process.env,XMIND_AUTH_TOKEN:this.auth,TEST_KEY:key},timeout:15000});
        assert.equal(save.status,0,'could not activate isolated test profile');
        child.stdout.resume();return;
      }
      throw Error('Missing native port');
    },
    close(){peer.close();peer.closeAllConnections();assert.equal(calls,1);}
  };
}

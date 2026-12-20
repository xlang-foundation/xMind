// Run with the disposable Linux guest stopped. Bind the upstream first so
// this fixture can never forward requests to a running xMind instance.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import test from 'node:test';
import { receiptFault } from './linux-receipt-fault.mjs';

function exchange(path, method='GET') {
  return new Promise((resolve,reject)=>{
    const req=request({
      hostname:'127.0.0.1', port:56386, method, path,
      headers:{host:'127.0.0.1:56385'}, agent:false
    },res=>{
      res.resume();
      res.on('end',()=>resolve(res.statusCode));
      res.on('error',reject);
    });
    req.on('error',reject);
    req.end();
  });
}

for (const duplicate of [false,true]) {
  test(duplicate ? 'detect even a rejected duplicate POST' : 'lose only the first accepted responses',async t=>{
    const posts=new Set();
    const server=createServer((req,res)=>{
      const post=req.method==='POST';
      const status=post ? (posts.has(req.url) ? 409 : 202) : 200;
      if(post) posts.add(req.url);
      res.writeHead(status).end('{}');
    });
    server.listen(56385,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>server.close());
    const audit=await receiptFault();
    let finished=false;
    t.after(()=>{if(!finished) audit()});
    const id='a'.repeat(32);
    const runs='/v1/connection-bindings/'+id+'/runs';
    const inbox='/v1/sessions/'+id+'/inbox';
    for(const [post,get] of [[runs,runs+'/'+id],[inbox,inbox]]) {
      assert.equal(await exchange(get),200);
      await assert.rejects(exchange(post,'POST'),{code:'ECONNRESET'});
      assert.equal(await exchange(runs),200);
      await assert.rejects(exchange(get),{code:'ECONNRESET'});
      assert.equal(await exchange(get),200);
    }
    if(duplicate) assert.equal(await exchange(inbox,'POST'),409);
    finished=true;
    if(duplicate) assert.throws(audit,/queue must have one submission attempt/);
    else audit();
  });
}

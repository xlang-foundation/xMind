// Disposable guest only. Forward unchanged requests to its own UI. Truncate
// the first successful Send and Queue responses and their first lookups.
// Never print request bodies, headers, URLs or response content.
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';

export async function receiptFault() {
  const records = new Map();
  const proxy = createServer((req, res) => {
    if (req.headers.host !== '127.0.0.1:56385' || !req.url.startsWith('/')) {
      res.writeHead(400).end();
      return;
    }
    const path = req.url.split('?')[0].replace(/^\/v1\/connection-bindings\/[a-f0-9]{32}\//,'/v1/');
    const kind = /^\/v1\/runs(?:\/[a-f0-9]{32})?$/.test(path) ? 'run' :
      /^\/v1\/sessions\/[a-f0-9]{32}\/inbox$/.test(path) ? 'queue' : null;
    if (kind && req.method === 'POST') {
      const row = records.get(kind) ?? {attempts:0, posts:0, lookups:0};
      row.attempts++;
      records.set(kind,row);
    }
    const upstream = request({
      hostname:'127.0.0.1',port:56385,path:req.url,method:req.method,
      headers:req.headers,agent:false,
    }, reply => {
      let drop = false;
      if (kind && reply.statusCode >= 200 && reply.statusCode < 300) {
        if (req.method === 'POST') {
          drop = ++records.get(kind).posts === 1;
        } else if (req.method === 'GET' && records.get(kind)?.posts && path !== '/v1/runs') {
          drop = ++records.get(kind).lookups === 1;
        }
      }
      reply.on('error',()=>res.destroy());
      if (drop) {
        console.error('VUE DROPPED '+kind+' '+req.method+' '+reply.statusCode);
        // Deliver headers and an incomplete body. An empty connection close
        // can be transparently retried by the browser for a GET.
        res.writeHead(reply.statusCode,{'Content-Type':'application/json','Content-Length':'2','Connection':'close'});
        res.write('{',()=>res.destroy());
        reply.resume();
        return;
      }
      res.writeHead(reply.statusCode,reply.headers);
      reply.pipe(res);
    });
    upstream.on('error',()=>res.destroy());
    res.on('close',()=>upstream.destroy());
    req.on('error',()=>upstream.destroy());
    req.pipe(upstream);
  });
  proxy.listen(56386,'127.0.0.1');
  await once(proxy,'listening');
  return () => {
    proxy.close();
    proxy.closeAllConnections();
    for (const kind of ['run','queue']) {
      const row = records.get(kind);
      console.error('VUE RECEIPTS '+kind+' '+JSON.stringify(row));
      assert.equal(row?.attempts,1,kind+' must have one submission attempt');
      assert.equal(row?.posts,1,kind+' must have one accepted submission');
      assert.ok(row.lookups>=2,kind+' missing successful follow-up lookup');
    }
  };
}

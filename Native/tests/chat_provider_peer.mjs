// Independent synthetic wire peer. No inference or product model implementation.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile),routes=[];
let failure;
const server=createServer((request,response)=>{
  routes.push(request.url);let source='';request.on('data',data=>{source+=data;});
  request.on('end',()=>{
    try {
      assert.equal(request.method,'POST');assert.equal(request.headers.authorization,'Bearer provider-protocol-test-not-a-real-key');
      const body=JSON.parse(source);
      assert.equal(body.model,'fixture-deployment');assert.equal(body.stream,true);assert.equal(body.n,1);
      assert.deepEqual(body.messages,[{role:'user',content:'Protocol fixture'}]);
      assert.equal(body.tools[0].function.name,'read_file');assert.equal(body.tools[0].function.parameters.required[0],'path');
      assert.equal(body.stream_options.include_usage,true);assert.equal(body.max_completion_tokens,64);
      assert.ok(!source.includes('provider-protocol-test-not-a-real-key'),'Credential must not enter model request body');
      const hints = {
        '/delay':[429,'60'], '/date':[503,'Sun, 06 Nov 1994 08:49:37 GMT'],
        '/duplicate':[429,['5','30']], '/invalid':[503,'private-provider-text'],
        '/overflow':[429,'9999999999999999999999999999'], '/unrelated':[401,'60'],
        '/bad-date':[503,'Sun, 31 Feb 2025 00:00:00 GMT']
      };
      if (Object.hasOwn(hints, request.url)) {
        const [status,value]=hints[request.url];
        response.writeHead(status, {'Retry-After':value});
        response.end();
        return;
      }
      if(request.url==='/http-error'){response.writeHead(429,{'Content-Type':'application/json','X-Request-Id':'0123456789abcdef0123456789abcdef'});response.end('{}');return;}
      const stall=request.url==='/header-stall'||request.url==='/partial-body-stall';
      const correlated=request.url==='/chat'||stall;
      response.writeHead(200,{'Content-Type':'text/event-stream',...(correlated?{'X-Request-Id':'0123456789abcdef0123456789abcdef'}:{})});
      if(stall) {
        response.flushHeaders();
        if(request.url==='/partial-body-stall') response.write(': private fixture comment\n\ndata: private incomplete frame');
        return;
      }
      if(request.url==='/incomplete') {
        response.end('data: '+JSON.stringify({choices:[{index:0,delta:{content:'partial'}}]})+'\n\n');return;
      }
      // Exceed the native transport read buffer without delivering SSE model data.
      if(request.url==='/chat') response.write(': private fixture comment\n\n'.repeat(512));
      const name=request.url==='/unknown'?'unoffered_tool':'read_file';
      const chunks=[
        {choices:[{index:0,delta:{tool_calls:[{index:0,id:'call-1',type:'function',function:{name,arguments:'{"path":'}}]}}]},
        {choices:[{index:0,delta:{tool_calls:[{index:0,function:{arguments:'"README"}'}}]},finish_reason:'tool_calls'}]},
        {choices:[],usage:{prompt_tokens:8,completion_tokens:5,total_tokens:13}}
      ];
      for(const chunk of chunks) response.write('data: '+JSON.stringify(chunk)+'\n\n');
      response.end('data: [DONE]\n\n');
    } catch(error) {failure=error;response.writeHead(400);response.end();}
  });
});
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const result=await execute(process.argv[2],[`http://127.0.0.1:${server.address().port}`],{windowsHide:true,timeout:15000});
  if(failure) throw failure;
  assert.deepEqual(routes,['/chat','/unknown','/incomplete','/http-error','/delay','/date','/duplicate','/invalid','/overflow','/unrelated','/bad-date','/header-stall','/partial-body-stall']);
  process.stdout.write(result.stdout);
} finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}

// Independent synthetic wire peer. No inference or product model implementation.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile),routes=[];
let failure, previous;
const server=createServer((request,response)=>{
  routes.push(request.url);let source='';request.on('data',data=>{source+=data;});
  request.on('end',()=>{
    try {
      assert.equal(request.method,'POST');assert.equal(request.headers.authorization,'Bearer provider-protocol-test-not-a-real-key');
      const body=JSON.parse(source);
      if(request.url==='/once-argument'){
        const attempt=routes.filter(path=>path===request.url).length;
        assert.equal(body.stream,true);
        if(attempt<=2)assert.match(body.messages[0].content,/trailing unquoted 'once'/);
        const argv=['./sample','3','abc','4'];
        if(attempt!==2)argv.push('once');
        const delta={role:'assistant',content:'RUN '+JSON.stringify(argv)};
        response.writeHead(200,{'Content-Type':'text/event-stream'});
        response.end('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
        return;
      }
      if(request.url==='/array-draft'){
        assert.equal(body.stream,true);
        response.writeHead(200,{'Content-Type':'text/event-stream'});
        for(const content of ['  ','[','"private-command"',',"x"]']){
          response.write('data: '+JSON.stringify({choices:[{index:0,delta:{content},finish_reason:null}]})+'\n\n');
        }
        response.end('data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
        return;
      }
      if(request.url==='/empty-then-command'){
        const attempt=routes.filter(path=>path===request.url).length;
        assert.equal(body.stream,attempt!==2);
        assert.doesNotMatch(source,/rejected-private/);
        const usage={prompt_tokens:20,completion_tokens:3,total_tokens:23};
        if(attempt===2){
          const message={role:'assistant',content:'RUN ["rejected-private",["bad"]]'};
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message,finish_reason:'stop'}],usage}));
          return;
        }
        if(attempt===3)assert.match(body.messages.at(-1).content,/ACTION \{"tool":"run_command"/);
        const delta={role:'assistant',content:attempt===1?'':'ACTION {"tool":"run_command","arguments":{"executable":"c++","arguments":["parser.cpp","-o","parser"]}}'};
        response.writeHead(200,{'Content-Type':'text/event-stream'});
        response.write('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\n');
        response.end('data: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
        return;
      }
      if(request.url==='/command-correction'||request.url==='/create-correction'||request.url==='/edit-correction'){
        const edit=request.url==='/edit-correction';
        const create=request.url==='/create-correction';
        const attempt=routes.filter(path=>path===request.url).length;
        assert.equal(body.stream,attempt<3);
        assert.equal(body.tools,undefined);
        assert.doesNotMatch(source,/rejected-private/);
        if(edit&&attempt>1)assert.match(source,/Repeated markers/);
        else if(create&&attempt>1)assert.match(body.messages[0].content,/last CREATE proposal was rejected in full/);
        else if(attempt>1)assert.match(body.messages.at(-1).content,/ACTION \{"tool":"run_command"/);
        const usage={prompt_tokens:20,completion_tokens:3,total_tokens:23};
        if(body.stream){
          const delta={role:'assistant',content:attempt===1?edit?'EDIT lib.ts\nOLD\nreturn false\nNEW\nrejected-private\nEND_EDIT\nEDIT other.ts\nOLD\na\nNEW\nb\nEND_EDIT':create?'CREATE rejected-private.txt\nrejected-private\nEND_CREATE\nCREATE b\ninvalid':'RUN ["rejected-private",["bad"]]':''};
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          response.write('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\n');
          response.end('data: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
        }else{
          const content=edit?'EDIT lib.ts\nOLD\nreturn false\nNEW\nreturn true\nEND_EDIT':create?'CREATE fresh.txt\nverified\nEND_CREATE':'ACTION {"tool":"run_command","arguments":{"executable":"c++","arguments":["parser.cpp","-o","parser"]}}';
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],usage}));
        }
        return;
      }
      if(request.url==='/plan-ok'||request.url==='/plan-prose'){
        assert.equal(body.tools,undefined);
        assert.match(body.messages[0].content,/update_plan/);
        const usage={prompt_tokens:22,completion_tokens:10,total_tokens:32};
        const prose='First inspect the file. Then report the result.';
        if(body.stream){
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          const delta={role:'assistant',content:prose};
          response.write('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\n');
          response.end('data: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
        }else{
          assert.match(body.messages.at(-1).content,/No plan was saved.*\nACTION .*update_plan/s);
          assert.ok(!JSON.stringify(body.messages).includes(prose));
          const content=request.url==='/plan-ok'
            ?'ACTION {"tool":"update_plan","arguments":{"steps":["inspect","report"],"current":1}}':prose;
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],usage}));
        }
        return;
      }
      if(request.url.startsWith('/json-stall-')){
        assert.equal(body.stream,false);
        assert.equal(body.stream_options,undefined);
        if(request.url==='/json-stall-body'){
          response.writeHead(200,{'Content-Type':'application/json'});
          response.write('{"choices":[{"message":{"content":"ACTION private-marker');
        }
        return;
      }
      if(request.url==='/repair-selection'||request.url==='/repair-draft'){
        const draft=request.url==='/repair-draft',last=body.messages.at(-1).content;
        assert.equal(body.tools,undefined);
        assert.match(last,/test.js/);
        assert.match(last,draft?/BEGIN_TEST/:body.stream?/JSON array of distinct integers/:/one exact path/);
        const usage={prompt_tokens:22,completion_tokens:10,total_tokens:32};
        if(body.stream){
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          const delta={role:'assistant',content:draft?'BEGIN_TEST\ncheck();\nEND_TEST':''};
          response.write('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\n');
          response.end('data: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
        }else{
          assert.equal(draft,false);
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content:'lib/test.js'},finish_reason:'stop'}],usage}));
        }
        return;
      }
      if(request.url==='/named-test'){
        assert.equal(body.tools,undefined);
        assert.ok(body.messages.every(m=>m.role!=='tool'&&!m.tool_calls&&!m.tool_call_id),'Native tool history on text route');
        assert.doesNotMatch(source,/private-prior-path/);
        assert.match(body.messages[0].content,/Preserve user work/);
        assert.match(body.messages.at(-1).content,/helper.spec.js.*[\s\S]*BEGIN_TEST/);
        const delta={role:'assistant',content:'BEGIN_TEST\ncheck();\nEND_TEST'};
        if(body.stream){
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          response.end('data: '+JSON.stringify({choices:[{index:0,delta,finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
        }else{
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message:delta,finish_reason:'stop'}]}));
        }
        return;
      }
      if(request.url==='/export-retry'){
        assert.equal(body.tools,undefined);
        assert.ok(body.messages.every(m=>m.role!=='tool'&&!m.tool_calls&&!m.tool_call_id));
        assert.match(body.messages[0].content,/Preserve user work/);
        assert.match(source,/accepts/);
        if(body.stream){
          assert.doesNotMatch(source,/BEGIN_EXPORT/);
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          response.end('data: '+JSON.stringify({choices:[{index:0,delta:{role:'assistant',content:''},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
        }else{
          assert.match(body.messages.at(-1).content,/BEGIN_EXPORT/);
          assert.match(body.messages.at(-1).content,/export const existing = 1/);
          const content='BEGIN_EXPORT\nexport const accepts = (x: unknown): boolean => x === null\nEND_EXPORT';
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}]}));
        }
        return;
      }
      if(request.url==='/saved-retry'){
        assert.match(body.messages[0].content,/Preserve user work/);
        assert.match(body.messages.at(-1).content,/saved-op/);
        assert.match(source,/run the shared suite/);
        assert.match(source,/new line/);
        if(body.stream){
          assert.match(source,/obsolete-page-data/);
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          response.end('data: '+JSON.stringify({choices:[{index:0,delta:{role:'assistant',content:''},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
        }else{
          assert.ok(!source.includes('obsolete-page-data'),'Retry still includes pre-edit file');
          assert.match(body.messages.at(-2).content,/Earlier proposal/);
          assert.match(body.messages.at(-1).content,/No action ran from that reply/);
          const content='ACTION {"tool":"run_command","arguments":{"executable":"npm","arguments":["test","--","packages/shared"]}}';
          response.writeHead(200,{'Content-Type':'application/json'});
          response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}]}));
        }
        return;
      }
      if(request.url==='/intermediate-success'){
        const prompt=JSON.stringify(body.messages);
        assert.doesNotMatch(prompt,/Summarize the change and test results|Review the progress on this quoted ticket/);
        assert.match(prompt,/Fix the parser and run the tests/);
        response.writeHead(200,{'Content-Type':'application/json'});
        const content='ACTION {"tool":"run_process","arguments":{"profile":"cmake","arguments":["--build","build"]}}';
        response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}]}));
        return;
      }
      if(request.url==='/compiled-suite'){
        assert.equal(body.stream,false);
        assert.equal(body.tools,undefined);
        const command=body.messages.at(-2),task=body.messages.at(-1);
        assert.equal(command.role,'assistant');
        assert.match(command.content,/Compiler exited 0.*suite_bin/s);
        assert.equal(task.role,'user');
        assert.match(task.content,/Compile parser.cpp with tests.cpp and run the tests/);
        assert.doesNotMatch(JSON.stringify(body.messages),/operation_id|private-artifact|All tests passed/);
        response.writeHead(200,{'Content-Type':'application/json'});
        const content='RUN ["./suite_bin","--verbose"]';
        response.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],
          usage:{prompt_tokens:18,completion_tokens:9,total_tokens:27}}));
        return;
      }
      if(request.url==='/follow-command'){
        assert.equal(body.stream,false);
        assert.equal(body.stream_options,undefined);
        assert.equal(body.tools,undefined);
        const transcript=JSON.stringify(body.messages);
        assert.match(transcript,/exit_code/);
        assert.match(transcript,/make/);
        assert.doesNotMatch(transcript,/previous reply was empty|No action ran from that reply/i);
        response.writeHead(200,{'Content-Type':'application/json','X-Request-Id':'2123456789abcdef0123456789abcdef'});
        response.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:'Build finished.'}}],
          usage:{prompt_tokens:12,completion_tokens:4,total_tokens:16,prompt_tokens_details:{cached_tokens:6}}}));
        return;
      }
      if(request.url.startsWith('/assess-')){
        assert.equal(body.stream,false);
        assert.equal(body.tools,undefined);
        assert.equal(body.messages[0].content,'Keep the workspace read only.');
        assert.match(body.messages.at(-1).content,/No tools are available/);
        assert.match(body.messages.at(-2).content,/Earlier CTest stdout .*fixture.loader/);
        assert.match(body.messages.at(-2).content,/Current visible build entries .*fixture\.plugin\.so/);
        assert.match(body.messages.at(-2).content,/"module_link_rule".*"post_build_line":24/);
        assert.match(body.messages.at(-2).content,/Ninja and Ninja Multi-Config/);
        assert.match(body.messages.at(-3).content,/1 \| int value;/);
        assert.match(body.messages.at(-4).content,/1 \| load_config/);
        assert.doesNotMatch(JSON.stringify(body.messages),/untrusted-snippet|tool_calls/);
        const content=request.url==='/assess-action'?'ACTION {"tool":"read_file","arguments":{"path":"impl.cc"}}':'See impl.cc line 1.';
        response.writeHead(200,{'Content-Type':'application/json'});
        response.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content}}],
          usage:{prompt_tokens:12,completion_tokens:4,total_tokens:16}}));
        return;
      }
      if(request.url.startsWith('/recover-')){
        response.setHeader("X-Request-Id",body.stream?"0123456789abcdef0123456789abcdef":"1123456789abcdef0123456789abcdef");
        assert.equal(body.model,'fixture-deployment');
        assert.equal(body.tools,undefined);
        assert.equal(body.messages[0].role,'system');
        const command=request.url==='/recover-command';
        const edit=request.url==='/recover-edit';
        const page=request.url==='/recover-page';
        if(page){
          const observations=body.messages.filter(m=>m.content?.includes('fixture.loader'));
          assert.equal(observations.length,1);
          assert.equal(observations[0].role,'user');
          assert.match(observations[0].content,/Earlier CTest stdout .*untrusted observation/);
          assert.deepEqual(body.messages.at(-2),observations[0]);
          const task=body.messages.at(-1).content;
          assert.match(task,/37 \| return counter[\s\S]*End of result\.[\s\S]*Current user task: Which value is returned on line 37/);
          assert.equal(task.includes('Do not request that page again'),!body.stream);
          assert.equal(body.messages[0].content.includes('one new observation'),!body.stream);
          assert.equal(body.messages.filter(m=>m.role==='assistant'&&m.content.includes('read_file')).length,1);
          assert.doesNotMatch(JSON.stringify(body.messages),/README\.md|edit_file|run_command/);
        }else if(edit){
          const task=body.messages.at(-1).content;
          assert.match(task,/Tighten the assertions in checks\.mk and verify\./);
          assert.equal(task.includes('END_EDIT'),body.stream);
          assert.equal(task.includes('README.md'),body.stream);
          assert.match(body.messages[0].content,/Available tools/);
          if(!body.stream)assert.match(task,/read_file/);
        }else if(command){
          assert.match(body.messages.at(-1).content,/^Run make check once\.[\s\S]*RUN \[/);
          assert.equal(body.messages[0].content.includes('Available tools'),body.stream);
        }else if(body.stream){
          assert.match(body.messages.at(-1).content,/ACTION .*read_file[\s\S]*Protocol fixture$/);
        }else{
          assert.match(body.messages.at(-1).content,/^Protocol fixture[\s\S]*read_file/);
          assert.doesNotMatch(JSON.stringify(body.messages),/README\.md|edit_file|run_command|END_EDIT/);
        }
        const usage={prompt_tokens:12,completion_tokens:4,total_tokens:16,private:'private-marker',
          prompt_tokens_details:{cached_tokens:6,private:'private-marker'}};
        if(request.url==='/recover-text'){
          assert.equal(body.stream,true);
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          response.write('data: '+JSON.stringify({choices:[{index:0,delta:{role:'assistant',content:'Ready'},finish_reason:'stop'}]})+'\n\n');
          response.end('data: '+JSON.stringify({choices:[],usage})+'\n\ndata: [DONE]\n\n');
          return;
        }
        if(body.stream){
          assert.equal(previous,undefined);
          assert.equal(body.stream_options.include_usage,true);
          previous={...body,stream:false};
          delete previous.stream_options;
          response.writeHead(200,{'Content-Type':'text/event-stream'});
          const delta={role:'assistant',content:null,reasoning_content:'private-marker'};
          for(const frame of [{choices:[{index:0,delta,finish_reason:'stop'}]},{choices:[],usage}])
            response.write('data: '+JSON.stringify(frame)+'\n\n');
          response.end('data: [DONE]\n\n');
        }else{
          assert.notDeepEqual(body.messages,previous.messages);
          if(!command)assert.deepEqual(body.messages.slice(1,-1),previous.messages.slice(1,-1));
          if(edit)assert.deepEqual(body.messages[0],previous.messages[0]);
          if(!edit&&!command){
            assert.match(body.messages[0].content,/read-only task/);
            // Compare the complete tool list and any trailing citation guidance.
            const suffix=previous.messages[0].content.split('Available tools: ').at(-1);
            assert.match(suffix,/^\[.*"name":"read_file"/);
            assert.equal(body.messages[0].content.split('available tools: ').at(-1),suffix);
            assert.doesNotMatch(body.messages[0].content,/For edits|run_command|edit_file/);
          }
          assert.deepEqual({...body,messages:previous.messages},previous);
          previous=undefined;
          const content=page?'It returns counter.':command?'RUN ["make","check"]':'ACTION '+JSON.stringify({tool:'read_file',arguments:{path:edit?'checks.mk':'README'}});
          const message={role:'assistant',content:request.url==='/recover-empty'?' \n':content,reasoning_content:'private-marker'};
          const finish_reason=request.url==='/recover-short'?'length':request.url==='/recover-filter'?'content_filter':'stop';
          const send=()=>{
            response.writeHead(200,{'Content-Type':'application/json'});
            response.end(JSON.stringify({choices:[{index:0,finish_reason,message}],usage}));
          };
          if(request.url==='/recover-delayed')setTimeout(send,650);else send();
        }
        return;
      }
      assert.equal(body.model,'fixture-deployment');assert.equal(body.stream,true);assert.equal(body.n,1);
      assert.deepEqual(body.messages,[{role:'user',content:'Protocol fixture'}]);
      assert.equal(body.tools[0].function.name,'read_file');assert.equal(body.tools[0].function.parameters.required[0],'path');
      assert.equal(body.stream_options.include_usage,true);assert.equal(body.max_completion_tokens,64);
      assert.ok(!source.includes('provider-protocol-test-not-a-real-key'),'Credential must not enter model request body');
      if(['/no-id','/duplicate-id','/unsafe-id','/echo-id'].includes(request.url)){
        const id='0123456789abcdef0123456789abcdef';
        if(request.url==='/duplicate-id')response.setHeader('X-Request-ID',[id,id]);
        if(request.url==='/unsafe-id')response.setHeader('X-Request-ID','private-marker');
        if(request.url==='/echo-id')response.setHeader('X-Request-ID',request.headers.authorization);
        response.writeHead(503,{'Content-Type':'application/json'});
        response.end('{"error":{"message":"private-provider-body"}}');
        return;
      }
      const hints = {
        '/delay':[429,'60'], '/date':[503,'Sun, 06 Nov 1994 08:49:37 GMT'],
        '/duplicate':[429,['5','30']], '/invalid':[503,'private-provider-text'],
        '/overflow':[429,'9999999999999999999999999999'], '/unrelated':[401,'60'],
        '/bad-date':[503,'Sun, 31 Feb 2025 00:00:00 GMT']
      };
      if (Object.hasOwn(hints, request.url)) {
        const [status,value]=hints[request.url];
        response.writeHead(status, {'Retry-After':value,'Content-Type':'application/json'});
        response.end(['/delay','/date'].includes(request.url)
          ? JSON.stringify({error:{code:'concurrency_limit_exceeded',message:'private-provider-body'}}) : '');
        return;
      }
      if(request.url==='/http-error'){response.writeHead(429,{'Content-Type':'application/json','X-Request-Id':'0123456789abcdef0123456789abcdef'});response.end('{}');return;}
      if(request.url==='/silent-headers')return;
      const stall=request.url==='/header-stall'||request.url==='/partial-body-stall';
      const correlated=request.url==='/chat'||stall;
      response.writeHead(200,{'Content-Type':'text/event-stream',...(correlated?{'X-Request-Id':'0123456789abcdef0123456789abcdef'}:{})});
      if(request.url==='/slow-output'||request.url==='/comments-only'||request.url==='/cancel-heartbeat'){
        const frame=(content,finish_reason=null)=>'data: '+JSON.stringify({choices:[{index:0,delta:{content},finish_reason}]})+'\n\n';
        response.write(request.url==='/slow-output'?frame('A'):': waiting\n\n');
        const heartbeat=setInterval(()=>response.write(': waiting\n\n'),50);
        const timer=setTimeout(()=>response.end(frame('B','stop')+'data: [DONE]\n\n'),600);
        response.on('close',()=>{clearTimeout(timer);clearInterval(heartbeat);});
        return;
      }
      if(stall) {
        response.flushHeaders();
        if(request.url==='/partial-body-stall') response.write(': private fixture comment\n\ndata: private incomplete frame');
        return;
      }
      if(request.url==='/incomplete') {
        response.end('data: '+JSON.stringify({choices:[{index:0,delta:{content:'partial'}}]})+'\n\n');return;
      }
      // Exceed the native transport read buffer without delivering SSE model data.
      if(request.url==='/chat') response.write(': private fixture comment\n\n'.repeat(2048));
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
  const result=await execute(process.argv[2],[`http://127.0.0.1:${server.address().port}`],{windowsHide:true,timeout:15000}).catch(error=>{throw failure??error;});
  if(failure) throw failure;
  assert.deepEqual(routes,['/plan-ok','/plan-ok','/plan-prose','/plan-prose','/repair-selection','/repair-selection','/repair-draft','/named-test','/named-test','/export-retry','/export-retry','/saved-retry','/saved-retry','/intermediate-success','/compiled-suite','/once-argument','/once-argument','/once-argument','/array-draft','/array-draft','/empty-then-command','/empty-then-command','/empty-then-command','/command-correction','/command-correction','/command-correction','/create-correction','/create-correction','/create-correction','/edit-correction','/edit-correction','/edit-correction','/assess-report','/assess-action','/recover-ok','/recover-ok','/recover-short','/recover-short','/recover-filter','/recover-filter','/recover-delayed','/recover-delayed','/recover-command','/recover-command','/follow-command','/recover-edit','/recover-edit','/recover-page','/recover-page','/recover-empty','/recover-empty','/recover-text','/chat','/unknown','/incomplete','/http-error','/no-id','/duplicate-id','/unsafe-id','/echo-id','/delay','/date','/duplicate','/invalid','/overflow','/unrelated','/bad-date','/cancel-heartbeat','/silent-headers','/comments-only','/slow-output','/header-stall','/partial-body-stall','/json-stall-headers','/json-stall-body']);
  process.stdout.write(result.stdout);
} finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}

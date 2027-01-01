// Synthetic HTTP event fixtures exercise the real native console renderer.
// These assertions do not claim provider inference or rendered editor coverage.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile,spawn} from 'node:child_process';
import {once} from 'node:events';
import {promisify} from 'node:util';

export async function verifyCliUsagePresentation(binary) {
  const execute=promisify(execFile),token='synthetic-cli-usage-auth-'.padEnd(64,'x');
  let fixture;
  const server=createServer((request,response)=>{
    assert.equal(request.method,'GET');assert.equal(request.headers.authorization,'Bearer '+token);
    const url=new URL(request.url,'http://127.0.0.1');let result;
    if(url.pathname==='/v1/runs/root')result={id:'root',session_id:'session',parent_id:'',state:fixture.state,graph_root:!!fixture.children};
    else if(url.pathname==='/v1/health')result={owned_child_observation:false,agent_execution:true};
    else if(url.pathname==='/v1/sessions/session/history')result=[];
    else if(url.pathname==='/v1/runs/root/operations')result=[{id:'op',run_id:'root',tool:'run_process',
      state:'awaiting_approval',arguments_json:JSON.stringify(fixture.plan)}];
    else if(url.pathname==='/v1/graph-runs/root'||url.pathname==='/v1/graph-runs/invocation'){
      const nested=url.pathname.endsWith('/invocation'),leaves={nodes:fixture.children.map(id=>({id,type:'agent',prompt:'Synthetic usage owner'}))},spec=fixture.nested&&!nested?{nodes:[{id:'call',type:'graph',prompt:'Synthetic nested usage',graph_id:'fixture.inner',graph_revision:7,graph_spec:leaves}]}:leaves;
      result={run:{id:nested?'invocation':'root',session_id:'session',parent_id:nested?(fixture.corrupt==='parent'?'foreign':'root'):'',node_id:nested?'call':'',state:fixture.state,graph_root:true},graph_id:nested?'fixture.inner':'fixture.root',graph_revision:nested?(fixture.corrupt==='revision'?8:7):1,checkpoint_revision:1,spec,checkpoint:{nodes:spec.nodes.map(node=>({id:node.id,state:'completed',output:{}}))}};
    }
    else if(url.pathname==='/v1/graph-runs/root/children')result=fixture.nested?[{id:'invocation',session_id:'session',parent_id:'root',node_id:'call',graph_root:true}]:fixture.children.map(id=>({id,session_id:'session',parent_id:'root',node_id:id,graph_root:false}));
    else if(url.pathname==='/v1/graph-runs/invocation/children')result=fixture.children.map(id=>({id,session_id:'session',parent_id:'invocation',node_id:id,graph_root:fixture.corrupt==='role'&&id==='child-a'}));
    else if(url.pathname==='/v1/runs/root/events'||url.pathname==='/v1/graph-runs/root/events')result=fixture.events.filter(e=>e.seq>Number(url.searchParams.get('after')));
    else {response.writeHead(404);response.end('{}');return;}
    response.writeHead(200,{'Content-Type':'application/json'});response.end(JSON.stringify(result));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const invoke=async(mode='human')=>{
    try{return {...await execute(binary,['--port',String(server.address().port),fixture.children?'graph-watch':'watch','root'],{windowsHide:true,timeout:5000,env:{...process.env,XMIND_AUTH_TOKEN:token,XMIND_CLI_OUTPUT:mode}}),code:0};}
    catch(error){if(typeof error.code==='number')return error;throw error;}
  };
  const set=(records,state='completed',children)=>{fixture={events:records.map(([kind,data={},run_id='root'],index)=>({seq:index+1,run_id,kind,data})),state,children};};
  const lines=result=>result.stderr.split(/\r?\n/).filter(line=>line.endsWith(' tokens'));
  try {
    const preview=async(args,invalid=false)=>{
      set([],'running');
      fixture.plan={profile_id:'build',workdir:'src\u202eX',executable:'C:\\Tools\\CTest.exe',arguments:args};
      const child=spawn(binary,['--port',String(server.address().port),'chat'],{windowsHide:true,
        env:{...process.env,XMIND_AUTH_TOKEN:token,XMIND_CLI_OUTPUT:'human'},timeout:5000});
      let log='',sent=false,closed=false;
      child.stdout.resume();
      child.stderr.setEncoding('utf8').on('data',chunk=>{
        log+=chunk;
        if(!sent&&log.includes('/exit to detach.')){
          sent=true;
          if(invalid)child.stdin.write('/allow op\n');
          else child.stdin.end('/exit\n');
        }
        if(invalid&&!closed&&log.includes('No decision sent.')){
          closed=true;child.stdin.end('/exit\n');
        }
      });
      child.stdin.write('/watch root\n');
      const [code]=await once(child,'close');
      assert.equal(code,0,log);assert.ok(sent,log);
      assert.ok(!log.includes(token));
      if(invalid){
        assert.ok(closed,log);assert.match(log,/Approval disabled/);assert.doesNotMatch(log,/Enter \/allow/);
      }else{
        assert.match(log,/Enter \/allow op/);assert.match(log,/src\\u202eX/);assert.doesNotMatch(log,/[\u202e\u007f]/);
      }
      return log;
    };
    const broad=await preview(['-R','one|two','\u007f\u202e']);
    assert.match(broad,/may include extra tests/);assert.match(broad,/\\u007f\\u202e/);
    assert.doesNotMatch(await preview(['--tests-regex','^(one|two)$']),/may include extra tests/);
    assert.match(await preview(['-R','^one|two$']),/may include extra tests/);
    assert.match(await preview(['--tests-regex=one']),/may include extra tests/);
    assert.doesNotMatch(await preview(['-R=^one$']),/may include extra tests/);
    assert.match(await preview(['--rerun-failed','-R','one']),/saved failure list/);
    await preview(['-R',null],true);
    await preview(['abc\0def'],true);
    const final={input_tokens:80,output_tokens:9,total_tokens:100,output_tokens_details:{reasoning_tokens:11},input_tokens_details:{cached_tokens:20}};
    set([
      ['model.text',{text:'Answer begins '}],['model.usage',{input_tokens:70,output_tokens:1}],
      ['model.usage',final],['model.text',{text:'and ends.'}],['model.usage',final],['model.done'],
      ['budget.model_call.finished',{was_started:true}],
      // Equal usage on a distinct response is still printed for that response.
      ['model.text',{text:'Second answer.'}],['model.usage',final],['model.done'],['run.completed']
    ]);
    let result=await invoke();assert.equal(result.code,0,result.stderr);
    assert.equal(result.stdout,'Answer begins and ends.Second answer.');
    assert.deepEqual(lines(result),Array(2).fill('Input 80 · Output 9 · Reasoning 11 · Total 100 · Cached 20 tokens'));
    const raw=await invoke('json');assert.equal(raw.code,0,raw.stderr);assert.deepEqual(raw.stdout.trim().split(/\r?\n/).map(JSON.parse),fixture.events,'NDJSON preserves every supplied event, including duplicates and intermediate usage');assert.equal(raw.stderr,'');

    set([['tool.completed',{name:'edit_file',data:{skipped:'duplicate_edit',new_text:'PRIVATE'}}],['run.completed']]);
    result=await invoke();assert.equal(result.code,0,result.stderr);
    assert.match(result.stderr,/Skipped a duplicate edit/);
    assert.doesNotMatch(result.stderr,/Finished edit_file|PRIVATE/);
    set([['tool.completed',{name:'edit_file',data:{elapsed_ms:5}}],['run.completed']]);
    result=await invoke();assert.equal(result.code,0,result.stderr);
    assert.match(result.stderr,/Finished edit_file/);

    const readId='a'.repeat(32);
    const readReceipt={name:'read_file',activity_id:readId,operation_id:readId,arguments:{path:'PRIVATE'},
      data:{offset:51,lines_read:4,has_more:true,content_sha256:'b'.repeat(64),content:'PRIVATE'}};
    set([['tool.completed',readReceipt],['run.failed',{reason:'provider_http_error',status:503}]],'failed');
    result=await invoke();assert.equal(result.code,1);assert.equal(result.stdout,'');
    assert.match(result.stderr,/Read lines 51–54 · more lines available[\s\S]*Provider HTTP 503/);
    assert.doesNotMatch(result.stderr,/PRIVATE|b{64}/);
    const changed=fields=>({...readReceipt,data:{...readReceipt.data,...fields}});
    set([['tool.completed',changed({lines_read:1,has_more:false})],
      ['tool.failed',readReceipt],['tool.completed',{...readReceipt,operation_id:'c'.repeat(32)}],
      ...[{offset:0},{lines_read:0},{offset:1.5},{lines_read:Number.MAX_SAFE_INTEGER},{content_sha256:'PRIVATE'}]
        .map(fields=>['tool.completed',changed(fields)]),['run.completed']]);
    result=await invoke();assert.equal(result.code,0);
    assert.match(result.stderr,/Read line 51\./);
    assert.equal(result.stderr.match(/Read line/g)?.length,1);
    assert.doesNotMatch(result.stderr,/more lines available|PRIVATE/);

    // Two interleaved graph owners must never overwrite each other's usage.
    set([
      ['model.usage',{input_tokens:10,output_tokens:2},'child-a'],
      ['model.usage',{input_tokens:30,output_tokens:4},'child-b'],
      ['model.usage',{input_tokens:12,output_tokens:3},'child-a'],
      ['model.done',{},'child-b'],['model.done',{},'child-a'],['run.completed']
    ],'completed',['child-a','child-b']);
    result=await invoke();assert.equal(result.code,0,result.stderr);assert.deepEqual(lines(result),['Input 30 · Output 4 tokens','Input 12 · Output 3 tokens']);

    fixture.nested=true;result=await invoke();assert.equal(result.code,0,result.stderr);assert.deepEqual(lines(result),['Input 30 · Output 4 tokens','Input 12 · Output 3 tokens'],'Nested leaf usage must remain scoped to its actual admitted owner');
    const nestedRaw=await invoke('json');assert.equal(nestedRaw.code,0,nestedRaw.stderr);assert.deepEqual(nestedRaw.stdout.trim().split(/\r?\n/).map(JSON.parse),fixture.events,'Recursive graph observation preserves each descendant event');

    for(const corrupt of ['revision','parent','role']){fixture.corrupt=corrupt;const rejected=await invoke('json');assert.equal(rejected.code,1,rejected.stderr);assert.equal(rejected.stdout,'','Invalid nested ownership must reject the batch before emitting events');assert.match(rejected.stderr,/Graph invocation immutable snapshot changed|Invalid graph child role/);}delete fixture.corrupt;

    set([['model.usage',{input_tokens:5}],['budget.model_call.finished',{was_started:true}],['run.failed',{reason:'Fixture provider stopped'}]],'failed');
    result=await invoke();assert.equal(result.code,1);assert.deepEqual(lines(result),['Input 5 tokens']);
    assert.match(result.stderr,/Run failed\./);assert.doesNotMatch(result.stderr,/Fixture provider stopped/,'Unknown backend text must stay private');
    const secret='private-provider-body\x1b[2J';
    for(const [reason,message] of [
      ['browser_check_failed',/browser check failed.*recorded browser result/],
      ['attachment_required',/No file was attached.*Attach.*No model request/],
      ['browser_evidence_missing',/No verified browser result.*Activity/]
    ]){
      set([['run.failed',{reason,private:secret}]],'failed');
      result=await invoke();
      assert.equal(result.code,1);
      assert.equal(result.stdout,'');
      assert.match(result.stderr,message);
      assert.doesNotMatch(result.stderr,/private-provider-body|\x1b/);
    }
    for(const [reason,port,status,message] of [
      ['no_server_in_session',5179,null,/does not own a server on port 5179.*\/server start 5179 \/path PROGRAM/],
      ['already_started_use_status',1024,null,/already running.*\/server status 1024/],
      ['server_not_ready',65535,null,/not ready.*\/server status 65535/],
      ['server_stop_unconfirmed',5179,null,/not confirmed.*\/server status 5179/],
      ['server_browser_disabled',5179,null,/browser check.*\/server status 5179/],
      ['port_in_use',5179,null,/port 5179.*unused port/],
      ['server_http_error',5179,404,/port 5179.*HTTP 404.*path/],
      ['server_http_error',secret,secret,/requested port.*unsuccessful response/],
      ['server_http_error',65536,600,/requested port.*unsuccessful response/],
      ['server_exited',5179,null,/port 5179.*exited.*output/],
      ['server_command_restricted',null,null,/restrictions.*No action ran/],
      ['server_commands_disabled',null,null,/disabled.*--web-commands approved/],
      ['server_invalid_command',null,null,/1024 to 65535/],
      ['server_request_failed',null,null,/recorded operation/],
      ['invalid_page_path',null,null,/single slash/],
      ...[secret,1023,65536,-1,5179.3,'5179',1e30,{},null].map(port=>
        ['server_not_ready',port,null,/requested port.*\/server status PORT/])
    ]){
      set([['run.failed',{reason,port,status,message:secret}]],'failed');
      result=await invoke();
      assert.equal(result.code,1);assert.equal(result.stdout,'');
      assert.match(result.stderr,message);
      assert.doesNotMatch(result.stderr,/private-provider-body|\x1b/);
    }
    for(const [action_error,content_state,message] of [
      ['empty','empty',/empty string/],['empty','null',/null content/],
      ['empty','missing',/omitted the content field/],['empty','whitespace',/only whitespace/],
      ['empty',secret,/no usable text/],['output_limit','empty',/output limit/],
      ['invalid_edit',secret,/malformed edit/],['missing_plan',secret,/required plan/],
      ['invalid_sequence',secret,/action sequence/],['invalid_block',secret,/action block/],
      ['invalid_action',secret,/malformed action/],['missing_field',secret,/required field/],
      [secret,'empty',/incomplete reply/],[{},null,/incomplete reply/]
    ]){
      set([['run.failed',{reason:'provider_incomplete_action',action_error,content_state,private:secret}]],'failed');
      result=await invoke();assert.equal(result.code,1);assert.equal(result.stdout,'');
      assert.match(result.stderr,message);assert.match(result.stderr,/earlier actions/);
      assert.doesNotMatch(result.stderr,/private-provider-body|\x1b/);
      if(action_error!=='empty')assert.doesNotMatch(result.stderr,/empty string/);
    }
    for(const [protocol_error_code,message] of [
      ['chat_concurrency_limit',/concurrency limit/],['chat_quota_exhausted',/quota/],
      ['chat_rate_limit',/rate limit/],['chat_authentication',/credentials/],
      ['chat_model_unavailable',/model is unavailable/],['chat_context_limit',/context limit/],
      ['chat_tool_truncated',/truncated tool call/],[secret,/invalid response/]
    ]){
      set([['run.failed',{reason:'provider_protocol_error',protocol_error_code,private:secret}]],'failed');
      result=await invoke();assert.equal(result.code,1);assert.equal(result.stdout,'');
      assert.match(result.stderr,message);assert.doesNotMatch(result.stderr,/private-provider-body|\x1b/);
    }
    set([['agent.incomplete_action_retry',{rejected_attempt:'1'.repeat(32),action_error:'empty',retry_format:'json'}],
      ['model.usage',{prompt_tokens:1721,completion_tokens:41,prompt_tokens_details:{cached_tokens:0}}],
      ['run.failed',{reason:'provider_incomplete_action',action_error:'empty',content_state:'empty'}]],'failed');
    result=await invoke();assert.equal(result.code,1);
    assert.match(result.stderr,/Incomplete reply skipped.*empty.*[Rr]etrying/);
    assert.match(result.stderr,/Output tokens can still count/);assert.match(result.stderr,/Output 41/);
    for(const [status,provider_error_code,message,retry_at_ms,expected] of [
      [429,'insufficient_quota',/Quota exhausted/,0,'1970-01-01 00:00:00.000 UTC'],
      [429,'concurrency_limit_exceeded',/Concurrency limit reached/,60000,'1970-01-01 00:01:00.000 UTC'],
      [503,'concurrency_limit_exceeded',/Service unavailable/],
      [429,'rate_limit_exceeded',/Rate limit reached/,Date.UTC(2028,1,29,3,4,5,6),'2028-02-29 03:04:05.006 UTC'],
      [503,'model_unavailable',/Model unavailable/,253402300799999,'9999-12-31 23:59:59.999 UTC'],
      [503,secret,/Service unavailable/,253402300800000],
      [429,'model_unavailable',/Check request limits/,-1],
      [429,secret,/Check request limits/,'60'],
      [401,'invalid_api_key',/Authentication failed/,60000],
      [403,secret,/Access denied/],
      [400,'context_length_exceeded',/Context limit exceeded/],
      [404,'model_not_found',/Model not found/],
      [501,'unsupported_capability',/Unsupported capability/],
      [500,secret,/Check the provider configuration/]
    ]){
      set([['run.failed',{reason:'provider_http_error',status,provider_error_code,retry_at_ms,body:secret}]],'failed');
      result=await invoke();assert.equal(result.code,1);assert.equal(result.stdout,'');
      assert.ok(result.stderr.includes('Provider HTTP '+status+'.'));assert.match(result.stderr,message);
      assert.match(result.stderr,/Review earlier actions before retrying\. No automatic retry is scheduled\./);
      assert.doesNotMatch(result.stderr,/private-provider-body|\x1b/);
      if(expected)assert.ok(result.stderr.includes('no retry before '+expected+'.'),result.stderr);
      else assert.doesNotMatch(result.stderr,/no retry before/);
    }
    set([['model.usage',{output_tokens:3}],['run.failed',{reason:'Fixture provider stopped before model.done'}]],'failed');
    result=await invoke();assert.equal(result.code,1);assert.deepEqual(lines(result),['Output 3 tokens']);
    set([['model.usage',{total_tokens:7}]],'cancelled');
    result=await invoke();assert.equal(result.code,2);assert.deepEqual(lines(result),['Total 7 tokens']);assert.match(result.stderr,/Run cancelled/);

    set([
      ['model.usage',{input_tokens:0,output_tokens:0,input_tokens_scope:'uncached',cache_read_input_tokens:0,cache_creation_input_tokens:4}],['model.done'],
      ['model.usage',{prompt_tokens:9,completion_tokens:2,completion_tokens_details:{reasoning_tokens:1}}],['model.done'],
      ['model.usage',{output_tokens:1,thoughtsTokenCount:3}],['model.done'],
      ['model.usage',{input_tokens:-1,output_tokens:'9',total_tokens:1.5,cached_tokens:'4'}],['model.done'],
      ['model.usage',{input_tokens:2**63}],['model.done'],
      ['model.usage',{}],['model.done'],['model.done'],['run.completed']
    ]);
    result=await invoke();assert.equal(result.code,0,result.stderr);assert.deepEqual(lines(result),['Input (uncached) 0 · Output 0 · Cached 0 · Cache write 4 tokens','Input 9 · Output 2 · Reasoning 1 tokens','Output 1 · Reasoning 3 tokens']);assert.doesNotMatch(result.stderr,/Total /,'Missing totals are not computed');
    console.log('Native console usage presentation passed: synthetic snapshots, response/owner boundaries, failure/cancellation, missing/invalid counts, unchanged NDJSON.');
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}

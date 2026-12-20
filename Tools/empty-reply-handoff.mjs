// Isolated TLS peer for the production CantorServe text adapter. The Mac
// fixture transport only connects to loopback. Linux runs in a diskless VM.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,copyFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,basename} from 'node:path';

const model='gpt-oss-120b-4080x2';
const answer='Recovered from the empty response.';
const usage={prompt_tokens:12,completion_tokens:4,total_tokens:16,prompt_tokens_details:{cached_tokens:6}};
const target='empty-reply-must-not-exist.txt';
export async function emptyFixture(root,local,program,short){
  if(local){
    assert.equal(process.platform,'darwin');
    assert.equal(basename(program),'xmind-empty-only');
  }else{
    assert.equal(process.platform,'linux');assert.equal(process.ppid,1);
    copyFileSync('/outage.crt','/etc/ssl/certs/ca-certificates.crt');
    writeFileSync('/etc/hosts','127.0.0.1 localhost serve.cantorai.com\n');
  }
  assert.ok(!existsSync(join(root,target)));
  const auth=randomBytes(32).toString('hex'),key=randomBytes(32).toString('hex');
  const release=Promise.withResolvers(),pending=Promise.withResolvers();
  let port,calls=0,failure,session,run,resume,cut;
  const initial=[];
  const peer=createServer(local?.tls??{key:readFileSync('/outage.key'),cert:readFileSync('/outage.crt')},
    (req,res)=>respond(req,res).catch(e=>{failure??=e;pending.reject(e);res.destroy();}));
  pending.promise.catch(()=>{});
  async function respond(req,res){
    assert.ok(req.headers.authorization==='Bearer '+key);
    if(req.method==='GET'&&req.url==='/v1/models'){
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({object:'list',data:[{id:model,object:'model'}]}));return;
    }
    assert.equal(req.url,'/v1/chat/completions');
    let text='';for await(const chunk of req)text+=chunk;
    const body=JSON.parse(text);
    assert.equal(body.model,model);assert.ok(!body.tools);
    assert.ok(++calls<=2);
    console.error('EMPTY ATTEMPT',calls,body.stream?'stream':'document');
    if(calls===1){
      assert.equal(body.stream,true);
      res.writeHead(200,{'Content-Type':'text/event-stream','X-Request-ID':'empty-one'});
      for(const frame of [{choices:[{index:0,delta:{role:'assistant',content:''},finish_reason:null}]},
        {choices:[{index:0,delta:{},finish_reason:'stop'}]},{choices:[],usage}])
        res.write('data: '+JSON.stringify(frame)+'\n\n');
      res.end('data: [DONE]\n\n');return;
    }
    assert.ok(!body.stream&&!body.stream_options);
    pending.resolve();
    await release.promise;
    res.writeHead(200,{'Content-Type':'application/json','X-Request-ID':'empty-two'});
    const content=short?'CREATE '+target+'\nnever execute\nEND_CREATE':answer;
    res.end(JSON.stringify({choices:[{index:0,message:{role:'assistant',content},finish_reason:short?'length':'stop'}],usage}));
  }
  peer.listen(local?56387:443,'127.0.0.1');
  await once(peer,'listening');
  const scoped=['--workspace',root];
  function cli(args,extra={}){
    return spawn(program,['--port',port,...args],{cwd:root,env:{...process.env,XMIND_AUTH_TOKEN:auth,...extra}});
  }
  async function collect(args,expected=0,extra={}){
    const child=cli(args,extra),exit=once(child,'close');
    let out='',err='';child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>err+=c);child.stdin.end();
    const [code]=await exit;
    assert.ok(![key,auth].some(s=>(out+err).includes(s)));
    if(code!==expected)console.error('CLI exit',args[0],code,err.slice(0,140));
    assert.equal(code,expected);
    if(!args.includes('--jsonl'))return [JSON.parse(out)];
    return out.trim()?out.trim().split(/\r?\n/).map(line=>JSON.parse(line)):[];
  }
  const watch=seq=>collect([...scoped,'watch',run,'--after',String(seq),'--jsonl','--diagnostics'],short?1:0);
  return {
    auth,base:'https://serve.cantorai.com/v1',
    get failure(){return failure;},
    async configure(owner){
      let output='';
      for await(const chunk of owner.stdout.iterator({destroyOnReturn:false})){
        output+=chunk;
        port=output.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/)?.[1];
        if(port){owner.stdout.resume();break;}
      }
      assert.ok(port);
      await collect(['save-profile','handoff','openai.compatible',model,'0','TEST_KEY','--activate'],0,{TEST_KEY:key});
      const child=cli(['exec',...scoped,'--stdin','--jsonl','--protocol','1','--diagnostics']);
      const done=once(child,'close');
      child.stdin.end(JSON.stringify({request_id:'empty-reply-check',prompt:'Reply with a short status update. No changes needed.'}));
      child.stderr.on('data',()=>{});
      for await(const line of createInterface({input:child.stdout})){
        const row=JSON.parse(line);
        initial.push(row);
        if(row.kind==='agent.incomplete_action_retry'){
          cut=row.seq;run=row.run_id;session=row.session_id;
          assert.ok(child.kill('SIGTERM'));break;
        }
      }
      const [,signal]=await done;
      assert.equal(signal,'SIGTERM','Only the disconnected exec observer should terminate');
      assert.ok(cut&&run&&session,'Missing retry before CLI disconnected');
      await Promise.race([pending.promise,new Promise((_,reject)=>
        setTimeout(()=>reject(Error('No fallback request')),10000).unref())]);
      resume=watch(cut);resume.catch(e=>{failure??=e;});
      console.error('EMPTY RESUME',session,run,cut);
    },
    changeDuringReview(mode){assert.equal(mode,'empty');assert.equal(calls,2);release.resolve();},
    dispose(){release.resolve();peer.close();peer.closeAllConnections();},
    async close(){
      try{
        if(failure)throw failure;
        const suffix=await resume,rows=[...initial,...suffix];
        assert.equal(calls,2);
        const of=kind=>rows.filter(row=>row.kind===kind);
        assert.ok(rows.every((r,i)=>r.run_id===run&&r.session_id===session&&r.seq>(rows[i-1]?.seq??0)));
        assert.equal(rows.filter(r=>['run.completed','run.failed','run.cancelled'].includes(r.kind)).length,1);
        assert.equal(rows.at(-1).kind,short?'run.failed':'run.completed');
        const attempts=of('budget.model_call.started').map(r=>r.payload.attempt_id);
        assert.equal(attempts.length,2);assert.equal(new Set(attempts).size,2);
        for(const id of attempts)assert.match(id,/^[0-9a-f]{32}$/);
        assert.deepEqual(of('budget.model_call.finished').map(r=>r.payload.attempt_id),attempts);
        const retry=of('agent.incomplete_action_retry');
        assert.equal(retry.length,1);assert.equal(retry[0].payload.rejected_attempt,attempts[0]);
        assert.equal(retry[0].payload.retry_format,'json');assert.equal(retry[0].payload.action_error,'empty');
        const charges=of('model.usage').map(r=>r.payload);
        assert.deepEqual(charges.map(v=>[v.prompt_tokens,v.completion_tokens,v.prompt_tokens_details.cached_tokens]),[[12,4,6],[12,4,6]]);
        const stable=list=>list.map(r=>[r.seq,r.kind,r.payload]);
        assert.deepEqual(stable(await watch(0)),stable(rows));
        assert.deepEqual(await watch(rows.at(-1).seq),[]);
        const [report]=await collect([...scoped,'usage',session,'--limits','--timing','--diagnostics','--json']);
        assert.deepEqual(report.turns.map(t=>t.requests.map(r=>[r.input,r.output,r.cache])),[[[12,4,6],[12,4,6]]]);
        assert.deepEqual(['input','output','cache','total'].map(k=>report.summary[k].value),[24,8,12,32]);
        const db=new DatabaseSync(local?.db??'/tmp/state.sqlite',{readOnly:true});
        try{
          for(const [table,n] of [['runs',1],['sessions',1],['operations',0],["messages where role='user'",1]])
            assert.equal(db.prepare('select count(*) n from '+table).get().n,n,table);
          assert.equal(db.prepare("select count(*) n from events where kind='tool.started'").get().n,0);
          const last=db.prepare("select kind,payload from events where run_id=? order by seq desc limit 1").get(run);
          assert.equal(last.kind,rows.at(-1).kind);
          if(short){
            const failure=JSON.parse(last.payload);
            assert.equal(failure.reason,'provider_incomplete_action');
            assert.equal(failure.action_error,'output_limit');
          }
        }finally{db.close();}
        assert.ok(!existsSync(join(root,target)));
        console.error('EMPTY JOURNAL PASS',short?'short':'success',session,run);
      }finally{this.dispose();}
    }
  };
}

export async function emptyEdge(chromium,port,short,release){
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-mock-keychain']});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:920}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.name));
    p.setDefaultTimeout(13000);
    await p.goto('http://127.0.0.1:'+port+'/ui/');
    const q=id=>p.locator('#'+id);
    await q('details-activity').click();
    await p.locator('.activity-recovery').filter({hasText:'requested a complete reply'}).waitFor();
    const session=await q('sessions').inputValue(),run=await q('runs').inputValue();
    assert.ok(session&&run);
    console.log('EMPTY LIVE RETRY',session,run);
    await release();
    for(const reload of [false,true]){
      if(reload)await p.reload();
      if(short)await q('run-failure').filter({hasText:/output limit/i}).waitFor();
      else await q('history').getByText(answer).first().waitFor();
      await q('status').filter({hasText:short?/^failed$/:/^completed$/}).waitFor({state:'attached'});
      assert.equal(await q('sessions').inputValue(),session);
      assert.equal(await q('runs').inputValue(),run);
      await q('details-metrics').click();
      const panel=q('inspector-metrics');
      await panel.locator('.session-stat-grid').first().waitFor();
      const {checkTokenRows}=await import('./source-handoff.mjs');
      await checkTokenRows(p,[[[12,4,6],[12,4,6]]]);
      const table=panel.locator('details.turn-usage');
      const statuses=await table.locator('.request-meta').allInnerTexts();
      assert.match(statuses[0],/Retried/);
      assert.match(statuses[1],short?/Failed/:/Completed/);
    }
    assert.deepEqual(errors,[]);
    console.log('EMPTY EDGE PASS',short?'short':'success',session,run);
  }finally{await browser.close();}
}

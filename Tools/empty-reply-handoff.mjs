// Isolated TLS peer for the production CantorServe text adapter. The Mac
// fixture transport only connects to loopback. Linux runs in a diskless VM.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,copyFileSync,writeFileSync,existsSync,lstatSync,unlinkSync} from 'node:fs';
import {join,basename} from 'node:path';

const buildPrompt='Build a small C++17 doubling program in xmproof.cpp with built-in tests. Compile it as xmproof, run its tests and demonstrate an example with 21.';
const source='#include <cstdio>\n#include <cstdlib>\nint twice(int n){return n*2;}\nint main(int argc,char** argv){if(argc==1)return twice(5)!=10;std::printf("%d\\n",twice(std::atoi(argv[1])));}\n';
const compiler=['g++','-std=c++17','xmproof.cpp','-o','xmproof'];
const steps=[null,'CREATE xmproof.cpp\n'+source+'END_CREATE','',compiler,['./xmproof'],['./xmproof','21'],['./xmproof'],'Tests passed. Doubling 21 produced 42.'];
const model='gpt-oss-120b-4080x2';
const path='empty-value.cpp',before='int value = 1;\n',after='int value = 2;\n';
const timeoutPrompt='Reply with a short status update. No changes needed.';
const readPrompt='Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.';
function scenario(mode){
  if(mode==='empty-read-idle')return {readIdle:true,count:2,answer:'The target is es2016 and the module is esnext.'};
  if(mode==='empty-timeout')return {timeout:true,count:2,answer:'Recovered after the first output timeout.'};
  assert.match(mode,/^empty(?:-build|-short|-edit(?:-short|-failed|-disconnect)?)?$/);
  const edit=mode.startsWith('empty-edit'),short=mode.endsWith('-short'),again=mode.endsWith('-failed');
  const build=mode==='empty-build',count=build?steps.length-1:edit?3:2,disconnect=mode.endsWith('-disconnect');
  const expected=Array.from({length:count},()=>[12,4,6]);
  if(disconnect)expected[count-1]=[null,null,null];
  return {build,retryIndex:build?1:count-2,edit,short,again,disconnect,failed:short||again||disconnect,count,expected,
    answer:build?steps.at(-1):edit?'Updated the value. Verification was not run.':'Recovered from the empty response.'};
}
const usage={prompt_tokens:12,completion_tokens:4,total_tokens:16,prompt_tokens_details:{cached_tokens:6}};
const target='empty-reply-must-not-exist.txt';
export async function emptyFixture(root,local,program,mode){
  const {readIdle,timeout,build,retryIndex,edit,short,again,disconnect,failed,count,expected,answer}=scenario(mode);
  if(local){
    assert.equal(process.platform,'darwin');
    assert.equal(basename(program),'xmind-empty-only');
  }else{
    assert.equal(process.platform,'linux');assert.equal(process.ppid,1);
    copyFileSync('/outage.crt','/etc/ssl/certs/ca-certificates.crt');
    writeFileSync('/etc/hosts','127.0.0.1 localhost serve.cantorai.com\n');
  }
  if(readIdle){
    assert.ok(!local);
    writeFileSync(join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'es2016',module:'esnext'}}),{flag:'wx'});
  }
  assert.ok(!existsSync(join(root,target)));
  if(build){
    for(const name of ['xmproof','xmproof.cpp'])assert.equal(lstatSync(join(root,name),{throwIfNoEntry:false}),undefined);
    local?.files.set('xmproof.cpp',[source]);
  }
  if(edit){
    writeFileSync(join(root,path),before,{flag:'wx'});
    local?.files.set(path,[before,after]);
  }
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
    assert.ok(++calls<=count);
    console.error('EMPTY ATTEMPT',calls,body.stream?'stream':'document');
    if(readIdle){
      assert.equal(body.stream,true);
      assert.ok(body.messages.some(m=>m.content.includes('es2016')&&m.content.includes('esnext')));
      if(calls===1){
        res.writeHead(200,{'Content-Type':'text/event-stream'});
        res.write(': waiting\n\n');
        return;
      }
    }
    if(timeout){
      assert.equal(body.stream,true);
      assert.ok(body.messages.at(-1).content.includes(timeoutPrompt));
      if(calls===1){
        res.writeHead(200,{'Content-Type':'text/event-stream'});
        const pulse=()=>res.write(': waiting\n\n');
        pulse();
        const timer=setInterval(pulse,10000);
        res.on('close',()=>clearInterval(timer));
        return;
      }
    }
    if(edit&&calls>1){
      assert.equal(readFileSync(join(root,path),'utf8'),after);
      const message=body.messages.at(-1).content;
      assert.ok(message.includes('The file change was saved. Do not repeat it or run commands.'));
      assert.equal(message.includes('The earlier save still stands.'),calls===count);
    }
    let proposal;
    if(build){
      if(calls>1)assert.equal(readFileSync(join(root,'xmproof.cpp'),'utf8'),source);
      if(calls===3){
        assert.match(body.messages[0].content,/newly saved source/);
        assert.ok(body.messages.some(m=>m.role==='user'&&m.content.includes(buildPrompt)));
        assert.match(body.messages.at(-1).content,/RUN \[/);
        assert.doesNotMatch(body.messages.at(-1).content,/ACTION/);
      }
      proposal=Array.isArray(steps[calls])?'RUN '+JSON.stringify(steps[calls]):steps[calls];
    }
    if(calls!==retryIndex+2 && !(build&&calls===4)){
      const content=timeout||readIdle?answer:build?proposal:edit&&calls===1?'EDIT '+path+'\nOLD\n'+before+'NEW\n'+after+'END_EDIT':'';
      assert.equal(body.stream,true);
      res.writeHead(200,{'Content-Type':'text/event-stream','X-Request-ID':'empty-'+calls});
      for(const frame of [{choices:[{index:0,delta:{role:'assistant',content},finish_reason:null}]},
        {choices:[{index:0,delta:{},finish_reason:'stop'}]},{choices:[],usage}])
        res.write('data: '+JSON.stringify(frame)+'\n\n');
      res.end('data: [DONE]\n\n');return;
    }
    assert.ok(!body.stream&&!body.stream_options);
    if(calls===retryIndex+2){
      pending.resolve();
      await release.promise;
    }
    if(disconnect){res.destroy();return;}
    res.writeHead(200,{'Content-Type':'application/json','X-Request-ID':'empty-'+calls});
    const content=build?proposal:again?'':!short?answer:edit?'EDIT '+path+'\nOLD\n'+after+'NEW\nint value = 3;\nEND_EDIT':
      'CREATE '+target+'\nnever execute\nEND_CREATE';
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
  const watch=seq=>collect([...scoped,'watch',run,'--after',String(seq),'--jsonl','--diagnostics'],failed||timeout?1:0);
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
      child.stdin.end(JSON.stringify({request_id:'empty-reply-check',prompt:readIdle?readPrompt:build?buildPrompt:edit?'Edit only empty-value.cpp. Change the value from 1 to 2. Do not run commands.':timeoutPrompt}));
      child.stderr.on('data',()=>{});
      for await(const line of createInterface({input:child.stdout})){
        const row=JSON.parse(line);
        initial.push(row);
        if(!edit&&!build&&row.kind===(timeout||readIdle?'budget.model_call.started':'agent.incomplete_action_retry')){
          cut=row.seq;run=row.run_id;session=row.session_id;
          assert.ok(child.kill('SIGTERM'));break;
        }
      }
      const [code,signal]=await done;
      if(edit||build){
        assert.equal(code,4);
        const approval=initial.find(r=>r.kind==='operation.awaiting_approval');
        assert.ok(approval);
        cut=initial.at(-1).seq;run=approval.run_id;session=approval.session_id;
        if(build)assert.ok(!existsSync(join(root,'xmproof.cpp')));
        else assert.equal(readFileSync(join(root,path),'utf8'),before);
      }else{
        assert.equal(signal,'SIGTERM','Only the disconnected exec observer should terminate');
        assert.ok(cut&&run&&session,'Missing retry before CLI disconnected');
      }
      resume=watch(cut);resume.catch(e=>{failure??=e;});
      console.error('EMPTY RESUME',session,run,cut);
    },
    async changeDuringReview(action){
      assert.equal(action,'empty');
      await Promise.race([pending.promise,new Promise((_,reject)=>
        setTimeout(()=>reject(Error('No fallback request')),10000).unref())]);
      assert.equal(calls,retryIndex+2);release.resolve();
    },
    dispose(){release.resolve();peer.close();peer.closeAllConnections();},
    async close(){
      try{
        if(failure)throw failure;
        assert.equal(calls,count);
        const suffix=await resume,rows=[...initial,...suffix];
        const of=kind=>rows.filter(row=>row.kind===kind);
        assert.ok(rows.every((r,i)=>r.run_id===run&&r.session_id===session&&r.seq>(rows[i-1]?.seq??0)));
        assert.equal(rows.filter(r=>['run.completed','run.failed','run.cancelled'].includes(r.kind)).length,1);
        if(readIdle){
          assert.equal(rows.at(-1).kind,'run.completed');
          assert.equal(of('budget.model_call.started').length,2);
          const retry=of('agent.read_answer_retry');
          assert.equal(retry.length,1);
          assert.equal(retry[0].payload.timeout_kind,'idle');
          assert.equal(retry[0].payload.rejected_attempt,of('budget.model_call.started')[0].payload.attempt_id);
          const [report]=await collect([...scoped,'usage',session,'--limits','--timing','--diagnostics','--json']);
          assert.equal(report.turns.length,1);
          const {requests}=report.turns[0];
          assert.equal(requests.length,2);
          const [lost,reply]=requests;
          assert.equal(lost.retry_reason,'read_answer_timeout');
          assert.equal(lost.timeout_kind,'idle');
          assert.equal(lost.idle_ms,60000);
          assert.ok(lost.ms>=lost.idle_ms);
          assert.equal(lost.input??null,null);
          assert.deepEqual([reply.input,reply.output,reply.cache],[12,4,6]);
          const db=new DatabaseSync('/tmp/state.sqlite',{readOnly:true});
          try{
            assert.equal(db.prepare('select count(*) n from operations').get().n,0);
            const tools=db.prepare("select payload from events where kind='tool.started'").all();
            assert.deepEqual(tools.map(row=>JSON.parse(row.payload).name),['read_file']);
          }finally{db.close();}
          console.error('EMPTY JOURNAL PASS',mode,session,run);
          return;
        }
        if(timeout){
          assert.equal(rows.at(-1).kind,'run.failed');
          assert.equal(of('agent.incomplete_action_retry').length,0);
          assert.equal(of('budget.model_call.started').length,1);
          const db=new DatabaseSync(local?.db??'/tmp/state.sqlite',{readOnly:true});
          try{
            const runs=db.prepare('select id,session_id,state from runs order by rowid').all();
            assert.deepEqual(runs.map(r=>[r.session_id,r.state]),[[session,'failed'],[session,'completed']]);
            assert.equal(runs[0].id,run);
            assert.equal(db.prepare('select count(*) n from operations').get().n,0);
            const event=JSON.parse(db.prepare("select payload from events where run_id=? and kind='run.failed'").get(run).payload);
            assert.equal(event.reason,'provider_timeout');
            assert.equal(event.received_output,false);
            assert.equal(event.deadline_ms,300000);
            assert.ok(event.elapsed_ms>=300000);
            const [report]=await collect([...scoped,'usage',session,'--limits','--timing','--diagnostics','--json']);
            assert.deepEqual(report.turns.map(t=>t.requests.length),[1,1]);
            const [first,second]=report.turns.map(t=>t.requests[0]);
            assert.equal(first.failure,'provider_timeout');
            assert.deepEqual([second.input,second.output,second.cache],[12,4,6]);
            console.error('TIMEOUT RECOVERY PASS',event.elapsed_ms,runs[1].id);
          }finally{db.close();}
          console.error('EMPTY JOURNAL PASS',mode,session,run);
          return;
        }
        assert.equal(rows.at(-1).kind,failed?'run.failed':'run.completed');
        const attempts=of('budget.model_call.started').map(r=>r.payload.attempt_id);
        assert.equal(attempts.length,count);assert.equal(new Set(attempts).size,count);
        for(const id of attempts)assert.match(id,/^[0-9a-f]{32}$/);
        assert.deepEqual(of('budget.model_call.finished').map(r=>r.payload.attempt_id),attempts);
        const retry=of('agent.incomplete_action_retry');
        assert.equal(retry.length,1);assert.equal(retry[0].payload.rejected_attempt,attempts[retryIndex]);
        assert.equal(retry[0].payload.retry_format,'json');assert.equal(retry[0].payload.action_error,'empty');
        const charges=of('model.usage').map(r=>r.payload);
        assert.deepEqual(charges.map(v=>[v.prompt_tokens,v.completion_tokens,v.prompt_tokens_details.cached_tokens]),disconnect?expected.slice(0,-1):expected);
        const stable=list=>list.map(r=>[r.seq,r.kind,r.payload]);
        assert.deepEqual(stable(await watch(0)),stable(rows));
        assert.deepEqual(await watch(rows.at(-1).seq),[]);
        const [report]=await collect([...scoped,'usage',session,'--limits','--timing','--diagnostics','--json']);
        assert.deepEqual(report.turns.map(t=>t.requests.map(r=>[r.input??null,r.output??null,r.cache??null])),[expected]);
        assert.deepEqual(['input','output','cache','total'].map(k=>report.summary[k].value),[12,4,6,16].map(n=>n*(count-Number(disconnect))));
        if(disconnect){
          const last=report.turns[0].requests.at(-1);
          assert.equal(last.status,'failed');
          assert.equal(last.failure,'provider_transport_error');
          assert.equal(report.summary.cache_rate_requests,count-1);
        }
        const db=new DatabaseSync(local?.db??'/tmp/state.sqlite',{readOnly:true});
        try{
          for(const [table,n] of [['runs',1],['sessions',1],['operations',build?4:Number(edit)],["messages where role='user'",1]])
            assert.equal(db.prepare('select count(*) n from '+table).get().n,n,table);
          if(build){
            const ops=db.prepare('select id,tool,state,decision_actor,result from operations where run_id=? order by rowid').all(run);
            assert.deepEqual(ops.map(o=>o.tool),['create_file','run_process','run_process','run_process']);
            assert.ok(ops.every(o=>o.state==='succeeded'&&o.decision_actor==='local-owner'));
            assert.equal(of('operation.awaiting_approval').length,4);
            const exits=ops.slice(1).map(o=>JSON.parse(o.result));
            assert.deepEqual(exits.map(r=>r.exit_code),[0,0,0]);
            assert.equal(exits[2].stdout.data,'42\n');
            const skipped=db.prepare("select payload from events where run_id=? and kind='agent.command_repeat_skipped'").all(run);
            assert.deepEqual(skipped.map(r=>JSON.parse(r.payload)),[{previous_operation_id:ops[2].id,previous_exit_code:0}]);
            const binary=join(root,'xmproof'),stat=lstatSync(binary);
            assert.ok(stat.isFile()&&stat.nlink===1);
            if(local)unlinkSync(binary);
            console.error('EMPTY BUILD PASS',ops.map(o=>o.id).join(' '));
          }else if(edit){
            assert.equal(readFileSync(join(root,path),'utf8'),after);
            assert.equal(of('operation.awaiting_approval').length,1);
            assert.deepEqual(db.prepare("select payload from events where run_id=? and kind='tool.started' order by seq")
              .all(run).map(row=>JSON.parse(row.payload)).map(tool=>[tool.name,tool.arguments.path]),
              [['read_file',path],['edit_file',path]]);
            const op=db.prepare('select state,tool,decision_actor,arguments from operations where run_id=?').get(run);
            assert.deepEqual([op.state,op.tool,op.decision_actor],['succeeded','replace_file','local-owner']);
            const args=JSON.parse(op.arguments);
            assert.deepEqual([args.before_content,args.after_content],[before,after]);
          }else assert.equal(of('tool.started').length,0);
          const last=db.prepare("select kind,payload from events where run_id=? order by seq desc limit 1").get(run);
          assert.equal(last.kind,rows.at(-1).kind);
          if(failed){
            const failure=JSON.parse(last.payload);
            assert.equal(failure.reason,disconnect?'provider_transport_error':'provider_incomplete_action');
            if(!disconnect)assert.equal(failure.action_error,again?'empty':'output_limit');
          }
        }finally{db.close();}
        assert.ok(!existsSync(join(root,target)));
        console.error('EMPTY JOURNAL PASS',mode,session,run);
      }finally{this.dispose();}
    }
  };
}

export async function emptyEdge(chromium,port,mode,release){
  const {readIdle,timeout,build,retryIndex,edit,failed,again,disconnect,expected,answer}=scenario(mode);
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-mock-keychain']});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:920}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.name));
    p.setDefaultTimeout(13000);
    await p.goto('http://127.0.0.1:'+port+'/ui/');
    const q=id=>p.locator('#'+id);
    if(readIdle){
      await q('history').getByText(answer,{exact:true}).first().waitFor({timeout:75000});
      const session=await q('sessions').inputValue(),run=await q('runs').inputValue();
      assert.ok(session&&run);
      for(const reload of [false,true]){
        if(reload)await p.reload();
        await q('history').getByText(answer,{exact:true}).first().waitFor();
        await q('details-metrics').click();
        for(const root of [q('history'),q('inspector-metrics')]){
          const rows=root.locator('.request-meta');
          await rows.first().waitFor({state:'attached'});
          const labels=await rows.allTextContents();
          assert.equal(labels.length,2);
          assert.match(labels[0],/Retried · Network idle limit reached after .*Retried with tools disabled/);
          assert.match(labels[1],/Completed/);
          assert.doesNotMatch(labels[1],/limit reached/);
        }
        assert.equal(await q('sessions').inputValue(),session);
        assert.equal(await q('runs').inputValue(),run);
      }
      assert.deepEqual(errors,[]);
      console.log('EMPTY EDGE PASS',mode,session,run);
      return;
    }
    if(timeout){
      const draft=p.getByRole('button',{name:'Draft retry',exact:true});
      await draft.waitFor({timeout:330000});
      const session=await q('sessions').inputValue(),run=await q('runs').inputValue();
      assert.ok(session&&run);
      await p.reload();
      await draft.waitFor();
      await q('copy-timeout-report').waitFor();
      assert.match(await q('turn-deadline-note').innerText(),/first output limit of 300s/);
      assert.equal(await q('prompt').inputValue(),'');
      await draft.click();
      assert.equal(await q('prompt').inputValue(),timeoutPrompt);
      assert.equal(await q('runs').inputValue(),run);
      await q('send').click();
      for(const reload of [false,true]){
        if(reload)await p.reload();
        await q('history').getByText(answer,{exact:true}).first().waitFor();
        await q('status').filter({hasText:/^completed$/}).waitFor({state:'attached'});
        assert.equal(await q('sessions').inputValue(),session);
        assert.notEqual(await q('runs').inputValue(),run);
      }
      assert.deepEqual(errors,[]);
      console.log('EMPTY EDGE PASS',mode,session,run);
      return;
    }
    async function approve(argv){
      const review=p.getByRole('button',{name:'Review pending action',exact:true}).first();
      await review.waitFor();
      await p.reload();
      await review.click();
      const decision={name:argv?'Allow command':'Allow creation',exact:true};
      const pending=p.getByRole('button',decision).locator('xpath=ancestor::section[@data-operation-id]');
      const id=await pending.getAttribute('data-operation-id');
      assert.match(id,/^[a-f0-9]{32}$/);
      // Another proposal can replace this button between two browser polls.
      // Review, approve and observe the same operation throughout.
      const card=p.locator('section[data-operation-id="'+id+'"]');
      const allow=card.getByRole('button',decision);
      const text=await card.innerText();
      if(argv){
        const args=JSON.parse(text.match(/Executable and literal argument vector\s*(\[[^\]]+\])/)[1]);
        const directory=text.match(/Directory: ([^\n]+)/)[1].trim();
        const linux=port===56385;
        assert.equal(directory,linux?'/tmp/vue-benchmark':join(process.cwd(),'vue-benchmark'));
        const driver=linux?'/usr/bin/aarch64-linux-gnu-g++-12':'/usr/bin/g++';
        console.log('EMPTY REVIEW',JSON.stringify(args));
        assert.deepEqual(args,[argv===compiler?driver:join(directory,'xmproof'),...argv.slice(1)]);
      }else{
        assert.ok(text.includes('xmproof.cpp'));
        assert.equal(await card.locator('pre.after').textContent(),source);
      }
      console.log('EMPTY APPROVE',id);
      await allow.click();
      await allow.waitFor({state:'hidden'});
    }
    if(build)await approve();
    if(edit){
      const review=p.getByRole('button',{name:'Review pending action',exact:true}).first();
      await review.waitFor();
      await p.reload();
      await review.click();
      const allow=p.getByRole('button',{name:'Allow edit',exact:true});
      const card=allow.locator('xpath=ancestor::section[@data-operation-id]');
      assert.ok((await card.innerText()).includes(path));
      assert.equal(await card.locator('pre.before').textContent(),before);
      assert.equal(await card.locator('pre.after').textContent(),after);
      await allow.click();
    }
    await q('details-activity').click();
    await p.locator('.activity-recovery').filter({hasText:'requested a complete reply'}).waitFor();
    const session=await q('sessions').inputValue(),run=await q('runs').inputValue();
    assert.ok(session&&run);
    console.log('EMPTY LIVE RETRY',session,run);
    await release();
    if(build)for(const argv of steps.slice(3,6))await approve(argv);
    for(const reload of [false,true]){
      if(reload)await p.reload();
      if(failed)await q('run-failure').filter({hasText:disconnect?/connection/i:again?/empty/i:/output limit/i}).waitFor();
      else await q('history').getByText(answer).first().waitFor();
      await q('status').filter({hasText:failed?/^failed$/:/^completed$/}).waitFor({state:'attached'});
      assert.equal(await q('sessions').inputValue(),session);
      assert.equal(await q('runs').inputValue(),run);
      if(again)await p.getByText('Empty final reply · 1 file change recorded',{exact:true}).first().waitFor();
      await q('details-metrics').click();
      const panel=q('inspector-metrics');
      await panel.locator('.session-stat-grid').first().waitFor();
      const {checkTokenRows}=await import('./source-handoff.mjs');
      await checkTokenRows(p,[expected]);
      const table=panel.locator('details.turn-usage');
      const statuses=await table.locator('.request-meta').allInnerTexts();
      if(disconnect)assert.match(statuses.at(-1),/Failed · Provider connection failed/);
      if(edit)assert.match(statuses[0],/Completed/);
      assert.match(statuses[retryIndex],/Retried/);
      assert.match(statuses.at(-1),failed?/Failed/:/Completed/);
    }
    assert.deepEqual(errors,[]);
    console.log('EMPTY EDGE PASS',mode,session,run);
  }catch(error){
    if(build||timeout)console.error('EMPTY REVIEW FAILED',error.name,error.message.slice(0,400));
    throw error;
  }finally{await browser.close();}
}

// Explicit live integration test. Uses the active CantorServe profile in a
// private SQLite snapshot and sends synthetic prompts to that real provider.
// Run in an existing private build directory outside the benchmark workspace.
import editor from '../../extensions/vscode/client.js';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {isDeepStrictEqual} from 'node:util';
import {writeFile,appendFile,readFile,rm} from 'node:fs/promises';
import {resolve,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const [exe,runtime,assets,browser,workspace,original]=process.argv.slice(2);
assert.ok([exe,runtime,assets,browser,workspace,original,process.env.XMIND_CREDENTIAL_KEY_FILE]
  .every(p=>p&&isAbsolute(p)),'Supply absolute paths and an explicit credential key file');
process.umask(0o077);
const module='worker_probe_'+randomBytes(10).toString('hex');
const db=resolve(module+'.sqlite'),config=resolve(module+'.json'),source=resolve(module+'.py');
const token=randomBytes(32).toString('hex');
const env={...process.env,XMIND_AUTH_TOKEN:token};
delete env.XMIND_API_KEY;
delete env.XMIND_MCP_CONFIG;
const recovery=process.argv.includes('--review');
const cliApproval=process.argv.includes('--cli-approval');
assert.ok(!cliApproval||!recovery,'Use separate runs for approval and interruption tests');
async function reviewInCli(port,op,decision,expectedExit){
  const child=spawn(exe,['--port',port,'--workspace',workspace,'chat'],{
    env:{...env,XMIND_CLI_OUTPUT:'json'},stdio:['pipe','pipe','ignore'],timeout:120000});
  const done=once(child,'close');
  let reviewed=false,recorded=false;
  try{
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    child.stdin.write('/watch '+op.run_id+'\n');
    for await(const line of lines){
      const item=JSON.parse(line);
      if(item.type==='operation_review'){
        assert.ok(!reviewed&&isDeepStrictEqual(item.operation,op),'Unexpected CLI proposal');
        reviewed=true;
        child.stdin.write('/'+decision+' '+op.id+'\n');
      }
      if(item.type==='operation_decision_result'){
        assert.ok(reviewed&&!recorded);
        recorded=true;
        child.stdin.end();
      }
    }
    const [code,signal]=await done;
    assert.ok(signal===null&&code!==null&&reviewed&&recorded,'Missing CLI approval receipt');
    console.log('CLI decision recorded',decision,'exit',code);
    assert.equal(code,expectedExit);
  }finally{
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await done;
  }
}
const marker=resolve(module+'.log');
const fixture=recovery?Buffer.from(
  'def transform(arguments):\n'+
  '    import time\n'+
  '    output = open('+JSON.stringify(marker)+', "a")\n'+
  '    output.write("X")\n'+
  '    output.close()\n'+
  '    time.sleep(20)\n'+
  '    return {"count": arguments["count"] + 1}\n'
):await readFile(new URL('./fixtures/agent_worker_fixture.py',import.meta.url));
const digest=createHash('sha256').update(fixture).digest('hex');
const catalog={code_root:process.cwd(),tools:[{name:'transform',module,function:'transform',execution:'worker',
  description:'Prefix text with worker: and increment the integer count.',
  input_schema:{type:'object',properties:{text:{type:'string'},count:{type:'integer'}},
    required:['text','count'],additionalProperties:false}}]};
const sql=query=>execFileSync('sqlite3',['-readonly',db,query],{encoding:'utf8'}).trim();
try{
  execFileSync('sqlite3',['-readonly',original,'.backup '+module+'.sqlite']);
  await writeFile(config,JSON.stringify(catalog),{flag:'wx'});
  await writeFile(source,fixture,{flag:'wx'});
  if(recovery)await writeFile(marker,'',{flag:'wx'});
  const server=spawn(exe,['serve','--web-port','0','--web-assets',assets,'--web-module-dir',browser,
    '--web-packages',runtime+'/lib/worldsense-site-packages','--web-commands','approved',
    '--workspace-edits','approved','--modules',runtime+'/modules','--stdlib',runtime+'/lib/python3.14',
    '--db',db,'--workspace',workspace,'--port','0','--python-tools-config',config],
    {env,stdio:['ignore','pipe','ignore']});
  const done=once(server,'close');
  const timeout=setTimeout(()=>server.kill('SIGTERM'),600000);
  try{
    const port=await new Promise((ok,fail)=>{
      let data='';
      const startup=setTimeout(()=>fail(Error('Startup timeout')),20000);
      done.then(()=>{clearTimeout(startup);fail(Error('Server exited'));});
      server.stdout.on('data',chunk=>{
        data+=chunk;
        const match=data.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if(match&&data.includes('Browser listening')){clearTimeout(startup);ok(match[1]);}
      });
    });
    async function api(path,body,status){
      const response=await fetch('http://127.0.0.1:'+port+'/v1/'+path,{
        method:body?'POST':'GET',body:JSON.stringify(body),signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});
      assert.ok(status?response.status===status:response.ok,path+' HTTP '+response.status);
      return response.json();
    }
    const profiles=await api('provider/profiles');
    const profile=profiles.profiles.find(p=>p.id===profiles.active);
    assert.equal(profile.provider,'cantorserve');
    console.log(profile.provider,profile.model);
    const session=await api('sessions',{title:'xlang3 worker approval regression'});
    const submit=prompt=>({session_id:session.id,prompt,provider_profile_id:profile.id,
      expected_provider_revision:profiles.revision,model_id:profile.model});
    await api('runs',submit('@xlang:missing test'),400);
    assert.deepEqual(await api('sessions/'+session.id+'/runs'),[]);
    let writes='';
    const client=new editor.BackendClient('http://127.0.0.1:'+port,()=>token);
    for(const mode of recovery?['client','cli']:['allow','deny','changed']){
      const run=await api('runs',submit('@xlang:transform Use xlang_transform exactly once with text "Orchid" and count 41. Report the result you receive.'),202);
      assert.match(run.id,/^[a-f0-9]{32}$/);
      console.log(mode,run.id);
      let decided=false,stopAt;
      for(;;){
        const state=await api('runs/'+run.id);
        const ops=await api('runs/'+run.id+'/operations');
        if(ops.length&&!decided){
          assert.equal(ops.length,1);
          const op=ops[0],plan=JSON.parse(op.arguments_json);
          assert.equal(op.tool,'xlang3_tool');
          assert.equal(op.state,'awaiting_approval');
          assert.equal(plan.module,module);
          assert.equal(plan.function,'transform');
          assert.equal(plan.execution,'worker');
          assert.equal(plan.source_sha256,digest);
          assert.deepEqual(plan.arguments,{text:'Orchid',count:41});
          if(mode==='changed')await appendFile(source,'\n# changed while waiting for permission\n');
          const decision=mode==='deny'?'deny':'allow';
          if(cliApproval)await reviewInCli(port,op,decision,{allow:0,deny:2,changed:1}[mode]);
          else await api('operations/'+op.id+'/decision',{decision});
          decided=true;
          if(recovery){
            writes+='X';
            const until=performance.now()+10000;
            while((await readFile(marker,'utf8'))!==writes){
              assert.ok(performance.now()<until,'Worker did not record its effect');
              await delay(30);
            }
            stopAt=performance.now();
            const ack=await api('runs/'+run.id+'/cancel',{},202);
            const elapsed=performance.now()-stopAt;
            console.log('Stop acknowledged in',Math.ceil(elapsed),'ms');
            assert.ok(ack.cancellation_requested&&elapsed<1000);
          }
        }
        if(!['running','queued','paused'].includes(state.state)){
          const event=kind=>sql("select payload from events where run_id='"+run.id+"' and kind='"+kind+"' order by seq desc limit 1");
          console.log('run',state.state,'operation',ops[0]?.state,'reason',JSON.parse(event('run.failed')||'{}').reason);
          const calls=sql("select kind,json_extract(payload,'$.elapsed_ms'),json_extract(payload,'$.first_token_ms'),"+
            "json_extract(payload,'$.action_error'),json_extract(payload,'$.prompt_tokens'),json_extract(payload,'$.completion_tokens'),"+
            "json_extract(payload,'$.prompt_tokens_details.cached_tokens') from events where run_id='"+run.id+"' "+
            "and kind in ('model.usage','budget.model_call.finished','agent.incomplete_action_retry','run.failed') order by seq");
          console.log(calls);
          assert.ok(decided,'Expected an approval proposal before the turn stopped');
          assert.equal(ops.length,1);
          if(recovery){
            const elapsed=performance.now()-stopAt;
            console.log('Settled in',Math.ceil(elapsed),'ms');
            assert.ok(elapsed<5000);
            const op=ops[0],receipt=JSON.parse(op.result_json);
            assert.equal(state.state,'cancelled');
            assert.equal(op.state,'uncertain');
            assert.equal(receipt.operation_id,op.id);
            assert.equal(receipt.reason,'trusted_callable_effect_uncertain');
            assert.equal(receipt.worker_group_retired,true);
            assert.equal(await readFile(marker,'utf8'),writes);
            const note='Verified the single expected marker write for this call and the stopped group.';
            const conflict=promise=>assert.rejects(promise,error=>error.status===409);
            await conflict(client.reconcileProcess(op.id,note,run.id));
            await conflict(client.reconcileWorker(op.id,note,'wrong-run'));
            assert.deepEqual(await api('operations/'+op.id),op);
            const review=mode==='client'?await client.reconcileWorker(op.id,note,run.id):
              JSON.parse(execFileSync(exe,['--port',port,'reconcile-worker',op.id,
                '--acknowledge-possible-side-effects',note],{env,encoding:'utf8',timeout:8000}));
            assert.equal(review.state,'failed');
            if(mode==='cli')assert.deepEqual(Object.keys(review).sort(),['id','kind','reconciled_unix_ms','state','tool']);
            await conflict(client.reconcileWorker(op.id,note,run.id));
            const saved=JSON.parse((await api('operations/'+op.id)).result_json);
            assert.equal(saved.reconciliation.note,note);
            assert.equal(saved.reconciliation.kind,'retired_xlang_worker');
            delete saved.reconciliation;
            assert.deepEqual(saved,receipt);
            assert.equal((await api('runs/'+run.id)).state,'cancelled');
            assert.equal(await readFile(marker,'utf8'),writes);
            console.log('Review recorded, marker count',writes.length);
          }else if(mode==='allow'){
            assert.equal(ops[0].state,'succeeded');
            assert.deepEqual(JSON.parse(ops[0].result_json).untrusted_result,{result:'worker:Orchid',count:42});
            assert.equal(state.state,'completed');
            const answer=JSON.parse(event('conversation.assistant')).content;
            assert.match(answer,/worker:Orchid/);
            assert.match(answer,/\b42\b/);
          }else if(mode==='deny'){
            assert.equal(ops[0].state,'denied');
            assert.equal(state.state,'cancelled');
          }else{
            assert.equal(ops[0].state,'failed');
            assert.equal(JSON.parse(ops[0].result_json).reason,'trusted_callable_not_dispatched');
            assert.equal(JSON.parse(event('run.failed')).reason,'xlang_source_changed');
          }
          break;
        }
        await delay(300);
      }
    }
  }finally{
    clearTimeout(timeout);
    server.kill('SIGTERM');
    await done;
  }
}finally{
  for(const file of [source,config,marker,db,db+'-wal',db+'-shm',db+'.backend-lock'])await rm(file,{force:true});
}

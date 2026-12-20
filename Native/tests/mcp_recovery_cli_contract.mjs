// Use the real stdio dispatch journal, then reopen it under the native HTTP owner.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import editor from '../../extensions/vscode/client.js';

const [bin,sdk]=process.argv.slice(2);
const binary=process.argv[4]||join(bin,'xmind');
const modules=process.argv[5]||join(sdk,'modules'),stdlib=process.argv[6]||join(sdk,'lib/python3.14');
const peer=fileURLToPath(new URL('./posix_mcp_dispatch_peer.mjs',import.meta.url));
const ack='--acknowledge-possible-side-effects';
const note='Observed the recorded marker and reviewed possible external effects.';
async function inspect({db,mode},surface){
  const interactive=surface==='chat';
  const token=randomBytes(32).toString('hex');
  const env={...process.env,XMIND_AUTH_TOKEN:token,XMIND_CLI_OUTPUT:'json'};
  const server=spawn(binary,['serve','--db',db,'--modules',modules,'--stdlib',stdlib,'--port','0'],
    {env,stdio:['ignore','pipe','inherit']});
  const closed=once(server,'close');
  try{
    let port;
    for await(const line of createInterface({input:server.stdout})){
      const match=line.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if(match){port=match[1];break;}
    }
    assert.ok(port,'Server startup failed');
    function exec(args,code=0,input=''){
      const result=spawnSync(binary,['--port',port,...args],{env,input,encoding:'utf8',timeout:8000});
      assert.ifError(result.error);
      assert.ok(!(result.stdout+result.stderr).includes(token));
      assert.equal(result.status,code,result.stderr);
      return result.stdout;
    }
    const read=(...args)=>JSON.parse(exec(args));
    function recover(cmd,code,flag=ack,audit=note){
      const args=[cmd,mode,flag,audit];
      const text=interactive?exec(['chat','session'],code,'/'+args.join(' ')+'\n/exit\n'):exec(args,code);
      if(cmd==='reconcile-mcp-error')assert.doesNotMatch(text,/PRIVATE|response_json|arguments_json/);
      if(code===0)return interactive?text.trim().split(/\r?\n/).map(s=>JSON.parse(s))
        .find(row=>row.type===(cmd==='reconcile-process'?'process_reconciliation':'mcp_error_reconciliation')).operation:JSON.parse(text);
    }
    const before=read('operation',mode);
    assert.equal(before.state,'uncertain');
    const history=read('history','session'),runs=read('runs','session');
    const processCase=mode==='process';
    const command=processCase?'reconcile-process':'reconcile-mcp-error';
    const accepted=mode==='peer-error'||processCase;
    let receipt;
    if(surface==='client'){
      const client=new editor.BackendClient('http://127.0.0.1:'+port,()=>token);
      const correct=processCase?'reconcileProcess':'reconcileMcpError';
      const wrong=processCase?'reconcileMcpError':'reconcileProcess';
      const conflict=promise=>assert.rejects(promise,error=>error.status===409);
      if(!processCase)await conflict(client.request('/v1/operations/'+mode+'/reconcile',{
        note,acknowledge_possible_side_effects:true
      }));
      await conflict(client[wrong](mode,note,'run'));
      await conflict(client[correct](mode,note,'another-run'));
      assert.deepEqual(read('operation',mode),before);
      if(accepted)receipt=await client[correct](mode,note,'run');
      await conflict(client[correct](mode,note,'run'));
    }else{
      recover(processCase?'reconcile-mcp-error':'reconcile-process',1);
      assert.equal(read('operation',mode).state,'uncertain','wrong recovery command changed the journal');
      recover('reconcile-mcp-error',1,'--unknown');
      recover('reconcile-mcp-error',1,ack,'short');
      assert.deepEqual(read('operation',mode),before);
      receipt=recover(command,accepted?0:1);
    }
    if(accepted){
      if(surface==='client')assert.deepEqual(receipt,read('operation',mode));
      else if(processCase)assert.equal(receipt.tool,'run_process');
      else{
        assert.deepEqual(receipt,{id:mode,state:'failed',tool:'mcp_tool',kind:'acknowledged_mcp_error',
          reconciled_unix_ms:receipt.reconciled_unix_ms});
        assert.ok(Number.isSafeInteger(receipt.reconciled_unix_ms)&&receipt.reconciled_unix_ms>0);
      }
      const saved=read('operation',mode);
      assert.equal(saved.state,'failed');
      const {reconciliation,...retained}=JSON.parse(saved.result_json);
      assert.deepEqual(retained,JSON.parse(before.result_json));
      assert.equal(reconciliation.note,note);
      if(surface!=='client')recover(command,1);
    }else assert.deepEqual(read('operation',mode),before);
    assert.equal(read('events','run').filter(row=>row.kind==='operation.reconciled').length,accepted?1:0);
    assert.deepEqual(read('history','session'),history);
    assert.deepEqual(read('runs','session'),runs);
    assert.equal(read('status','run').state,'failed');
    console.log(surface,mode,accepted?'acknowledged once':'still quarantined');
  }finally{
    if(server.exitCode===null&&server.signalCode===null)server.kill();
    await closed;
  }
}
for(const surface of ['direct','chat','client']){
  const fixture=spawn(join(bin,'xmind_posix_mcp_dispatch_contract'),
    [bin,modules,stdlib,process.execPath,peer,'--cli-recovery'],{stdio:['pipe','pipe','inherit']});
  const closed=once(fixture,'close');
  const modes=[];
  try{
    for await(const line of createInterface({input:fixture.stdout})){
      if(!line.startsWith('{'))continue;
      const record=JSON.parse(line);
      await inspect(record,surface);
      modes.push(record.mode);
      fixture.stdin.write('done\n');
    }
    assert.deepEqual(await closed,[0,null]);
    assert.deepEqual(modes,['peer-error','disconnect','inherited-write','form-lost','process']);
  }finally{fixture.stdin.end();await closed;}
}

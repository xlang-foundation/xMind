// Replay a controlled journal through the native server and application CLI.
// The optional previous CLI exercises header negotiation across upgrades.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync,realpathSync,rmSync} from 'node:fs';
import {once} from 'node:events';
import {basename,dirname} from 'node:path';

const [program,generator,workspace,modules,stdlib,previous]=process.argv.slice(2);
const root=realpathSync(workspace);
const token=randomBytes(32).toString('hex');
const env={...process.env,XMIND_AUTH_TOKEN:token};
const invoke=(exe,args)=>{
  const result=spawnSync(exe,args,{encoding:'utf8',timeout:20000,env});
  assert.ifError(result.error);
  assert.ok(!result.stdout.includes(token)&&!result.stderr.includes(token));
  assert.equal(result.status,0,result.stderr);
  return result.stdout.trim();
};
const {db,file,run}=JSON.parse(invoke(generator,[root,modules,stdlib,'--edit-skip-journal']));
for(const f of [db,file])assert.equal(dirname(f),root);
assert.match(basename(db),/^edit-skip-[A-Za-z0-9]{6}\.sqlite$/);
assert.match(basename(file),/^edit-skip-[A-Za-z0-9]{6}\.txt$/);
const server=spawn(program,['serve','--db',db,'--workspace',root,'--modules',modules,
  '--stdlib',stdlib,'--port','0'],{env:{...env,XMIND_CREDENTIAL_KEY_FILE:db+'.key'},stdio:['ignore','pipe','ignore']});
const closed=once(server,'close');
let success=false;
try{
  const port=await new Promise((resolve,reject)=>{
    let text='';
    const timer=setTimeout(()=>reject(Error('Replay backend startup timeout')),12000);
    server.stdout.on('data',chunk=>{
      text+=chunk;
      const match=text.match(/Server listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if(match){clearTimeout(timer);resolve(match[1]);}
    });
    closed.then(()=>{clearTimeout(timer);reject(Error('Replay backend stopped'));},reject);
  });
  for(const exe of previous?[program,previous]:[program]){
    const cli=args=>invoke(exe,['--port',port,'--workspace',root,...args]);
    const caps=JSON.parse(cli(['capabilities','--json']));
    assert.equal(caps.watch.diagnostic_event_types.includes('agent.edit_repeat_skipped'),exe===program);
    for(const diagnostic of [true,false]){
      const watch=after=>cli(['watch',run,'--after',String(after),'--jsonl',
        ...(diagnostic?['--diagnostics']:[]),'--tool-receipts']).split('\n').filter(Boolean).map(line=>JSON.parse(line));
      const rows=watch(0);
      assert.ok(rows.every((r,i)=>r.run_id===run&&(!i||rows[i-1].seq<r.seq)));
      const of=kind=>rows.filter(row=>row.kind===kind);
      const starts=of('tool.started');
      assert.equal(starts.length,2);
      assert.equal(of('operation.awaiting_approval').length,1);
      assert.equal(of('operation.succeeded').length,1);
      const end=rows.find(row=>row.seq>starts[1].seq);
      if(diagnostic&&exe===program){
        assert.equal(end.kind,'agent.edit_repeat_skipped');
        assert.deepEqual(end.payload,{activity_id:starts[1].payload.activity_id,
          previous_operation_id:of('operation.succeeded')[0].payload.operation_id});
      }else{
        assert.equal(end.kind,'tool.completed');
        assert.equal(of('agent.edit_repeat_skipped').length,0);
      }
      assert.deepEqual(watch(end.seq).map(r=>r.kind),['conversation.assistant','run.completed']);
      assert.deepEqual(watch(rows.at(-1).seq),[]);
    }
  }
  assert.equal(readFileSync(file,'utf8'),'start\nextra\n');
  success=true;
}finally{
  server.kill('SIGTERM');
  const timer=setTimeout(()=>server.kill('SIGKILL'),3000);
  await closed;
  clearTimeout(timer);
  // Preserve failed attempts for diagnosis.
  if(success){
    for(const suffix of ['','-wal','-shm','.backend-lock','.key'])rmSync(db+suffix,{force:true});
    if(readFileSync(file,'utf8')==='start\nextra\n')rmSync(file);
  }else console.error('Retained fixture',db,file);
}
console.log('One approved edit, one skipped activity and resumable CLI delivery verified.');

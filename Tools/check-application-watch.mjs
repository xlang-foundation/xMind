// Observe the next root in a chosen session. Uses only the CLI and pipes.
// Usage: node Tools/check-application-watch.mjs PROGRAM PORT SESSION [COMPLETED_RUN]
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const [program,port,session,prior]=process.argv.slice(2);
assert.ok(process.env.XMIND_AUTH_TOKEN && /^[0-9]+$/.test(port) && /^[a-zA-Z0-9_-]+$/.test(session));
function start(args){
  return spawn(program,['--port',port,...args],{stdio:['ignore','pipe','pipe']});
}
async function read(...args){
  const processHandle=start(args),done=once(processHandle,'close');
  processHandle.stderr.resume();
  let text='';
  processHandle.stdout.setEncoding('utf8');
  for await(const bytes of processHandle.stdout)text+=bytes;
  const [code]=await done;
  if(code!==0){console.error('Read failed',args[0],code);throw Error('Read failed');}
  return JSON.parse(text);
}
async function watch(id,after,disconnect=false){
  const child=start(['watch',id,'--after',String(after),'--jsonl']),done=once(child,'close');
  child.stderr.resume();
  let cursor=after,terminal=0,requests=0,lines=0,dropped=false;
  const hash=createHash('sha256');
  try{
    for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
      if(dropped)continue;
      const record=JSON.parse(line);
      assert.ok(record.schema_version===1 && record.session_id===session && record.run_id===id &&
        record.request_id===id && Number.isSafeInteger(record.seq) && record.seq>cursor &&
        Number.isSafeInteger(record.observed_ms) && record.observed_ms>0 &&
        typeof record.kind==='string' && record.payload && typeof record.payload==='object');
      assert.ok(!line.includes(process.env.XMIND_AUTH_TOKEN));
      assert.equal(terminal,0);
      cursor=record.seq;
      lines++;
      hash.update(JSON.stringify([record.seq,record.kind,record.payload])+'\n');
      if(record.kind==='budget.model_call.started')requests++;
      if(['run.completed','run.cancelled','run.failed'].includes(record.kind))terminal++;
      if(disconnect){
        // Intentionally retire just this observer after its first acknowledged line.
        dropped=true;
        child.kill('SIGTERM');
      }
    }
  }finally{
    const [code]=await done;
    if(!dropped){if(code!==0)console.error('Watch failed',code,'after',cursor);assert.equal(code,0);}
  }
  return {cursor,lines,requests,terminal,digest:hash.digest('hex')};
}
async function main(){
  const capabilities=await read('capabilities','--json');
  assert.ok(capabilities.jsonl_commands.includes('watch'));
  if(prior){
    const replay=await watch(prior,0);
    assert.equal(replay.terminal,1);
    const tail=await watch(prior,replay.cursor);
    assert.equal(tail.lines,0);
    console.log('Prior run replayed',prior,JSON.stringify(replay));
  }
  const runs=()=>read('runs',session);
  const known=new Set((await runs()).map(run=>run.id));
  console.log('Waiting for a new run',session);
  const deadline=Date.now()+180000;
  while(Date.now()<deadline){
    const fresh=(await runs()).filter(run=>!known.has(run.id)&&!run.parent_id);
    if(!fresh.length){await delay(600);continue;}
    assert.equal(fresh.length,1);
    const {id,state}=fresh[0];
    assert.ok(['queued','running'].includes(state));
    const first=await watch(id,0,true);
    assert.equal(first.lines,1);
    console.log('Observer disconnected',id,first.cursor);
    const resumed=await watch(id,first.cursor);
    assert.equal(resumed.terminal,1);
    const replay=await watch(id,first.cursor);
    assert.deepEqual(replay,resumed);
    assert.equal((await read('status',id,'--json')).state,'completed');
    assert.equal((await runs()).filter(run=>!known.has(run.id)&&!run.parent_id).length,1);
    console.log('Resume and replay agree',id,JSON.stringify(resumed));
    return;
  }
  throw Error('No run appeared within three minutes');
}
main().catch(error=>{console.error('Application watch check failed',error.name,error.code??'');process.exitCode=1;});

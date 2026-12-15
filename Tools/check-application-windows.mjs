// Read-only verification after the two-window exercise in native-interactive-cli.md.
// Supply the three application request IDs in allow, deny, cancel order.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {followTurn} from './application-client-v1.mjs';

const [program,port,workspace,ajv,...requests]=process.argv.slice(2);
assert.equal(requests.length,3);
assert.equal(new Set(requests).size,3);
const Ajv=createRequire(import.meta.url)(ajv);
const validate=new Ajv({strict:false}).compile(JSON.parse(
  readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url),'utf8')));
const connection={program,port:Number(port),workspace,token:process.env.XMIND_AUTH_TOKEN,
  validate,signal:AbortSignal.timeout(60000)};

async function verify(request_id,index){
  const events=[];
  const result=await followTurn({...connection,recover:{request_id},commit:event=>events.push(event)});
  assert.equal(result.terminal,index===0?'run.completed':'run.cancelled');
  const {run_id,session_id}=result.checkpoint;
  const of=kind=>events.filter(e=>e.kind===kind);
  assert.equal(of('run.queued').length,1);
  assert.equal(of('run.running').length,1);
  const operations=events.filter(e=>e.kind.startsWith('operation.'));
  assert.deepEqual(operations.map(e=>e.kind.slice('operation.'.length)),[
    ['awaiting_approval','ready','executing','succeeded'],
    ['awaiting_approval','denied'],
    ['awaiting_approval','cancelled']
  ][index]);
  const pending=operations[0],op=pending.payload.operation_id;
  assert.ok(op && operations.every(e=>e.payload.operation_id===op));
  const usage=of('model.usage').map(e=>e.payload);
  assert.ok(usage.length>0);
  assert.equal(of('budget.model_call.started').length,usage.length);
  assert.equal(of('budget.model_call.finished').length,usage.length);

  // A new process must receive exactly the tail after the saved review.
  const tail=[];
  const resumed=await followTurn({...connection,checkpoint:{request_id,run_id,session_id,seq:pending.seq},
    commit:event=>tail.push(event)});
  assert.deepEqual(resumed,result);
  const stable=({observed_ms,...event})=>event;
  assert.deepEqual(tail.map(stable),events.filter(e=>e.seq>pending.seq).map(stable));
  console.log({request_id,run_id,session_id,op,terminal:result.terminal,usage});
  return {run_id,session_id,op,review:pending.seq,decision:operations[1].seq,
    start:events[0].seq,end:events.at(-1).seq};
}
const runs=await Promise.all(requests.map(verify));
const [left,denied,cancelled]=runs;
assert.equal(new Set(runs.map(r=>r.run_id)).size,3);
assert.equal(new Set(runs.map(r=>r.op)).size,3);
assert.notEqual(left.session_id,denied.session_id);
assert.equal(denied.session_id,cancelled.session_id);
assert.ok(denied.end<cancelled.start);
assert.ok(left.review<denied.decision && cancelled.end<left.decision);
console.log('Two overlapping reviews, one execution and independent cancellation verified');

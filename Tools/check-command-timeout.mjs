// Offline check for the single foreground timeout benchmark. Capture the same
// run twice with watch --diagnostics --tool-receipts and save usage --json.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const require=createRequire(import.meta.url);
const Ajv=require('../extensions/vscode/node_modules/ajv');
const ajv=new Ajv({strict:false});
const validEvent=ajv.compile(require('../doc/watch-v1.schema.json'));
const validUsage=ajv.compile(require('../doc/session-usage-v1.schema.json'));
const [livePath,replayPath,usagePath,resumePath]=process.argv.slice(2);
assert.ok(livePath&&replayPath&&usagePath,'Expected live JSONL, replay JSONL and usage JSON');

function events(path){
  let cursor=0;
  return readFileSync(path,'utf8').trimEnd().split('\n').map(line=>{
    const event=JSON.parse(line);
    assert.ok(validEvent(event),'Invalid watch event');
    assert.ok(event.seq>cursor,'Non-increasing event sequence');
    cursor=event.seq;
    delete event.observed_ms;
    return event;
  });
}
const live=events(livePath);
assert.deepEqual(events(replayPath),live,'Replay changed the recorded run');
const usage=JSON.parse(readFileSync(usagePath,'utf8'));
assert.ok(validUsage(usage),'Invalid usage report');
const terminal=live.at(-1);
const reason='process_timeout_uncertain';
assert.equal(terminal.kind,'run.failed');
assert.equal(terminal.payload.reason,reason);
assert.equal(usage.session_id,terminal.session_id);
assert.ok(live.every(e=>e.run_id===terminal.run_id && e.session_id===terminal.session_id &&
  e.request_id===terminal.request_id),'Mixed run identities');
assert.equal(live.filter(e=>['run.failed','run.cancelled','run.completed'].includes(e.kind)).length,1);
const actions=live.filter(e=>e.kind.startsWith('operation.'));
assert.deepEqual(actions.map(e=>e.kind),[
  'operation.awaiting_approval','operation.ready','operation.executing','operation.uncertain'
]);
const id=actions[0].payload.operation_id;
assert.ok(id && actions.every(e=>e.payload.operation_id===id && e.payload.tool==='run_process'));
if(resumePath){
  const cursor=actions[2].seq;
  assert.deepEqual(events(resumePath),live.filter(e=>e.seq>cursor),'Resume changed the suffix after execution');
}
const tools=live.filter(e=>e.kind==='tool.started');
assert.equal(tools.length,1);
assert.equal(tools[0].payload.name,'run_command');
assert.equal(tools[0].payload.operation_id,id);
assert.ok(tools[0].seq<actions[0].seq);
const turns=usage.turns.filter(t=>t.run_id===terminal.run_id);
assert.equal(turns.length,1);
const [turn]=turns;
assert.equal(turn.state,'failed');
assert.equal(turn.failure_reason,reason);
const calls=live.filter(e=>e.kind==='budget.model_call.started');
assert.ok(calls.length>0 && calls.every(e=>e.seq<tools[0].seq),'Unexpected model dispatch after timeout');
assert.equal(turn.requests.length,calls.length);
assert.equal(turn.requests.at(-1).status,'completed','Provider success must remain separate from timeout');
console.log('Verified',live.length,'events,',calls.length,'model requests, one uncertain operation and one failed turn.');

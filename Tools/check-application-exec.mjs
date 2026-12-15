// Live, billable cinema fixture. Pass the owner's token only through the environment.
// node Tools/check-application-exec.mjs PROGRAM PORT SESSION WORKSPACE AJV [REQUEST_ID]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';

const [program,port,session_id,workspace,ajv,request_id=randomBytes(16).toString('hex')]=process.argv.slice(2);
assert.ok(process.env.XMIND_AUTH_TOKEN && /^\d+$/.test(port) && /^[a-f0-9]{32}$/.test(request_id));
const Ajv=createRequire(import.meta.url)(ajv);
const valid=new Ajv({strict:false}).compile(JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json',import.meta.url))));
const input={request_id,session_id,workspace_revision:1,
  prompt:'Read cinema/index.html and identify the three element IDs passed to document.getElementById, in order. Return just the IDs separated by commas. Do not change files or start services.'};
console.log({request_id,session_id});
let run;
async function submit(body,expected=0,reason=''){
  const child=spawn(program,['--port',port,'exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1']);
  const done=once(child,'close');
  let stderr='',seq=0,requests=0,terminal=0;
  child.stderr.on('data',bytes=>stderr+=bytes);
  child.stdin.end(JSON.stringify(body));
  const hash=createHash('sha256');
  for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
    const record=JSON.parse(line);
    assert.ok(valid(record)&&!line.includes(process.env.XMIND_AUTH_TOKEN));
    if(!run){run=record.run_id;console.log({run});}
    assert.ok(!expected&&!terminal&&record.request_id===request_id&&record.session_id===session_id&&
      record.run_id===run&&record.seq>seq);
    seq=record.seq;
    hash.update(JSON.stringify([seq,record.kind,record.payload])+'\n');
    if(record.kind==='budget.model_call.started')requests++;
    if(record.kind==='run.completed')terminal++;
  }
  const [code]=await done;
  console.log({code,seq,requests,terminal,diagnostic:stderr.match(/^(workspace_revision_changed|submission_conflict|admission_unconfirmed_retry_same_request|invalid_submission|workspace_unavailable|workspace_denied|session_or_command_unavailable|invalid_admission_receipt)\b/)?.[0]});
  assert.equal(code,expected);
  assert.ok(expected?(!seq&&stderr.includes(reason)):(terminal===1&&requests>0));
  return hash.digest('hex');
}
const first=await submit(input);
assert.equal(await submit(input),first);
await submit({...input,prompt:'Different request'},1,'submission_conflict');
await submit({...input,workspace_revision:2},3,'workspace_revision_changed');
console.log('Replay matched. Changed prompt and stale membership rejected.');

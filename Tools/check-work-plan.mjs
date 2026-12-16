// Read-only replay against an idle completed run with at least two plan revisions.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Ajv=require('../extensions/vscode/node_modules/ajv');
const validate=new Ajv({strict:false}).compile(require('../doc/watch-v1.schema.json'));
const [program,port,workspace,run]=process.argv.slice(2);
assert.ok(program&&workspace&&process.env.XMIND_AUTH_TOKEN&&/^\d+$/.test(port)&&/^[\w-]{1,128}$/.test(run||''));
function read(...args){
  const result=spawnSync(program,['--port',port,'--workspace',workspace,...args],{
    input:'',encoding:'utf8',timeout:30000,maxBuffer:64*1024*1024
  });
  assert.equal(result.status,0,'CLI lookup failed');
  return result.stdout.trimEnd().split('\n').map(line=>JSON.parse(line));
}
const [caps]=read('capabilities','--json');
assert.ok(caps.watch.diagnostic_event_types.includes('agent.work_plan'));
function replay(after,diagnostics){
  const rows=read('watch',run,'--after',String(after),'--jsonl',...(diagnostics?['--diagnostics']:[]));
  for(const row of rows){
    assert.ok(validate(row),'Watch schema mismatch');
    assert.equal(row.run_id,run);
    assert.ok(row.seq>after);
    after=row.seq;
  }
  assert.equal(rows.at(-1).kind,'run.completed');
  return rows;
}
const rows=replay(0,true);
const plans=rows.filter(row=>row.kind==='agent.work_plan');
assert.ok(plans.length>=2,'Select a completed run with multiple plan revisions');
const basic=new Map(replay(0,false).map(row=>[row.seq,row]));
let revision=0;
for(const {seq,payload} of plans){
  assert.ok(payload.revision>revision);
  revision=payload.revision;
  assert.equal(basic.get(seq)?.kind,'progress');
  assert.deepEqual(basic.get(seq).payload,{});
}
const stable=events=>events.map(({observed_ms,...record})=>record);
const cursor=plans[0].seq;
assert.deepEqual(stable(replay(cursor,true)),stable(rows.filter(row=>row.seq>cursor)));
console.log('Verified plan revisions, basic fallback and resumed watch',plans.map(({seq,payload})=>[seq,payload.revision,payload.current]));

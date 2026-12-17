// Read-only check for a single approved replacement followed by one approved
// foreground command. Never execute recorded code or display prompt/file data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const [database,run,root,target,beforeHash,afterHash,executable,...args]=process.argv.slice(2);
assert.ok(database&&run&&root&&target&&executable&&isAbsolute(executable)&&
  [beforeHash,afterHash].every(v=>/^[a-f0-9]{64}$/.test(v))&&beforeHash!==afterHash,
  'Usage: node Tools/check-ordered-edit.mjs DB RUN WORKSPACE RELATIVE_FILE BEFORE_SHA256 AFTER_SHA256 EXECUTABLE [ARG...]');
const hash=data=>createHash('sha256').update(data).digest('hex');
const workspace=realpathSync(root),file=resolve(workspace,target);
assert.ok(relative(workspace,file)===target&&!target.split(/[\\/]/).includes('..')&&realpathSync(file)===file);
const db=new DatabaseSync(database,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(run);
  const operations=rows('SELECT * FROM operations WHERE run_id=? ORDER BY rowid');
  assert.deepEqual(operations.map(o=>[o.tool,o.state,o.decision_actor]),[
    ['replace_file','succeeded','local-owner'],['run_process','succeeded','local-owner']
  ]);
  const [edit,build]=operations;
  assert.ok(edit.workspace&&edit.workspace===build.workspace);
  const events=rows("SELECT seq,kind,payload FROM events WHERE run_id=? AND (kind LIKE 'operation.%' OR kind LIKE 'tool.%' OR kind LIKE 'run.%' OR kind IN ('model.usage','budget.model_call.started','budget.model_call.finished')) ORDER BY seq")
    .map(e=>({...e,data:JSON.parse(e.payload)}));
  const of=kind=>events.filter(e=>e.kind===kind);
  const lifecycle=['operation.awaiting_approval','operation.ready','operation.executing','operation.succeeded'];
  const actions=events.filter(e=>e.kind.startsWith('operation.'));
  assert.deepEqual(actions.map(e=>[e.kind,e.data.operation_id,e.data.tool]),
    operations.flatMap(o=>lifecycle.map(kind=>[kind,o.id,o.tool])));
  assert.ok(actions.filter(e=>e.kind==='operation.ready').every(e=>e.data.decision_actor==='local-owner'));
  assert.equal(of('tool.failed').length,0);
  const done=of('tool.completed');
  assert.deepEqual(done.map(e=>e.data.name),['read_file','edit_file','run_command']);
  assert.deepEqual(of('tool.started').map(e=>e.data.name),['read_file','edit_file','run_command']);
  assert.ok(done[0].data.arguments.path===target&&done[0].data.data.content_sha256===beforeHash);
  const started=of('budget.model_call.started'),finished=of('budget.model_call.finished'),usage=of('model.usage');
  assert.ok(started.length===finished.length&&started.length===usage.length);
  for(const [i,op] of operations.entries()){
    const start=of('tool.started')[i+1],end=done[i+1];
    assert.ok(start.data.operation_id===op.id&&end.data.operation_id===op.id);
    assert.ok(done[i].seq<start.seq&&start.seq<actions[4*i].seq&&actions[4*i+3].seq<end.seq);
    assert.ok(started.some((s,j)=>s.seq>done[i].seq&&finished[j].seq<start.seq),
      'The model must receive the preceding tool result before proposing the next operation.');
    const plan=JSON.parse(op.arguments),result=JSON.parse(op.result);
    assert.ok(plan.workspace_id===op.workspace&&plan.target_workspace_id===op.workspace);
    if(i===0){
      assert.ok(plan.path===target&&hash(plan.before_content)===beforeHash&&hash(plan.after_content)===afterHash);
      for(const record of [plan,result])assert.ok(record.before_sha256===beforeHash&&record.after_sha256===afterHash);
      assert.equal(hash(readFileSync(file)),afterHash);
    }else{
      assert.ok(plan.workdir===workspace&&!plan.background&&!plan.persistent&&plan.executable===executable);
      assert.ok(JSON.stringify(plan.arguments)===JSON.stringify(args),'Command arguments differ');
      assert.ok(result.process_tree_retired&&result.termination==='exited'&&result.exit_code===0&&end.data.data.exit_code===0);
    }
  }
  assert.equal(of('run.completed').length,1);
  assert.ok(events.at(-1).kind==='run.completed'&&started.at(-1).seq>done.at(-1).seq);
  assert.equal(rows('SELECT state FROM runs WHERE id=?')[0].state,'completed');
  const requests=usage.map(({data},i)=>{
    const s=started[i],f=finished[i];
    assert.ok(s.data.attempt_id===f.data.attempt_id&&s.seq<usage[i].seq&&usage[i].seq<f.seq);
    const cached=data.prompt_tokens_details?.cached_tokens??null;
    const count=n=>Number.isSafeInteger(n)&&n>=0;
    assert.ok([data.prompt_tokens,data.completion_tokens,f.data.elapsed_ms].every(count));
    assert.ok(cached===null||(count(cached)&&cached<=data.prompt_tokens));
    return [data.prompt_tokens,data.completion_tokens,cached,f.data.elapsed_ms];
  });
  console.log(JSON.stringify({run,operations:operations.map(o=>o.id),requests}));
}finally{db.close();}

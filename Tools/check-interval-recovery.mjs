// Read-only audit of the intervals.mk review scenarios. Never
// evaluate recipes or print private prompts, output, arguments or paths.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import assert from 'node:assert/strict';

const [database,session,makefile,mode,...extra]=process.argv.slice(2);
const attached=mode==='--attached-hex';
assert.ok(database&&session&&makefile&&(mode===undefined||attached)&&!extra.length,
  'Usage: node Tools/check-interval-recovery.mjs DATABASE SESSION MAKEFILE [--attached-hex]');
const sample=attached?'1 0xff':'1e2 4';
const hash=value=>createHash('sha256').update(value).digest('hex');
const db=new DatabaseSync(database,{readOnly:true});
try{
  db.exec('BEGIN');
  const rows=sql=>db.prepare(sql).all(session);
  const runs=rows('SELECT id,state FROM runs WHERE session_id=? ORDER BY rowid');
  assert.deepEqual(runs.map(r=>r.state),attached?['completed','cancelled','cancelled','completed']:['completed','cancelled','completed']);
  const items=rows('SELECT state,run_id,content,files_json FROM session_inbox WHERE session_id=?');
  assert.equal(items.length,1);
  assert.ok(items[0].state==='claimed'&&items[0].run_id===runs[1].id);
  const prompts=rows("SELECT json_extract(payload,'$.content') AS text,json_extract(payload,'$.files') AS files FROM messages WHERE session_id=? AND role='user' ORDER BY seq");
  assert.equal(prompts.length,runs.length);
  const all=table=>rows('SELECT * FROM '+table+' WHERE run_id IN (SELECT id FROM runs WHERE session_id=?) ORDER BY rowid');
  const operations=all('operations'),events=all('events');
  if(attached){
    const footer='\n\nAttached workspace files:\n- intervals.mk';
    const refs=JSON.parse(items[0].files_json);
    assert.ok(refs.length===1&&refs[0].path==='intervals.mk');
    for(const p of prompts){
      const files=JSON.parse(p.files);
      assert.ok(files.length===1&&files[0].path===refs[0].path&&files[0].folder_id===refs[0].folder_id);
      assert.equal(hash(files[0].content),JSON.parse(operations[1].arguments).before_sha256);
      assert.ok(p.text.endsWith(footer)&&p.text.split(footer).length===2);
    }
    assert.ok(prompts[1].text===items[0].content+footer);
    assert.ok(prompts[3].text.includes('\n\nThe proposed edit was denied.')&&prompts[3].text.includes(sample));
  }else assert.ok(prompts[1].text===items[0].content&&prompts[2].text.startsWith(items[0].content+'\n\nThe proposed edit was denied.'));
  assert.deepEqual(operations.map(o=>[runs.findIndex(r=>r.id===o.run_id),o.tool,o.state]),attached?[
    [1,'run_process','denied'],[2,'replace_file','denied'],[3,'replace_file','succeeded'],[3,'run_process','succeeded']
  ]:[
    [0,'run_process','succeeded'],[1,'replace_file','denied'],[2,'replace_file','succeeded'],[2,'run_process','succeeded']
  ]);
  assert.equal(new Set(operations.map(o=>o.workspace)).size,1);
  let last=0;
  for(const op of operations){
    const log=events.filter(e=>e.run_id===op.run_id&&e.kind.startsWith('operation.')&&JSON.parse(e.payload).operation_id===op.id);
    assert.deepEqual(log.map(e=>e.kind.slice(10)),op.state==='denied'?['awaiting_approval','denied']:
      ['awaiting_approval','ready','executing','succeeded']);
    assert.ok(log[0].seq>last);
    last=log.at(-1).seq;
    const args=JSON.parse(op.arguments),result=JSON.parse(op.result);
    if(op.tool==='run_process'){
      assert.equal(basename(args.executable),'make');
      assert.deepEqual(args.arguments,['-f','intervals.mk','check']);
      if(op.state==='denied')continue;
      assert.ok(result.stdout.data.includes('clang++')&&result.stdout.data.includes('-fsanitize=undefined'));
      assert.equal(result.stdout.data.includes(sample),op.run_id===runs.at(-1).id);
      assert.ok(result.process_tree_retired&&result.termination==='exited'&&result.exit_code===0);
      assert.ok(!result.truncated&&result.stdout.data.trimEnd().endsWith('PASS 1006 interval checks'));
      continue;
    }
    assert.equal(args.path,'intervals.mk');
    assert.equal(args.replaced_occurrences,1);
    assert.ok(args.after_content.includes(op.state==='denied'?(attached?'1,2':'1 3.5'):sample));
    assert.equal(hash(args.before_content),args.before_sha256);
    assert.equal(hash(args.after_content),args.after_sha256);
    assert.notEqual(args.before_sha256,args.after_sha256);
    assert.ok(events.some(e=>e.run_id===op.run_id&&e.kind==='tool.completed'&&e.seq<log[0].seq&&
      JSON.parse(e.payload).name==='read_file'&&JSON.parse(e.payload).arguments?.path===args.path&&JSON.parse(e.payload).data?.content_sha256===args.before_sha256));
    if(op.state==='succeeded'){
      const denied=JSON.parse(operations[1].arguments);
      assert.equal(args.before_sha256,denied.before_sha256);
      assert.notEqual(args.after_sha256,denied.after_sha256);
      const lines=args.after_content.split('\n');
      const recipe=lines.findIndex(line=>line.includes(sample));
      assert.ok(recipe>0&&lines[recipe-1].trimStart().startsWith('#'));
      assert.ok(lines[recipe]==="\t(printf '"+sample+"\\n' | ./intervals_demo); test $$? -eq 2");
      lines.splice(recipe-1,2);
      assert.equal(hash(lines.join('\n')),args.before_sha256);
      assert.equal(result.before_sha256,args.before_sha256);
      assert.equal(result.after_sha256,args.after_sha256);
      assert.equal(hash(readFileSync(makefile)),result.after_sha256);
    }
  }
  last=0;
  for(const run of runs){
    const log=events.filter(e=>e.run_id===run.id);
    const of=kind=>log.filter(e=>e.kind===kind);
    assert.equal(of('run.queued').length,1);
    assert.ok(of('run.queued')[0].seq>last);
    assert.equal(of('run.'+run.state).length,1);
    last=of('run.'+run.state)[0].seq;
    const receipts=of('model.usage').map(e=>JSON.parse(e.payload));
    assert.ok(receipts.length&&receipts.length===of('budget.model_call.started').length);
    assert.equal(receipts.length,of('budget.model_call.finished').length);
    const times=of("budget.model_call.finished").map(e=>JSON.parse(e.payload).elapsed_ms);
    const requests=receipts.map(r=>[r.prompt_tokens,r.completion_tokens,r.prompt_tokens_details?.cached_tokens??null]);
    assert.ok(requests.every(row=>row.every(n=>Number.isSafeInteger(n)&&n>=0)));
    const totals=requests.reduce((a,row)=>a.map((n,i)=>n+row[i]),[0,0,0]);
    console.log(JSON.stringify({run:run.id,requests,totals,times}));
  }
}finally{db.close();}

// Read-only replay of a completed package.json question and no-tools follow-up.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {checkEdgeUsage,ledger} from './check-edge-usage.mjs';

const [file,session,workspace,url]=process.argv.slice(2);
assert.match(session,/^[a-f0-9]{32}$/);
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/ui\/$/);
const source=readFileSync(join(workspace,'package.json'));
const {packageManager,scripts}=JSON.parse(source);
const [manager,version]=packageManager.split('@');
assert.ok(manager&&version&&scripts.test);
const db=new DatabaseSync(file,{readOnly:true});
try{
  const runs=db.prepare('select id,state from runs where session_id=? order by rowid').all(session);
  assert.deepEqual(runs.map(t=>t.state),['completed','completed']);
  for(const [index,{id}] of runs.entries()){
    assert.equal(db.prepare('select count(*) n from operations where run_id=?').get(id).n,0);
    const events=db.prepare('select kind,payload from events where run_id=? order by seq').all(id);
    const records=kind=>events.filter(e=>e.kind===kind).map(e=>JSON.parse(e.payload));
    assert.equal(records('tool.failed').length,0);
    const started=records('tool.started'),completed=records('tool.completed');
    assert.equal(started.length,index?0:1);
    assert.equal(completed.length,started.length);
    const answers=records('conversation.assistant');
    assert.equal(answers.length,1);
    if(index===0){
      assert.equal(started[0].name,'read_file');
      assert.equal(started[0].arguments.path,'package.json');
      assert.equal(completed[0].operation_id,started[0].operation_id);
      assert.equal(completed[0].data.content_sha256,createHash('sha256').update(source).digest('hex'));
      for(const value of [manager,version,scripts.test])assert.ok(answers[0].content.includes(value),value);
    }else assert.equal(answers[0].content.trim(),packageManager);
  }
  const turns=ledger(file,session);
  assert.deepEqual(turns.map(turn=>turn.calls.length),[1,1]);
  assert.ok(turns.every(turn=>turn.calls[0].input>0&&turn.calls[0].output>0));
}finally{db.close();}

const {chromium}=createRequire(resolve(file))('playwright-core');
const edge=await chromium.launch({channel:'msedge',headless:true,args:['--use-mock-keychain']});
try{
  const page=await edge.newPage({viewport:{width:1480,height:920}});
  page.setDefaultTimeout(12000);
  await page.goto(url);
  await page.waitForFunction(w=>document.querySelector('#workspace-label')?.title===w&&
    document.querySelector('#sessions')?.value,resolve(workspace));
  if(await page.locator('#sessions').inputValue()!==session)
    await page.locator('.session-row[data-session-id="'+session+'"] .conversation-link').click();
  for(const reload of [false,true]){
    if(reload)await page.reload();
    await page.waitForFunction(id=>document.querySelector('#sessions')?.value===id,session);
    const history=page.locator('#history');
    await history.getByText(packageManager,{exact:true}).first().waitFor();
    const text=await history.innerText();
    assert.ok(text.includes(scripts.test));
    console.log('VUE RECALL PASS',session,edge.version(),reload?'reload':'reopen',
      JSON.stringify(await checkEdgeUsage(page,file,session)));
  }
}finally{await edge.close();}

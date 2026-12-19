// VS Code extensionTestsPath only. Compare actual sidebar reads against
// xmind usage SESSION --limits --timing --diagnostics --json on an idle host.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');

function compareUsage(turns,usage){
  assert.equal(turns.length,usage.turns.length);
  let count=0;
  for(const [i,turn] of turns.entries()){
    const cli=usage.turns[i];
    assert.equal(turn.session_id,usage.session_id);
    assert.equal(turn.run_id,cli.run_id);
    assert.equal(turn.state,cli.state);
    assert.equal(turn.elapsed_ms??null,cli.summary.elapsed_ms.value??null);
    assert.ok(isDeepStrictEqual(turn.requests,cli.requests),'Request metrics differ at turn '+(i+1));
    count+=turn.requests.length;
  }
  assert.equal(count,usage.summary.requests);
  return count;
}
exports.compareUsage=compareUsage;

exports.run=async()=>{
  const {XMIND_UI_INSTALLED_PATH:installed,XMIND_UI_BACKEND_ORIGIN:origin,
    XMIND_UI_READY_FILE:ready,XMIND_TEST_USAGE_FILE:file}=process.env;
  const usage=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(usage.schema_version,1);
  assert.ok(usage.turns.length>0 && usage.summary.requests>0);
  const root=usage.turns.at(-1);
  const {BackendClient}=require(path.join(installed,'client.js'));
  const proto=BackendClient.prototype,{historyPage,status}=proto;
  let resolvePage,resolveStatus;
  const page=new Promise(resolve=>{resolvePage=resolve;});
  const selected=new Promise(resolve=>{resolveStatus=resolve;});
  proto.historyPage=async function(id,...args){
    const response=await historyPage.call(this,id,...args);
    if(this.baseUrl===origin&&id===usage.session_id&&!args[1])resolvePage(response.turn_metrics);
    return response;
  };
  proto.status=async function(id,...args){
    const response=await status.call(this,id,...args);
    if(this.baseUrl===origin&&id===root.run_id&&response.session_id===usage.session_id)resolveStatus(response);
    return response;
  };
  let timer;
  try{
    await require('./open-vscode-ui.cjs').run({afterOpen:async()=>{
      const [turns,run]=await Promise.race([Promise.all([page,selected]),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('The installed client did not read the expected history and run.')),30000);
      })]);
      assert.equal(run.id,root.run_id);
      assert.equal(run.state,root.state);
      const count=compareUsage(turns,usage);
      fs.writeFileSync(ready+'.usage',JSON.stringify({session:usage.session_id,selected:run.id,
        state:run.state,turns:turns.length,requests:count})+'\n',{flag:'wx',mode:0o600});
    }});
  }finally{
    clearTimeout(timer);
    proto.historyPage=historyPage;
    proto.status=status;
  }
};

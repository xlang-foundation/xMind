// Test-host entry point only. Observe the actual installed client's selected
// root reads. Stream subscription alone can also watch an unselected run.
'use strict';
const fs=require('node:fs');
const path=require('node:path');

exports.run=async()=>{
  const {XMIND_UI_INSTALLED_PATH:installed,XMIND_UI_BACKEND_ORIGIN:origin,
    XMIND_UI_READY_FILE:ready,XMIND_TEST_SESSION:session}=process.env;
  if(!installed||!ready||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!/^[0-9a-f]{32}$/.test(session))
    throw new Error('Specify the installed client, loopback origin, ready file and session.');
  const log=fs.openSync(ready+'.selection','wx',0o600);
  const {BackendClient}=require(path.join(installed,'client.js'));
  const original=BackendClient.prototype.status;
  let previous;
  BackendClient.prototype.status=async function(id,...args){
    const run=await original.call(this,id,...args);
    if(this.baseUrl===origin&&run.session_id===session&&run.id===id&&!run.parent_id&&!run.graph_root&&
       /^(?:[a-f0-9]{32}|app_[a-f0-9]{64})$/.test(id)&&
       ['queued','running','paused','completed','failed','cancelled'].includes(run.state)){
      const key=id+'.'+run.state;
      if(key!==previous){
        fs.writeSync(log,JSON.stringify({id,state:run.state,time:Date.now()})+'\n');
        previous=key;
      }
    }
    return run;
  };
  await require('./open-vscode-ui.cjs').run();
};

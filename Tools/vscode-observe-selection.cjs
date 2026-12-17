// Test-host entry point only. Observe the actual installed client's selected
// root reads. Stream subscription alone can also watch an unselected run.
'use strict';
const fs=require('node:fs');
const path=require('node:path');

exports.run=async()=>{
  const {XMIND_UI_INSTALLED_PATH:installed,XMIND_UI_BACKEND_ORIGIN:origin,
    XMIND_UI_READY_FILE:ready,XMIND_TEST_SESSION:session,XMIND_TEST_EXPECT_COMPLETED_RUN:expected}=process.env;
  const queued=process.env.XMIND_TEST_EXPECT_QUEUE;
  if(queued!==undefined&&(!expected||!/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,127}$/.test(queued)))
    throw new Error('Queue inspection requires an expected root and queue ID.');
  const rootId=/^(?:[a-f0-9]{32}|app_[a-f0-9]{64})$/;
  if(expected!==undefined&&!rootId.test(expected))throw new Error('Invalid expected root run.');
  if(!installed||!ready||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!/^[0-9a-f]{32}$/.test(session))
    throw new Error('Specify the installed client, loopback origin, ready file and session.');
  const log=fs.openSync(ready+'.selection','wx',0o600);
  const {BackendClient}=require(path.join(installed,'client.js'));
  const original=BackendClient.prototype.status;
  const inbox=BackendClient.prototype.sessionInbox;
  let previous,observed,closed=false,seenQueued=false,claim,unexpected=false;
  // Pass real inbox snapshots through without adding reads or changing timing
  // with artificial holds. An existing claim alone cannot prove a transition.
  if(queued)BackendClient.prototype.sessionInbox=async function(id,...args){
    const page=await inbox.call(this,id,...args);
    if(!closed&&this.baseUrl===origin&&id===session){
      const item=page.items.find(i=>i.id===queued&&i.session_id===session);
      if(item?.state==='queued'&&!seenQueued){
        seenQueued=true;
        fs.writeSync(log,JSON.stringify({queue:queued,state:'queued',time:Date.now()})+'\n');
      }
      if(item?.state==='claimed'&&seenQueued&&!claim&&rootId.test(item.run_id)&&item.run_id!==expected){
        claim=item.run_id;
        fs.writeSync(log,JSON.stringify({queue:queued,state:'claimed',id:claim,time:Date.now()})+'\n');
      }
    }
    return page;
  };
  // The sidebar can select the saved turn before workspaceStatus resolves.
  const selected=new Promise(resolve=>{observed=resolve;});
  BackendClient.prototype.status=async function(id,...args){
    const run=await original.call(this,id,...args);
    if(!closed&&this.baseUrl===origin&&run.session_id===session&&run.id===id&&!run.parent_id&&!run.graph_root&&
       rootId.test(id)&&
       ['queued','running','paused','completed','failed','cancelled'].includes(run.state)){
      if(queued&&id!==expected)unexpected=true;
      const key=id+'.'+run.state;
      if(key!==previous){
        fs.writeSync(log,JSON.stringify({id,state:run.state,time:Date.now()})+'\n');
        previous=key;
      }
      if(id===expected&&run.state==='completed'&&(!queued||claim))observed();
    }
    return run;
  };
  const afterOpen=expected?async()=>{
    let timer;
    try{
      await Promise.race([selected,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('Expected completed root was not observed.')),queued?240000:30000);
      })]);
      if(queued){
        // Keep observing through the next catalogue refresh and any claim adoption.
        await new Promise(resolve=>setTimeout(resolve,6500));
        if(unexpected)throw Error('Editor requested a different root during queue inspection.');
        fs.writeSync(log,JSON.stringify({id:expected,state:'retained',time:Date.now()})+'\n');
      }
    }finally{clearTimeout(timer);}
  }:undefined;
  try{await require('./open-vscode-ui.cjs').run({afterOpen});}
  finally{
    closed=true;
    BackendClient.prototype.status=original;
    if(queued)BackendClient.prototype.sessionInbox=inbox;
    fs.closeSync(log);
  }
};

// Isolated installed-editor test only. Reproduce a slow cancellation request
// for one exact no-tools prompt. Pass every response through unmodified.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const prompt='Without using tools, tell me how many bits are set in 4095 and why. Answer in one sentence.';

exports.run=async()=>{
  const {XMIND_UI_INSTALLED_PATH:installed,XMIND_UI_BACKEND_ORIGIN:origin,
    XMIND_UI_READY_FILE:ready}=process.env;
  if(!installed||!ready||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
    throw Error('Specify the isolated client, loopback origin and ready file.');
  const log=fs.openSync(ready+'.claim','wx',0o600);
  const {BackendClient}=require(path.join(installed,'client.js'));
  const proto=BackendClient.prototype,original=proto.cancelSessionInput;
  proto.cancelSessionInput=async function(session,id,item){
    if(this.baseUrl!==origin||item?.content!==prompt||item.session_id!==session||
       item.id!==id||item.state!=='queued'||!/^inbox_[a-f0-9]{32}$/.test(id))
      return original.apply(this,arguments);
    proto.cancelSessionInput=original;
    const note=(event,run)=>fs.writeSync(log,JSON.stringify({event,id,run,time:Date.now()})+'\n');
    note('held');
    const until=Date.now()+150000;
    while(Date.now()<until){
      const page=await this.sessionInbox(session);
      const current=page.items.find(i=>i.id===id&&i.session_id===session);
      if(!current||current.state==='claimed'){
        note(current?'claimed':'missing',current?.run_id);
        break;
      }
      await delay(500);
    }
    note('dispatch');
    try{return await original.apply(this,arguments);}
    catch(error){
      if(error.claimedRunId)note('claim-confirmed',error.claimedRunId);
      throw error;
    }
  };
  await require('./open-vscode-ui.cjs').run();
};

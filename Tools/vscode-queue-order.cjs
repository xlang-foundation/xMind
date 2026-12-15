// Isolated --extensionTestsPath bootstrap. Hold one real enqueue receipt until
// a separate inbox read observes the same item. No synthetic data or requests.
'use strict';
const fs=require('node:fs');
const {createHash}=require('node:crypto');

exports.run=async()=>{
  const {BackendClient}=require('../extensions/vscode/client.js');
  const origin=process.env.XMIND_UI_BACKEND_ORIGIN;
  const ready=process.env.XMIND_UI_READY_FILE;
  const session=process.env.XMIND_TEST_SESSION;
  const digest=process.env.XMIND_TEST_PROMPT_SHA256;
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!ready||
      !/^[a-f0-9]{32}$/.test(session)||!/^[a-f0-9]{64}$/.test(digest))
    throw Error('Specify the loopback origin, ready file, session and test prompt digest.');
  const log=fs.openSync(ready+'.order','wx',0o600);
  const proto=BackendClient.prototype;
  const {enqueueSessionInput,sessionInbox}=proto;
  let armed=true,owner,id,release,timer;
  const note=event=>fs.writeSync(log,JSON.stringify({event,id,time:Date.now()})+'\n');
  async function enqueue(target,prompt,...rest){
    if(!armed||this.baseUrl!==origin||target!==session||typeof prompt!=='string'||
       createHash('sha256').update(prompt).digest('hex')!==digest)
      return enqueueSessionInput.call(this,target,prompt,...rest);
    armed=false;
    const item=await enqueueSessionInput.call(this,target,prompt,...rest);
    if(item.session_id!==session||item.state!=='queued'||!/^inbox_[a-f0-9]{32}$/.test(item.id))return item;
    owner=this;id=item.id;note('receipt_held');
    const result=await new Promise(resolve=>{
      release=resolve;
      timer=setTimeout(()=>resolve('observation_timeout'),12000);
    });
    clearTimeout(timer);release=undefined;
    note(result);restore();
    return item;
  }
  async function inbox(target,...rest){
    const page=await sessionInbox.call(this,target,...rest);
    if(release&&this===owner&&target===session&&page.items.some(i=>i.id===id&&i.state==='queued')){
      // Return the snapshot to the view before resolving the original Send.
      const done=release;
      setImmediate(()=>done('snapshot_preceded_receipt'));
    }
    return page;
  }
  function restore(){
    if(proto.enqueueSessionInput===enqueue)proto.enqueueSessionInput=enqueueSessionInput;
    if(proto.sessionInbox===inbox)proto.sessionInbox=sessionInbox;
  }
  proto.enqueueSessionInput=enqueue;proto.sessionInbox=inbox;note('armed');
  try{await require('./open-vscode-ui.cjs').run();}
  finally{restore();fs.closeSync(log);}
};

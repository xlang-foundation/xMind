// Interactive --extensionTestsPath entry point. Only the isolated development
// host loads this file. Never change the backend, browser or installed editor.
'use strict';
const fs=require('node:fs');
const {createHash}=require('node:crypto');

exports.run=async()=>{
  // Observe the same module instance the extension will load. An installed
  // VSIX has its own client, distinct from the development checkout.
  const installed=process.env.XMIND_UI_INSTALLED_PATH;
  if(installed){
    const extension=require('vscode').extensions.getExtension('agentflow-local.agentflow');
    if(!extension||fs.realpathSync(extension.extensionPath)!==fs.realpathSync(installed))
      throw new Error('Expected the selected installed xMind client.');
  }
  const {BackendClient}=require(installed?require('node:path').join(installed,'client.js'):'../extensions/vscode/client.js');
  const origin=process.env.XMIND_UI_BACKEND_ORIGIN;
  const ready=process.env.XMIND_UI_READY_FILE;
  const session=process.env.XMIND_TEST_SESSION;
  const digest=process.env.XMIND_TEST_PROMPT_SHA256;
  const queue=process.env.XMIND_TEST_QUEUE==='1';
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!ready||
      !/^[a-f0-9]{32}$/.test(session)||!/^[a-f0-9]{64}$/.test(digest))
    throw new Error('Specify the loopback origin, ready file, session and test prompt digest.');
  const log=fs.openSync(ready+'.fault','wx',0o600);
  const prototype=BackendClient.prototype;
  const original=prototype.request;
  let phase='armed',owner,id;
  const note=event=>fs.writeSync(log,JSON.stringify({event,id,time:Date.now()})+'\n');
  function restore(){
    if(prototype.request===intercept)prototype.request=original;
    fs.closeSync(log);
  }
  async function intercept(path,body,...rest){
    if(queue&&phase==='armed'&&this.baseUrl===origin&&
        path.endsWith('/sessions/'+session+'/inbox')&&/^inbox_[a-f0-9]{32}$/.test(body?.id)&&
        typeof body.content==='string'&&createHash('sha256').update(body.content).digest('hex')===digest){
      phase='sending';
      const receipt=await original.call(this,path,body,...rest);
      const item=receipt.item??receipt;
      if(item.id!==body.id||item.session_id!==session||item.state!=='queued')return receipt;
      owner=this;id=item.id;phase='confirming';
      note('queue_reply_dropped');
      throw new Error('Test host dropped the saved queue receipt.');
    }
    if(!queue&&phase==='armed'&&this.baseUrl===origin&&body?.session_id===session&&
        /^\/v1\/(?:connection-bindings\/[a-f0-9]{32}\/)?runs$/.test(path)&&
        /^[a-f0-9]{32}$/.test(body.id)&&typeof body.prompt==='string'&&
        createHash('sha256').update(body.prompt).digest('hex')===digest){
      phase='sending';
      const receipt=await original.call(this,path,body,...rest);
      const run=receipt.run??receipt;
      if(run.id!==body.id||run.session_id!==session)return receipt;
      owner=this;id=run.id;phase='confirming';
      note('admission_reply_dropped');
      throw new Error('Test host dropped the successful admission response.');
    }
    if(phase==='confirming'&&this===owner&&body===undefined&&
        path.endsWith(queue?'/sessions/'+session+'/inbox':'/runs/'+id)){
      phase='finished';
      note('first_lookup_unavailable');
      restore();
      throw new Error('Test host interrupted the first status lookup.');
    }
    return original.call(this,path,body,...rest);
  }
  prototype.request=intercept;
  note('armed');
  try{await require('./open-vscode-ui.cjs').run();}
  finally{if(phase!=='finished')restore();}
};

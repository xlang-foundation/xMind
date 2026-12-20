// Interactive extensionTestsPath only. Hold the installed client's read-only
// catalogue request, never its admission or run status. No provider call
// is needed for the native /server help command in this disposable session.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

exports.run=async()=>{
  const {XMIND_UI_INSTALLED_PATH:installed,XMIND_UI_BACKEND_ORIGIN:origin,
    XMIND_UI_READY_FILE:ready,XMIND_TEST_SESSION:session}=process.env;
  assert.match(session,/^[a-f0-9]{32}$/);
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const extension=require('vscode').extensions.getExtension('agentflow-local.agentflow');
  assert.equal(fs.realpathSync(installed),fs.realpathSync(extension.extensionPath));
  const proto=require(path.join(installed,'client.js')).BackendClient.prototype;
  const {discoverProfileModels,request}=proto;
  const file=fs.openSync(ready+'.order','wx',0o600);
  const note=(event,id)=>fs.writeSync(file,JSON.stringify({event,id,time:Date.now()})+'\n');
  let release,held=false,count=0,accepted;
  const gate=new Promise(resolve=>{release=resolve;});
  proto.discoverProfileModels=async function(...args){
    if(this.baseUrl!==origin)return discoverProfileModels.apply(this,args);
    held=true;note('catalogue held');
    await gate;
    throw Object.assign(Error('End of controlled catalogue wait'),{status:400});
  };
  proto.request=async function(route,body,...rest){
    if(this.baseUrl!==origin||route!=='/v1/runs'||!body)return request.call(this,route,body,...rest);
    assert.ok(held);
    assert.equal(++count,1);
    assert.equal(body.session_id,session);
    assert.equal(body.prompt,'/server');
    assert.equal(body.provider_profile_id,'local');
    assert.equal(body.expected_provider_revision,1);
    assert.equal(body.model_id,'original');
    assert.match(body.id,/^[a-f0-9]{32}$/);
    note('dispatch',body.id);
    const run=await request.call(this,route,body,...rest);
    assert.equal(run.id,body.id);assert.equal(run.session_id,session);
    accepted=run.id;note('accepted',accepted);
    return run;
  };
  try{
    await require('./open-vscode-ui.cjs').run({afterOpen:async()=>{
      for(let i=0;i<600;i++){
        if(fs.existsSync(ready+'.finish')){
          assert.ok(held&&accepted&&count===1);
          note('release',accepted);
          return;
        }
        await new Promise(resolve=>setTimeout(resolve,250));
      }
      throw Error('No verified editor submission before test timeout');
    }});
  }finally{
    held=false;release();
    proto.request=request;proto.discoverProfileModels=discoverProfileModels;
    fs.closeSync(file);
  }
};

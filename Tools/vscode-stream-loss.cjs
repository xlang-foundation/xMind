// Isolated --extensionTestsPath only. Interrupt four successful stream reads
// for one session in memory. No command, status, event or model data is created.
'use strict';
const fs=require('node:fs');
const path=require('node:path');

exports.run=async()=>{
  const {XMIND_UI_INSTALLED_PATH:installed,XMIND_UI_BACKEND_ORIGIN:origin,
    XMIND_UI_READY_FILE:ready,XMIND_TEST_SESSION:session,XMIND_TEST_STREAM_MODE:mode='drop'}=process.env;
  if(!['drop','silent'].includes(mode))throw new Error('Expected drop or silent stream mode.');
  if(!installed||!ready||!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!/^[0-9a-f]{32}$/.test(session))
    throw new Error('Specify the installed test client, loopback origin, ready file and session.');
  const log=fs.openSync(ready+'.fault','wx',0o600);
  const {BackendClient}=require(path.join(installed,'client.js'));
  const prototype=BackendClient.prototype;
  const original=prototype.eventStream;
  let owner,root,drops=0;
  prototype.eventStream=async function(id,options){
    if(this.baseUrl!==origin||options.session_id!==session||!(/^[a-f0-9]{32}$/.test(id))||
       (owner&&(owner!==this||root!==id)))return original.call(this,id,options);
    if(!owner){
      owner=this;root=id;
      const open=this.openEventStream;
      this.openEventStream=async function(route,signal){
        const response=await open.call(this,route,signal);
        if(!response.ok||!route.includes('/runs/'+root+'/')||signal.aborted||drops>=4)return response;
        const drop=++drops,opened=Date.now();
        if(drop===4){
          delete owner.openEventStream;
          prototype.eventStream=original;
        }
        const cancel=()=>{
          fs.writeSync(log,JSON.stringify({root,drop,mode,opened,time:Date.now()})+'\n');
          if(drop===4)fs.closeSync(log);
          return response.body.cancel();
        };
        // Withhold the body until the installed client's read timeout fires.
        if(mode==='silent')return new Response(new ReadableStream({cancel}),{headers:response.headers});
        await cancel();
        return new Response(new Uint8Array(),{headers:response.headers});
      };
    }
    return original.call(this,id,options);
  };
  await require('./open-vscode-ui.cjs').run();
};

// Independent real pipe fixture. No model, production MCP configuration or
// tool effects. Catalog descriptions intentionally contain untrusted hints.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
const mode=process.argv[2], input=createInterface({input:process.stdin});
function leaveHelper(finalBytes){
  // A helper keeps the local channel open after the negotiated peer exits.
  const helper=spawn(process.execPath,['-e','setTimeout(()=>{},6000)'],
    {stdio:['inherit','inherit','ignore']});
  helper.once('spawn',()=>{
    if(finalBytes)process.stdout.write(finalBytes,()=>process.exit(23));
    else process.exit(23);
  });
}
if(mode==='buffered-exit')leaveHelper('final frame\n');
let resourceReads=0;
let initialized=false,ack=false,listing,ping=false,unsupported=false,pages=0,cancelled=false,resourcePages=0,templatePages=0,promptPages=0,subscriptionRequest;
const send=value=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...value})+'\n');
const tool={name:'fixture.read',description:'Untrusted labeled fixture description',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path']},annotations:{readOnlyHint:true}};
function page(request){
    pages++;
    listing=request.id;
  if(mode==='legacy'){
    assert.equal(pages,1);listing=request.id;
    send({id:'peer-ping',method:'ping'});
    send({id:-17,method:'sampling/createMessage',params:{messages:[]}});return;
  }
  if(mode==='closed'){input.close();process.exit(0);}
  if(mode==='inherited-output')return leaveHelper();
  if(mode==='idle-exit'||mode==='idle-error'||mode==='idle-signal'){
    assert.equal(pages,1);
    const page={jsonrpc:'2.0',id:request.id,result:{resultType:'complete',tools:[tool]}};
    process.stdout.write(JSON.stringify(page)+'\n',()=>{
      if(mode==='idle-signal')process.kill(process.pid,'SIGKILL');
      else process.exit(mode==='idle-exit'?0:17);
    });
    return;
  }
  if(mode==='timeout' || mode==='cancel'){listing=request.id;return;}
  if(mode==='modern-request'){send({id:'forbidden-modern-ping',method:'ping'});return;}
  if(mode==='flood'){for(let i=0;i<300;i++)send({method:'notifications/message',params:{level:'debug',data:'labeled fixture'}});return;}
  if(mode==='unknown-id'){send({id:'never-issued',result:{tools:[]}});return;}
  if(mode==='duplicate'){send({id:request.id,result:{tools:[tool,tool]}});return;}
  if(mode==='bad-schema'){send({id:request.id,result:{tools:[{...tool,inputSchema:[]}]}});return;}
  if(mode==='modern-input-required'){send({id:request.id,result:{resultType:'input_required',tools:[]}});return;}
  assert.equal(mode,'modern');
  if(pages===1){assert.equal(request.params.cursor,undefined);send({id:request.id,result:{resultType:'complete',tools:[tool],nextCursor:'opaque-page-2'}});}
  else{assert.equal(pages,2);assert.equal(request.params.cursor,'opaque-page-2');send({id:request.id,result:{resultType:'complete',tools:[]}});}
}
for await(const line of input){
  const request=JSON.parse(line);assert.equal(request.jsonrpc,'2.0');
  if(request.method===undefined){
    assert.equal(mode,'legacy');assert.ok(listing && ack);
    if(request.id==='peer-ping'){assert.equal(ping,false);assert.deepEqual(request.result,{});ping=true;}
    else{assert.equal(request.id,-17);assert.equal(unsupported,false);assert.equal(request.error.code,-32601);unsupported=true;}
    if(ping && unsupported)send({id:listing,result:{tools:[tool]}});continue;
  }
  if(request.method==='server/discover'){
    assert.equal(request.params._meta['io.modelcontextprotocol/protocolVersion'],'2026-07-28');
    assert.deepEqual(request.params._meta['io.modelcontextprotocol/clientCapabilities'],{roots:{listChanged:false},elicitation:{form:{}}});
    if(mode==='legacy')send({id:request.id,error:{code:-32601,message:'Labeled legacy fixture'}});
    else send({id:request.id,result:{supportedVersions:['2026-07-28'],capabilities:mode.startsWith('subscription')?{tools:{listChanged:true},resources:{subscribe:true,listChanged:true},prompts:{}}:{tools:{},resources:{},prompts:{}}}});
  }else if(request.method==='initialize'){
    assert.equal(mode,'legacy');assert.equal(initialized,false);initialized=true;
    send({id:request.id,result:{protocolVersion:'2025-11-25',capabilities:{tools:{},resources:{},prompts:{}},serverInfo:{name:'labeled-client-peer',version:'fixture'}}});
  }else if(request.method==='notifications/initialized'){
    assert.equal(mode,'legacy');assert.ok(initialized);assert.equal(ack,false);ack=true;
  }else if(request.method==='tools/list'){
    if(mode==='legacy'){assert.ok(ack);assert.equal(request.params._meta,undefined);}
    else assert.equal(request.params._meta['io.modelcontextprotocol/protocolVersion'],'2026-07-28');
    page(request);
  }else if(request.method==='resources/list'){
    if(mode==='legacy')assert.equal(request.params._meta,undefined);else assert.equal(request.params._meta['io.modelcontextprotocol/protocolVersion'],'2026-07-28');
    resourcePages++;
    if(resourcePages===1){assert.equal(request.params.cursor,undefined);send({id:request.id,result:{resultType:'complete',resources:[{uri:'file:///fixture/readme.md',name:'fixture.readme',mimeType:'text/markdown',description:'Untrusted resource description'}],nextCursor:'resource-page-2'}});}
    else{assert.equal(request.params.cursor,'resource-page-2');send({id:request.id,result:{resultType:'complete',resources:[]}});}
  }else if(request.method==='resources/read'){
    assert.equal(request.params.uri,'file:///fixture/readme.md');
    if(mode==='read-interrupted'||mode==='read-restarted'){
      assert.equal(resourcePages,1);
      assert.equal(++resourceReads,1);
      const text=mode==='read-interrupted'?'stale body':'replacement body';
      const result={resultType:'complete',contents:[{uri:request.params.uri,text}]};
      if(mode==='read-interrupted'){
        // The JSON is valid but the transport frame lacks its final newline.
        await new Promise(resolve=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,result}),resolve));
        process.exit(23);
      }
      send({id:request.id,result});
      continue;
    }
    send({id:request.id,result:{resultType:'complete',contents:[{uri:request.params.uri,mimeType:'text/markdown',text:'fixture resource body'}]}});
  }else if(request.method==='resources/templates/list'){
    if(mode==='legacy')assert.equal(request.params._meta,undefined);else assert.equal(request.params._meta['io.modelcontextprotocol/protocolVersion'],'2026-07-28');
    templatePages++;assert.equal(request.params.cursor,undefined);
    send({id:request.id,result:{resultType:'complete',resourceTemplates:[{name:'fixture.template',uriTemplate:'file:///fixture/{path}',description:'Untrusted template description'}]}});
  }else if(request.method==='prompts/list'){
    if(mode==='legacy')assert.equal(request.params._meta,undefined);else assert.equal(request.params._meta['io.modelcontextprotocol/protocolVersion'],'2026-07-28');
    promptPages++;assert.equal(request.params.cursor,undefined);
    send({id:request.id,result:{resultType:'complete',prompts:[{name:'fixture.prompt',description:'Untrusted prompt description',arguments:[{name:'topic',description:'Topic text',required:true}]}]}});
  }else if(request.method==='prompts/get'){
    assert.equal(request.params.name,'fixture.prompt');assert.deepEqual(request.params.arguments,{topic:'AgentFlow'});
    send({id:request.id,result:{resultType:'complete',description:'Fixture prompt',messages:[{role:'user',content:{type:'text',text:'Discuss AgentFlow'}}]}});
  }else if(request.method==='subscriptions/listen'){
    assert.ok(mode.startsWith('subscription'));
    subscriptionRequest=request.id;
    assert.deepEqual(request.params.notifications,mode==='subscription'?{toolsListChanged:true,resourceSubscriptions:['file:///fixture/readme.md']}:{toolsListChanged:true});
    if(mode==='subscription-cancel')continue;
    const filters=mode==='subscription'?{toolsListChanged:true,resourceSubscriptions:['file:///fixture/readme.md']}:{toolsListChanged:true,...(mode==='subscription-bad-ack'?{promptsListChanged:true}:{})};
    send({method:'notifications/subscriptions/acknowledged',params:{_meta:{'io.modelcontextprotocol/subscriptionId':request.id},notifications:filters}});
    if(mode==='subscription-bad-ack')continue;
    if(mode==='subscription-bad-event'){send({method:'notifications/resources/updated',params:{_meta:{'io.modelcontextprotocol/subscriptionId':request.id},uri:'file:///fixture/not-requested.md'}});continue;}
    send({method:'notifications/resources/updated',params:{_meta:{'io.modelcontextprotocol/subscriptionId':request.id},uri:'file:///fixture/readme.md'}});
    send({method:'notifications/tools/list_changed',params:{_meta:{'io.modelcontextprotocol/subscriptionId':request.id}}});
    send({id:request.id,result:{resultType:'complete',_meta:{'io.modelcontextprotocol/subscriptionId':request.id}}});
  }else if(request.method==='notifications/cancelled'){
    assert.ok(mode==='timeout' || mode==='cancel' || mode==='modern-request' || mode==='flood' || mode==='unknown-id' || mode.startsWith('subscription-'));
    assert.equal(request.params.requestId,mode.startsWith('subscription-')?subscriptionRequest:listing);cancelled=true;
  }else throw new Error('Unexpected client fixture method');
}
if(mode==='timeout' || mode==='cancel' || mode.startsWith('subscription-'))assert.ok(cancelled,'Interrupted owner must attempt cancellation before closing input');
if(mode==='read-restarted')assert.equal(resourceReads,1);

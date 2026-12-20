// Independent stdio peer. The fixed private marker is the only write target.
// Keep one built-in compatibility case. Other cases use the peer’s own contract.
import {appendFileSync,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {basename} from 'node:path';
import {pathToFileURL} from 'node:url';
const [mode,marker,schema]=process.argv.slice(2);
const reply=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
const dynamic=['notify','drift','duplicate','refresh-loss','stable'].includes(mode);
const external=mode!=='complete';
const interactive=['form-accept','form-no','form-decline','form-cancel','form-lost'].includes(mode);
const inputSchema={type:'object',properties:{body:{type:'string',minLength:1,maxLength:32},
  tags:{type:'array',items:{type:'string',enum:['test','demo']},maxItems:2}},
  required:['body','tags'],additionalProperties:false};
const outputSchema={type:'object',properties:{written:{type:'boolean'}},required:['written'],additionalProperties:false};
if(mode==='regex')inputSchema.properties.body.pattern='(x+)+$';
if(mode==='reference')inputSchema.properties.body={$ref:'#'};
if(mode==='bad-type')inputSchema.properties.body.type='unknown';
let lists=0;
let first,second,cancelled=false;
for await(const line of createInterface({input:process.stdin})){
  const {id,method,params}=JSON.parse(line);
  if(method==='server/discover'){
    reply(id,{supportedVersions:['2026-07-28'],capabilities:{tools:dynamic?{listChanged:true}:{}}});
  }else if(method==='tools/list'){
    ++lists;
    if(mode==='refresh-loss'&&lists===2)process.exit(0);
    // The peer can change its schema without advertising notifications.
    // Keep the approved arguments valid so only revalidation catches it.
    if(mode==='silent-schema'&&lists>1)inputSchema.properties.body.maxLength=24;
    const tool={name:'fixture.write',description:mode==='drift'&&lists>1?'Changed':'Write marker',...(external?{inputSchema,outputSchema}:{inputSchema:JSON.parse(schema)})};
    if(lists===2&&['stable','duplicate'].includes(mode)){
      reply(id,{resultType:'complete',tools:mode==='stable'?[]:[tool],nextCursor:'more'});
    }else{
      if(lists===3)assert.equal(params.cursor,'more');
      reply(id,{resultType:'complete',tools:[tool]});
    }
    if(mode==='notify'&&lists===1){
      for(let i=0;i<200&&!readFileSync(marker,'utf8').includes('review');++i)
        await new Promise(resolve=>setTimeout(resolve,10));
      process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/tools/list_changed',params:{}})+'\n');
      appendFileSync(marker,'notified\n');
    }
  }else if(method==='tools/call'){
    if((dynamic&&mode!=='stable')||mode==='silent-schema'){
      appendFileSync(marker,'unexpected dispatch\n');
      reply(id,{resultType:'complete',content:[]});
      continue;
    }
    if(mode==='stable')assert.equal(lists,3);
    assert.equal(params.name,'fixture.write');
    assert.deepEqual(params.arguments,external?{body:'record',tags:['test']}:{url:'https://example.invalid/'});
    if(!first){
      first=id;
      assert.equal(readFileSync(marker,'utf8'),'fixture\n');
      if(interactive){
        assert.equal(params.inputResponses,undefined);
        reply(id,{resultType:'input_required',requestState:'PRIVATE-CONTINUATION',inputRequests:{
          '0':{method:'roots/list',params:{}},
          'confirm-10':{method:'elicitation/create',params:{mode:'form',message:'Write the fixture?',
            requestedSchema:{type:'object',properties:{approved:{type:'boolean'}},required:['approved'],additionalProperties:false}}}
        }});
        continue;
      }
      appendFileSync(marker,(external?params.arguments.body+' ': '')+id+'\n');
      if(mode==='inherited-write'){
        // The effect is durable but no acknowledgement reaches the caller.
        // A helper that inherited stdout must not keep the request alive.
        const helper=spawn(process.execPath,['-e','setTimeout(()=>{},7000)'],
          {stdio:['ignore','inherit','ignore']});
        helper.once('spawn',()=>process.exit(23));
        continue;
      }
      if(mode==='complete'||mode==='stable')reply(id,{resultType:'complete',content:[],structuredContent:{written:true}});
      else if(mode==='peer-error')reply(id,{resultType:'complete',isError:true,content:[{type:'text',text:'PRIVATE'}]});
      else if(mode==='invalid-output')reply(id,{resultType:'complete',content:[],structuredContent:{written:'PRIVATE'}});
      else if(mode==='malformed')reply(id,{resultType:'complete',content:'PRIVATE-MALFORMED'});
      else reply(id,{resultType:'input_required',requestState:'PRIVATE-CONTINUATION'});
    }else{
      assert.ok(!second);
      assert.notEqual(id,first);
      assert.equal(params.requestState,'PRIVATE-CONTINUATION');
      second=id;
      if(interactive){
        const written=mode==='form-accept'||mode==='form-lost';
        assert.deepEqual(params.inputResponses,{
          '0':{roots:[{name:basename(process.cwd()),uri:pathToFileURL(process.cwd()).href}]},
          'confirm-10':mode==='form-cancel'?{action:'cancel'}:mode==='form-decline'?{action:'decline'}:
            {action:'accept',content:{approved:written}}
        });
        assert.equal(readFileSync(marker,'utf8'),'fixture\n');
        if(written)appendFileSync(marker,'record '+id+'\n');
        if(mode==='form-lost')process.exit(23);
        reply(id,{resultType:'complete',content:[],structuredContent:{written}});
        continue;
      }
      appendFileSync(marker,id+'\n');
      if(mode==='disconnect')process.exit(0);
    }
  }else if(method==='notifications/cancelled'){
    assert.ok(second&&!cancelled);
    assert.equal(params.requestId,second);
    cancelled=true;
  }else assert.fail('unexpected method');
}
if(mode==='timeout'||mode==='cancel')assert.ok(cancelled);

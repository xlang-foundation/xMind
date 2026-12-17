// Independent stdio peer. The fixed private marker is the only write target.
// Use the supported browser-check schema, without starting a browser.
import {appendFileSync,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const [mode,marker,schema]=process.argv.slice(2);
const reply=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
const dynamic=['notify','drift','duplicate','refresh-loss','stable'].includes(mode);
let lists=0;
let first,second,cancelled=false;
for await(const line of createInterface({input:process.stdin})){
  const {id,method,params}=JSON.parse(line);
  if(method==='server/discover'){
    reply(id,{supportedVersions:['2026-07-28'],capabilities:{tools:dynamic?{listChanged:true}:{}}});
  }else if(method==='tools/list'){
    ++lists;
    if(mode==='refresh-loss'&&lists===2)process.exit(0);
    const tool={name:'fixture.write',description:mode==='drift'&&lists>1?'Changed':'Write marker',inputSchema:JSON.parse(schema)};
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
    if(dynamic&&mode!=='stable'){
      appendFileSync(marker,'unexpected dispatch\n');
      reply(id,{resultType:'complete',content:[]});
      continue;
    }
    if(mode==='stable')assert.equal(lists,3);
    assert.equal(params.name,'fixture.write');
    assert.deepEqual(params.arguments,{url:'https://example.invalid/'});
    if(!first){
      first=id;
      assert.equal(readFileSync(marker,'utf8'),'fixture\n');
      appendFileSync(marker,id+'\n');
      if(mode==='complete'||mode==='stable')reply(id,{resultType:'complete',content:[],structuredContent:{written:true}});
      else if(mode==='malformed')reply(id,{resultType:'complete',content:'PRIVATE-MALFORMED'});
      else reply(id,{resultType:'input_required',requestState:'PRIVATE-CONTINUATION'});
    }else{
      assert.ok(!second);
      assert.notEqual(id,first);
      assert.equal(params.requestState,'PRIVATE-CONTINUATION');
      second=id;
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

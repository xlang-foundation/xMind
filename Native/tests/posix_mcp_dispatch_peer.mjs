// Independent stdio peer. The fixed private marker is the only write target.
// Use the supported browser-check schema, without starting a browser.
import {appendFileSync,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const [mode,marker,schema]=process.argv.slice(2);
const reply=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
let first,second,cancelled=false;
for await(const line of createInterface({input:process.stdin})){
  const {id,method,params}=JSON.parse(line);
  if(method==='server/discover'){
    reply(id,{supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
  }else if(method==='tools/list'){
    reply(id,{resultType:'complete',tools:[{name:'fixture.write',description:'Write marker',inputSchema:JSON.parse(schema)}]});
  }else if(method==='tools/call'){
    assert.equal(params.name,'fixture.write');
    assert.deepEqual(params.arguments,{url:'https://example.invalid/'});
    if(!first){
      first=id;
      assert.equal(readFileSync(marker,'utf8'),'fixture\n');
      appendFileSync(marker,id+'\n');
      if(mode==='complete')reply(id,{resultType:'complete',content:[],structuredContent:{written:true}});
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

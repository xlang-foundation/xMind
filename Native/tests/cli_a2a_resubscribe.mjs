// The local test peer returns only a saved subscription receipt. No remote
// agent, external connection, or real credential is used.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
const execute=promisify(execFile);

export async function checkSubscriptionIds(program){
 const token=randomBytes(32).toString('hex');
 const receipt={operation_id:'op',agent_id:'example',task_id:'task',subscription_id:'sub',
  subscription_state:'closed',last_event_id:'0',events:[]};
 let payload,calls=0;
 const peer=createServer(async(req,res)=>{
  assert.equal(req.method,'POST');
  assert.equal(req.url,'/v1/operations/op/a2a/resubscribe');
  assert.ok(req.headers.authorization==='Bearer '+token);
  let body='';for await(const chunk of req)body+=chunk;
  assert.deepEqual(JSON.parse(body),{});calls++;
  res.end(JSON.stringify(payload));
 });
 peer.listen(0,'127.0.0.1');await once(peer,'listening');
 try{
  for(const key of ['task_id','subscription_id']){
   for(const suffix of ['0','\0','\n','\r']){
    payload={...receipt,[key]:receipt[key]+suffix+'end'};
    const before=calls;
    const result=await execute(program,['--port',String(peer.address().port),'a2a-resubscribe','op'],
     {env:{...process.env,XMIND_AUTH_TOKEN:token},timeout:5000,windowsHide:true}).catch(error=>error);
    assert.equal(calls,before+1);
    if(suffix==='0'){
     assert.equal(result.stderr,'');assert.deepEqual(JSON.parse(result.stdout),payload);
    }else{
     assert.equal(result.code,1);assert.equal(result.stdout,'');assert.match(result.stderr,/Invalid A2A task resubscription/);
    }
   }
  }
 }finally{peer.close();await once(peer,'close');}
}

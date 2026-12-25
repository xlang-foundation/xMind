'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {BrowserSessionClient}=require('../browser.js');
const {EventStreamSubscription}=require('../../../extensions/vscode/client');

const frame=(kind,data,id)=>`${id===undefined?'':`id: ${id}\n`}event: ${kind}\ndata: ${JSON.stringify(data)}\n\n`;
const run={id:'root',session_id:'session',state:'running',parent_id:'',node_id:'',graph_root:false};
const event=seq=>({seq,run_id:'root',kind:'model.text',data:{text:`Committed ${seq}`}});
async function until(predicate){
  for(let attempt=0;attempt<30;attempt++){
    if(predicate())return;
    await new Promise(resolve=>setImmediate(resolve));
  }
  throw Error('Stream observation did not settle');
}

test('browser stream deadline reconnects from the accepted cursor without replaying effects',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const requests=[],delivered=[],errors=[],tasks=[],ended=[],encoder=new TextEncoder();
  const client=new BrowserSessionClient('http://127.0.0.1:60405',{
    fetchImpl:async(url,options)=>{
      requests.push({url,options});
      const after=Number(new URL(url).searchParams.get('after'));
      const observation=frame('observation',{run,after,scope:'run'});
      if(requests.length===1){
        return new Response(new ReadableStream({start(controller){
          controller.enqueue(encoder.encode(observation+frame('committed',event(1),1)));
          options.signal.addEventListener('abort',()=>controller.error(options.signal.reason),{once:true});
        }}),{headers:{'Content-Type':'text/event-stream'}});
      }
      return new Response(observation+frame('committed',event(2),2)+frame('end',{reason:'terminal',after:2}),{
        headers:{'Content-Type':'text/event-stream'}
      });
    }
  });
  const subscription=new EventStreamSubscription({
    current:()=>true,onEvent:value=>delivered.push(value.seq),onError:error=>errors.push(error),
    onEnd:value=>ended.push(value),schedule:(callback,delay)=>{tasks.push({callback,delay});return callback;},unschedule:()=>{}
  });
  try{
    subscription.watch({client,root:'root',session:'session',scope:'run',generation:0,after:0});
    await until(()=>subscription.cursor===1);
    const parentSignal=subscription.abort.signal;
    t.mock.timers.tick(35000);
    await until(()=>tasks.length||errors.length);
    assert.deepEqual(errors,[],'A request deadline must use bounded read-only transport recovery');
    assert.equal(parentSignal.aborted,false,'Deadline expiry must not cancel the selected subscription');
    assert.equal(tasks.length,1);
    assert.equal(tasks[0].delay,500,'Keep the existing retry schedule');
    tasks.shift().callback();
    await until(()=>ended.length===1);
    assert.deepEqual(delivered,[1,2]);
    assert.equal(new URL(requests[1].url).searchParams.get('after'),'1');
    assert.equal(requests.length,2);
    assert.ok(requests.every(request=>request.options.method==='GET'));
    assert.equal(ended[0].reason,'terminal');
    assert.equal(subscription.cursor,2);
  }finally{
    subscription.dispose();
    t.mock.timers.reset();
  }
});

test('only a live event subscription rejected for authentication requests owner renewal',async()=>{
  const losses=[],requests=[];
  for(const status of [403,502,401]){
    const client=new BrowserSessionClient('http://127.0.0.1:12345',{
      fetchImpl:async(url,init)=>{requests.push(init.method);return {status};},
      onOwnerSessionLost:id=>losses.push([status,id])
    });
    assert.equal((await client.openEventStream('/events')).status,status);
  }
  assert.deepEqual(requests,['GET','GET','GET']);
  assert.deepEqual(losses,[[401,undefined]]);
});

test('retired peer reconnect never treats a lost command reply as a rejected admission',async()=>{
  const calls=[],losses=[];
  for(const [status,detail] of [[503,'Workspace owner changed; check saved results before retrying'],[503,'Busy'],[401,'Browser view session belongs to a retired workspace owner']]){
    const client=new BrowserSessionClient('http://127.0.0.1:12345',{
      requestSignal:()=>undefined,fetchImpl:async(url,init)=>{calls.push(init.method);return {ok:false,status,json:async()=>({detail})};},
      onOwnerSessionLost:id=>losses.push([status,id])
    });
    await assert.rejects(client.request('/commands',{id:'unknown'},1000,'POST',()=>{}));
  }
  assert.deepEqual(calls,['POST','POST','POST']);
  assert.deepEqual(losses,[[503,undefined],[401,undefined]]);
});

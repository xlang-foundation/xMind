'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {SessionHistoryPager}=require(join(process.env.XMIND_TEST_RENDERER_ROOT||join(__dirname,'..'),'client.js'));

function page(start,last,more=true){
  const messages=Array.from({length:last-start+1},(_,i)=>({seq:start+i,id:'msg_'+(start+i)}));
  return {messages,has_more:more,next_before:more?messages[0].id:null,turn_metrics:[{last}]};
}
const ids=view=>view.history.map(item=>item.seq);

test('a final reply and metrics arrive even while the older page is stalled',async()=>{
 let release,latest=page(3,4);
 const pager=new SessionHistoryPager({historyPage:(_,limit,before)=>before?
   new Promise(resolve=>release=resolve):latest},2);
 await pager.select('one');
 const older=pager.older();
 latest=page(4,5);
 const final=await pager.refresh();
 assert.deepEqual(ids(final),[3,4,5]);
 assert.equal(final.historyLoading,true);
 assert.deepEqual(final.turnMetrics,[{last:5}]);
 release(page(1,2,false));
 const joined=await older;
 assert.deepEqual(ids(joined),[1,2,3,4,5]);
 assert.equal(joined.historyLoading,false);
 assert.equal(joined.historyHasMore,false);
 assert.deepEqual(joined.turnMetrics,[{last:5}]);
});

test('retired older cursor cannot splice stale rows into a new suffix',async()=>{
 let release,n=0;
 const pager=new SessionHistoryPager({historyPage:(_,limit,before)=>{
   if(before==='msg_3')return new Promise(resolve=>release=resolve);
   const end=before?Number(before.slice(4))-1:++n===1?4:20;
   return page(end-1,end);
 }},2);
 await pager.select('one');
 const older=pager.older();
 await pager.refresh();
 release(page(1,2,false));
 const view=await older;
 assert.deepEqual(ids(view),[15,16,17,18,19,20]);
 assert.equal(view.historyHasMore,true);
 assert.equal(view.historyLoading,false);
 assert.deepEqual(ids(await pager.older()),[13,14,15,16,17,18,19,20]);
});

test('overlapping terminal refreshes share a trailing read even when the first read fails',async()=>{
 let fail,reads=0;
 const pager=new SessionHistoryPager({historyPage:()=>{
   reads++;
   if(reads===2)return new Promise((_,reject)=>fail=reject);
   return page(1,reads,false);
 }});
 await pager.select('one');
 const first=pager.refresh(),pending=Array.from({length:12},()=>pager.refresh());
 fail(Error('Disconnected'));
 await assert.rejects(first,/Disconnected/);
 for(const result of await Promise.all(pending))assert.deepEqual(ids(result),[1,2,3]);
 assert.equal(reads,3);
});

test('a pending refresh cannot follow a switch to another session',async()=>{
 const calls=[];let release;
 const pager=new SessionHistoryPager({historyPage:session=>{
   calls.push(session);
   return session==='old'?new Promise(resolve=>release=resolve):page(7,8,false);
 }});
 const old=pager.select('old'),pending=pager.refresh();
 const fresh=await pager.select('new');
 release(page(1,2,false));
 assert.deepEqual(await old,fresh);
 assert.deepEqual(await pending,fresh);
 assert.deepEqual(calls,['old','new']);
});

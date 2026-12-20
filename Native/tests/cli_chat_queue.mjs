// Drive the native console through a lost response, without a provider.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {realpath,stat} from 'node:fs/promises';

// Optional unified executable mode uses a real POSIX directory identity.
export async function verifyChatQueue(binary,workspace){
  const root=workspace&&await realpath(workspace),info=root&&await stat(root,{bigint:true});
  const workspace_id=info&&'posix-local-file-v1:'+info.dev+':'+info.ino,authority_id='a'.repeat(32);
  const token=randomBytes(32).toString('hex'),route='/v1/sessions/session/inbox';
  const prompt='Keep this draft · 测试', pending={id:'pending',session_id:'session',created_ms:1,state:'queued',content:'First'};
  const fast=()=>['fastClaim','changedClaim'].includes(scenario);
  let scenario,posts,lookups,snapshots,saved,peerError;
  const server=createServer(async(req,res)=>{
    try{
      assert.equal(req.headers.authorization,'Bearer '+token);
      const path=req.url.split('?')[0];
      const send=(body,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
      if(req.method==='POST'){
        assert.equal(path,route);
        let data='';req.setEncoding('utf8');
        for await(const chunk of req)data+=chunk;
        const payload=JSON.parse(data);
        assert.equal(++posts,1);assert.equal(payload.content,prompt);
        assert.match(payload.id,/^inbox_[a-f0-9]{32}$/);
        saved={...pending,id:payload.id,content:payload.content};
        if(root){
          assert.equal(payload.expected_workspace_id,workspace_id);
          assert.equal(payload.expected_workspace_authority_id,authority_id);
          assert.equal(payload.expected_workspace_revision,4);
          Object.assign(saved,{workspace_id,workspace_revision:4});
        }
        if(scenario==='reject')return send({detail:'Agent queue is full'},503);
        if(scenario==='badAck')return send({...saved,id:'another'},202);
        if(scenario==='gateway')return send({},502);
        if(['accepted','fastClaim','changedClaim'].includes(scenario))return send(saved,202);
        res.destroy();return;
      }
      assert.equal(req.method,'GET');
      if(root&&path==='/v1/workspace')return send({root,workspace_id,authority_id,configured:true});
      if(root&&path==='/v1/workspace/membership')return send({workspace_id,revision:scenario==='noMembership'?0:4});
      if(path==='/v1/health')return send({agent_execution:true,session_inbox_dispatch:true,inbox_receipts:true});
      if(path==='/v1/runs/root')return send({id:'root',session_id:'session',parent_id:'',state:saved&&fast()?'completed':'running'});
      if(path==='/v1/runs/successor')return send({id:'successor',session_id:'session',parent_id:'',state:'completed'});
      if(path==='/v1/runs/successor/events'||path==='/v1/runs/successor/operations')return send([]);
      if(path==='/v1/runs/root/events'||path==='/v1/runs/root/operations'||path==='/v1/sessions/session/history')return send([]);
      if(path===route){
        assert.ok(++snapshots<15,'Held prompt caused polling loop');
        if(fast()&&saved)return send({items:[
          {...pending,state:'claimed',run_id:'stale'},
          {...saved,created_ms:scenario==='changedClaim'?2:1,state:'claimed',run_id:'successor'}]});
        const item={...pending};
        if(scenario==='held')item.hold_reason='previous_turn_failed';
        if(scenario==='lateHold'&&snapshots>1)item.hold_reason='workspace_changed';
        return send({items:[item]});
      }
      assert.equal(path,route+'/'+saved.id);assert.equal(++lookups,1);
      const receipt={...saved};delete receipt.content;
      if(scenario==='missing')return send({},404);
      if(scenario==='foreign')receipt.session_id='another';
      if(scenario==='wrongId')receipt.id='another';
      if(scenario==='wrongWorkspace')receipt.workspace_id='another';
      if(scenario==='wrongRevision')receipt.workspace_revision=5;
      if(scenario==='cancelled')receipt.state='cancelled';
      if(scenario==='claimed')Object.assign(receipt,{state:'claimed',run_id:'successor'});
      if(scenario==='invalidClaim')receipt.state='claimed';
      if(scenario==='lostHeld')receipt.hold_reason='provider_key_unavailable';
      if(scenario==='invalidHold')receipt.hold_reason='PRIVATE';
      if(scenario==='extra')receipt.other='PRIVATE';
      send(receipt);
    }catch(error){peerError=error;res.destroy();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    for(scenario of ['fastClaim','changedClaim','accepted','lost','lostHeld','invalidHold','gateway','badAck','claimed','cancelled','reject','missing','wrongId','foreign','extra','invalidClaim','waiting','held','lateHold',
                     ...(root?['wrongWorkspace','wrongRevision','noMembership']:[])]){
      posts=lookups=snapshots=0;saved=undefined;
      const held=['held','lateHold'].includes(scenario),waiting=held||scenario==='waiting';
      const port=String(server.address().port);
      const child=spawn(binary,[...(root?['--port',port,'--workspace',root]:[port]),'chat',...(waiting?['session']:[])],
        {env:{...process.env,XMIND_AUTH_TOKEN:token,XMIND_CLI_OUTPUT:'json'},timeout:6000,windowsHide:true});
      let out='',err='',sent=false;
      child.stderr.setEncoding('utf8').on('data',chunk=>err+=chunk);
      child.stdout.setEncoding('utf8').on('data',chunk=>{
        out+=chunk;
        if(!sent&&out.includes('"type":"prompt_')&&out.endsWith('\n')){
          sent=true;
          // An unconfirmed receipt terminates chat immediately. Sending /exit
          // here races the child closing stdin. Still require its failure below.
          if(out.includes('"type":"prompt_queue_unconfirmed"'))return;
          if(fast())child.stdin.end();
          else child.stdin.write('/exit\n');
        }
      });
      if(!held)child.stdin.write((waiting?'':'/watch root\n')+prompt+'\n');
      const [code,signal]=await once(child,'close');
      if(peerError)throw peerError;
      assert.equal(signal,null,scenario+' '+err+out);
      assert.ok(!(out+err).includes(token));assert.doesNotMatch(out+err,/PRIVATE/);
      const records=out.trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.type.startsWith('prompt_'));
      assert.equal(records.length,1,scenario+' '+out+err);
      const [record]=records;
      if(scenario==='noMembership'){
        assert.equal(posts,0);assert.equal(lookups,0);assert.equal(record.content,prompt);
        assert.equal(record.type,'prompt_queue_rejected');assert.equal(record.reason,'workspace_unverified');
        assert.equal(code,0);continue;
      }
      assert.equal(posts,held?0:1,scenario);
      assert.equal(lookups,held||['accepted','fastClaim','changedClaim','reject'].includes(scenario)?0:1,scenario);
      if(fast()){
        const rows=out.trim().split('\n').map(line=>JSON.parse(line));
        if(scenario==='changedClaim'){
          assert.notEqual(code,0);assert.match(err,/identity changed/);
          assert.ok(!rows.some(r=>r.type==='queued_run'));continue;
        }
        assert.deepEqual(rows.filter(r=>r.type==='queued_run').map(r=>[r.inbox_id,r.run.id]),[[saved.id,'successor']],err+out);
        assert.deepEqual(rows.filter(r=>r.type==='turn_finished'&&r.queued).map(r=>r.run_id),['successor']);
      }
      if(held){
        assert.equal(record.type,'prompt_held');assert.equal(record.inbox_id,pending.id);
        assert.equal(record.hold_reason,scenario==='held'?'previous_turn_failed':'workspace_changed');
        assert.match(err,/on hold/);
      }else if(['invalidHold','missing','foreign','wrongId','extra','invalidClaim','reject','wrongWorkspace','wrongRevision'].includes(scenario)){
        assert.equal(record.type,scenario==='reject'?'prompt_queue_rejected':'prompt_queue_unconfirmed');
        assert.equal(record.content,prompt);assert.equal(record.inbox_id,saved.id);
        if(scenario!=='reject'){assert.notEqual(code,0);assert.match(err,/No retry was sent/);continue;}
      }else{
        assert.equal(record.type,scenario==='cancelled'?'prompt_cancelled':'prompt_queued');
        assert.equal(record.item.id,saved.id);assert.equal(record.item.content,prompt);
        assert.equal(record.recovered,['accepted','fastClaim','changedClaim'].includes(scenario)?undefined:true);
        if(scenario==='claimed')assert.equal(record.item.run_id,'successor');
        if(scenario==='lostHeld')assert.equal(record.item.hold_reason,'provider_key_unavailable');
      }
      assert.equal(code,0,err);
    }
    console.log('Native chat queue admission, receipt recovery and hold handling passed');
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}

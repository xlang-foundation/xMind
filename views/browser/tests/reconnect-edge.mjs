// Manual Edge exercise. Serve the generated UI against an in-memory HTTP fixture.
// No native runtime, credentials, model calls or workspace files are used.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const assets=process.env.XMIND_BROWSER_TEST_ASSETS;
if(!assets)throw Error('Set XMIND_BROWSER_TEST_ASSETS to the generated browser UI directory');
const page=readFileSync(join(assets,'index.html'));
const workspace={workspace_id:'posix-local-file-v1:edge-fixture',root:'/fixture',name:'Reconnect test'};
const session={id:'existing',title:'Session expiry test'};
// Enter //Users/me/目录 with spaces/file.cpp into each composer.
const literalSlash=process.argv.includes('--literal-slash');
const longActivity=process.argv.includes('--long-activity');
const lateActivity=longActivity&&process.argv.includes('--late-activity');
// Combine with --long-activity --late-activity to simulate missed messages
// during the same delayed event. The first 40-message page misses rows 5–45.
const historyGap=lateActivity&&process.argv.includes('--history-gap');
const historyRace=lateActivity&&process.argv.includes('--history-race');
// Open two independent Edge windows. The second must retain the elapsed
// execution time and silence, even without the first window's sessionStorage.
const commandClock=process.argv.includes('--command-clock')&&!longActivity;
const progress=commandClock||longActivity||process.argv.includes('--retry-progress');
const busy={id:'busy',session_id:session.id,state:'running',parent_id:'',node_id:'',graph_root:false};

// Replay the order observed in the live empty-stream recovery, holding
// request two open so its status can be inspected before and after reload.
function retryEvents(){
  const now=Date.now(),first='a'.repeat(32),second='b'.repeat(32);
  return [
    ['run.running',{started_ms:now-55000}],
    ['budget.model_call.started',{attempt_id:first,at_ms:now-54000}],
    ['budget.model_call.finished',{attempt_id:first}],
    ['agent.incomplete_action_retry',{action_error:'empty',rejected_attempt:first,retry_format:'json'}],
    ['budget.model_call.started',{attempt_id:second,at_ms:now-3000}],
    ['agent.model_call_limits',{attempt_id:second,response_format:'json',idle_ms:60000,deadline_ms:480000,remaining_ms:500000,run_ms:600000}],
    ['budget.model_call.finished',{attempt_id:first}]
  ].map(([kind,data],i)=>({seq:i+1,run_id:busy.id,kind,data}));
}
function serve(queued){
  const events=progress?retryEvents():[];
  if(commandClock){
    events.length=0;
    const now=Date.now(),operation_id='build-clock',tool='run_process';
    const bytes=Buffer.from('[1/33] Building target\n');
    const add=(kind,data)=>events.push({seq:events.length+1,run_id:busy.id,kind,data});
    add('run.running',{started_ms:now-140000});
    add('tool.started',{activity_id:operation_id,operation_id,name:'run_command',arguments:{executable:'cmake'}});
    add('operation.awaiting_approval',{operation_id,tool});
    add('operation.executing',{operation_id,tool,at_ms:now-60000});
    add('process.output',{operation_id,profile_id:'workspace-command',at_ms:now-45000,
      channel:'stdout',offset:0,encoding:'hex',retained_bytes:bytes.length,data:bytes.toString('hex')});
  }
  if(longActivity){
    events.length=0;
    for(let i=0;i<128;i++){
      const call=lateActivity&&i===3?{activity_id:'row-3',operation_id:'command-3',name:'run_command',
        arguments:{executable:'make'}}:{activity_id:'read-'+i,name:'read_file',arguments:{path:'src/file-'+i+'.js'}};
      events.push({seq:2*i+1,run_id:busy.id,kind:'tool.started',data:call},
        {seq:2*i+2,run_id:busy.id,kind:i?'tool.completed':'tool.failed',
         data:{...call,data:call.operation_id?{exit_code:0,elapsed_ms:230}:{elapsed_ms:i+1,offset:1,lines_read:2,has_more:false}}});
    }
  }
  let id,reads=0,writes=0,heldHistory;
  const replay=!queued&&process.argv.includes('--socket-close');
  const mode=commandClock?'Command clock':longActivity?'Long activity':progress?'Retry progress':queued?'Queue':'Send';
  const admission=queued?'/v1/sessions/existing/inbox':'/v1/runs';
  const server=createServer(async(req,res)=>{
    const base='http://127.0.0.1:'+server.address().port;
    if(req.headers.host!==base.slice(7)||(req.headers.origin&&req.headers.origin!==base)){
      res.writeHead(403).end();return;
    }
    const path=new URL(req.url,base).pathname;
    res.setHeader('Cache-Control','no-store');
    const json=(value,status=200)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
    if(path==='/ui/')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page);
    if(/^\/ui\/[a-z-]+\.(js|css)$/.test(path)){
      try{
        const data=readFileSync(join(assets,path.slice(4)));
        return res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css'}).end(data);
      }catch{return json({},404);}
    }
    if(progress&&req.method==='POST'&&path===admission)return json({},403);
    if(req.method==='POST'&&path===admission){
      let body='';
      for await(const chunk of req){body+=chunk;if(body.length>65536)return res.destroy();}
      ++writes;
      let received;
      try{
        const data=JSON.parse(body);
        received=data.id;
        if(literalSlash){
          if((queued?data.content:data.prompt)!=='/Users/me/目录 with spaces/file.cpp'){
            console.error(mode,'literal path mismatch');
            process.exitCode=1;
            return json({},400);
          }
          console.log(mode,'exact literal path');
        }
      }catch{return json({},400);}
      if(typeof received!=='string'||!(queued?/^inbox_[0-9a-f]{32}$/:/^[0-9a-f]{32}$/).test(received))return json({},400);
      if(writes>1){
        if(replay&&writes===2&&received===id&&reads===0){
          console.log(mode,'socket replay with identical ID',id);
          return json({detail:'Run already exists'},409);
        }
        console.error(mode,'unexpected POST',received);
        process.exitCode=1;
        return json({},409);
      }
      id=received;
      console.log(mode,'drop POST response',id);
      if(replay)return res.destroy();
      // Sending headers before cutting the body avoids automatic transport retries.
      res.writeHead(202,{'Content-Type':'application/json','Content-Length':'80'});
      res.write('{',()=>res.destroy());
      return;
    }
    if(id&&path===admission+'/'+id&&req.method==='GET'){
      ++reads;
      console.log(mode,'GET',id,{reads,writes,status:reads===1?401:404});
      return reads===1?json({detail:'Browser view session is no longer active'},401):json({detail:'Still pending'},404);
    }
    switch(path){
      case '/ui/session':return json({connected:true});
      case '/ui/workspaces':return json({selected_workspace_id:workspace.workspace_id,workspaces:[{...workspace,folders:[{...workspace,folder_id:workspace.workspace_id,ordinal:0}]}]});
      case '/v1/workspace':return json({workspace_id:workspace.workspace_id,root:workspace.root,configured:true,authority_id:'b'.repeat(32)});
      case '/v1/workspace/files':return json({path:'.',workspace_id:workspace.workspace_id,entries:[],truncated:false});
      case '/v1/health':return json({agent_execution:true,session_inbox_dispatch:true,inbox_receipts:true});
      case '/v1/models':return json({models:['fixture']});
      case '/v1/graphs':return json({graphs:[]});
      // In progress mode a creation attempt receives a malformed 200
      // (the catalogue instead of a session). Existing observation must resume.
      case '/v1/sessions':return json([session]);
      case '/v1/sessions/existing/messages':{
        if(!historyGap&&!historyRace)return json({messages:[],has_more:false,next_before:null});
        const query=new URL(req.url,base).searchParams;
        const before=query.get('before');
        const size=historyRace?(events.length>256?43:42):(events.length>256?85:4);
        const end=before?Number(before.slice(4))-1:size;
        // Load older messages, then press Enter to publish row 43. Press
        // Enter again to fail the old page and exercise the retry control.
        if(historyRace&&before&&!heldHistory&&events.length===256){
          heldHistory=()=>json({},503);
          console.log('Holding older page',before);
          return;
        }
        const start=Math.max(0,end-Number(query.get('limit')));
        const messages=Array.from({length:end-start},(_,i)=>{
          const seq=start+i+1;
          return {id:'msg_'+seq,seq,role:seq%2?'user':'assistant',data:{content:'History row '+seq}};
        });
        return json({messages,has_more:start>0,next_before:start?messages[0].id:null});
      }
      case '/v1/sessions/existing/permissions':return json({session_id:session.id,requests:[]});
      case '/v1/sessions/existing/inbox':return json({items:[]});
      case '/v1/sessions/existing/runs':return json(queued&&!id?[busy]:[]);
      case '/v1/runs/busy':return json(busy);
      case '/v1/runs/busy/events/stream':{
        if(!progress)return json({},404);
        const after=Number(new URL(req.url,base).searchParams.get('after'));
        res.writeHead(200,{'Content-Type':'text/event-stream'});
        const frame=(type,value)=>res.write('event: '+type+'\ndata: '+JSON.stringify(value)+'\n\n');
        frame('observation',{run:busy,scope:'run',after});
        for(const event of events)if(event.seq>after){
          res.write('id: '+event.seq+'\n');
          frame('committed',event);
        }
        // Press Enter after expanding the earlier make command in Edge.
        if(lateActivity&&events.length===256){
          const deliver=()=>{
            if(events.length===256)events.push({seq:257,run_id:busy.id,kind:'operation.failed',
              data:{operation_id:'command-3'}});
            res.write('id: 257\n');
            frame('committed',events[256]);
            if(heldHistory)process.stdin.once('data',heldHistory);
          };
          process.stdin.once('data',deliver);
          res.once('close',()=>process.stdin.off('data',deliver));
        }
        const timer=setInterval(()=>res.write(': heartbeat\n\n'),1500);
        res.once('close',()=>clearInterval(timer));
        return;
      }
      case '/v1/runs/busy/events':{
        const cursor=Number(new URL(req.url,base).searchParams.get('after'));
        return json(events.filter(event=>event.seq>cursor));
      }
      default:return path.startsWith('/v1/runs/busy/')?json([]):json({},404);
    }
  });
  server.listen(0,'127.0.0.1',()=>console.log(mode,'http://127.0.0.1:'+server.address().port+'/ui/'));
}
if(!progress)serve(false);
serve(true);

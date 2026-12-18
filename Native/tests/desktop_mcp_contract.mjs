import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const exe=process.argv[2];
const expectation=process.argv[3];
assert.ok([undefined,'--expect-active','--expect-inactive'].includes(expectation));
const request=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const run=(args,input)=>spawnSync(exe,args,{input,encoding:'utf8',timeout:5000,maxBuffer:65536});
const call=(id,action)=>request(id,'tools/call',{name:'desktop_use',arguments:{action}});
const messages=[
 request('probe','server/discover'),call(1,'status'),
 request(2,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'contract',version:'1'}}),
 request(undefined,'notifications/initialized'),request(3,'tools/list'),call(4,'status'),
 call(5,'inspect'),call(6,'release'),call(7,'status'),request(8,'ping')
];
const response=run([],messages.map(x=>JSON.stringify(x)+'\n').join(''));
assert.equal(response.status,0,response.stderr);
const rows=response.stdout.trim().split('\n').map(x=>JSON.parse(x));
assert.deepEqual(rows.map(x=>x.id),['probe',1,2,3,4,5,6,7,8]);
assert.equal(rows[0].error.code,-32601);
assert.equal(rows[1].error.code,-32601);
assert.equal(rows[2].result.serverInfo.name,'xmind-desktop');
const [tool]=rows[3].result.tools;
assert.equal(tool.name,'desktop_use');
assert.deepEqual(tool.inputSchema.properties.action.enum,['status','release']);
const content=i=>JSON.parse(rows[i].result.content[0].text);
const status=content(4);
assert.deepEqual(status,{accessibility:!!status.accessibility,bound:false,input_enabled:false});
assert.deepEqual(content(5),{error:'no_document'});
assert.equal(rows[5].result.isError,true);
assert.deepEqual(content(6),{released:true});
assert.deepEqual(content(7),{error:'released'});
assert.deepEqual(rows[8].result,{});
for(const name of ['../outside.txt','/tmp/fixture.txt','.hidden.txt','wrong.md'])
 assert.equal(run(['--textedit',name],'').status,2);
for(const input of ['{"jsonrpc":"2.0","id":1,"id":2,"method":"ping"}\n','{"jsonrpc":"2.0","id":2,"method":"ping"}']){
 const malformed=run([],input);
 assert.equal(malformed.status,1);
 assert.equal(malformed.stdout,'');
}
console.log('Desktop MCP lifecycle and rejected frames passed. Accessibility granted:',status.accessibility);

// Use the build directory and a unique empty file. Never open an editor,
// request OS permission or supply text in the live native contract.
const fs=await import('node:fs'),{randomUUID}=await import('node:crypto');
const file='desktop '+randomUUID()+'.txt',link='desktop-'+randomUUID()+'.txt';
const send=items=>items.map(x=>JSON.stringify(x)+'\n').join('');
fs.writeFileSync(file,'',{flag:'wx',mode:0o600});
try{
 const agent=run(['--agent-readonly',file],send([...messages.slice(2,6),
   request(5,'tools/call',{name:'desktop_use',arguments:{action:'inspect',document:file}}),
   call(6,'insert'),call(7,'release'),call(8,'inspect')]));
 assert.equal(agent.status,0,agent.stderr);
 const checked=agent.stdout.trim().split('\n').map(x=>JSON.parse(x).result);
 assert.deepEqual(checked[1].tools[0].inputSchema.properties.action.enum,['status','inspect']);
 assert.deepEqual(JSON.parse(checked[2].content[0].text),{accessibility:status.accessibility,bound:true,input_enabled:false});
 assert.equal(checked[3].isError,false);
 const observation=JSON.parse(checked[3].content[0].text);
 const inactive=observation.reason==='session_unavailable';
 if(expectation)assert.equal(inactive,expectation==='--expect-inactive','Desktop session availability');
 const reason=inactive?'session_unavailable':status.accessibility?'target_unavailable':'accessibility_denied';
 assert.deepEqual(observation,{available:false,reason});
 for(const result of checked.slice(4))assert.equal(result.isError,true);
 assert.equal(run(['--agent-readonly',file,'--allow-insert'],'').status,2);
 const args=['--textedit',file];
 const result=run(args,send(messages.slice(2,7)));
 assert.equal(result.status,0);
 const replies=result.stdout.trim().split('\n').map(x=>JSON.parse(x));
 assert.deepEqual(replies[1].result.tools[0].inputSchema.properties.action.enum,['status','release','inspect']);
 const bound=JSON.parse(replies[2].result.content[0].text);
 assert.deepEqual(bound,{accessibility:status.accessibility,bound:true,input_enabled:false});
 const denied=JSON.parse(replies[3].result.content[0].text);
 assert.deepEqual(denied,{error:reason});
 if(inactive){
   const probe=run([...args,'--allow-insert'],send(messages.slice(2,7)));
   assert.equal(probe.status,0);
   const results=probe.stdout.trim().split('\n').map(x=>JSON.parse(JSON.parse(x).result.content?.[0]?.text??'null'));
   assert.deepEqual(results[2],{accessibility:status.accessibility,bound:true,input_enabled:false});
   assert.deepEqual(results[3],{error:'session_unavailable'});
 }
 assert.equal(replies[3].result.isError,true);
 assert.equal(fs.readFileSync(file,'utf8'),'');
 fs.symlinkSync(file,link);
 try{assert.equal(run(['--textedit',link],'').status,2);}finally{fs.unlinkSync(link);}
 fs.linkSync(file,link);
 try{assert.equal(run(args,'').status,2);}finally{fs.unlinkSync(link);}
 console.log('Bound target refused safely:',denied.error);
}finally{fs.unlinkSync(file);}

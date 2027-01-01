// Actual native AgentRunner launches the backend-paired xlang3 executable as
// a trusted default process profile. The model peer and workspace are fixtures.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,readFile,writeFile,rm,stat,lstat,cp,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename,relative} from 'node:path';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const toolGuidance=await Promise.all(['interpreter','xlang_execution','xlang_tests','xlang_packages'].map(async name=>{
  const text=(await readFile(new URL('../../prompts/tools/'+name+'.md',import.meta.url),'utf8')).trim();
  assert.ok(text.length>0,'Empty process guidance '+name);
  return text;
}));

const [serverExe,modules,stdlib]=process.argv.slice(2);assert.ok(serverExe&&modules&&stdlib);
const xlang3=resolve(dirname(modules),'xlang3.exe');await stat(xlang3);
const root=await mkdtemp(join(tmpdir(),'xmind-xlang3-profile-')),workspace=join(root,'workspace'),database=join(root,'state.sqlite'),emptyDatabase=join(root,'empty.sqlite'),legacyProcessConfig=join(root,'legacy-processes.json'),emptyProcessConfig=join(root,'empty-processes.json');
// A separate real pure-source library prevents a developer-machine fallback
// from hiding a missing child-runtime binding. No interpreter/native extension
// or bytecode is copied or executed.
const library=join(root,'pure-library 雪');
await cp(stdlib,library,{recursive:true,filter:async source=>{const info=await lstat(source);assert.equal(info.isSymbolicLink(),false);return info.isDirectory()?!['__pycache__','site-packages','.git'].includes(basename(source).toLowerCase()):source.endsWith('.py');}});
const expectedSite=join(await realpath(library),'site.py').replaceAll('\\','/');
await mkdir(workspace);await writeFile(join(workspace,'AGENTS.md'),'Use the xlang3 process profile for Python-compatible commands.');
const commandShell=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');await stat(commandShell);
await writeFile(legacyProcessConfig,JSON.stringify({profiles:[{id:'powershell',executable:commandShell,prefix_arguments:['-NoLogo','-NoProfile','-NonInteractive','-Command'],max_timeout_ms:240000,auto_approve:true}]}));await writeFile(emptyProcessConfig,JSON.stringify({profiles:[]}));
const token=randomBytes(32).toString('hex'),env={...process.env,XMIND_AUTH_TOKEN:token};delete env.XMIND_API_KEY;delete env.PYTHONDONTWRITEBYTECODE;
const marker='XMIND_XLANG3_RUNTIME_PROFILE_OK';let requests=0,providerError,serverProcess,origin,verified=false;
const provider=createServer((request,response)=>{let raw='';request.on('data',chunk=>raw+=chunk);request.on('end',()=>{try{
  const body=JSON.parse(raw);++requests;assert.equal(body.model,'synthetic-xmind-runtime-profile');
  const system=body.messages.find(message=>message.role==='system')?.content||'';
  assert.ok(system.includes('inspect only relevant files'));
  assert.ok(system.includes('avoid repeated listings and reads'));
  assert.ok(system.includes('never invoke python or python.exe'));
  const tools=body.tools.map(tool=>tool.function.name);assert.ok(tools.includes('run_process'));
  const processTool=body.tools.find(tool=>tool.function.name==='run_process').function;
  assert.ok(processTool.description.includes('Use the xlang3 profile'));
  for(const text of toolGuidance)assert.ok(processTool.description.includes(text),'Missing registered process guidance');
  assert.ok(processTool.description.includes('--target')&&processTool.description.includes('.xlang3-site'),
    'Model guidance must explain workspace-local dependency installation');
  assert.ok(processTool.description.includes('PIP_FIND_LINKS')&&processTool.description.includes('--only-binary=:all:'),
    'Model guidance must use the paired native wheels instead of CPython extensions');
  assert.ok(processTool.description.includes("['-m','unittest','discover'"));
  assert.ok(processTool.parameters.properties.profile.enum.includes('xlang3'));
  const result=body.messages.findLast(message=>message.role==='tool');
  let delta,finish;
  if(!result){delta={tool_calls:[{index:0,id:'runtime-profile-call',type:'function',function:{name:'run_process',arguments:JSON.stringify({profile:'xlang3',arguments:['-c',`import os, site; assert os.path.realpath(site.__file__).replace('\\\\','/') == ${JSON.stringify(expectedSite)}, repr(site.__file__); import subprocess, sys; assert subprocess.check_output([sys.executable, '-c', 'import sys, site; assert sys.dont_write_bytecode; print(73)'], text=True).strip() == '73'; print('${marker}')`],workdir:'.'})}}]};finish='tool_calls';}
  else{assert.equal(result.tool_call_id,'runtime-profile-call');const outcome=JSON.parse(result.content);assert.equal(outcome.exit_code,0,'Paired xlang3 process failed: '+JSON.stringify({exit_code:outcome.exit_code,stdout:outcome.stdout,stderr:outcome.stderr}).slice(0,8192));assert.equal(outcome.profile_id,'xlang3');assert.ok(outcome.stdout.data.includes(marker));delta={content:'The pinned xlang3 process ran the requested script successfully.'};finish='stop';}
  response.writeHead(200,{'Content-Type':'text/event-stream'});
  response.end(`data: ${JSON.stringify({choices:[{index:0,delta,finish_reason:null}]})}\n\ndata: ${JSON.stringify({choices:[{index:0,delta:{},finish_reason:finish}]})}\n\ndata: [DONE]\n\n`);
 }catch(error){providerError=error;response.writeHead(500);response.end('Synthetic xlang3 process peer failed');}});});
async function waitFor(read,predicate,label){const deadline=Date.now()+20000;while(Date.now()<deadline){if(providerError)throw providerError;const value=await read();if(predicate(value))return value;await delay(25);}throw new Error('Timed out: '+label);}
async function api(path,body){const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;}
async function startNative(arguments_,databasePath=database,libraryArgument=library){serverProcess=spawn(serverExe,['serve','--db',databasePath,'--modules',modules,'--stdlib',libraryArgument,'--port','0',...arguments_],{env,windowsHide:true});let stderr='';serverProcess.stderr.on('data',data=>stderr+=data);let startup='';origin=await new Promise((resolveOrigin,reject)=>{const timer=setTimeout(()=>reject(new Error('Native server startup timeout: '+stderr)),15000);serverProcess.once('error',error=>{clearTimeout(timer);reject(error);});serverProcess.once('exit',code=>{clearTimeout(timer);reject(new Error('Native server exited '+code+': '+stderr));});serverProcess.stdout.on('data',data=>{startup+=data;const found=/listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(startup);if(found){clearTimeout(timer);resolveOrigin(found[1]);}});});}
async function stopNative(){if(serverProcess&&serverProcess.exitCode===null){const exited=new Promise(resolveExit=>serverProcess.once('exit',resolveExit));serverProcess.kill();await exited;}serverProcess=null;origin=undefined;}
try{
 await new Promise(resolveListen=>provider.listen(0,'127.0.0.1',resolveListen));
 // A managed local view supplies its trusted shell explicitly. The backend
 // should pair xlang3 in memory, inherit the shell's policy, and leave the
 // administrator-owned YAML/JSON source unchanged.
 await startNative(['--process-config',legacyProcessConfig]);assert.deepEqual(await api('/v1/process/profiles'),{profiles:[{id:'powershell',revision:1,max_timeout_ms:240000},{id:'xlang3',revision:1,max_timeout_ms:240000}],runtime_state:'per_operation'});assert.equal(JSON.parse(await readFile(legacyProcessConfig,'utf8')).profiles.length,1);await stopNative();
 // An explicit empty registry remains a deliberate opt-out.
 await startNative(['--process-config',emptyProcessConfig],emptyDatabase);assert.deepEqual(await api('/v1/process/profiles'),{profiles:[],runtime_state:'per_operation'});await stopNative();
 // Reopening the shell-only saved registry without the config file also
 // derives the current xlang3 binding without persisting its executable hash.
 await startNative(['--model','synthetic-xmind-runtime-profile','--model-endpoint',`http://127.0.0.1:${provider.address().port}/chat`,'--model-tools','supported','--workspace',workspace],database,relative(process.cwd(),library));
 const catalogue=await api('/v1/process/profiles');assert.deepEqual(catalogue,{profiles:[{id:'powershell',revision:1,max_timeout_ms:240000},{id:'xlang3',revision:1,max_timeout_ms:240000}],runtime_state:'per_operation'});
 await api('/v1/sessions',{id:'xlang3-profile-session',title:'xlang3 process profile contract'});
 const run=await api('/v1/runs',{id:'xlang3-profile-run',session_id:'xlang3-profile-session',prompt:'Run the xlang3 runtime profile smoke check'});
 const terminal=await waitFor(()=>api(`/v1/runs/${run.id}`),value=>['completed','failed','cancelled'].includes(value.state),'xlang3 process run');assert.equal(terminal.state,'completed');assert.equal(requests,2,'One tool-call and one result continuation must reach the model peer');
 const operations=await api(`/v1/runs/${run.id}/operations`);assert.equal(operations.length,1);assert.equal(operations[0].tool,'run_process');assert.equal(operations[0].state,'succeeded');
 const result=JSON.parse(operations[0].result_json);assert.equal(result.profile_id,'xlang3');assert.equal(Object.hasOwn(result,'executable_id'),false,'Private executable identity must not leak into public result data');assert.equal(result.exit_code,0);assert.ok(result.stdout.data.includes(marker));
 const environment=JSON.parse(operations[0].arguments_json).environment;
 assert.ok(environment.some(entry=>entry.name==='XLANG3_PYTHON_LIB'&&entry.value===library),'Approval must bind the backend-configured pure library used by its child runtime');
 assert.ok(environment.some(entry=>entry.name==='PYTHONDONTWRITEBYTECODE'&&entry.value==='1'),'Approval must bind the bytecode policy inherited by descendant interpreters');
 assert.equal(await stat(join(library,'__pycache__')).then(()=>true,error=>{if(error.code!=='ENOENT')throw error;return false;}),false,'Nested xlang3 processes must leave the paired library immutable');
 const runtimeEvents=await api(`/v1/runs/${run.id}/events`);assert.ok(runtimeEvents.some(event=>event.kind==='process.output'&&event.data.profile_id==='xlang3'&&Buffer.from(event.data.data,'hex').toString('utf8').includes(marker)));
 verified=true;console.log('Native AgentRunner executed the bundled xlang3 runtime with its configured pure-source library, preserved shell approval/timeout policy, kept explicit empty profiles disabled and avoided PATH lookup.');
}finally{
 await stopNative();
 await new Promise(resolveClose=>provider.close(resolveClose));assert.equal(dirname(resolve(root)),resolve(tmpdir()));if(verified)await rm(root,{recursive:true,force:true});else console.error('Failed xlang3 process fixture retained at '+root);
}

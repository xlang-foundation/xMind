// Example embedding client for Node. Supply a compiled watch-v1.schema.json
// validator and commit each record and its checkpoint in one transaction.
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {isDeepStrictEqual} from 'node:util';

const id=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value);
const terminalCodes=new Map([['run.completed',0],['run.failed',1],['run.cancelled',130]]);
const applicationRunId=request=> 'app_'+createHash('sha256').update('xmind.exec.v1/'+request).digest('hex');
const identityObserved=Symbol('identity observed');

async function invoke(program,port,token,args,input,consume,signal,diagnostic){
  signal?.throwIfAborted();
  const child=spawn(program,['--port',String(port),...args],{
    signal,shell:false,windowsHide:true,env:{...process.env,XMIND_AUTH_TOKEN:token}
  });
  const closed=new Promise(resolve=>child.once('close',resolve));
  // spawn's AbortSignal sends SIGTERM. A stopped Linux observer can leave
  // that signal pending forever, including while stdout awaits more data.
  const running=()=>child.pid!==undefined&&child.exitCode===null&&child.signalCode===null;
  let escalation;
  function boundDetach(){
    if(escalation||!running())return;
    escalation=setTimeout(()=>{if(running())child.kill('SIGKILL');},1000);
  }
  signal?.addEventListener('abort',boundDetach,{once:true});
  let failed=false;
  child.once('error',()=>{failed=true;});
  child.stdin.on('error',()=>{failed=true;});
  // Compare the complete, bounded exec diagnostic. Never expose arbitrary
  // stderr, including partial lines or text from a different request.
  let stderr = '';
  if (diagnostic) child.stderr.on('data', chunk => {
    if (stderr !== null)
      stderr = stderr.length + chunk.length <= 256 ? stderr + chunk.toString('latin1') : null;
  });
  else child.stderr.resume();
  child.stdin.end(input);
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let line='';
  try{
    for await(const chunk of child.stdout){
      const parts=decoder.decode(chunk,{stream:true}).split('\n');
      for(let i=0;i<parts.length;i++){
        line+=parts[i];
        if(line.length>8*1024*1024)throw Error('Oversized CLI record');
        if(i===parts.length-1)break;
        let record;
        try{record=JSON.parse(line);}catch{throw Error('Invalid CLI record');}
        signal?.throwIfAborted();
        if(await consume(record)===identityObserved)return identityObserved;
        signal?.throwIfAborted();
        line='';
      }
    }
    signal?.throwIfAborted();
    if(line||decoder.decode())throw Error('Truncated CLI record');
    const code=await closed;
    signal?.throwIfAborted();
    if(failed||!Number.isInteger(code)||code<0)throw Error('CLI transport failed');
    if (diagnostic && code === 1 && stderr !== null) diagnostic(stderr);
    return code;
  }finally{
    // This subprocess is our observer. Never cancel the backend run on detach.
    if(running()){
      boundDetach();
      if(!child.killed)child.kill();
    }
    await closed;
    clearTimeout(escalation);
    signal?.removeEventListener('abort',boundDetach);
  }
}

// Read only the first watch record of a known run. No submission, recovery
// by guessed request ID or checkpoint advancement. A later attach replays
// from zero and verifies this identity on every committed event.
export async function readWatchIdentity({program,port,token,workspace,signal,validate},target){
  const {session_id,run_id}=target??{};
  if(typeof program!=='string'||!isAbsolute(program)||typeof workspace!=='string'||!isAbsolute(workspace)||
     !Number.isInteger(port)||port<1||port>65535||!token||typeof validate!=='function'||
     !id(session_id)||!id(run_id)||run_id.startsWith('-')||Object.keys(target).length!==2)
    throw Error('Expected a scoped run and session');
  let identity;
  const result=await invoke(program,port,token,
    ['--workspace',workspace,'watch',run_id,'--after','0','--jsonl'],undefined,record=>{
      if(validate(record)!==true||record.seq<1||record.session_id!==session_id||record.run_id!==run_id||
         !id(record.request_id)||(record.request_id!==run_id&&applicationRunId(record.request_id)!==run_id))
        throw Error('Unexpected watch identity');
      identity=Object.freeze({request_id:record.request_id,session_id,run_id});
      return identityObserved;
    },signal);
  signal?.throwIfAborted();
  if(result!==identityObserved)throw Error('Watch identity unavailable');
  return identity;
}

export async function followTurn({program,port,token,validate,commit,workspace,input,checkpoint,recover,signal,stopOnInput=false,diagnostics=false,toolReceipts=false,searchCoverage=false,beforeExec}){
  if(!isAbsolute(program)||!Number.isInteger(port)||port<1||port>65535||
     !token||typeof validate!=='function'||typeof commit!=='function'||typeof stopOnInput!=='boolean'||typeof diagnostics!=='boolean'||typeof toolReceipts!=='boolean'||
     typeof searchCoverage!=='boolean'||(searchCoverage&&!toolReceipts))
    throw Error('Invalid application connection');
  const resume=input===undefined;
  const source=checkpoint??recover??input;
  if([input,checkpoint,recover].filter(v=>v!==undefined).length!==1||
     !id(source?.request_id)||(source.session_id!==undefined&&!id(source.session_id))||
     ((workspace!==undefined||checkpoint===undefined)&&(typeof workspace!=='string'||!isAbsolute(workspace)))||
     (checkpoint!==undefined&&(!id(checkpoint.run_id)||!id(checkpoint.session_id)||
       !Number.isSafeInteger(checkpoint.seq)||checkpoint.seq<0))||
     (recover!==undefined&&Object.keys(recover).some(k=>k!=='request_id'&&k!=='session_id')))
    throw Error('Supply one submission, saved checkpoint or recovery identity');
  const {request_id,session_id}=source;
  // Mirrors the native v1 admission key. This is a lookup hint only. Each
  // event must still match the original request and any supplied session.
  const run_id=recover?applicationRunId(request_id):checkpoint?.run_id;
  const seq=checkpoint?.seq??0;
  const body=resume?undefined:JSON.stringify(input);
  const call=(args,data,consume,diagnostic)=>invoke(program,port,token,args,data,consume,signal,diagnostic);
  let caps;
  const discovery=await call(['capabilities','--json'],undefined,value=>{
    if(caps!==undefined)throw Error('Duplicate CLI discovery');
    caps=value;
  });
  const setupRequired=!resume&&caps?.features?.provider_setup_required===true&&
    caps.features.agent_execution===false&&caps.status==='ok';
  if(discovery!==0||caps?.schema_version!==1||caps.backend_api!=='v1'||
     !Array.isArray(caps.jsonl_commands)||!caps.jsonl_commands.includes('watch')||
     (toolReceipts&&caps.features?.watch_tool_receipts!==true)||
     (searchCoverage&&caps.features?.watch_search_coverage!==true)||
     (diagnostics&&caps.features?.watch_diagnostics!==true)||
     (resume&&stopOnInput&&caps.features?.watch_stop_on_input!==true)||
     (!resume&&!setupRequired&&!caps.jsonl_commands.includes('exec')))throw Error('Required CLI protocol unavailable');
  const scope=workspace?['--workspace',workspace]:[];
  const args=resume?[...scope,'watch',run_id,'--after',String(seq),'--jsonl',...(stopOnInput?['--stop-on-input']:[])]:
    ['exec','--workspace',workspace,'--stdin','--jsonl','--protocol','1'];
  if(diagnostics)args.push('--diagnostics');
  if(toolReceipts)args.push('--tool-receipts');
  if(searchCoverage)args.push('--search-coverage');
  let cursor={request_id,session_id,run_id,seq},terminal;
  // Fresh profiles deliberately omit exec. During a retry, leave the
  // existing rejection intact until execution really becomes possible.
  if(setupRequired){
    if(beforeExec)throw Object.assign(Error('Select a provider before retrying'),{code:'provider_not_configured'});
    return {code:1,providerError:'provider_not_configured',admitted:false};
  }
  // Discovery is read-only. Let a durable host claim the exact submission
  // only at the boundary where execution becomes possible.
  if(!resume&&beforeExec){
    signal?.throwIfAborted();
    if(beforeExec()!==true)throw Error('Submission claim failed');
  }
  let providerError;
  const code=await call(args,body,async record=>{
    if(terminal||validate(record)!==true||record.request_id!==request_id||
       (cursor.run_id&&record.run_id!==cursor.run_id)||
       (cursor.session_id&&record.session_id!==cursor.session_id)||record.seq<=cursor.seq)
      throw Error('Unexpected CLI event identity, schema or ordering');
    const next=Object.freeze({request_id,run_id:record.run_id,session_id:record.session_id,seq:record.seq});
    const kind=record.kind;
    await commit(record,next);
    cursor=next;
    if(terminalCodes.has(kind))terminal=kind;
  },resume?undefined:stderr=>{
    for(const reason of ['provider_not_configured','provider_key_unavailable']){
      const line=reason+' (request '+request_id+')';
      if(stderr===line+'\n'||stderr===line+'\r\n')providerError=reason;
    }
  });
  if(providerError&&cursor.seq===0)return {code,providerError,admitted:false};
  if(terminal&&terminalCodes.get(terminal)!==code)throw Error('CLI result disagrees with terminal event');
  if(code===8){
    if(resume||cursor.seq!==0)throw Error('Unexpected capacity response after admission');
    return {code,busy:true,admitted:false};
  }
  // A lookup key is not a receipt. An exec can also lose the receipt (7)
  // or fail to observe the first event after admission (5). Without a
  // committed event the only safe next step is read-only reconciliation.
  if(cursor.seq===0&&(recover||(!resume&&(code===7||code===5))))
    return {code,unconfirmed:true};
  return {code,terminal,checkpoint:cursor.run_id?cursor:undefined};
}

// Point lookup only. Queue IDs identify inbox items, not watch streams.
export async function readQueuedTurn({program, port, token, workspace, signal}, saved) {
  const {request_id, session_id, workspace_id, workspace_revision} = saved ?? {};
  if (!isAbsolute(program) || !isAbsolute(workspace) || !Number.isInteger(port) ||
      port < 1 || port > 65535 || !token || !id(request_id) || !id(session_id) ||
      request_id.startsWith('-') || session_id.startsWith('-') ||
      typeof workspace_id !== 'string' || !workspace_id ||
      !Number.isSafeInteger(workspace_revision) || workspace_revision < 1 ||
      Object.keys(saved).length !== 4)
    throw Error('Expected a saved queue identity and workspace revision');
  let snapshot;
  const code = await invoke(program, port, token,
    ['--workspace', workspace, 'inbox', session_id, request_id, '--json'], undefined, value => {
      if (snapshot !== undefined) throw Error('Duplicate queue receipt');
      snapshot = value;
    }, signal);
  if (code !== 0 || snapshot?.schema_version !== 1)
    throw Object.assign(Error('Queue receipt unavailable'), {code});
  const item = snapshot.item;
  if (snapshot.session_id !== session_id || item?.request_id !== request_id ||
      [snapshot, item].some(s => s.workspace_id !== workspace_id || s.workspace_revision !== workspace_revision) ||
      !['queued','claimed','cancelled'].includes(item.state) ||
      (item.state === 'claimed' ? !id(item.run_id) || item.run_id.startsWith('-') : 'run_id' in item))
    throw Error('Queue receipt does not match saved scope');
  return {request_id, session_id, workspace_id, workspace_revision, state: item.state,
    ...(item.state === 'claimed' ? {run_id: item.run_id} : {}),
    ...(item.state === 'queued' && item.hold_reason ? {hold_reason: item.hold_reason} : {})};
}

function scopedLookup({program, port, token, workspace, signal}) {
  async function lookup(...args) {
    let result;
    const code = await invoke(program, port, token, ['--workspace', workspace, ...args, '--json'],
      undefined, value => {
        if (result !== undefined) throw Error('Duplicate CLI snapshot');
        result = value;
      }, signal);
    if (code !== 0 || result?.schema_version !== 1)
      throw Object.assign(Error('CLI snapshot unavailable'), {code});
    return result;
  }
  return lookup;
}

// JSON Schema checks field shapes. Check arithmetic separately before a host
// stores a snapshot or uses the longest-wait link to open a request.
function matchesUsage(summary, turns) {
  const sums = {};
  for (const key of ['input','output','cache','total','model_ms','elapsed_ms'])
    sums[key] = {reported:0, partial:false, value:null};
  function add(key, value, incomplete=false) {
    const sum = sums[key];
    if (value == null) { sum.partial = true; return; }
    sum.reported++;
    sum.value = (sum.value ?? 0) + value;
    sum.partial ||= incomplete;
  }
  let requests=0, retries=0, pairs=0, input=0, hits=0;
  const timing = {paired_requests:0, to_first_token_ms:null, after_first_token_ms:null, longest_wait:null};
  for (const turn of turns) {
    add('elapsed_ms', turn.summary.elapsed_ms.value);
    for (const [index, row] of turn.requests.entries()) {
      requests++;
      if (row.kind === 'retry') retries++;
      for (const key of ['input','output','cache','total']) add(key, row[key], row[key+'_partial']);
      add('model_ms', row.ms);
      if (!row.input_partial && row.input !== undefined && row.cache !== undefined) {
        pairs++;
        input += row.input;
        hits += row.cache;
      }
      // A measured first token may have no duration yet. Such a request
      // can still be the longest wait but cannot contribute to paired time.
      if (!summary.timing || row.ttft === undefined || (row.ms !== undefined && row.ttft > row.ms)) continue;
      if (row.ms !== undefined) {
        timing.paired_requests++;
        timing.to_first_token_ms = (timing.to_first_token_ms ?? 0) + row.ttft;
        timing.after_first_token_ms = (timing.after_first_token_ms ?? 0) + (row.ms - row.ttft);
      }
      if (!timing.longest_wait || row.ttft > timing.longest_wait.ttft_ms)
        timing.longest_wait = {run_id:turn.run_id, request:index+1, ttft_ms:row.ttft};
    }
  }
  return summary.requests === requests && summary.retries === retries &&
    summary.cache_rate_requests === pairs && summary.cache_rate_percent === (input ? 100*hits/input : null) &&
    Object.entries(sums).every(([key,sum]) => isDeepStrictEqual(summary[key], sum)) &&
    (!summary.timing || isDeepStrictEqual(summary.timing, timing));
}

// Read the complete backend ledger, including turns the host never watched.
// Supply a validator compiled from doc/session-usage-v1.schema.json.
export async function readSessionUsage({program, port, token, workspace, signal, validateUsage, limits=false, timing=false, diagnostics=false},
                                       session_id) {
  if (typeof program !== 'string' || !isAbsolute(program) || typeof workspace !== 'string' ||
      !isAbsolute(workspace) || !Number.isInteger(port) || port < 1 || port > 65535 ||
      typeof limits !== 'boolean' || typeof timing !== 'boolean' || typeof diagnostics !== 'boolean' || !token || !id(session_id) || session_id.startsWith('-') || typeof validateUsage !== 'function')
    throw Error('Expected a scoped session usage request');
  const lookup = scopedLookup({program, port, token, workspace, signal});
  const caps = await lookup('capabilities');
  const workspace_id = caps.workspace?.workspace_id;
  if (caps.backend_api !== 'v1' || !Array.isArray(caps.json_commands) ||
      !caps.json_commands.includes('usage') || typeof workspace_id !== 'string' || !workspace_id)
    throw Error('Scoped CLI usage unavailable');
  if (limits && caps.features?.usage_limits !== true) throw Error('Scoped usage limits unavailable');
  if (timing && caps.features?.usage_timing !== true) throw Error('Scoped usage timing unavailable');
  if (diagnostics && caps.features?.usage_diagnostics !== true) throw Error('Scoped usage diagnostics unavailable');
  const report = await lookup('usage', session_id, ...(limits ? ['--limits'] : []),
    ...(timing ? ['--timing'] : []), ...(diagnostics ? ['--diagnostics'] : []));
  if (validateUsage(report) !== true || report.workspace_id !== workspace_id ||
      report.session_id !== session_id || report.type !== 'session_usage' ||
      (timing && (!report.summary.timing || report.turns.some(t=>!t.summary.timing))) ||
      report.turns.length !== report.summary.turns ||
      new Set(report.turns.map(t => t.run_id)).size !== report.turns.length ||
      report.summary.failed !== report.turns.filter(t => t.state === 'failed').length ||
      report.summary.cancelled !== report.turns.filter(t => t.state === 'cancelled').length ||
      report.turns.some(t => !matchesUsage(t.summary, [t])) ||
      !matchesUsage(report.summary, report.turns))
    throw Error('Invalid session usage snapshot');
  return report;
}

// Re-read the backend after a terminal checkpoint. Never submit a turn here.
export async function readTurnOutcomes({program, port, token, workspace, checkpoint, terminal, signal}) {
  if (!isAbsolute(program) || !isAbsolute(workspace) || !Number.isInteger(port) ||
      port < 1 || port > 65535 || !token || !terminalCodes.has(terminal) ||
      !id(checkpoint?.run_id) || !id(checkpoint.session_id))
    throw Error('Expected a scoped terminal checkpoint');
  const {run_id, session_id} = checkpoint;
  const lookup = scopedLookup({program, port, token, workspace, signal});
  const caps = await lookup('capabilities');
  const workspace_id = caps.workspace?.workspace_id;
  if (caps.backend_api !== 'v1' || !Array.isArray(caps.json_commands) ||
      !caps.json_commands.includes('outcomes') || typeof workspace_id !== 'string' || !workspace_id)
    throw Error('Scoped CLI outcomes unavailable');
  const snapshot = await lookup('outcomes', run_id);
  if (snapshot.workspace_id !== workspace_id || snapshot.run_id !== run_id ||
      snapshot.session_id !== session_id || 'run.' + snapshot.state !== terminal ||
      !Array.isArray(snapshot.operations))
    throw Error('CLI outcomes disagree with saved turn');

  // Only return fields from the public projection, even with a newer binary.
  const seen = new Set();
  const text = value => typeof value === 'string' && value.length && !/[\x00-\x1f\x7f]/.test(value);
  const path = value => text(value) && !/[:\\]/.test(value) &&
    value.split('/').every(part => part && part !== '.' && part !== '..');
  const operations = snapshot.operations.map(row => {
    const {operation_id, tool, state} = row;
    if (!id(operation_id) || seen.has(operation_id) || !id(tool) ||
        !['awaiting_approval','ready','executing','denied','expired','cancelled','uncertain','failed','succeeded'].includes(state))
      throw Error('Invalid operation identity or state');
    seen.add(operation_id);
    const result = {operation_id, tool, state};
    if (row.browser_check !== undefined) {
      if (tool !== 'mcp_tool' || state !== 'succeeded')
        throw Error('Unexpected browser receipt');
      result.browser_check = null;
      if (row.browser_check !== null) {
        const {passed, reason} = row.browser_check;
        if (typeof passed !== 'boolean' || (reason !== undefined && (passed || reason !== 'expect')))
          throw Error('Invalid browser receipt');
        result.browser_check = {passed};
        if (reason !== undefined) result.browser_check.reason = reason;
      }
    }
    if (row.process !== undefined) {
      if (tool !== 'run_process' || !['succeeded','failed','uncertain'].includes(state))
        throw Error('Unexpected process receipt');
      result.process = null;
      if (row.process !== null) {
        const {exit_code, elapsed_ms, termination} = row.process;
        if (!Number.isSafeInteger(exit_code) || exit_code < 0 || exit_code > 4294967295 ||
            !Number.isSafeInteger(elapsed_ms) || elapsed_ms < 0 ||
            !['exited','timed_out','cancelled'].includes(termination))
          throw Error('Invalid process receipt');
        result.process = {exit_code, elapsed_ms, termination};
        if (row.process.reported_tests !== undefined) {
          const {runner,total,passed,failed,skipped,todo,cancelled=0} = row.process.reported_tests ?? {};
          if (termination !== 'exited' || !['Vitest','TAP','Node','CTest','Rust'].includes(runner) ||
              ![total,passed,failed,skipped,todo,cancelled].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999) ||
              total !== passed+failed+skipped+todo+cancelled)
            throw Error('Invalid reported test counts');
          result.process.reported_tests = {runner,total,passed,failed,skipped,todo};
          if (cancelled) result.process.reported_tests.cancelled = cancelled;
          // Operation state describes dispatch. Evaluate each test invocation
          // separately, including failed attempts preceding a successful fix.
          result.process.test_status = state === 'uncertain' ? 'uncertain'
            : failed ? 'failed'
            : cancelled ? 'cancelled'
            : state !== 'succeeded' || exit_code !== 0 ? 'failed'
            : !passed ? 'no_tests_run'
            : skipped || todo ? 'partial' : 'passed';
        }
      }
    }
    if (row.change !== undefined) {
      if (!['create_file','replace_file','patch_file'].includes(tool) || state !== 'succeeded')
        throw Error('Unexpected change receipt');
      result.change = null;
      if (row.change !== null) {
        const {action, folder_id, workspace_revision, source_path} = row.change;
        if (!['add','update','move','delete'].includes(action) || !text(folder_id) ||
            !Number.isSafeInteger(workspace_revision) || workspace_revision < 1 || !path(row.change.path) ||
            (tool === 'create_file' && action !== 'add') || (tool === 'replace_file' && action !== 'update') ||
            (action === 'move' && (!path(source_path) || source_path === row.change.path)))
          throw Error('Invalid file change receipt');
        result.change = {action, folder_id, workspace_revision, path:row.change.path};
        if (action === 'move') result.change.source_path = source_path;
      }
    }
    return result;
  });
  return {schema_version:1, workspace_id, run_id, session_id, state:snapshot.state, operations};
}

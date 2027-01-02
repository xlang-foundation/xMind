'use strict';
const api=globalThis.xMindView||acquireVsCodeApi(),byId=id=>document.getElementById(id);
const patchReview=globalThis.XMindPatchReview.patchReview;
const canRestoreFileOperation=globalThis.XMindPatchReview.canRestoreFileOperation;
let execution=false,activeRun=false,sessionBusy=false,live,streamText='',streamUsage=null,promptFiles=[],historySignature;
let cancellingRun;
const stopNotice=document.createElement('div');
stopNotice.id='stop-unconfirmed';stopNotice.className='approval-notice';
stopNotice.hidden=true;stopNotice.setAttribute('role','alert');
byId('failure-notice').before(stopNotice);
function clearStopNotice(){
  stopNotice.hidden=true;stopNotice.textContent='';delete stopNotice.dataset.runId;
}
// A normal status refresh can arrive immediately after the failed POST.
// Keep the warning separate from live progress until this run settles.
function stopUnconfirmed(id){
  if(!id||id!==cancellingRun)return;
  stopPending();
  if(!activeRun||id!==turnOwner||id!==byId('runs').value)return;
  stopNotice.dataset.runId=id;
  stopNotice.hidden=false;
  stopNotice.textContent='Stop was not confirmed. Check Activity before trying Stop again.';
  progress('Stop unconfirmed');byId('status').textContent=stopNotice.textContent;
}
function stopPending(id){
  if(id)clearStopNotice();
  cancellingRun=id;
  const button=byId('cancel');
  button.disabled=!!id||switchingWorkspace();button.textContent=id?'Cancelling…':'Stop';
  byId('operation-activity').inert=!!id;
  if(id){byId('status').textContent='Cancelling…';progress('Cancelling…');}
}
// Keep the ticking clock outside the live region. Polling status is not
// evidence of new model output and must not reset the current stage.
const turnConnection=document.createElement('span');
turnConnection.id='turn-connection';turnConnection.hidden=true;
byId('turn-progress').append(turnConnection);
const streamWarnings=new Map([
  ['retrying','Reconnecting to live updates…'],
  ['polling','Live updates interrupted · Checking saved progress'],
  ['interrupted','Live updates interrupted · Reconnect to check progress']
]);
function updateTurnConnection(state){
  if(state!=='live'&&!streamWarnings.has(state))return;
  const warning=streamWarnings.get(state)||'';
  if(turnConnection.textContent!==warning)turnConnection.textContent=warning;
  turnConnection.hidden=!warning;
  byId('turn-progress-text').hidden=!!warning;
  byId('turn-progress').querySelector('.progress-dot').hidden=!!warning;
}
const turnClock=document.createElement('div');
turnClock.id='turn-clock';turnClock.hidden=true;
byId('turn-progress').after(turnClock);
const turnResult=document.createElement('div');
turnResult.id='turn-result';turnResult.className='usage-caption';turnResult.hidden=true;
turnResult.setAttribute('role','status');
turnClock.before(turnResult);
// Browser layout moves this same line into Activity. The provider's idle
// timeout measures transport traffic, which can include invisible heartbeats.
const callClock=document.createElement('div');
callClock.id='model-call-clock';callClock.className='usage-caption';callClock.hidden=true;
turnClock.after(callClock);
// VM clocks can lead the browser by a fraction of a second. Retain the
// attempt and its limits for one tick, but never display a future start.
const turnClockSkewMs=1000;
let currentCall;
function clearCallClock(){
  currentCall=undefined;callClock.hidden=true;callClock.textContent='';
  callClock.removeAttribute('data-provider-traffic');
}
function providerSampleLabel(now){
  if(!currentCall||cancellingRun||currentCall.trafficAt<=turnUpdate||!currentCall.trafficAt)return '';
  const age=Math.max(0,now-currentCall.trafficAt);
  const label=currentCall.comment?'Provider signal received ':'Provider data received ';
  return label+Math.floor(age/1000)+'s ago';
}
function activeCallLimit(call){
  return !call.output&&call.limits.first_output_ms||call.limits.deadline_ms;
}
function recentProviderSample(now){
  return currentCall?.trafficAt>turnUpdate&&!cancellingRun&&turnConnection.hidden&&
    // With no backend limits, use the UI silence threshold for freshness only.
    now-currentCall.trafficAt<(currentCall.limits?.idle_ms??15000)&&
    (!currentCall.limits||now-currentCall.start<activeCallLimit(currentCall));
}
function tickCallClock(now){
  if(!currentCall||now<currentCall.start)return;
  const {start,limits}=currentCall;
  const elapsed=Math.max(0,now-start);
  const fields=['Model call '+Math.floor(elapsed/1000)+'s'];
  if(currentCall.retry)fields.push(currentCall.retry);
  // Activity uses this signal only to label silence. It never refreshes a reply timer.
  const traffic=recentProviderSample(now);
  callClock.toggleAttribute('data-provider-traffic',traffic);
  if(limits){
    if(!currentCall.output&&limits.first_output_ms)fields.push('First output limit '+limits.first_output_ms/1000+'s');
    fields.push('Call limit '+limits.deadline_ms/1000+'s','Network idle limit '+limits.idle_ms/1000+'s');
    if(turnConnection.hidden&&!cancellingRun)fields.push('Turn remaining ≈ '+Math.max(0,Math.ceil((limits.remaining_ms-elapsed)/1000))+'s');
    if(turnLimited(limits))fields.push('Limited by remaining turn time');
    // A transport heartbeat does not move either deadline. Never estimate
    // network idle time from sampled traffic or a disconnected event feed.
    const left=activeCallLimit(currentCall)-elapsed;
    if(elapsed>=30000&&left>0&&turnConnection.hidden&&!cancellingRun&&
       (traffic||now-Math.max(start,turnUpdate)<limits.idle_ms)){
      const label=!currentCall.output&&limits.first_output_ms?'first output':'call';
      fields.push('About '+Math.ceil(left/1000)+'s to '+label+' limit');
    }
    // Crossing a wall-clock estimate never settles or retries a request.
    if(elapsed>=activeCallLimit(currentCall))fields.push('Waiting for backend status');
    else if(traffic)fields.push(providerSampleLabel(now));
    else if(providerSampleLabel(now)&&turnConnection.hidden)
      fields.push(providerSampleLabel(now),'Waiting for backend status');
    else if(now-Math.max(start,turnUpdate)>=limits.idle_ms&&!cancellingRun)
      fields.push('Network traffic can continue between updates.');
  }else if(turnConnection.hidden&&providerSampleLabel(now)){
    fields.push(providerSampleLabel(now));
  }
  const label=fields.join(' · ');
  if(callClock.textContent!==label)callClock.textContent=label;
  callClock.hidden=false;
}
// Edge displays recovery in its Activity tab. The editor keeps it beside
// the selected turn, including when a completed run is replayed.
const turnRecovery=document.createElement('div');
turnRecovery.id='turn-recovery';turnRecovery.hidden=true;
turnRecovery.setAttribute('role','status');
if(!globalThis.xMindView)turnClock.after(turnRecovery);
function blockRetryLabel(previous){
  for(const [shape,label] of rejectedProposalLabels)
    if((shape.startsWith('command_')||shape.startsWith('create_'))&&label===previous)return label+' A correction was requested.';
  return 'xMind skipped a malformed action block and requested a correction.';
}
function editRetryLabel(previous){
  for(const [shape,label] of rejectedProposalLabels)
    if(shape.startsWith('edit_')&&label===previous)return label+' A correction was requested.';
  return 'The proposed edit had an invalid format. xMind skipped it and requested a corrected reply.';
}
const draftProgressLabels=new Map([
  ['create','Drafting a new file…'],['edit','Drafting an edit…'],
  ['command','Drafting a command…'],['tool','Drafting a tool request…']
]);
const rejectedProposalLabels=new Map([
  ['rebuild_required','xMind skipped the executable because its source changed. Rebuild before testing.'],
  ['unexpected_arguments','xMind skipped the command because it included extra arguments. No command ran.'],
  ['command_scope_mismatch','xMind skipped an action that did not match the requested command sequence or arguments. No new command ran.'],
  ['build_failed','xMind skipped the executable because its build failed. Rebuild before testing.'],
  ['create_end','A new file lacked a complete block ending with END_CREATE. xMind skipped the entire proposal.'],
  ['create_sequence','The new file list contained an invalid path, a duplicate, extra text or too many files. xMind skipped the entire proposal.'],
  ['command_envelope','The model returned an unsupported JSON command format. No command in this proposal ran.'],
  ['command_json','The command contained invalid JSON. No command in this proposal ran.'],
  ['command_list','The command needs a list with one program and at most 64 arguments. No command in this proposal ran.'],
  ['command_arguments','The command lacked a valid list of program and argument strings. No command in this proposal ran.'],
  ['command_chain','The proposal chained commands inside compiler arguments. No command ran. Submit the build and tests separately.'],
  ['command_sequence','The command sequence was too long or included extra text. No command in this proposal ran.'],
  ['trailing_content','The model added extra content after an action. xMind skipped the proposal.'],
  ['syntax','The model returned malformed JSON. xMind skipped the proposal.'],
  ['edit_old','The edit lacks a valid OLD marker. xMind skipped this edit.'],
  ['edit_new','The edit lacks a valid NEW marker. xMind skipped this edit.'],
  ['edit_end','The edit lacks a valid END_EDIT marker. xMind skipped this edit.'],
  ['edit_trailing','Extra text followed the edit. xMind skipped this edit.'],
  ['edit_multiple','The edit included repeated markers or another action. xMind skipped this edit.'],
  ['edit_anchor_missing','An OLD section did not match the current source. xMind skipped the entire edit.'],
  ['edit_anchor_ambiguous','An OLD section matched more than once. xMind skipped the entire edit.'],
  ['edit_anchor_partial','An OLD section started or ended inside a line. xMind skipped the entire edit.'],
  ['edit_anchor_order','The proposed sections were adjacent, overlapping or out of order. xMind skipped the entire edit.'],
  ['edit_file_object','The model returned raw file JSON. xMind did not apply it.'],
  ['edit_anchors','xMind could not verify all changes against the same file read. It skipped the entire edit.'],
  ['edit_block_limit','The proposal exceeded the edit block limit. xMind skipped the entire edit.'],
  ['edit_unchanged','The proposed replacement was identical to the original. xMind skipped this edit.'],
  ['edit_entry_removed','The edit would remove a program entry point while fixing a linker error. xMind skipped it.'],
  ['edit_gap','The omitted lines could not be verified. xMind skipped this edit.'],
  ['edit_unobserved','The edit named a file outside the current observation. xMind skipped this edit.'],
  ['edit_syntax','The edit path or block format was invalid. xMind skipped this edit.'],
  ['missing_tool','The model omitted the tool name. xMind skipped the proposal.'],
  ['non_object','The action must be a JSON object. xMind skipped the proposal.'],
  ['receipt','The model supplied an unverified tool result. xMind ignored it.']
]);
const recoveryLabels=new Map([
  ['agent.test_evidence_restored','Using the recorded CTest failure from this session. No test was rerun to retrieve it.'],
  ['agent.invalid_proposal','xMind skipped an invalid proposal.'],
  ['agent.read_answer_retry','Model timed out after reading a file. Retrying the answer with tools disabled.'],
  ['agent.incomplete_action_retry','Incomplete reply skipped. xMind retried without executing that reply.'],
  ['agent.provider_context_retry','The provider rejected the input length. xMind retried with less context.'],
  ['agent.file_continuation','The model reached its output limit. xMind requested the rest of the file.'],
  ['agent.browser_evidence_required','xMind requested a browser check before reporting success.'],
  ['agent.command_evidence_required','Checking the reply against command results. Any proposed command still follows the selected permissions.'],
  ['agent.command_report_corrected','The reply mentioned a skipped command that xMind could not confirm. Check the recorded results in Activity.'],
  ['agent.command_repeat_skipped','Skipped a duplicate command. Review the earlier result in Activity.']
]);
const editConflictLabels=new Map([
  ['invalid_arguments','The proposed edit had invalid arguments. This edit was not applied.'],
  ['too_few_matches','The replacement matched fewer places than requested. This edit was not applied.'],
  ['too_many_matches','The replacement matched more places than requested. This edit was not applied.'],
  ['file_version_conflict','The file changed after it was read. This edit was not applied.']
]);
let recoveryOwner,recoverySequence=0;
function selectRecoveryRun(id){
  if(id&&id===recoveryOwner)return;
  recoveryOwner=id;recoverySequence=0;
  turnRecovery.hidden=true;turnRecovery.textContent='';
}
function observeRecovery(event){
  if(!turnRecovery.isConnected||!recoveryOwner||event.run_id!==recoveryOwner||
     !Number.isSafeInteger(event.seq)||event.seq<=recoverySequence)return;
  if(event.kind==='tool.started'||event.kind==='operation.awaiting_approval'||event.kind==='run.completed'){
    recoverySequence=event.seq;
    if(!turnRecovery.hidden&&!turnRecovery.textContent.startsWith('Earlier attempt · '))
      turnRecovery.textContent='Earlier attempt · '+turnRecovery.textContent;
    return;
  }
  if(event.kind==='agent.invalid_proposal'){
    recoverySequence=event.seq;
    turnRecovery.textContent=rejectedProposalLabels.get(event.data?.shape)||recoveryLabels.get(event.kind);
    turnRecovery.hidden=false;return;
  }
  if(event.kind==='tool.failed'&&event.data?.name==='edit_file'){
    const label=editConflictLabels.get(event.data.data?.failure_code);
    if(label){
      recoverySequence=event.seq;
      turnRecovery.textContent=label;
      turnRecovery.hidden=false;
    }
    return;
  }
  const duplicateEdit=event.kind==='tool.completed'&&event.data?.name==='edit_file'&&
    event.data?.data?.skipped==='duplicate_edit';
  const label=duplicateEdit?'Skipped a duplicate edit. The earlier change was already applied.':
    event.kind==='agent.file_continuation'&&event.data?.timeout_kind==='deadline'
      ?'The model timed out while drafting a file. xMind requested the rest of the file. The draft has not been written.':
    event.kind==='agent.incomplete_action_retry'&&event.data?.action_error==='invalid_action'
      ?'The model used an invalid action format. xMind did not run that proposal and requested a correction.':
    event.kind==='agent.incomplete_action_retry'&&event.data?.action_error==='missing_plan'
      ?'The model did not submit the required plan. xMind requested a plan before starting work.':
    event.kind==='agent.incomplete_action_retry'&&event.data?.action_error==='invalid_block'
      ?blockRetryLabel(turnRecovery.textContent):
    event.kind==='agent.incomplete_action_retry'&&event.data?.action_error==='invalid_edit'
      ?editRetryLabel(turnRecovery.textContent):recoveryLabels.get(event.kind);
  if(!label)return;
  recoverySequence=event.seq;
  const code=event.data?.previous_exit_code;
  turnRecovery.textContent=event.kind==='agent.command_repeat_skipped'&&Number.isInteger(code)&&code>=0&&code<=255
    ?'Skipped a duplicate command. Previous exit code '+code+'.' : label;turnRecovery.hidden=false;
}
const liveRetryReasons=new Map([
  ['empty','Retrying after an empty reply'],
  ['invalid_action','Requesting a corrected action'],
  ['invalid_block','Requesting a corrected action block'],
  ['output_limit','Retrying after the output limit'],
  ['invalid_edit','Requesting a corrected edit'],
  ['missing_plan','Requesting the missing plan']
]);
let nextDocument=false,documentCall=false,finishedAttempt,nextRetry;
let turnTimer,turnOwner,turnStart,turnUpdate,turnRequests=0,turnSequence=0,turnStage='',hasStart=false;
let lastRead='',selectedRead;
function readReceiptLabel(receipt){
  const path=receipt.arguments?.path,info=receipt.data;
  if(receipt.name!=='read_file'||receipt.activity_id!==receipt.operation_id||
     typeof receipt.operation_id!=='string'||!/^[a-f0-9]{32}$/.test(receipt.operation_id)||
     typeof path!=='string'||path.length>4096||/[\\:\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path)||
     path.split('/').some(part=>!part||part==='.'||part==='..')||
     typeof info?.content_sha256!=='string'||!/^[a-f0-9]{64}$/.test(info.content_sha256))return '';
  const {offset,lines_read:count}=info;
  if(!Number.isSafeInteger(offset)||offset<1||!Number.isSafeInteger(count)||count<1||
     !Number.isSafeInteger(offset+count))return '';
  const label=path.length>96?'…'+Array.from(path).slice(-95).join(''):path;
  return 'Last read · '+label+' · '+(count===1?'line '+offset:'lines '+offset+'–'+(offset+count-1))+
    (info.has_more===true?' · more lines available':'');
}
function tickTurn(){
  const now=Date.now(),seconds=stamp=>Math.max(0,Math.floor((now-stamp)/1000))+'s';
  tickCallClock(now);
  const quiet=now-turnUpdate;
  // Use the attempt start for first-token latency. Network signals and
  // replayed UI updates must not restart this clock or imply model output.
  const pending=currentCall&&!currentCall.output&&turnConnection.hidden&&
    !operationProgress&&!cancellingRun&&
    ['Waiting for model…','Waiting for first token…','Waiting for complete reply…','Receiving complete reply…'].includes(turnStage);
  const signal=recentProviderSample(now);
  const quietLabel=quiet>=15000&&!operationProgress&&!cancellingRun;
  let waiting=quietLabel?(signal?'No reply update for ':'No update for ')+seconds(turnUpdate):
    'Last update '+seconds(turnUpdate)+' ago';
  if(pending&&now-currentCall.start>=15000){
    const wait=(documentCall?'Complete reply pending for ':'First token pending for ')+seconds(currentCall.start);
    waiting=quietLabel&&(!signal||turnStage==='Waiting for model…')?wait+' · '+waiting:wait;
  }
  if(signal&&quietLabel)waiting+=' · '+providerSampleLabel(now);
  turnClock.textContent=(hasStart&&turnStart<=now?'Elapsed ':'Observed ')+seconds(turnStart)+' · '+(turnRequests>1?'Request '+turnRequests+' · ':'')+
    (currentCall?.retry?currentCall.retry+' · ':'')+
    waiting;
}
function resetTurn(){
  turnReview.hidden=true;
  updateTurnConnection('live');
  nextDocument=documentCall=false;finishedAttempt=nextRetry=undefined;
  clearCallClock();
  window.clearInterval(turnTimer);turnTimer=undefined;turnOwner=undefined;lastRead='';
  syncTurnResult();
  hasStart=false;turnRequests=0;turnSequence=0;turnStage='';turnClock.hidden=true;turnClock.textContent='';
}
// A model follow-up may take much longer than the command. Show only bound
// receipts for this turn. Never sum test counts across retries or suites.
function syncTurnResult(){
  const selected=byId('runs').value;
  let text='';
  if(activeRun&&selected&&selected===turnOwner){
    let count=0,issues=0,nonzero=0,interrupted=0,failedTests=0,incomplete=0,cancelledTests=0,emptyTests=0;
    const reports=[];
    let files=0,fileAction,checks=0,checkAction,failedChecks=0,unknownChecks=0;
    const rows=orderedOperations(selected);
    for(const {facts,action,check} of rows){
      if(facts.changed){files++;fileAction=action;}
      if(check){
        checks++;checkAction=action;
        if(facts.checkFailed)failedChecks++;
        else if(facts.unresolved)unknownChecks++;
      }
      if(!Number.isSafeInteger(facts.exit)&&!facts.interrupted)continue;
      count++;
      if(facts.interrupted)interrupted++;
      else if(facts.commandFailed)issues++;
      else if(facts.nonzeroExit)nonzero++;
      else if(facts.testFailure)failedTests++;
      if(facts.incompleteTests)incomplete++;
      if(facts.emptyTests)emptyTests++;
      if(facts.cancelledTests)cancelledTests++;
      if(facts.testRatio)reports.push(facts.testRatio);
      text=[action,facts.tests].filter(Boolean).join(' · ');
    }
    if(count>1)text=[count+' commands'+(!issues&&!nonzero&&!interrupted?' exited 0':''),
      reports.length>3?reports.length+' test reports':reports.join(' · '),
      issues&&issues+' failed command'+(issues===1?'':'s'),
      nonzero&&nonzero+' nonzero exit'+(nonzero===1?'':'s'),
      interrupted&&interrupted+' interrupted',failedTests&&failedTests+' with failing tests',
      cancelledTests&&cancelledTests+' with cancelled tests',
      reports.length>3&&emptyTests&&emptyTests+' with no tests run',
      incomplete&&incomplete+' with skipped or todo tests','See Activity'].filter(Boolean).join(' · ');
    if(files>1)fileAction=files+' file changes · See Activity';
    if(checks>1)checkAction=[checks+' browser checks',checks-failedChecks-unknownChecks+' passed',
      failedChecks&&failedChecks+' failed',unknownChecks&&unknownChecks+' unverified'].filter(Boolean).join(' · ');
    const timing=testOrderNotice(rows.map(row=>row.facts));
    text=[fileAction,timing,text,rerunNotice(selected),checkAction,lastRead].filter(Boolean).join(' · ');
  }
  if(turnResult.textContent!==text)turnResult.textContent=text;
  turnResult.hidden=!text;
}
function monitorTurn(){
  const selected=byId('runs').value;
  if(!activeRun||selected!==turnOwner)resetTurn();
  if(!activeRun||turnTimer!==undefined)return;
  turnOwner=selected;turnStart=turnUpdate=Date.now();
  turnClock.hidden=false;tickTurn();turnTimer=window.setInterval(tickTurn,1000);
}
function observeTurn(event,lastObservedMs){
  if(!activeRun||(event.run_id&&event.run_id!==turnOwner))return;
  const data=event.data||{};
  // Ignore foreign attempts before advancing the last update or sequence.
  if(currentCall&&['budget.model_call.finished','budget.model_call.interrupted','agent.model_call_limits'].includes(event.kind)&&
     data.attempt_id!==currentCall.id)return;
  if((event.kind==='agent.incomplete_action_retry'||event.kind==='agent.read_answer_retry')&&data.rejected_attempt!==undefined&&
     (!finishedAttempt||data.rejected_attempt!==finishedAttempt))return;
  const sequenced=Number.isSafeInteger(event.seq);
  if(sequenced&&event.seq<=turnSequence)return;
  const now=Date.now();
  if(event.kind==='agent.provider_traffic'){
    // This is a sampled transport observation, never output or evidence of reasoning.
    if(currentCall&&event.run_id===turnOwner&&data?.attempt_id===currentCall.id&&
       Number.isSafeInteger(data.at_ms)&&data.at_ms>=currentCall.start&&data.at_ms<=now&&
       data.at_ms>(currentCall.trafficAt||0)){
      // A foreign or stale sample cannot consume the current call's cursor.
      if(sequenced)turnSequence=event.seq;
      currentCall.trafficAt=data.at_ms;
      currentCall.comment=data.sse_comment===true;
      tickTurn();
    }
    return;
  }
  if(sequenced)turnSequence=event.seq;
  turnUpdate=Number.isSafeInteger(lastObservedMs)&&lastObservedMs>0&&lastObservedMs<=now?lastObservedMs:now;
  switch(event.kind){
    case 'run.running':
      if(!hasStart&&Number.isSafeInteger(data.started_ms)&&data.started_ms>0&&data.started_ms<=now+turnClockSkewMs){
        hasStart=true;turnStart=data.started_ms;
      }
      tickTurn();return;
    case 'agent.read_answer_retry':
      nextRetry=finishedAttempt&&data.rejected_attempt===finishedAttempt
        ?'Retrying from the saved file read · Tools disabled':undefined;
      nextDocument=false;return;
    case 'agent.incomplete_action_retry':
      nextRetry=finishedAttempt&&data.rejected_attempt===finishedAttempt
        ?liveRetryReasons.get(data.action_error)||'Retrying an incomplete reply':undefined;
      nextDocument=data.retry_format==='json';return;
    case 'budget.model_call.started':
      documentCall=nextDocument;nextDocument=false;
      clearCallClock();
      if(event.run_id===turnOwner&&turnOwner&&typeof data.attempt_id==='string'&&/^[a-f0-9]{32}$/.test(data.attempt_id)&&
         Number.isSafeInteger(data.at_ms)&&data.at_ms>0&&data.at_ms<=now+turnClockSkewMs&&(!hasStart||data.at_ms>=turnStart))
        currentCall={id:data.attempt_id,start:data.at_ms};
      if(currentCall&&currentCall.id!==finishedAttempt)currentCall.retry=nextRetry;
      finishedAttempt=nextRetry=undefined;
      turnRequests++;tickTurn();turnStage=documentCall?'Waiting for complete reply…':'Waiting for model…';break;
    case 'agent.model_call_limits':
      if(currentCall&&!currentCall.limits&&event.run_id===turnOwner&&data.attempt_id===currentCall.id&&validRequestLimits(data)){
        currentCall.limits={deadline_ms:data.deadline_ms,idle_ms:data.idle_ms,first_output_ms:data.first_output_ms,
          remaining_ms:data.remaining_ms,run_ms:data.run_ms};
        tickCallClock(now);
        if(data.response_format==='json'||data.response_format==='stream'){
          documentCall=data.response_format==='json';
          turnStage=documentCall?'Waiting for complete reply…':'Waiting for model…';
          break;
        }
      }
      return;
    case 'run.completed':case 'run.failed':case 'run.cancelled':clearCallClock();return;
    case 'budget.model_call.finished':case 'budget.model_call.interrupted':
      finishedAttempt=event.kind==='budget.model_call.finished'?currentCall?.id:undefined;
      clearCallClock();tickTurn();turnStage='Working…';break;
    case 'model.http_response':
      if(!Number.isInteger(data.status))return;
      if(data.status>=400&&data.status<=599&&currentCall){
        // Headers precede the final error, retry hint or transport failure.
        turnStage='Provider HTTP '+data.status+' · Waiting for backend…';
        tickTurn();break;
      }
      if(data.status<200||data.status>=300)return;
      // fall through
    case 'model.http_first_body':turnStage=documentCall?'Receiving complete reply…':'Waiting for first token…';break;
    case 'model.reasoning':turnStage='Thinking…';break;
    case 'model.tool_delta':turnStage='Preparing tools…';break;
    case 'model.text':case 'model.refusal':
      turnStage=data.pending?((event.kind==='model.text'&&draftProgressLabels.get(data.draft))||'Receiving model output…'):'Writing response…';break;
    case 'tool.started':turnStage='Running tool…';break;
    case 'process.progress':case 'process.output':turnStage='Running command…';break;
    case 'tool.completed':case 'tool.failed':{
      if(event.kind==='tool.completed'&&sequenced&&turnOwner&&event.run_id===turnOwner){
        const label=readReceiptLabel(data);
        if(label){lastRead=label;syncTurnResult();}
      }
      turnStage='Working…';break;
    }
    default:return;
  }
  if(currentCall&&!currentCall.output&&event.run_id===turnOwner&&
     ['model.reasoning','model.tool_delta','model.text','model.refusal'].includes(event.kind)){
    currentCall.output=true;
    tickCallClock(now);
  }
  if(!operationProgress&&byId('turn-progress-text').textContent!==turnStage)progress(turnStage);
}
function showRunStatus(text){
  activeRun=['queued','running','paused'].includes(text);
  monitorTurn();syncTurnResult();
  if(cancellingRun&&(!activeRun||cancellingRun!==byId('runs').value))stopPending();
  byId('status').textContent=cancellingRun?'Cancelling…':text;progress(text==='paused'?'Waiting for input…':text==='queued'?'Starting…':turnStage||'Working…');syncOperationActivity();skillControls();agentControls();refreshSendControl();syncStopControl(activeRun?turnOwner:undefined);}
let renameCapability=false,forkCapability=false,deleteCapability=false,deletePending=false,forkPending=false,renameSnapshot;
const forkButtons=new Set();
let currentWorkspaceRoot;
let accessState,accessAvailable=false,accessPending=false,streamHasTools=false;
function refreshAccess(){
  const control=byId('access-mode'),note=byId('file-mode');
  const awaitingState=!!renderedSession&&!accessState;
  control.hidden=!accessAvailable||awaitingState;
  control.disabled=control.hidden||accessPending;
  control.value=accessState?.mode||'default';
  control.classList.toggle('full-access',accessState?.mode==='full');
  if(accessAvailable){
    note.hidden=awaitingState;
    note.textContent=awaitingState?'':accessState?.mode==='full'?' · Full access':' · Default permissions';
  }
}
function progress(label){const view=byId('turn-progress');view.hidden=!activeRun;if(label)byId('turn-progress-text').textContent=cancellingRun?'Cancelling…':label;}
byId('access-mode').onchange=()=>{
  const control=byId('access-mode'),session=byId('sessions').selectedOptions[0]?.dataset.sessionId;
  if(control.disabled||session!==accessState?.session_id){refreshAccess();return;}
  const mode=control.value;
  accessPending=true;refreshAccess();
  api.postMessage({type:'access-change',session:session||'',mode,revision:accessState?.revision||0,workspace:accessState?.workspace_id});
};
const operationSections=new Map();
const operationRows=new Map();
const a2aTaskInspections=new Map();
const a2aTaskResubscriptions=new Map();
const a2aTaskCancellations=new Map();
const RUN_ACTIVITY_MAX_LINES=240,RUN_ACTIVITY_MAX_CHARS=128*1024,RUN_ACTIVITY_MAX_LINE_CHARS=4096;
const RUN_ACTIVITY_STREAM_KINDS=new Set(['model.reasoning','model.text','model.refusal','model.tool_delta','model.usage','model.done','process.output','process.progress']);
const runActivityLineLengths=[];let runActivityCharCount=0;
const modelRequestFacts=new Map();
const modelRequestTimeoutPhaseMessages=new Map([
  ['request_send','The model request timed out while xMind was sending it.'],
  ['response_headers','The model request timed out while waiting for response headers.'],
  ['response_body','The model request timed out while waiting for response data.']
]);
let currentOperations=[];
let pendingOperations=[];
let approvalTimer;
let operationProgress;
const turnReview=document.createElement('button');
turnReview.type='button';
turnReview.textContent='Review pending action';
turnReview.hidden=true;
byId('turn-progress').append(turnReview);
function selectedApproval(pending){
  const selected=byId('runs').value;
  return selected&&activeRun&&pending.find(item=>item.run_id===selected);
}
function revealOperation(item){
  const section=item&&operationRows.get(item.id)?.section;
  if(!section){refreshPendingApprovals();return;}
  // Reveal the pane before scrolling. Focus the review, never a decision.
  byId('details-activity')?.click();
  byId('run-activity').open=true;
  byId('operation-activity').open=true;
  section.tabIndex=-1;
  section.focus({preventScroll:true});
  section.scrollIntoView?.({block:'start',behavior:'auto'});
}
turnReview.onclick=()=>revealOperation(selectedApproval(pendingApprovals()));
function syncOperationActivity(){
  const activity=byId('operation-activity');
  const empty=currentOperations.length===0&&processStreams.size===0;
  activity.hidden=empty;
  // Count historical exits from validated receipts, including successful dispatches.
  let nonzero=0,review=false,reviewed=0;
  for(const item of currentOperations){
    const facts=operationRows.get(item.id)?.facts;
    if(facts?.reviewedCommand){reviewed++;continue;}
    if(facts?.exit>0)nonzero++;
    if(['awaiting_approval','uncertain','failed'].includes(item.state)||
       (item.tool==='run_process'&&item.state==='succeeded'&&(facts?.interrupted||facts?.unresolved)))review=true;
  }
  const summary=byId('operation-activity-summary');
  let label=currentOperations.length?'Tools and changes · '+currentOperations.length:'Command output · '+processStreams.size;
  if(nonzero)label+=' · '+nonzero+' nonzero exit'+(nonzero===1?'':'s');
  if(review)label+=' · review needed';
  else if(reviewed)label+=' · reviewed';
  if(summary.textContent!==label)summary.textContent=label;
  // Edge can retain the previous disclosure name after the text changes.
  if(summary.getAttribute('aria-label')!==label)summary.setAttribute('aria-label',label);
  // Session-wide review cards may include older runs. Only the selected
  // run and its graph children own the inline progress indicator.
  const selected=byId('runs').value;
  const relevant=currentOperations.filter(item=>!item.run_id||item.run_id===selected||item.node_id);
  const pending=relevant.find(item=>item.state==='awaiting_approval');
  const running=relevant.find(item=>item.state==='executing');
  const previous=operationProgress;
  operationProgress=pending?'Waiting for approval…':running?
    (running.tool==='run_process'?'Running command…':running.tool==='mcp_tool'?'Running external tool…':'Applying changes…'):undefined;
  if(activeRun&&operationProgress)progress(operationProgress);
  else if(activeRun&&previous&&byId('turn-progress-text').textContent===previous)progress('Working…');
}
function pendingApprovals(){return pendingOperations.filter(item=>Date.now()<item.expires_unix_ms&&operationRows.get(item.id)?.section.isConnected);}
function tickApprovals(){
  const now=Date.now();
  for(const item of pendingOperations){
    const section=operationRows.get(item.id)?.section;
    const clock=section?.querySelector('.approval-time');
    if(!clock)continue;
    const seconds=Math.ceil((item.expires_unix_ms-now)/1000);
    const remaining=seconds>=60?Math.floor(seconds/60)+'m '+String(seconds%60).padStart(2,'0')+'s':seconds+'s';
    const text=seconds>0?'Approval expires in '+remaining:'Approval expired';
    if(clock.textContent!==text)clock.textContent=text;
    if(!(seconds>0))for(const button of section.querySelectorAll('button:not(.draft-revision)'))button.disabled=true;
  }
  if(refreshPendingApprovals()){
    if(approvalTimer===undefined)approvalTimer=window.setInterval(tickApprovals,1000);
  }else if(approvalTimer!==undefined){
    window.clearInterval(approvalTimer);approvalTimer=undefined;
  }
}
function refreshPendingApprovals(){
  const pending=pendingApprovals(),notice=byId('approval-notice'),label=byId('approval-count');
  const inputPending=!byId('mcp-input-view').hidden;
  notice.hidden=!pending.length&&!inputPending;
  byId('approval-review').textContent=pending.length||!inputPending?'Review approvals':'Review input';
  turnReview.hidden=!selectedApproval(pending);
  const text=pending.length?(pending.length===1?'1 approval awaiting review':pending.length+' approvals awaiting review'):inputPending?'MCP server needs your input':'';
  if(label.textContent!==text)label.textContent=text;
  return pending.length>0;
}
byId('approval-review').onclick=()=>{
  const item=pendingApprovals()[0],area=byId('mcp-input-view');
  if(item||area.hidden)return revealOperation(item);
  byId('details-activity')?.click();
  byId('run-activity').open=true;
  area.tabIndex=-1;
  area.focus({preventScroll:true});
  area.scrollIntoView?.({block:'start',behavior:'auto'});
};
byId('failure-review').onclick=()=>{const card=byId('run-failure');if(!card.hidden)card.scrollIntoView({block:'start',behavior:'auto'});};
const processStreams=new Map();
const processArtifactWidgets=new Map();
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
// A preview belongs to one request. Never add it to the transcript or
// interpret provisional bytes as Markdown, tool arguments or HTML.
let provisional,progressMessageRun;
function clearReplyPreview(){byId('reply-preview')?.remove();}
function clearProgressMessage(){
  progressMessageRun=undefined;
  byId('last-progress')?.remove();
  byId('activity-message')?.remove();
}
function holdProgressMessage(){
  const preview=byId('reply-preview');
  if(!preview)return;
  preview.id='last-progress';
  preview.firstChild.textContent=provisional.truncated?'Latest update · Truncated':'Latest update';
}
function updateReplyPreview(){
  if(!provisional.text.trim())return;
  progressMessageRun=provisional.run;
  let preview=byId('reply-preview')||byId('last-progress');
  if(preview?.id==='last-progress'){
    preview.id='reply-preview';
    preview.firstChild.textContent='Receiving reply · Unfinished';
    preview.lastChild.scrollTop=0;
  }
  // The browser inspector is optional in the shared editor renderer.
  const anchor=byId('activity-running');
  if(anchor){
    let note=byId('activity-message');
    if(!note){
      note=node('div');note.id='activity-message';
      note.setAttribute('aria-label','Latest update');
      anchor.before(note);
    }
    if(!provisional.shown)note.scrollTop=0;
    note.textContent=provisional.text.trim();
  }
  provisional.shown=true;
  if(!preview){
    preview=node('details');preview.id='reply-preview';preview.open=true;
    preview.append(node('summary','Receiving reply · Unfinished'),node('pre'));
    byId('live').before(preview);
  }
  preview.lastChild.textContent=provisional.text;
  if(provisional.truncated)preview.firstChild.textContent='Receiving reply · Preview truncated';
}
function trackInterruptedReply({kind,run_id,seq,data}){
  if(!run_id||run_id!==byId('runs').value||!Number.isSafeInteger(seq)||seq<1)return;
  if(provisional?.run===run_id&&seq<=provisional.seq)return;
  if(['conversation.assistant','run.completed','run.failed','run.cancelled','model.refusal'].includes(kind))clearProgressMessage();
  if(provisional?.run===run_id&&(kind==='model.tool_delta'||kind==='conversation.tool_turn'||
     (kind==='model.finish'&&data?.reason==='tool_calls')))holdProgressMessage();
  if(kind==='budget.model_call.started'){
    clearReplyPreview();
    provisional=typeof data?.attempt_id==='string'&&/^[a-f0-9]{32}$/.test(data.attempt_id)
      ?{run:run_id,attempt:data.attempt_id,seq,text:''}:undefined;
    return;
  }
  if(provisional?.run!==run_id)return;
  provisional.seq=seq;
  if(kind==='budget.model_call.finished'){
    clearReplyPreview();
    if(!provisional.interrupted&&data?.was_started===true&&data.attempt_id===provisional.attempt)
      provisional.finished=true;
    else provisional=undefined;
  }else if(kind==='budget.model_call.interrupted'){
    clearReplyPreview();
    if(provisional.finished){provisional=undefined;return;}
    if(data?.reason==='server_restart'&&data.was_started===true&&data.attempt_id===provisional.attempt)
      provisional.interrupted=true;
    else provisional=undefined;
  }else if(['model.tool_delta','model.done','model.refusal','conversation.assistant','conversation.tool_turn','run.completed','run.cancelled'].includes(kind)){
    clearReplyPreview();
    provisional=undefined;
  }else if(kind==='run.failed'){
    clearReplyPreview();
  }else if(!provisional.finished&&!provisional.interrupted&&kind==='model.text'&&!data?.pending&&typeof data?.text==='string'){
    const remaining=16384-provisional.text.length;
    provisional.text+=data.text.slice(0,remaining);
    if(data.text.length>remaining)provisional.truncated=true;
    if(remaining>0)updateReplyPreview();
  }
}
function showInterruptedReply(card,runId,data){
  const restart=data?.reason==='server_restart'&&provisional?.interrupted;
  const failed=provisional?.finished&&(data?.reason==='provider_timeout'||
    (data?.reason==='provider_protocol_error'&&['chat_stream_error','chat_quota_exhausted','chat_concurrency_limit',
      'chat_authentication','chat_model_unavailable','chat_context_limit'].includes(data.protocol_error_code)));
  if(!(restart||failed)||!provisional.text.trim()||provisional.run!==runId||runId!==byId('runs').value)return;
  const details=node('details');
  details.append(node('summary',provisional.truncated?'Unfinished reply (truncated preview)':'Unfinished reply'),
    node('p',restart?'Generation stopped when the backend restarted. This text may be incomplete.':
      'The request ended before this reply was complete. It was excluded from the conversation.'),
    node('pre',provisional.text));
  card.append(details);
}
// The agent's phase selection is intent. Only tool receipts establish outcomes.
const workPhases=new Map(Object.entries({inspect:'Inspect source',design:'Design changes',edit:'Edit files',
  build:'Build',test:'Run tests',debug:'Debug',run:'Run project',browser:'Check in browser',review:'Review',report:'Report results'}));
let workOwner,workView,workPosition,workRevision=0,workTerminal=false;
function clearWorkPlan(){
  workView?.remove();workView=undefined;workPosition=undefined;workRevision=0;workTerminal=false;workOwner=undefined;
}
function observeWorkPlan(message){
  if(['workspace-clear','reset-run','user'].includes(message.type)){clearWorkPlan();return;}
  if(message.type==='runs'){
    const selected=message.runs.find(r=>r.id===message.selected);
    if(workOwner!==selected?.id)clearWorkPlan();
    workOwner=selected?.id;
    if(['completed','failed','cancelled'].includes(selected?.state))settleWorkPlan();
    return;
  }
  if(!workOwner)return;
  if(message.type==='status'&&['completed','failed','cancelled'].includes(message.text))settleWorkPlan();
  const event=message.type==='event'&&message.event;
  if(!event||event.run_id!==workOwner)return;
  if(['run.completed','run.cancelled','run.failed'].includes(event.kind))settleWorkPlan();
  if(event.kind!=='agent.work_plan')return;
  const {steps,current,revision}=event.data||{};
  if(!Number.isSafeInteger(revision)||revision<=workRevision||revision>8||
     !Array.isArray(steps)||steps.length<2||steps.length>8||!steps.every(step=>workPhases.has(step))||
     !Number.isSafeInteger(current)||current<1||current>steps.length)return;
  workRevision=revision;
  workPosition={steps:steps.slice(),current};
  if(!workView){
    workView=node('details',undefined,'work-plan');workView.id='work-plan';workView.open=!workTerminal;
    (byId('activity-running')||byId('run-activity')).before(workView);
    workView.append(node('summary'),node('ol'),node('p','Agent intent only. Check tool results for outcomes.','inspection-note'));
  }
  const label=workPhases.get(steps[current-1]);
  workView.firstChild.textContent='Work plan · '+current+' of '+steps.length+' · '+label;
  const list=workView.querySelector('ol');
  list.replaceChildren(...steps.map((step,i)=>{
    const row=node('li'),active=i+1===current;
    row.append(node(active?'strong':'span',workPhases.get(step)));
    if(active&&!workTerminal)row.setAttribute('aria-current','step');
    return row;
  }));
  if(workTerminal)settleWorkPlan();
  if(failedRun===workOwner)syncFollowUp();
}
function settleWorkPlan(){
  workTerminal=true;
  if(!workView)return;
  workView.firstChild.textContent=workView.firstChild.textContent.replace(/^Work plan · /,'Last plan · ');
  workView.querySelector('[aria-current]')?.removeAttribute('aria-current');
}
function appendRunActivity(event){
  if(event)trackInterruptedReply(event);
  // Historical replay has no live turn owner. Retain only the validated label.
  if(event?.kind==='tool.completed'&&event.run_id&&event.run_id===byId('runs').value&&
     Number.isSafeInteger(event.seq)&&event.seq>(selectedRead?.seq??0)&&event.data){
    const label=readReceiptLabel(event.data);
    if(label)selectedRead={run:event.run_id,seq:event.seq,label};
  }
  if(!event||event.kind==='agent.provider_traffic'||RUN_ACTIVITY_STREAM_KINDS.has(event.kind))return;
  if(typeof event.run_id==='string'&&/^(?:[a-f0-9]{32}|app_[a-f0-9]{64})$/.test(event.run_id)){
    const detail=event.data,status=detail?.status;
    const previous=modelRequestFacts.get(event.run_id);
    const seq=Number.isSafeInteger(event.seq)&&event.seq>0?event.seq:undefined;
    const attempt=typeof detail?.attempt_id==='string'&&/^[a-f0-9]{32}$/.test(detail.attempt_id)?detail.attempt_id:undefined;
    const workerBinding=attempt&&typeof detail?.generation==='string'&&/^[a-f0-9]{32}$/.test(detail.generation);
    const started=event.kind==='budget.model_call.started';
    const dispatch=event.kind==='worker.model.dispatching';
    let fact;
    if(event.kind==='model.http_response'&&Number.isInteger(status)&&status>=100&&status<=599){
      fact={status};
    }else if(event.kind==='worker.model.provider_error'&&workerBinding&&
      ((status===400&&detail.code==='context_length_exceeded')||(status===501&&detail.code==='unsupported_capability'))){
      fact={status,providerErrorCode:detail.code};
    }else if(event.kind==='worker.model.provider_error'&&workerBinding&&(status===429||status===503)){
      fact={status,providerErrorCode:detail.code,retryAtMs:detail.retry_at_ms,availability:true};
    }else if(event.kind==='worker.model.request_timeout'&&workerBinding){
      const phaseMessage=(detail.source==='native_operation'||detail.source==='deadline')
        ?modelRequestTimeoutPhaseMessages.get(detail.phase):undefined;
      fact={requestTimeoutMessage:phaseMessage??'The model request timed out before it completed.'};
    }
    // Keep the binding even when a new response clears the failure. A
    // delayed worker event must not supply another attempt's explanation.
    const current=!previous?.seq||!seq||seq>previous.seq;
    // Protocol events have no worker binding. Associate them only with
    // the active request in this run's ordered event stream.
    const emptyStop=event.kind==='model.finish'&&detail?.reason==='stop'&&
      detail.empty_reply?.content_state==='null'&&detail.empty_reply?.auxiliary_output===true;
    const protocolFact=(emptyStop||(event.kind==='model.provider_error'&&
      ['chat_action_unavailable','chat_content_missing','chat_action_fields_invalid','chat_review_choice_invalid','chat_proposal_rejected'].includes(detail?.code)))&&
      seq&&previous?.seq&&previous.attempt&&!previous.closed&&
      (detail.attempt_id===undefined||attempt===previous.attempt)&&
      (detail.generation===undefined||detail.generation===previous.generation);
    if(protocolFact)fact={providerErrorCode:emptyStop?'chat_content_missing':detail.code,protocol:true,emptyStop};
    const matches=(!previous?.attempt||attempt===previous.attempt)&&
      (!previous?.generation||detail?.generation===previous.generation);
    const finished=event.kind==='budget.model_call.finished';
    if(current&&(finished||event.kind==='budget.model_call.interrupted')&&attempt&&attempt===previous?.attempt){
      // Only a response between this attempt's start and finish can be timed.
      const end=detail.at_ms;
      const timed=finished&&seq&&previous.startedMs!==undefined&&previous.responseSeq<seq&&detail.was_started===true&&
        Number.isSafeInteger(end)&&end>=previous.startedMs&&end<=253402300799999;
      modelRequestFacts.set(event.run_id,{...previous,seq,closed:true,startedMs:undefined,
        timing:timed?{end,elapsed:end-previous.startedMs}:undefined});
    }else if(current&&(started||dispatch||event.kind==='model.http_response'||protocolFact||(fact&&matches))){
      const binding=started?{attempt}:dispatch?{attempt,generation:workerBinding?detail.generation:undefined}:
        {attempt:previous?.attempt,generation:previous?.generation};
      modelRequestFacts.delete(event.run_id);
      const startedMs=started
        ?(seq&&attempt&&Number.isSafeInteger(detail.at_ms)&&detail.at_ms>0?detail.at_ms:undefined)
        :seq&&binding.attempt===previous?.attempt&&(!dispatch||!previous?.generation||matches)?previous?.startedMs:undefined;
      const responseSeq=event.kind==='model.http_response'?seq:
        !started&&!dispatch&&fact?.status===previous?.status?previous?.responseSeq:undefined;
      // Only the native response header can supply a support reference.
      // Keep it through a matching worker diagnostic, never a new response.
      const id=detail?.request_id;
      const providerRequestId=event.kind==='model.http_response'
        ?(status>=400&&typeof id==='string'&&/^(?:(?:req_)?[a-fA-F0-9]{32}|[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})$/.test(id)?id:undefined)
        :responseSeq?previous?.providerRequestId:undefined;
      modelRequestFacts.set(event.run_id,{...binding,seq:seq??previous?.seq,...fact,startedMs,responseSeq,providerRequestId});
      if(modelRequestFacts.size>64)modelRequestFacts.delete(modelRequestFacts.keys().next().value);
    }
  }
  let summary='';
  if(event.kind==='context.history_reprojected'&&event.data?.reason==='provider_changed')
    summary='Conversation context refreshed for the selected provider. Recorded history is preserved.\n';
  if(event.kind==='context.history_reprojected'&&event.data?.reason==='model_changed')
    summary='Conversation context refreshed for the selected model. Recorded history is preserved.\n';
  if(event.kind==='context.history_reprojected'&&event.data?.reason==='authority_changed')
    summary='Conversation context refreshed for the current backend. Recorded history is preserved.\n';
  if(event?.kind==='a2a.task_event'&&event.data&&typeof event.data==='object'){
    const record=event.data.data,response=record?.event;
    if(record&&typeof record==='object'&&response&&typeof response==='object'){
      const update=response.task||response.statusUpdate||response.status_update||response.artifactUpdate||response.artifact_update||response.message||response;
      const state=update.status?.state||update.task?.status?.state,task=update.id||update.taskId||update.task?.id;
      summary='A2A task update'+(typeof record.agent_id==='string'?' · '+record.agent_id:'')+(typeof state==='string'?' · '+state:'')+(typeof task==='string'?' · '+task:'')+(Number.isSafeInteger(record.event_sequence)?' · event '+record.event_sequence:'')+'\n';
    }
  }
  let line=summary+JSON.stringify(event)+'\n';
  if(line.length>RUN_ACTIVITY_MAX_LINE_CHARS)line=line.slice(0,RUN_ACTIVITY_MAX_LINE_CHARS-32)+' … [activity event truncated]\n';
  const output=byId('events');output.appendChild(document.createTextNode(line));runActivityLineLengths.push(line.length);runActivityCharCount+=line.length;
  while(runActivityLineLengths.length>RUN_ACTIVITY_MAX_LINES||runActivityCharCount>RUN_ACTIVITY_MAX_CHARS){runActivityCharCount-=runActivityLineLengths.shift();if(output.firstChild)output.removeChild(output.firstChild);}
}
function clearRunActivity(){clearProgressMessage();selectedRead=undefined;clearReplyPreview();provisional=undefined;runActivityLineLengths.length=0;runActivityCharCount=0;modelRequestFacts.clear();byId('events').replaceChildren();}
let skillSnapshot,skillPending=false;
const skillRows=new Map();
function skillControls(){const disabled=skillPending||sessionBusy||activeRun||!skillSnapshot?.selection?.editable;for(const row of skillRows.values())row.button.disabled=disabled;byId('skills-clear').disabled=disabled;}
let agentSnapshot,agentPending=false;
function agentControls(){const select=byId('agent');select.disabled=agentPending||sessionBusy||activeRun||!agentSnapshot?.selection?.editable;}
function clearAgentSelection(){agentSnapshot=undefined;agentPending=false;byId('agent-picker').hidden=true;byId('agent-status').textContent='';byId('agent').replaceChildren();}
function renderAgentSelection(value){agentSnapshot=value;agentPending=false;const select=byId('agent'),catalogue=value.catalogue.agents,selected=value.selection.selected;select.replaceChildren();const fallback=node('option','Agent (default)');fallback.value='';select.append(fallback);for(const item of catalogue){if(item.hidden||item.mode==='subagent')continue;const label=item.name+(item.model_id?' · '+item.model_id:'')+(item.default?' · default':'')+(item.placement==='process'?' · separate process':item.placement==='thread'?' · backend thread':'');const option=node('option',label);option.value=item.id;const rules=Array.isArray(item.permissions)?item.permissions:[],policy=rules.length?` Ordered rules: ${rules.slice(0,4).map(rule=>`${rule.effect} ${rule.action} ${rule.resource}`).join('; ').slice(0,360)}${rules.length>4?' …':''}`:' No additional per-agent path rules.';option.title=(item.mode==='primary'?'Primary agent · ':'Agent · ')+(item.default?'Default for new conversations. ':'')+(item.description?item.name+' — '+item.description:item.name)+policy;select.append(option);}if(selected&&!Array.from(select.options).some(option=>option.value===selected.id)){const option=node('option',selected.name+' (unavailable)');option.value=selected.id;option.disabled=true;select.append(option);}const defaultAgent=catalogue.find(item=>item.default&&!item.hidden&&item.mode!=='subagent');select.value=selected?.id||defaultAgent?.id||'';byId('agent-picker').hidden=false;byId('agent-status').textContent=selected?'Conversation agent · '+selected.name:defaultAgent?'Default agent · '+defaultAgent.name:'Default agent';agentControls();}
byId('agent').onchange=()=>{const state=agentSnapshot?.selection;if(!state?.editable||sessionBusy||activeRun||agentPending)return;agentPending=true;agentControls();api.postMessage({type:'agent-select',session:state.session_id,revision:state.revision,agent_id:byId('agent').value||null});};
function clearSkills(){skillSnapshot=undefined;skillPending=false;skillRows.clear();byId('skill-list').replaceChildren();byId('skills-view').hidden=true;}
function renderSkills(message){
  skillSnapshot=message;skillPending=false;byId('skills-view').hidden=false;const selected=message.selection?.ids||[];
  byId('skills-summary').textContent='Skills'+(selected.length?' · '+selected.length+' attached':'');byId('skills-status').textContent=message.readOnly?(message.catalogue.skills.length?'Read only. This runtime can list guides but cannot attach them.':'No workspace guides found in .agents/skills. This runtime supports review only.'):message.catalogueError?message.catalogueError+' Clear attachments or refresh after repairing the guides.':message.selection?'Guidance for this conversation. Tools still require their usual permissions.':'Choose skills to start a conversation, or use New conversation.';
  const list=byId('skill-list'),present=new Set();let index=0;
  for(const skill of message.catalogue.skills){present.add(skill.id);let row=skillRows.get(skill.id);if(!row){const element=node('div',undefined,'skill-row'),text=node('div'),name=node('strong'),description=node('div',undefined,'hint'),policy=node('div',undefined,'hint'),button=node('button');text.append(name,description,policy);element.append(text,button);row={element,name,description,policy,button};skillRows.set(skill.id,row);button.onclick=()=>{if(button.disabled||!skillSnapshot?.selection)return;const state=skillSnapshot.selection,ids=state.ids.includes(skill.id)?state.ids.filter(id=>id!==skill.id):[...state.ids,skill.id];skillPending=true;skillControls();api.postMessage({type:'skills-change',session:state.session_id,revision:state.revision,ids});};}
    row.name.textContent=skill.name;row.description.textContent=skill.description||skill.path;row.button.hidden=!!message.readOnly;row.policy.textContent=message.readOnly?'Read only':skill.model_invocable?(skill.autoinvoke===false?'Explicit use only':'Model may load this guide'):'User attachment only';row.button.textContent=selected.includes(skill.id)?'Remove':'Attach';row.button.setAttribute('aria-label',(selected.includes(skill.id)?'Remove ':'Attach ')+skill.name);if(list.children[index]!==row.element)list.insertBefore(row.element,list.children[index]||null);index++;
  }
  for(const [id,row] of skillRows)if(!present.has(id)){row.element.remove();skillRows.delete(id);}
  const missing=selected.filter(id=>!present.has(id));byId('skills-status').textContent+=missing.length?' Missing guide: '+missing.join(', ')+'. Clear attachments to recover.':'';
  byId('skills-clear').hidden=!selected.length;byId('skills-clear').disabled=!message.selection?.editable;skillControls();
}
function skillError(text){skillPending=true;byId('skills-status').textContent=text+' Refresh skills before editing.';skillControls();}
byId('skills-refresh').onclick=()=>{skillPending=true;skillControls();api.postMessage({type:'skills-refresh'});};
byId('skills-clear').onclick=()=>{if(!skillSnapshot?.selection?.editable||sessionBusy||activeRun||skillPending)return;skillPending=true;skillControls();const state=skillSnapshot.selection;api.postMessage({type:'skills-change',session:state.session_id,revision:state.revision,ids:[]});};
function markdown(el,text){
  try{
    // Marked treats generic parameters such as <T extends unknown> as HTML.
    // Show raw tags as source and still sanitize all generated Markdown.
    // Preserve literal path components before Markdown consumes the leading
    // backslash as an escape or turns a directory name into emphasis.
    const component=/^__[\p{L}\p{N}_.-]{1,255}__(?=[/\\]|\.[\p{L}\p{N}]|$|\s|[),:;])/u;
    class PathTokenizer extends marked.Tokenizer {
      url(src){
        // GFM includes the closing citation bracket in bare link targets.
        // Return a shorter token so the bracket remains visible as prose.
        const token=super.url(src);
        // GFM mistakes package versions for email addresses. Consume the
        // complete match so the inline lexer cannot link a shorter suffix.
        if(token?.href?.startsWith('mailto:')&&/@v?\d+(?:\.\d+)+(?:-[\w.-]+)?$/i.test(token.raw))
          return {type:'text',raw:token.raw,text:token.raw};
        if(token&&/^https?:\/\//i.test(token.raw)){
          // A bare URL can be enclosed in full-width punctuation with
          // adjacent prose. Preserve balanced brackets inside a URL.
          const pairs={'）':'（','】':'【','》':'《','」':'「','』':'『','］':'［'};
          let close=-1;
          const depth=new Map();
          for(let i=0;i<token.raw.length;i++){
            const ch=token.raw[i],open=pairs[ch];
            if(open){
              if(!depth.get(open)){close=i;break;}
              depth.set(open,depth.get(open)-1);
            }else if('（【《「『［'.includes(ch))depth.set(ch,(depth.get(ch)||0)+1);
          }
          if(close>0)return super.url(token.raw.slice(0,close));
        }
        return token;
      }
      escape(src){
        if(src.startsWith('\\__')){
          const part=component.exec(src.slice(1))?.[0];
          if(part)return {type:'text',raw:'\\'+part,text:'\\'+part};
        }
        return super.escape(src);
      }
      emStrong(src,masked,previous){
        if(src.startsWith('__')){
          const part=component.exec(src)?.[0];
          if(part&&(previous==='/'||previous==='\\'||/^(?:[/\\]|\.[\p{L}\p{N}])/u.test(src.slice(part.length))))
            return {type:'text',raw:part,text:part};
        }
        return super.emStrong(src,masked,previous);
      }
    }
    const renderer=new marked.Renderer();
    renderer.html=({text})=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    el.innerHTML=DOMPurify.sanitize(marked.parse(text||'',{gfm:true,breaks:false,renderer,tokenizer:new PathTokenizer()}),{FORBID_TAGS:['style','iframe','form','input','button'],FORBID_ATTR:['style'],ALLOW_DATA_ATTR:false});
  }catch{
    // Missing webview resources or a parser failure must never hide a turn.
    el.textContent=text||'';
    return;
  }
  for(const table of el.querySelectorAll('table')){const region=node('div',undefined,'markdown-table-scroll');region.setAttribute('role','region');region.setAttribute('aria-label','Response table');region.tabIndex=0;table.before(region);region.append(table);}
  for(const anchor of el.querySelectorAll('a')){anchor.addEventListener('click',event=>{event.preventDefault();api.postMessage({type:'openLink',url:anchor.getAttribute('href')});});}
  for(const block of el.querySelectorAll('pre')){const button=node('button','Copy code','copy-code');button.onclick=()=>requestCopy(button,block.querySelector('code')?.textContent||block.textContent);block.after(button);}
}
// Accumulate stream text immediately, but parse/sanitize each live body once
// per frame. Terminal events flush synchronously; retired nodes never repaint.
const pendingMarkdown=new Map();let markdownFrame;
const requestPaint=callback=>typeof requestAnimationFrame==='function'?requestAnimationFrame(callback):setTimeout(callback,16);
const cancelPaint=id=>typeof cancelAnimationFrame==='function'?cancelAnimationFrame(id):clearTimeout(id);
function cancelEmptyMarkdownFrame(){if(!pendingMarkdown.size&&markdownFrame!==undefined){cancelPaint(markdownFrame);markdownFrame=undefined;}}
function queueMarkdown(el,text){
  pendingMarkdown.set(el,text);if(markdownFrame!==undefined)return;
  markdownFrame=requestPaint(()=>{
    markdownFrame=undefined;const scroll=byId('scroll'),follow=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<80;
    const updates=[...pendingMarkdown];pendingMarkdown.clear();let painted=false;
    for(const [body,value]of updates)if(body.isConnected){markdown(body,value);painted=true;}
    if(painted&&follow&&!refreshPendingApprovals())scroll.scrollTop=scroll.scrollHeight;
  });
}
function flushMarkdown(el){if(!pendingMarkdown.has(el))return;const text=pendingMarkdown.get(el);pendingMarkdown.delete(el);if(el.isConnected)markdown(el,text);cancelEmptyMarkdownFrame();}
function discardMarkdown(container){for(const body of pendingMarkdown.keys())if(container.contains(body))pendingMarkdown.delete(body);cancelEmptyMarkdownFrame();}
const count=value=>Number.isSafeInteger(value)&&value>=0?value.toLocaleString():'—';
const providerWireLabels={'chat-completions':'Chat Completions',responses:'Responses','anthropic-messages':'Messages','gemini-generate-content':'GenerateContent'};
const providerWireLabel=value=>typeof value==='string'&&Object.hasOwn(providerWireLabels,value)?providerWireLabels[value]:undefined;
const providerLabel=(value,profileId)=>value==='cantorserve'?'CantorServe':value==='openai-compatible'?(profileId?.toLowerCase()==='cantorserve'?'CantorServe':'Custom server'):value==='openai'?'OpenAI':value==='anthropic'?'Claude':value==='gemini'?'Gemini':value==='deepseek'?'DeepSeek':value==='openrouter'?'OpenRouter':value;
function profileBadge(value){
  const fields=['profile_id','profile_revision','route_id','provider','wire','model_id'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==fields.length||fields.some(field=>!Object.hasOwn(value,field))||!Number.isSafeInteger(value.profile_revision)||value.profile_revision<1)return;
  for(const field of ['profile_id','route_id','provider','model_id'])if(typeof value[field]!=='string'||!value[field]||value[field].length>256||value[field].startsWith('sk-')||!/^[A-Za-z0-9_.:/-]+$/.test(value[field]))return;
  const wire=providerWireLabel(value.wire);if(!wire)return;
  const badge=node('span',providerLabel(value.provider,value.profile_id)+' · '+wire,'provider-context');badge.title='Provider profile: '+value.profile_id+'\nProfile version: '+value.profile_revision+'\nRoute: '+value.route_id+'\nModel: '+value.model_id;return badge;
}
const escapeUnit=c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0');
const hiddenControls=/[\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const guidanceLiteral=value=>value.replace(/[\u0000-\u001f]/g,escapeUnit).replace(hiddenControls,escapeUnit);
// Escape after serialization so literal backslashes remain distinguishable
// and copying the JSON back into a parser recovers the original strings.
const reviewJson=value=>JSON.stringify(value,null,2).replace(hiddenControls,escapeUnit);
function renderRunContext(run){
  const area=byId('run-context');area.replaceChildren();area.hidden=true;
  const badge=profileBadge(run?.provider_context);if(!badge)return;
  area.append(node('span','Admitted profile:'),badge,node('span',run.provider_context.model_id));area.hidden=false;
}
function metricIcon(kind){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  for(const [key,value]of Object.entries({viewBox:'0 0 24 24',width:'11',height:'11',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
  path.setAttribute('d',({input:'M12 3v15m-5-5 5 5 5-5M4 21h16',output:'M12 18V3m-5 5 5-5 5 5M4 21h16',total:'M18 4H6l7 8-7 8h12','cache-write':'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0Zm0 0c0 4 16 4 16 0M15 12v6m-3-3h6',cache:'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0Zm0 0c0 4 16 4 16 0M4 12c0 4 16 4 16 0',reason:'M8 4h8v16H8ZM4 8h4m8 0h4M4 16h4m8 0h4M10 1v3m4-3v3m-4 16v3m4-3v3'})[kind]);svg.append(path);return svg;
}
function metrics(el,data={}){
  const usage=data.usage||{},uncached=usage.input_tokens_scope==='uncached',compact=el.classList.contains('response-metrics');el.replaceChildren();
  const add=(kind,label,value,description)=>{const item=node('span',undefined,compact?'response-metric':''),iconOnly=compact&&['input','output','total','cache','cache-write','reason'].includes(kind);if(iconOnly){item.append(node('span',label+(label?' ':''),'metric-label'),document.createTextNode(value));}else item.textContent=label+(label?' ':'')+value;if(compact){item.dataset.metric=kind;if(iconOnly)item.prepend(metricIcon(kind));item.title=description+': '+value;item.setAttribute('aria-label',item.title);}el.append(item);};
  add('input',compact?(uncached?'In*':'In'):(uncached?'Input (uncached)':'Input'),count(usage.prompt_tokens??usage.promptTokenCount),uncached?'Uncached input tokens; cache writes and reads excluded':'Input tokens');
  add('output',compact?'Out':'Output',count(usage.completion_tokens??usage.candidatesTokenCount),'Output tokens');add('total',compact?'Tok':'Total',count(usage.total_tokens??usage.totalTokenCount),'Total tokens');
  if(Number.isSafeInteger(usage.cache_creation_input_tokens)&&usage.cache_creation_input_tokens>=0)add('cache-write',compact?'CW':'Cache write',count(usage.cache_creation_input_tokens),'Cache write input tokens');
  const cached=usage.prompt_tokens_details?.cached_tokens??usage.input_tokens_details?.cached_tokens??usage.cached_tokens??usage.prompt_cache_hit_tokens??usage.cachedContentTokenCount;
  if(Number.isSafeInteger(cached)&&cached>=0)add('cache',compact?'Cache':'Cached',count(cached),'Cached input tokens');
  else if(data.provider_context?.provider==='cantorserve')add('cache','Cache','—','CantorServe did not report cached input tokens');
  const reasoning=usage.completion_tokens_details?.reasoning_tokens??usage.thoughtsTokenCount;
  if(Number.isSafeInteger(reasoning)&&reasoning>=0)add('reason',compact?'Reason':'Reasoning',count(reasoning),'Reasoning tokens');
  if(data.model)add('model','',data.model,'Model');
  const profile=profileBadge(data.provider_context);if(profile){if(compact){const full=profile.textContent,short={'chat-completions':'Chat',responses:'Resp','anthropic-messages':'Msgs','gemini-generate-content':'GC'}[data.provider_context.wire];profile.textContent=providerLabel(data.provider_context.provider,data.provider_context.profile_id)+' · '+short;profile.classList.add('response-metric');profile.title=full+'\n'+profile.title;profile.setAttribute('aria-label',full);}el.append(profile);}
  if(Number.isFinite(data.first_token_ms)&&data.first_token_ms>=0)add('ttft',compact?'TTFT':'First token',(data.first_token_ms/1000).toFixed(2)+'s','Time to first token');
  if(Number.isFinite(data.elapsed_ms)&&data.elapsed_ms>=0)add('time',compact?'Time':'',(data.elapsed_ms/1000).toFixed(2)+'s','Total response time');
  el.title='Provider-reported tokens and backend-measured timings. A dash means unavailable; token counts are never estimated.'+(uncached?' Input (uncached) excludes cache writes and reads.':'');
}

function repeatsProgram(plan){
  const name=plan.executable.split(/[\\/]/).pop(),first=plan.arguments[0];
  return !!name&&(first===plan.executable||first===name||first==='./'+name||first==='.\\'+name);
}
function ctestNotice(plan){
  if(!/^ctest(?:\.exe)?$/i.test(plan.executable.split(/[\\/]/).pop()))return;
  const argv=plan.arguments;
  if(argv.includes('--rerun-failed'))return 'CTest will use its saved failure list and ignore other test selection options.';
  for(let i=0;i<argv.length;i++){
    const flag=argv[i];
    let selector;
    if(flag==='-R'||flag==='--tests-regex')selector=argv[i+1];
    else if(flag.startsWith('-R=')||flag.startsWith('--tests-regex='))selector=flag.slice(flag.indexOf('=')+1);
    else continue;
    // Recognize only simple anchored names. Never evaluate the supplied pattern.
    if(!/^\^(?:[a-zA-Z0-9_-]+|\([a-zA-Z0-9_-]+(?:\|[a-zA-Z0-9_-]+)*\))\$$/.test(selector||''))
      return 'CTest uses a regular expression. This selector may include extra tests. Check the intended names and scope.';
  }
}
function processReviewLimit(plan){
  if(plan.background===true&&plan.persistent===true&&plan.profile_id==='development-server')return 28800000;
  if(plan.profile_id==='workspace-command'&&plan.background===false&&plan.persistent===false&&
     plan.executable.startsWith('/')&&plan.executable_id.startsWith('posix-local-executable-v1:')){
    const program=plan.executable.split('/').pop();
    if(['make','gmake','ninja'].includes(program)||(program==='cmake'&&plan.arguments[0]==='--build'))return 1200000;
  }
  return 600000;
}
function processProposal(section,item){
  let plan;try{plan=JSON.parse(item.arguments_json);}catch{}
  if(!plan||typeof plan.profile_id!=='string'||!Number.isSafeInteger(plan.profile_revision)||plan.profile_revision<1||typeof plan.executable!=='string'||typeof plan.executable_id!=='string'||!plan.executable_id||plan.executable_id.length>512||plan.executable_id.includes('\0')||!Array.isArray(plan.arguments)||plan.arguments.length>64||plan.arguments.some(arg=>typeof arg!=='string')||typeof plan.workdir!=='string'||typeof plan.directory_id!=='string'||!plan.directory_id||!Number.isSafeInteger(plan.timeout_ms)||plan.timeout_ms<1||plan.timeout_ms>processReviewLimit(plan)||!Number.isSafeInteger(plan.output_limit)||plan.output_limit<1||plan.output_limit>4194304){
    section.append(node('p','Command details are unavailable. Refresh from the backend before allowing this operation.','inspection-note'));return false;
  }
  if(!plan.profile_id||!plan.workdir||!plan.executable||
     [plan.profile_id,plan.workdir,plan.executable,...plan.arguments].some(arg=>arg.includes('\0'))){
    section.append(node('p','Invalid command details. Refresh from the backend before allowing this operation.','inspection-note'));return false;
  }
  const view=node('div',undefined,'process-proposal');
  view.append(node('strong','Profile '+guidanceLiteral(plan.profile_id)+' · revision '+plan.profile_revision),node('p','Directory: '+guidanceLiteral(plan.workdir)),node('div','Executable and literal argument vector'),node('pre',reviewJson([plan.executable,...plan.arguments]),'process-argv'));
  const scope=ctestNotice(plan);
  if(scope)view.append(node('p',scope,'warning'));
  if(plan.profile_id==='workspace-command'&&Array.isArray(plan.environment)){
    const library=plan.environment.find(item=>item?.name==='XLANG3_PYTHON_LIB');
    if(typeof library?.value==='string')
      view.append(node('div','xlang3 standard library'),node('pre','XLANG3_PYTHON_LIB='+guidanceLiteral(library.value),'process-argv'));
  }
  if(repeatsProgram(plan))
    view.append(node('p','First argument repeats the program name.'+
      (item.state==='awaiting_approval'?' Check that this is intentional before approval.':''),'warning'));
  if(plan.profile_id==='workspace-command'||plan.profile_id==='development-server'){
    view.append(node('p','This command runs as your local user and can access files outside this workspace.'+
      (item.state==='awaiting_approval'?' Review all arguments and scripts before allowing it.':''),'inspection-note'));
    if(plan.background&&plan.persistent){
      const help=item.state==='executing'||item.state==='awaiting_approval'
        ?' · Can continue after this turn. Use /server status, restart or stop followed by the port in this chat.':'';
      view.append(node('p','Background server · '+plan.server_action+' · requested address '+plan.server_url+help));
    }
  }
  if(plan.server_port)view.append(node('p','Check this page with an HTTP GET when monitoring the command · '+plan.server_url));
  const binding=node('details');binding.append(node('summary','Executable binding'),node('pre',plan.executable_id));view.append(binding);
  const badges=node('div',undefined,'metrics');badges.append(node('span','Timeout '+(plan.timeout_ms/1000).toLocaleString()+'s'),node('span','Output limit '+count(plan.output_limit)+' bytes'));view.append(badges);
  section.append(view);return true;
}
function xlangProposal(section,item){
  try{
    const plan=JSON.parse(item.arguments_json);
    const validName=value=>typeof value==='string'&&/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value);
    if(typeof plan.alias!=='string'||!/^[a-zA-Z0-9_.-]{1,128}$/.test(plan.alias)||
       !plan.arguments||typeof plan.arguments!=='object'||Array.isArray(plan.arguments))throw Error();
    // Older Windows journals include only the trusted alias and arguments.
    const legacy=Object.keys(plan).length===2;
    if(!legacy){
      if(plan.execution!=='worker'||typeof plan.module!=='string'||!plan.module.split('.').every(validName)||
         !validName(plan.function)||typeof plan.code_root!=='string'||!plan.code_root.startsWith('/')||
         typeof plan.source_sha256!=='string'||!(/^[0-9a-f]{64}$/).test(plan.source_sha256))throw Error();
      section.append(node('strong',plan.module+'.'+plan.function),node('pre',guidanceLiteral(plan.code_root)),
        node('p','Source SHA-256 '+plan.source_sha256));
    }
    section.append(node('p','Tool '+plan.alias),node('pre',JSON.stringify(plan.arguments,null,2).replace(hiddenControls,escapeUnit)));
    if(item.state==='awaiting_approval')section.append(node('p','This code runs with your account permissions and can change files outside the workspace.'));
    if(item.state==='uncertain')section.append(node('p','The tool may have run. Check its effects before taking further action.'));
    return true;
  }catch{
    section.append(node('p','Cannot verify the xlang3 tool details. Allow is unavailable.'));
    return false;
  }
}
function mcpProposal(section,item){
  const pending=item.state==='awaiting_approval';
  const identifier=value=>typeof value==='string'&&value.trim()&&!/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(value);
  let desktop=false;
  try{
    const plan=JSON.parse(item.arguments_json);
    const kind=plan.kind===undefined?'tool':plan.kind;
    const name=kind==='tool'?plan.peer_tool:plan.peer_name;
    desktop=plan.server_config_id==='xmind-desktop';
    if(!['tool','resource','prompt'].includes(kind)||!identifier(name)||!identifier(plan.server_config_id)||
       !Number.isSafeInteger(plan.config_revision)||plan.config_revision<1||
       (kind==='tool'?plan.peer_name!==undefined:plan.peer_tool!==undefined)||
       (kind==='resource'?!identifier(plan.resource_uri):plan.resource_uri!==undefined))throw new Error();
    section.append(node('p','External '+kind+': '+plan.server_config_id+' / '+name+' · configuration '+plan.config_revision));
    if(pending)section.append(node('p','The external server can perform effects beyond this workspace. Its read-only hints do not grant permission.'));
    if(typeof plan.arguments_json!=='string')throw new Error();
    const args=JSON.parse(plan.arguments_json);
    if(!args||Array.isArray(args)||typeof args!=='object')throw new Error();
    if(desktop){
      const status=args.action==='status'&&Object.keys(args).length===1;
      const inspect=args.action==='inspect'&&Object.keys(args).length===2&&
        typeof args.document==='string'&&/^(?!\.)[a-zA-Z0-9 _.-]{1,116}\.txt$/.test(args.document);
      if(plan.peer_tool!=='desktop_use'||(!status&&!inspect))throw new Error();
      section.append(node('strong',status?'Check desktop accessibility':'Inspect focused document · '+args.document));
      if(item.state==='awaiting_approval')
        section.append(node('p',status?'Reports permission and binding status only. No permission prompt or desktop input.':
          'Checks whether the selected document is focused and empty. No document text is returned.'));
      if(item.state==='succeeded')
        section.append(node('p',desktopResult(item,plan,args)||'Desktop result unavailable.'));
    }else{
      const check=plan.server_config_id==='xmind-browser'&&plan.peer_tool==='browser_check';
      if(check||plan.peer_tool==='browser_use'){
        const target=check?args.url:args.action;
        if(!identifier(target))throw new Error();
        section.append(node('strong',check?'Check page in isolated Edge':'Browser action · '+target));
        if(pending&&!check&&target==='snapshot'&&args.cite===true)
          section.append(node('p','This snapshot can share the page URL, including its path, with the model and save it in history. Deny if the path is private.'));
      }
      if(pending){
        if(kind==='resource')section.append(node('strong','Resource URI'),node('pre',plan.resource_uri));
        // Keep the approved JSON literal. Re-serializing can round large numeric identifiers.
        const literal=plan.arguments_json.replace(/[\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
        section.append(node('strong','Arguments'),node('pre',literal));
      }
    }
    return true;
  }catch{
    section.append(node('p',desktop?'Desktop check unavailable. Inspect the proposed tool and arguments.':
      'Cannot display the tool request. You can deny it or inspect the recorded operation.','inspection-note'));
    return false;
  }
}
// Use only the recorded response to this exact request. Never render arbitrary
// peer content as a desktop permission or a trusted window observation.
function desktopResult(item,plan,args){
  const receipt=JSON.parse(item.result_json),reply=JSON.parse(receipt.response_json);
  if(receipt.operation_id!==item.id||receipt.server_config_id!==plan.server_config_id||
     !Number.isSafeInteger(plan.config_revision)||receipt.config_revision!==plan.config_revision||
     receipt.acknowledged_by_peer!==true||typeof receipt.request_id!=='string'||!receipt.request_id||
     reply.id!==receipt.request_id||reply.jsonrpc!=='2.0'||Object.hasOwn(reply,'error')||
     reply.result?.isError!==false||!Array.isArray(reply.result.content)||reply.result.content.length!==1||
     reply.result.content[0]?.type!=='text')return;
  const value=JSON.parse(reply.result.content[0].text);
  const fields=Object.keys(value).length;
  if(args.action==='status'){
    if(fields!==3||typeof value.accessibility!=='boolean'||typeof value.bound!=='boolean'||value.input_enabled!==false)return;
    return [value.accessibility?'Accessibility available':'Accessibility unavailable',
      value.bound?'Document bound':'No document bound','Typing disabled'].join(' · ');
  }
  if(fields===2&&value.available===false){
    if(value.reason==='accessibility_denied')return 'Accessibility unavailable';
    if(value.reason==='session_unavailable')return 'Desktop session locked or unavailable';
    if(value.reason==='target_unavailable')return 'Focused document unavailable';
  }
  if(fields===3&&['TextEdit','Mousepad'].includes(value.application)&&value.document===args.document&&typeof value.empty==='boolean')
    return value.empty?'Focused document is empty':'Document or saved file contains text';
}
function processOutcome(value){
  if(!value||typeof value!=='object'||typeof value.operation_id!=='string'||typeof value.profile_id!=='string'||!['exited','cancelled','timed_out'].includes(value.termination)||!Number.isSafeInteger(value.exit_code)||value.exit_code<0||value.exit_code>0xffffffff||!Number.isSafeInteger(value.pid)||value.pid<1||!Number.isFinite(value.elapsed_ms)||value.elapsed_ms<0||typeof value.truncated!=='boolean'||value.process_tree_retired!==true||value.independently_verified!==false)return;
  for(const key of ['stdout','stderr']){
    const channel=value[key];
    if(!channel||!['utf-8','hex'].includes(channel.encoding)||typeof channel.data!=='string'||channel.data.length>524288||(channel.encoding==='hex'&&(!/^(?:[0-9a-fA-F]{2})*$/.test(channel.data)))||!Number.isSafeInteger(channel.byte_count)||!Number.isSafeInteger(channel.retained_bytes)||channel.retained_bytes<0||channel.byte_count<channel.retained_bytes)return;
    if(channel.retained_bytes!==(channel.encoding==='hex'?channel.data.length/2:new TextEncoder().encode(channel.data).length))return;
  }
  if(value.output_artifact!==undefined){const artifact=value.output_artifact;if(!artifact||artifact.operation_id!==value.operation_id||!Number.isSafeInteger(artifact.stdout_bytes)||!Number.isSafeInteger(artifact.stderr_bytes)||artifact.stdout_bytes<0||artifact.stderr_bytes<0||artifact.stdout_bytes+artifact.stderr_bytes>64*1024*1024||!['complete','incomplete'].includes(artifact.state)||artifact.stdout_bytes!==value.stdout.byte_count||artifact.stderr_bytes!==value.stderr.byte_count)return;}
  return value;
}
function processArtifactWidget(section,result,channel,retained){
  const artifact=result.output_artifact,bytes=artifact?.[channel+'_bytes'];if(artifact?.state!=='complete'||!Number.isSafeInteger(bytes)||bytes<=retained)return;
  const key=result.operation_id+':'+channel,box=node('div',undefined,'process-artifact'),status=node('p',count(bytes)+' complete bytes · load a page to inspect the saved output.','inspection-note'),pre=node('pre',''),controls=node('div',undefined,'process-artifact-controls');
  const previous=node('button','Previous page'),next=node('button','Load full '+channel),nextPage=node('button','Next page');previous.disabled=true;nextPage.hidden=true;
  const request=after=>{if(box.dataset.busy==='true')return;box.dataset.busy='true';box.dataset.requested=String(after);status.textContent='Loading saved '+channel+' output…';api.postMessage({type:'process-output',id:result.operation_id,channel,after});};
  next.onclick=()=>request(0);previous.onclick=()=>request(Math.max(0,Number(box.dataset.offset||0)-65536));nextPage.onclick=()=>request(Number(box.dataset.next||0));
  controls.append(previous,next,nextPage);box.append(status,pre,controls);section.append(box);processArtifactWidgets.set(key,{box,status,pre,previous,next,nextPage,total:bytes,request});
}
// Read the final page on demand. Never include output in copied reports.
function savedEnding(row,id,runId,channel,total){
  const box=node('div',undefined,'saved-ending'),button=node('button','Read saved '+channel+' ending');
  const status=node('p','','inspection-note'),output=node('pre','');
  button.type='button';status.setAttribute('role','status');output.hidden=true;
  const selected=()=>button.isConnected&&failedRun===runId&&byId('runs').value===runId;
  button.onclick=()=>{
    const current=operationRows.get(id),widget=processArtifactWidgets.get(id+':'+channel);
    if(!selected()||current?.runId!==runId||!widget||widget.total!==total||!current.section.contains(widget.box))return;
    if(!output.hidden){
      output.hidden=true;output.textContent='';status.textContent='';
      button.textContent='Read saved '+channel+' ending';return;
    }
    if(widget.box.dataset.busy==='true'){status.textContent='Output is loading. Try again shortly.';return;}
    button.disabled=true;status.textContent='Reading saved output…';
    const previousStatus=widget.status.textContent;
    widget.ending={runId,finish:(text,encoding)=>{
      delete widget.ending;
      widget.box.dataset.busy='false';widget.box.dataset.requested=widget.box.dataset.offset||'0';
      widget.status.textContent=previousStatus;
      if(!selected())return;
      button.disabled=false;
      if(text===undefined){status.textContent='Could not read the saved ending. Try again.';return;}
      status.textContent='Saved '+channel+' · '+encoding+' · final '+count(Math.min(text.length,8192))+' characters';
      output.textContent=text.slice(-8192);output.hidden=false;output.tabIndex=0;
      output.scrollTop=output.scrollHeight;
      button.textContent='Hide saved '+channel+' ending';
    }};
    widget.request(Math.max(0,total-65536));
  };
  box.append(button,status,output);row.append(box);
}
function processArtifactPage(message){
  const widget=processArtifactWidgets.get(message?.id+':'+message?.channel),page=message?.page;
  if(widget?.ending&&(page?.run_id!==widget.ending.runId||page.next_offset!==widget.total)){
    widget.ending.finish();return;
  }
  if(!widget||!page||page.operation_id!==message.id||page.channel!==message.channel||page.encoding!=='hex'||page.complete!==true||page.state!=='complete'||!Number.isSafeInteger(page.offset)||page.offset<0||!Number.isSafeInteger(page.total_bytes)||page.total_bytes!==widget.total||!Number.isSafeInteger(page.next_offset)||typeof page.data!=='string'||!/^(?:[0-9a-f]{2})*$/.test(page.data)||page.data.length/2>65536||page.next_offset!==page.offset+page.data.length/2||page.next_offset>page.total_bytes||page.offset!==Number(widget.box.dataset.requested||0)){
    widget?.ending?.finish();return;
  }
  const bytes=Uint8Array.from(page.data.match(/../g)||[],part=>parseInt(part,16));let visible=page.data,encoding='hex';
  try{visible=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));encoding='UTF-8; controls escaped';}catch{}
  if(widget.ending){widget.ending.finish(visible,encoding);return;}
  widget.box.dataset.busy='false';widget.box.dataset.offset=String(page.offset);widget.box.dataset.next=String(page.next_offset);widget.box.dataset.requested=String(page.offset);widget.status.textContent='Bytes '+count(page.offset)+'–'+count(page.next_offset)+' of '+count(page.total_bytes)+' · '+encoding;widget.pre.textContent=visible;widget.next.textContent='Reload first '+message.channel;widget.nextPage.hidden=page.next_offset>=page.total_bytes;widget.previous.disabled=page.offset===0;
}
function processArtifactError(message){const widget=processArtifactWidgets.get(message?.id+':'+message?.channel);if(!widget)return;if(widget.ending){widget.ending.finish();return;}widget.box.dataset.busy='false';widget.status.textContent='Could not load saved output: '+(typeof message.text==='string'?message.text:'backend request failed');}
function completeTestOutput(item,result){
  if(result.truncated===false)return true;
  const source=item.test_output,artifact=result.output_artifact;
  return result.truncated===true&&item.state==='succeeded'&&!!item.run_id&&source?.run_id===item.run_id&&
    source.operation_id===item.id&&artifact?.operation_id===item.id&&artifact.state==='complete'&&
    Number.isSafeInteger(source.stdout_bytes)&&source.stdout_bytes>0&&source.stdout_bytes<=262144&&
    source.stdout_bytes===artifact.stdout_bytes&&source.stdout_bytes===result.stdout?.byte_count;
}
function reportedTestLabel(value){
  const {runner,total,passed,failed,skipped,todo,cancelled=0}=value??{};
  if(!['Vitest','TAP','Node','CTest','Rust'].includes(runner)||![total,passed,failed,skipped,todo,cancelled].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999)||
     total!==passed+failed+skipped+todo+cancelled)return '';
  if(total===0)return runner+' reported 0 tests · No tests ran';
  return runner+' reported '+total+(total===1?' test':' tests')+' · '+passed+' passed · '+failed+' failed'+
    (cancelled?' · '+cancelled+' cancelled':'')+(skipped?' · '+skipped+' skipped':'')+(todo?' · '+todo+' todo':'')+
    (!passed&&!failed&&!cancelled?' · No pass or fail result':'');
}
function terminationSignal(result){
  const signal=result.termination_signal;
  return result.termination==='exited'&&Number.isInteger(signal)&&signal>0&&signal<128&&
    result.exit_code===128+signal?signal:0;
}
function commandBytePreview(detail,key,channel,preview){
  if(channel.encoding!=='hex'||!channel.data||typeof TextDecoder!=='function'||
     channel.data.length!==channel.retained_bytes*2||channel.retained_bytes>65536||
     !/^[0-9a-f]+$/i.test(channel.data))return;
  const select=node('select'),label=node('label','View '+key+' as ','inspection-note');
  select.setAttribute('aria-label','View '+key+' as');
  const choices=new Map([['hex','Hex (original)'],['gb18030','GB18030 / GBK'],['big5','Big5'],
    ['shift_jis','Shift JIS'],['euc-kr','EUC-KR'],['windows-1252','Windows-1252'],
    ['utf-16le','UTF-16 LE'],['utf-16be','UTF-16 BE']]);
  for(const [id,name] of choices){
    const option=node('option',name);option.value=id;select.append(option);
  }
  const note=node('p','','inspection-note');note.hidden=true;
  label.append(select);detail.insertBefore(label,preview);detail.append(note);
  select.addEventListener('change',()=>{
    preview.textContent=channel.data;note.hidden=true;
    if(select.value==='hex'||!choices.has(select.value))return;
    note.hidden=false;
    try{
      const bytes=Uint8Array.from(channel.data.match(/../g),pair=>parseInt(pair,16));
      const text=new TextDecoder(select.value,{fatal:true,ignoreBOM:true}).decode(bytes);
      preview.textContent=text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,
        c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
      note.textContent='Preview only. Encoding is unverified. The original bytes are unchanged.';
    }catch{
      note.textContent='Cannot decode these bytes with the selected encoding. Showing original hex.';
    }
  });
}
function renderProcessOutcome(section,result,reportedTests){
  const view=node('div',undefined,'process-result'),labels={exited:'Exited',cancelled:'Cancelled',timed_out:'Timed out'};
  const signal=terminationSignal(result);
  view.append(node('strong',signal?'Signal '+signal+' · status '+result.exit_code:labels[result.termination]+' · exit '+result.exit_code,result.termination==='exited'&&result.exit_code===0?'':'process-interrupted'));
  const badges=node('div',undefined,'metrics');badges.append(node('span','Profile '+result.profile_id),node('span','PID '+result.pid),node('span',(result.elapsed_ms/1000).toFixed(2)+'s'));view.append(badges);
  const tests=result.termination==='exited'&&reportedTestLabel(reportedTests);
  if(tests)view.append(node('p',tests,'reported-tests'));
  for(const key of ['stdout','stderr']){
    const channel=result[key],detail=node('details',undefined,'process-output');
    detail.open=channel.data.length>0;
    detail.append(node('summary',key+' · '+count(channel.byte_count)+' bytes · '+count(channel.retained_bytes)+' retained'+(channel.encoding==='hex'?' · hex':'')));
    // Controls are visible escapes; markup and terminal escapes never execute.
    const visible=channel.encoding==='hex'?channel.data:channel.data.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    const preview=node('pre',visible,'process-'+key);
    detail.append(preview);commandBytePreview(detail,key,channel,preview);
    view.append(detail);processArtifactWidget(view,result,key,channel.retained_bytes);
    if(channel.encoding==='utf-8'&&visible!==channel.data)detail.append(node('p','Control bytes are shown as Unicode escapes.','inspection-note'));
  }
  if(result.truncated)view.append(node('p','Output exceeded the retained capture limit. Byte counts include drained output.','inspection-note'));
  view.append(node('p','Exit status and output are observed process results. File or remote effects have not been independently verified.','inspection-note'));
  section.append(view);
}
function resetProcessStreams(){processStreams.clear();processArtifactWidgets.clear();byId('process-streams').replaceChildren();}
function processProgress(value){
  const state=processStreams.get(value?.operation_id);
  if(!state||state.profile!==value.profile_id||state.stdout.incomplete||state.stderr.incomplete)return;
  const observed=value.output_bytes,preview=(state.stdout.hex.length+state.stderr.hex.length)/2;
  if(!Number.isSafeInteger(observed)||observed<=preview||observed<=(state.observed||0))return;
  state.observed=observed;
  state.card.dataset.outputBytes=String(observed);
  if(!state.note){state.note=node('p','','inspection-note');state.card.append(state.note);}
  state.note.textContent=count(observed)+' bytes observed · Preview shows the beginning of output. See the recorded command for more.';
}
function processOutput(value){
  if(!value||typeof value.operation_id!=='string'||!value.operation_id||value.operation_id.length>256||typeof value.profile_id!=='string'||!value.profile_id||value.profile_id.length>64||!['stdout','stderr'].includes(value.channel)||value.encoding!=='hex'||!Number.isSafeInteger(value.offset)||value.offset<0||!Number.isSafeInteger(value.retained_bytes)||value.retained_bytes<1||value.retained_bytes>4096||typeof value.data!=='string'||value.data.length!==value.retained_bytes*2||!/^[0-9a-f]+$/.test(value.data)||value.offset+value.retained_bytes>65536)return;
  let state=processStreams.get(value.operation_id);
  if(!state){
    if(processStreams.size>=64){if(!byId('process-stream-limit')){const note=node('p','Additional command output remains in the selected run activity and recorded command results.','inspection-note');note.id='process-stream-limit';byId('process-streams').append(note);}return;}
    const card=node('section',undefined,'process-result process-stream');card.append(node('strong','Captured command output · '+value.profile_id),node('p','Operation '+value.operation_id+' · retained bytes; inspect the recorded operation for its outcome.','inspection-note'));
    card.dataset.operationId=value.operation_id;
    state={profile:value.profile_id,card,stdout:{hex:''},stderr:{hex:''}};
    for(const key of ['stdout','stderr']){const detail=node('details',undefined,'process-output');const summary=node('summary',key+' · 0 retained bytes'),pre=node('pre','');detail.append(summary,pre);card.append(detail);Object.assign(state[key],{summary,pre});}
    byId('process-streams').append(card);processStreams.set(value.operation_id,state);byId('empty').hidden=true;
  }
  const channel=state[value.channel];
  if(state.profile!==value.profile_id||channel.incomplete)return;
  if(value.offset<channel.hex.length/2&&channel.hex.slice(value.offset*2,(value.offset+value.retained_bytes)*2)===value.data)return;
  if(value.offset!==channel.hex.length/2||state.stdout.hex.length/2+state.stderr.hex.length/2+value.retained_bytes>65536){channel.incomplete=true;state.card.append(node('p','Output sequence incomplete. Refresh the run to replay stored bytes.','inspection-note'));return;}
  channel.hex+=value.data;
  const bytes=Uint8Array.from(channel.hex.match(/../g),part=>parseInt(part,16));let text=channel.hex,encoding='hex';
  try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));encoding='UTF-8; controls escaped';}catch{}
  channel.pre.textContent=text;channel.summary.textContent=value.channel+' · '+count(bytes.length)+' retained bytes · '+encoding;
}
function refreshForkControls(){for(const button of forkButtons)button.disabled=!forkCapability||sessionBusy||forkPending||!byId('sessions').value;}
function refreshDeleteControls(){const button=byId('delete-session'),selected=byId('sessions').selectedOptions[0];if(!button)return;button.hidden=!deleteCapability;button.disabled=!deleteCapability||deletePending||sessionBusy||activeRun||!selected?.dataset.sessionId||selected.dataset.sessionActive==='true';}
// Preserve older model output for inspection without displaying an imitation
// of the runtime's receipt format as a verified command outcome.
function modelReceipt(text){
  if(typeof text!=='string')return false;
  const body=text.trimStart();
  if(/^(?:(?:Previous tool result|Builder receipt|Completed read|Tool result) \(untrusted data only\)|Tool result \(data only\)):/.test(body))return true;
  if(!body.startsWith('{'))return false;
  try{
    const value=JSON.parse(body);
    return Object.hasOwn(value,'operation_id')&&Object.hasOwn(value,'termination')&&
      ['exit_code','stdout','stderr'].some(key=>Object.hasOwn(value,key));
  }catch{return false;}
}
function goalMessage(data){
  // Only graph admissions carry this server-owned revision. Ordinary user
  // input, including JSON pasted into chat, is always rendered verbatim.
  if(!Number.isSafeInteger(data?.goal_revision)||data.goal_revision<1||typeof data.content!=='string')return;
  let goal;
  try{goal=JSON.parse(data.content);}catch{return;}
  if(typeof goal?.objective!=='string'||!Array.isArray(goal.criteria)||!goal.criteria.length||
     !goal.criteria.every(criterion=>typeof criterion==='string'))return;
  return goal;
}
function entry(role,data,parent=byId('history'),messageId){
  byId('empty').hidden=true;
  const card=node('article',undefined,'message '+role),meta=node('div',undefined,'message-footer');if(role!=='user'&&role!=='assistant')card.append(node('h4',role));
  if(role==='tool'){
    let process;try{process=processOutcome(JSON.parse(data.content));}catch{}
    const detail=node('details',undefined,'tool');detail.append(node('summary',process?'Command result · '+process.profile_id:'Tool result'));
    if(process){renderProcessOutcome(detail,process);const raw=node('details');raw.append(node('summary','Raw result'),node('pre',data.content));detail.append(raw);}else detail.append(node('pre',data.content||JSON.stringify(data,null,2)));card.append(detail);
  }
  // A prompt can contain paths, shell syntax and indentation that Markdown consumes.
  else if(role==='user'){
    const goal=goalMessage(data);
    if(goal){
      const list=node('ol');
      for(const criterion of goal.criteria)list.append(node('li',criterion,'message-body'));
      card.append(node('strong','Goal · revision '+data.goal_revision),node('div',goal.objective,'message-body'),
        node('div','Acceptance criteria','inspection-note'),list);
    }else card.append(node('div',data.content||'','message-body'));
  }
  else if(role==='assistant'&&data.source==='graph_join'&&Array.isArray(data.nodes)&&typeof data.graph_id==='string'){
    card.append(node('p','Completed graph '+data.graph_id+'.'),node('p','Observed node outputs are below. Provider metrics remain on the agent responses.','inspection-note'));
    const detail=node('details',undefined,'tool');detail.append(node('summary','Observed join outputs · '+data.nodes.length+' nodes'),node('pre',JSON.stringify(data.nodes,null,2)));card.append(detail);
  }
  else {const content=node('div',undefined,'message-body markdown');if(role==='assistant'&&modelReceipt(data.content)){
    const raw=node('details',undefined,'model-receipt');
    raw.append(node('summary','Show original model reply'),node('pre',data.content));
    content.append(node('strong','Unverified model output'),node('p','The model supplied this result. Check Activity for recorded actions.'),raw);
  }else markdown(content,data.content||data.refusal||'');
  card.append(content);if(data.tool_calls?.length){const detail=node('details',undefined,'tool');detail.append(node('summary',data.tool_calls.length+' tool request(s)'),node('pre',JSON.stringify(data.tool_calls,null,2)));card.append(detail);}if(role==='assistant'){const info=node('div',undefined,'metrics response-metrics');metrics(info,data);info.setAttribute('aria-label','Response metrics');info.title+='\n'+[...info.children].map(item=>item.textContent).join(' · ');meta.append(info);}}
  if((role==='user'||role==='assistant')&&typeof messageId==='string'&&/^msg_[1-9][0-9]*$/.test(messageId)){
    const fork=node('button',undefined,'message-fork'),icon=document.createElementNS('http://www.w3.org/2000/svg','svg'),branch=document.createElementNS('http://www.w3.org/2000/svg','path');for(const [key,value]of Object.entries({viewBox:'0 0 24 24',width:'14',height:'14',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(key,value);branch.setAttribute('d','M6 4v16M6 12h5a6 6 0 0 0 6-6V4M3 4h6M3 20h6M14 4h6');icon.append(branch);fork.append(icon,node('span','Fork'));fork.type='button';fork.title='Copy earlier messages, including unloaded history, into a new session. Use /new for an empty conversation.';fork.setAttribute('aria-description',fork.title);fork.setAttribute('aria-label','Fork before this message into a new session');card.classList.add('forkable');fork.disabled=!forkCapability||sessionBusy||forkPending;fork.onclick=()=>{if(fork.disabled)return;forkPending=true;refreshForkControls();api.postMessage({type:'fork-session',id:byId('sessions').value,before:messageId});};forkButtons.add(fork);if(role==='user')card.append(fork);else meta.append(fork);
  }
  if(meta.children.length)card.append(meta);parent.append(card);return card;
}
const olderHistoryButton=node('button','Load older messages','history-older');olderHistoryButton.id='history-older';olderHistoryButton.type='button';olderHistoryButton.hidden=true;olderHistoryButton.onclick=()=>{olderHistoryButton.disabled=true;api.postMessage({type:'history-older'});};byId('history').parentNode.insertBefore(olderHistoryButton,byId('history'));
function denialNotice(previous,item,turn){
  // Only describe the final proposal. Earlier steps may have succeeded.
  if(turn.state!=='cancelled'||item.role!=='tool'||previous?.role!=='assistant'||
     !(previous.seq>turn.first&&previous.seq<turn.last)||previous.data.tool_calls?.length!==1)return;
  const call=previous.data.tool_calls[0];
  if(!call?.id||call.id!==item.data.tool_call_id)return;
  const text=item.data.content;
  if(typeof text!=='string'||text.length>512)return;
  let result;
  try{result=JSON.parse(text);}catch{return;}
  if(result?.error?.code!=='permission_denied'||Object.keys(result).length!==1||
     !['The user denied this operation. It was not executed.',
       'Controller denied this operation; the requested effect was not dispatched'].includes(result.error.message))return;
  return node('p',call.name==='run_command'?'Permission denied. The proposed command did not run.':
    'Permission denied. The proposed operation did not run.','usage-caption turn-denial');
}
function serverReceipt(call,data){
  if(call?.name!=='dev_server'||!call.id||call.id!==data.tool_call_id)return;
  try{
    const request=JSON.parse(call.arguments),result=JSON.parse(data.content);
    if(!['start','restart','status'].includes(request.action)||result.state!=='ready'||
      !Number.isInteger(result.http_status)||result.http_status<200||result.http_status>=300||
      !Number.isInteger(result.port)||result.port<1024||result.port>65535||result.port!==request.port||
      typeof result.url!=='string'||!result.url.startsWith('http://127.0.0.1:'+result.port+'/'))return;
    const url=new URL(result.url);
    if(url.href!==result.url||url.search||url.hash||url.pathname.startsWith('//')||
       !/^[/a-zA-Z0-9._~-]+$/.test(url.pathname))return;
    const row=node('p',undefined,'server-receipt'),link=node('a',result.url);
    link.href=result.url;
    link.onclick=event=>{event.preventDefault();api.postMessage({type:'openLink',url:result.url});};
    const key=draftKey,check=node('button','Draft status check');
    check.type='button';
    check.title='Check the server currently owned by this chat on port '+result.port+'. Review the command before sending.';
    check.onclick=()=>{
      if(!check.isConnected||key!==draftKey||switchingWorkspace()||pendingPrompt)return;
      if(!draftAvailable()){
        byId('status').textContent='Your draft is kept. Finish or clear it before checking the server.';
        return;
      }
      // Use only the validated port. Historical paths must not change the active preview URL.
      const prompt=byId('prompt');
      prompt.value='/server status '+result.port;
      prompt.dispatchEvent(new Event('input',{bubbles:true}));
      commandMenu.close();
      prompt.focus();
      byId('status').textContent='Review the port and send to check the server owned by this chat.';
    };
    row.append(node('span','Earlier server check · HTTP '+result.http_status+' · '),link,document.createTextNode(' '),check);
    return row;
  }catch{return;}
}
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
function measuredSum(list,key){
  const values=list.map(item=>item[key]).filter(validCount);
  const sum=values.reduce((a,b)=>a+b,0);
  return {value:values.length&&validCount(sum)?sum:null,partial:values.length<list.length||list.some(item=>item[key+"_partial"]===true)};
}
function duration(ms){
  if(!validCount(ms))return '—';
  const seconds=Math.round(ms/10)/100;
  if(seconds<60)return seconds.toFixed(2)+'s';
  const ticks=Math.round(ms/100);return Math.floor(ticks/600)+"m "+((ticks%600)/10).toFixed(1)+"s";
}
function measuredText(sum,format=count){
  return (sum.partial&&validCount(sum.value)?'≥':'')+format(sum.value);
}
function usageTotals(requests){
  const totals={};
  for(const key of ['input','output','total','cache','ms'])totals[key]=measuredSum(requests,key);
  const paired=requests.filter(r=>!r.input_partial&&validCount(r.cache)&&validCount(r.input)&&r.cache<=r.input);
  const denominator=measuredSum(paired,'input').value;
  const cached=measuredSum(paired,'cache').value;
  totals.rate='—';
  if(denominator&&validCount(cached)){
    const rate=(100*cached/denominator).toFixed(1);
    totals.rate=cached>0&&rate==='0.0'?'<0.1%':cached<denominator&&rate==='100.0'?'>99.9%':rate+'%';
  }
  if(requests.length>1&&totals.cache.partial){
    const zero=requests.filter(r=>r.cache===0).length;
    const positive=requests.filter(r=>validCount(r.cache)&&r.cache>0).length;
    totals.cacheNote='Cache counts · '+count(positive)+' positive · '+count(zero)+' zero · '+
      count(requests.length-zero-positive)+' unavailable';
  }
  totals.coverage=paired.length&&paired.length<requests.length?'Cache rate based on '+paired.length+' of '+requests.length+' requests.':'';
  return totals;
}
function normalizeTurns(records){
  if(!Array.isArray(records))return [];
  return records.filter(t=>t&&validCount(t.first)&&validCount(t.last)&&Array.isArray(t.requests)).map((t,i)=>{
    // A malformed entry is an unknown request, never proof of a local turn.
    const requests=t.requests.map(r=>r&&typeof r==='object'&&!Array.isArray(r)?r:{}).map(r=>({
      ...r,cache:validCount(r.cache)&&(!validCount(r.input)||r.cache<=r.input)?r.cache:null,
      ttft:validCount(r.ttft)&&(!validCount(r.ms)||r.ttft<=r.ms)?r.ttft:null,
      total:validCount(r.total)?r.total:validCount(r.input)&&validCount(r.output)?r.input+r.output:null,
      total_partial:!validCount(r.total)&&r.input_partial===true
    }));
    return {...t,number:i+1,requests,totals:usageTotals(requests),toolSummary:undefined};
  });
}
const requestStates=new Map([['retried','Retried'],['completed','Completed'],['running','Running'],
  ['continued','Continued'],['unconfirmed','Unconfirmed'],['interrupted','Interrupted'],['failed','Failed']]);
const requestFailures=new Map([['provider_incomplete_action','Incomplete reply'],['provider_timeout','Provider timeout'],
  ['provider_transport_error','Provider connection failed'],['provider_http_error','Provider HTTP error'],['provider_protocol_error','Invalid provider response']]);
const streamFailureLabels=new Map([
  ['chat_provider_error_event','Provider error event'],['chat_event_invalid','Invalid stream event'],
  ['chat_stream_error','Provider stream error'],['chat_tool_truncated','Truncated tool call'],
  ['chat_tool_invalid','Invalid tool call'],['chat_action_unavailable','Unavailable action'],
  ['chat_content_missing','Empty model reply'],
  ['chat_review_choice_invalid','Invalid project action'],
  ['chat_proposal_rejected','Rejected proposal'],
  ['chat_action_fields_invalid','Unexpected action fields'],['chat_action_field_ambiguous','Ambiguous action field'],
  ['chat_action_arguments_invalid','Invalid action arguments'],['chat_upstream_protocol_error','Upstream protocol error'],
  ['chat_rate_limit','Rate limit'],['chat_quota_exhausted','Quota exhausted'],
  ['chat_concurrency_limit','Concurrency limit'],['chat_authentication','Authentication failed'],
  ['chat_model_unavailable','Model unavailable'],['chat_context_limit','Context limit']
]);
function requestFailureLabel(request){
  if(request.status==='failed'&&request.failure==='provider_protocol_error')
    return streamFailureLabels.get(request.protocol_error_code)||requestFailures.get(request.failure);
  return requestFailures.get(request.failure);
}
function validRequestLimits(limits){
  if(!limits)return false;
  const {idle_ms,deadline_ms,remaining_ms,run_ms}=limits;
  return [idle_ms,deadline_ms].every(ms=>validCount(ms)&&ms>0&&ms<=900000)&&
    [remaining_ms,run_ms].every(ms=>validCount(ms)&&ms>0&&ms<=3600000)&&
    deadline_ms<=remaining_ms&&remaining_ms<=run_ms&&
    (limits.first_output_ms===undefined||(validCount(limits.first_output_ms)&&limits.first_output_ms>0&&limits.first_output_ms<=deadline_ms));
}
function turnLimited(limits){
  return validRequestLimits(limits)&&limits.deadline_ms===limits.remaining_ms&&limits.remaining_ms<limits.run_ms;
}
// The backend pairs limits with the attempt ID. Only the failed final
// request can explain a turn timeout. Earlier retries have their own clocks.
function turnDeadline(turn){
  const last=turn.requests.at(-1);
  if(turn.state!=='failed'||turn.failure_reason!=='provider_timeout'||last?.status!=='failed')return;
  return requestDeadline(last);
}
function requestDeadline(last){
  const limits=last.limits;
  if(last.failure!=='provider_timeout'||!validRequestLimits(limits))return;
  if(last.timeout_kind==='idle'&&last.idle_ms===limits.idle_ms)
    return {kind:'idle',ms:last.idle_ms,text:'The request reached the network idle limit of '+last.idle_ms/1000+'s.'};
  if(last.timeout_kind!=='deadline')return;
  const ms=last.deadline_ms;
  if(last.received_output===false&&validCount(last.ttft))return;
  // The transport initially uses the shorter deadline for a silent stream.
  // A matching clock alone cannot prove which limit was reached.
  if(limits.first_output_ms&&limits.first_output_ms<limits.deadline_ms){
    if(last.received_output===false&&last.response_format==='stream'&&ms===limits.first_output_ms)
      return {kind:'first',ms,text:'The first output limit of '+ms/1000+'s expired before the '+limits.deadline_ms/1000+'s call limit.'};
    if(last.received_output!==true)return;
  }
  if(ms!==limits.deadline_ms)return;
  if(!turnLimited(limits))return {kind:'call',ms,output:last.received_output,
    text:'The request reached the model call limit of '+ms/1000+'s.'};
  const budget=limits.run_ms%60000===0?limits.run_ms/60000+' min':limits.run_ms/1000+'s';
  const text='The turn reached its '+budget+' limit. The last request started with '+limits.remaining_ms/1000+'s remaining.';
  return {kind:'turn',ms:limits.remaining_ms,text};
}
function matchesTimeout(event,deadline){
  if(String(deadline.ms)!==event.limit)return false;
  if(deadline.kind==='idle')return event.timeout==='idle';
  if(event.timeout!=='deadline')return false;
  if(deadline.kind==='first')return event.silentStream==='true';
  if(deadline.kind==='call')return String(deadline.output)===event.output;
  return deadline.kind==='turn';
}
function requestLimits(limits){
  if(!validRequestLimits(limits))return '';
  const {idle_ms,deadline_ms,remaining_ms,run_ms}=limits;
  return (limits.first_output_ms?' · First output limit '+duration(limits.first_output_ms):'')+
    ' · Idle limit '+duration(idle_ms)+' · Call limit '+duration(deadline_ms)+
    ' · Run limit '+duration(run_ms)+' · Remaining at dispatch '+duration(remaining_ms);
}
function failedHttpRequest(r){
  return r?.status==='failed'&&r.failure==='provider_http_error'&&Number.isInteger(r.http_status)&&r.http_status>=400&&r.http_status<=599;
}
function providerRetryTime(status,code,time){
  if((status!==429&&status!==503)||code==='insufficient_quota'||
     !Number.isSafeInteger(time)||time<=0||time>253402300799999)return '';
  return new Date(Math.ceil(time/1000)*1000).toLocaleString();
}
function providerHttpLabel(status,code){
  return status===429&&code==='insufficient_quota'?'Quota exhausted':
    status===429&&code==='concurrency_limit_exceeded'?'Concurrency limit':
    status===429&&code==='rate_limit_exceeded'?'Rate limited':
    status===503&&code==='service_unavailable'?'Service unavailable':
    status===503&&code==='model_unavailable'?'Model unavailable':
    status===400&&code==='context_length_exceeded'?'Context limit':
    status===401&&code==='invalid_api_key'?'Invalid API key':
    status===404&&code==='model_not_found'?'Model not found':
    status===501&&code==='unsupported_capability'?'Unsupported capability':'';
}
function requestFailureDetails(r){
  if(r.status!=='failed'&&!(r.status==='continued'&&r.failure==='provider_timeout'))return '';
  if(failedHttpRequest(r)){
    const code=providerHttpLabel(r.http_status,r.provider_error_code);
    const retry=providerRetryTime(r.http_status,r.provider_error_code,r.retry_at_ms);
    return ' · HTTP '+r.http_status+(code?' · '+code:'')+(retry?' · Retry after '+retry+' (local time)':'');
  }
  if(r.failure!=='provider_timeout')return '';
  const fields=[];
  if(!requestLimits(r.limits)&&r.timeout_kind==='idle')fields.push('Idle limit'+(validCount(r.idle_ms)&&r.idle_ms?' '+duration(r.idle_ms):''));
  if(!requestLimits(r.limits)&&validCount(r.deadline_ms)&&r.deadline_ms)fields.push('Call limit '+duration(r.deadline_ms));
  if(r.response_format==='json')fields.push('JSON response');
  if(r.phase==='request_send')fields.push('Sending request');
  if(r.phase==='response_headers')fields.push('Waiting for headers');
  if(r.phase==='response_body')fields.push('Reading response');
  if(typeof r.received_output==='boolean')fields.push(r.received_output?'Partial output':'No model output');
  return fields.length?' · '+fields.join(' · '):'';
}
const retryErrors=new Map([
  ['empty','Empty reply'],['output_limit','Output limit reached'],['invalid_action','Invalid action'],
  ['invalid_sequence','Invalid action sequence'],['missing_field','Missing action field'],['missing_plan','Missing required plan'],
  ['invalid_block','Invalid action block'],['invalid_edit','Invalid edit']
]);
const retryReasons=new Map([
  ['command_evidence','Command result needed'],['browser_evidence','Browser result needed'],
  ['read_answer_timeout','No output after file read · Retried with tools disabled'],
  ['context_limit','Context limit reached']
]);
function requestRetryDetails(r){
  if(r.status!=='retried'||r.kind!=='retry')return '';
  if(r.retry_reason==='read_answer_timeout'&&r.received_output===false&&!validCount(r.ttft)&&r.phase==='response_body'){
    const clock=requestDeadline(r);
    const label=clock?.kind==='idle'?'Network idle':clock?.kind==='first'?'First output':clock?.kind==='call'?'Call':'';
    if(label&&(!validCount(r.ms)||r.ms>=clock.ms)){
      const elapsed=validCount(r.ms)?' after '+duration(r.ms):'';
      return ' · '+label+' limit reached'+elapsed+' · '+retryReasons.get(r.retry_reason);
    }
  }
  if(retryReasons.has(r.retry_reason))return ' · '+retryReasons.get(r.retry_reason);
  if(r.retry_reason!=='incomplete_action')return '';
  if(!retryErrors.has(r.action_error))return ' · Incomplete reply';
  const format=['empty','missing_plan'].includes(r.action_error)&&r.retry_format==='json'?' · JSON retry':
    r.retry_format==='stream'?' · Streaming retry':'';
  return ' · '+retryErrors.get(r.action_error)+format;
}
function emptyAttempt(r){
  return r.action_error==='empty'&&(
    (r.status==='retried'&&r.kind==='retry'&&r.retry_reason==='incomplete_action')||
    (r.status==='failed'&&r.failure==='provider_incomplete_action'));
}
const emptyContentLabels=new Map([
  ['empty','empty string'],['missing','no content field'],['null','null content'],['whitespace','whitespace only']
]);
function emptyResponseDetails(r){
  if(!emptyAttempt(r)||!emptyContentLabels.has(r.content_state))return '';
  const source=r.response_format==='stream'?'Stream':r.response_format==='json'?'JSON response':'';
  return source?' · '+source+' returned '+emptyContentLabels.get(r.content_state):'';
}
// Only the matched native stream/document markers establish a stop without
// public text or a tool call. Token usage alone says nothing about the cause.
function emptyTurnDetails(requests){
  const empty=requests.filter(r=>emptyResponseDetails(r));
  if(!empty.length)return '';
  const output=measuredSum(empty,'output');
  const subject=empty.length===1?'1 empty reply':count(empty.length)+' empty replies';
  const tokens=validCount(output.value)?' · '+measuredText(output)+(output.value===1&&!output.partial?' output token':' output tokens')+' included in this turn':'';
  return subject+tokens+'. The provider reported “stop” without usable text or a tool call. '+
    (empty.length===1?'No action ran from this reply.':'No action ran from these replies.');
}
function requestMetadata(r,i,sidebar){
  const model=value=>typeof value==='string'&&/^(?!sk-)[a-zA-Z0-9_.:/-]{1,256}$/.test(value);
  const label=model(r.model)?r.model:model(r.requested_model)?'Requested '+r.requested_model:'Model —';
  const status=requestStates.get(r.status)??(r.kind==='retry'?'Retried':'Status —');
  const failure=r.status==='failed'&&r.failure==='provider_incomplete_action'&&retryErrors.has(r.action_error)
    ?retryErrors.get(r.action_error)
    :(r.status==='failed'||(r.status==='continued'&&r.failure==='provider_timeout'))&&requestFailureLabel(r);
  const text='#'+(i+1)+' · '+status+requestRetryDetails(r)+(failure?' · '+failure:'')+' · '+label+(sidebar?' · TTFT '+duration(r.ttft):'');
  const split=validCount(r.uncached)||validCount(r.cache_write)
    ?' · Uncached '+count(r.uncached)+' · Cache write '+count(r.cache_write)+' · Cache read '+count(r.cache):'';
  return node('div',text+split+emptyResponseDetails(r)+requestLimits(r.limits)+requestFailureDetails(r),'request-meta usage-caption');
}
const turnStopLabels=new Map([
  ['repeated_read','The model read the same unchanged page or sequence of pages four times.'],
  ['repeated_edit_conflict','The same edit failed to match three times.'],
  ['repeated_command','The model kept requesting the same command.'],
  ['requested_source_unavailable','The requested source file could not be read.'],
  ['git_checkout_changed','The Git checkout changed or could not be verified.'],
  ['repository_guidance_changed','The project’s AGENTS.md changed or became unavailable.'],
  ['repository_guidance_unavailable','xMind could not read the project’s AGENTS.md.'],
  ['skill_guidance_changed','An attached guide changed or became unavailable.'],
  ['skill_guidance_unavailable','xMind could not read an attached guide.'],
  ['attachment_required','No file was attached to this turn.'],
  ['file_version_conflict','The file changed or was busy during the edit.'],
  ['command_input_changed','A command input changed or became unavailable.'],
  ['provider_incomplete_action','The model returned an empty or incomplete reply.'],
  ['provider_timeout','The model request timed out.'],
  ['provider_http_error','The provider returned an HTTP error.'],
  ['provider_protocol_error','The provider response could not be processed.'],
  ['provider_failure','The model provider could not complete the request.'],
  ['provider_transport_error','The connection to the model provider failed.'],
  ['model_protocol_error','The model response could not be validated.'],
  ['context_capacity_exceeded','The request exceeded the available model context. Reduce the attached content or start a shorter conversation.'],
  ['context_unavailable','The backend could not prepare the saved conversation context.'],
  ['execution_budget','The turn reached its execution budget.'],
  ['execution_budget_exhausted','The turn reached its execution budget.'],
  ['model_turn_limit','The agent reached its model turn limit.'],
  ['agent_timeout','The agent reached its time limit.'],
  ['xlang_source_changed','The xlang3 source changed or became unavailable. The tool did not run. Review the source and restart the server to load changes.'],
  ['trusted_callable_effect_uncertain','The xlang3 tool may have run. Check the workspace and external effects before reviewing the operation.'],
  ['process_effect_uncertain','The command outcome is unknown. Check for changes and running processes before retrying.'],
  ['process_timeout_uncertain','The command timed out. Its process group stopped, but changes may remain.'],
  ['workspace_effect_uncertain','An earlier operation has an unknown outcome. Check the workspace before continuing.'],
  ['file_effect_uncertain','The file operation has an unknown outcome. Inspect the file before retrying.'],
  ['permission_denied','Permission was denied. Review earlier actions in Activity before deciding whether to request another change.'],
  ['permission_expired','The approval window closed. Review earlier actions, then request a new proposal for any unfinished work.'],
  ['mcp_access_revoked','Server access changed. Check MCP settings before starting a new request.'],
  ['mcp_catalogue_changed','The server or its tools changed. Review MCP settings before trying again.'],
  ['mcp_not_dispatched','The MCP action was not sent. Check the server and its permissions.'],
  ['mcp_effect_uncertain','The MCP tool may have acted. Verify the result before retrying.'],
  ['mcp_transport_error','Communication with the MCP server failed. Check the tool outcome before retrying.'],
  ['mcp_protocol_error','The MCP response could not be validated. Check the tool outcome before retrying.'],
  ['browser_tab_unavailable','No shared browser tab was available.'],
  ['browser_binding_changed','Browser access changed during the turn. Review earlier actions before continuing.'],
  ['browser_results_unavailable','No visible search results were available to open.'],
  ['browser_challenge','Human verification required. xMind released the tab.'],
  ['browser_origin_changed','The page changed site. xMind released the tab without sharing the new page content.'],
  ['browser_dispatch_blocked','xMind could not confirm browser access and did not send the last action to the browser.'],
  ['browser_evidence_missing','The agent did not verify the requested browser result.'],
  ['read_evidence_missing','The recorded file reads did not match the requested sequence.'],
  ['command_evidence_missing','The model reported a command or output that the recorded results could not verify.'],
  ['desktop_status_unavailable','The agent could not verify desktop access.'],
  // A saved turn describes its own environment. The current server,
  // browser permissions and port owner may have changed since then.
  ['no_server_in_session','This conversation had no server on the requested port.'],
  ['port_in_use','The requested port was already in use.'],
  ['already_started_use_status','The server was already running.'],
  ['invalid_page_path','The requested local page path was invalid.'],
  ['server_http_error','The local server returned an unsuccessful HTTP response.'],
  ['server_not_ready','The local server was not ready when checked.'],
  ['server_exited','The local server exited unexpectedly.'],
  ['server_stop_unconfirmed','The server stop was not confirmed. Check its current status before restarting.'],
  ['browser_check_failed','The browser check failed. Review the recorded result in Activity.'],
  ['server_request_failed','The local server request failed.'],
  ['server_invalid_command','The /server command was invalid.'],
  ['server_browser_disabled','Browser checks were unavailable during this turn.'],
  ['server_command_restricted','The prompt restricted this server command.'],
  ['server_commands_disabled','Local server commands were disabled during this turn.'],
  ['server_restart','The runtime restarted during this turn.'],
  ['deadline','The turn reached its time limit.'],
  ['model_call_limit','The turn reached its model request limit.']
]);
function stopExplanation(turn){
  if(turn.state!=='failed')return;
  const last=turn.requests.at(-1);
  // Never attribute a previous attempt's HTTP response to the final failure.
  if(failedHttpRequest(last)&&last.failure===turn.failure_reason){
    const data={reason:last.failure,status:last.http_status,provider_error_code:last.provider_error_code};
    const retry=providerRetryTime(data.status,data.provider_error_code,last.retry_at_ms);
    return failureSummary(data,validCount(last.ms)?{elapsed:last.ms}:undefined)+
      (retry?' · Retry after '+retry+' (local time)':'');
  }
  if(turn.failure_reason==='provider_protocol_error'&&last?.status==='failed'&&last.failure===turn.failure_reason)
    return chatStreamMessages.get(last.protocol_error_code)||turnStopLabels.get(turn.failure_reason);
  if(turn.failure_reason==='provider_incomplete_action'&&last?.status==='failed'&&last.failure===turn.failure_reason){
    if(last.action_error==='empty')return 'The model returned an empty final reply.';
    if(last.action_error==='invalid_action')return 'The final proposal was malformed. xMind skipped it.';
    if(last.action_error==='output_limit')return 'The model reached its output limit. xMind skipped the incomplete action.';
    if(retryErrors.has(last.action_error))return retryErrors.get(last.action_error)+'. xMind skipped this proposal.';
  }
  return turnDeadline(turn)?.text||turnStopLabels.get(turn.failure_reason);
}
function requestBreakdown(turn,sidebar=false){
  const details=node('details',undefined,'turn-usage'),summary=node('summary');
  details.dataset.turn=String(turn.first);
  const requests=turn.requests,totals=turn.totals;
  const n=requests.length+' request'+(requests.length===1?'':'s');
  // Reveal a newly opened table above the composer. Restoring an already
  // open disclosure during a transcript refresh must not move the viewport.
  summary.addEventListener('click',()=>{
    if(!details.open)window.requestAnimationFrame?.(()=>{
      if(details.open&&details.isConnected)details.scrollIntoView?.({block:'nearest',inline:'nearest'});
    });
  });
  const outcome=turn.state==='cancelled'?'Cancelled · ':turn.state==='failed'?'Failed · ':'';
  const prefix=(sidebar?'Turn '+turn.number+' · ':'')+outcome;
  const body=node('div',undefined,'usage-body');
  const stop=stopExplanation(turn);
  if(stop)body.append(node('div',stop,'usage-caption'));
  const emptyDetails=emptyTurnDetails(requests);
  if(emptyDetails)body.append(node('div',emptyDetails,'usage-caption empty-turn-details'));
  if(!requests.length&&['completed','failed','cancelled'].includes(turn.state)){
    const label=turn.state==='completed'?'0 model requests':n;
    summary.append(node('span',prefix+label,'usage-toggle'),node('span','Time '+duration(turn.elapsed_ms),'usage-number'));
    body.append(node('div','No model request was recorded for this turn. Time includes tool execution and approval waits.','usage-caption'));
    details.append(summary,body);
    return details;
  }
  summary.append(node('span',prefix+n,'usage-toggle'));
  if(turn.toolSummary){
    const evidence=node('span',turn.toolSummary,'usage-caption turn-tool-summary');
    evidence.title=turn.toolSummary==='Direct reply'?'No model tool call appears in chat. Activity can include automatic checks.':
      'Counts tool results in chat, including errors. Activity also shows automatic checks.';
    summary.append(evidence);
  }
  const time=validCount(turn.elapsed_ms)?'Time '+duration(turn.elapsed_ms):'Model '+measuredText(totals.ms,duration);
  const stats=node('span',undefined,'turn-counts');
  for(const [key,label] of [['input','In'],['output','Out'],['cache','Cache'],['total','Total']])
    stats.append(node('span',label+' '+measuredText(totals[key])));
  if(sidebar)summary.append(node('span',time,'usage-number'));
  else stats.append(node('span',time));
  summary.append(stats);
  const last=requests.at(-1);
  if(sidebar&&turn.state==='failed'&&failedHttpRequest(last)&&last.failure===turn.failure_reason)
    summary.append(node('span','HTTP '+last.http_status,'usage-number'));
  body.append(node('div','Turn '+turn.number+' · '+turn.state+' · Elapsed '+duration(turn.elapsed_ms)+' · Model '+measuredText(totals.ms,duration),'usage-caption'));
  if(turn.state==='cancelled'&&requests.some(r=>r.status==='unconfirmed'))
    body.append(node('div','xMind stopped this turn. The provider did not confirm the final outcome of every request.','usage-caption'));
  if(requests.length){
    const wrap=node('div',undefined,'usage-table-wrap'),table=node('table'),heading=node('tr');
    const labels=sidebar?['#','In','Out','Cache','Time']:['Request','Input','Output','Cache','Total','TTFT','Time'];
    for(const label of labels)heading.append(node('th',label));
    table.setAttribute('aria-label','Requests for turn '+turn.number);
    table.createTHead().append(heading);
    const rows=table.createTBody();
    requests.forEach((r,i)=>{
      const tr=node('tr'),kind=r.status==='failed'?'Failed':r.status==='interrupted'?'Interrupted':({tool:'Tool',reply:'Reply',retry:'Retried',attempt:'Attempt'})[r.kind]||'Request';
      const first=node('th',sidebar?String(i+1):(i+1)+' · '+kind);first.scope='row';first.title=kind;tr.append(first);
      for(const val of [measuredText({value:r.input,partial:r.input_partial}),count(r.output),count(r.cache),...(sidebar?[]:[measuredText({value:r.total,partial:r.total_partial}),duration(r.ttft)]),duration(r.ms)])tr.append(node('td',val));
      rows.append(tr);
    });
    const foot=node('tr');foot.append(node('th','All'));
    for(const key of sidebar?['input','output','cache']:['input','output','cache','total'])foot.append(node('td',measuredText(totals[key])));
    if(!sidebar)foot.append(node('td',measuredText(measuredSum(requests,'ttft'),duration)));
    foot.append(node('td',measuredText(totals.ms,duration)));table.createTFoot().append(foot);
    wrap.tabIndex=0;
    wrap.append(table);body.append(wrap);
    requests.forEach((r,i)=>body.append(requestMetadata(r,i,sidebar)));
  }
  body.append(node('div','Cache hit rate '+totals.rate+' · Cached tokens are included in input.','usage-caption'));
  if(totals.cacheNote)body.append(node('div',totals.cacheNote,'usage-caption'));
  if(totals.coverage)body.append(node('div',totals.coverage,'usage-caption'));
  if(!validCount(turn.elapsed_ms)||Object.values(totals).some(v=>v.partial))
    body.append(node('div','— unavailable · ≥ partial total','usage-caption'));
  details.append(summary,body);
  return details;
}
// Keep both parts on the same denominator. In particular a cancelled
// request with elapsed time but no first token belongs to neither part.
function renderRequestTiming(panel,turns,total,reveal){
  if(!total)return;
  let before=0,after=0,paired=0,longest;
  for(const turn of turns)turn.requests.forEach((request,index)=>{
    const {ttft,ms}=request;
    if(!validCount(ttft))return;
    if(!longest||ttft>longest.ttft)longest={turn,index,ttft};
    if(!validCount(ms)||ttft>ms)return;
    before+=ttft;
    after+=ms-ttft;
    paired++;
  });
  const group=node('section',undefined,'request-timing');
  group.append(node('h4','Model time breakdown'));
  if(paired&&validCount(before+after)){
    const times=node('dl',undefined,'session-stat-grid');
    for(const [label,value] of [['To first token',before],['After first token',after]]){
      const cell=node('div');
      cell.append(node('dt',label),node('dd',duration(value)));
      times.append(cell);
    }
    group.append(times);
  }
  group.append(node('p','Timing split available for '+count(paired)+' of '+count(total)+
    (total===1?' request.':' requests.'),'usage-caption'));
  if(longest){
    const {turn,index,ttft}=longest;
    group.append(requestJump(reveal,turn,index,'Longest recorded wait · '+duration(ttft)));
  }
  panel.append(group);
}
function requestJump(reveal,turn,index,label){
  const jump=node('button',label+' · Turn '+turn.number+' / #'+(index+1),'timing-jump');
  jump.type='button';
  jump.addEventListener('click',()=>{
    if(!jump.isConnected)return;
    const details=reveal(turn);
    const target=details?.querySelectorAll('.request-meta')[index];
    if(!target)return;
    details.open=true;
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView?.({block:'nearest'});
  });
  return jump;
}
function renderUsageGaps(panel,turns,open,reveal){
  const gaps=[];
  for(const turn of [...turns].reverse())turn.requests.forEach((request,index)=>{
    const missing=['input','output','cache'].filter(key=>!validCount(request[key]));
    if(!missing.length&&!request.input_partial)return;
    const fields=missing.map(key=>key==='input'&&request.input_partial?'complete input':key);
    if(request.input_partial&&validCount(request.input))fields.unshift('complete input');
    const label=missing.length===3&&!validCount(request.total)?'No token counts':'Missing '+fields.join(', ');
    const failure=request.status==='failed'&&requestFailureLabel(request);
    const state=failure||(turn.state==='cancelled'&&request.status==='unconfirmed'?'Cancelled turn':requestStates.get(request.status));
    gaps.push(requestJump(reveal,turn,index,label+(state?' · '+state:'')));
  });
  if(!gaps.length)return;
  const details=node('details',undefined,'usage-gaps');
  details.open=open;
  details.append(node('summary','Incomplete token counts · '+count(gaps.length)+(gaps.length===1?' request':' requests')));
  for(const jump of gaps)details.append(jump);
  panel.append(details);
}
const metricPageSize=50;
let metricSession,metricDepth=0;
function renderSessionMetrics(turns){
  const panel=byId('inspector-metrics');if(!panel)return;
  const session=turns[0]?.session_id||renderedSession;
  const same=turns.length>0&&session===metricSession;
  const previousFilter=same&&panel.querySelector('.turn-filter');
  const refocus=previousFilter&&previousFilter===document.activeElement;
  metricSession=session;
  metricDepth=Math.min(turns.length,Math.max(metricPageSize,same?metricDepth:0));
  const gapsOpen=same&&panel.querySelector('.usage-gaps')?.open===true;
  const expanded=new Set(same?[...panel.querySelectorAll('details.turn-usage[open]')].map(d=>d.dataset.turn):[]);
  panel.replaceChildren(node('h3','Session metrics'));
  updateForkMetrics();
  if(!turns.length){panel.append(node('p','No recorded turns yet.','usage-caption'));return;}
  const requests=turns.flatMap(t=>t.requests),stats=usageTotals(requests),grid=node('dl',undefined,'session-stat-grid');
  const tile=(label,value)=>{const cell=node('div');cell.append(node('dt',label),node('dd',value));grid.append(cell);};
  tile('Turns',count(turns.length));tile('Requests',count(requests.length));
  tile('Failed turns',count(turns.filter(turn=>turn.state==='failed').length));
  tile('Cancelled turns',count(turns.filter(turn=>turn.state==='cancelled').length));
  tile('Retries',count(requests.filter(r=>r.kind==='retry').length));
  // Count only explicitly classified attempts. Missing token counts or a
  // tool-only response with no chat text do not establish an empty reply.
  const empty=requests.filter(emptyAttempt);
  if(empty.length)tile('Empty replies',count(empty.length));
  tile('Input',measuredText(stats.input));tile('Output',measuredText(stats.output));
  tile('Total tokens',measuredText(stats.total));tile('Cached input',measuredText(stats.cache));
  tile('Cache hit rate',stats.rate);tile('Model time',measuredText(stats.ms,duration));
  const wall=measuredSum(turns,'elapsed_ms');
  panel.append(grid,node('p','Total turn time '+measuredText(wall,duration),'usage-wall'),
    node('p','Turn time includes tools and approval waits. Cache rate uses requests with complete input and cache counts.','usage-caption'));
  if(stats.cacheNote)panel.append(node('p',stats.cacheNote,'usage-caption'));
  if(stats.coverage)panel.append(node('p',stats.coverage,'usage-caption'));
  if(empty.length)panel.append(node('p','Empty replies · '+
    count(empty.filter(r=>r.status==='retried').length)+' retried · '+
    count(empty.filter(r=>r.status==='failed').length)+' failed · '+
    measuredText(measuredSum(empty,'output'))+' output tokens included in totals','usage-caption'));
  const streams=empty.filter(r=>r.response_format==='stream').length;
  const documents=empty.filter(r=>r.response_format==='json').length;
  const unknown=empty.length-streams-documents;
  if(streams+documents)panel.append(node('p','Empty reply format · Streaming '+count(streams)+
    ' · JSON '+count(documents)+(unknown?' · Unknown '+count(unknown):''),'usage-caption'));
  if(wall.partial||Object.values(stats).some(s=>s.partial))panel.append(node('p','— unavailable · ≥ partial total','usage-caption'));
  // Totals and diagnostics cover the entire ledger. Build only the visible
  // part of the list, plus individual older turns reached by a direct link.
  const rows=new Map(),more=node('button',undefined,'older-turns');
  const filter=node('select',undefined,'turn-filter');
  filter.setAttribute('aria-label','Filter turns');
  const groups=new Map();
  for(const [value,label,subset] of [
    ['all','All turns',turns],
    ['failed','Failed',turns.filter(t=>t.state==='failed')],
    ['cancelled','Cancelled',turns.filter(t=>t.state==='cancelled')],
    ['retry','With retries',turns.filter(t=>t.requests.some(r=>r.kind==='retry'))]
  ]){
    if(!subset.length)continue;
    groups.set(value,subset);
    const option=node('option',label+' ('+count(subset.length)+')');
    option.value=value;filter.append(option);
  }
  filter.value=groups.has(previousFilter?.value)?previousFilter.value:'all';
  let visible=groups.get(filter.value);
  more.type='button';
  const refresh=()=>{
    const remaining=visible.length-rows.size;
    if(!remaining){more.remove();return;}
    more.textContent='Show older turns ('+count(remaining)+' remaining)';
  };
  const reveal=turn=>{
    if(rows.has(turn))return rows.get(turn);
    const detail=requestBreakdown(turn,true);
    detail.open=expanded.has(detail.dataset.turn);
    detail.dataset.number=String(turn.number);
    let before=more;
    while(before.previousElementSibling?.classList.contains('turn-usage')&&
          Number(before.previousElementSibling.dataset.number)<turn.number)
      before=before.previousElementSibling;
    panel.insertBefore(detail,before);
    rows.set(turn,detail);
    refresh();
    return detail;
  };
  const renderList=()=>{
    visible=groups.get(filter.value);
    for(const [turn,detail] of rows){
      if(detail.open)expanded.add(String(turn.first));
      else expanded.delete(String(turn.first));
      detail.remove();
    }
    rows.clear();
    panel.append(more);
    for(let i=visible.length-1;i>=0;i--)
      if(i>=visible.length-metricDepth||expanded.has(String(visible[i].first)))reveal(visible[i]);
  };
  filter.onchange=()=>{
    if(!filter.isConnected||!groups.has(filter.value))return;
    metricDepth=metricPageSize;
    renderList();
  };
  const jumpToTurn=turn=>{
    if(visible!==turns&&!visible.includes(turn)){
      filter.value='all';
      filter.onchange();
    }
    return reveal(turn);
  };
  renderRequestTiming(panel,turns,requests.length,jumpToTurn);
  renderUsageGaps(panel,turns,gapsOpen,jumpToTurn);
  panel.append(node('h4','Turns · newest first'));
  if(groups.size>1)panel.append(filter);
  renderList();
  if(refocus&&filter.isConnected)filter.focus({preventScroll:true});
  more.onclick=()=>{
    if(!more.isConnected)return;
    let first,added=0;
    while(metricDepth<visible.length&&added<metricPageSize){
      const turn=visible[visible.length-1-metricDepth++];
      if(rows.has(turn))continue;
      const detail=reveal(turn);
      if(!first)first=detail;
      added++;
    }
    first?.querySelector('summary')?.focus();
  };
}
// Describe the recorded exchange, never infer success from assistant prose.
// Omit the label for partial transcripts, unpaired calls and uncertain attempts.
function savedToolSummary(turn,history,start,end){
  if(turn.state!=='completed'||!turn.run_id||!renderedSession||turn.session_id!==renderedSession||
     start<0||end<=start||history[start].seq!==turn.first||turn.first<=0||
     turn.requests.at(-1)?.kind!=='reply'||turn.requests.at(-1)?.status!=='completed')return;
  const ids=new Set();
  let i=start,results=0,commands=0,lookups=0;
  const advance=()=>{
    const item=history[i++];
    if(!item||!validCount(item.seq)||item.id!=='msg_'+item.seq||
       (i>start+1&&item.seq<=history[i-2].seq))return;
    return item;
  };
  if(advance()?.role!=='user')return;
  for(const request of turn.requests){
    if(request.kind==='retry'&&request.status==='retried')continue;
    if(request.status!=='completed'||i>end)return;
    const answer=advance();
    if(answer?.role!=='assistant')return;
    const calls=answer.data.tool_calls;
    if(request.kind==='reply'){
      if(i!==end+1||answer.seq!==turn.last||request!==turn.requests.at(-1)||
         (calls!=null&&(!Array.isArray(calls)||calls.length))||(!answer.data.content&&!answer.data.refusal))return;
      if(!results)return 'Direct reply';
      const label=(n,kind)=>count(n)+' '+kind+' result'+(n===1?'':'s');
      if(commands+lookups!==results)return label(results,'tool');
      return [lookups&&label(lookups,'lookup'),commands&&label(commands,'command')].filter(Boolean).join(' · ');
    }
    if(request.kind!=='tool'||!Array.isArray(calls)||!calls.length)return;
    for(const call of calls){
      if(i>=end||typeof call?.id!=='string'||!call.id||ids.has(call.id))return;
      const result=advance();
      if(result?.role!=='tool'||result.data.tool_call_id!==call.id)return;
      ids.add(call.id);
      results++;
      if(call.name==='run_command')commands++;
      if(call.name==='find_program')lookups++;
    }
  }
}
function renderTranscript(history,records){
  const turns=normalizeTurns(records),byLast=new Map(turns.map(t=>[t.last,t]));
  clearCompletedActions();
  const ambiguous=new Set(),seen=new Set();
  for(const turn of turns){
    for(const key of ['run:'+turn.run_id,'last:'+turn.last]){
      if(seen.has(key))ambiguous.add(key);
      seen.add(key);
    }
  }
  let start=-1;
  for(let i=0;i<history.length;i++){
    const item=history[i];
    if(item.role==='user')start=i;
    const turn=byLast.get(item.seq);
    if(turn&&!ambiguous.has('last:'+turn.last)&&!ambiguous.has('run:'+turn.run_id))
      turn.toolSummary=savedToolSummary(turn,history,start,i);
  }
  indexFailedPrompts(history,turns);
  renderSessionMetrics(turns);
  const opened=new Set([...byId('history').querySelectorAll('.turn-usage[open]')].map(d=>d.dataset.turn));
  const appendTotals=(item,card,previous)=>{
    const turn=byLast.get(item.seq);
    if(!turn)return;
    if(!turn.requests.length&&turn.state!=='cancelled'&&turn.state!=='failed'){
      // Preserve provider metadata on legacy messages with no request ledger.
      if(turn.state!=='completed'||!card||item.data.usage||item.data.model||item.data.provider_context||
         item.data.source==='graph_join'||ambiguous.has('last:'+turn.last))return;
    }
    if(!ambiguous.has('last:'+turn.last)&&!ambiguous.has('run:'+turn.run_id)){
      // Keep the failure with its own disclosure even when a later run is
      // selected. A tool result records an attempt, never proof of success.
      const reason=stopExplanation(turn);
      if(reason&&turn.run_id&&renderedSession&&turn.session_id===renderedSession&&
         turn.first>0&&item.id==='msg_'+turn.last&&key==='msg_'+turn.first){
        if(activity){
          const n=body.querySelectorAll(':scope > article.message.tool').length;
          const prefix='Activity · '+(n?n+' tool result'+(n===1?'':'s')+' in chat · ':'');
          activity.firstElementChild.textContent=prefix+reason;
          bindProviderSummary(turn,activity.firstElementChild,prefix);
        }else{
          const summary=node('p',reason,'usage-caption turn-stop');
          container.append(summary);
          bindProviderSummary(turn,summary,'');
        }
      }
      const notice=denialNotice(previous,item,turn);
      if(notice){
        container.append(notice);
        if(renderedSession&&turn.session_id===renderedSession&&turn.run_id&&
           turn.first>0&&item.id==='msg_'+turn.last)
          completedCards.set(turn.run_id,notice);
      }
    }
    const detail=requestBreakdown(turn);detail.open=opened.has(detail.dataset.turn);
    // Stop can interrupt the answer after a tool committed. Use the saved
    // turn boundary as an anchor only. Outcome labels come from operations.
    if(turn.state==='cancelled'&&turn.run_id&&renderedSession&&turn.session_id===renderedSession&&
       turn.first>0&&key==='msg_'+turn.first&&item.id==='msg_'+turn.last&&
       !ambiguous.has('run:'+turn.run_id)&&!ambiguous.has('last:'+turn.last)&&
       !completedCards.has(turn.run_id))
      completedCards.set(turn.run_id,detail);
    if(card?.classList.contains('assistant')){
      const footer=card.querySelector('.message-footer'),info=footer?.querySelector('.response-metrics');
      if(info){
        for(const el of info.querySelectorAll('[data-metric]'))if(el.dataset.metric!=='model')el.remove();
        info.title=[...info.children].map(el=>el.textContent).join(' · ');
        footer.before(detail);
        if(!info.children.length)info.remove();
      }else card.append(detail);
    }else container.append(detail);
  };
  const container=byId('history'),expanded=new Set([...container.querySelectorAll('.turn-activity[open]')].map(item=>item.dataset.turn));
  const pendingServers=new Map();
  container.replaceChildren();forkButtons.clear();let activity,body,key='older';
  const details=()=>{if(!activity){activity=node('details',undefined,'turn-activity');activity.dataset.turn=key;activity.open=expanded.has(key);activity.append(node('summary','Activity'));body=node('div');activity.append(body);container.append(activity);}return body;};
  for(let index=0;index<history.length;index++){
    const item=history[index],next=history[index+1];
    if(item.role==='user'){pendingServers.clear();activity=undefined;key=item.id||'turn-'+index;entry(item.role,item.data,container,item.id);appendTotals(item);continue;}
    const final=item.role==='assistant'&&!item.data.tool_calls?.length&&(!!item.data.content||!!item.data.refusal)&&(!next||next.role==='user');
    const card=entry(item.role,item.data,final?container:details(),item.id);
    appendTotals(item,final?card:null,history[index-1]);
    const turn=final&&byLast.get(item.seq);
    if(turn?.state==='completed'&&turn.run_id&&renderedSession&&turn.session_id===renderedSession&&
       turn.first>0&&turn.first<turn.last&&item.id==='msg_'+turn.last&&
       !ambiguous.has('run:'+turn.run_id)&&!ambiguous.has('last:'+turn.last))
      completedCards.set(turn.run_id,card);
    if(item.role==='assistant'){
      pendingServers.clear();
      for(const call of item.data.tool_calls||[])if(call.name==='dev_server')pendingServers.set(call.id,call);
    }else if(item.role==='tool'){
      const id=item.data.tool_call_id,receipt=serverReceipt(pendingServers.get(id),item.data);
      pendingServers.delete(id);
      if(receipt)container.append(receipt);
    }
  }
  syncCompletedActions();
}
function resetLive(){streamHasTools=false;if(live)discardMarkdown(live);byId('live').replaceChildren();live=undefined;streamText='';streamUsage=null;}
// Each failed turn can refer only to the user message at its saved first
// sequence. Never guess from the most recent message or copy model context.
const failedPrompts=new Map(),cancelledPrompts=new Map();
// Native history appends a display list to the user's text. Strip exactly
// one matching suffix for drafts only. User-authored lookalikes must survive.
function originalPromptText(text,files){
  if(typeof text!=='string'||!Array.isArray(files)||!files.length||files.length>32||
     !files.every(f=>typeof f?.path==='string'&&f.path.length&&f.path.length<=4096))return text;
  const suffix='\n\nAttached workspace files:'+files.map(f=>'\n- '+f.path).join('');
  return text.endsWith(suffix)?text.slice(0,-suffix.length):text;
}
function indexFailedPrompts(history,turns){
  failedPrompts.clear();cancelledPrompts.clear();
  const messages=new Map(),seen=new Set();
  let latestUser=0;
  for(const item of history){
    messages.set(item.seq,messages.has(item.seq)?null:item);
    if(item.role==='user')latestUser=Math.max(latestUser,item.seq);
  }
  for(const turn of turns){
    const id=turn.run_id,message=messages.get(turn.first);
    if(!id)continue;
    if(seen.has(id)){cancelledPrompts.delete(id);failedPrompts.delete(id);continue;}
    seen.add(id);
    if(!renderedSession||turn.session_id!==renderedSession||!['failed','cancelled'].includes(turn.state)||
       turn.first<1||turn.last<turn.first)continue;
    if(!messages.has(turn.first)&&turn.first<history[0]?.seq){
      (turn.state==='cancelled'?cancelledPrompts:failedPrompts).set(id,{key:draftKey,first:turn.first,deadline:turnDeadline(turn)});continue;
    }
    if(message?.role!=='user'||message.id!=='msg_'+turn.first)continue;
    // Graph attempts require a fresh, revision-bound admission. Never offer
    // to resubmit their internal payload as a free-form chat prompt.
    if(goalMessage(message.data)){cancelledPrompts.delete(id);failedPrompts.delete(id);continue;}
    const text=originalPromptText(message.data?.content,message.data?.files);
    if(typeof text==='string'&&text.trim()&&text.length<=262144)
      (turn.state==='cancelled'?cancelledPrompts:failedPrompts).set(id,{key:draftKey,first:turn.first,text,deadline:turnDeadline(turn),
        singleRequest:turn.first===turn.last&&turn.requests.length===1,
        followUp:turn.first===latestUser&&!text.trimStart().startsWith('/')&&
          (message.data.files==null||(Array.isArray(message.data.files)&&!message.data.files.length))});
  }
  syncFailedPrompt();
}
let pendingPrompt;
function clearPromptLookup(){
  if(!pendingPrompt)return;
  clearTimeout(pendingPrompt.timer);
  pendingPrompt.button.disabled=!!pendingSelection;pendingPrompt.button.textContent=pendingPrompt.label;
  pendingPrompt=undefined;
}
function draftAvailable(){
  return !pendingSelection&&!pendingSend&&!receiptToCheck()&&!byId('prompt').value&&!promptFiles.length;
}
function restoreFailedText(text,retryAt){
  const prompt=byId('prompt');
  // Restoring journal text must never turn a literal into a local action.
  prompt.value=text.startsWith('/')?'/'+text:text;++draftRevision;rejectedDraft=false;submissionNotice.hidden=true;
  retryDraft=retryAt>Date.now()?{text:prompt.value.trim(),until:retryAt,model:byId('model').value,
    provider:byId('footer-provider').value,key:draftKey}:undefined;
  commandMenu.close();resizePrompt();refreshSendControl();prompt.focus();
  byId('status').textContent='Original text restored. Review previous actions and reattach any files before sending.';
}
function lookupPrompt(button,run,saved,revisionDraft){
  const label=button.textContent;
  const ticket=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();
  button.disabled=true;button.textContent='Loading prompt…';
  pendingPrompt={ticket,button,label,revisionDraft,key:draftKey,run,revision:draftRevision,first:saved.first,
    timer:setTimeout(()=>receiveFailedPrompt({ticket}),20000)};
  try{api.postMessage({type:'failed-prompt',ticket,...(revisionDraft?{revision:true}:{}),session_id:renderedSession,run_id:run,first:saved.first});}
  catch{receiveFailedPrompt({ticket});}
}
function receiveFailedPrompt(result){
  const saved=pendingPrompt;
  if(!saved||result.ticket!==saved.ticket)return;
  clearPromptLookup();
  const sources=saved.revisionDraft?cancelledPrompts:failedPrompts;
  if(!saved.button.isConnected||saved.key!==draftKey||(!saved.revisionDraft&&saved.run!==failedRun)||
     byId('runs').value!==saved.run||sources.get(saved.run)?.first!==saved.first)return;
  if(saved.revision!==draftRevision||!draftAvailable()){
    byId('status').textContent='Your draft changed. The original prompt was not inserted.';return;
  }
  if(result.run_id!==saved.run||result.session_id!==renderedSession||result.first!==saved.first||
     typeof result.text!=='string'||!result.text.trim()||result.text.length>262144){
    byId('status').textContent='Could not retrieve the original prompt. Load older messages and try again.';return;
  }
  const text=originalPromptText(result.text,result.files);
  if(!text.trim())return;
  if(saved.revisionDraft)saved.revisionDraft(text);
  else restoreFailedText(text,failedRetryAt);
}
function syncTimeoutRecovery(){
  const note=byId('turn-deadline-note'),button=byId('edit-failed-prompt');
  if(!note||!failedActionList)return;
  const run=failedRun,source=failedPrompts.get(run);
  const scoped=run&&byId('runs').value===run&&!currentOperations.some(op=>op.run_id===run);
  const retry=scoped&&source&&source.key===draftKey&&source.followUp&&source.singleRequest&&
    source.deadline?.kind==='first'&&matchesTimeout(note.dataset,source.deadline);
  if(button&&pendingPrompt?.button!==button){
    button.textContent=retry?'Draft retry':'Edit prompt';
    button.title=retry?'Restore the original prompt for review. Choose Send separately to retry.':
      'Copy the original text into an empty draft. No files are attached or actions repeated.';
  }
  // A timeout can precede any operation snapshot. If an operation arrives
  // later, use the existing action-aware report instead.
  const previous=byId('copy-timeout-report');
  if(!scoped){previous?.remove();return;}
  if(previous)return;
  const copy=node('button','Copy timeout report');
  copy.id='copy-timeout-report';copy.type='button';
  copy.title='Copy the recorded timeout and timing only. Excludes the prompt and tool data.';
  copy.onclick=()=>{
    if(!copy.isConnected||failedRun!==run||byId('runs').value!==run||currentOperations.some(op=>op.run_id===run))return;
    requestCopy(copy,[failedActionList.dataset.reason,note.textContent,
      note.dataset.elapsed?'Request duration '+note.dataset.elapsed+' ms':''].filter(Boolean).join('\n'));
  };
  failedActionList.before(copy);
}
function syncFailedPrompt(){
  const previous=byId('edit-failed-prompt'),source=failedPrompts.get(failedRun);
  syncFollowUp();
  const note=byId('turn-deadline-note');
  if(note){
    const deadline=source?.key===draftKey&&byId('runs').value===failedRun?source?.deadline:undefined;
    note.textContent=deadline&&matchesTimeout(note.dataset,deadline)?deadline.text:'';
    note.hidden=!note.textContent;
    syncTimeoutRecovery();
  }
  if(!source||source.key!==draftKey||byId('runs').value!==failedRun){
    if(!pendingPrompt?.revisionDraft)clearPromptLookup();
    previous?.remove();return;
  }
  if(previous)return;
  const button=node('button','Edit prompt');
  button.id='edit-failed-prompt';button.type='button';
  button.disabled=!!pendingSelection;
  button.title='Copy the original text into an empty draft. No files are attached or actions repeated.';
  button.onclick=()=>{
    const saved=failedPrompts.get(failedRun),prompt=byId('prompt');
    if(!button.isConnected||!saved||saved.key!==draftKey||byId('runs').value!==failedRun||pendingPrompt)return;
    if(!draftAvailable()){
      byId('status').textContent='Your current draft is kept. Finish or clear it before editing this prompt.';
      prompt.focus();return;
    }
    if(saved.text){
      restoreFailedText(saved.text,failedRetryAt);
      if(button.textContent==='Draft retry')
        byId('status').textContent='Retry drafted. Review the prompt, then choose Send to start a new turn.';
      return;
    }
    lookupPrompt(button,failedRun,saved);
  };
  // Prompt metadata can arrive after Review is already clickable. Keep
  // the distance from those actions to the bottom of the chat stable.
  failedActionList.before(button);
  syncTimeoutRecovery();
}
let failedRun,failedActionList,failedActionKey,failedRetryAt;
function resetFailure(){
  selectedRead=undefined;
  clearPromptLookup();
  failedRun=failedActionList=failedActionKey=failedRetryAt=undefined;
  byId('run-failure').replaceChildren();byId('run-failure').hidden=true;byId('failure-notice').hidden=true;
}
const chatStreamMessages=new Map([
  ['chat_provider_error_event','The model provider returned a stream error or an invalid response.'],
  ['chat_event_invalid','The model stream contained an invalid event.'],
  ['chat_stream_error','The provider reported an error in the response stream.'],
  ['chat_action_unavailable','The model requested an unavailable action.'],
  ['chat_content_missing','The provider returned an empty reply. No tool ran from that reply. Review earlier results before continuing.'],
  ['chat_review_choice_invalid','The model proposed an invalid project action. xMind did not run that proposal. Review earlier results before continuing.'],
  ['chat_proposal_rejected','xMind rejected the model’s proposed action before execution. Review earlier results before continuing.'],
  ['chat_action_fields_invalid','The proposed action included unexpected fields.'],
  ['chat_action_field_ambiguous','The proposed action included an unknown or ambiguous field.'],
  ['chat_action_arguments_invalid','The proposed action used an unexpected argument list.'],
  ['chat_tool_truncated','The provider cut off a tool call before it was complete.'],
  ['chat_tool_invalid','The provider reported an invalid tool call.'],
  ['chat_upstream_protocol_error','The provider reported a protocol error while generating the response.'],
  ['chat_quota_exhausted','The provider reported insufficient quota. Check the project quota before retrying.'],
  ['chat_concurrency_limit','The provider reached its concurrency limit. Wait for another request to finish before retrying.'],
  ['chat_authentication','The provider rejected the API key. Check the saved credential in Settings.'],
  ['chat_model_unavailable','The selected model is unavailable. Check its status or choose another model.'],
  ['chat_context_limit','The request exceeds the model context limit. Reduce the attached context or choose a larger context window.'],
  ['chat_rate_limit','The provider reported a rate limit during streaming. Wait for capacity before retrying.']
]);
const protocolDiagnosticCodes=new Set([
  ...chatStreamMessages.keys(),
  'responses_function_final_mismatch','responses_arguments_mismatch','responses_terminal_mismatch',
  'responses_event_unsupported','responses_item_unsupported','responses_reasoning_continuation_missing',
  'responses_reasoning_incomplete','responses_item_incomplete','responses_turn_incomplete',
  'responses_item_lifecycle_invalid','responses_function_lifecycle_invalid','responses_function_start_invalid',
  'provider_json_invalid','responses_json_invalid','responses_stream_incomplete','responses_provider_incomplete',
  'responses_output_token_limit','responses_content_filter','responses_server_error','responses_rate_limit','responses_failure_event_invalid',
  'responses_sequence_invalid','responses_event_type_mismatch','responses_item_identity_mismatch',
  'responses_identity_mismatch','responses_model_identity_mismatch','responses_final_identity_mismatch',
  'responses_message_mismatch','responses_text_mismatch','responses_summary_mismatch',
  'responses_usage_invalid','responses_limit_exceeded','chat_stream_incomplete','model_response_invalid',
  'chat_tool_finish_without_calls','chat_tool_identity_invalid','chat_tool_arguments_not_object',
  'chat_tool_finish_reason_mismatch','chat_data_after_end','chat_finish_reason_missing',
  'chat_usage_invalid','chat_data_after_finish','chat_tool_identity_changed',
  'chat_finish_reason_unsupported','model_turn_incomplete',
  'anthropic_overloaded_error','anthropic_rate_limit_error','anthropic_server_error','anthropic_stream_error'
]);
function localServerFailure(data){
  const port=Number.isInteger(data?.port)&&data.port>=1024&&data.port<=65535?data.port:null;
  const target=port?'port '+port:'the requested port';
  const status='/server status '+(port??'PORT');
  switch(data?.reason){
    case 'server_invalid_command':return 'Invalid /server command. Use /server for syntax. Enter one line with a port from 1024 to 65535 and double quotes around arguments containing spaces. No action ran.';
    case 'server_command_restricted':return 'This /server request conflicts with the tool or command restrictions in the same prompt. No action ran. Review your instructions before sending again.';
    case 'server_browser_disabled':return 'This local runtime has no browser check available. Use '+status+' to check the server without opening a browser.';
    case 'server_commands_disabled':return 'Local server commands are disabled. Start the backend with --web-commands approved to use /server.';
    case 'no_server_in_session':return 'This conversation does not own a server on '+target+'. If another conversation started it, check there. After a restart, verify which process owns the port before starting another server. To start one here, use /server start '+(port??'PORT')+' /path PROGRAM [ARGS…]';
    case 'port_in_use':return 'Another process is using '+target+'. Choose an unused port.';
    case 'already_started_use_status':return 'This server is already running. Use '+status+' to inspect it.';
    case 'invalid_page_path':return 'Use a local path beginning with a single slash and no query or fragment.';
    case 'server_http_error':return 'The local server on '+target+' returned '+(Number.isInteger(data.status)&&data.status>=100&&data.status<=599?'HTTP '+data.status:'an unsuccessful response')+'. Check the requested path.';
    case 'server_not_ready':return 'The server on '+target+' is not ready. Check '+status+' before restarting it.';
    case 'server_exited':return 'The server on '+target+' exited unexpectedly. Review its command output.';
    case 'server_stop_unconfirmed':return 'The stop request was not confirmed. Check '+status+' before starting another server.';
    case 'browser_check_failed':return 'The browser check failed on '+target+'. Review the page and expected result.';
    case 'server_request_failed':return 'The local server request failed. Inspect the recorded operation before retrying.';
  }
}
// Only display saved operation facts. Never copy command arguments, output,
// model drafts or unverified proposal paths into the failure alert.
function browserCheckOutcome(item){
  if(item.tool!=='mcp_tool'||item.state!=='succeeded')return;
  let plan;
  try{plan=JSON.parse(item.arguments_json);}catch{return;}
  if(plan?.server_config_id!=='xmind-browser'||plan.peer_tool!=='browser_check')return;
  const unknown='outcome unavailable';
  try{
    const receipt=JSON.parse(item.result_json),reply=JSON.parse(receipt.response_json);
    if(!item.id||receipt.operation_id!==item.id||receipt.server_config_id!==plan.server_config_id||
       !Number.isSafeInteger(plan.config_revision)||plan.config_revision<1||receipt.config_revision!==plan.config_revision||
       receipt.acknowledged_by_peer!==true||typeof receipt.request_id!=='string'||!receipt.request_id||
       reply.jsonrpc!=='2.0'||reply.id!==receipt.request_id||Object.hasOwn(reply,'error')||
       ![undefined,false].includes(reply.result?.isError)||!Array.isArray(reply.result?.content)||
       reply.result.content.length!==1||reply.result.content[0]?.type!=='text')return unknown;
    const result=JSON.parse(reply.result.content[0].text);
    if(result.passed===false)return result.reason==='expect'?'failed · expected text not visible':'failed';
    const args=JSON.parse(plan.arguments_json);
    if(result.passed!==true||Object.hasOwn(result,'error')||result.errors!==0||!Number.isInteger(result.status)||result.status<200||result.status>=300||
       typeof args.url!=='string'||!args.url||!!args.placeholder!==!!args.type||
       Object.entries(args).some(([key,value])=>!['url','placeholder','type','click','expect'].includes(key)||
         typeof value!=='string'||!value)||
       result.typed!==!!args.type||result.clicked!==!!args.click||result.matched!==!!args.expect)return unknown;
    return 'passed';
  }catch{return unknown;}
}
function restartBeforeDispatch(item){
  if(item.state!=='cancelled'&&item.state!=='expired')return '';
  try{
    const receipt=JSON.parse(item.result_json);
    if(receipt?.reason!=='server_restart_before_dispatch'||receipt.dispatched!==false||
       receipt.previous_state!==(item.decision_actor?'ready':'awaiting_approval')||
       !Number.isSafeInteger(receipt.recovered_unix_ms)||receipt.recovered_unix_ms<1||
       !Number.isSafeInteger(item.expires_unix_ms)||
       (item.expires_unix_ms<=receipt.recovered_unix_ms)!==(item.state==='expired'))return '';
    return item.state==='expired'?'expired before execution':
      item.decision_actor?'approved but never started':'interrupted before approval';
  }catch{return '';}
}
function recordedAction(item,outcome,verifiedFile,check){
  const file=['create_file','replace_file','patch_file'].includes(item.tool);
  const command=item.tool==='run_process';
  const label=file?'File change':command?'Command':item.tool==='xlang3_tool'?'xlang3 tool':item.tool==='mcp_tool'?'MCP tool':'Operation';
  const restart=restartBeforeDispatch(item);
  if(restart)return label+' · '+restart;
  if(item.state==='expired')return label+' · expired before execution';
  if(item.state==='ready')return label+' · ready';
  if(item.state==='uncertain')return label+' · outcome uncertain';
  if(item.state==='executing')return label+' · still executing';
  if(item.state==='awaiting_approval')return label+' · awaiting approval';
  if(command&&(item.state==='succeeded'||item.state==='failed')&&outcome){
    if(outcome.termination==='timed_out')return 'Command · timed out';
    if(outcome.termination==='cancelled')return 'Command · cancelled';
    const signal=terminationSignal(outcome);
    return 'Command · '+(signal?'signal '+signal+' · status ':'exit ')+outcome.exit_code+(item.state==='failed'?' · operation failed':'');
  }
  if(item.state==='failed')return label+' · failed';
  if(item.state==='cancelled')return label+' · cancelled';
  if(item.state==='denied')return label+' · denied';
  if(item.state!=='succeeded')return;
  if(command)return 'Command · outcome unavailable';
  if(check)return 'Browser check · '+check;
  if(item.tool==='mcp_tool')return 'MCP tool · response received';
  if(!file)return label+' · reported success';
  if(!verifiedFile)return 'File change · receipt unavailable';
  const result=JSON.parse(item.result_json);
  const verb=item.tool==='create_file'?'Created':item.tool==='replace_file'?'Edited':
    ({add:'Created',update:'Edited',move:'Moved to',delete:'Deleted'})[result.action];
  const path=result.path;
  if(path.length>200||/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069]/.test(path))
    return 'File change · applied';
  return verb+' '+path;
}
// Use the backend snapshot order even when an earlier receipt arrived late.
function orderedOperations(runId){
  return currentOperations.map(item=>operationRows.get(item.id)).filter(row=>row&&row.runId===runId);
}
function recordedActions(runId){
  return orderedOperations(runId).filter(row=>row.action).map(row=>[row.id,row.action]);
}
// Only compare the final pair of foreground commands separated by
// confirmed edits. A zero exit alone says nothing about test coverage.
function rerunNotice(runId){
  let latest,edited=false;
  for(let i=currentOperations.length-1;i>=0;i--){
    const item=currentOperations[i];
    if(item.run_id!==runId)continue;
    const row=operationRows.get(item.id);
    if(!row||row.runId!==runId||item.state!=='succeeded'||!item.workspace_id)return '';
    if(latest&&latest.workspace_id!==item.workspace_id)return '';
    if(row.facts.changed&&latest){edited=true;continue;}
    if(item.tool!=='run_process'||!row.validCommand||!Number.isSafeInteger(row.facts.exit))return '';
    if(!latest){
      if(row.facts.exit!==0||row.facts.testFailure||row.facts.cancelledTests)return '';
      latest=item;
      continue;
    }
    if(!edited||row.facts.exit<=0)return '';
    // The remaining turn budget can shorten the second timeout.
    // Keep all other bindings, including the environment, private.
    const identity=command=>{
      const plan=JSON.parse(command.arguments_json);
      delete plan.timeout_ms;
      return JSON.stringify(plan);
    };
    if(identity(item)!==identity(latest))return '';
    return 'Same command after edit · exit '+row.facts.exit+' → 0';
  }
  return '';
}
function testOrderNotice(facts){
  let earlier=0,total=0;
  for(const fact of facts){
    if(fact.changed)earlier=total;
    if(fact.testRatio)total++;
  }
  if(!earlier)return '';
  return earlier===total?'All test reports predate the latest edit':'Test reports before the latest edit · '+earlier+' of '+total;
}
// Only project recorded results. Exclude raw argv, process output and provider text.
function reviewedRestart(item){
  if(item.tool!=='run_process'||item.state!=='failed'||!item.run_id||!item.id)return false;
  try{
    const args=JSON.parse(item.arguments_json),receipt=JSON.parse(item.result_json),audit=receipt?.reconciliation;
    return typeof args?.background==='boolean'&&args.persistent===false&&receipt?.reason==='server_restart'&&
      audit?.kind==='owner_reviewed_lost_output'&&audit.actor==='local-owner'&&audit.output_incomplete===true&&
      audit.owner_checked_process_stop===true&&audit.acknowledges_possible_side_effects===true&&
      typeof audit.note==='string'&&!!audit.note.trim()&&Number.isSafeInteger(audit.reconciled_unix_ms)&&audit.reconciled_unix_ms>0;
  }catch{return false;}
}
// The renderer binds the validated outcome to the operation and profile.
// A released hold changes the review badge, never the recorded termination.
function reviewedInterruption(item,outcome){
  const review=outcome?.reconciliation;
  return item.tool==='run_process'&&item.state==='failed'&&outcome?.output_artifact?.state==='complete'&&
    ['cancelled','timed_out'].includes(outcome.termination)&&review?.acknowledges_possible_side_effects===true&&
    typeof review.actor==='string'&&!!review.actor.trim()&&typeof review.note==='string'&&review.note.trim().length>=16&&
    Number.isSafeInteger(review.reconciled_unix_ms)&&review.reconciled_unix_ms>0;
}
function recoveryFacts(item,outcome,verifiedFile,plan){
  if(reviewedRestart(item))return {reviewedCommand:true,unresolved:false,interrupted:true};
  const unresolved=['uncertain','executing','ready','awaiting_approval'].includes(item.state);
  if(item.tool==='mcp_tool'&&item.state==='failed'){
    try{
      const proposal=JSON.parse(item.arguments_json);
      const reason=JSON.parse(item.result_json).reason;
      if(proposal.peer_tool==='browser_use'&&typeof proposal.server_config_id==='string'&&
          proposal.server_config_id.startsWith('browser-')&&proposal.server_config_id.length>8&&
          reason==='backend_authority_unavailable_before_mcp_dispatch')
        return {unresolved:false,browserDispatchBlocked:true,detail:'Browser action stopped before dispatch.'};
    }catch{}
  }
  if(item.tool!=='run_process'){
    const file=['create_file','replace_file','patch_file'].includes(item.tool);
    const changed=file&&verifiedFile&&item.state==='succeeded';
    const facts={unresolved:unresolved||(file&&item.state==='succeeded'&&!verifiedFile),changed};
    if(changed&&['create_file','replace_file'].includes(item.tool)){
      const proposal=JSON.parse(item.arguments_json),path=proposal.path;
      // A plain review path can only designate a file in the current root.
      // Never interpolate arbitrary tool arguments, output or model text.
      if(proposal.workspace_id===item.workspace_id&&proposal.target_workspace_id===item.workspace_id&&
         typeof path==='string'&&path===JSON.parse(item.result_json).path&&path.length<=200&&
         path.split('/').every(part=>/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(part)&&!part.endsWith('.'))){
        facts.reviewPath=path;
        facts.reviewWorkspace=item.workspace_id;
      }
    }
    return facts;
  }
  if(!outcome||!['succeeded','failed'].includes(item.state))
    return {unresolved:unresolved||item.state==='succeeded'||item.state==='failed'};
  const facts={};
  if(item.state==='succeeded'&&outcome.truncated&&outcome.output_artifact?.state==='complete'){
    facts.savedEndings=['stdout','stderr'].filter(key=>outcome[key].byte_count>outcome[key].retained_bytes)
      .map(key=>[key,outcome[key].byte_count]);
  }
  if(outcome.termination==='exited'){
    facts.exit=outcome.exit_code;
    const tests=completeTestOutput(item,outcome)&&reportedTestLabel(item.reported_tests);
    if(tests){
      facts.tests=tests;
      facts.testRatio=item.reported_tests.total
        ?item.reported_tests.passed+'/'+item.reported_tests.total+' tests passed':'0 tests reported';
      if(item.reported_tests.total&&!item.reported_tests.passed&&!item.reported_tests.failed&&!item.reported_tests.cancelled)
        facts.testRatio='No pass or fail result';
      facts.testFailure=item.reported_tests.failed>0;
      facts.emptyTests=item.reported_tests.total===0;
      facts.cancelledTests=item.reported_tests.cancelled>0;
      facts.incompleteTests=item.reported_tests.skipped+item.reported_tests.todo>0;
    }
  }
  facts.interrupted=outcome.termination!=='exited';
  if(reviewedInterruption(item,outcome))facts.reviewedCommand=true;
  // A negative test may intentionally exit nonzero. Preserve the exit
  // without guessing the expected result from the prompt or model reply.
  facts.commandFailed=!facts.interrupted&&(item.state==='failed'||(outcome.exit_code!==0&&!!facts.testFailure));
  facts.nonzeroExit=!facts.interrupted&&!facts.commandFailed&&outcome.exit_code!==0;
  const detail=facts.tests?[facts.tests]:[];
  if(plan&&typeof plan.executable==='string'&&Array.isArray(plan.arguments)){
    const name=plan.executable.split(/[\\/]/).pop();
    if(/^(?:g\+\+|gcc|clang\+\+|clang|cl|c\+\+|cc|rustc|javac)(?:\.exe)?$/i.test(name)){facts.compiler=true;detail.push('Compiler');}
    if(plan.executable && plan.arguments.length<=64 && plan.arguments.every(arg=>typeof arg==='string')){
      const n=plan.arguments.length;
      facts.argumentCount=n===0?'No arguments':n===1?'1 argument':n+' arguments';
      detail.unshift(facts.argumentCount);
    }
    if(repeatsProgram(plan))detail.push('First argument repeats the program name');
  }
  if(Number.isSafeInteger(outcome.elapsed_ms))detail.push(outcome.elapsed_ms+' ms');
  facts.detail=detail.join(' · ');
  return facts;
}
function flagRecordedOutcomes(facts,flag){
  flag(facts.filter(f=>f.emptyTests).length,'command with no tests run','commands with no tests run');
  flag(facts.filter(f=>f.checkFailed).length,'failed browser check','failed browser checks','process-interrupted');
  flag(facts.filter(f=>f.interrupted).length,'interrupted command','interrupted commands','process-interrupted');
  flag(facts.filter(f=>f.testFailure&&!f.commandFailed).length,
    'command with failing tests','commands with failing tests','process-interrupted');
  flag(facts.filter(f=>f.incompleteTests).length,
    'command with skipped or todo tests','commands with skipped or todo tests');
  flag(facts.filter(f=>f.cancelledTests).length,
    'command with cancelled tests','commands with cancelled tests','process-interrupted');
}
const noExitAfterEdit='No command exit recorded after the latest edit in this turn.';
const noExitAfterCompiler='Compiler exited 0 after the latest edit. No later command exit recorded in this turn.';
function recoveryTiming(actions){
  const facts=actions.map(([id])=>operationRows.get(id).facts);
  const reports=testOrderNotice(facts);
  // Use the same snapshot order as the actions list. A compiler exit alone
  // does not establish that the requested program was tested.
  const edit=facts.findLastIndex(f=>f.changed);
  if(edit<0||facts.some(f=>f.unresolved||f.interrupted))return reports;
  const exit=facts.findLastIndex(f=>Number.isSafeInteger(f.exit));
  if(exit<edit)return [reports,noExitAfterEdit].filter(Boolean).join('\n');
  const last=facts[exit];
  if(last.compiler&&last.exit===0&&!last.commandFailed&&!last.testRatio)
    return [reports,noExitAfterCompiler].filter(Boolean).join('\n');
  return reports;
}
function recoverySummary(actions){
  const facts=actions.map(([id])=>operationRows.get(id).facts);
  const parts=[];
  const tally=(n,one,many)=>{if(n)parts.push(n+' '+(n===1?one:many));};
  tally(facts.filter(f=>f.changed).length,'file change recorded','file changes recorded');
  flagRecordedOutcomes(facts,tally);
  tally(facts.filter(f=>f.exit===0).length,'command exited 0','commands exited 0');
  tally(facts.filter(f=>f.exit>0).length,'command exited nonzero','commands exited nonzero');
  const next=facts.some(f=>f.unresolved)?'Check unresolved outcomes in Activity before retrying.':
    'Review saved results before repeating any action.';
  return [parts.join(' · '),next].filter(Boolean).join('. ');
}
const recoveryLead='Continue the unfinished work from the interrupted turn. Check the current workspace first. '+
  'Preserve existing changes and do not repeat completed actions. ';
const recoveryDivider='\n\nOriginal request\n';
const cancelledCommandNotice='The pending command was cancelled before approval. Verify the current files before proposing it again.';
function recoveryTask(text){
  // Replace only complete generated summaries. Preserve any added instructions.
  const count=/^[1-9]\d* (?:file changes? recorded|failed browser checks?|interrupted commands?|commands? with (?:failing tests|no tests run|cancelled tests|skipped or todo tests)|commands? exited (?:0|nonzero))$/;
  const end='. Review saved results before repeating any action.';
  while(text.startsWith(recoveryLead)){
    const split=text.indexOf(recoveryDivider,recoveryLead.length);
    if(split<0)break;
    let header=text.slice(recoveryLead.length,split);
    if(header.endsWith('\n'+cancelledCommandNotice)){
      const plan=header.slice(0,-cancelledCommandNotice.length-1).match(/\nLast plan \(intent only\) · ([1-8]) of ([2-8]) · ([^\n]+)$/);
      if(!plan)break;
      const phases=plan[3].split(' → ');
      if(phases.length!==Number(plan[2])-Number(plan[1])+1||
         !phases.every(label=>[...workPhases.values()].includes(label)))break;
      header=header.slice(0,plan.index);
    }
    for(const notice of [noExitAfterEdit,noExitAfterCompiler]){
      if(header.endsWith('\n'+notice)){
        header=header.slice(0,-notice.length-1);
        break;
      }
    }
    const summary=header.replace(
      /\n(?:All test reports predate the latest edit|Test reports before the latest edit · [1-9]\d* of [1-9]\d*)$/,'');
    if(!summary.endsWith(end)||!summary.slice(0,-end.length).split(' · ').every(part=>count.test(part)))break;
    const task=text.slice(split+recoveryDivider.length);
    if(!task.trim()||task.trimStart().startsWith('/'))break;
    text=task;
  }
  return text;
}
function followUpText(){
  const source=failedPrompts.get(failedRun);
  if(!source?.followUp||source.key!==draftKey||byId('runs').value!==failedRun||
     failedActionList?.dataset.followUp!=='true')return;
  let actions=recordedActions(failedRun);
  let resume='';
  if(failedActionList.dataset.restart==='true'){
    if(workOwner!==failedRun||!workTerminal||!workPosition)return;
    const items=currentOperations.filter(item=>item.run_id===failedRun);
    if(items.length!==actions.length)return;
    const pending=items.at(-1);
    // Recovery cancels proposals without dispatch. Never treat an approved,
    // executing, uncertain or otherwise unverified command as unstarted.
    if(pending?.tool!=='run_process'||pending.state!=='cancelled'||pending.decision_actor||
       (pending.result_json!=='{}'&&!restartBeforeDispatch(pending))||actions.at(-1)?.[0]!==pending.id)return;
    actions=actions.slice(0,-1);
    const {steps,current}=workPosition;
    const remaining=steps.slice(current-1).map(step=>workPhases.get(step)).join(' → ');
    resume='\nLast plan (intent only) · '+current+' of '+steps.length+' · '+remaining+
      '\n'+cancelledCommandNotice;
  }
  // Keep tool strings, paths and provider messages out of the next request.
  if(!actions.length||!actions.every(([id])=>{
    const f=operationRows.get(id).facts;
    return !f.unresolved&&(f.changed||Number.isSafeInteger(f.exit));
  }))return;
  const timing=recoveryTiming(actions);
  const text=recoveryLead+recoverySummary(actions)+(timing?'\n'+timing:'')+resume+recoveryDivider+recoveryTask(source.text);
  if(text.length<=262144)return text;
}
function syncFollowUp(){
  const old=byId('draft-follow-up'),text=followUpText();
  if(!text){old?.remove();return;}
  if(old)return;
  const button=node('button','Draft follow-up'),run=failedRun;
  button.id='draft-follow-up';button.type='button';
  button.disabled=!!pendingSelection;
  button.title='Prepare a draft with the original task and saved outcome counts. Review it before sending.';
  button.onclick=()=>{
    if(!button.isConnected||failedRun!==run||pendingPrompt)return;
    const current=followUpText();
    if(!current)return;
    if(!draftAvailable()){
      byId('status').textContent='Your draft is kept. Finish or clear it before preparing a follow-up.';
      return;
    }
    restoreFailedText(current,failedRetryAt);
    byId('status').textContent='Follow-up drafted. Review saved actions and adjust the remaining work before sending.';
  };
  (byId('edit-failed-prompt')||failedActionList).before(button);
}
function syncFailedActions(){
  if(!failedRun||!failedActionList)return;
  syncTimeoutRecovery();
  const actions=recordedActions(failedRun);
  const signature=JSON.stringify(actions.map(([id,label])=>[id,label,operationRows.get(id).facts]));
  if(failedActionKey===signature){syncFollowUp();return;}
  failedActionKey=signature;
  // Operation snapshots can arrive after the failure, including on reload.
  // A missing final reply does not undo previously confirmed changes.
  if(failedActionList.dataset.emptyReply==='true'){
    const changes=actions.filter(([id])=>operationRows.get(id).facts.changed).length;
    const count=changes+(changes===1?' file change':' file changes');
    byId('run-failure').querySelector('h4').textContent=changes?
      'Run failed after '+count:'Selected run failed';
    byId('failure-notice').querySelector('span').textContent=changes?
      'Empty final reply · '+count+' recorded':'Incomplete model reply';
  }
  const reason=byId('run-failure').querySelector('[data-execution-fallback]');
  if(reason){
    const last=actions.at(-1);
    reason.textContent=last&&operationRows.get(last[0]).facts.browserDispatchBlocked
      ?browserDispatchMessage()
      :reason.dataset.executionFallback;
  }
  failedActionList.replaceChildren();failedActionList.hidden=!actions.length;
  if(!actions.length){syncFollowUp();return;}
  if(failedActionList.dataset.requestTimeout==='true')
    failedActionList.append(node('p','Review the recorded actions before sending a follow-up prompt for the remaining work.'));
  failedActionList.append(node('strong','Recorded actions in this run'));
  const summary=recoverySummary(actions);
  failedActionList.append(node('p',summary));
  const timing=recoveryTiming(actions);
  if(timing)failedActionList.append(node('p',timing));
  appendRecordedActions(failedActionList,failedRun,actions);
  const copy=node('button','Copy recovery report'),run=failedRun;
  copy.type='button';copy.id='copy-recovery-report';
  copy.title='Copy saved outcomes locally. Excludes command arguments and output.';
  copy.onclick=()=>{
    if(!copy.isConnected||failedRun!==run||byId('runs').value!==run||failedActionKey!==signature)return;
    const lines=actions.map(([id,label],i)=>[String(i+1)+'. '+label,operationRows.get(id).facts.detail].filter(Boolean).join(' · '));
    const text=[failedActionList.dataset.reason,byId('turn-deadline-note')?.textContent,summary,timing,...lines].filter(Boolean).join('\n');
    if(text.length<=1048576)requestCopy(copy,text);
    else byId('status').textContent='Report too large to copy. Review the individual actions.';
  };
  failedActionList.append(copy);
  syncFollowUp();
}
function appendRecordedActions(target,runId,actions){
  const list=node('ol');
  const reviewed=new Set();
  for(const [id,label] of actions){
    const row=node('li'),button=node('button','Review');
    button.type='button';button.setAttribute('aria-label','Review action '+(list.childElementCount+1)+' · '+label);
    button.onclick=()=>{
      const current=operationRows.get(id);
      if(!button.isConnected||!current||current.runId!==runId||byId('runs').value!==runId)return;
      byId('details-activity')?.click();
      revealSection(current.section);
      current.section.tabIndex=-1;
      current.section.focus({preventScroll:true});
      current.section.scrollIntoView?.({block:'start',behavior:'auto'});
    };
    const receipt=node('bdi',label);
    const facts=operationRows.get(id).facts;
    if(target!==failedActionList&&facts.argumentCount)
      receipt.append(node('span',' · '+facts.argumentCount,'argument-count'));
    if(target!==failedActionList&&facts.tests)
      receipt.append(node('br'),node('span',facts.tests,'reported-tests'));
    row.append(receipt,document.createTextNode(' '),button);
    if(target===failedActionList&&facts.reviewPath&&!reviewed.has(facts.reviewPath)&&
       facts.reviewWorkspace&&facts.reviewWorkspace===renderedWorkspace){
      const path=facts.reviewPath,key=draftKey;
      reviewed.add(path);
      const review=node('button','Draft read-only review');
      review.type='button';
      review.setAttribute('aria-label','Draft read-only review of '+path);
      review.title='Prepare a new request to inspect the current file. Nothing is sent automatically.';
      review.onclick=()=>{
        if(!review.isConnected||key!==draftKey||failedRun!==runId||pendingPrompt||
           byId('runs').value!==runId||facts.reviewWorkspace!==renderedWorkspace||
           operationRows.get(id)?.facts.reviewPath!==path)return;
        if(!draftAvailable()){
          byId('status').textContent='Your draft is kept. Finish or clear it before preparing a review.';
          return;
        }
        restoreFailedText('Review `'+path+'`. Summarize the current implementation and flag any unfinished work. Read only, no commands or edits.');
        byId('status').textContent='Read-only review drafted. Check the file path before sending.';
      };
      row.append(document.createTextNode(' '),review);
    }
    const detail=target===failedActionList&&operationRows.get(id).facts.detail;
    if(detail)row.append(node('div',detail,'inspection-note'));
    if(target===failedActionList)for(const [channel,total] of facts.savedEndings||[])
      savedEnding(row,id,runId,channel,total);
    list.append(row);
  }
  target.append(list);
}

// Operation pages belong to the selected run. Anchor them only to an
// unambiguous saved reply, final denial or cancelled turn boundary.
const completedCards=new Map();
const providerSummaries=new Map();
function bindProviderSummary(turn,summary,prefix){
  const reason=turn.failure_reason;
  if(reason!=='provider_failure'&&reason!=='deadline')return;
  providerSummaries.set(turn.run_id,{summary,prefix,reason});
  updateProviderSummary(turn.run_id);
}
function updateProviderSummary(runId){
  const row=providerSummaries.get(runId),fact=modelRequestFacts.get(runId);
  if(!row)return;
  if(row.reason==='deadline'){
    if(fact?.terminalTimeout&&fact.requestTimeoutMessage)
      row.summary.textContent=row.prefix+fact.requestTimeoutMessage;
    return;
  }
  if(!fact?.protocol||!fact.terminalProtocol)return;
  const label=streamFailureLabels.get(fact.providerErrorCode);
  if(label)row.summary.textContent=row.prefix+label;
}
let completedPanel,completedSignature;
function clearCompletedActions(){
  completedPanel?.remove();
  completedPanel=completedSignature=undefined;
  completedCards.clear();
  providerSummaries.clear();
}
function syncCompletedActions(){
  syncTurnResult();
  const runId=byId('runs').value,card=completedCards.get(runId);
  const actions=card?.isConnected?recordedActions(runId):[];
  const facts=actions.map(([id])=>operationRows.get(id).facts);
  const rerun=actions.length?rerunNotice(runId):'';
  const signature=JSON.stringify([runId,actions,facts,rerun]);
  if(signature===completedSignature)return;
  completedPanel?.remove();
  completedPanel=undefined;completedSignature=signature;
  if(!actions.length)return;
  const compact=actions.length>3;
  completedPanel=node(compact?'details':'section',undefined,'completed-actions');
  const heading=node(compact?'summary':'strong','Recorded actions · '+actions.length);
  // Count attempts separately. A later success can cover a different test suite.
  const flag=(n,one,many,style)=>{
    if(n)heading.append(node('span',' · '+n+' '+(n===1?one:many),style));
  };
  flag(facts.filter(f=>f.commandFailed).length,'failed command','failed commands','process-interrupted');
  flag(facts.filter(f=>f.nonzeroExit).length,'nonzero exit','nonzero exits','process-interrupted');
  flagRecordedOutcomes(facts,flag);
  if(rerun)heading.append(node('span',' · '+rerun,'command-rerun'));
  const timing=testOrderNotice(facts);
  if(timing)heading.append(node('span',' · '+timing));
  if(facts.some(f=>f.lostServer))
    heading.append(node('span',' · Server status unknown after restart. Check the port before relying on an earlier HTTP result.','process-interrupted'));
  completedPanel.append(heading);
  appendRecordedActions(completedPanel,runId,actions);
  if(card.classList.contains('turn-denial'))card.after(completedPanel);
  else if(card.classList.contains('turn-usage'))card.before(completedPanel);
  else card.prepend(completedPanel);
}
function incompleteReplyMessage(code,state){
  if(code==='empty'){
    const detail=state==='missing'?'The final model reply omitted the content field.':
      state==='null'?'The final model reply had null content.':
      state==='empty'?'The final model reply contained an empty string.':
      state==='whitespace'?'The final model reply contained only whitespace.':
      'The final model request returned no usable text.';
    return detail+' Output tokens can still count toward usage. xMind executed nothing from this reply. Review earlier actions before retrying.';
  }
  if(code==='output_limit')return 'The model reached its output limit. xMind skipped the incomplete action. Review earlier actions and ask for a smaller change.';
  if(code==='invalid_action')return 'Invalid action. The model returned a malformed proposal after a retry. xMind skipped it. Check earlier actions in Activity before trying again.';
  if(code==='missing_plan')return 'The model did not submit the required plan after a retry. xMind stopped before starting the planned work.';
  if(code==='invalid_edit')return 'The model sent a malformed edit. xMind skipped that edit. Check earlier changes in Activity, then ask for one smaller edit.';
  if(retryErrors.has(code))return retryErrors.get(code)+'. xMind skipped this proposal. Review earlier actions and ask for one step at a time.';
  return 'The model returned an empty or incomplete reply even after a retry. xMind did not execute the incomplete action. Check earlier tool results before trying again.';
}
function browserDispatchMessage(){
  return turnStopLabels.get('browser_dispatch_blocked')+' Check earlier actions in Activity and confirm the tab in Settings → Browser use before retrying.';
}
function failureSummary(data,timing){
  if(data?.protocol_error_code==='chat_action_unavailable')return 'Requested tool unavailable';
  const status=data?.status;
  if(data?.reason==='provider_http_error'&&Number.isInteger(status)&&status>=400&&status<=599){
    const label=providerHttpLabel(status,data.provider_error_code)||
      (status===401?'Authentication failed':status===502?'Bad gateway':
       status===503?'Service unavailable':status===504?'Gateway timed out':'Provider error');
    return label+' · HTTP '+status+(timing?' · Request '+duration(timing.elapsed):'');
  }
  switch(data?.reason){
    case 'provider_timeout':return 'Model request timed out';
    case 'provider_transport_error':return 'Provider connection failed';
    case 'provider_incomplete_action':return 'Incomplete model reply';
    case 'agent_timeout':case 'deadline':return 'Run time limit reached';
    case 'process_timeout_uncertain':return 'Command timed out · Check changes';
    case 'process_effect_uncertain':return 'Command outcome unknown';
    case 'file_version_conflict':return 'File version conflict';
    case 'command_input_changed':return 'Command input changed';
    case 'server_restart':return 'Run interrupted by restart';
    default:return 'Selected run failed';
  }
}
function runFailure(data,runId,seq){
  const selected=byId('runs').value;
  if(selected&&runId&&selected!==runId)return;
  clearPromptLookup();failedRun=runId;failedActionKey=failedRetryAt=undefined;
  const card=byId('run-failure');card.replaceChildren();card.hidden=false;byId('empty').hidden=true;
  card.append(node('h4','Selected run failed'));
  if(data?.reason==='provider_timeout'&&['idle','deadline'].includes(data.timeout_kind)){
    const note=node('p');note.id='turn-deadline-note';note.hidden=true;
    note.dataset.limit=String(data.timeout_kind==='idle'?data.idle_ms:data.deadline_ms);
    note.dataset.timeout=data.timeout_kind;
    note.dataset.output=typeof data.received_output==='boolean'?String(data.received_output):'unknown';
    note.dataset.silentStream=String(data.received_output===false&&data.response_format==='stream'&&!validCount(data.first_token_ms));
    if(validCount(data.elapsed_ms))note.dataset.elapsed=String(data.elapsed_ms);
    card.append(note);
  }
  showInterruptedReply(card,runId,data);
  const observed=modelRequestFacts.get(runId);
  if((data?.reason==='provider_failure'||(data?.reason==='dispatch_error'&&observed?.emptyStop&&observed.closed))&&
     observed?.protocol&&seq>observed.seq){
    observed.terminalProtocol=true;
    updateProviderSummary(runId);
    data={reason:'model_protocol_error',protocol_error_code:observed.providerErrorCode};
  }
  if(data?.reason==='provider_failure'&&observed?.availability)
    data={reason:'provider_http_error',status:observed.status,provider_error_code:observed.providerErrorCode,retry_at_ms:observed.retryAtMs};
  const status=data?.status;
  // Show only the final request's verified duration. Older replies can share its status.
  const timing=data?.reason==='provider_http_error'&&observed?.status===status&&status>=400&&
    Number.isSafeInteger(seq)&&seq>observed?.seq?observed.timing:undefined;
  const notice=byId('failure-notice'),label=notice.querySelector('span');
  label.setAttribute('role','status');
  if(data?.reason==='deadline'&&observed?.requestTimeoutMessage){
    observed.terminalTimeout=true;
    updateProviderSummary(runId);
    label.textContent='Model request timed out';
  }else label.textContent=failureSummary(data,timing);
  notice.hidden=false;
  const protocolFailure=data?.reason==='model_protocol_error'||data?.reason==='provider_protocol_error';
  const streamMessage=protocolFailure&&chatStreamMessages.get(data.protocol_error_code);
  card.append(node('p',localServerFailure(data)??(data?.reason==='provider_incomplete_action'
    ?incompleteReplyMessage(data.action_error,data.content_state)
    :data?.reason==='browser_tab_unavailable'
    ?'No browser tab is shared with this session. Select a tab in Settings → Browser use and send a new request.'
    :data?.reason==='browser_binding_changed'
    ?'Browser access changed during this turn. Check earlier actions in Activity, confirm the tab in Settings → Browser use and send a new request.'
    :data?.reason==='browser_results_unavailable'
    ?turnStopLabels.get(data.reason)+' Review the search page in a visible browser. In Settings → Browser use, turn off “Run without a window” when starting a browser.'
    :data?.reason==='browser_challenge'
    ?turnStopLabels.get(data.reason)+' Review the page in a visible browser. After verification, select the tab in Settings → Browser use and send a new request.'
    :data?.reason==='browser_origin_changed'
    ?turnStopLabels.get(data.reason)+' Check the destination in your browser. If you trust it, select the tab again in Settings → Browser use and send a new request.'
    :data?.reason==='browser_dispatch_blocked'
    ?browserDispatchMessage()
    :data?.reason==='browser_evidence_missing'
    ?'The model did not verify the result in this turn. Check earlier actions in Activity before requesting a fresh browser snapshot.'
    :data?.reason==='read_evidence_missing'
    ?turnStopLabels.get(data.reason)+' Check the paths and offsets in Activity before continuing.'
    :data?.reason==='command_evidence_missing'
    ?turnStopLabels.get(data.reason)+' Review earlier actions in Activity before retrying the command.'
    :data?.reason==='desktop_status_unavailable'
    ?'Desktop status is unavailable in this runtime. Access was not checked.'
    :streamMessage
    ?streamMessage+' xMind discarded this response. Check earlier tool results before trying again.'
    :data?.reason==='git_checkout_changed'
    ?turnStopLabels.get(data.reason)+' This file change was stopped. Check the branch, revision and local Git configuration before requesting a new proposal.'
    :data?.reason==='repository_guidance_changed'
    ?turnStopLabels.get(data.reason)+' Review the current instructions and earlier actions before requesting a new proposal.'
    :data?.reason==='repository_guidance_unavailable'
    ?turnStopLabels.get(data.reason)+' Check that it is a regular UTF-8 file with no links, at most 16 KiB.'
    :data?.reason==='skill_guidance_changed'
    ?turnStopLabels.get(data.reason)+' Check earlier tool results and refresh Skills before trying again.'
    :data?.reason==='skill_guidance_unavailable'
    ?turnStopLabels.get(data.reason)+' Refresh Skills and repair or remove the unavailable attachment.'
    :data?.reason==='provider_http_error'&&status===400&&data.provider_error_code==='context_length_exceeded'
    ?'The request exceeded the model context limit (HTTP 400). Reduce attached context or choose a model with a larger context window. Review earlier actions before retrying.'
    :data?.reason==='provider_http_error'&&status===404
    ?'The model provider could not find the selected model or endpoint (HTTP 404). Choose another discovered model or check the provider route.'
    :data?.reason==='provider_http_error'&&status===503&&data.provider_error_code==='service_unavailable'
    ?'The provider reported a service outage (HTTP 503). Check service readiness and review earlier tool outcomes before retrying.'
    :data?.reason==='provider_http_error'&&status===503&&data.provider_error_code==='model_unavailable'
    ?'The selected model is unavailable (HTTP 503). Check provider readiness or select a different model.'
    :data?.reason==='provider_http_error'&&status===501&&data.provider_error_code==='unsupported_capability'
    ?'This model lacks a requested capability (HTTP 501). Check support for streaming and tool calls.'
    :data?.reason==='provider_http_error'&&status===429&&data.provider_error_code==='concurrency_limit_exceeded'
    ?'The provider reached its concurrency limit (HTTP 429). Wait for another request to finish and review earlier tool outcomes before retrying.'
    :data?.reason==='provider_http_error'&&status===429&&data.provider_error_code==='insufficient_quota'
    ?'The model provider refused this request because its quota is exhausted (HTTP 429). Check the provider account quota or budget before starting another run. Recorded tool outcomes are preserved.'
    :data?.reason==='provider_http_error'&&status===401
    ?'Provider authentication failed (HTTP 401). Check the selected provider and its key in Settings.'
    :data?.reason==='provider_http_error'&&status===403
    ?'The provider denied access (HTTP 403). Check project and model permissions.'
    :data?.reason==='provider_http_error'&&status===429
    ?'The model provider returned HTTP 429. '+(data.provider_error_code==='rate_limit_exceeded'
      ?'A rate limit was reached.':'Check provider limits for this project.')+' Review earlier tool outcomes before retrying.'
    :data?.reason==='provider_http_error'&&status===503
    ?'Model service unavailable (HTTP 503). Check provider readiness and earlier tool outcomes before retrying.'
    :data?.reason==='provider_http_error'&&Number.isInteger(status)&&status>=100&&status<=599
    ?'The model provider returned HTTP '+status+'. This run stopped before completing its response.'
    :data?.reason==='provider_protocol_error'
    ?'The model returned an empty or invalid response. xMind could not use it. Check earlier tool results before trying again.'
    :data?.reason==='provider_transport_error'
    ?(data.native_error===12030?'The provider connection was reset while receiving the response (WinHTTP 12030).':data.native_error===12029?'xMind could not connect to the model provider (WinHTTP 12029).':'The connection to the model provider failed while sending or reading the response.')+' This run stopped. Review recorded tool outcomes before trying again.'
    :data?.reason==='provider_timeout'
    ?providerTimeoutMessage(data)
    :data?.reason==='server_restart'
    ?'The xMind backend restarted before this turn finished. Pending approvals were cancelled. Earlier actions may have changed files or started services. Review the recorded results in Activity before continuing.'
    :data?.reason==='incompatible_provider_history'
    ?'xMind stopped this request before contacting the provider: this conversation contains provider-specific history that the selected model cannot use. The saved provider key was not the cause. Start a new conversation to use this model, or switch back to the model used for this history. The recorded history is preserved.'
    :data?.reason==='context_binding_changed'
    ?'This conversation’s saved model context belongs to a different backend or provider configuration. Start a new conversation with the current configuration. The recorded history is preserved.'
    :data?.reason==='context_unavailable'
    ?'The backend could not prepare this conversation’s saved model context. Start a new conversation to retry with the current backend. The recorded history is preserved.'
    :data?.reason==='execution_budget_exhausted'
    ?'This run reached its execution budget. Completed edits and command results remain saved. Review the recorded outcomes, then send a follow-up prompt for the remaining work.'
    :data?.reason==='model_turn_limit'
    ?'This run reached its model turn limit. Completed edits and command results remain saved. Review the recorded outcomes, then send a follow-up prompt for the remaining work.'
    :data?.reason==='deadline'
    ?(observed?.requestTimeoutMessage??'A time limit was reached before this run completed. Review the recorded edits and command results before sending a follow-up prompt for the remaining work.')
    :data?.reason==='agent_timeout'
    ?'This run reached its time limit before completing. Review the recorded edits and command results before sending a follow-up prompt for the remaining work.'
    :data?.reason==='worker_exit'
    ?'The worker exited before returning a result. Check Activity for saved commands and file changes. Review any uncertain effects before trying again.'
    :data?.reason==='dispatch_error'
    ?'A worker request failed before this run could finish. Completed edits and command results remain saved. Review the recorded activity and outcomes before sending a follow-up prompt.'
    :data?.reason==='workspace_effect_uncertain'
    ?'An earlier operation has an uncertain outcome. xMind blocked this action before it started. Review the recorded results in Activity for the earlier run and check the affected files or external service before trying again.'
    :data?.reason==='process_timeout_uncertain'
    ?turnStopLabels.get(data.reason)+' Review the recorded command output in Activity and inspect the workspace before acknowledging possible effects. xMind will not retry the command automatically.'
    :data?.reason==='process_effect_uncertain'
    ?'A command ended without a confirmed outcome, so this run stopped. It may already have changed files or started a service. Review the recorded command outcome and check the workspace before running it again.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='responses_server_error'
    ?'The model provider reported a server error. This run stopped before completing its response. Review recorded tool outcomes before trying again.'
    :data?.reason==='command_input_changed'
    ?'A command input appeared, changed or became unavailable. The command did not start. Review earlier changes in Activity and ask xMind to reread the file before trying again.'
    :data?.reason==='file_version_conflict'
    ?'The file changed or was busy. xMind stopped before applying this change and skipped the remaining actions. Check earlier changes in Activity, then ask xMind to reread the current file before editing.'
    :data?.reason==='repeated_edit_conflict'
    ?'The same edit failed to match three times. None of those attempts changed the file. xMind stopped and skipped the remaining actions. Review earlier changes in Activity and specify the surrounding lines before retrying.'
    :data?.reason==='repeated_read'
    ?'The model read the same unchanged page or sequence of pages four times in a row. xMind stopped and skipped the remaining actions. Check the files and line ranges in Activity before continuing.'
    :data?.reason==='repeated_command'
    ?'The model kept requesting the same command. xMind skipped the repeats and stopped. Review the previous output in Activity. To run it again, send a new request.'
    :data?.reason==='attachment_required'
    ?'No file was attached to this turn. Attach the requested workspace file and send again. No model request was sent.'
    :data?.reason==='requested_source_unavailable'
    ?'xMind could not read the requested source file. Check the relative path, file size and workspace access. No model request was sent.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='responses_output_token_limit'
    ?'The model provider reached its output token limit. This response is incomplete; partial tool requests were not executed.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='responses_content_filter'
    ?'The model provider stopped this response with its content filter. Partial tool requests were not executed.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='responses_rate_limit'
    ?'The model provider reported a rate limit. This run stopped before completing its response. Try again when provider capacity is available.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='anthropic_overloaded_error'
    ?'The Claude API is temporarily overloaded. This run stopped before completing its response; retry when capacity is available.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='anthropic_rate_limit_error'
    ?'The Claude API reported a rate limit. This run stopped before completing its response.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='anthropic_server_error'
    ?'The Claude API reported a server error. This run stopped before completing its response.'
    :data?.reason==='model_protocol_error'&&data.protocol_error_code==='anthropic_stream_error'
    ?'The Claude stream ended with an error. Incomplete tool calls from this response were discarded.'
    :data?.reason==='model_protocol_error'
    ?'The model response could not be validated, so this run stopped. Review the recorded tool outcomes before starting another run.'
    :turnStopLabels.get(data?.reason)??'Execution failed. Inspect the selected run activity for the recorded reason.')));
  if(data?.reason==='file_version_conflict'){
    const action=new Map([['delete','Delete created file'],['recreate','Recreate deleted file'],
      ['restore','Restore previous contents']]).get(data.restore_action);
    const path=data.restore_path;
    if(action&&typeof path==='string'&&path.length<=4096&&!/[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(path)&&
        path.split('/').every(part=>part&&part!=='.'&&part!=='..'))
      card.append(node('p',action+' · '+path,'restore-conflict'));
  }
  if(data?.reason==='agent_execution_failed')
    card.lastElementChild.dataset.executionFallback=card.lastElementChild.textContent;
  if(data?.reason==='provider_failure'&&observed?.status>=400){
    card.append(node('p','Last recorded provider response: HTTP '+observed.status+'.'));
    if(observed.providerErrorCode==='context_length_exceeded')
      card.append(node('p','The model rejected this request because it exceeds the context limit. Choose a model with a larger context window for this task.'));
  }
  if((data?.reason==='provider_failure'&&observed?.providerErrorCode==='unsupported_capability')||
    (data?.reason==='provider_http_error'&&status===501&&data.provider_error_code==='unsupported_capability'))
    card.append(node('p','The model provider rejected a capability required for this run.'));
  if(protocolFailure&&data.protocol_error_code==='chat_action_unavailable'&&document.querySelector('.browser-use')){
    const connect=node('button','Browser connections');connect.type='button';
    connect.onclick=()=>{
      const panel=document.querySelector('.browser-use');
      openSettings(panel);panel.open=true;panel.scrollIntoView({block:'nearest'});
    };
    card.append(connect);
  }
  if(protocolFailure&&protocolDiagnosticCodes.has(data.protocol_error_code)){
    const detail=node('details');detail.append(node('summary','Recorded model protocol diagnostic'),node('pre',data.protocol_error_code));card.append(detail);
  }
  if(data?.reason==='provider_http_error'){
    if(timing){
      const {elapsed,end}=timing;
      const utc=new Date(end).toISOString().replace('T',' ').replace('Z',' UTC');
      card.append(node('p','Model request took '+duration(elapsed)+' · Finished '+utc,'inspection-note'));
    }
    const retry=providerRetryTime(status,data.provider_error_code,data.retry_at_ms);
    if(retry&&data.retry_at_ms>Date.now())failedRetryAt=data.retry_at_ms;
    if(retry)card.append(node('p','Retry after '+retry+' (local time), as requested by the provider. No automatic retry is scheduled.'));
    const fields=[
      ['Type','provider_error_type',['invalid_request_error','authentication_error','permission_error','rate_limit_error','server_error','insufficient_quota']],
      ['Code','provider_error_code',['unsupported_parameter','unsupported_value','invalid_value','missing_required_parameter','model_not_found','model_unavailable','unsupported_capability','invalid_api_key','insufficient_quota','context_length_exceeded','rate_limit_exceeded',...(status===503?['service_unavailable']:[]),...(status===429?['concurrency_limit_exceeded']:[]),'NOT_FOUND','PERMISSION_DENIED','INVALID_ARGUMENT','UNAUTHENTICATED','RESOURCE_EXHAUSTED','FAILED_PRECONDITION','UNAVAILABLE','DEADLINE_EXCEEDED']],
      ['Parameter','provider_error_param',['model','messages','tools','tool_choice','n','stream','stream_options','stream_options.include_usage','max_completion_tokens','max_tokens','temperature','top_p','reasoning_effort','response_format','input','instructions','max_output_tokens']]
    ],lines=[];
    for(const [label,key,allowed] of fields)if(allowed.includes(data[key]))lines.push(label+': '+data[key]);
    if(timing&&observed.providerRequestId)lines.push('Provider request ID: '+observed.providerRequestId);
    if((timing||lines.length)&&Number.isInteger(status)&&status>=400&&status<=599){
      // Copy only validated fields. The rest of the card can contain source
      // paths, partial replies and details of earlier tool calls.
      const report=['HTTP '+status];
      if(timing)report.push('Finished UTC: '+new Date(timing.end).toISOString(),'Duration: '+timing.elapsed+' ms');
      const text=report.concat(lines).join('\n');
      const detail=node('details'),copy=node('button','Copy diagnostics');
      copy.type='button';
      copy.onclick=()=>requestCopy(copy,text);
      detail.append(node('summary','Recorded provider diagnostics'),node('pre',text),copy);
      card.append(detail);
    }
  }
  if(selectedRead&&selectedRead.run===runId&&selected===runId&&Number.isSafeInteger(seq)&&selectedRead.seq<seq&&
     ['provider_http_error','provider_timeout','provider_failure','provider_incomplete_action','agent_timeout'].includes(data?.reason))
    card.append(node('p',selectedRead.label));
  failedActionList=node('section');failedActionList.hidden=true;
  // Drafting is local. The user reviews confirmed actions before choosing
  // whether to send. Preserve the normal auth, policy and quota guidance.
  failedActionList.dataset.requestTimeout=String(data?.reason==='deadline'&&!!observed?.requestTimeoutMessage);
  failedActionList.dataset.restart=String(data?.reason==='server_restart');
  failedActionList.dataset.emptyReply=String(data?.reason==='provider_incomplete_action'&&data.action_error==='empty');
  failedActionList.dataset.followUp=String(
    ['server_restart','provider_timeout','provider_incomplete_action','provider_transport_error'].includes(data?.reason)||
    (data?.reason==='provider_http_error'&&[408,500,502,503,504].includes(status)));
  failedActionList.dataset.reason=data?.reason==='provider_timeout'?'Run failed. '+providerTimeoutDetails(data):
    data?.reason==='provider_incomplete_action'?'Incomplete model response. Run failed.':'Run failed.';
  failedActionList.id='failure-actions';card.append(failedActionList);syncFailedActions();syncFailedPrompt();
  card.append(node('p','This is a backend execution result. Select another run above to inspect its outcome.','inspection-note'));
  if(live){flushMarkdown(live.querySelector('.message-body'));live.classList.remove('streaming');}
}
function providerTimeoutMessage(data){
  return providerTimeoutDetails(data)+' Check earlier tool results in Activity before retrying a smaller step.';
}
function providerTimeoutDetails(data){
  const idle=data.timeout_kind==='idle',deadline=data.timeout_kind==='deadline';
  const ms=idle?data.idle_ms:deadline?data.deadline_ms:undefined;
  const duration=Number.isSafeInteger(ms)&&ms>0?' ('+ms/1000+'s)':'';
  const reason=idle?'The provider request stopped making progress':deadline?'The model request reached its time limit':'The model request timed out';
  const result=data.received_output===true?' xMind received partial output and did not execute the unfinished reply.':data.received_output===false?' No model output arrived.':'';
  const phase=data.phase==='request_send'?' while sending the request':
    data.phase==='response_headers'?' while waiting for response headers':
    data.phase==='response_body'?' while reading the response body':'';
  const format=data.response_format==='json'?' The call requested a single JSON response.':'';
  return reason+duration+phase+'.'+format+result;
}
function stream(text){if(!live){live=node('article',undefined,'message assistant streaming');live.hidden=true;live.append(node('div',undefined,'message-body markdown'),node('div',undefined,'metrics response-metrics'));byId('live').append(live);byId('empty').hidden=true;}streamText+=text;queueMarkdown(live.querySelector('.message-body'),streamText);metrics(live.querySelector('.metrics'),{usage:streamUsage});}
// Show the changed range before the complete snapshots. Bound work on large
// files and keep the original bytes available for full review.
function fileDelta(section,before,after,applied,path){
  if(before===after||before.length+after.length>262144)return;
  const lines=text=>text.match(/[^\n]*\n|[^\n]+$/g)||[];
  const a=lines(before),b=lines(after);
  let start=0,left=a.length,right=b.length;
  while(start<left&&start<right&&a[start]===b[start])start++;
  while(left>start&&right>start&&a[left-1]===b[right-1]){left--;right--;}
  const delta=node('div',undefined,'file-delta');
  // Report a textual change only. A shell can disable errexit intentionally
  // when testing failures, but that also affects subsequent success cases.
  if(/\.(?:sh|bash|zsh)$/i.test(path)){
    const disables=lines=>lines.filter(line=>/^set[ \t]+(?:\+e|\+o[ \t]+errexit)(?:[ \t]+(?:#.*)?)?\r?\n?$/.test(line)).length;
    if(disables(b)>disables(a))delta.append(node('p',
      'A new line can disable exit on error. Check that the script still detects unexpected failures.','warning'));
    const gnuStat=lines=>lines.filter(line=>/^(?:[ \t]*stat|[^#\n]*?\$\(stat)[ \t]+(?:-c(?:%|[ \t])|--format[= \t])/.test(line)).length;
    if(gnuStat(b)>gnuStat(a))delta.append(node('p',
      'A new line uses GNU stat formatting. The macOS stat utility rejects these flags. For an empty file check, use the shell’s -s test.','warning'));
  }
  const count=n=>n+(n===1?' line':' lines');
  // Two nearby replacements can surround unchanged code. Count aligned
  // changes explicitly so review doesn't mark that code as removed and added.
  const changed=[];
  if(left===right){
    for(let i=start;i<left&&changed.length<=12;i++)if(a[i]!==b[i])changed.push(i);
  }
  const separate=changed.length>0&&changed.length<=12&&changed.length<left-start;
  delta.append(node('strong',separate?changed.length+' changed lines':
    'Line '+(start+1)+' · Changed range · '+count(left-start)+' → '+count(right-start)));
  // Report a textual change only. An assertion count cannot prove coverage.
  const assertionLines=lines=>lines.reduce((total,line)=>total+
    Number(/^\s*(?:assert(?:\s|[.(!])|(?:expect|REQUIRE|CHECK|(?:EXPECT|ASSERT)_[A-Z_]+)\s*\()/.test(line)),0);
  const oldCount=assertionLines(a),newCount=assertionLines(b);
  if(newCount<oldCount)delta.append(node('p','Assertion lines decreased from '+oldCount+' to '+newCount+
    '. Check whether the new tests still cover the changed behavior.','warning'));
  // Check both edges of the new block against unchanged neighboring lines.
  // Repetition can be intentional, so warn without altering the proposal.
  boundaries: for(const at of [start,right]){
    for(let n=Math.min(24,right-start,at,b.length-at);n>=2;n--){
      const block=b.slice(at-n,at);
      if(!block.every((line,i)=>line===b[at+i])||block.filter(line=>/\S/.test(line)).length<2)continue;
      delta.append(node('p','Check for duplicate lines. Lines '+(at-n+1)+'–'+at+' repeat at line '+(at+1)+'.','warning'));
      break boundaries;
    }
  }
  const rows=[],exact=[];
  const appendLine=(sign,line,index)=>{
    exact.push({sign,line,index});
    const closed=line.endsWith('\n');
    rows.push(sign+(closed?line.slice(0,-1):line).replace(/\r/g,'\\r'));
    if(!closed)rows.push('\\ No newline at end of file');
  };
  if(separate){
    for(const i of changed){
      rows.push('Line '+(i+1));
      appendLine('- ',a[i],i);appendLine('+ ',b[i],i);
    }
  }else if(left+right-2*start<=512){
    for(const [source,end,sign] of [[a,left,'- '],[b,right,'+ ']])
      for(let i=start;i<end;i++)appendLine(sign,source[i],i);
  }
  const text=rows.join('\n');
  const compact=exact.length<=24&&text.length<=4096;
  if(text&&(compact||(exact.length>24&&text.length<=32768))){
    const comparison=compact?delta:node('details');
    if(!compact){
      comparison.append(node('summary','Compare changed range'));
      delta.append(comparison);
    }
    const renderComparison=()=>{
      comparison.append(node('pre',text));
      // Keep the compact diff readable. A second, reversible view distinguishes
      // a literal backslash from CR, a recipe tab from spaces and LF from EOF.
      const escaped=exact.map(({sign,index,line})=>sign+(index+1)+' '+JSON.stringify(line)
        .replace(/[\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}\p{Zs}]/gu,c=>c===' '?c:
          c.split('').map(unit=>'\\u'+unit.charCodeAt(0).toString(16).padStart(4,'0')).join(''))).join('\n');
      const detail=node('details');
      detail.append(node('summary','Show escaped characters and line numbers'),node('pre',escaped));
      comparison.append(detail);
    };
    if(compact)renderComparison();
    else comparison.addEventListener('toggle',()=>{
      if(comparison.open&&comparison.childElementCount===1)renderComparison();
    });
    // Only offer a contiguous range. Joining separated replacements could
    // silently omit intervening source. Never reconstruct text from the DOM.
    if(compact&&applied&&!separate&&right>start){
      const label=right===start+1?'line '+right:'lines '+(start+1)+'–'+right;
      copyRecordedText(delta,'Copy '+label,b.slice(start,right).join(''));
    }
  }else delta.append(node('p','Large change. Review the complete Before and After snapshots below.'));
  section.append(delta);
}

let copySequence=0;
const pendingCopies=new Map(),copyTimers=new WeakMap();
function requestCopy(button,text){
  if(!button.isConnected)return;
  const ticket=++copySequence;
  button.dataset.copyLabel??=button.textContent;
  pendingCopies.delete(Number(button.dataset.copyTicket));
  window.clearTimeout(copyTimers.get(button));
  pendingCopies.set(ticket,button);
  button.dataset.copyTicket=String(ticket);
  button.setAttribute('aria-live','polite');
  button.textContent='Copying…';
  copyTimers.set(button,window.setTimeout(()=>finishCopy(ticket,null),10000));
  api.postMessage({type:'copy',text,ticket});
}
function finishCopy(ticket,success){
  if(!Number.isSafeInteger(ticket))return;
  const button=pendingCopies.get(ticket);
  pendingCopies.delete(ticket);
  if(!button||!button.isConnected)return;
  window.clearTimeout(copyTimers.get(button));
  delete button.dataset.copyTicket;
  button.textContent=success===true?'Copied':success===false?'Copy failed · retry':'Copy unconfirmed · retry';
  copyTimers.set(button,window.setTimeout(()=>{
    if(button.isConnected)button.textContent=button.dataset.copyLabel;
  },2500));
}
function copyRecordedText(container,label,text){
  if(!text||text.length>1048576)return;
  const button=node('button',label,'copy-recorded');
  button.type='button';
  button.title='Copy from the saved After snapshot. The file may have changed since this edit.';
  button.onclick=()=>{
    requestCopy(button,text);
  };
  container.append(button);
}

// Diagnostic only. Inspect the two recorded snapshots with the bundled
// parser, without project configuration, module resolution or evaluation.
function syntaxReview(section,path,before,after){
  const ext=/\.(?:[cm]?[jt]s|[jt]sx)$/i.exec(path)?.[0].toLowerCase();
  if(!ext)return;
  const note=(message,warn=false)=>section.append(node('p',message,'syntax-review '+(warn?'warning':'inspection-note')));
  if(before.length+after.length>262144)return note('Syntax check skipped. The snapshots are too large.');
  const parse=globalThis.XMindParseSyntax;
  if(typeof parse!=='function')return note('Syntax parser unavailable for this review.');
  const ts=ext.includes('t'),language=ts?'TypeScript':'JavaScript';
  const inspect=(source,counts)=>{
    const plugins=[];
    if(ts)plugins.push(['typescript',{dts:/\.d\.[cm]?ts$/i.test(path)}]);
    if(!ts||ext==='.tsx')plugins.push('jsx');
    try{
      const ast=parse(source,{sourceType:ext==='.cjs'||ext==='.cts'?'commonjs':'unambiguous',plugins,attachComment:false});
      // Only inspect parsed comments. A string literal can contain an
      // example directive without changing how TypeScript checks the file.
      if(counts)for(const comment of ast?.comments||[]){
        const directive=/^[\s/*]*(@ts-ignore|@ts-nocheck)\b/i.exec(comment.value)?.[1];
        if(directive)counts[directive.toLowerCase()]++;
      }
      return null;
    }catch(error){
      const {line,column}=error?.loc||{};
      if(error?.code!=='BABEL_PARSER_SYNTAX_ERROR'||!Number.isSafeInteger(line)||line<1||
         !Number.isSafeInteger(column)||column<0)return undefined;
      // Parser messages can quote source fragments. Display only safe labels.
      const hint=error.reasonCode==='DeclarationMissingInitializer'?' Missing initializer.':
        error.reasonCode==='UnexpectedToken'?' Unexpected token.':
        error.reasonCode==='UnterminatedString'?' Unterminated string.':'';
      return 'line '+line+', column '+(column+1)+'.'+hint;
    }
  };
  const counts=()=>({'@ts-ignore':0,'@ts-nocheck':0});
  const next=counts(),prior=counts();
  const proposed=inspect(after,next);
  if(proposed===undefined)return note('Syntax check could not finish.');
  if(proposed===null){
    if(Object.values(next).some(Boolean)){
      const baseline=before?inspect(before,prior):null;
      const added=Object.keys(next).filter(key=>next[key]>prior[key])
        .map(key=>(next[key]-prior[key])+' more '+key);
      if(baseline===null && added.length)
        return note('Review type checking · '+added.join(', ')+'. These comments can hide type errors. Syntax parsed with Babel.',true);
      if(baseline!==null)
        return note('Review type checking · The proposed file contains suppression comments. The original could not be compared.',true);
    }
    return note('Syntax parsed with Babel. Types and runtime behavior are unchecked.');
  }
  const previous=before?inspect(before):null;
  const suffix=previous?' The original also failed at '+previous:
    previous===undefined?' The original could not be checked.':'';
  const warning=(previous===null?'New ':'')+language+' syntax error at '+proposed+suffix;
  note(warning,true);return warning;
}

let blockerReview;
function offerBlockerReview(section,item,receipt,back=false){
  const run=receipt.blocking_run_id,id=receipt.blocking_operation_id;
  const valid=value=>typeof value==='string'&&value.length<=256&&value.trim()===value&&value.length>0;
  const listed=()=>Array.from(byId('runs').options).some(option=>option.value===run);
  if(!valid(run)||!valid(id)||id===item.id||!listed())return;
  const button=node('button',back?'Back to blocked action':'Inspect earlier operation',back?'return-blocked':'inspect-blocker');
  button.type='button';
  button.onclick=()=>{
    if(!button.isConnected||operationRows.get(item.id)?.section!==section||
        byId('runs').value!==item.run_id||!listed()||pendingSelection||switchingWorkspace())return;
    blockerReview={id,run,from:item.run_id,origin:item.id,back,workspace:item.workspace_id,key:draftKey,until:Date.now()+15000};
    if(run===item.run_id)finishBlockerReview();
    else api.postMessage({type:'select-run',id:run});
  };
  if(back)section.querySelector('h4').after(button);
  else section.append(button);
}
function finishBlockerReview(){
  const target=blockerReview;
  if(!target||byId('runs').value!==target.run)return;
  const item=currentOperations.find(op=>op.id===target.id&&op.run_id===target.run);
  if(!item)return;
  blockerReview=undefined;
  if(target.key!==draftKey||Date.now()>target.until||pendingSelection||switchingWorkspace()||
      target.workspace!==item.workspace_id)return;
  const section=operationRows.get(item.id)?.section;
  if(!section)return;
  if(target.back){
    if(item.state!=='cancelled'||!section.querySelector('.blocked-effect'))return;
  }else{
    if(!['uncertain','failed'].includes(item.state))return;
    section.querySelector('.return-blocked')?.remove();
    offerBlockerReview(section,item,{blocking_run_id:target.from,blocking_operation_id:target.origin},true);
  }
  revealOperation(item);
}
function addEffectReview(section,item,type,noteLabel,acknowledgment,title){
  const note=node('textarea'),check=node('input'),label=node('label',acknowledgment),review=node('button',title);
  note.rows=2;
  note.maxLength=1024;
  note.placeholder='What did you inspect? Enter 16 to 1,024 bytes on one line.';
  note.setAttribute('aria-label',noteLabel);
  check.type='checkbox';
  label.prepend(check);
  const update=()=>{
    const value=note.value.trim(),bytes=new TextEncoder().encode(value).length;
    review.disabled=!check.checked||bytes<16||bytes>1024||/[\r\n\0]/.test(value);
  };
  note.oninput=check.onchange=update;
  update();
  review.onclick=()=>{
    if(!review.isConnected||operationRows.get(item.id)?.section!==section||
       review.disabled||pendingSelection||switchingWorkspace())return;
    update();
    if(review.disabled)return;
    check.checked=false;
    update();
    api.postMessage({type,id:item.id,note:note.value.trim(),...(type==='review-lost-process'?{checkedStop:true}:{})});
  };
  section.append(note,label,review);
}
function operations(items){
  currentOperations=items;
  const container=byId('operations'),ids=new Set(items.map(item=>item.id)),sections=[];
  for(const [id,row] of operationRows)if(!ids.has(id)){row.section.remove();operationRows.delete(id);operationSections.delete(id);}
  for(const item of items){
    const signature=JSON.stringify([item,a2aTaskInspections.get(item.id)||null,a2aTaskResubscriptions.get(item.id)||null,a2aTaskCancellations.get(item.id)||null]),previous=operationRows.get(item.id);
    if(previous?.signature===signature){
      if(item.state==='awaiting_approval'&&Date.now()>=item.expires_unix_ms)for(const button of previous.section.querySelectorAll('button:not(.draft-revision)'))button.disabled=true;
      sections.push(previous.section);continue;
    }
    if(previous)previous.section.remove();operationSections.delete(item.id);
    let outcome,processPlan,displayState=item.state;
    const verifiedFile=typeof canRestoreFileOperation==='function'&&canRestoreFileOperation(item);
    if(item.tool==='run_process'){
      try{
        const result=processOutcome(JSON.parse(item.result_json));
        processPlan=JSON.parse(item.arguments_json);
        if(result&&result.operation_id===item.id&&result.profile_id===processPlan?.profile_id)outcome=result;
      }catch{/* Retain malformed receipts only as raw evidence. */}
      // A successful process dispatch can have a failing or interrupted command.
      // Preserve an uncertain operation's quarantine and reconciliation controls.
      if(item.state==='failed'&&outcome?.termination==='timed_out')displayState='timed out';
      if(item.state==='failed'&&outcome?.termination==='cancelled')displayState='cancelled';
      if(item.state==='succeeded'){
        displayState=!outcome?'outcome unavailable':outcome.termination==='cancelled'?'cancelled':
          outcome.termination==='timed_out'?'timed out':terminationSignal(outcome)?
          'signal '+terminationSignal(outcome)+' · status '+outcome.exit_code:outcome.exit_code!==0?
            (completeTestOutput(item,outcome)&&reportedTestLabel(item.reported_tests)&&item.reported_tests.failed>0?
              'tests failed · exit ':'exit ')+outcome.exit_code:'succeeded';
      }
    }
    let blockedBeforeApproval=false,blockedReceipt;
    if(item.state==='cancelled'&&!item.decision_actor&&['create_file','replace_file','patch_file','run_process','mcp_tool'].includes(item.tool)){
      try{blockedReceipt=JSON.parse(item.result_json);blockedBeforeApproval=blockedReceipt?.reason==='workspace_effect_uncertain';}catch{}
    }
    if(blockedBeforeApproval)displayState='blocked before approval';
    const stoppedBeforeDispatch=restartBeforeDispatch(item);
    if(stoppedBeforeDispatch)displayState=stoppedBeforeDispatch;
    const check=browserCheckOutcome(item);
    const title=check?'Browser check':item.tool==='xlang3_tool'?'xlang3 tool':item.tool==='run_process'?'Command':item.tool;
    const section=node('section',undefined,'operation');section.dataset.operationId=item.id;section.append(node('h4',(item.node_id?'Node '+item.node_id+' · ':'')+title+' · '+(check||displayState)+(item.run_id?' · run '+item.run_id:'')));
    const fileReviewActions=['replace_file','create_file','patch_file'].includes(item.tool)?node('div',undefined,'operation-actions'):null;
    if(stoppedBeforeDispatch)section.append(node('p',
      'xMind restarted before this action ran. The original proposal is saved below. Any new attempt needs a fresh permission check.',
      'inspection-note'));
    const controller=item.decision_actor||(item.state==='awaiting_approval'?'Awaiting decision':
      blockedBeforeApproval?'Approval not requested':'No decision recorded');
    const meta=node('details');meta.append(node('summary','Operation '+item.id),node('pre','Run: '+item.run_id+'\nWorkspace: '+item.workspace_id+'\nExpires: '+new Date(item.expires_unix_ms).toISOString()+'\nController: '+controller),node('pre',item.arguments_json));section.append(meta);
    if(blockedBeforeApproval)section.append(node('p','An earlier operation has an uncertain outcome. This '+(item.tool==='run_process'?'command did not run.':item.tool==='mcp_tool'?'MCP tool was not called.':'file change was not applied.')+' Inspect the earlier operation in Activity before retrying.','inspection-note blocked-effect'));
    if(blockedBeforeApproval)offerBlockerReview(section,item,blockedReceipt);
    if(reviewedRestart(item)){
      section.append(node('p','Owner review recorded. This command remains failed. Its output is incomplete and xMind did not repeat it.','inspection-note command-reviewed'));
    }
    if(reviewedInterruption(item,outcome)){
      section.append(node('p','Review recorded. The hold for this command was released. Any changes it made may remain.','inspection-note command-reviewed'));
    }
    let reviewable=true,diagnostic;
    if(item.tool==='run_process')reviewable=processProposal(section,item);
    if(item.tool==='xlang3_tool')reviewable=xlangProposal(section,item);
    if(item.tool==='mcp_tool')reviewable=mcpProposal(section,item);
    if(['replace_file','create_file'].includes(item.tool)){
      try{
        const plan=JSON.parse(item.arguments_json);
        const before=item.tool==='create_file'&&plan.before_content===undefined?'':plan.before_content;
        if(typeof plan.path!=='string'||!plan.path.trim()||typeof before!=='string'||typeof plan.after_content!=='string'||
          (item.tool==='create_file'&&before!==''))throw new Error('Invalid file snapshots');
        section.append(node('strong',plan.path));
        if(item.state==='failed'){
          let receipt;
          try{receipt=JSON.parse(item.result_json);}catch{}
          if(item.tool==='replace_file'&&receipt?.reason==='stale_edit_precondition')
            section.append(node('p','Edit stopped. The file no longer matched the approved version. This edit was not applied. Review the current file before requesting another change.','file-conflict inspection-note'));
          if(item.tool==='create_file'&&receipt?.reason==='creation_precondition_failed')
            section.append(node('p','Creation stopped. xMind could not confirm that the path was available. Check the current file and parent folder before trying again.','file-conflict inspection-note'));
        }
        diagnostic=syntaxReview(section,plan.path,before,plan.after_content);
        if(item.tool==='replace_file')fileDelta(section,before,plan.after_content,item.state==='succeeded',plan.path);
        section.append(node('div','Before'),node('pre',before,'before'),node('div','After'),node('pre',plan.after_content,'after'));
        if(item.state==='succeeded')copyRecordedText(section,'Copy After snapshot',plan.after_content);
      }catch{
        reviewable=false;
        section.append(node('p','File review is incomplete. Inspect the recorded operation before proceeding.','inspection-note'));
      }
    }
    let patch;
    if(item.tool==='patch_file'){
      try{
        patch=patchReview(item);section.append(node('strong',patch.action.toUpperCase()+': '+patch.path+(patch.action==='move'?' → '+patch.destination_path:'')));
        if(patch.action==='delete'&&patch.posix_removal_version===1){
          let receipt;
          try{receipt=JSON.parse(item.result_json);}catch{}
          if(item.state==='failed'&&receipt?.reason==='removal_precondition_failed'){
            section.append(node('p','Deletion stopped. xMind could not verify the file for removal. Check the current file and parent folder before trying again.','file-conflict inspection-note'));
          }else if(item.state==='failed'&&receipt?.reason==='server_restart'&&receipt.rollback==='original_verified'&&
             Number.isSafeInteger(receipt.reconciled_unix_ms)&&receipt.reconciled_unix_ms>0){
            section.append(node('p','Deletion interrupted. xMind verified the original file at its saved path during restart. The turn stopped.','inspection-note'));
          }else if(item.state==='uncertain'){
            section.append(node('p','Deletion unresolved. Check the file and its parent folder before retrying. xMind cannot confirm which version remains.','inspection-note'));
            if(/^[a-f0-9]{1,96}$/.test(patch.patch_id)){
              section.append(node('p','A hidden copy may remain in the same folder. Look for this name and compare its contents before moving it.'),
                node('code','.xmind-restore-'+patch.patch_id));
            }
          }
        }
        if(patch.after_exists){
          diagnostic=syntaxReview(section,patch.destination_path||patch.path,patch.before_content,patch.after_content);
          if(patch.before_exists)fileDelta(section,patch.before_content,patch.after_content,item.state==='succeeded',patch.destination_path||patch.path);
        }
        for(const [label,key,exists]of [['Before','before_content',patch.before_exists],['After','after_content',patch.after_exists]])section.append(node('div',label+(exists?'':' · absent')),node('pre',patch[key],label.toLowerCase()));
        section.append(node('p','File '+(patch.patch_index+1)+' of '+patch.patch_file_count+'. Each file requires its own approval. This batch is not atomic; completed changes remain if a later file fails or is denied.'));
        if(item.state==='succeeded'&&patch.after_exists)copyRecordedText(section,'Copy After snapshot',patch.after_content);
        if(patch.patch_files){const detail=node('details');detail.append(node('summary','Requested patch files'));const files=node('ol');for(const file of patch.patch_files)files.append(node('li',file.action.toUpperCase()+': '+file.path+(file.action==='move'?' → '+file.destination_path:'')));detail.append(files);section.append(detail);}
        if(patch.create_directories?.length){section.append(node('p','This approval also creates these missing parent folders:'));const folders=node('ul');for(const folder of patch.create_directories)folders.append(node('li',folder));section.append(folders);}
      }catch{reviewable=false;section.append(node('p','Patch review snapshots are malformed. Allow is unavailable; inspect the recorded operation.','inspection-note'));}
    }
    if(['replace_file','create_file','patch_file','run_process','mcp_tool','xlang3_tool'].includes(item.tool)){
      try{
        const proposal=JSON.parse(item.arguments_json),guidance=item.tool==='mcp_tool'?proposal.instructions:proposal.repository_guidance;
        if(guidance!==undefined){
          let guidanceWorkspace=item.workspace_id;
          const capturedFolder=item.tool!=='mcp_tool'&&['folder_id','target_workspace_id','workspace_revision'].some(key=>proposal[key]!==undefined);
          if(capturedFolder){
            if(proposal.workspace_id!==item.workspace_id||!Number.isSafeInteger(proposal.workspace_revision)||proposal.workspace_revision<1||typeof proposal.folder_id!=='string'||!proposal.folder_id||proposal.folder_id.length>256||proposal.target_workspace_id!==proposal.folder_id)throw new Error('Malformed guidance target binding');
            guidanceWorkspace=proposal.target_workspace_id;
          }
          const multiScope=guidance?.scope_directories!==undefined;
          if(multiScope&&(item.tool!=='patch_file'||!Array.isArray(guidance.scope_directories)||guidance.scope_directories.length!==2||guidance.scope_directories.some(directory=>typeof directory!=='string'||!directory||directory.length>4096)||guidance.scope_directories[0]!==guidance.directory))throw new Error('Malformed patch guidance scopes');
          if(!guidance || guidance.version!==1 || typeof guidance.directory!=='string' || !guidance.directory || guidance.directory.length>4096 || !Array.isArray(guidance.sources) || guidance.sources.length>(multiScope?66:33) || (guidance.skills!==undefined&&(!Array.isArray(guidance.skills)||guidance.skills.length>8)))throw new Error('Malformed guidance binding');
          const lines=['Directory: '+guidanceLiteral(guidance.directory)];
          if(guidance.checkout!==undefined){
            const {state,branch,revision}=guidance.checkout;
            if(!['branch','detached','unresolved','gitfile','absent'].includes(state)||
               typeof branch!=='string'||branch.length>1024||typeof revision!=='string'||
               (['branch','detached'].includes(state)?!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision):revision!=='')||
               (['branch','unresolved'].includes(state)!==Boolean(branch)))throw new Error('Malformed checkout');
            if(state!=='absent')lines.push('Git: '+(branch?guidanceLiteral(branch):state==='detached'?'detached HEAD':'gitdir pointer')+' · '+(revision||'revision unavailable'));
          }
          if(multiScope)lines.push('Source scope: '+guidanceLiteral(guidance.scope_directories[0])+'\nDestination scope: '+guidanceLiteral(guidance.scope_directories[1]));
          const sourceLine=(source,skill)=>{
            if(!source || typeof source.path!=='string' || !source.path || source.path.length>8192 || typeof source.file_id!=='string' || !source.file_id || typeof source.workspace_id!=='string' || source.workspace_id!==guidanceWorkspace || typeof source.content_sha256!=='string' || !/^[a-f0-9]{64}$/.test(source.content_sha256) || !Number.isSafeInteger(source.byte_count) || source.byte_count<0 || source.byte_count>16384 || (skill&&(typeof source.id!=='string'||!source.id||source.id.length>256)))throw new Error('Malformed guidance source');
            return (skill?'Skill: '+guidanceLiteral(source.id)+'\n':'')+guidanceLiteral(source.path)+' · '+source.byte_count+' bytes\nSHA-256: '+source.content_sha256;
          };
          for(const source of guidance.sources)lines.push(sourceLine(source,false));
          if(!guidance.sources.length)lines.push('No AGENTS.md sources in this scope at proposal time.');
          for(const source of guidance.skills||[])lines.push(sourceLine(source,true));
          const detail=node('details',undefined,'guidance-binding');detail.append(node('summary',guidance.skills?.length?'Repository and skill guidance bound to approval':'Repository guidance bound to approval'),node('pre',lines.join('\n\n')),node('p','The backend rechecks after approval. A mismatch retires this proposal without dispatch; a new call requires a new approval.'));section.append(detail);
        }
      }catch{reviewable=false;section.append(node('p','Repository guidance binding is malformed. Allow is unavailable; inspect the recorded operation.','inspection-note'));}
    }
    if(item.state==='awaiting_approval'){
      const clock=node('span',undefined,'approval-time');
      clock.setAttribute('role','timer');
      (fileReviewActions||section).append(clock);
      const decide=(decision,options={})=>{
        if(switchingWorkspace()||pendingSelection||!section.isConnected||operationRows.get(item.id)?.section!==section)return;
        if(!(Date.now()<item.expires_unix_ms)){tickApprovals();return;}
        const row=operationRows.get(item.id);
        if(row.deciding)return;
        row.deciding=true;
        for(const control of section.querySelectorAll('button'))control.disabled=true;
        api.postMessage({type:'decide',id:item.id,decision,...options});
      };
      for(const decision of ['allow','deny']){
        const labels={replace_file:'Allow edit',create_file:'Allow creation',run_process:'Allow command',patch_file:({add:'Allow patch creation',update:'Allow patch edit',delete:'Allow deletion',move:'Allow move'})[patch?.action]||'Allow patch'};
        const button=node('button',decision==='allow'?(labels[item.tool]||'Allow tool'):'Deny',decision==='allow'?'primary':'');
        button.disabled=Date.now()>=item.expires_unix_ms||(decision==='allow'&&!reviewable);
        button.onclick=()=>decide(decision);(fileReviewActions||section).append(button);
      }
      const permission=item.agent_permission_request;
      if(permission?.grantable===true&&typeof permission.action==='string'&&typeof permission.resource==='string'){
        section.append(node('p','Applies only to '+permission.action+' on '+permission.resource+' in this workspace and permission policy.'));
        const grant=node('button','Always allow this resource in this conversation');
        grant.disabled=Date.now()>=item.expires_unix_ms||!reviewable;
        grant.onclick=()=>decide('allow',{grantResource:true});(fileReviewActions||section).append(grant);
      }
    }else{
      if(outcome)renderProcessOutcome(section,outcome,completeTestOutput(item,outcome)?item.reported_tests:undefined);
      if(item.tool!=='mcp_tool'||item.state!=='uncertain'){
        const detail=node('details');detail.append(node('summary','Outcome'),node('pre',item.result_json));section.append(detail);
      }
      if(verifiedFile&&reviewable){
        const saved=patch||JSON.parse(item.arguments_json);
        const action=patch?patch.action:item.tool==='create_file'?'add':'update';
        const label={add:'Delete created file',delete:'Recreate deleted file',move:'Move back and restore contents',update:'Restore previous contents'}[action];
        const target=action==='move'?reviewJson(saved.destination_path)+' → '+reviewJson(saved.path):reviewJson(saved.path);
        const effect=node('div',undefined,'restore-effect inspection-note');
        effect.append(node('code',target),node('div','Full Access can apply this immediately.'));
        const restore=node('button',label,'operation-restore');
        restore.setAttribute('aria-label',label+' '+target);
        restore.onclick=()=>{
          if(!restore.isConnected||operationRows.get(item.id)?.section!==section||restore.disabled||pendingSelection||switchingWorkspace())return;
          section.querySelector('.restore-error')?.remove();
          restore.disabled=true;
          api.postMessage({type:'restore-operation',id:item.id});
        };
        section.append(effect,restore);
      }
    }
    let lostServer=false;
    if(item.tool==='run_process'&&item.state==='uncertain'){
      let receipt,plan;
      try{receipt=JSON.parse(item.result_json);}catch{}
      try{plan=JSON.parse(item.arguments_json);}catch{}
      lostServer=receipt?.reason==='server_restart'&&plan?.profile_id==='development-server'&&
        plan.background===true&&plan.persistent===true;
      if(receipt?.reason==='process_effect_uncertain'&&item.id&&receipt.operation_id===item.id&&
         typeof plan?.profile_id==='string'&&plan.profile_id&&receipt.profile_id===plan.profile_id){
        const diagnostic=new Map([
          ['dispatch','xMind could not confirm whether the command started.'],
          ['supervision','xMind lost contact with the process supervisor.'],
          ['output_capture','Command output capture stopped. The saved output may be incomplete.'],
          ['output_progress','xMind could not record live command progress.'],
          ['exit_status','xMind could not confirm the command’s exit status.'],
          ['retirement','xMind could not confirm that all command processes stopped.']
        ]).get(receipt.failure_stage);
        if(diagnostic)section.append(node('p',diagnostic,'inspection-note'));
      }
      section.append(node('p',lostServer
        ?'The backend restarted and lost control of this server. It may still be running. Check which process owns the requested port before starting another server. xMind did not relaunch it.'
        :'Possible command effects remain uncertain. Further effects in this workspace and through this profile are blocked; xMind will not retry the command.','inspection-note'));
      if(receipt?.reason==='server_restart'&&Object.keys(receipt).length===1&&typeof plan?.background==='boolean'&&plan.persistent===false){
        section.append(node('p','The backend restarted during this command. Output is incomplete. Verify the command and its children stopped, then inspect workspace changes. An owner review records a failure and releases the block without retrying.','inspection-note command-restart'));
        addEffectReview(section,item,'review-lost-process','Restart review note',
          'I verified the process tree stopped, checked the workspace and accept missing output and possible side effects.',
          'Record failed command and release block');
      }else if(!lostServer&&receipt?.reason==='server_restart'&&outcome?.output_artifact?.state!=='complete')
        section.append(node('p','The backend restarted during this command. xMind cannot verify that all processes stopped or that all output was saved. Check running processes and workspace changes before continuing. Workspace release is unavailable without a verified stop and complete output.','inspection-note command-restart'));
      // Only the validated outcome for this operation and profile can justify review.
      if(outcome?.output_artifact?.state==='complete'){
        section.append(node('p','Inspect the workspace and the saved command output before releasing the quarantine. This records that you accept possible side effects; it does not claim the command had none.','inspection-note'));
        addEffectReview(section,item,'reconcile-process','Process reconciliation note',
          'I inspected the workspace and accept possible command side effects.','Acknowledge and release workspace quarantine');
      }
    }
    if(item.tool==='xlang3_tool'&&item.state==='uncertain'&&reviewable){
      let receipt,plan;
      try{receipt=JSON.parse(item.result_json);plan=JSON.parse(item.arguments_json);}catch{}
      if(plan?.execution==='worker'&&receipt?.operation_id===item.id&&
         receipt?.reason==='trusted_callable_effect_uncertain'&&receipt.worker_group_retired===true){
        section.append(node('p','The worker group stopped. Check files and external services before releasing the workspace. Review keeps the operation failed and never repeats it.','inspection-note'));
        addEffectReview(section,item,'reconcile-worker','Worker review note',
          'I reviewed the worker and accept possible side effects.','Record worker review');
      }else section.append(node('p','Worker shutdown is unconfirmed. This workspace remains blocked.'));
    }
    if(item.tool==='mcp_tool'&&item.state==='uncertain'){
      let receipt,reply;try{receipt=JSON.parse(item.result_json);reply=JSON.parse(receipt.response_json);}catch{}
      if(receipt?.reason==='mcp_peer_reported_tool_error'&&typeof receipt.request_id==='string'&&receipt.request_id&&typeof receipt.response_json==='string'&&reply?.jsonrpc==='2.0'&&reply.id===receipt.request_id&&!Object.hasOwn(reply,'error')&&reply.result?.isError===true&&Array.isArray(reply.result.content)){
        if(receipt.response_redacted===true)section.append(node('p','The tool reported an error. Its reply content was withheld.','inspection-note'));
        else{const detail=node('details');detail.append(node('summary','Tool error'),node('pre',JSON.stringify(reply.result.content,null,2)));section.append(detail);}
        section.append(node('p','Review the recorded tool error and any external side effects. Resolving this error keeps the failed call in history and does not repeat it.','inspection-note'));
        addEffectReview(section,item,'reconcile-mcp-error','MCP error review note',
          'I reviewed this tool error and accept possible external side effects.','Resolve recorded MCP error');
      }else{
        section.append(node('p','No verified tool error was recorded. The tool may have changed external data. Check the target before retrying.','inspection-note'));
        let plan;
        try{plan=JSON.parse(item.arguments_json);}catch{}
        if(document.querySelector('.browser-use')&&receipt?.reason==='unexpected_mcp_dispatch_failure'&&
           plan?.peer_tool==='browser_use'&&/^browser-[0-9-]+$/.test(plan.server_config_id)){
          section.append(node('p','Use Browser connections to preview the tab and check for changes. Recording a review keeps this run failed and does not repeat the action.','inspection-note'));
          const preview=node('button','Browser connections');preview.type='button';
          preview.onclick=()=>{const panel=document.querySelector('.browser-use');openSettings(panel);panel.open=true;};
          section.append(preview);
          addEffectReview(section,item,'review-browser-dispatch','Browser review note',
            'I reviewed the browser action and accept possible side effects.','Record browser review');
        }
        if(receipt?.reason==='mcp_dispatch_outcome_unknown'&&typeof receipt.request_id==='string'&&/^xmind-[0-9a-f]{32}-[1-9][0-9]{0,15}$/.test(receipt.request_id)){
          const lookup=node('p','Look up this request ID in the MCP server logs. xMind will not retry it automatically. ','inspection-note');
          lookup.append(node('code',receipt.request_id,'mcp-request-id'));
          section.append(lookup);
        }
      }
    }
    if(fileReviewActions&&reviewable&&item.state==='denied'&&item.run_id){
      const button=node('button','Draft revision','draft-revision');
      button.title='Start a follow-up from the original request. Review and send it yourself.';
      button.onclick=()=>{
        const saved=cancelledPrompts.get(item.run_id),status=byId('status');
        if(!button.isConnected||operationRows.get(item.id)?.section!==section)return;
        if(!saved||saved.key!==draftKey||byId('runs').value!==item.run_id){
          status.textContent='Select the cancelled run and load its original request first.';return;
        }
        if(!draftAvailable()||pendingPrompt){
          status.textContent='Your draft is kept. Finish or clear it before drafting a revision.';return;
        }
        const revise=request=>{
          if(operationRows.get(item.id)?.section!==section)return;
          // Keep direct source selectors at the start so native single-file limits
          // survive resubmission. Never turn quoted slash commands into commands.
          const original=request.trimStart().startsWith('/')?'Original request:\n'+request:request;
          const notice='\n\nThe proposed edit was denied.'+
            (diagnostic?' '+diagnostic:'')+' Recheck the current files and earlier actions before proposing a revised edit.\n\nReview feedback: ';
          // Never rewrite an earlier request or its feedback. Only shorten
          // the new suffix when that exact diagnostic is already present.
          const more='\n\nAdditional review feedback: ';
          const suffix=original.includes(notice)?more:notice;
          let text=original;
          if(original.endsWith(notice.trimEnd())||original.endsWith(suffix.trimEnd()))text+=' ';
          else if(!original.endsWith(notice)&&!original.endsWith(suffix))text+=suffix;
          if(text.length>262144){status.textContent='The original request is too long for a revision draft.';return;}
          restoreFailedText(text);
          status.textContent='Add your feedback and review the request before sending. Reattach any files you need.';
        };
        if(saved.text)revise(saved.text);
        else lookupPrompt(button,item.run_id,saved,revise);
      };
      fileReviewActions.append(button);
    }
    operationExtras(section,item,reviewable,fileReviewActions);
    if(fileReviewActions?.childElementCount){const before=section.querySelector('pre.before'),anchor=before?.previousSibling||section.querySelector('.inspection-note')||null;section.insertBefore(fileReviewActions,anchor);}
    const facts=recoveryFacts(item,outcome,verifiedFile,processPlan);
    if(lostServer)facts.lostServer=true;
    if(check==='outcome unavailable')facts.unresolved=true;
    if(check?.startsWith('failed'))facts.checkFailed=true;
    const validCommand=item.tool==='run_process'&&reviewable&&!!outcome&&!terminationSignal(outcome)&&
      !processPlan?.background&&!processPlan?.persistent;
    operationRows.set(item.id,{id:item.id,signature,section,runId:item.run_id,action:recordedAction(item,outcome,verifiedFile,check),facts,check,validCommand});sections.push(section);
  }
  for(const [index,section] of sections.entries())if(container.children[index]!==section)container.insertBefore(section,container.children[index]||null);
  syncFailedActions();syncCompletedActions();
  pendingOperations=items.filter(item=>item.state==='awaiting_approval');
  syncOperationActivity();
  tickApprovals();
  finishBlockerReview();
}
function operationExtras(section,item,reviewable=true,fileReviewActions=null){
  if(item.tool==='a2a_delegate'&&item.state==='uncertain'){
    let receipt;try{receipt=JSON.parse(item.result_json);}catch{}
    if(receipt?.reason==='a2a_dispatch_outcome_unknown'&&typeof receipt.agent_id==='string'&&typeof receipt.task_id==='string'&&receipt.task_id){
      section.append(node('p','The A2A send was interrupted after the peer exposed task '+receipt.task_id+'. Its final acknowledgement is unknown; inspect the known task without replaying the send.','inspection-note'));
      const latest=a2aTaskInspections.get(item.id);
      if(latest){const state=latest.task?.status?.state,detail=node('details',undefined,'a2a-task-inspection');detail.append(node('summary','Latest remote task observation'+(typeof state==='string'?' · '+state:'')),node('p','Observed '+new Date(latest.inspected_unix_ms).toISOString()+' · observation only; the original send remains uncertain.','inspection-note'),node('pre',JSON.stringify(latest.task,null,2)));section.append(detail);}
      const button=node('button','Inspect known remote task','a2a-inspect');button.onclick=()=>{button.disabled=true;api.postMessage({type:'inspect-a2a-task',id:item.id});};section.append(button);
      const artifacts=node('button','Fetch remote artifacts','a2a-inspect');artifacts.onclick=()=>{artifacts.disabled=true;api.postMessage({type:'inspect-a2a-task',id:item.id,includeArtifacts:true});};section.append(artifacts);const reconnect=node('button','Resume remote task stream','a2a-resubscribe');reconnect.onclick=()=>{reconnect.disabled=true;api.postMessage({type:'resubscribe-a2a-task',id:item.id});};section.append(reconnect);const resumed=a2aTaskResubscriptions.get(item.id);if(resumed){const detail=node('details',undefined,'a2a-task-inspection');detail.append(node('summary','Resubscribed remote events · '+resumed.events.length),node('p','These events were received from the registered peer and committed to the owning run history. They do not replay the delegation.','inspection-note'),node('pre',JSON.stringify(resumed.events,null,2)));section.append(detail);}
    }
  }
  if(item.tool==='a2a_delegate'&&item.state==='succeeded'){
    let receipt;try{receipt=JSON.parse(item.result_json);}catch{}
    if(receipt?.acknowledged_by_peer===true&&typeof receipt.agent_id==='string'&&typeof receipt.task_id==='string'&&receipt.task_id){
      section.append(node('p','Remote agent '+receipt.agent_id+' · task '+receipt.task_id+' · initial acknowledgement; inspect the peer for current state.','inspection-note'));
      const latest=a2aTaskInspections.get(item.id);
      if(latest){const state=latest.task?.status?.state,detail=node('details',undefined,'a2a-task-inspection');detail.append(node('summary','Latest remote task observation'+(typeof state==='string'?' · '+state:'')),node('p','Observed '+new Date(latest.inspected_unix_ms).toISOString()+' · observation only; xMind does not infer or change the remote task state.','inspection-note'),node('pre',JSON.stringify(latest.task,null,2)));section.append(detail);}
      const button=node('button','Refresh remote task','a2a-inspect');button.onclick=()=>{button.disabled=true;api.postMessage({type:'inspect-a2a-task',id:item.id});};section.append(button);
      const artifacts=node('button','Fetch remote artifacts','a2a-inspect');artifacts.onclick=()=>{artifacts.disabled=true;api.postMessage({type:'inspect-a2a-task',id:item.id,includeArtifacts:true});};section.append(artifacts);const reconnect=node('button','Resume remote task stream','a2a-resubscribe');reconnect.onclick=()=>{reconnect.disabled=true;api.postMessage({type:'resubscribe-a2a-task',id:item.id});};section.append(reconnect);const resumed=a2aTaskResubscriptions.get(item.id);if(resumed){const detail=node('details',undefined,'a2a-task-inspection');detail.append(node('summary','Resubscribed remote events · '+resumed.events.length),node('p','These events were received from the registered peer and committed to the owning run history. They do not replay the delegation.','inspection-note'),node('pre',JSON.stringify(resumed.events,null,2)));section.append(detail);}
      const remoteState=latest?.task?.status?.state,inputRequired=remoteState==='TASK_STATE_INPUT_REQUIRED'||remoteState==='input-required',followState=latest?.follow_up_state;
      if(inputRequired&&['outcome_unknown','ready','not_dispatched'].includes(followState)&&followState==='outcome_unknown')section.append(node('p','The last remote reply may have been delivered. xMind will not replay it; inspect the task or contact the peer owner.','inspection-note'));
      else if(inputRequired&&Number.isSafeInteger(latest?.follow_up_sequence)&&latest.follow_up_sequence<64){
        const retry=['ready','dispatching','not_dispatched'].includes(followState),retryText=retry?latest.follow_up_retry_message:undefined;
        if(!retry||typeof retryText==='string'){
          section.append(node('p',retry?'The previous reply was not dispatched. Retry the same saved message.':'The remote agent is waiting for your input.','inspection-note'));
          const reply=node('textarea',undefined,'a2a-follow-up-input');reply.maxLength=32768;reply.rows=3;reply.setAttribute('aria-label','Reply to the remote agent');reply.placeholder='Reply to the remote agent…';if(retry){reply.value=retryText;reply.readOnly=true;}
          const send=node('button',retry?'Retry unsent reply':'Send reply','a2a-follow-up');send.onclick=()=>{const message=reply.value;if(!message.trim()||message.length>32768)return;reply.disabled=true;send.disabled=true;api.postMessage({type:'follow-up-a2a-task',id:item.id,sequence:latest.follow_up_sequence+1,message});};section.append(reply,send);
        }
      }
      const cancellation=a2aTaskCancellations.get(item.id),activeRemote=['TASK_STATE_SUBMITTED','TASK_STATE_WORKING','TASK_STATE_INPUT_REQUIRED','TASK_STATE_AUTH_REQUIRED','submitted','working','input-required'].includes(remoteState);if(cancellation||latest?.cancel_state==='acknowledged')section.append(node('p',cancellation?'Remote cancellation acknowledged · '+new Date(cancellation.requested_unix_ms).toISOString():'A remote cancellation was acknowledged; no further cancellation request is available.','inspection-note'));else if(latest?.cancel_state==='outcome_unknown')section.append(node('p','A prior remote cancellation has an uncertain outcome; xMind will not send it again.','inspection-note'));else if(activeRemote&&latest?.cancel_state==='not_attempted'){const cancel=node('button','Cancel remote task','a2a-cancel');cancel.onclick=()=>{cancel.disabled=true;api.postMessage({type:'cancel-a2a-task',id:item.id});};section.append(cancel);}else section.append(node('p',latest?'Remote task is terminal or has an unsupported state; cancellation is unavailable.':'Refresh the remote task before cancellation is available.','inspection-note'));
    }
  }
  if(item.tool==='mcp_tool'){
    if(item.state==='uncertain')section.append(node('p','The external effect is uncertain. Further effects in this workspace and on this configured server remain blocked.','inspection-note'));
    if(item.state==='succeeded')section.append(node('p','The external server acknowledged this result. xMind has not independently verified its effect.'));
  }
  if(['replace_file','patch_file'].includes(item.tool)&&item.state==='uncertain'){
    operationSections.set(item.id,section);section.append(node('p','This file change is uncertain. Its original effect will not be replayed, and further workspace effects remain blocked.','inspection-note'));
    const button=node('button','Inspect actual file');button.onclick=()=>api.postMessage({type:'inspect-edit',id:item.id});section.append(button);
  }
  if(['replace_file','create_file','patch_file'].includes(item.tool)&&item.state==='awaiting_approval'){
    const button=node('button','Compare changes');button.disabled=!reviewable||Date.now()>=item.expires_unix_ms;button.onclick=()=>api.postMessage({type:'review',id:item.id});(fileReviewActions||section).append(button);
  }
  if(item.tool==='create_file'){
    try{const plan=JSON.parse(item.arguments_json);if(Array.isArray(plan.create_directories)&&plan.create_directories.length){section.append(node('p','This approval also creates these missing parent folders:'));const folders=node('ul');for(const directory of plan.create_directories)if(typeof directory==='string')folders.append(node('li',directory));section.append(folders);}}catch{}
    if(item.state==='awaiting_approval')section.append(node('p','New file. The backend must still verify the recorded parent and absence of this name.'));
    if(item.state==='uncertain')section.append(node('p','Creation is uncertain. Further effects in this workspace remain blocked; the operation will not replay.','inspection-note'));
  }
}
const graphRows=new Map();let observedGraph,displayedGraph,workflowExecutable=false;
const ownedRows=new Map();let observedParent,ownedObservation;
function clearOwned(){ownedRows.clear();observedParent=undefined;ownedObservation=undefined;byId('owned-view').replaceChildren();byId('owned-view').hidden=true;}
function ownedView(parent,children,histories){
   if(observedParent!==parent.id){clearOwned();observedParent=parent.id;byId('owned-view').append(node('h3','Owned task runs'));}
  ownedObservation={parent_id:parent.id,children,histories};
  byId('owned-view').hidden=children.length===0;if(children.length)byId('empty').hidden=true;
  for(const child of children){
    const run=child.run;let row=ownedRows.get(run.id);
    if(!row){const card=node('details',undefined,'graph-node');const heading=node('summary'),body=node('div',undefined,'graph-output'),responses=node('div',undefined,'graph-responses'),stream=node('div',undefined,'graph-live');card.append(heading,body,responses,stream);row={card,heading,body,responses,stream,text:'',usage:undefined};ownedRows.set(run.id,row);byId('owned-view').append(card);}
     row.state=run.state;row.heading.textContent=(child.node_label||child.task_id)+' · '+run.state;
     row.body.replaceChildren(node('p',child.kind==='dynamic_tool'?'Dynamic tool · model-free':child.preset_id==='workspace.coding'?'Coding agent · effects require their own approval':'Read-only investigation','inspection-note'));
     const identity=node('details');identity.append(node('summary','Run details'),node('p',run.id+(child.kind==='dynamic_tool'?' · deterministic tool claim':' · '+child.preset_id+' · version '+child.preset_revision)));row.body.append(identity);
    const history=histories[run.id]||[],signature=JSON.stringify(history);
    if(row.historySignature!==signature){row.responses.replaceChildren();for(const item of history)if(item.role!=='user')entry(item.role,item.data,row.responses);row.historySignature=signature;row.stream.replaceChildren();row.text='';row.usage=undefined;}
    if(['completed','failed','cancelled'].includes(run.state))row.stream.replaceChildren();
  }
}
function ownedEvent(message){
  const event=message.event;appendRunActivity(event);const row=ownedRows.get(message.child_id);if(!row)return;if(event.kind==='process.progress'){processProgress(event.data);return;}else if(event.kind==='process.output'){processOutput(event.data);return;}
  if(event.kind==='conversation.assistant'||event.kind==='conversation.tool_turn'){row.stream.replaceChildren();row.text='';row.usage=undefined;return;}
  // Replayed events of a retired child never synthesize a second live answer.
  if(row.state!=='running'||!['model.text','model.refusal','model.usage','model.done'].includes(event.kind))return;
  if(event.kind==='model.text'||event.kind==='model.refusal')row.text+=event.data.text;if(event.kind==='model.usage')row.usage=event.data;
  if(!row.stream.children.length){const article=node('article',undefined,'message assistant streaming');article.append(node('div',undefined,'message-body markdown'),node('div',undefined,'metrics response-metrics'));row.stream.append(article);}
  const body=row.stream.querySelector('.message-body');if(event.kind==='model.text'||event.kind==='model.refusal')queueMarkdown(body,row.text);metrics(row.stream.querySelector('.metrics'),{usage:row.usage});if(event.kind==='model.done'){flushMarkdown(body);row.stream.firstChild.classList.remove('streaming');}
}
let displayedPlan;const planRows=new Map(),nestedPlanRows=new Map();
function clearPlan(){displayedPlan=undefined;planRows.clear();nestedPlanRows.clear();byId('plan-view').replaceChildren();byId('plan-view').hidden=true;}
let displayedMcpInputs;
function clearMcpInputs(){
  displayedMcpInputs=undefined;
  byId('mcp-input-view').replaceChildren();
  byId('mcp-input-view').hidden=true;
  refreshPendingApprovals();
}
function renderMcpInputs(items){
  if(!Array.isArray(items)||!items.length)return clearMcpInputs();
  const area=byId('mcp-input-view'),snapshot=JSON.stringify(items);
  // Keep drafts and focus when polling repeats an unchanged request.
  if(displayedMcpInputs===snapshot)return;
  displayedMcpInputs=snapshot;
  area.replaceChildren();
  area.hidden=false;
  refreshPendingApprovals();
  area.append(node('h3','MCP server needs your input'));
  for(const pending of items){let request;try{request=JSON.parse(pending.request_json);}catch{continue;}const params=request?.params,schema=params?.requestedSchema;if(request?.method!=='elicitation/create'||!params||!schema||typeof params.message!=='string')continue;
    const card=node('section',undefined,'mcp-input-card'),title=node('strong',pending.peer_tool+' · '+params.message),form=node('form',undefined,'mcp-input-form'),error=node('p','','plan-input-error'),fields=schema.properties&&typeof schema.properties==='object'&&!Array.isArray(schema.properties)?Object.entries(schema.properties):[],required=new Set(Array.isArray(schema.required)?schema.required:[]),controls=[];card.append(title);
    let supported=fields.length<=32;
    for(const [name,definition] of fields){
      if(!definition||typeof definition!=='object'||Array.isArray(definition)||
         !['string','number','integer','boolean'].includes(definition.type)||
         definition.enum!==undefined&&(definition.type!=='string'||!Array.isArray(definition.enum)||definition.enum.some(value=>typeof value!=='string'))){
        supported=false;continue;
      }
      const label=node('label',String(definition.title||name));
      const explicitBoolean=definition.type==='boolean'&&required.has(name);
      const input=node(definition.enum||explicitBoolean?'select':'input');
      input.setAttribute('aria-label',String(name));
      input.required=required.has(name);
      if(input.tagName==='SELECT'){
        const placeholder=node('option','Choose '+name);placeholder.value='';input.append(placeholder);
        for(const value of explicitBoolean?[true,false]:definition.enum){
          const option=node('option',explicitBoolean?(value?'Yes':'No'):value);
          option.value=String(value);input.append(option);
        }
      }else if(definition.type==='boolean')input.type='checkbox';
      else if(definition.type==='string'){
        input.type='text';
        if(definition.default!==undefined)input.value=String(definition.default);
      }else{
        input.type='number';input.step=definition.type==='integer'?'1':'any';
      }
      label.append(input);form.append(label);controls.push({name,definition,input,explicitBoolean});
    }
    if(!supported||!fields.length){form.append(node('p','This form uses fields the current xMind view cannot render.','inspection-note'));}
    const accept=node('button','Submit','primary'),decline=node('button','Decline'),cancel=node('button','Cancel request');accept.type=decline.type=cancel.type='button';accept.type='submit';accept.disabled=!supported||!fields.length;const send=async(response,button)=>{if(button.disabled)return;displayedMcpInputs=undefined;for(const action of form.querySelectorAll('button'))action.disabled=true;api.postMessage({type:'mcp-input-answer',run_id:pending.run_id,id:pending.id,response_json:JSON.stringify(response)});};decline.onclick=()=>send({action:'decline'},decline);cancel.onclick=()=>send({action:'cancel'},cancel);form.append(error,accept,decline,cancel);form.onsubmit=event=>{event.preventDefault();try{const content=Object.create(null);for(const {name,definition,input,explicitBoolean}of controls){if(explicitBoolean){
        if(input.value!=='true'&&input.value!=='false')throw new Error('Choose Yes or No for '+name+'.');
        content[name]=input.value==='true';
      }else if(definition.type==='boolean'){if(input.checked)content[name]=true;}else if(input.value!==''){content[name]=definition.type==='number'?Number(input.value):definition.type==='integer'?Number.parseInt(input.value,10):input.value;}else if(required.has(name))throw new Error('Complete the required field '+name+'.');}if(Object.values(content).some(value=>typeof value==='number'&&!Number.isFinite(value)))throw new Error('Enter a valid number.');void send({action:'accept',content},accept);}catch(problem){error.textContent=problem.message;}};card.append(form);area.append(card);
  }
  byId('empty').hidden=true;
}
const planSelected=()=>displayedPlan&&byId('runs').value===displayedPlan.run.id;
function planCanResume(value){const owners=[value,...(value?.nested_plans||[])];return value?.enabled&&value.run.state==='paused'&&value.plan&&!value.plan.halted&&owners.some(owner=>!owner.plan.halted&&(owner.plan.ready.length>0||owner.plan.report_ready))&&owners.some(owner=>owner.calls.some(call=>call.pending))&&owners.some(owner=>owner.questions.some(question=>question.state==='answered'));}
function planControls(){
  if(!displayedPlan)return;const selected=planSelected();
  for(const row of planRows.values())if(row.button){const question=displayedPlan.questions.find(question=>question.id===row.request);
    row.button.disabled=!selected||!displayedPlan.enabled||!['paused','running'].includes(displayedPlan.run.state)||!question||question.state!=='waiting'||Date.now()>=question.expires_unix_ms||row.submitting;}
  for(const row of nestedPlanRows.values())if(row.button){const owner=displayedPlan.nested_plans.find(item=>item.plan.id===row.planId),question=owner?.questions.find(item=>item.id===row.request);
    row.button.disabled=!selected||!displayedPlan.enabled||!['paused','running'].includes(displayedPlan.run.state)||!question||question.state!=='waiting'||Date.now()>=question.expires_unix_ms||row.submitting;}
  const resume=byId('plan-resume');if(resume)resume.disabled=!selected||!planCanResume(displayedPlan)||resume.dataset.submitting==='true';
}
function planResponseMetrics(el,response){
  // A held receipt retains its original provider counters. Do not infer their
  // scope or synthesize normalized totals when the observation omits a wire.
  const usage=response.usage||{};el.replaceChildren();
  for(const [field,label]of [['input_tokens','Input tokens'],['output_tokens','Output tokens'],['prompt_tokens','Prompt tokens'],['completion_tokens','Completion tokens'],['total_tokens','Total tokens'],['cached_tokens','Cached tokens'],['reasoning_tokens','Reasoning tokens'],['cache_read_input_tokens','Cache read input tokens'],['cache_creation_input_tokens','Cache write input tokens'],['promptTokenCount','Prompt token count'],['candidatesTokenCount','Candidate token count'],['totalTokenCount','Total token count'],['thoughtsTokenCount','Thought token count'],['cachedContentTokenCount','Cached content token count']])if(Number.isSafeInteger(usage[field])&&usage[field]>=0)el.append(node('span',label+' '+count(usage[field])));
  for(const group of ['input_tokens_details','output_tokens_details','prompt_tokens_details','completion_tokens_details'])for(const field of ['cached_tokens','reasoning_tokens','audio_tokens','accepted_prediction_tokens','rejected_prediction_tokens'])if(Number.isSafeInteger(usage[group]?.[field])&&usage[group][field]>=0)el.append(node('span',group+'.'+field+' '+count(usage[group][field])));
  if(response.model)el.append(node('span',response.model));if(Number.isFinite(response.first_token_ms)&&response.first_token_ms>=0)el.append(node('span','First token '+(response.first_token_ms/1000).toFixed(2)+'s'));if(Number.isFinite(response.elapsed_ms)&&response.elapsed_ms>=0)el.append(node('span',(response.elapsed_ms/1000).toFixed(2)+'s'));
  el.title='Original provider-supplied counters and backend-measured timings. Missing counters remain unavailable; totals and token scope are never inferred.';
}
function nestedQuestionForm(planId,childId,question,binding){
  const form=node('form',undefined,'plan-input'),format=node('select'),input=node('textarea');
  const button=node('button','Send answer','primary'),error=node('p','','plan-input-error');
  for(const [kind,label] of [['text','Written answer'],['json','Structured JSON']]){
    const option=node('option',label);option.value=kind;format.append(option);
  }
  format.setAttribute('aria-label','Answer format for '+childId);
  input.setAttribute('aria-label','Answer for '+childId);
  input.placeholder='Write your answer…';input.maxLength=16384;
  format.onchange=()=>{error.textContent='';input.placeholder=format.value==='json'?'{}':'Write your answer…';};
  button.type='submit';
  form.append(node('p','Your answer continues this task. File changes and external tools keep their separate approvals.',
    'inspection-note'),format,input,error,button);
  const row={form,button,request:question.id,planId,submitting:false};
  form.onsubmit=event=>{
    event.preventDefault();
    if(nestedPlanRows.get(binding)!==row||!form.isConnected||!planSelected()||button.disabled)return;
    const owner=displayedPlan.nested_plans.find(entry=>entry.plan.id===planId);
    const current=owner?.questions.find(entry=>entry.id===row.request);
    if(!current||current.state!=='waiting'||current.backend_node_id!==question.backend_node_id||
       current.definition_revision!==question.definition_revision||current.published_event_seq!==question.published_event_seq)return;
    try{
      let raw;
      if(format.value==='text'){
        if(!input.value.trim())throw new Error('Enter an answer.');
        raw=JSON.stringify({answer:input.value});
      }else if(format.value==='json'){
        const parsed=JSON.parse(input.value);
        if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Enter a valid JSON object.');
        raw=input.value;
      }else throw new Error('Choose an answer format.');
      if(new TextEncoder().encode(raw).length>16384)throw new Error('Your answer is too long. Use a shorter answer.');
      error.textContent='';row.submitting=true;button.disabled=true;
      api.postMessage({type:'plan-input',root:displayedPlan.run.id,plan_id:planId,request:question.id,
        backend_node_id:question.backend_node_id,definition_revision:question.definition_revision,
        published_event_seq:question.published_event_seq,input_json:raw,expected_revision:owner.plan.revision,
        expected_state_sequence:owner.plan.state_sequence});
    }catch(problem){
      row.submitting=false;planControls();
      error.textContent=problem instanceof SyntaxError?'Enter a valid JSON object.':problem.message;
    }
  };
  return row;
}
function planView(value){
  if(!value?.plan){clearPlan();return;}
  if(displayedPlan?.run.id!==value.run.id||displayedPlan?.plan.id!==value.plan.id){clearPlan();
    const heading=node('h3');heading.id='plan-heading';const summary=node('div',undefined,'plan-summary');summary.id='plan-summary';
    const ledger=node('details',undefined,'plan-ledger');ledger.append(node('summary','Accepted revisions and model calls'));ledger.id='plan-ledger';
    const tasks=node('div');tasks.id='plan-tasks';const resume=node('button','Resume ready plan','primary');resume.id='plan-resume';
    resume.onclick=()=>{if(!planSelected()||!planCanResume(displayedPlan)||resume.disabled)return;resume.disabled=true;resume.dataset.submitting='true';api.postMessage({type:'plan-resume',root:displayedPlan.run.id,plan_id:displayedPlan.plan.id,expected_revision:displayedPlan.plan.revision,expected_state_sequence:displayedPlan.plan.state_sequence});};
    byId('plan-view').append(heading,summary,ledger,tasks,resume);
  }
  const focusedQuestion=document.activeElement?.closest('.nested-plan .plan-input')?document.activeElement:null;
  const previousQuestions=new Map(nestedPlanRows);
  const expandedOwners=new Set([...byId('plan-view').querySelectorAll('.nested-plan[open]')].map(el=>el.dataset.owner));
  const sameRevision=displayedPlan?.plan?.revision===value.plan.revision&&
    displayedPlan?.plan?.state_sequence===value.plan.state_sequence;
  displayedPlan=value;nestedPlanRows.clear();byId('plan-view').hidden=false;byId('empty').hidden=true;
  const plan=value.plan;byId('plan-heading').textContent='Agent plan · revision '+plan.revision+' · '+plan.state;
  const summary=byId('plan-summary');summary.replaceChildren(node('p','Plan '+plan.id+' · observed state '+plan.state_sequence,'inspection-note'));
  const readiness=node('div',undefined,'metrics');for(const [label,key]of [['Ready','ready'],['Blocked','blocked'],['Running','claimed'],['Human','waiting_human']])readiness.append(node('span',label+' '+plan[key].length));summary.append(readiness);
  if(value.budget){const budget=value.budget;summary.append(node('p','Children '+budget.children_admitted+'/'+budget.max_children+' · reserved '+budget.planned_children_reserved+' · parallel limit '+budget.max_parallel,'inspection-note'),node('p','Model attempts '+budget.model_calls_reserved+'/'+budget.max_model_calls+' · held parent continuations '+budget.parent_calls_held+' · active-time limit '+(budget.wall_limit_ms/1000)+'s','inspection-note'));}
  if(value.policy){const detail=node('details');detail.append(node('summary','Admitted native policy · revision '+value.policy.revision),node('p','Up to '+value.policy.limits.max_nodes+' tasks, '+value.policy.limits.max_revisions+' revisions and '+value.policy.limits.max_humans+' human questions.','inspection-note'));
    for(const preset of value.policy.presets)detail.append(node('p',preset.id+' · version '+preset.revision+' · '+preset.turn_limit+' model turns · '+(preset.readonly?'read-only':'existing approval-controlled effects'),'inspection-note'));summary.append(detail);}
  if(plan.halted)summary.append(node('p','An uncertain outcome blocks automatic progress. Inspect the recorded operations.','inspection-note'));
  if(!value.enabled&&value.run.state==='paused')summary.append(node('p','This owner is retained for inspection. Its current backend configuration cannot resume it.','inspection-note'));
  const ledger=byId('plan-ledger');while(ledger.children.length>1)ledger.lastChild.remove();
  for(const revision of value.revisions){const detail=node('details');detail.append(node('summary','Revision '+revision.revision+' · accepted call '+revision.call_id),node('pre',JSON.stringify(revision.spec,null,2)));ledger.append(detail);}
  for(const call of value.calls){const card=node('section',undefined,'plan-call');card.append(node('strong',call.name+' · '+call.state),node('p','Accepted call '+call.id+' · provider call '+call.provider_tool_call_id+' · originating attempt '+call.origin_attempt_id,'inspection-note'));
    if(call.pending){card.append(node('p','Actual model response held until this plan call reports its result.','inspection-note'));if(call.response&&Object.keys(call.response).length){const info=node('div',undefined,'metrics');planResponseMetrics(info,call.response);card.append(info);}}ledger.append(card);}
  const appendChildHistory=(container,childId,label)=>{if(!ownedObservation||ownedObservation.parent_id!==value.run.id)return;const child=ownedObservation.children.find(item=>item.run.id===childId),history=ownedObservation.histories[childId];if(!child||!Array.isArray(history)||!history.length)return;const transcript=node('details',undefined,'nested-owner-history');transcript.append(node('summary',label+' · '+child.run.state+' · '+history.length+' saved messages'));for(const message of history)if(message.role!=='user')entry(message.role,message.data,transcript);container.append(transcript);};
  const renderNestedOwner=owner=>{const detail=node('details',undefined,'nested-plan');
    detail.dataset.owner=owner.plan.id;detail.open=expandedOwners.has(owner.plan.id);
    detail.append(node('summary','Nested plan · '+owner.plan.state+' · revision '+owner.plan.revision));detail.append(node('p','Owner '+owner.owner_run_id+' · run '+owner.run.state+' · plan '+owner.plan.id+' · depth '+owner.depth,'inspection-note'));appendChildHistory(detail,owner.owner_run_id,'Nested owner history');
    const children=node('ul');
    for(const child of owner.plan.nodes){
      const item=node('li',child.id+' · '+child.type+' · '+child.state+(child.child_state?' / '+child.child_state:''));
      if(child.type==='agent')item.append(node('span',' · '+child.preset+' · '+child.objective,'inspection-note'));
      else if(child.type==='tool')item.append(node('span',' · '+child.tool,'inspection-note'));
      else item.append(node('span',' · '+child.question,'inspection-note'));
      const question=owner.questions.find(entry=>entry.id===child.human_request_id);
      if(child.type==='human'&&question?.state==='waiting'&&['paused','running'].includes(value.run.state)){
        const binding=JSON.stringify([owner.plan.id,question.id,question.backend_node_id,
          question.definition_revision,question.published_event_seq]);
        const row=previousQuestions.get(binding)||nestedQuestionForm(owner.plan.id,child.id,question,binding);
        nestedPlanRows.set(binding,row);
        item.append(row.form);
      }
      children.append(item);
      if(child.type==='agent'&&child.child_run_id)appendChildHistory(item,child.child_run_id,'Agent history · '+child.id);
      for(const nested of value.nested_plans){
        if(nested.parent_plan_id===owner.plan.id&&nested.parent_node_label===child.id)item.append(renderNestedOwner(nested));
      }
    }
    detail.append(children);
    if(owner.plan.halted)detail.append(node('p','Nested work has an uncertain outcome and is halted for inspection.','inspection-note'));for(const call of owner.calls){const callEntry=node('p',call.name+' · '+call.state+' · '+call.id,'inspection-note');detail.append(callEntry);if(call.pending&&call.response){const info=node('div',undefined,'metrics nested-call-metrics');planResponseMetrics(info,call.response);detail.append(info);}}return detail;};
  for(const task of plan.nodes){let row=planRows.get(task.backend_node_id);
    if(!row){const card=node('details',undefined,'graph-node plan-node');card.dataset.node=task.id;const heading=node('summary'),body=node('div');card.append(heading,body);row={card,heading,body};planRows.set(task.backend_node_id,row);byId('plan-tasks').append(card);}
    row.heading.textContent=task.id+' · '+task.type+' · '+task.state+(task.child_state?' / '+task.child_state:'');
    const question=value.questions.find(question=>question.id===task.human_request_id);
     const definitionSignature=JSON.stringify([task.type,task.definition_revision,task.claim_id,task.objective,task.question,task.preset,task.tool,task.arguments_json,task.depends_on,
       question?.backend_node_id,question?.definition_revision,question?.published_event_seq]);
    if(!row.rendered||row.request!==question?.id||row.definitionSignature!==definitionSignature){row.body.replaceChildren();row.form=undefined;row.button=undefined;row.request=question?.id;row.submitting=false;row.rendered=true;row.definitionSignature=definitionSignature;
       const toolDescription=task.type==='tool'?(task.tool?.startsWith('mcp_')?'MCP action · '+task.tool+' · controller approval required':'Read-only workspace tool · '+task.tool+' · no model call'):'';
       row.body.append(node('p',task.type==='human'?task.question:task.type==='tool'?toolDescription:task.objective,'plan-objective'));
       if(task.type==='tool'){const args=node('details');args.append(node('summary','Tool arguments'),node('pre',task.arguments_json));row.body.append(args);}
      const edges=node('div',undefined,'plan-dependencies');edges.append(node('span',task.depends_on.length?'Depends on: ':'No dependencies'));
      for(const edge of task.depends_on){const link=node('button',edge.task+' → '+task.id+' · '+edge.require,'plan-edge');link.type='button';link.onclick=()=>{const target=[...planRows.values()].find(row=>row.card.dataset.node===edge.task);target?.card.scrollIntoView?.({block:'nearest'});};edges.append(link);}row.body.append(edges);
       if(task.type==='agent')row.body.append(node('p',task.preset+' · version '+task.preset_revision+(task.preset==='workspace.coding'?' · effects keep their own approvals':' · read-only'),'inspection-note'));
      const identity=node('details');identity.append(node('summary','Actual task identity'),node('p','Node '+task.backend_node_id+' · definition '+task.definition_revision+(task.claim_id?' · claim '+task.claim_id+' / '+task.claim_revision:''),'inspection-note'));row.body.append(identity);
    }
    const waiting=question?.state==='waiting'&&['paused','running'].includes(value.run.state);
    if(waiting&&!row.form){const form=node('form',undefined,'plan-input'),format=node('select'),input=node('textarea'),button=node('button','Send answer','primary'),error=node('p','','plan-input-error');
      format.setAttribute('aria-label','Answer format for '+task.id);for(const [value,label]of [['text','Written answer'],['json','Structured JSON']]){const option=node('option',label);option.value=value;format.append(option);}format.value='text';input.setAttribute('aria-label','Answer for '+task.id);input.placeholder='Write your answer…';input.maxLength=16384;format.onchange=()=>{row.error.textContent='';input.placeholder=format.value==='json'?'{}':'Write your answer…';};button.type='submit';form.append(node('p','Your answer continues this task. File changes, commands and external tools keep their separate approvals.','inspection-note'),format,input,error,button);row.body.append(form);Object.assign(row,{form,format,input,button,error});
      const binding={root:value.run.id,plan_id:plan.id,request:question.id,backend_node_id:question.backend_node_id,definition_revision:question.definition_revision,published_event_seq:question.published_event_seq};
      form.onsubmit=event=>{event.preventDefault();const current=displayedPlan?.questions.find(item=>item.id===binding.request);if(!form.isConnected||row.form!==form||!planSelected()||displayedPlan.plan.id!==binding.plan_id||!current||current.backend_node_id!==binding.backend_node_id||current.definition_revision!==binding.definition_revision||current.published_event_seq!==binding.published_event_seq||button.disabled)return;
        try{let raw;
          if(format.value==='text'){if(!input.value.trim())throw new Error('Enter an answer.');raw=JSON.stringify({answer:input.value});}
          else if(format.value==='json'){const parsed=JSON.parse(input.value);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Enter a valid JSON object.');raw=input.value;}
          else throw new Error('Choose an answer format.');
          if(new TextEncoder().encode(raw).length>16384)throw new Error('Your answer is too long. Use a shorter answer.');row.error.textContent='';row.submitting=true;button.disabled=true;api.postMessage({type:'plan-input',...binding,input_json:raw,expected_revision:displayedPlan.plan.revision,expected_state_sequence:displayedPlan.plan.state_sequence});
        }catch(error){row.error.textContent=error instanceof SyntaxError?'Enter a valid JSON object.':error.message;}};
    }else if(!waiting&&row.form){row.form.remove();row.form=undefined;row.button=undefined;row.submitting=false;}
    row.body.querySelector('.plan-observation')?.remove();if(task.outcome_json){const detail=node('details',undefined,'plan-observation');detail.append(node('summary','Recorded outcome · '+task.effect_state),node('pre',task.outcome_json));row.body.append(detail);}
    row.body.querySelectorAll(':scope > .nested-plan').forEach(detail=>detail.remove());for(const owner of value.nested_plans)if(owner.parent_plan_id===plan.id&&owner.parent_node_label===task.id)row.body.append(renderNestedOwner(owner));
  }
  const resume=byId('plan-resume');resume.hidden=!planCanResume(value);if(!sameRevision)delete resume.dataset.submitting;planControls();
  if(focusedQuestion?.isConnected&&document.activeElement===document.body)focusedQuestion.focus({preventScroll:true});
}
const needsModelSelection=()=>!!profileState&&(!profileState.active||!byId('model').value);
const canExecute=()=>byId('workflow').value?workflowExecutable:execution&&!needsModelSelection();
const panelCommands=new Map([
  ['/activity','Inspect current work and tool history'],
  ['/metrics','View session usage and timing'],
  ['/usage','View session usage, token counts and timing'],
  ['/files','Browse workspace files'],
  ['/changes','Review working tree changes']
]);
function panelTarget(input){
  const value=input.trimEnd();
  if(value==='/usage'||value==='/metrics')return byId('details-metrics')||byId('editor-metrics');
  return panelCommands.has(value)?byId('details-'+value.slice(1)):null;
}
const skillShortcut=input=>/^\/skills(?:[ \t]+([^\r\n]+))?$/i.exec(input.trimEnd());
function guideAvailable(){
  return !!skillSnapshot&&!skillPending&&!skillSnapshot.catalogueError&&!byId('skills-view').hidden;
}
function reviewShortcut(input){
  if(input.trimEnd()==='/mcp')return 'MCP settings';
  if(skillShortcut(input))return 'workspace skills';
}
function revealSection(section){
  for(let parent=section;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
}
const newShortcut=input=>/^\/new(?:\s|$)/i.test(input);
const newDescription='Create a conversation in this workspace. Active runs continue.';
let pendingSend,checkReceipt,pendingSelection,pendingCreation,creationDraft,draftRevision=0;
function settleCreation(ticket){
  if(!pendingCreation||pendingCreation!==ticket)return;
  pendingCreation=creationDraft=undefined;
  byId('new').disabled=false;
  refreshSendControl();
}
function loadConversation(id){
  blockerReview=undefined;
  updateForkContext(id);
  syncStopControl();
  const ticket=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();
  pendingSelection={id,ticket,failed:false};
  refreshSendControl();
  try{api.postMessage({type:'select',id,selectionTicket:ticket});}
  catch{selectionResult({id,selectionTicket:ticket,ready:false});}
}
function selectionResult(message){
  if(!pendingSelection||message.selectionTicket!==pendingSelection.ticket||message.id!==pendingSelection.id)return;
  if(message.ready===true)pendingSelection=undefined;
  else{
    pendingSelection.failed=true;
    byId('status').textContent='Conversation unavailable. Retry loading it. Your draft is kept.';
  }
  refreshSendControl();
}
function receiptToCheck(){
  return checkReceipt?.text===byId('prompt').value?checkReceipt:undefined;
}
let rejectedDraft=false;
const forkContext=node('div','Fork · This conversation can include earlier messages. Use /new for an empty conversation.','usage-caption');
forkContext.id='fork-context';
forkContext.hidden=true;
byId('prompt-files').before(forkContext);
const forkIds=new Set();
function updateForkContext(id){
  forkContext.hidden=!forkIds.has(id);
  updateForkMetrics();
}
function updateForkMetrics(){
  const panel=byId('inspector-metrics');
  panel?.querySelector('.fork-scope')?.remove();
  if(!forkContext.hidden)panel?.querySelector('h3')?.after(node('p','Only turns run in this fork count toward usage. Earlier messages may still inform replies.','usage-caption fork-scope'));
}
const submissionNotice=node('div');
submissionNotice.id='submission-notice';submissionNotice.hidden=true;
submissionNotice.setAttribute('role','alert');
byId('prompt-files').after(submissionNotice);
const showActiveTurn=node('button','Show active turn →');
showActiveTurn.id='show-active-turn';showActiveTurn.type='button';
showActiveTurn.hidden=true;
const checkPrevious=node('button');
checkPrevious.id='check-previous';checkPrevious.type='button';checkPrevious.hidden=true;
checkPrevious.onclick=()=>{
  if(!checkReceipt||receiptToCheck()||pendingSelection||pendingSend||pendingCreation)return;
  submitPrompt(checkReceipt.text,checkReceipt);
};
const commandWait=node('div','Commands can’t be queued. Send this command after the current turn finishes.','usage-caption');
commandWait.id='command-wait';commandWait.hidden=true;commandWait.setAttribute('role','status');
const retryDraftWait=node('div',undefined,'usage-caption');
retryDraftWait.id='retry-draft-wait';retryDraftWait.hidden=true;retryDraftWait.setAttribute('role','status');
submissionNotice.after(commandWait,retryDraftWait,checkPrevious,showActiveTurn);
let retryDraft,retryDraftTimer;
// A provider's retry deadline applies to the restored draft, including
// appended instructions. Never schedule a send or block receipt checks.
function waitingToRetry(){
  if(!retryDraft)return false;
  if(Date.now()>=retryDraft.until){retryDraft=undefined;return false;}
  // Match on a whitespace boundary so "Build again" keeps the wait,
  // while "Buildkite status" is an independent prompt. Preserve the draft.
  const text=byId('prompt').value.trimStart(),original=retryDraft.text;
  return retryDraft.key===draftKey&&!byId('workflow').value&&
    retryDraft.provider===byId('footer-provider').value&&retryDraft.model===byId('model').value&&
    original.length>0&&text.startsWith(original)&&
    (text.length===original.length||/\s/u.test(text[original.length]));
}
// Local shortcuts and receipt lookups are handled before this admission
// guard. A doubled slash is a literal prompt in decodeChatPrompt.
function commandMustWait(text){
  return (activeRun||sessionBusy)&&text.startsWith('/')&&!text.startsWith('//');
}
let backgroundRun;
function refreshActiveTurn(target){
  if(backgroundRun!==target?.id)showActiveTurn.textContent='Show active turn →';
  backgroundRun=target?.id;
  showActiveTurn.hidden=!target;
  showActiveTurn.onclick=target?()=>api.postMessage({type:'select-run',id:target.id}):null;
}
// Ordinary draft switches stay in memory. A late acknowledgement belongs to
// its original draft. Browser refresh can hand off one unsent text draft.
const drafts=new Map();
let emptyCatalogue=false;
let draftKey,renderedSession,renderedWorkspace,attachmentRevision;
// A receipt may need the original references to check the attachment hash.
// Never restore these as staged files or carry them into a new submission.
function receiptFilesValid(files){
  return Array.isArray(files)&&files.length>0&&files.length<=32&&files.every(file=>
    file&&typeof file==='object'&&!Array.isArray(file)&&
    Object.keys(file).every(key=>['path','folder_id','name'].includes(key))&&
    typeof file.path==='string'&&file.path.length<=4096&&!/^[A-Za-z]:/.test(file.path)&&
    !/[\\\x00-\x1f]/.test(file.path)&&file.path.split('/').every(part=>part&&part!=='.'&&part!=='..')&&
    typeof file.folder_id==='string'&&file.folder_id.length>0&&file.folder_id.length<=256&&
    (file.name===undefined||typeof file.name==='string'&&file.name.length<=255));
}
function browserReloadDraft(){
  if(!globalThis.xMindView)return;
  const key='xmind.view.reloadDraft.v1',maxAge=60000;
  // Keep receipt-bearing drafts separate so older pages never offer Send
  // for a prompt whose original admission is still unresolved.
  const recoveryKey='xmind.view.reloadCheck.v1';
  let saved,navigation,recovery=false;
  // Consume before connecting. Never restore a duplicated tab, history
  // traversal, stale entry or a prompt from a different selection.
  try{
    const pending=sessionStorage.getItem(recoveryKey);
    recovery=pending!==null;
    const value=pending??sessionStorage.getItem(key);
    sessionStorage.removeItem(recoveryKey);
    sessionStorage.removeItem(key);
    if(value&&value.length<=1600000&&performance.getEntriesByType('navigation')[0]?.type==='reload')
      saved=JSON.parse(value);
  }catch{}
  window.navigation?.addEventListener('navigate',event=>{
    navigation={type:event.navigationType,signal:event.signal};
  });
  window.addEventListener('pagehide',event=>{
    // Browser-initiated reloads can deliver pagehide without a navigate
    // event. Require positive reload evidence on the receiving page.
    if((navigation&&(navigation.type!=='reload'||navigation.signal?.aborted))||
       event.persisted||!renderedWorkspace||pendingSelection)return;
    // Before the first session save only plain text that has never been submitted.
    if(!renderedSession&&(!emptyCatalogue||pendingSend||checkReceipt||rejectedDraft||
       !submissionNotice.hidden))return;
    let receipt=checkReceipt;
    let files=receipt?.files;
    if(pendingSend){
      if(pendingSend.key!==draftKey)return;
      receipt=receipt??(pendingSend.dispatched&&{...pendingSend.dispatched,text:pendingSend.prompt});
      files=pendingSend.files;
      // Without a durable ID the interrupted POST cannot be safely checked.
      if(!receipt)return;
    }
    if(promptFiles.length&&(!receipt||JSON.stringify(promptFiles)!==JSON.stringify(files)))return;
    if(!receipt&&!submissionNotice.hidden&&!rejectedDraft)return;
    const text=byId('prompt').value;
    // Clearing the composer does not cancel an already dispatched request.
    // Keep a blank edit only alongside its scoped, read-only lookup.
    if((!receipt&&!text.trim())||text.length>262144)return;
    // The original text belongs to the read-only receipt. Keep an edit
    // separate so a reload cannot turn the original POST into a fresh Send.
    const entry={scope:draftKey,at:Date.now(),text:receipt?.text??text};
    if(entry.text!==text)entry.edited=text.trim()?text:'';
    if(entry.text.length>262144||!entry.text.trim())return;
    if(receipt){
      if(files?.length){
        if(!receiptFilesValid(files))return;
        entry.files=files;
      }
      if(receipt.checkRun)entry.checkRun=receipt.checkRun;
      else if(receipt.checkQueue)entry.checkQueue=receipt.checkQueue;
      else return;
    }
    try{sessionStorage.setItem(receipt?recoveryKey:key,JSON.stringify(entry));}catch{}
  });
  return scope=>{
    const entry=saved;saved=undefined;
    const prompt=byId('prompt');
    if(!entry||entry.scope!==scope||!renderedWorkspace||(!renderedSession&&(!emptyCatalogue||recovery))||
       (!recovery&&(entry.checkRun!==undefined||entry.checkQueue!==undefined))||
       !Number.isSafeInteger(entry.at)||entry.at>Date.now()||Date.now()-entry.at>maxAge||
       typeof entry.text!=='string'||entry.text.length>262144||!entry.text.trim()||
       prompt.value||promptFiles.length||pendingSend||checkReceipt)return;
    if(entry.edited!==undefined&&(!recovery||typeof entry.edited!=='string'||
       (entry.edited!==''&&!entry.edited.trim())||entry.edited.length>262144))return;
    if(entry.files!==undefined&&(!recovery||!receiptFilesValid(entry.files)))return;
    if(recovery){
      const {checkRun,checkQueue}=entry;
      if(typeof checkRun==='string'&&/^[a-f0-9]{32}$/.test(checkRun)&&checkQueue===undefined)
        checkReceipt={text:entry.text,checkRun};
      else if(typeof checkQueue==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(checkQueue)&&checkRun===undefined)
        checkReceipt={text:entry.text,checkQueue};
      else return;
      checkReceipt.files=entry.files??[];
      checkReceipt.restored=true;
      submissionNotice.textContent=receiptNotice(checkReceipt);
      submissionNotice.hidden=entry.edited!==undefined;
    }
    prompt.value=entry.edited??entry.text;++draftRevision;resizePrompt();
  };
}
const restoreReloadDraft=browserReloadDraft();
function syncDraftFiles(){
  showPromptFiles();
  api.postMessage({type:'prompt-files-change',files:promptFiles,revision:attachmentRevision});
}
function switchDraft(session,workspace,empty=false){
  const wasEmpty=emptyCatalogue;
  emptyCatalogue=empty&&session==null;
  const next=JSON.stringify([workspace??null,session??null]);
  const prompt=byId('prompt');
  if(next===draftKey)return;
  blockerReview=undefined;
  clearInboxClaims();
  clearCompletedActions();failedPrompts.clear();cancelledPrompts.clear();resetFailure();historySignature=undefined;
  refreshActiveTurn();
  // Consume the shortcut only when the view actually changes conversation.
  // A rejected creation or text typed in the meantime keeps its draft.
  if(creationDraft&&creationDraft.key===draftKey&&creationDraft.revision===draftRevision&&
     creationDraft.text===prompt.value&&session&&session!==renderedSession&&workspace===renderedWorkspace){
    prompt.value='';creationDraft=undefined;resizePrompt();
  }
  // First admission creates a session for the current unassigned draft.
  if(draftKey!==undefined&&(renderedWorkspace!==workspace||renderedSession!=null||
     (wasEmpty&&globalThis.xMindView&&!pendingSend&&!creationDraft))){
    if(prompt.value||promptFiles.length)drafts.set(draftKey,{text:prompt.value,files:promptFiles.slice(),
      revision:draftRevision,attachmentRevision,checkReceipt,rejectedDraft,retryDraft,notice:submissionNotice.hidden?'':submissionNotice.textContent});
    else drafts.delete(draftKey);
    const saved=drafts.get(next);
    drafts.delete(next);
    prompt.value=saved?.text??'';draftRevision=saved?.revision??0;
    checkReceipt=saved?.checkReceipt;rejectedDraft=!!saved?.rejectedDraft;
    retryDraft=saved?.retryDraft;
    const updateFiles=promptFiles.length||saved?.files.length;
    promptFiles=saved?.files??[];attachmentRevision=saved?.attachmentRevision;
    if(updateFiles)syncDraftFiles();
    submissionNotice.textContent=saved?.notice??'';submissionNotice.hidden=!saved?.notice;
    commandMenu.close();resizePrompt();
  }else if(pendingSend)pendingSend.key=next;
  draftKey=next;renderedSession=session;renderedWorkspace=workspace;
  // A picker change updates selectedOptions before the sessions reply arrives.
  // Retire the previous acknowledgement at the same time as its draft.
  accessState=undefined;accessPending=false;refreshAccess();
  restoreReloadDraft?.(next);
  refreshSendControl();
}
function receiptNotice(receipt){
  const n=receipt.files?.length;
  return (receipt.checkQueue?'Queue unconfirmed. Use Check queue to look up the original prompt without sending another.'
    :'Send unconfirmed. Use Check run to find the original request without sending another.')+
    (n?' Checking '+n+' original file reference'+(n===1?'':'s')+'.':'');
}
const queueCancellationNotice='Queued prompt cancelled. Your draft is kept. Sending again starts a new request.';
function finishSend(message){
  if(!pendingSend||message.ticket!==pendingSend.ticket)return;
  const submitted=pendingSend,prompt=byId('prompt');
  pendingSend=undefined;
  const active=submitted.key===draftKey;
  const draft=active?{text:prompt.value,revision:draftRevision,files:promptFiles}:drafts.get(submitted.key);
  if(draft){
    const unchanged=draft.revision===submitted.revision&&draft.text===submitted.prompt;
    if(message.accepted===true){
      if(active)checkReceipt=undefined;
      else draft.checkReceipt=undefined;
      if(unchanged){
        draft.text='';
        if(active){prompt.value='';commandMenu.close();resizePrompt();}
      }
      if(submitted.files.length&&!submitted.restored){
        draft.files=draft.files.filter(file=>!submitted.files.includes(file));
        if(active){promptFiles=draft.files;syncDraftFiles();}
      }
      if(!active&&!draft.text&&!draft.files.length)drafts.delete(submitted.key);
    }else{
      // Undo can restore the exact submitted text after its revision changes.
      // Keep the ID scoped to the original text even while another draft is visible.
      const id=submitted.checkRun??message.checkRun;
      const queued=submitted.checkQueue??message.checkQueue;
      if(message.queueCancelled){
        draft.checkReceipt=undefined;
        if(active)checkReceipt=undefined;
      }else if(typeof queued==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(queued)){
        draft.checkReceipt={text:submitted.prompt,checkQueue:queued,files:submitted.files,restored:submitted.restored};
        if(active)checkReceipt=draft.checkReceipt;
      }else if(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)){
        draft.checkReceipt={text:submitted.prompt,checkRun:id,files:submitted.files,restored:submitted.restored};
        if(active)checkReceipt=draft.checkReceipt;
      }
      if(draft.text!==submitted.prompt){refreshSendControl();return;}
      draft.rejectedDraft=!draft.checkReceipt&&['queue_full','queue_missing','busy','rejected'].includes(message.rejection);
      if(active)rejectedDraft=draft.rejectedDraft;
      draft.notice=message.queueCancelled?queueCancellationNotice
        :draft.checkReceipt?receiptNotice(draft.checkReceipt)
        :message.rejection==='queue_full'?'Queue full. Your prompt was not queued. Wait for space or cancel a queued prompt, then try again.'
        :message.rejection==='queue_missing'?'Queue unavailable. Your draft is kept. Copy it, reconnect to xMind and check the conversation before sending again.'
        :message.rejection==='busy'?'Workspace busy. Your prompt was not sent. Wait for a run to finish, then try again.'
        :message.rejection==='rejected'?'xMind rejected this prompt. Your draft is kept. Review the error before retrying.'
        :submitted.queue?'Queue unconfirmed. Check the queue and conversation before retrying.'
        :'Send unconfirmed. Check the conversation before retrying.';
      if(active){submissionNotice.textContent=draft.notice;submissionNotice.hidden=false;}
    }
  }
  refreshSendControl();
}
const workspaceControl=globalThis.xMindView&&byId('workspace-control');
const switchingWorkspace=()=>workspaceControl?.dataset.switching==='true';
const refreshSendControl=()=>{
  clearTimeout(retryDraftTimer);
  retryDraftWait.hidden=true;
  // History can render before the selection ticket settles. Neither
  // recovery action can insert a draft while selection is pending.
  const edit=byId('edit-failed-prompt'),follow=byId('draft-follow-up');
  if(edit)edit.disabled=!!pendingSelection||!!pendingPrompt;
  if(follow)follow.disabled=!!pendingSelection;
  checkPrevious.hidden=!checkReceipt||!!receiptToCheck();
  checkPrevious.disabled=!!(pendingSelection||pendingSend||pendingCreation);
  if(!checkPrevious.hidden){
    const label=checkReceipt.checkQueue?'Check previous queue entry':'Check previous run';
    if(checkPrevious.textContent!==label)checkPrevious.textContent=label;
    checkPrevious.title='Previous submission unconfirmed. Check it without sending this draft.';
  }
  const button=byId('send'),target=panelTarget(byId('prompt').value);
  const show=(label,title,disabled,waiting=false)=>{
    commandWait.hidden=!waiting;
    // Edge can retain the previous accessible action even after both text
    // and aria-label change. Give a changed action a fresh accessibility node.
    const replace=globalThis.xMindView&&button.textContent!==label;
    const control=replace?button.cloneNode(false):button;
    if(control.textContent!==label)control.textContent=label;
    if(control.getAttribute('aria-label')!==label)control.setAttribute('aria-label',label);
    control.title=title;
    control.disabled=disabled;
    if(replace){
      const focused=document.activeElement===button;
      button.onclick=null;
      control.onclick=send;
      button.replaceWith(control);
      if(focused&&!disabled)control.focus({preventScroll:true});
    }
  };
  if(switchingWorkspace())return show('Switching…','Waiting for the selected workspace',true);
  if(pendingCreation)return show('Creating…','Waiting for the new conversation',true);
  if(newShortcut(byId('prompt').value))return show('Create →',newDescription,!!(pendingSend||pendingSelection||byId('new').disabled));
  if(byId('prompt').value.trimEnd()==='/help')return show('Open →','Open command help without a model request',false);
  const review=reviewShortcut(byId('prompt').value);
  if(review)return show('Open →','Open '+review+' without a model request',false);
  if(target)return show('Open →','Open '+(target.id==='editor-metrics'?'Session metrics':target.textContent)+' without a model request',false);
  if(pendingSelection)return pendingSelection.failed
    ?show('Retry load','Reload the conversation without sending your draft',false)
    :show('Loading…','Waiting for conversation history and permissions',true);
  if(pendingSend?.checkQueue)return show('Checking…','Looking up the original queued prompt',true);
  if(pendingSend?.checkRun)return show('Checking…','Looking up the original run',true);
  if(pendingSend)return show('Sending…','Waiting for xMind to accept this prompt',true);
  if(receiptToCheck()?.checkQueue)return show('Check queue','Check the original queued prompt without sending another',false);
  if(receiptToCheck()?.checkRun)return show('Check run','Check the original submission without sending or queuing another prompt',false);
  if(commandMustWait(byId('prompt').value))return show('Wait',commandWait.textContent,true,true);
  if(waitingToRetry()){
    const time=new Date(Math.ceil(retryDraft.until/1000)*1000).toLocaleString();
    retryDraftWait.textContent='Provider requested a wait. Send this draft after '+time+' (local time). Nothing will be sent automatically.';
    retryDraftWait.hidden=false;
    retryDraftTimer=setTimeout(refreshSendControl,Math.min(2147483647,Math.max(1,retryDraft.until-Date.now())));
    return show('Wait',retryDraftWait.textContent,true);
  }
  if(activeRun||sessionBusy)return show('Queue ↑','Queue this prompt after the active turn',!byId('sessions').value);
  show('Send ↑',!byId('workflow').value&&needsModelSelection()?'Choose a model in the sidebar footer':'Send · Enter',!canExecute());
};
if(workspaceControl){
  const syncWorkspaceLock=()=>{
    const switching=switchingWorkspace();
    byId('prompt').readOnly=switching;
    byId('cancel').disabled=switching||!!cancellingRun;
    for(const id of ['operations','inbox-status','approval-notice'])byId(id).inert=switching;
    refreshSendControl();
  };
  new MutationObserver(syncWorkspaceLock).observe(workspaceControl,{attributes:true,attributeFilter:['data-switching']});
}
// A background read or another control's failure never acknowledges a write.
function releaseFailedAction(action,text){
  const {type,root,plan_id,request}=action;
  if(type==='decide'||type==='check-decision'){
    const row=operationRows.get(action.id);
    if(!row?.deciding||!row.section.isConnected)return;
    if(type==='check-decision'){
      if(row.checkTicket!==action.ticket||!row.checkButton)return;
      delete row.checkTicket;
      row.checkButton.disabled=false;
      row.checkNote.textContent='Could not check the approval. Refresh history or check again.';
      tickApprovals();
      return;
    }
    if(row.checkButton)return;
    const note=node('p','Decision unconfirmed. Check the saved approval before deciding again.','inspection-note');
    note.setAttribute('role','alert');
    const check=node('button','Check approval');
    row.checkButton=check;
    row.checkNote=note;
    check.onclick=()=>{
      if(check.disabled||row!==operationRows.get(action.id)||!check.isConnected||switchingWorkspace()||pendingSelection)return;
      check.disabled=true;
      const ticket=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();
      row.checkTicket=ticket;
      api.postMessage({type:'check-decision',id:action.id,ticket});
    };
    (row.section.querySelector('.operation-actions')||row.section).append(note,check);
    tickApprovals();
  }else if(type==='restore-operation'){
    for(const section of document.querySelectorAll('.operation')){
      if(section.dataset.operationId!==action.id)continue;
      const restore=section.querySelector('.operation-restore');
      if(!restore?.disabled)continue;
      restore.disabled=false;
      let reason=section.querySelector('.restore-error');
      if(!reason){reason=node('p','','restore-error');reason.setAttribute('role','alert');section.append(reason);}
      reason.textContent=text;
    }
  }else if(type==='saveProviderKey'){
    if(settings.open&&byId('settings-save').disabled)finishModelFetch(text);
  }else if(type==='context-compact'){
    if(contextSubmitting&&displayedContext&&displayedContext.session_id===action.session&&
       displayedContext.model_id===action.model&&displayedContext.head_revision===action.expected_head_revision)
      contextView(displayedContext);
  }else if(type==='plan-input'&&displayedPlan?.run.id===root&&root&&request){
    const owner=displayedPlan.plan.id===plan_id?displayedPlan:displayedPlan.nested_plans.find(item=>item.plan.id===plan_id);
    const question=owner?.questions.find(q=>q.id===request);
    if(!question||question.backend_node_id!==action.backend_node_id||question.definition_revision!==action.definition_revision||
       question.published_event_seq!==action.published_event_seq)return;
    const rows=owner===displayedPlan?planRows:nestedPlanRows;
    for(const row of rows.values())if(row.request===request&&(rows===planRows||row.planId===plan_id))row.submitting=false;
    planControls();
  }else if(type==='plan-resume'&&root&&displayedPlan?.run.id===root){
    const plan=displayedPlan.plan;
    if(plan.id!==plan_id||plan.revision!==action.expected_revision||plan.state_sequence!==action.expected_state_sequence)return;
    delete byId('plan-resume').dataset.submitting;planControls();
  }else if(type==='graph-input'&&root&&observedGraph===root){
    for(const row of graphRows.values()){
      const sent=row.pending;
      if(sent&&sent.node===action.node&&sent.owner===action.owner&&sent.revision===action.revision&&
         sent.owner_revision===action.owner_revision){
        row.pending=undefined;if(row.form)row.button.disabled=false;
      }
    }
  }else if(type==='graph-resume'&&root&&displayedGraph?.run.id===root&&displayedGraph.checkpoint_revision===action.revision){
    const resume=byId('graph-resume');
    delete resume.dataset.submitting;resume.disabled=resume.hidden||byId('runs').value!==root;
  }else{
    const section=operationRows.get(action.id)?.section;
    if(!section)return;
    if(type==='inspect-a2a-task'){
      const button=section.querySelectorAll('button.a2a-inspect')[action.includeArtifacts?1:0];
      if(button)button.disabled=false;
    }else if(type==='resubscribe-a2a-task'||type==='cancel-a2a-task'||type==='follow-up-a2a-task'){
      const selector=type==='cancel-a2a-task'?'.a2a-cancel':type==='resubscribe-a2a-task'?'.a2a-resubscribe':'.a2a-follow-up,.a2a-follow-up-input';
      for(const control of section.querySelectorAll(selector))control.disabled=false;
    }
  }
}
function clearGraph(){clearPlan();clearOwned();graphRows.clear();observedGraph=undefined;displayedGraph=undefined;byId('graph-view').replaceChildren();byId('graph-view').hidden=true;}
function graphView(record,children,histories,graphs=[],treeInput=false){
  const root=record.run.id;if(observedGraph!==root){clearGraph();observedGraph=root;const heading=node('h3',record.graph_id+' · revision '+record.graph_revision);byId('graph-view').append(heading);}
  displayedGraph=record;
  let resume=byId('graph-resume');if(!resume){resume=node('button','Resume ready graph','primary');resume.id='graph-resume';byId('graph-view').append(resume);resume.onclick=()=>{if(resume.disabled||displayedGraph?.run.id!==byId('runs').value||displayedGraph?.context?.resumable!==true||displayedGraph.run.state!=='paused')return;resume.disabled=true;resume.dataset.submitting=String(displayedGraph.checkpoint_revision);api.postMessage({type:'graph-resume',root:displayedGraph.run.id,revision:displayedGraph.checkpoint_revision});};}
  resume.hidden=record.context?.enabled!==true||record.context?.resumable!==true||record.run.state!=='paused';if(resume.dataset.submitting!==String(record.checkpoint_revision))delete resume.dataset.submitting;
  resume.disabled=resume.hidden||byId('runs').value!==record.run.id||resume.dataset.submitting!==undefined;
  let clock=byId('graph-clock');if(!clock){clock=node('p',undefined,'inspection-note');clock.id='graph-clock';byId('graph-view').append(clock);}clock.hidden=!Number.isSafeInteger(record.context?.remaining_active_ms);clock.textContent=clock.hidden?'':'Remaining active allowance '+(record.context.remaining_active_ms/1000).toFixed(3)+'s · closed backend clock';
  byId('graph-view').hidden=false;
  for(const observed of [{record,path:[]},...graphs]){const graph=observed.record,path=observed.path,definitions=new Map(graph.spec.nodes.map(n=>[n.id,n]));
  for(const state of graph.checkpoint.nodes){const key=[...path,state.id].join('/');
    let row=graphRows.get(key);
    if(!row){const card=node('section',undefined,'graph-node'),heading=node('h4'),body=node('div',undefined,'graph-output'),responses=node('div',undefined,'graph-responses'),stream=node('div',undefined,'graph-live');card.append(heading,body,responses,stream);row={card,heading,body,responses,stream,text:'',usage:undefined};graphRows.set(key,row);byId('graph-view').append(card);}
    const definition=definitions.get(state.id),child=children.find(c=>c.parent_id===graph.run.id&&c.node_id===state.id);
    row.childState=child?.state;
    // A recovered checkpoint retains its last scheduling state even after
    // its root has failed. Reviews cannot establish the command's exit.
    const stopped=['failed','cancelled'].includes(record.run.state)||['failed','cancelled'].includes(graph.run.state);
    const phase=stopped&&!child&&state.state==='pending'?'not started':
      stopped&&child?.state==='failed'&&state.state==='uncertain'?'failed · outcome unknown':state.state;
    row.heading.textContent=key+' · '+definition.type+' · '+phase;
    const waiting=definition.type==='human'&&state.state==='waiting_human'&&['paused','running'].includes(record.run.state);
    if(waiting&&graph.run.id!==root&&(treeInput!==true||graph.run.state!=='paused')){row.form=undefined;row.body.replaceChildren(node('p','This nested step is waiting. Answer submission is unavailable for this run.','inspection-note'));continue;}
    if(waiting){
      if(row.owner!==graph.run.id){row.owner=graph.run.id;row.form=undefined;row.pending=undefined;}
      if(!row.form){row.body.replaceChildren();row.body.append(node('p',definition.prompt||'Provide input'));const form=node('form',undefined,'graph-input'),label=node('label','JSON input'),input=node('textarea'),button=node('button','Submit answer','primary');input.setAttribute('aria-label','JSON input for '+key);input.placeholder='{}';input.maxLength=65536;button.type='submit';label.append(input);form.append(label,node('p','Input supplies data; it does not approve tools or commands.','inspection-note'),button);row.body.append(form);row.form=form;row.input=input;row.button=button;
        form.onsubmit=event=>{
          event.preventDefault();
          if(button.disabled||row.form!==form||!form.isConnected||observedGraph!==root)return;
          button.disabled=true;
          row.pending={root,owner:graph.run.id,node:state.id,revision:Number(form.dataset.revision),owner_revision:Number(form.dataset.ownerRevision)};
          api.postMessage({type:'graph-input',...row.pending,input_json:input.value});
        };
      }
      if(row.pending&&(row.pending.revision!==record.checkpoint_revision||row.pending.owner_revision!==graph.checkpoint_revision||
         row.pending.owner!==graph.run.id))row.pending=undefined;
      row.form.dataset.revision=String(record.checkpoint_revision);row.form.dataset.ownerRevision=String(graph.checkpoint_revision);row.button.disabled=!!row.pending;
    }else{
      const signature=JSON.stringify(state.output);if(row.form||row.outputSignature!==signature){row.form=undefined;row.body.replaceChildren();if(state.output!==undefined){const detail=node('details');detail.append(node('summary','Observed output'),node('pre',JSON.stringify(state.output,null,2)));row.body.append(detail);}row.outputSignature=signature;}
    }
    if(child && histories[child.id]){const history=histories[child.id],signature=JSON.stringify(history);if(row.historySignature!==signature){row.responses.replaceChildren();for(const item of history)if(item.role!=='user')entry(item.role,item.data,row.responses);row.historySignature=signature;row.stream.replaceChildren();row.text='';row.usage=undefined;}}
    if(['completed','failed','cancelled'].includes(row.childState)){discardMarkdown(row.stream);row.stream.replaceChildren();row.text='';row.usage=undefined;}
  }}
}
let displayedContext,contextSubmitting=false;
function clearContext(){displayedContext=undefined;contextSubmitting=false;byId('context-view').hidden=true;byId('context-status').replaceChildren();byId('context-metrics').replaceChildren();byId('context-compact').disabled=true;}
function contextView(record){
  displayedContext=record;contextSubmitting=false;const area=byId('context-view'),status=byId('context-status');area.hidden=!record.enabled;status.replaceChildren();
  status.append(node('p',record.model_id+' · context revision '+record.head_revision+' · automatic '+(record.automatic?'on':'off')));
  if(record.manual)status.append(node('p','Request '+record.manual.id+' · '+record.manual.state));
  const measured=byId('context-metrics');measured.replaceChildren();
  if(record.checkpoint){status.append(node('p','Recorded compaction '+record.checkpoint.id));planResponseMetrics(measured,{usage:record.checkpoint.usage,elapsed_ms:record.checkpoint.provider_elapsed_ms});if(Number.isSafeInteger(record.checkpoint.preparation_elapsed_ms))measured.append(node('span','Preparation '+(record.checkpoint.preparation_elapsed_ms/1000).toFixed(2)+'s'));}
  byId('context-compact').disabled=!record.enabled||record.session_id!==byId('sessions').value||record.model_id!==byId('model').value||!!(record.manual&&['pending','claimed'].includes(record.manual.state));
}
byId('context-compact').onclick=()=>{if(!displayedContext?.enabled||contextSubmitting||byId('context-compact').disabled||displayedContext.session_id!==byId('sessions').value||displayedContext.model_id!==byId('model').value)return;contextSubmitting=true;byId('context-compact').disabled=true;api.postMessage({type:'context-compact',session:displayedContext.session_id,model:displayedContext.model_id,expected_head_revision:displayedContext.head_revision});};
function graphEvent(message){
  const event=message.event;appendRunActivity(event);if(event.kind==='process.progress'){processProgress(event.data);return;}else if(event.kind==='process.output'){processOutput(event.data);return;}
  const row=graphRows.get(message.node_id);if(!row)return;
  if(event.kind==='conversation.assistant'||event.kind==='conversation.tool_turn'){row.stream.replaceChildren();row.text='';row.usage=undefined;return;}
  if(['completed','failed','cancelled'].includes(row.childState))return;
  if(!['model.text','model.refusal','model.usage','model.done'].includes(event.kind))return;
  if(event.kind==='model.text'||event.kind==='model.refusal')row.text+=event.data.text;
  if(event.kind==='model.usage')row.usage=event.data;
  if(!row.stream.children.length){const article=node('article',undefined,'message assistant streaming');article.append(node('h4',message.node_id),node('div',undefined,'message-body markdown'),node('div',undefined,'metrics response-metrics'));row.stream.append(article);}
  const body=row.stream.querySelector('.message-body');if(event.kind==='model.text'||event.kind==='model.refusal')queueMarkdown(body,row.text);metrics(row.stream.querySelector('.metrics'),{usage:row.usage});if(event.kind==='model.done'){flushMarkdown(body);row.stream.firstChild.classList.remove('streaming');}
}
byId('workflow').onchange=()=>{workflowExecutable=!!byId('workflow').selectedOptions[0]?.dataset.executable;api.postMessage({type:'graph-select',id:byId('workflow').value});refreshSendControl();};
function updatePromptFiles(files,revision){
  // Both hosts clone the list on each update. Keep identity only while the
  // same attachment stays staged. Removing and reattaching starts a new one.
  const prior=revision===attachmentRevision?promptFiles.slice():[];
  promptFiles=files.map(file=>{
    const index=prior.findIndex(item=>item.path===file.path&&item.folder_id===file.folder_id&&
      item.name===file.name&&item.description===file.description&&item.mention===file.mention);
    return index<0?file:prior.splice(index,1)[0];
  });
  attachmentRevision=revision;
  showPromptFiles();
}
function showPromptFiles(){const list=byId('prompt-files');list.replaceChildren();list.hidden=!promptFiles.length;for(const file of promptFiles){const item=node('span',file.path,'prompt-file');const remove=node('button','×');remove.type='button';remove.title='Remove '+file.path;remove.setAttribute('aria-label','Remove '+file.path);remove.onclick=()=>{promptFiles=promptFiles.filter(value=>value!==file);showPromptFiles();api.postMessage({type:'prompt-files-change',files:promptFiles});};item.append(remove);list.append(item);}}
// Catch common pasted logins before handing a draft to either host.
// Keep receipt checks available for submissions made by earlier versions.
function hasInlineLogin(text){
  if(/:\/\/[^\s/@:]+:[^\s/@]+@/u.test(text))return true;
  if(!/(?:\b(?:user(?:name)?|login|connect|host|server)\b|用户|账号|登录|连接|服务器|(?:\d{1,3}\.){3}\d{1,3})/iu.test(text))return false;
  return /(?:\b(?:password|passwd|pwd)\s*(?:[:=：]|\bis\b)\s*|密码\s*[是为:=：]\s*)[^\s，。；,;:：=]/iu.test(text) ||
    /密码\s*[a-z0-9_!@#$%^&*+-]/iu.test(text);
}
function send(){
  if(pendingCreation||switchingWorkspace())return;
  const prompt=byId('prompt'),target=panelTarget(prompt.value);
  if(newShortcut(prompt.value)){
    if(pendingSend||pendingSelection||byId('new').disabled)return;
    commandMenu.close();
    if(prompt.value.trimEnd().toLowerCase()!=='/new'||promptFiles.length){
      submissionNotice.textContent=promptFiles.length?'Remove attached files before using /new. Your draft is kept.'
        :'Use /new without arguments. Rename the conversation after creating it.';
      submissionNotice.hidden=false;rejectedDraft=true;return;
    }
    submissionNotice.hidden=true;rejectedDraft=false;
    creationDraft={key:draftKey,revision:draftRevision,text:prompt.value};
    byId('new').click();return;
  }
  if(prompt.value.trimEnd()==='/help'){commandMenu.help();return;}
  if(reviewShortcut(prompt.value)){
    commandMenu.close();
    const match=skillShortcut(prompt.value);
    if(match){
      const selected=match[1]&&skillRows.get(match[1]);
      if(!guideAvailable()||(match[1]&&!selected)){
        byId('status').textContent='This skill selection is unavailable. Check the current workspace and refresh Skills. Your draft is kept.';
        return;
      }
      byId('details-activity')?.click();
      const pane=byId('skills-view');
      revealSection(pane);
      const focus=selected?selected.element:byId('skills-summary');
      if(selected)focus.tabIndex=-1;
      focus.focus();focus.scrollIntoView?.({block:'nearest'});
    }else{
      openSettings(byId('mcp-settings'));
    }
    prompt.value='';resizePrompt();refreshSendControl();return;
  }
  if(target){
    commandMenu.close();
    if(target.id==='editor-metrics')revealSection(target);
    else target.click();
    prompt.value='';resizePrompt();refreshSendControl();prompt.focus();return;
  }
  if(pendingSelection){
    if(pendingSelection.failed&&pendingSelection.id===renderedSession)loadConversation(renderedSession);
    return;
  }
  if(pendingSend||!prompt.value.trim())return;
  const receipt=receiptToCheck();
  if(!receipt&&(commandMustWait(prompt.value)||waitingToRetry()))return;
  if(receipt||(activeRun||sessionBusy?!!byId('sessions').value:canExecute())){
    submitPrompt(prompt.value,receipt);
  }else if(!byId('workflow').value&&needsModelSelection()){byId('status').textContent='Choose a model in the sidebar footer before sending. Your prompt is kept.';byId(byId('model').disabled?'footer-provider':'model').focus();}}
function submitPrompt(text,receipt){
    if(!receipt&&hasInlineLogin(text)){
      submissionNotice.textContent='Possible password. This draft stayed here. Remove the password before sending to the model. Use a configured connection or enter the password at an interactive terminal prompt.';
      submissionNotice.hidden=false;rejectedDraft=true;byId('prompt').focus();return;
    }
    const {checkRun,checkQueue,files:originalFiles,restored}=receipt??{};
    const ticket=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();
    submissionNotice.hidden=true;rejectedDraft=false;
    if(!checkRun&&!checkQueue)checkReceipt=undefined;
    pendingSend={ticket,checkRun,checkQueue,restored,scrollTop:byId('scroll').scrollTop,queue:activeRun||sessionBusy,key:draftKey,prompt:text,files:(originalFiles??promptFiles).slice(),revision:draftRevision};
    refreshSendControl();
    try{api.postMessage({type:'send',ticket,expectedSession:renderedSession??null,prompt:text,files:pendingSend.files,...(checkRun?{checkRun}:{}),...(checkQueue?{checkQueue}:{})});}
    catch{finishSend({ticket});byId('status').textContent='Could not contact xMind. Your draft is kept.';}
}
byId('refresh').onclick=()=>api.postMessage({type:'refresh'});
byId('new').onclick=()=>{
  if(pendingCreation)return;
  const creationTicket=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();
  pendingCreation=creationTicket;
  byId('new').disabled=true;
  refreshSendControl();
  try{api.postMessage({type:'new',creationTicket});}
  catch{settleCreation(creationTicket);byId('status').textContent='Could not contact xMind. Your draft is kept.';}
};
// A press begun on one run must not land on its successor. Preserve the
// element during polling, but retire the click target at a run boundary.
function syncStopControl(id){
  if(!stopNotice.hidden&&stopNotice.dataset.runId!==id)clearStopNotice();
  let button=byId('cancel');
  if(button.dataset.runId&&button.dataset.runId!==id){
    const next=button.cloneNode(false);
    button.onclick=null;
    button.replaceWith(next);
    button=next;
    button.textContent='Stop';
    button.disabled=switchingWorkspace()||!!cancellingRun;
    delete button.dataset.runId;
  }
  button.hidden=!id;
  if(!id){button.removeAttribute('title');button.removeAttribute('aria-describedby');return;}
  button.dataset.runId=id;
  button.title='Request cancellation of run '+id+'. Queued prompts are separate.';
  button.onclick=stopSelected;
  describeStopScope();
}
function describeStopScope(){
  const summary=byId('inbox-summary'),button=byId('cancel');
  if(summary&&!button.hidden)button.setAttribute('aria-describedby',summary.id);
  else button.removeAttribute('aria-describedby');
}
function stopSelected(){
  const id=this.dataset.runId;
  if(switchingWorkspace()||this!==byId('cancel')||!id||id!==turnOwner||id!==byId('runs').value||!activeRun||cancellingRun)return;
  stopPending(id);
  try{api.postMessage({type:'cancel',run_id:id});}
  catch{stopUnconfirmed(id);}
}
byId('attach-files').onclick=()=>api.postMessage({type:'attach-files',files:promptFiles});
const archiveExport=byId('session-export'),archiveImport=byId('session-import'),archiveFile=byId('session-archive-file');
function refreshArchiveControls(){if(archiveExport)archiveExport.disabled=!byId('sessions').value||sessionBusy||activeRun;if(archiveImport)archiveImport.disabled=false;}
if(archiveExport)archiveExport.onclick=()=>{if(!archiveExport.disabled)api.postMessage({type:'export-session',id:byId('sessions').value});};
if(archiveImport&&archiveFile){archiveImport.onclick=()=>archiveFile.click();archiveFile.onchange=async()=>{const file=archiveFile.files?.[0];archiveFile.value='';if(!file)return;if(file.size>4*1024*1024){byId('status').textContent='Session archive exceeds the 4 MiB limit.';return;}try{const archive=JSON.parse(await file.text());api.postMessage({type:'import-session',archive});}catch(error){byId('status').textContent='Could not read session archive: '+error.message;}};}
byId('terminal').onclick=()=>api.postMessage({type:'open-terminal'});
byId('git').onclick=()=>api.postMessage({type:'git-menu'});
byId('delete-session').onclick=()=>{const selected=byId('sessions').selectedOptions[0];if(!deleteCapability||deletePending||!selected?.dataset.sessionId||selected.dataset.sessionActive==='true'||sessionBusy||activeRun)return;deletePending=true;refreshDeleteControls();api.postMessage({type:'delete-session',id:selected.value});};
byId('sessions').onchange=()=>{switchDraft(byId('sessions').value,renderedWorkspace);refreshRename();forkPending=false;refreshForkControls();refreshDeleteControls();loadConversation(byId('sessions').value);};byId('send').onclick=send;
// A queue row can disappear during handoff before the cancellation reply.
const pendingInboxCancels=new Map();
const inboxClaims=node('div');
inboxClaims.id='inbox-claims';inboxClaims.hidden=true;
inboxClaims.setAttribute('role','alert');
byId('inbox-status').after(inboxClaims);
function clearInboxClaims(){
  pendingInboxCancels.clear();
  const inbox=byId('inbox-status');
  inbox.replaceChildren();inbox.hidden=true;
  describeStopScope();
  inboxClaims.replaceChildren();inboxClaims.hidden=true;
}
function showInboxClaim(run){
  if(typeof run!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(run))return;
  const row=node('div',undefined,'inbox-row');
  const inspect=node('button','Inspect run'),dismiss=node('button','Dismiss');
  inspect.type=dismiss.type='button';
  inspect.onclick=()=>{
    if(inboxClaims.contains(row))api.postMessage({type:'select-run',id:run});
  };
  dismiss.onclick=()=>{row.remove();inboxClaims.hidden=!inboxClaims.childElementCount;};
  row.append(node('span','The prompt already started. Queue cancellation did not stop run '+run+'.','inbox-text'),inspect,dismiss);
  inboxClaims.append(row);inboxClaims.hidden=false;
}
function showQueuedFiles(container,files){
  let details=container.querySelector('.inbox-files');
  if(!Array.isArray(files)||!files.length){details?.remove();return;}
  if(!details){
    details=node('details',undefined,'inbox-files');
    details.append(node('summary'),node('ul'));
    container.append(details);
  }
  // Show workspace identities too. Two project roots can have the same path.
  const display=value=>String(value).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
    c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const paths=files.map(file=>display(file?.path||'Path unavailable')),folders=files.map(file=>display(file?.folder_id||''));
  const label=paths.length===1?'Review file · '+paths[0].split('/').pop():'Review '+paths.length+' files';
  if(details.firstChild.textContent!==label)details.firstChild.textContent=label;
  const list=details.lastChild;
  const labels=paths.map((path,i)=>folders[i]&&paths.indexOf(path)!==paths.lastIndexOf(path)?folders[i]+' / '+path:path);
  if(list.children.length!==labels.length||labels.some((label,i)=>list.children[i].textContent!==label||list.children[i].title!==folders[i]))
    list.replaceChildren(...labels.map((label,i)=>Object.assign(node('li',label),{title:folders[i]})));
}
function offerHeldDraft(text,files){
  const row=node('div',undefined,'inbox-row'),edit=node('button','Edit cancelled prompt'),dismiss=node('button','Dismiss');
  edit.type=dismiss.type='button';
  const close=()=>{row.remove();inboxClaims.hidden=!inboxClaims.childElementCount;};
  dismiss.onclick=close;
  edit.onclick=()=>{
    if(!inboxClaims.contains(row))return;
    if(!draftAvailable()){
      byId('status').textContent='Finish or clear your current draft before restoring this prompt.';
      byId('prompt').focus();return;
    }
    if(files?.length){
      edit.remove();
      preview.firstChild.textContent='Text restored. Reattach any files you still need.';
      preview.querySelector('details').open=true;
    }else close();
    restoreFailedText(text);
  };
  const preview=node('div',undefined,'inbox-text');
  preview.append(node('span','Cancelled · '+text.slice(0,100)+(text.length>100?'…':'')+
    (files?.length?' · Restores text only.':'')));
  showQueuedFiles(preview,files);
  row.append(preview,edit,dismiss);
  inboxClaims.append(row);inboxClaims.hidden=false;
}
let inboxDescription=0;
function labelInboxCancel(button){
  const action=button.disabled?'Cancelling':'Cancel';
  button.setAttribute('aria-label',action+' queued prompt '+button.dataset.position);
}
function describeQueuedPrompt(row,button,item,index,total,suffix){
  button.dataset.position=(index+1)+' of '+total;
  labelInboxCancel(button);
  let text=row.querySelector('.inbox-text');
  if(!text){
    text=node('div',undefined,'inbox-text');
    row.prepend(text);
    button.setAttribute('aria-describedby','queued-prompt-'+(++inboxDescription));
  }
  // The queue may refresh during keyboard review. Preserve the disclosure
  // and its focus when an earlier item is claimed or a hold changes.
  const content=String(item.content||''),long=content.length>180;
  let label=text.querySelector('.inbox-preview');
  if(!label||long!==(label.tagName==='SUMMARY')){
    text.replaceChildren();
    label=node(long?'summary':'span',undefined,'inbox-preview');
    label.id=button.getAttribute('aria-describedby');
    if(long){
      const details=node('details');
      details.append(label,node('pre',content));
      text.append(details);
    }else text.append(label);
  }
  const preview=long?content.slice(0,106).replace(/[\ud800-\udbff]$/,'')+' … '+
    content.slice(-70).replace(/^[\udc00-\udfff]/,''):content;
  const value=(index+1)+'. '+preview+suffix;
  if(label.textContent!==value)label.textContent=value;
  if(long){
    const full=text.querySelector('pre');
    if(full.textContent!==content)full.textContent=content;
  }
  showQueuedFiles(text,item.files);
  return text;
}
function settleInboxCancel(button){
  delete button.dataset.ticket;
  button.disabled=false;button.textContent='Cancel';
  labelInboxCancel(button);
}
byId('inbox-status').addEventListener('click',event=>{
  const button=event.target.closest?.('button.inbox-cancel');
  if(switchingWorkspace()||pendingSelection||!button||button.disabled||!button.dataset.inboxId)return;
  const ticket=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();
  pendingInboxCancels.set(button.dataset.inboxId,ticket);
  button.dataset.ticket=ticket;button.disabled=true;button.textContent='Cancelling…';
  labelInboxCancel(button);
  try{api.postMessage({type:'cancel-inbox',id:button.dataset.inboxId,expectedSession:button.dataset.session,ticket});}
  catch{pendingInboxCancels.delete(button.dataset.inboxId);settleInboxCancel(button);byId('status').textContent='Cancellation could not be sent. Check the queue.';}
});
byId('runs').onchange=()=>{
  blockerReview=undefined;
  syncCompletedActions();
  api.postMessage({type:'select-run',id:byId('runs').value});
};
byId('model').onchange=()=>{
  refreshSendControl();
  const active=profileState?.profiles.find(p=>p.id===profileState.active);
  const provider=settings.dataset.modelPreview&&active?{profile:active.id,route:active.route_id,revision:active.revision}:{};
  api.postMessage({type:'model',id:byId('model').value,...provider});
};
function resizePrompt(){const prompt=byId('prompt');prompt.style.height='auto';prompt.style.height=prompt.value?Math.min(180,prompt.scrollHeight)+'px':'';}

// The host lists capabilities only. A selection is a draft, never an invocation.
const commandMenu=(()=>{
  const prompt=byId('prompt'),menu=node('div',undefined,'command-suggestions');
  menu.id='command-suggestions';menu.hidden=true;menu.setAttribute('role','listbox');
  menu.setAttribute('aria-label','Available commands');document.body.append(menu);
  prompt.setAttribute('aria-controls',menu.id);prompt.setAttribute('aria-autocomplete','list');
  prompt.setAttribute('aria-haspopup','listbox');prompt.setAttribute('aria-expanded','false');
  const server=[
    ['start','PORT /path PROGRAM [ARGS…]','Launch a local server'],
    ['status','PORT [/path]','Check a running server'],
    ['restart','PORT','Restart a managed server'],
    ['stop','PORT','Stop a managed server'],
    ['check','PORT [EXPECT] [CLICK]','Verify visible page text'],
    ['input','PORT PLACEHOLDER TEXT EXPECT','Fill a field and verify the result']
  ];
  let ticket=0,options,items=[],index=0,composing=false;
  const guide=node('dialog'),heading=node('div',undefined,'settings-heading'),title=node('h3','Command help');
  const dismiss=node('button','Close'),body=node('div');
  guide.id='command-help';title.id='command-help-title';guide.setAttribute('aria-labelledby',title.id);
  dismiss.type='button';dismiss.onclick=()=>guide.close();heading.append(title,dismiss);
  guide.append(heading,node('p','Select a command to fill the composer. Submit separately to run it.'),body);
  document.body.append(guide);
  let guideTicket;
  guide.addEventListener('close',()=>{guideTicket=undefined;body.replaceChildren();prompt.focus();});
  function workspaceEntries(commands){
    const seen=new Set(['help','new','server','skills','mcp',...[...panelCommands.keys()].map(name=>name.slice(1))]);
    const entries=[];
    if(!Array.isArray(commands)||commands.length>128)return entries;
    for(const command of commands){
      const id=command?.id;
      if(typeof id!=='string'||id.length>256||!/^([a-z0-9_-]+\/)*[a-z0-9_-]+$/i.test(id)||seen.has(id.toLowerCase()))continue;
      seen.add(id.toLowerCase());
      const description=typeof command.description==='string'?command.description.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,180):'Run a workspace prompt';
      entries.push(['/'+id,description]);
    }
    return entries;
  }
  function renderHelp(m){
    body.replaceChildren();
    const add=(value,args,description)=>{
      const line=node('p'),button=node('button',value);
      button.type='button';button.onclick=()=>{
        if(!guide.open||guideTicket!==m.ticket||prompt.value.trimEnd()!=='/help')return;
        guide.close();prompt.value=value+(value==='/new'||panelTarget(value)?'':' ');
        prompt.focus();prompt.setSelectionRange(prompt.value.length,prompt.value.length);
        prompt.dispatchEvent(new Event('input'));
        // Help has already completed the selection. Enter must submit it.
        if(value==='/new'||panelTarget(value))close();
      };
      line.append(button,node('code',args?' '+args:''),node('div',description));body.append(line);
    };
    body.append(node('p','Double the first slash to send text. For example, //Users/me/file sends /Users/me/file. The backend reserves /server.'),node('h4','Local shortcuts · no model request'));
    for(const [value,description] of panelCommands)if(panelTarget(value))add(value,'',description);
    add('/new','',newDescription);
    add('/mcp','','Inspect MCP settings. Listing resources requires a separate action.');
    if(guideAvailable())add('/skills','[guide ID]',skillSnapshot.readOnly?'Review available guides. Attachments are unavailable.':'Review available guides. Attach or remove a guide separately.');
    body.append(node('p','Type / to search. Use ↑ or ↓ to choose, Tab or Enter to fill, and Escape to close.'));
    if(activeRun||sessionBusy)body.append(node('p','Wait for the current turn to finish before submitting server or workspace commands.'));
    if(m.servers===true){
      body.append(node('h4','Project servers · local actions'),node('p','Check a running server with /server status 5173.'));
      for(const [name,args,description] of server.slice(0,m.checks===true?6:4))add('/server '+name,args,description);
    }
    const entries=workspaceEntries(m.commands);
    if(entries.length)body.append(node('h4','Workspace prompts · may use the model and tools'));
    for(const [value,description] of entries)add(value,'[arguments]',description);
    if(m.pending===true||m.unavailable===true)body.append(node('p',m.pending?'Loading commands…':'Workspace commands unavailable'));
  }
  function help(){
    close();guide.showModal();dismiss.focus();
    guideTicket=++ticket;renderHelp({ticket:guideTicket,pending:true});
    api.postMessage({type:'discover-commands',ticket:guideTicket});
  }
  function close(){
    ticket++;options=undefined;items=[];index=0;menu.hidden=true;menu.replaceChildren();
    prompt.setAttribute('aria-expanded','false');prompt.removeAttribute('aria-activedescendant');
  }
  function place(){
    if(menu.hidden)return;
    const rect=prompt.getBoundingClientRect(),width=Math.max(0,Math.min(540,Math.max(rect.width,280),window.innerWidth-20));
    menu.style.width=width+'px';menu.style.left=Math.max(10,Math.min(rect.left,window.innerWidth-width-10))+'px';
    const above=rect.top>window.innerHeight-rect.bottom;
    menu.style.top=above?'auto':(rect.bottom+6)+'px';
    menu.style.bottom=above?(window.innerHeight-rect.top+6)+'px':'auto';
    menu.style.maxHeight=Math.max(60,Math.min(320,(above?rect.top:window.innerHeight-rect.bottom)-20))+'px';
  }
  function focusOption(i){
    if(!items.length)return;
    index=(i+items.length)%items.length;
    for(const [n,entry] of items.entries())entry.element.setAttribute('aria-selected',String(n===index));
    prompt.setAttribute('aria-activedescendant',items[index].element.id);
    items[index].element.scrollIntoView?.({block:'nearest'});
  }
  function choose(i){
    const option=items[i];if(!option)return;
    prompt.value=option.value+(panelTarget(option.value)||option.value==='/help'||option.value==='/new'||reviewShortcut(option.value)?'':' ');prompt.focus();prompt.setSelectionRange(prompt.value.length,prompt.value.length);
    resizePrompt();refreshSendControl();
    if(option.value==='/server'){index=0;render();}else close();
  }
  function render(){
    const input=prompt.value,sub=/^\/server[ \t]+([a-z]*)$/i.exec(input);
    const skills=/^\/skills[ \t]+[^\r\n]*$/i.test(input);
    if(composing||(!skills&&!sub&&!/^\/[a-z0-9_-]*(?:\/[a-z0-9_-]+)*$/i.test(input)))return close();
    if(!options){
      options={pending:true};
      api.postMessage({type:'discover-commands',ticket:++ticket});
    }
    const selected=items[index]?.value;
    menu.replaceChildren();items=[];prompt.removeAttribute('aria-activedescendant');
    const seen=new Set(),prefix=input.toLowerCase().replace(/[ \t]+/,' ');
    function offer(value,args,description,source){
      if(!value.toLowerCase().startsWith(prefix)||seen.has(value))return;
      seen.add(value);
      const el=node('div',undefined,'command-option'),n=items.length;
      el.id=menu.id+'-'+n;el.setAttribute('role','option');
      const title=node('div');title.append(node('strong',value),node('span',args),node('small',source));
      el.append(title,node('div',description));el.addEventListener('mousedown',e=>e.preventDefault());
      el.addEventListener('click',()=>choose(n));menu.append(el);items.push({value,element:el});
    }
    if(!sub)for(const [value,description] of panelCommands){
      if(panelTarget(value))offer(value,'',description,'View');
    }
    if(options.servers){
      if(sub){
        for(const [name,args,description] of server.slice(0,options.checks?6:4))
          offer('/server '+name,args,description,'Local');
      }else offer('/server','action','Manage local project servers','Local');
    }
    if(!sub){
      offer('/help','','Show available commands and examples','View');
      offer('/new','',newDescription,'Local');
      offer('/mcp','','Review MCP server settings','View');
      if(guideAvailable()){
        offer('/skills','[guide ID]','Review workspace guides','View');
        if(skills)for(const skill of skillSnapshot.catalogue.skills){
          if(!/^[\p{L}\p{N}_.-]+$/u.test(skill.id))continue;
          const name=skill.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,120);
          const attached=skillSnapshot.selection?.ids.includes(skill.id);
          offer('/skills '+skill.id,'',name+(skillSnapshot.readOnly?' · Read only':attached?' · Attached':' · Review before attaching'),'Skill');
        }
      }
      for(const [value,description] of workspaceEntries(options.commands))offer(value,'[arguments]',description,'Workspace');
    }
    let note=items.length?'↑ ↓ choose · Tab or Enter fills · Esc closes':options.pending?'Loading commands…':options.unavailable?'Workspace commands unavailable':'No matching commands';
    if((activeRun||sessionBusy)&&items.length&&!items.some(item=>item.value==='/help'||item.value==='/new'||reviewShortcut(item.value)||panelTarget(item.value)))note='Wait for the current turn to finish before sending commands.';
    menu.append(node('div',note,'command-hint'));menu.hidden=false;prompt.setAttribute('aria-expanded','true');place();
    focusOption(Math.max(0,items.findIndex(item=>item.value===selected)));
  }
  prompt.addEventListener('compositionstart',()=>{composing=true;close();});
  prompt.addEventListener('compositionend',()=>{composing=false;render();});
  prompt.addEventListener('blur',close);
  window.addEventListener('resize',place);
  prompt.oninput=()=>{
    const receipt=receiptToCheck();
    submissionNotice.hidden=!receipt;
    if(receipt)submissionNotice.textContent=receiptNotice(receipt);
    ++draftRevision;resizePrompt();refreshSendControl();render();
  };
  prompt.onkeydown=event=>{
    if(event.isComposing||composing||event.keyCode===229)return;
    if(!menu.hidden){
      if(event.key==='Escape'){event.preventDefault();close();return;}
      if(items.length&&['ArrowDown','ArrowUp'].includes(event.key)){
        event.preventDefault();focusOption(index+(event.key==='ArrowDown'?1:-1));return;
      }
      if(!event.shiftKey&&(event.key==='Enter'||(event.key==='Tab'&&items.length))){
        event.preventDefault();
        if(!event.repeat&&!(prompt.value==='/'&&options?.pending))choose(index);
        return;
      }
    }
    if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();if(!event.repeat)send();}
  };
  return {close(){close();if(guide.open)guide.close();},help,skillsChanged(){
    if(!menu.hidden)render();
    if(guide.open)guide.close();
  },receive(m){
    if(guide.open&&guideTicket!==undefined&&m.ticket===guideTicket){renderHelp(m);return;}
    if(!options||ticket!==m.ticket)return;
    options={servers:m.servers===true,checks:m.checks===true,pending:m.pending===true,unavailable:m.unavailable===true,
      commands:Array.isArray(m.commands)&&m.commands.length<=128?m.commands:[]};
    render();
  }};
})();
const renameDialog=byId('rename-dialog');
function refreshRename(){const selected=byId('sessions').selectedOptions[0];byId('rename').hidden=!renameCapability;byId('rename').disabled=!renameCapability||!selected?.dataset.sessionId;if(renameSnapshot&&(!renameCapability||renameSnapshot.id!==byId('sessions').value))renameDialog.close();refreshArchiveControls();refreshDeleteControls();}
byId('rename').onclick=()=>{const selected=byId('sessions').selectedOptions[0];if(!renameCapability||!selected?.dataset.sessionId)return;renameSnapshot={id:selected.value,title:selected.dataset.sessionTitle||selected.textContent};byId('conversation-title').value=renameSnapshot.title;byId('rename-status').textContent='';byId('rename-save').disabled=false;renameDialog.showModal();byId('conversation-title').focus();};
for(const id of ['rename-close','rename-cancel'])byId(id).onclick=()=>renameDialog.close();
renameDialog.addEventListener('close',()=>{renameSnapshot=undefined;byId('conversation-title').value='';byId('rename-save').disabled=false;if(!byId('rename').hidden)byId('rename').focus();});
byId('rename-form').onsubmit=event=>{event.preventDefault();if(!renameSnapshot||byId('rename-save').disabled)return;const title=byId('conversation-title').value;if(!title.trim())return;byId('rename-save').disabled=true;byId('rename-status').textContent='Saving…';api.postMessage({type:'rename-session',id:renameSnapshot.id,title,expected_title:renameSnapshot.title});};
const permissionGrantsDialog=byId('permission-grants-dialog');
byId('permission-grants').onclick=()=>{if(!byId('sessions').value)return;byId('permission-grants-status').textContent='Loading saved approvals…';byId('permission-grants-list').replaceChildren();permissionGrantsDialog.showModal();api.postMessage({type:'permission-grants-load',session:byId('sessions').value});};
byId('permission-grants-close').onclick=()=>permissionGrantsDialog.close();
permissionGrantsDialog.addEventListener('close',()=>{byId('permission-grants-list').replaceChildren();byId('permission-grants-status').textContent='';});
const settings=byId('provider-settings');
let profileState;
let settingsProfileSelection;
let modelFetchTimer;
const modelFetchProgress=node('div',undefined,'hint');
const modelFetchElapsed=node('span');
const stopModelFetch=node('button','Stop waiting');
stopModelFetch.type='button';
stopModelFetch.onclick=()=>{
  if(!byId('settings-save').disabled)return;
  finishModelFetch('Stopped waiting for models. Saved settings are unchanged.');
  api.postMessage({type:'discardProviderKey'});
  byId('settings-save').focus();
};
// Keep clock ticks outside the live status region.
modelFetchProgress.append(modelFetchElapsed,stopModelFetch);
modelFetchProgress.hidden=true;
byId('settings-status').after(modelFetchProgress);
function startModelFetch(){
  const start=performance.now();
  const tick=()=>{modelFetchElapsed.textContent=Math.floor((performance.now()-start)/1000)+'s elapsed · ';};
  byId('settings-save').disabled=true;
  byId('settings-status').textContent='Fetching models…';
  modelFetchProgress.hidden=false;
  tick();
  modelFetchTimer=window.setInterval(tick,1000);
}
function finishModelFetch(text=''){
  window.clearInterval(modelFetchTimer);
  modelFetchTimer=undefined;
  modelFetchProgress.hidden=true;
  byId('settings-save').disabled=false;
  byId('settings-status').textContent=text;
}
function discardModelFetch(){
  finishModelFetch();
  byId('provider-key').value='';
  api.postMessage({type:'discardProviderKey'});
}
// The same provider and model can have different saved keys. Use public
// profile IDs only for display, keeping the full ID as the selection value.
function savedProfileOption(profile,profiles,settings){
  const name=p=>providerLabel(p.provider,p.id);
  const peers=profiles.filter(p=>name(p)===name(profile));
  const tag=id=>/-([0-9a-f]{8})-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.exec(id)?.[1]||id;
  let label=name(profile);
  if(peers.length>1){
    const short=tag(profile.id);
    const unique=peers.every(p=>p.id===profile.id||tag(p.id)!==short);
    label+=' · '+(unique?short:profile.id);
  }
  const model=profile.model||'Choose a model';
  if(settings||!profile.model)label+=' · '+model;
  const option=node('option',label);
  option.value=profile.id;
  option.title=profile.id+' · '+model;
  if(!settings&&profile.model)option.dataset.profileModel=profile.model;
  return option;
}
function savedProviders(){
  const select=byId('footer-provider');select.replaceChildren();
  const profiles=profileState?.profiles||[],active=profiles.find(value=>value.id===profileState?.active);
  const placeholder=node('option',profiles.length?'Choose provider':'Add a provider in Settings');placeholder.value='';placeholder.disabled=true;placeholder.selected=!active;select.append(placeholder);
  for(const profile of profiles){
    const option=savedProfileOption(profile,profiles,false);
    option.selected=profile.id===active?.id;
    select.append(option);
  }
  select.hidden=!profileState;select.disabled=!profiles.length;
}
byId('footer-provider').onchange=()=>{
  const id=byId('footer-provider').value;
  // Only acknowledged metadata selects the active provider. The footer sends
  // the same native CAS command as Settings and carries no key or model.
  savedProviders();if(!profileState?.profiles.some(value=>value.id===id)||id===profileState.active)return;
  byId('provider-key').value='';api.postMessage({type:'select-provider',id});
};
function profileRoutes(previous){
  if(!profileState)return;const selected=profileState.profiles.find(value=>value.id===byId('provider-profile').value),routes=profileState.routes.filter(value=>value.discovery&&providerWireLabel(value.wire)&&(!selected||value.provider===selected.provider));
  // Metadata refreshes acknowledge backend state; they must not redirect a
  // credential being entered for another route or for a new profile.
  const retained=previous&&previous.profile===byId('provider-profile').value&&previous.saved?.revision===selected?.revision&&previous.saved?.provider===selected?.provider&&previous.saved?.route_id===selected?.route_id&&routes.find(route=>route.id===previous.route?.id&&route.provider===previous.route.provider&&route.wire===previous.route.wire);
  if(previous&&!retained){if(byId('provider-key').value)byId('settings-status').textContent='Provider settings changed. Review the provider and enter its key again.';byId('provider-key').value='';}
  const choose=byId('provider-name');choose.replaceChildren();for(const route of routes){const option=node('option',providerLabel(route.provider,selected?.id)+' · '+providerWireLabels[route.wire]);option.value=route.id;choose.append(option);}
  // POSIX retains its original route ID for encrypted profiles. Use the
  // backend's public provider identity on every platform.
  const preferred=routes.find(route=>route.provider==='cantorserve'&&route.wire==='chat-completions')||
    routes.find(route=>route.id==='openai.responses')||routes[0];
  choose.value=retained?.id??selected?.route_id??preferred?.id??'';
  byId('provider-key').required=!selected;byId('provider-key-label').textContent=selected?'API key (optional)':'API key';byId('provider-key-help').textContent=selected?'Leave blank to use the saved key. Enter a new key only to replace it.':'Enter the key for this new profile, then choose a model below after fetching.';
  const keyStatus=byId('provider-key-status');keyStatus.hidden=!selected;keyStatus.textContent=selected?'Saved provider key is configured on this xMind backend and will be used automatically. You do not need to enter it here.':'';
  choose.disabled=!routes.length;byId('profile-use').disabled=!selected||selected.id===profileState.active;
}
byId('provider-profile').onchange=()=>{settingsProfileSelection=byId('provider-profile').value;discardModelFetch();profileRoutes();};
byId('provider-name').onchange=discardModelFetch;
byId('profile-use').onclick=()=>{byId('provider-key').value='';api.postMessage({type:'select-provider',id:byId('provider-profile').value});};
settings.addEventListener('close',()=>{settingsProfileSelection=undefined;});
// A background timeout must remain visible even when a run owns the status line.
const catalogueNotice=node('div',undefined,'inspection-note');
catalogueNotice.id='catalogue-timeout';
catalogueNotice.hidden=true;
catalogueNotice.setAttribute('role','status');
byId('prompt-files').before(catalogueNotice);
let catalogueIssue,catalogueTimer;
function currentLookup(lookup){
  return lookup&&profileState?.active===lookup.id&&profileState.profiles.some(p=>
    p.id===lookup.id&&p.route_id===lookup.route&&p.revision===lookup.revision);
}
function showCatalogueIssue(lookup){
  clearTimeout(catalogueTimer);
  catalogueIssue=lookup;
  catalogueNotice.hidden=!lookup;
  catalogueNotice.replaceChildren();
  if(!lookup)return;
  const retry=node('button','Retry model list'),open=node('button','Open settings');
  retry.type=open.type='button';
  const deadline=providerRetryTime(lookup.providerStatus,undefined,lookup.retryAtMs);
  if(deadline){
    const refresh=()=>{
      if(catalogueIssue!==lookup)return;
      const remaining=lookup.retryAtMs-Date.now();
      retry.disabled=remaining>0;
      if(remaining>0)catalogueTimer=setTimeout(refresh,Math.min(remaining,2147483647));
    };
    refresh();
  }
  retry.onclick=()=>{
    if(!retry.isConnected||retry.disabled||!currentLookup(lookup)||settings.open)return;
    retry.disabled=true;
    retry.textContent='Fetching models…';
    api.postMessage({type:'retry-model-list',lookup:{id:lookup.id,route:lookup.route,revision:lookup.revision}});
  };
  open.onclick=()=>openSettings();
  const reason=lookup.lookupBusy?'The model list is already loading in another request. Retry in a moment.':
    lookup.providerStatus?'Model list unavailable (HTTP '+lookup.providerStatus+').'+
    (deadline?' Retry after '+deadline+' (local time).':''):'Model list timed out.';
  catalogueNotice.append(reason+' Your selected model is unchanged. ',retry,' ',open);
}
function openSettings(section){
  settingsProfileSelection=profileState?.active||'';byId('provider-key').value='';byId('settings-status').textContent='';
  if(byId('settings-model')){
    if(profileState){byId('provider-profile').value=settingsProfileSelection;profileRoutes();}
    settings.dispatchEvent(new CustomEvent('settings-section',{detail:section||byId('provider-form')}));
  }
  if(section){revealSection(section);section.tabIndex=-1;}
  settings.showModal();
  if(section){section.focus();section.scrollIntoView?.({block:'start'});}
  else byId('provider-key').focus();
  api.postMessage({type:'mcp-refresh'});api.postMessage({type:'connections-refresh'});
}
byId('settings').onclick=()=>openSettings();
byId('mcp-refresh').onclick=()=>api.postMessage({type:'mcp-refresh'});
byId('mcp-resources-refresh').onclick=()=>api.postMessage({type:'mcp-resources-refresh'});
function appendConnectionAuthentication(row,profile){
  row.dataset.connectionId=profile.id;row.dataset.profileRevision=String(profile.revision);
  const status=node('p','Check stored sign-in status before authenticating.','hint');status.setAttribute('role','status');status.dataset.authenticationStatus='true';
  const check=node('button','Check sign-in');check.type='button';check.onclick=()=>api.postMessage({type:'connection-authentication-read',id:profile.id,revision:profile.revision});
  const form=node('form'),label=node('label','Server credential'),input=node('input'),submit=node('button','Authenticate');input.type='password';input.autocomplete='off';input.spellcheck=false;input.maxLength=8192;input.required=true;input.dataset.connectionCredential='true';label.append(input);submit.type='submit';submit.disabled=true;submit.dataset.authenticationSubmit='true';form.append(label,submit);
  form.onsubmit=event=>{event.preventDefault();const credential=input.value;input.value='';if(!row.dataset.credentialRevision)return;submit.disabled=true;api.postMessage({type:'connection-authenticate',id:profile.id,revision:profile.revision,credential_revision:Number(row.dataset.credentialRevision),credential});};const scopes=node('button','Inspect authorized scopes');scopes.type='button';scopes.onclick=()=>api.postMessage({type:'connection-scopes-read',id:profile.id,revision:profile.revision});const scopeList=node('div');scopeList.dataset.authorizedScopes='true';row.append(status,check,scopes,scopeList,form);
}
function appendRemoteRunInspector(target,row,scope){
 if(!scope.actions.includes('sessions.read')||!scope.actions.includes('runs.read'))return;
 const form=node('form'),sessionLabel=node('label','Session ID'),session=node('input'),runLabel=node('label','Run ID'),run=node('input'),submit=node('button','Inspect run'),status=node('p','Inspect metadata for a run in this scope.','hint');form.dataset.remoteRunScope=scope.id;session.required=run.required=true;session.maxLength=run.maxLength=256;session.dataset.remoteSession='true';run.dataset.remoteRun='true';status.dataset.remoteRunStatus='true';status.setAttribute('role','status');submit.type='submit';sessionLabel.append(session);runLabel.append(run);form.append(sessionLabel,runLabel,submit,status);
 form.onsubmit=event=>{event.preventDefault();const sessionId=session.value.trim(),runId=run.value.trim();if(!sessionId||!runId)return;const requestId=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();form.dataset.runRequest=requestId;submit.disabled=true;status.textContent='Inspecting remote run…';api.postMessage({type:'connection-run-inspect',id:row.dataset.connectionId,revision:Number(row.dataset.profileRevision),scope_id:scope.id,session_id:sessionId,run_id:runId,request_id:requestId});};target.append(form);appendRemoteSnapshotInspector(target,row,scope,form);
}
const remoteSnapshotViews=new WeakMap();
function appendRemoteSnapshotInspector(target,row,scope,runForm){
 if(!scope.actions.includes('snapshots.read')||!scope.actions.includes('events.read'))return;
 const form=node('form'),title=node('p','Snapshot recovery'),readerLabel=node('label','Reader name'),reader=node('input'),savedLabel=node('label','Saved snapshot ID'),saved=node('input'),status=node('p','Inspect saved state or fetch a snapshot. Acknowledgement is explicit.','hint'),records=node('div');
 form.dataset.remoteSnapshotScope=scope.id;reader.value='inspector';reader.maxLength=saved.maxLength=256;reader.required=true;reader.dataset.snapshotReader='true';saved.dataset.snapshotId='true';readerLabel.append(reader);savedLabel.append(saved);status.dataset.snapshotStatus='true';status.setAttribute('role','status');records.dataset.snapshotRecords='true';
 const open=node('button','Open reader'),observe=node('button','Inspect saved snapshot'),read=node('button','Fetch snapshot page'),reset=node('button','Acknowledge complete snapshot');for(const button of [open,observe,read,reset])button.type='button';
 const state={baseline:null,snapshot:null,busy:false,acknowledged:false,needsInspection:false,status,records,saved,open,observe,read,reset};remoteSnapshotViews.set(form,state);
 state.update=()=>{open.disabled=state.busy;observe.disabled=state.busy||!state.baseline||!saved.value.trim();read.disabled=state.busy||!state.baseline||!!state.snapshot?.complete;reset.disabled=state.busy||!state.snapshot?.complete||state.acknowledged||state.needsInspection;};
 const invalidate=()=>{delete form.dataset.snapshotRequest;state.baseline=null;state.snapshot=null;state.busy=false;state.acknowledged=false;state.needsInspection=false;records.replaceChildren();status.textContent='Selection changed. Open the reader again.';state.update();};
 for(const input of [reader,runForm.querySelector('[data-remote-session]'),runForm.querySelector('[data-remote-run]')])input.addEventListener('input',invalidate);
 saved.addEventListener('input',()=>{delete form.dataset.snapshotRequest;state.snapshot=null;state.busy=false;state.acknowledged=false;records.replaceChildren();state.update();});
 const send=action=>{
  if(state.busy)return;const sessionId=runForm.querySelector('[data-remote-session]').value.trim(),runId=runForm.querySelector('[data-remote-run]').value.trim(),consumerId=reader.value.trim();if(!sessionId||!runId||!consumerId){status.textContent='Enter session, run and reader names first.';return;}
  if(action!=='open'&&!state.baseline)return;if(action==='reset'&&(!state.snapshot?.complete||state.needsInspection||state.acknowledged))return;
  if(action==='open'){state.baseline=null;state.snapshot=null;state.acknowledged=false;state.needsInspection=false;records.replaceChildren();}
  const requestId=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random();form.dataset.snapshotRequest=requestId;state.busy=true;state.update();status.textContent=action==='reset'?'Acknowledging the complete snapshot…':'Inspecting snapshot state…';
  api.postMessage({type:'connection-snapshot-inspect',action,id:row.dataset.connectionId,revision:Number(row.dataset.profileRevision),scope_id:scope.id,session_id:sessionId,run_id:runId,consumer_id:consumerId,request_id:requestId,baseline:state.baseline,snapshot:action==='reset'?state.snapshot:undefined,snapshot_id:action==='observe'?saved.value.trim():state.snapshot?.snapshot_id??null,assembly_revision:state.snapshot?.revision??0});
 };
 open.onclick=()=>send('open');observe.onclick=()=>send('observe');read.onclick=()=>send('read');reset.onclick=()=>send('reset');form.onsubmit=event=>event.preventDefault();form.append(title,readerLabel,savedLabel,open,observe,read,reset,status,records);target.append(form);state.update();
}
function showRemoteSnapshotInspection(message){
 const row=Array.from(byId('connections-list').children).find(value=>value.dataset.connectionId===message.id&&value.dataset.profileRevision===String(message.revision));if(!row)return;
 const form=Array.from(row.querySelectorAll('[data-remote-snapshot-scope]')).find(value=>value.dataset.remoteSnapshotScope===message.scope_id&&value.dataset.snapshotRequest===message.request_id);if(!form)return;const state=remoteSnapshotViews.get(form);if(!state)return;state.busy=!!message.busy;
 if(message.busy){state.update();return;}if(message.error){state.status.textContent=message.error;state.needsInspection=true;state.update();return;}const result=message.result;
 if(message.action==='open'){state.baseline=result;state.status.textContent='Reader ready at sequence '+result.accepted.sequence+'.';}
 else if(message.action==='reset'){state.acknowledged=true;state.status.textContent='Complete snapshot acknowledged at sequence '+result.checkpoint.accepted.sequence+'. Local remains active.';}
 else{
  state.snapshot=result;state.baseline={binding:result.binding,consumer_id:result.consumer_id,checkpoint_revision:result.checkpoint_revision,accepted:result.accepted};state.saved.value=result.snapshot_id;state.acknowledged=false;state.needsInspection=false;
  state.status.textContent=result.records.length+' of '+result.total_records+' records loaded. '+(result.complete?'Complete snapshot; acknowledgement is available.':'Partial snapshot; fetch the next page explicitly.');state.records.replaceChildren();
  for(const record of result.records.slice(0,100)){const item=node('section');item.append(node('strong',record.kind+' · '+record.id),node('pre',JSON.stringify(record.payload,null,2)));state.records.append(item);}if(result.records.length>100)state.records.append(node('p','Showing the first 100 records.','hint'));
 }
 state.update();
}
function showRemoteRunInspection(message){
 const row=Array.from(byId('connections-list').children).find(value=>value.dataset.connectionId===message.id&&value.dataset.profileRevision===String(message.revision));if(!row)return;const form=Array.from(row.querySelectorAll('[data-remote-run-scope]')).find(value=>value.dataset.remoteRunScope===message.scope_id&&value.dataset.runRequest===message.request_id);if(!form)return;const status=form.querySelector('[data-remote-run-status]'),button=form.querySelector('button');button.disabled=!!message.busy;if(message.busy){status.textContent='Inspecting remote run…';return;}if(message.error){status.textContent=message.error;return;}const result=message.result;if(!result||result.run.session_id!==form.querySelector('[data-remote-session]').value.trim()||result.run.id!==form.querySelector('[data-remote-run]').value.trim()){status.textContent='Run selection changed. Inspect again.';return;}status.textContent='Server '+result.binding.server_id+' · Run '+result.run.id+' · '+result.run.state+' · revision '+result.run.revision+' · root '+result.run.root_id;
}
function showConnectionAuthentication(message){
  const row=Array.from(byId('connections-list').children).find(value=>value.dataset.connectionId===message.id&&value.dataset.profileRevision===String(message.revision));if(!row)return;
  const status=row.querySelector('[data-authentication-status]'),submit=row.querySelector('[data-authentication-submit]');for(const button of row.querySelectorAll('button'))button.disabled=!!message.busy;
  if(message.busy){row.querySelector('[data-authorized-scopes]').replaceChildren();status.textContent='Checking server sign-in…';return;}
  if(message.error){delete row.dataset.credentialRevision;submit.disabled=true;status.textContent=message.error;return;}
  const scopeList=row.querySelector('[data-authorized-scopes]');scopeList.replaceChildren();
  const state=message.state;if(!state){submit.disabled=true;return;}row.dataset.credentialRevision=String(state.credential_revision);submit.disabled=false;
  if(Array.isArray(state.scopes)){scopeList.append(node('p',state.scopes.length?'Authorized scopes for '+state.server_id:'No currently authorized scopes.','hint'));for(const scope of state.scopes){scopeList.append(node('p',scope.id+': '+(scope.actions.join(', ')||'No actions'),'hint'));appendRemoteRunInspector(scopeList,row,scope);}}
  status.textContent=state.state==='stored'?'Stored sign-in for '+state.server_id+'. Remote execution remains unavailable.':state.state==='expired'?'Stored sign-in expired. Authenticate again to replace it.':state.state==='stale_profile'?'The address changed. Authenticate again for this profile.':'No stored sign-in. Enter the credential provided by your server.';
}
settings.addEventListener('close',()=>{for(const input of settings.querySelectorAll('[data-connection-credential]'))input.value='';});
byId('connections-refresh').onclick=()=>api.postMessage({type:'connections-refresh'});
byId('runtime-connection-form').onsubmit=event=>{event.preventDefault();const name=byId('connection-name').value.trim(),origin=byId('connection-origin').value.trim();if(!name||!origin)return;const identity=globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;byId('connection-add').disabled=true;byId('connections-status').textContent='Saving Nexus address…';api.postMessage({type:'connection-save',id:'nexus-'+identity,name,origin});};
function renderMcpSettings(message){
  const list=byId('mcp-servers');list.replaceChildren();byId('mcp-refresh').disabled=!!message.busy;
  const peers=message.promptServers||[],status=byId('mcp-status');
  status.textContent=message.error||(peers.length?'Check connection contacts the server and lists its tools without running them. Use in chat inserts a prefix.':
    !message.available?'MCP sign-in is unavailable on this backend.':message.servers.length?'':'No MCP servers configured.');
  for(const peer of peers){
    const row=node('div',undefined,'mcp-server'),heading=node('div',undefined,'mcp-heading');
    const prefix='@mcp:'+peer.id+' ';
    heading.append(node('strong',peer.id));
    const use=node('button','Use in chat');
    use.type='button';use.disabled=!!message.busy||!peer.enabled;
    use.onclick=()=>{
      const prompt=byId('prompt'),draft=prompt.value;
      if(use.disabled||!settings.open||!row.isConnected)return;
      if(prompt.disabled||prompt.readOnly||pendingSend||/^\s*(?:\/|@mcp:)/.test(draft)){
        status.textContent='Finish the current command or clear the draft before selecting a server.';
        return;
      }
      if(draft.length+prefix.length>prompt.maxLength&&prompt.maxLength>0){
        status.textContent='Shorten the draft before selecting a server.';
        return;
      }
      prompt.value=prefix+draft;
      prompt.dispatchEvent(new Event('input',{bubbles:true}));
      settings.addEventListener('close',()=>{
        if(settings.open)return;
        prompt.focus();prompt.setSelectionRange(prompt.value.length,prompt.value.length);
      },{once:true});
      byId('settings-close').click();
    };
    heading.append(use);
    row.append(heading,node('p',(peer.enabled?'Enabled':'Disabled')+' · '+(peer.transport==='http'?'Streamable HTTP':'Local stdio')+' · Revision '+peer.revision,'hint'),
      node('code',prefix.trimEnd()));
    const check=node('button','Check connection');
    check.type='button';check.disabled=!!message.busy||!peer.enabled;
    check.onclick=()=>{
      if(!settings.open||!row.isConnected||check.disabled)return;
      check.disabled=true;
      api.postMessage({type:'mcp-check',server:peer.id,revision:peer.revision});
    };
    const actions=node('div',undefined,'mcp-actions');actions.append(check);row.append(actions);
    if(Number.isSafeInteger(peer.access_revision)){
      const toggle=node('button',peer.enabled?'Disable':'Enable');
      toggle.type='button';toggle.disabled=!!message.busy;
      toggle.onclick=()=>{
        if(!settings.open||!row.isConnected||toggle.disabled)return;
        toggle.disabled=true;
        api.postMessage({type:'mcp-enabled',server:peer.id,revision:peer.revision,access:peer.access_revision,enabled:!peer.enabled});
      };
      actions.append(toggle);
      if(peer.enabled)row.append(node('p','Disabling affects all chats on this backend. Actions already sent may still finish.','hint'));
    }
    const report=message.check;
    if(message.checking===peer.id)row.append(node('p','Checking connection…','hint'));
    else if(report?.server_id===peer.id&&report.revision===peer.revision){
      if(report.state==='available'){
        row.append(node('p','Check passed · MCP '+report.protocol+' · '+report.capabilities.join(', '),'hint'));
        const entries=node('ul');
        for(const item of report.entries)entries.append(node('li',item.kind+' · '+item.name));
        row.append(entries);
      }else row.append(node('p',report.state==='unavailable'?
        'Could not discover usable tools. Check the server command and schemas.':
        'Check failed. Refresh the list and try again when the workspace is idle.','hint'));
    }
    list.append(row);
  }
  const labels={not_configured:'OAuth not configured',disabled:'Disabled',authorized:'Signed in',needs_login:'Sign-in required',unavailable:'Credentials unavailable',discovering:'Discovering authorization server…',awaiting_callback:'Waiting for sign-in',exchanging:'Completing sign-in…',connected:'Signed in',failed:'Sign-in failed',denied:'Sign-in denied',cancelled:'Sign-in cancelled',expired:'Sign-in expired'};
  for(const server of message.servers||[]){
    const attempt=(message.attempts||[]).find(value=>value.server_id===server.id),pending=attempt&&['discovering','awaiting_callback','exchanging'].includes(attempt.state);
    const row=node('div',undefined,'mcp-server'),heading=node('div',undefined,'mcp-heading');heading.append(node('strong',server.id));row.append(heading);
    row.append(node('p',(labels[attempt?.state||server.state]||'Unavailable')+(attempt?.reason?' · '+attempt.reason.replaceAll('_',' '):''),'hint'));
    const actions=node('div',undefined,'mcp-actions'),button=(label,type)=>{const control=node('button',label);control.type='button';control.disabled=!!message.busy;control.onclick=()=>api.postMessage({type,server:server.id});actions.append(control);return control;};
    if(pending){if(attempt.state==='awaiting_callback'&&!attempt.cancellation_requested)button('Open sign-in page','mcp-open');const cancel=button(attempt.cancellation_requested?'Cancelling…':'Cancel request','mcp-cancel');cancel.disabled=!!message.busy||attempt.cancellation_requested;}
    else if(server.enabled&&server.configured){if(server.state==='needs_login'&&attempt?.state!=='connected')button('Sign in','mcp-start');if(server.credential_revision>0&&['authorized','needs_login'].includes(server.state))button('Renew grant','mcp-renew');}
    row.append(actions);list.append(row);
  }
}
function renderMcpResources(message){
  const list=byId('mcp-resources');list.replaceChildren();byId('mcp-resources-refresh').disabled=!!message.busy;
  byId('mcp-resources-status').textContent=message.busy?'Connecting to configured MCP servers…':message.error||(!message.catalog?'Resource catalog has not been loaded.':message.catalog.servers.length?`${message.catalog.resources.length} resource${message.catalog.resources.length===1?'':'s'} and ${message.catalog.templates.length} template${message.catalog.templates.length===1?'':'s'} found.`:'No MCP servers configured.');
  const catalog=message.catalog;if(!catalog||message.busy)return;
  const stateLabels={disabled:'Disabled',unsupported:'Resource discovery unsupported',authorization_required:'Sign in required',unavailable:'Unavailable',connected:'Connected'};
  for(const server of catalog.servers){
    const resources=catalog.resources.filter(item=>item.server_id===server.id),row=node('section',undefined,'mcp-server'),heading=node('div',undefined,'mcp-heading');heading.append(node('strong',server.id),node('span',stateLabels[server.state]||'Unavailable','hint'));row.append(heading);
    const templates=catalog.templates.filter(item=>item.server_id===server.id);if(server.state==='connected'&&!resources.length&&!templates.length)row.append(node('p','No resources or templates published by this server.','hint'));
    for(const item of resources.slice(0,100)){const resource=item.resource,detail=node('div',undefined,'mcp-resource');detail.append(node('strong',resource.name||resource.title||resource.uri));detail.append(node('code',resource.uri));if(resource.mimeType)detail.append(node('span',resource.mimeType,'hint'));if(resource.description)detail.append(node('p',resource.description,'hint'));row.append(detail);}
    if(resources.length>100)row.append(node('p',`Showing 100 of ${resources.length} resources.`,'hint'));list.append(row);
    for(const item of templates.slice(0,100)){const resourceTemplate=item.template,detail=node('div',undefined,'mcp-resource');detail.append(node('strong',resourceTemplate.name||resourceTemplate.title||resourceTemplate.uriTemplate));detail.append(node('code',resourceTemplate.uriTemplate));if(resourceTemplate.mimeType)detail.append(node('span',resourceTemplate.mimeType,'hint'));if(resourceTemplate.description)detail.append(node('p',resourceTemplate.description,'hint'));row.append(detail);}
    if(templates.length>100)row.append(node('p',`Showing 100 of ${templates.length} resource templates.`,'hint'));
  }
}
byId('settings-close').onclick=()=>{discardModelFetch();settings.close();};
settings.addEventListener('cancel',discardModelFetch);
settings.addEventListener('close',()=>{byId('provider-key').value='';byId('settings').focus();});
byId('provider-form').onsubmit=event=>{
  event.preventDefault();
  if(byId('settings-save').disabled)return;
  const key=byId('provider-key').value;
  byId('provider-key').value='';
  startModelFetch();
  api.postMessage({type:'saveProviderKey',key,...(settings.dataset.modelPreview&&profileState?{preview:true}:{}),...(profileState?{profile:byId('provider-profile').value,route:byId('provider-name').value}:{})});
};
function renderModels(models,selected){byId('model').replaceChildren();const profiles=profileState?.profiles||[],active=profiles.find(profile=>profile.id===profileState?.active),placeholderText=models.length?'Choose a model':profiles.length?(active?'Retry model discovery':'Choose a saved provider'):'Add a provider in Settings';const help=models.length?'Choose a discovered model':profiles.length?(active?'Model discovery failed; retry with the saved provider in Settings':'Choose a provider below to load models from its saved profile'):'Open Settings to add a provider and load models';const placeholder=node('option',placeholderText);placeholder.value='';placeholder.disabled=true;placeholder.selected=!models.some(model=>model.id===selected);byId('model').append(placeholder);for(const model of models){const option=node('option',model.id);option.value=model.id;option.selected=model.id===selected;byId('model').append(option);}byId('model').disabled=!models.length;byId('model').title=help;refreshSendControl();}
window.addEventListener('message',event=>{
  if(globalThis.xMindView&&(event.source!==window||event.origin!==location.origin))return;
  const m=event.data;if(!m||typeof m.type!=='string')return;
  if(m.type==='copy-result'){finishCopy(m.ticket,m.success);return;}
  const scroll=byId('scroll'),follow=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<80,priorHeight=scroll.scrollHeight,priorTop=scroll.scrollTop;
  // Observation failures are independent of any pending command, approval
  // or settings submission. Keep them out of the action error path.
  if(m.type==='stream-state'){
    if(activeRun&&turnOwner&&m.run_id===turnOwner)updateTurnConnection(m.state);
    else if(backgroundRun&&m.run_id===backgroundRun&&(m.state==='live'||streamWarnings.has(m.state))){
      const warning=streamWarnings.get(m.state);
      showActiveTurn.textContent=(warning?warning+' · ':'')+'Show active turn →';
    }
    return;
  }
  if(m.type==='command-options'){commandMenu.receive(m);return;}
  if(m.type==='workspace-clear'||m.type==='reset-run'){refreshActiveTurn();selectRecoveryRun();}
  observeWorkPlan(m);
  if(m.type==='event')observeRecovery(m.event);
  if(['workspace-clear','user','queued-input','draft','graphs','history'].includes(m.type))commandMenu.close();
  if(m.type==='failed-prompt-result'){receiveFailedPrompt(m);return;}
  if(m.type==='creation-settled'){settleCreation(m.creationTicket);return;}
  if(m.type==='submission-disconnected'||m.type==='workspace-clear')settleCreation(pendingCreation);
  if(m.type==='selection-result'){selectionResult(m);return;}
  if(m.type==='submission-disconnected'&&pendingSelection)pendingSelection.failed=true;
  if(m.type==='workspace-clear'){forkIds.clear();updateForkContext();syncStopControl();clearInboxClaims();clearCompletedActions();pendingSelection=undefined;failedPrompts.clear();cancelledPrompts.clear();resetFailure();drafts.clear();checkReceipt=undefined;rejectedDraft=false;draftKey=renderedSession=renderedWorkspace=attachmentRevision=undefined;submissionNotice.hidden=true;resetTurn();activeRun=false;progress();historySignature=undefined;renderSessionMetrics([]);}
  if(m.type==='workspace'){const root=byId('workspace-root');if(root&&typeof m.root==='string'&&m.root.length<=32760&&Array.isArray(m.roots)){currentWorkspaceRoot=m.root;root.textContent='Backend root: '+m.root+(m.roots.length>1?' · active root from '+m.roots.length+' workspace folders':'')+(m.backendChangePending===true?' · Backend changes pending; using saved backend':'');root.hidden=false;}}
  else if(m.type==='workspace-clear'){accessState=undefined;accessPending=accessAvailable=false;refreshAccess();stopPending();pendingSend=undefined;++draftRevision;refreshSendControl();modelRequestFacts.clear();currentWorkspaceRoot=undefined;promptFiles=[];showPromptFiles();clearAgentSelection();operations([]);const root=byId('workspace-root');if(root){root.textContent='';root.hidden=true;}const mode=byId('file-mode');if(mode){mode.textContent='';mode.hidden=true;}byId('prompt').value='';resizePrompt();}
  else if(m.type==='prompt-files'){if(Array.isArray(m.files)&&m.files.length<=32&&m.files.every(file=>file&&typeof file.path==='string'&&typeof file.folder_id==='string')){updatePromptFiles(m.files,m.revision);}}
  else if(m.type==='graphs'){const select=byId('workflow');select.replaceChildren();const single=node('option','Agent (default)');single.value='';select.append(single);for(const graph of m.graphs){const option=node('option',graph.id+' · '+graph.node_count+' nodes'+(graph.executable?'':' · unavailable'));option.value=graph.id;option.disabled=!graph.executable;option.dataset.executable=graph.executable?'true':'';option.selected=graph.id===m.selected;select.append(option);}if(!m.selected)select.value='';workflowExecutable=!!m.graphs.find(g=>g.id===m.selected&&g.executable);byId('workflow-picker').hidden=!m.graphs.length;refreshSendControl();}
  else if(m.type==='graph-clear')clearGraph();
  else if(m.type==='skills'){renderSkills(m);commandMenu.skillsChanged();}
  else if(m.type==='skills-clear'){clearSkills();commandMenu.skillsChanged();}
  else if(m.type==='skills-error'){skillError(m.text);commandMenu.skillsChanged();}
  else if(m.type==='agent-selection')renderAgentSelection(m);
  else if(m.type==='agent-selection-clear')clearAgentSelection();
  else if(m.type==='agent-selection-error'){agentPending=false;agentControls();byId('agent-status').textContent=m.text;}
  else if(m.type==='context-clear')clearContext();
  else if(m.type==='context')contextView(m.record);
  else if(m.type==='plan-clear')clearPlan();
  else if(m.type==='plan')planView(m.record);
  else if(m.type==='owned-clear')clearOwned();
  else if(m.type==='owned-children')ownedView(m.parent,m.children,m.histories);
  else if(m.type==='owned-event')ownedEvent(m);
  else if(m.type==='graph'){clearPlan();graphView(m.record,m.children,m.histories,m.graphs,m.treeInput===true);}
  else if(m.type==='graph-event')graphEvent(m);
  else if(m.type==='access-state'){
    const value=m.snapshot,session=byId('sessions').selectedOptions[0]?.dataset.sessionId;
    if(!accessAvailable||!value||value.session_id!==session||session!==renderedSession||!['default','full'].includes(value.mode)||!Number.isSafeInteger(value.revision)||value.revision<0||typeof value.workspace_id!=='string'||!value.workspace_id)return;
    if(accessState&&value.revision<accessState.revision)return;
    accessState=value;accessPending=false;refreshAccess();
  }
  else if(m.type==='access-error'){accessPending=false;refreshAccess();byId('status').textContent=m.text||'Could not change permissions.';}
  else if(m.type==='sessions'){
    // A catalogue refresh from the previous selection can race the load
    // acknowledgement. Keep the new draft and Send lock until it settles.
    if(pendingSelection&&m.selected!==pendingSelection.id){
      if(!pendingSelection.failed&&m.workspace_id===renderedWorkspace&&
         m.sessions.some(item=>item.id===pendingSelection.id))return;
      pendingSelection=undefined;
    }
    forkIds.clear();
    for(const item of m.sessions)if(item.parent_id&&item.fork?.session_id===item.parent_id)forkIds.add(item.id);
    updateForkContext(m.selected);
    switchDraft(m.selected,m.workspace_id,m.sessions.length===0);byId('sessions').replaceChildren();if(!m.sessions.length)byId('sessions').append(node('option','No sessions yet'));
    const titles=new Map(),prefixes=new Map();
    if(byId('editor-metrics'))for(const session of m.sessions){
      const prefix=session.id.slice(0,8);
      titles.set(session.title,(titles.get(session.title)||0)+1);
      prefixes.set(prefix,(prefixes.get(prefix)||0)+1);
    }
    for(const session of m.sessions){
    const option=node('option',session.active?'● Running · '+session.title:session.title);
    if(byId('editor-metrics')&&(session.title==='CLI session'||titles.get(session.title)>1)){
      const prefix=session.id.slice(0,8),tag=prefixes.get(prefix)>1?session.id:prefix;
      if(session.title==='CLI session')option.textContent+=' · '+tag;
      else option.title=session.title+' · '+session.id;
    }
    option.value=session.id;option.dataset.sessionId=session.id;option.dataset.sessionTitle=session.title;option.dataset.sessionActive=session.active?'true':'false';if(!option.title)option.title=session.active?'A run is active in this conversation':session.title;option.selected=session.id===m.selected;byId('sessions').append(option);}if(accessAvailable&&m.selected)api.postMessage({type:'access-load',session:m.selected});forkPending=false;deletePending=false;refreshRename();refreshForkControls();refreshDeleteControls();}
  else if(m.type==='session-exported'){if(!m.archive||m.archive.format!=='xmind.session'){byId('status').textContent='The backend returned an invalid session archive.';return;}const blob=new Blob([JSON.stringify(m.archive,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download='xmind-session-'+byId('sessions').value+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),0);byId('status').textContent='Conversation archive downloaded.';}
  else if(m.type==='session-imported'){byId('status').textContent='Imported conversation · '+m.title;}
  else if(m.type==='session-transfer-error'){byId('status').textContent='Session transfer failed · '+m.text;}
  else if(m.type==='session-delete-result'){deletePending=false;refreshDeleteControls();byId('status').textContent=m.success?'Conversation removed.':m.cancelled?'Conversation removal cancelled.':'Conversation removal failed · '+m.text;}
  else if(m.type==='rename-result'){if(renameSnapshot?.id===m.id){byId('rename-save').disabled=false;byId('rename-status').textContent=m.text||'';if(m.success)renameDialog.close();}}
  else if(m.type==='fork-result'){forkPending=false;refreshForkControls();if(!m.success)byId('status').textContent=m.text||'Fork was not created.';else byId('status').textContent='Fork created. The new conversation is selected.';}
  else if(m.type==='inbox'){
    const label=byId('inbox-status'),items=Array.isArray(m.items)?m.items:[],queued=items.filter(item=>item?.state==='queued');
    if(renderedSession&&items.some(item=>item?.session_id&&item.session_id!==renderedSession))return;
    // The inbox snapshot may arrive before the response to Cancel.
    for(const item of items){
      if(item?.state==='claimed'&&item.session_id===renderedSession&&pendingInboxCancels.has(item.id)){
        pendingInboxCancels.delete(item.id);
        showInboxClaim(item.run_id);
      }
    }
    label.hidden=!queued.length;
    // Preserve focus when snapshots repeat or an earlier prompt starts.
    const ids=new Set(queued.map(item=>item.id)),rows=new Map();
    for(const row of label.querySelectorAll('.inbox-row')){
      if(ids.has(row.dataset.id))rows.set(row.dataset.id,row);
      else row.remove();
    }
    if(!queued.length)label.replaceChildren();
    else{
      const summary=queued.length+' queued prompt'+(queued.length===1?'':'s')+
        (queued[0].hold_reason?' · On hold. Stop targets only the selected run.':
          ' · Stop targets only the selected run. Queued prompts may start next.');
      if(!label.firstChild){
        const heading=node('div',summary,'inbox-summary');
        heading.id='inbox-summary';label.append(heading);
      }
      else if(label.firstChild.textContent!==summary)label.firstChild.textContent=summary;
    }
    describeStopScope();
    for(const [index,item] of queued.entries()){
      const count=Array.isArray(item.files)?item.files.length:0,suffix=count?' · '+count+' file'+(count===1?'':'s'):'';
      const row=rows.get(item.id)??node('div',undefined,'inbox-row');
      if(!rows.has(item.id)){
        row.dataset.id=item.id;
        const cancel=node('button','Cancel','inbox-cancel');
        cancel.type='button';cancel.dataset.inboxId=item.id;
        row.append(cancel);
      }
      const at=label.children[index+1];
      if(at!==row)label.insertBefore(row,at??null);
      const button=row.querySelector('button');
      const session=item.session_id??renderedSession??'';
      if(button.dataset.session!==session){settleInboxCancel(button);button.dataset.session=session;}
      const text=describeQueuedPrompt(row,button,item,index,queued.length,suffix);
      const held=text.querySelector('.inbox-hold');
      if(item.hold_reason){
        const reason=item.hold_reason==='workspace_changed'?'Workspace changed. Return to the original workspace or cancel this prompt.':
          item.hold_reason==='provider_key_unavailable'?'Cannot unlock the saved provider key. Restore access or save it again in Settings. This prompt will retry automatically.':
          item.hold_reason==='previous_turn_failed'?'An earlier turn failed. Review its results, then cancel this prompt to edit its text and resend if needed.':
          item.hold_reason==='goal_changed'?'The goal changed. Review the current goal, then cancel this prompt to edit and resend it if it still applies.':
          item.hold_reason==='earlier_prompt'?'Waiting for an earlier held prompt.':'Cannot verify the original workspace. Cancel and resend after checking the project.';
        const message='On hold · '+reason;
        if(!held)text.append(node('strong',message,'inbox-hold'));
        else if(held.textContent!==message)held.textContent=message;
      }else held?.remove();
    }
  }
  else if(m.type==='inbox-cancel-settled'){
    if(!m.ticket||pendingInboxCancels.get(m.id)!==m.ticket||
       (m.session!==undefined&&m.session!==renderedSession))return;
    pendingInboxCancels.delete(m.id);
    if(m.session&&m.session===renderedSession)showInboxClaim(m.claimedRunId);
    for(const button of byId('inbox-status').querySelectorAll('button.inbox-cancel'))
      if(m.ticket&&button.dataset.ticket===m.ticket&&button.dataset.inboxId===m.id)settleInboxCancel(button);
  }
  else if(m.type==='submission-disconnected'){
    if(activeRun)updateTurnConnection('retrying');
    pendingInboxCancels.clear();
    for(const button of byId('inbox-status').querySelectorAll('button.inbox-cancel'))settleInboxCancel(button);
    if(pendingSend){
      // A 401 on the admission itself is definitive. Losing the session on
      // another request leaves the dispatched operation unconfirmed.
      const {ticket,dispatched}=pendingSend;
      const id=dispatched?.checkRun??dispatched?.checkQueue;
      const rejected=id&&id===m.rejectedAdmission;
      finishSend({ticket,accepted:false,...(rejected?{rejection:'rejected'}:dispatched)});
    }
    stopUnconfirmed(cancellingRun);refreshSendControl();
  }
  else if(m.type==='submission-dispatched'&&globalThis.xMindView&&pendingSend&&pendingSend.ticket===m.ticket){
    if(!pendingSend.dispatched)pendingSend.dispatched={checkRun:m.checkRun,checkQueue:m.checkQueue};
  }
  else if(m.type==='submission-result'){
    // Follow a new foreground Send even from expanded history. Keep the
    // reader's position on a queue, receipt check or scroll during admission.
    const submission=pendingSend;
    const reveal=m.accepted===true&&submission&&submission.ticket===m.ticket&&
      submission.key===draftKey&&!submission.queue&&!submission.checkRun&&!submission.checkQueue&&
      !pendingSelection&&submission.revision===draftRevision&&submission.scrollTop===scroll.scrollTop;
    finishSend(m);
    if(reveal&&!follow&&!refreshPendingApprovals())scroll.scrollTop=scroll.scrollHeight;
  }
  else if(m.type==='queued-input'){byId('status').textContent=m.item?.state==='claimed'?'Prompt already accepted.':m.item?.hold_reason?'Prompt on hold. Check the queue.':'Prompt saved. It will run after the active turn finishes.';}
  else if(m.type==='queued-input-cancelled'){
    if(!m.ticket||pendingInboxCancels.get(m.id)!==m.ticket||!m.session||m.session!==renderedSession)return;
    pendingInboxCancels.delete(m.id);
    byId('status').textContent='Queued prompt cancelled.';
    // Cancellation has consumed the stored ID. A late status check must
    // not re-arm a lookup for an entry that can no longer be checked.
    if(checkReceipt?.checkQueue===m.id){
      if(pendingSend?.checkQueue===m.id){
        finishSend({ticket:pendingSend.ticket,accepted:false,queueCancelled:true});
      }else{
        const original=receiptToCheck();
        checkReceipt=undefined;
        if(original){
          submissionNotice.textContent=queueCancellationNotice;
          submissionNotice.hidden=false;
        }
        refreshSendControl();
      }
    }
    if(typeof m.heldText==='string'&&m.heldText.trim()&&m.heldText.length<=1048576)offerHeldDraft(m.heldText,Array.isArray(m.heldFiles)?m.heldFiles:[]);
  }
  else if(m.type==='queued-started'){byId('status').textContent='Queued prompt started';}
  else if(m.type==='runs'){
    if(blockerReview&&m.selected!==blockerReview.run&&m.selected!==blockerReview.from)blockerReview=undefined;
    sessionBusy=m.busy;refreshArchiveControls();refreshForkControls();refreshDeleteControls();skillControls();agentControls();byId('run-picker').hidden=!m.runs.length;
    const picker=byId('runs');
    const signature=JSON.stringify(m.runs.map(run=>[run.id,run.state]));
    if(picker.snapshot!==signature){
      const options=document.createDocumentFragment();
      for(const run of m.runs){const option=node('option',run.state+' · '+run.id);option.value=run.id;option.selected=run.id===m.selected;options.append(option);}
      picker.replaceChildren(options);picker.snapshot=signature;
    }else if(picker.value!==m.selected)picker.value=m.selected??'';
    const selected=m.runs.find(run=>run.id===m.selected);
    if(selectedRead?.run!==selected?.id)selectedRead=undefined;
    if(failedRun&&failedRun!==selected?.id)resetFailure();
    selectRecoveryRun(selected?.id);
    // Keep an inspected result selected when another client starts a turn.
    const active=run=>['queued','running','paused'].includes(run?.state);
    refreshActiveTurn(m.busy&&!active(selected)?m.runs.find(active):undefined);
    if(progressMessageRun&&(selected?.id!==progressMessageRun||!active(selected)))clearProgressMessage();
    if(!selected)picker.selectedIndex=-1;
    syncCompletedActions();
    if(!selected){resetTurn();activeRun=false;progress();stopPending();syncStopControl();}
    renderRunContext(selected);
    if(typeof selected?.state==='string')showRunStatus(selected.state);
    if(displayedPlan&&displayedPlan.run.id!==m.selected)clearPlan();planControls();if(displayedGraph&&displayedGraph.run.id!==m.selected)clearGraph();
    refreshSendControl();
  }
  else if(m.type==='reset-run'){resetTurn();activeRun=false;progress();stopPending();syncStopControl();operations([]);clearPlan();clearMcpInputs();resetLive();resetFailure();resetProcessStreams();clearRunActivity();renderRunContext();}
  else if(m.type==='history-older-failed'){
    olderHistoryButton.disabled=false;
    olderHistoryButton.textContent='Retry loading older messages';
  }
  else if(m.type==='history'||m.type==='transcript'){
    const signature=JSON.stringify([m.history,m.turnMetrics]),changed=m.type==='history'||signature!==historySignature;
    if(changed){renderTranscript(m.history,m.turnMetrics);historySignature=signature;}
    if(!m.preserveLive)resetLive();if(m.type==='history'){resetFailure();resetProcessStreams();clearRunActivity();}
    olderHistoryButton.hidden=m.historyHasMore!==true;olderHistoryButton.disabled=m.historyLoading===true;olderHistoryButton.textContent=m.historyLoading?'Loading older messages…':'Load older messages';byId('empty').hidden=m.history.length>0||!!live||processStreams.size>0||!byId('run-failure').hidden;refreshForkControls();if(m.preserveOlder===true)scroll.scrollTop=priorTop+(scroll.scrollHeight-priorHeight);
  }
  else if(m.type==='restore-prompt'){if(typeof m.prompt==='string'&&m.prompt.length>0&&m.prompt.length<=1024){const prompt=byId('prompt'),value=prompt.value.trim()?prompt.value.trimEnd()+'\n\n'+m.prompt:m.prompt,limit=prompt.maxLength>=0?prompt.maxLength:1048576;if(value.length<=limit){prompt.value=value;prompt.dispatchEvent(new Event('input',{bubbles:true}));prompt.focus();byId('status').textContent='Restore request prepared. Send it when ready using the selected permissions.';}}}
  else if(m.type==='model-list'){renderModels(m.models||[],m.model);}
  else if(m.type==='provider-clear'){showCatalogueIssue();profileState=undefined;savedProviders();byId('profile-controls').hidden=true;byId('provider-key').value='';}
  else if(m.type==='provider-profiles'){
    const previous=settings.open?{profile:byId('provider-profile').value,saved:profileState?.profiles.find(profile=>profile.id===byId('provider-profile').value),route:profileState?.routes.find(route=>route.id===byId('provider-name').value)}:undefined;
    profileState=m;if(catalogueIssue&&!currentLookup(catalogueIssue))showCatalogueIssue();savedProviders();byId('profile-controls').hidden=false;const profiles=byId('provider-profile');profiles.replaceChildren();
    for(const profile of m.profiles)profiles.append(savedProfileOption(profile,m.profiles,true));
    const add=node('option','Add profile');add.value='';profiles.append(add);
    const preferred=settings.open&&settingsProfileSelection!==undefined&&(settingsProfileSelection===''||m.profiles.some(profile=>profile.id===settingsProfileSelection))?settingsProfileSelection:m.active;
    profiles.value=preferred;settingsProfileSelection=profiles.value;profileRoutes(previous);refreshSendControl();
  }
  else if(m.type==='connection-snapshot-inspection'){showRemoteSnapshotInspection(m);}
  else if(m.type==='connection-run-inspection'){showRemoteRunInspection(m);}
  else if(m.type==='connection-authentication'){showConnectionAuthentication(m);}
  else if(m.type==='connections-state'){
    const list=byId('connections-list'),busy=!!m.busy;byId('connection-add').disabled=busy;byId('connections-refresh').disabled=busy;
    if(m.busy){byId('connections-status').textContent=m.text||'Updating connections…';return;}
    if(m.error){byId('connections-status').textContent=m.error;return;}
    const state=m.state;if(!state||!Array.isArray(state.profiles)){byId('connections-status').textContent='Invalid connection profile response.';return;}list.replaceChildren();
    byId('connections-status').textContent=m.completed==='connection-save'?'Nexus address saved. It remains unconnected; Local stays active.':m.completed==='connection-remove'?'Connection removed. Local stays active.':`${state.profiles.length} saved connection${state.profiles.length===1?'':'s'} · active: ${state.profiles.find(profile=>profile.id===state.active_id)?.name||'unknown'}`;
    if(m.completed==='connection-save'){byId('connection-name').value='';byId('connection-origin').value='';}
    for(const profile of state.profiles){const row=node('div',undefined,'connection-profile'),heading=node('div',undefined,'mcp-heading');heading.append(node('strong',profile.name),node('span',profile.id===state.active_id?'Active':'Not connected','hint'));row.append(heading);if(profile.kind==='nexus')row.append(node('p',profile.origin,'hint'),node('p','Authentication stores sign-in only. Remote execution remains unavailable; Local stays active.','hint'));else row.append(node('p','This xMind runtime · SQLite and workspace run locally.','hint'));if(profile.kind==='nexus'){appendConnectionAuthentication(row,profile);const remove=node('button','Remove connection');remove.type='button';remove.onclick=()=>{if(!window.confirm(`Remove “${profile.name}”? This retires its ID permanently.`))return;byId('connection-add').disabled=true;byId('connections-status').textContent='Removing connection…';api.postMessage({type:'connection-remove',id:profile.id});};row.append(remove);}list.append(row);}
  }
  else if(m.type==='permission-grants'){
    const snapshot=m.snapshot,selected=byId('sessions').value,list=byId('permission-grants-list');
    if(!snapshot||snapshot.session_id!==selected||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||!Array.isArray(snapshot.grants)||snapshot.grants.length>256||snapshot.grants.some(item=>!item||typeof item.id!=='string'||typeof item.action!=='string'||typeof item.resource!=='string'||typeof item.workspace_id!=='string')){byId('permission-grants-status').textContent='The saved permission list is invalid or belongs to a different conversation.';return;}
    list.replaceChildren();byId('permission-grants-status').textContent=snapshot.grants.length?`${snapshot.grants.length} saved approval${snapshot.grants.length===1?'':'s'} · revision ${snapshot.revision}`:'No reusable approvals in this conversation.';
    for(const grant of snapshot.grants){const row=node('section',undefined,'permission-grant'),title=node('strong',grant.action+' · '+grant.resource),scope=node('p','Workspace '+grant.workspace_id,'hint'),remove=node('button','Revoke');remove.type='button';remove.onclick=()=>{remove.disabled=true;byId('permission-grants-status').textContent='Revoking saved approval…';api.postMessage({type:'permission-grant-revoke',session:selected,id:grant.id,revision:snapshot.revision});};row.append(title,scope,remove);list.append(row);}
  }
  else if(m.type==='permission-grants-error'){byId('permission-grants-status').textContent=m.text||'Could not load saved permissions.';}
  else if(m.type==='provider-wire'){const label=byId('provider-mode');label.textContent=m.wire==='gemini-generate-content'?'Gemini GenerateContent':m.wire==='anthropic-messages'?'Claude Messages':providerWireLabel(m.wire)||'';label.hidden=!label.textContent;}
  else if(m.type==='model-list-retry-ended'){
    if(catalogueIssue&&currentLookup(m.lookup)&&currentLookup(catalogueIssue))showCatalogueIssue(catalogueIssue);
  }
  else if(m.type==='settings-state'){
    if(!m.busy&&currentLookup(m.activeLookup)){
      const wait=providerRetryTime(m.providerStatus,undefined,m.retryAtMs);
      showCatalogueIssue(m.lookupBusy===true?{...m.activeLookup,lookupBusy:true}:
        wait||[429,502,503,504].includes(m.providerStatus)?
        {...m.activeLookup,providerStatus:m.providerStatus,retryAtMs:wait?m.retryAtMs:undefined}:
        m.timedOut?m.activeLookup:undefined);
    }
    // Automatic catalogue refreshes must not dismiss Settings or clear an
    // unsent key. Discarded requests may never send a terminal message.
    if(!byId('settings-save').disabled)return;
    if(m.busy)byId('settings-status').textContent=m.text;
    else{
      finishModelFetch(m.text);
      if(m.complete&&settings.open&&settings.dispatchEvent(new CustomEvent('models-fetched',{cancelable:true,detail:m.preview})))settings.close();
    }
  }
  else if(m.type==='mcp-authorization'){renderMcpSettings(m);}
  else if(m.type==='mcp-resources'){renderMcpResources(m);}
  else if(m.type==='mcp-inputs'){renderMcpInputs(m.requests);}
  else if(m.type==='mcp-error'){byId('mcp-status').textContent=m.text;}
  else if(m.type==='capabilities'){execution=m.execution;if(typeof m.sessionAccessModes==='boolean'){accessAvailable=m.sessionAccessModes;refreshAccess();if(accessAvailable&&byId('sessions').selectedOptions[0]?.dataset.sessionId)api.postMessage({type:'access-load',session:byId('sessions').value});}renameCapability=m.renameSessions===true;forkCapability=m.forkSessions===true;deleteCapability=m.sessionDeletion===true;refreshRename();refreshForkControls();refreshDeleteControls();if(m.agentSelection!==true)clearAgentSelection();const mode=byId('file-mode');if(mode){mode.hidden=typeof m.fileEditProposals!=='boolean';mode.textContent=m.fileEditProposals===true?' · File changes require approval':m.fileEditProposals===false?' · Read only: file changes disabled':'';}refreshAccess();refreshSendControl();renderModels(m.models||[],m.model);if(!execution)byId('status').textContent='Backend connected · configure a model to run an agent';}
  else if(m.type==='user'){clearProgressMessage();resetTurn();activeRun=true;if(byId('runs').value)monitorTurn();progress('Starting…');historySignature=undefined;const card=entry('user',{content:m.text});if(Array.isArray(m.files)&&m.files.length){const list=node('div',undefined,'message-files');for(const file of m.files)if(typeof file.path==='string')list.append(node('span',file.path,'prompt-file'));card.append(list);}resetLive();resetFailure();resetProcessStreams();clearRunActivity();}
  else if(m.type==='draft'){byId('prompt').value=m.text;resizePrompt();}
  else if(m.type==='append-context'){
    if(!currentWorkspaceRoot||m.root!==currentWorkspaceRoot||typeof m.text!=='string'||!m.text||m.text.length>49152)return;
    const prompt=byId('prompt'),combined=prompt.value+(prompt.value?'\n\n':'')+m.text;
    if(combined.length>262144){byId('status').textContent='Context was not added: the draft is too large. Select a smaller range.';return;}
    prompt.value=combined;resizePrompt();prompt.focus();
  }
  else if(m.type==='event'){const event=m.event;appendRunActivity(event);observeTurn(event,m.lastObservedMs);if(event.kind==='run.failed')runFailure(event.data,event.run_id,event.seq);else if(event.kind==='process.progress'){processProgress(event.data);return;}else if(event.kind==='process.output'){processOutput(event.data);}else if((event.kind==='model.text'||event.kind==='model.refusal')&&!event.data.pending){stream(event.data.text);}else if(event.kind==='model.usage'){streamUsage=event.data;if(!live)stream('');metrics(live.querySelector('.metrics'),{usage:streamUsage});}else if(event.kind==='model.tool_delta'){streamHasTools=true;}else if(event.kind==='model.finish'){streamHasTools=event.data.reason==='tool_calls';}else if(event.kind==='model.done'){if(live){live.hidden=streamHasTools;flushMarkdown(live.querySelector('.message-body'));live.classList.remove('streaming');}}else if(event.kind==='conversation.assistant'||event.kind==='conversation.tool_turn')resetLive();}
  else if(m.type==='operations'){
    operations(m.operations);
  }
  else if(m.type==='edit-inspection'){
    const section=operationSections.get(m.id);if(section){
      section.querySelector('.edit-inspection')?.remove();
      const detail=node('div',undefined,'edit-inspection'),value=m.inspection;
      const labels={before:'Matches recorded before state',after:'Matches recorded after state',different:'Differs from the recorded states'};
      detail.append(node('strong',labels[value.match]||'Inspection unavailable'),node('p','Observation only. The outcome remains uncertain and the workspace stays blocked.','inspection-note'));
      const observedPaths=Array.isArray(value.paths)?value.paths.map(entry=>entry.path+' · '+(entry.exists?'present · '+entry.fingerprint.size+' bytes · SHA-256 '+entry.fingerprint.content_sha256:'absent')).join('\n'):'Path: '+value.observed.path+'\nSize: '+value.observed.size+' bytes\nSHA-256: '+value.observed.content_sha256;
      detail.append(node('pre','Action: '+(value.action||'update')+'\nObserved: '+new Date(value.observed_unix_ms).toISOString()+'\n'+observedPaths+'\nSame file identity: '+(value.same_file?'yes':'no')));
      section.append(detail);
    }
  }
  else if(m.type==='process-output-page')processArtifactPage(m);
  else if(m.type==='process-output-error')processArtifactError(m);
  else if(m.type==='a2a-task-inspection'){
    const item=currentOperations.find(value=>value.id===m.id),inspection=m.inspection;
    if(item?.tool==='a2a_delegate'&&['succeeded','uncertain'].includes(item.state)&&inspection&&inspection.operation_id===item.id&&typeof inspection.agent_id==='string'&&typeof inspection.task_id==='string'&&inspection.task&&typeof inspection.task==='object'&&!Array.isArray(inspection.task)&&JSON.stringify(inspection.task).length<=524288&&['not_attempted','outcome_unknown','acknowledged'].includes(inspection.cancel_state)&&Number.isSafeInteger(inspection.inspected_unix_ms)&&inspection.inspected_unix_ms>0&&inspection.inspected_unix_ms<=8640000000000000){a2aTaskInspections.set(item.id,inspection);operations(currentOperations);}
  }
  else if(m.type==='a2a-task-resubscription'){
    const item=currentOperations.find(operation=>operation.id===m.id),subscription=m.subscription;if(item?.tool==='a2a_delegate'&&['succeeded','uncertain'].includes(item.state)&&subscription&&subscription.operation_id===item.id&&typeof subscription.agent_id==='string'&&typeof subscription.task_id==='string'&&typeof subscription.subscription_id==='string'&&subscription.subscription_id&&subscription.subscription_state==='closed'&&Array.isArray(subscription.events)&&subscription.events.length<=64&&JSON.stringify(subscription.events).length<=524288){a2aTaskResubscriptions.set(item.id,subscription);operations(currentOperations);}
  }
  else if(m.type==='a2a-task-cancellation'){
    const item=currentOperations.find(operation=>operation.id===m.id),cancellation=m.cancellation;if(item?.tool==='a2a_delegate'&&item.state==='succeeded'&&cancellation&&cancellation.operation_id===item.id&&typeof cancellation.agent_id==='string'&&typeof cancellation.task_id==='string'&&cancellation.cancel_state==='acknowledged'&&cancellation.task&&typeof cancellation.task==='object'&&!Array.isArray(cancellation.task)&&cancellation.task.id===cancellation.task_id&&Number.isSafeInteger(cancellation.requested_unix_ms)&&cancellation.requested_unix_ms>0&&cancellation.requested_unix_ms<=8640000000000000){a2aTaskCancellations.set(item.id,cancellation);operations(currentOperations);}
  }
  else if(m.type==='a2a-task-follow-up'){
    const item=currentOperations.find(operation=>operation.id===m.id),followUp=m.followUp;if(item?.tool==='a2a_delegate'&&item.state==='succeeded'&&followUp?.operation_id===item.id&&Number.isSafeInteger(followUp.sequence)&&followUp.follow_up_state==='acknowledged'){byId('status').textContent='Remote agent acknowledged your follow-up · '+followUp.task_id;}
  }
  else if(m.type==='cancel-error')stopUnconfirmed(m.run_id);
  else if(m.type==='approval-pending'){
    const row=operationRows.get(m.id);
    if(row?.deciding&&row.checkTicket&&row.checkTicket===m.ticket&&row.runId===m.run_id){
      // Rebuild from the reviewed proposal so expiry and malformed-preview
      // safeguards still apply. Never replay a decision on receipt loss.
      row.signature=undefined;
      operations(currentOperations);
      byId('status').textContent='Still awaiting approval. Review the action before deciding.';
    }
  }
  else if(m.type==='status')showRunStatus(m.text);
  else if(m.type==='error'){
    if(m.action?.type==='select-run')blockerReview=undefined;
    byId('status').textContent=m.text;
    if(m.action)releaseFailedAction(m.action,m.text);
  }
  // Keep review position stable while backend-owned effects await a decision.
  // The notice navigates to the proposal; it never sends an approval itself.
  syncOperationActivity();
  if(follow&&!m.preserveOlder&&!refreshPendingApprovals())scroll.scrollTop=scroll.scrollHeight;
});api.postMessage({type:'ready'});

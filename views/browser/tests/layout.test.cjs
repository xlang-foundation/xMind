'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('../../../extensions/vscode/node_modules/jsdom');
const {browserHtml}=require('../page.cjs');
test('workspace disclosures open independently and keep same-ID sessions scoped to their own workspace',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document,calls=[];
 try{
  const picker=doc.getElementById('workspace-picker'),source=doc.getElementById('sessions');for(const id of ['a','b']){const option=doc.createElement('option');option.value=id;option.textContent=id;picker.append(option);}picker.value='a';
  const option=doc.createElement('option');option.value='same';option.textContent='Only A';option.dataset.sessionId='same';source.append(option);win.xMindView={postMessage:message=>calls.push(JSON.parse(JSON.stringify(message)))};
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));doc.querySelector('[aria-label="Toggle sessions in b"]').click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(picker.value,'a','Expanding another workspace must not switch the active chat');assert.deepEqual(calls.at(-1),{type:'workspace-session-list',workspace_id:'b'});
  win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data:{type:'workspace-session-catalogue',workspace_id:'b',sessions:[{id:'same',title:'Only B',active:false,archived:false}]}}));
  const groups=doc.querySelectorAll('.workspace-group');assert.equal(groups[0].querySelector('.conversation-link').textContent,'Only A');assert.equal(groups[1].querySelector('.conversation-link').textContent,'Only B');assert.equal(doc.querySelectorAll('.workspace-disclosure[aria-expanded="true"]').length,2);assert.equal(doc.querySelectorAll('.conversation-link[aria-current="page"]').length,1);
  groups[1].querySelector('.conversation-link').click();assert.deepEqual(calls.at(-1),{type:'workspace-session-select',workspace_id:'b',id:'same'});doc.querySelector('[aria-label="Toggle sessions in a"]').click();assert.equal(doc.querySelectorAll('.workspace-sessions').length,1);assert.equal(doc.querySelector('.conversation-link').textContent,'Only B');
 }finally{win.close();}
});
test('switching workspace cannot copy the old global session select into the new workspace catalogue',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  const picker=doc.getElementById('workspace-picker'),source=doc.getElementById('sessions');for(const id of ['a','b']){const option=doc.createElement('option');option.value=id;option.textContent=id;picker.append(option);}const old=doc.createElement('option');old.value='old';old.textContent='A history';old.dataset.sessionId='old';source.append(old);win.xMindView={postMessage(){}};win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  doc.querySelector('[aria-label="Toggle sessions in b"]').click();picker.value='b';doc.getElementById('workspace-control').dataset.switching='true';picker.dispatchEvent(new win.Event('change'));await new Promise(resolve=>setImmediate(resolve));
  assert.equal(doc.getElementById('current-workspace').textContent,'Switching workspace…');
  const b=()=>[...doc.querySelectorAll('.workspace-group')].find(group=>group.querySelector('.workspace-name').textContent==='b');assert.equal(b().querySelector('.conversation-link'),null);
  const fresh=doc.createElement('option');fresh.value='new';fresh.textContent='B history';fresh.dataset.sessionId='new';source.replaceChildren(fresh);win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data:{type:'sessions',workspace_id:'b'}}));doc.getElementById('workspace-control').dataset.switching='false';await new Promise(resolve=>setImmediate(resolve));
  assert.equal(b().querySelector('.conversation-link').textContent,'B history');assert.equal(doc.querySelector('.workspace-group .conversation-link').textContent,'A history');
 }finally{win.close();}
});
test('Settings category tabs navigate without submitting or clearing the model draft',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const dialog=doc.getElementById('provider-settings');
  dialog.open=true;
  const list=dialog.querySelector('[role="tablist"][aria-orientation="vertical"]');
  assert.ok(list,'Settings has a vertical category list');
  const tabs=[...list.querySelectorAll('[role="tab"]')];
  assert.deepEqual(tabs.map(tab=>tab.textContent.trim()),['Models','Connections','MCP','Storage','About']);
  const panels=tabs.map(tab=>doc.getElementById(tab.getAttribute('aria-controls')));
  ['provider-form','connection-settings','mcp-settings','storage-settings','settings-info'].forEach((id,index)=>{
   const panel=panels[index];
   assert.ok(dialog.contains(panel)&&panel.matches('[role="tabpanel"]')&&panel.contains(doc.getElementById(id)),id);
  });
  const selected=index=>tabs.forEach((tab,i)=>{
   assert.equal(tab.getAttribute('aria-selected'),String(i===index));
   assert.equal(tab.tabIndex,i===index?0:-1);
   assert.equal(panels[i].hidden,i!==index);
  });
  selected(0);
  let submissions=0;
  dialog.addEventListener('submit',event=>{event.preventDefault();submissions++;});
  doc.getElementById('provider-key').value='unsaved-example';
  tabs[1].click();selected(1);
  tabs[1].focus();
  for(const [key,index] of [['ArrowDown',2],['ArrowUp',1],['End',4],['ArrowUp',3],['Home',0]]){
   doc.activeElement.dispatchEvent(new win.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
   assert.equal(doc.activeElement,tabs[index],key);selected(index);
  }
  assert.equal(doc.getElementById('provider-key').value,'unsaved-example');
  assert.equal(submissions,0);
  assert.equal(dialog.open,true);
 }finally{win.close();}
});

test('Models lets the user add a profile and save only a chosen fetched model',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  const calls=[],byId=id=>doc.getElementById(id),dialog=byId('provider-settings');
  win.xMindView={postMessage:message=>calls.push(JSON.parse(JSON.stringify(message)))};
  byId('profile-controls').hidden=false;
  byId('provider-profile').prepend(new win.Option('Saved','saved',true,true));
  byId('provider-profile').value='saved';
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  dialog.open=true;dialog.close=()=>{dialog.open=false;};
  let changes=0;
  byId('provider-profile').addEventListener('change',()=>changes++);
  byId('provider-add').click();
  assert.equal(byId('provider-profile').value,'');assert.equal(changes,1);
  const model=byId('model'),pick=byId('settings-model'),save=byId('settings-apply');
  model.replaceChildren(new win.Option('Choose a model','',true,true),new win.Option('First','one'),new win.Option('Second','two'));
  model.options[0].disabled=true;
  const fetched=()=>dialog.dispatchEvent(new win.Event('models-fetched',{cancelable:true}));
  assert.equal(fetched(),false);assert.ok(dialog.open);assert.ok(save.disabled);
  assert.equal(pick.options.length,3);assert.equal(calls.length,0);
  pick.value='two';pick.dispatchEvent(new win.Event('change'));save.click();save.click();
  assert.deepEqual(calls,[{type:'model',id:'two',settingsTicket:1}]);
  const ack=(settingsTicket,saved)=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data:{type:'settings-model-result',settingsTicket,saved}}));
  ack(9,true);assert.ok(dialog.open);
  ack(1,false);assert.ok(dialog.open);assert.match(byId('settings-status').textContent,/fetch models again/i);
  model.value='two';fetched();assert.ok(!save.disabled,'same model with a replacement key can be saved');
  byId('provider-name').dispatchEvent(new win.Event('change'));
  assert.ok(pick.parentElement.hidden);
  fetched();save.click();ack(2,true);assert.ok(!dialog.open);
 }finally{win.close();}
});

test('a busy profile save keeps the chosen preview available without changing the main picker',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  const byId=id=>doc.getElementById(id),calls=[],dialog=byId('provider-settings'),main=byId('model');
  win.xMindView={postMessage:message=>calls.push(message)};
  main.replaceChildren(new win.Option('Main','current',true,true));
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  dialog.open=true;dialog.close=()=>{dialog.open=false;};
  const pick=byId('settings-model'),save=byId('settings-apply');
  dialog.dispatchEvent(new win.CustomEvent('models-fetched',{cancelable:true,detail:{ids:['other','chosen'],model:'other'}}));
  assert.equal(pick.value,'other');pick.value='chosen';pick.dispatchEvent(new win.Event('change'));save.click();
  const reply=(settingsTicket,saved,reason)=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data:{type:'settings-model-result',settingsTicket,saved,reason}}));
  reply(1,false,'busy');
  assert.match(byId('settings-status').textContent,/wait for it to finish/i);
  assert.equal(main.value,'current');assert.equal(pick.value,'chosen');
  assert.ok(dialog.open&&!save.disabled&&!pick.disabled);assert.equal(calls.length,1);
  save.click();assert.equal(calls[1].id,'chosen');reply(2,true);assert.ok(!dialog.open);
 }finally{win.close();}
});

test('bounded composer menus forward selection, preserve it on Escape, and follow native metadata',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only'}),doc=dom.window.document,model=doc.getElementById('model'),changes=[];
 try{
  model.replaceChildren();for(const id of ['saved-model','a-very-long-model-name-that-must-not-stretch-the-menu']){const option=doc.createElement('option');option.value=id;option.textContent=id;model.append(option);}model.value='saved-model';model.disabled=false;model.addEventListener('change',()=>changes.push(model.value));
  dom.window.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const trigger=doc.getElementById('model-trigger'),popup=doc.getElementById('model-options');assert.equal(trigger.textContent,'saved-model');trigger.click();assert.equal(popup.hidden,false);assert.equal(popup.style.width,'260px');
  trigger.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));assert.equal(doc.activeElement.dataset.value,'saved-model');popup.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(popup.hidden,true);assert.deepEqual(changes,[]);assert.equal(doc.activeElement,trigger);
  trigger.click();popup.querySelectorAll('button')[1].click();assert.deepEqual(changes,['a-very-long-model-name-that-must-not-stretch-the-menu']);assert.equal(popup.hidden,true);assert.equal(trigger.textContent,model.value);
  const same=doc.getElementById('model-trigger');model.disabled=true;await new Promise(resolve=>setImmediate(resolve));assert.equal(same.disabled,true);assert.equal(doc.getElementById('model-trigger'),same,'Native acknowledgements must not replace the control under the pointer');
 }finally{dom.window.close();}
});
test('unchanged background control updates retain rows and inline hover toolbars',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only'}),doc=dom.window.document;
 try{
  const workspace=doc.createElement('option');workspace.value='workspace';workspace.textContent='Workspace';doc.getElementById('workspace-picker').append(workspace);const session=doc.createElement('option');session.value='saved';session.textContent='Saved';session.dataset.sessionId='saved';doc.getElementById('sessions').append(session);doc.getElementById('workspace-config-open').disabled=false;doc.getElementById('rename').hidden=false;
  dom.window.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));const row=doc.querySelector('.session-row'),toolbar=row.querySelector('.session-toolbar');assert.equal(toolbar.querySelectorAll('button').length,3);assert.equal(doc.getElementById('session-item-menu'),null);
  doc.getElementById('rename').disabled=doc.getElementById('rename').disabled;doc.getElementById('workspace-config-open').disabled=false;await new Promise(resolve=>setImmediate(resolve));assert.equal(doc.querySelector('.session-row'),row);assert.equal(doc.querySelector('.session-toolbar'),toolbar,'Background acknowledgements must not replace the toolbar under the pointer');
  const other=doc.createElement('option');other.value='other';other.textContent='Other';doc.getElementById('workspace-picker').append(other);let workspaceChanges=0;doc.getElementById('workspace-picker').addEventListener('change',()=>workspaceChanges++);
  doc.getElementById('workspace-control').dataset.switching='true';await new Promise(resolve=>setImmediate(resolve));assert.equal(doc.getElementById('current-workspace').disabled,true);assert.equal(doc.querySelector('.conversation-link'),null,'Do not expose stale sessions while the new workspace loads');assert.equal(doc.querySelector('.workspace-sessions').textContent,'Loading sessions…');assert.equal(doc.getElementById('workspace-navigation').getAttribute('aria-busy'),'true');assert.equal(doc.querySelector('[data-workspace-id="other"]').disabled,true);
  const toggle=()=>doc.querySelector('[data-workspace-id="workspace"]').parentElement.querySelector('.workspace-disclosure');assert.equal(toggle().disabled,false);toggle().click();assert.equal(toggle().getAttribute('aria-expanded'),'false');assert.equal(doc.querySelector('.workspace-sessions'),null);toggle().click();assert.equal(toggle().getAttribute('aria-expanded'),'true');assert.equal(doc.querySelector('.workspace-sessions').textContent,'Loading sessions…');toggle().click();assert.equal(workspaceChanges,0,'Disclosure must not send another workspace selection');
  doc.getElementById('workspace-control').dataset.switching='false';await new Promise(resolve=>setImmediate(resolve));assert.equal(doc.getElementById('current-workspace').disabled,false);assert.equal(toggle().getAttribute('aria-expanded'),'false','Completion preserves disclosure chosen during loading');toggle().click();assert.equal(doc.querySelector('.conversation-link').disabled,false);assert.equal(doc.querySelector('.conversation-link').textContent,'Saved');assert.equal(doc.querySelector('[data-workspace-id="other"]').disabled,false);assert.equal(workspaceChanges,0);
 }finally{dom.window.close();}
});
test('inline session toolbar targets inactive rows and offers archive and restore directly',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/'}),win=dom.window,doc=win.document,calls=[];
 win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};win.HTMLDialogElement.prototype.close=function(){this.open=false;};win.xMindView={postMessage:message=>calls.push(JSON.parse(JSON.stringify(message)))};
 try{
  const workspace=doc.createElement('option');workspace.value='workspace';workspace.textContent='Workspace';doc.getElementById('workspace-picker').append(workspace);
  const source=doc.getElementById('sessions');for(const [id,title]of [['current','Open chat'],['other','Other chat']]){const option=doc.createElement('option');option.value=id;option.textContent=title;option.dataset.sessionId=id;option.dataset.sessionTitle=title;source.append(option);}source.value='current';source.dataset.archiveAvailable='true';source.dataset.archivedSessionIds='[]';doc.getElementById('rename').hidden=false;doc.getElementById('workspace-config-open').disabled=false;
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const item=name=>doc.querySelector('[data-session-action-id="other"][data-action="'+name.toLowerCase()+'"]'),reply=action=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data:{type:'sidebar-session-result',id:'other',action,success:true}}));
  assert.equal(doc.querySelectorAll('.session-toolbar').length,2);assert.equal(doc.querySelector('[role=menu]'),null);item('Rename').click();doc.getElementById('session-action-name').value='Renamed chat';doc.querySelector('#session-action-dialog form').dispatchEvent(new win.Event('submit',{cancelable:true}));assert.deepEqual(calls.at(-1),{type:'sidebar-session-action',id:'other',action:'rename',title:'Renamed chat',expected_title:'Other chat'});assert.equal(source.value,'current');reply('rename');
  item('Archive').click();assert.equal(calls.at(-1).action,'archive');source.dataset.archivedSessionIds='["other"]';reply('archive');await new Promise(resolve=>setImmediate(resolve));assert.equal(doc.querySelectorAll('.conversation-link').length,1);assert.equal(source.value,'current');
  doc.querySelector('.archived-sessions-toggle').click();assert.equal(doc.querySelector('.conversation-link').textContent,'Other chat');assert.ok(item('Restore'));item('Restore').click();assert.equal(calls.at(-1).action,'restore');source.dataset.archivedSessionIds='[]';reply('restore');await new Promise(resolve=>setImmediate(resolve));doc.querySelector('.archived-sessions-toggle').click();
  item('Delete').click();assert.equal(doc.getElementById('session-action-dialog').open,true);assert.equal(calls.at(-1).action,'restore','Delete must wait for confirmation');doc.querySelector('#session-action-dialog form').dispatchEvent(new win.Event('submit',{cancelable:true}));assert.equal(calls.at(-1).id,'other');assert.equal(calls.at(-1).action,'delete');assert.equal(source.value,'current');
 }finally{win.close();}
});
test('concurrent CLI sessions show distinct identifiers without changing saved titles',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/'}),win=dom.window,doc=win.document;
 try{
  win.xMindView={postMessage(){}};
  doc.getElementById('workspace-picker').append(new win.Option('Workspace','workspace'));
  const source=doc.getElementById('sessions');
  for(const id of ['12345678aa','12345678bb','abcdef0123']){
   const option=new win.Option('● Running · CLI session',id);
   option.dataset.sessionId=id;option.dataset.sessionTitle='CLI session';source.append(option);
  }
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const buttons=[...doc.querySelectorAll('.conversation-link')];
  assert.deepEqual(buttons.map(b=>b.textContent),['12345678aa','12345678bb','abcdef01'].map(id=>'● Running · CLI session · '+id));
  assert.equal(buttons[2].title,'CLI session · abcdef0123');
  buttons[1].click();
  assert.equal(source.value,'12345678bb');
  assert.equal(source.selectedOptions[0].dataset.sessionTitle,'CLI session');
 }finally{win.close();}
});
test('header context follows native names and reuses workspace and session rename controls',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only'}),doc=dom.window.document;
 try{
  const workspace=doc.createElement('option');workspace.value='workspace';workspace.textContent='Display name · 2 folders · D:/first';workspace.dataset.workspaceName='Display name';doc.getElementById('workspace-picker').append(workspace);
  const session=doc.createElement('option');session.value='session';session.dataset.sessionId='session';session.dataset.sessionTitle='First title';session.textContent='First title · Running';doc.getElementById('sessions').append(session);
  let renamed=0;const rename=doc.getElementById('rename');rename.hidden=false;rename.disabled=false;rename.onclick=()=>renamed++;
  dom.window.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  assert.equal(doc.getElementById('current-workspace').textContent,'Display name');assert.equal(doc.querySelector('.header-session-label').textContent,'First title');
  doc.getElementById('current-session').click();assert.equal(renamed,1);
  workspace.dataset.workspaceName='Renamed workspace';session.dataset.sessionTitle='A much longer manually chosen session title';await new Promise(resolve=>setImmediate(resolve));
  assert.equal(doc.getElementById('current-workspace').textContent,'Renamed workspace');assert.equal(doc.getElementById('current-session').title,'A much longer manually chosen session title');
  rename.disabled=true;await new Promise(resolve=>setImmediate(resolve));assert.equal(doc.getElementById('current-session').disabled,true);
 }finally{dom.window.close();}
});
test('browser layout keeps workspace conversations on the left and offers hideable Files and Activity tabs',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only'}),doc=dom.window.document;
 try{
  const picker=doc.getElementById('workspace-picker'),sessions=doc.getElementById('sessions');picker.disabled=false;
  for(const [id,title] of [['a','C++'],['b','Vue']]){const option=doc.createElement('option');option.value=id;option.textContent=title;picker.append(option);}picker.value='a';
  const option=doc.createElement('option');option.value='saved';option.textContent='Saved conversation';option.dataset.sessionId='saved';sessions.append(option);sessions.selectedIndex=-1;
  doc.getElementById('add-workspace').disabled=false;doc.getElementById('workspace-config-open').disabled=false;
  let folderIntent=0,sessionIntent=0;doc.getElementById('workspace-config-open').onclick=()=>folderIntent++;sessions.onchange=()=>sessionIntent++;
  dom.window.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  assert.equal(doc.querySelector('.browser-layout').firstElementChild.className,'workspace-navigation');assert.equal(doc.getElementById('inspector-files').closest('#context-inspector')?.id,'context-inspector');assert.equal(doc.getElementById('agent-sidebar').previousElementSibling.id,'sidebar-divider');
  assert.equal(doc.querySelectorAll('.workspace-group').length,2);assert.equal(doc.querySelector('.workspace-row').children.length,2);assert.equal(doc.querySelector('.workspace-toolbar').querySelectorAll('button').length,2);assert.equal(doc.querySelector('.workspace-configure').querySelectorAll('svg').length,1);assert.equal(doc.querySelector('.workspace-group .conversation-link').textContent,'Saved conversation');doc.querySelector('.conversation-link').focus();doc.querySelector('.conversation-link').click();assert.equal(sessionIntent,1);assert.equal(doc.activeElement.className,'conversation-link selected');
  doc.querySelector('[aria-label="Configure C++ folders"]').click();assert.equal(folderIntent,1);
  assert.equal(doc.getElementById('current-workspace').textContent,'C++');doc.getElementById('current-workspace').click();assert.equal(folderIntent,2);
  assert.equal(doc.querySelector('.header-context').previousElementSibling.tagName,'STRONG');
  doc.querySelector('[aria-label="Hide details"]').click();assert.equal(doc.getElementById('context-inspector').hidden,true);doc.getElementById('details-toggle').click();assert.equal(doc.getElementById('context-inspector').hidden,false);
  doc.getElementById('details-activity').click();assert.equal(doc.getElementById('inspector-files').hidden,true);assert.equal(doc.getElementById('inspector-activity').hidden,false);assert.equal(doc.getElementById('run-activity').open,true);
  doc.getElementById('details-files').click();assert.equal(doc.getElementById('inspector-files').hidden,false);
 }finally{dom.window.close();}
});

test('failure review stays visible on narrow screens while approvals open Activity',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'});
 const win=dom.window,doc=win.document,el=id=>doc.getElementById(id);
 try{
  const overlay=new win.EventTarget();
  overlay.matches=true;
  win.matchMedia=query=>query==='(max-width:850px)'?overlay:undefined;
  win.xMindView={postMessage(){}};
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const hidden=value=>{
   assert.equal(el('context-inspector').hidden,value);
   assert.equal(el('details-divider').hidden,value);
   assert.equal(el('details-toggle').getAttribute('aria-expanded'),String(!value));
  };
  hidden(true);
  el('failure-review').click();hidden(true);
  el('approval-review').click();hidden(false);
  assert.equal(el('inspector-activity').hidden,false);
  el('failure-review').click();hidden(true);
  overlay.matches=false;
  el('failure-review').click();hidden(false);
  el('details-activity').focus();
  overlay.matches=true;
  overlay.dispatchEvent(Object.assign(new win.Event('change'),{matches:true}));
  hidden(true);
  assert.equal(doc.activeElement,el('details-toggle'));
  el('details-toggle').click();hidden(false);
 }finally{win.close();}
});
test('inspector separates Changes, opens file previews with Back, and remembers the chosen tab',async()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.localStorage.setItem('xmind.browser.details.tab','changes');win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  assert.equal(doc.querySelector('[role=tab][aria-selected=true]').id,'details-changes');assert.ok(doc.querySelector('#inspector-changes #workspace-vcs-diff'));assert.equal(doc.querySelector('#inspector-files .file-tree-heading'),null);
  doc.getElementById('details-files').click();assert.equal(win.localStorage.getItem('xmind.browser.details.tab'),'files');win.dispatchEvent(new win.Event('workspace-file-preview'));assert.equal(doc.getElementById('workspace-canvas').dataset.preview,'true');doc.querySelector('[aria-label="Back to files"]').click();assert.equal(doc.getElementById('workspace-canvas').dataset.preview,'false');
  doc.getElementById('details-changes').click();let requests=0;const source=doc.getElementById('workspace-terminal-toggle');source.onclick=()=>requests++;source.disabled=false;await new Promise(resolve=>setImmediate(resolve));doc.getElementById('global-terminal-toggle').click();assert.equal(requests,1);assert.equal(doc.getElementById('inspector-changes').hidden,false);assert.equal(doc.getElementById('browser-terminal-panel').parentElement.id,'context-inspector');
  doc.getElementById('details-changes').dispatchEvent(new win.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(doc.activeElement.id,'details-activity');
 }finally{win.close();}
});

test('Activity stays in loading state across history until the inspected run is known',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const now=doc.getElementById('activity-now');
  for(const type of ['reset-run','history']){
   send({type,loadingRun:true});
   assert.equal(now.textContent,'Loading run…');
   assert.equal(doc.querySelector('.live-activity .inspector-empty').hidden,true);
  }
  send({type:'run-load-failed'});
  assert.equal(now.textContent,'Could not load run');
  send({type:'reset-run',loadingRun:true});
  send({type:'runs',selected:'current',runs:[{id:'current',state:'running'}]});
  send({type:'run-load-failed'});
  assert.equal(now.textContent,'Working…');
  send({type:'history'});
  assert.equal(now.textContent,'Ready');
 }finally{win.close();}
});

test('live Activity follows native tool receipts without changing tabs, reexecuting, or expanding verbose details',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});send({type:'event',event:{run_id:'root',seq:1,kind:'tool.started',data:{activity_id:'read',name:'read_file',arguments:{path:'src/main.cpp'}}}});
  const row=doc.querySelector('.activity-item');assert.equal(doc.getElementById('activity-now').textContent,'Working…');assert.equal(row.dataset.state,'running');assert.equal(row.open,false);assert.equal(doc.getElementById('inspector-files').hidden,false);assert.equal(doc.getElementById('details-activity').dataset.live,'true');
  const done={type:'event',event:{run_id:'root',seq:2,kind:'tool.completed',data:{activity_id:'read',name:'read_file',data:{content:'synthetic file fixture'}}}};send(done);send(done);assert.equal(doc.querySelectorAll('.activity-item').length,1);assert.equal(row.dataset.state,'completed');assert.equal(doc.getElementById('activity-finished').open,false);assert.match(row.textContent,/src\/main.cpp/);
  send({type:'event',event:{run_id:'root',seq:3,kind:'run.completed',data:{}}});assert.equal(doc.getElementById('activity-now').textContent,'Completed');assert.equal(doc.getElementById('details-activity').dataset.live,'false');
  send({type:'history',history:[]});assert.equal(doc.querySelectorAll('.activity-item').length,0);
 }finally{win.close();}
});

test('Activity shows directory ranges and distinguishes paging from the scan limit',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  for(const [id,stats] of [['first',{offset:1,entry_count:64,next_offset:65,truncated:true}],
      ['last',{offset:65,entry_count:1,truncated:false}],['limit',{offset:961,entry_count:40,scan_limit:true,truncated:true}],
      ['bad',{offset:65,entry_count:64,next_offset:1,truncated:true}],['old',{}]]){
    const data={activity_id:id,name:'list_files',arguments:{path:'.'}};
    send({type:'event',event:{run_id:'root',kind:'tool.started',data}});
    send({type:'event',event:{run_id:'root',kind:'tool.completed',data:{...data,data:{...stats,entries:['PRIVATE']}}}});
  }
  const rows=[...doc.querySelectorAll('.activity-item')].map(e=>e.textContent);
  assert.match(rows[0],/Entries 1–64 · More available/);
  assert.match(rows[1],/Entry 65 · End of listing/);
  assert.match(rows[2],/Entries 961–1000 · Scan limit reached/);
  assert.doesNotMatch(rows.slice(3).join(' '),/Entries|More available|End of listing/);
  assert.doesNotMatch(rows.join(' '),/PRIVATE/);
 }finally{win.close();}
});

test('Activity shows bounded search coverage without copying queries or source lines',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  for(const [id,stats] of [['root',{matches:1,scanned_files:2,skipped_entries:1,ignored_entries:3,truncated:true,
                                    limits:['matches','private-detail','matches','time','__proto__']}],
                           ['legacy',{matches:2,scanned_files:4,truncated:true}],
                           ['sub',{matches:0,scanned_files:1,truncated:false}],
                           ['bad',{matches:'private',scanned_files:1,truncated:false}]]){
   const data={activity_id:id,name:'search_files',arguments:{path:id==='root'?'.':'src',query:'private-query'}};
   send({type:'event',event:{run_id:'root',kind:'tool.started',data}});
   send({type:'event',event:{run_id:'root',kind:'tool.completed',data:{...data,data:{...stats,text:'private-source'}}}});
  }
  const rows=[...doc.querySelectorAll('.activity-item')].map(e=>e.textContent);
  assert.equal(rows.length,4);
  assert.match(rows[0],/Workspace.*1 match · 2 files · 3 ignored · 1 skipped · Partial results \(match limit, time limit\)/);
  assert.doesNotMatch(rows[0],/private-detail|__proto__/);
  assert.match(doc.querySelector(".activity-item summary").getAttribute("aria-label"),/Partial results \(match limit, time limit\)/);
  assert.match(rows[1],/2 matches · 4 files · Partial results/);
  assert.match(rows[2],/0 matches · 1 file/);assert.doesNotMatch(rows[2],/Partial results/);
  assert.doesNotMatch(rows.join(' '),/private/);
 }finally{win.close();}
});

test('Activity scopes child calls, preserves interrupted outcomes, and bounds finished rows',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data})),event=(run_id,seq,kind,data={})=>send({type:run_id==='root'?'event':'owned-event',child_id:run_id==='root'?undefined:run_id,event:{run_id,seq,kind,data}});
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});for(const id of ['child-a','child-b'])event(id,1,'tool.started',{call_id:'same',name:'read_file',arguments:{path:id}});event('child-a',2,'tool.completed',{call_id:'same',name:'read_file',data:'fixture'});event('root',1,'run.completed');assert.equal(doc.querySelectorAll('.activity-item[data-state=running]').length,1);event('child-b',2,'run.failed');assert.equal(doc.querySelectorAll('.activity-item[data-state=interrupted]').length,1);
  send({type:'reset-run'});for(let i=0;i<105;i++){event('root',i*2+10,'tool.started',{call_id:String(i),name:'read_file',arguments:{path:'fixture-'+i}});event('root',i*2+11,'tool.completed',{call_id:String(i),name:'read_file',data:'fixture'});}assert.equal(doc.querySelectorAll('.activity-item').length,100);assert.match(doc.getElementById('activity-finished').textContent,/Finished · 100/);
  send({type:'runs',selected:'different',runs:[{id:'different',state:'completed'}]});assert.equal(doc.querySelectorAll('.activity-item').length,0);
 }finally{win.close();}
});

test('local program lookup distinguishes discovery from execution',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  let seq=0;
  for(const found of [true,false,'PRIVATE']){
   const base={name:'find_program',activity_id:String(seq),arguments:{executable:'clang++'}};
   for(const kind of ['tool.started','tool.completed'])
    send({type:'event',event:{run_id:'root',seq:++seq,kind,data:{...base,data:{found,stdout:'PRIVATE',exit_code:0}}}});
   const row=doc.querySelector('#activity-finished .activity-item:last-child');
   assert.match(row.textContent,/clang\+\+/);
   assert.doesNotMatch(row.textContent,/PRIVATE|Exit 0|Running/);
   assert.equal(row.textContent.includes('Found locally · Not run'),found===true);
   assert.equal(row.textContent.includes('Not found in command search'),found===false);
  }
 }finally{win.close();}
});
test('file read receipts distinguish a partial page from EOF and never display source bytes',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  const page={offset:31,lines_read:90,has_more:true,content_sha256:'a'.repeat(64),content:'PRIVATE'};
  let seq=0;
  const read=(data,kind='tool.completed')=>{
   const base={name:'read_file',activity_id:String(seq),arguments:{path:'src/app.ts',offset:2,limit:200}};
   for(const type of ['tool.started',kind])send({type:'event',event:{run_id:'root',seq:++seq,kind:type,data:{...base,data}}});
   return doc.querySelector('#activity-finished .activity-item:last-child');
  };
  const first=read(page);
  assert.match(first.querySelector('summary').textContent,/Lines 31–120 · More available/);
  assert.match(first.querySelector('summary').getAttribute('aria-label'),/Lines 31–120/);
  assert.match(first.textContent,/a{64}/);
  assert.match(read({...page,lines_read:1,has_more:false}).textContent,/Line 31 · End of file/);
  assert.match(read({...page,lines_read:0,has_more:false}).textContent,/No lines · End of file/);
  for(const bad of [{},{...page,offset:0},{...page,lines_read:201},{...page,lines_read:0},
                    {...page,offset:Number.MAX_SAFE_INTEGER},{...page,has_more:'PRIVATE'}])
   assert.doesNotMatch(read(bad).textContent,/Line|More available|End of file|a{64}/);
  assert.doesNotMatch(read(page,'tool.failed').textContent,/Lines|a{64}/);
  read({...page,content_sha256:'PRIVATE'});
  assert.doesNotMatch(doc.getElementById('activity-finished').textContent,/PRIVATE/);
 }finally{win.close();}
});

test('compact rows show concurrent files and commands with details closed',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  for(const [index,name,args] of [[1,'read_file',{path:'src/main.cpp'}],[2,'edit_file',{path:'src/app.vue'}],[3,'create_file',{path:'test/new.js'}],[4,'run_process',{profile:'powershell',arguments:['node check.js']}]] )send({type:'event',event:{run_id:'root',seq:index,kind:'tool.started',data:{call_id:String(index),name,arguments:args}}});
  const rows=[...doc.querySelectorAll('#activity-running .activity-item')];assert.equal(rows.length,4);assert.deepEqual(rows.map(row=>row.querySelector('strong').textContent),['main.cpp','app.vue','new.js','powershell']);assert.deepEqual(rows.map(row=>row.querySelector('.activity-tool-state').textContent),['Reading','Editing','Creating','Running']);assert.ok(rows.every(row=>!row.open&&row.dataset.phase==='working'));assert.equal(doc.querySelector('#current-work'),null);assert.equal(doc.getElementById('activity-now').textContent,'Working · 4');assert.equal(doc.getElementById('inspector-files').hidden,false);
  rows[1].querySelector('summary').click();assert.equal(rows[1].open,true);assert.equal(rows[0].open,false);assert.match(rows[1].querySelector('summary').title,/src\/app.vue/);
 }finally{win.close();}
});

test('compact rows pause native edit aliases for approval and preserve failed outcomes',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data})),tool=(seq,kind,data)=>send({type:'event',event:{run_id:'root',seq,kind,data}});
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});tool(1,'tool.started',{call_id:'edit',name:'edit_file',arguments:{path:'src/app.vue',folder_id:'folder'}});
  const row=doc.querySelector('.activity-item'),op={id:'prepared',run_id:'root',tool:'replace_file',state:'awaiting_approval',arguments_json:JSON.stringify({path:'src/app.vue',folder_id:'folder',before_content:'old',after_content:'new'})};send({type:'operations',operations:[op]});assert.equal(row.dataset.phase,'waiting');assert.equal(row.querySelector('.activity-tool-state').textContent,'Review');assert.match(row.querySelector('summary').getAttribute('aria-label'),/Waiting for approval/);assert.equal(row.open,false);
  send({type:'operations',operations:[{...op,state:'executing'}]});assert.equal(row.dataset.phase,'working');tool(2,'tool.completed',{call_id:'edit',name:'edit_file',data:{operation_id:'prepared'}});assert.equal(row.dataset.phase,'completed');assert.equal(row.querySelector('.activity-tool-state').textContent,'Edited');assert.equal(doc.getElementById('activity-finished').open,false);
  const replay={call_id:'again',name:'edit_file',arguments:{path:'src/app.vue'}};
  tool(3,'tool.started',replay);tool(4,'tool.completed',{...replay,data:{skipped:'duplicate_edit',message:'SECRET'}});
  const skipped=doc.querySelector('#activity-finished [data-state=skipped]');
  assert.equal(skipped.querySelector('.activity-tool-state').textContent,'Skipped');
  assert.match(skipped.querySelector('summary').textContent,/Already applied/);
  assert.doesNotMatch(skipped.textContent,/SECRET|Edited/);
  const invalid={call_id:'bad',name:'edit_file',arguments:{path:'app.cpp'}};
  tool(21,'tool.started',invalid);tool(22,'tool.failed',{...invalid,data:{failure_code:'invalid_arguments',message:'SECRET'}});
  const failed=doc.querySelector('#activity-finished [data-state=failed]');
  assert.match(failed.querySelector('summary').textContent,/Invalid edit arguments/);
  assert.doesNotMatch(failed.textContent,/SECRET/);
  const collision={...invalid,call_id:'collision',arguments:{path:'code.js'}};
  tool(25,'tool.started',collision);tool(26,'tool.failed',{...collision,data:{failure_code:'duplicate_binding',message:'SECRET'}});
  assert.match(doc.getElementById('activity-finished').textContent,/Duplicate local declaration/);
  for(const [seq,code,label] of [[27,'too_many_matches','More matches than requested'],[29,'too_few_matches','Fewer matches than requested']]){
    const edit={...invalid,call_id:code,arguments:{path:code+'.js'}};
    tool(seq,'tool.started',edit);tool(seq+1,'tool.failed',{...edit,data:{failure_code:code,message:'SECRET'}});
    assert.ok(doc.getElementById('activity-finished').textContent.includes(label+' · Edit not applied'));
    const summary=doc.querySelector('#activity-finished > summary');
    assert.ok(summary.textContent.includes((seq===27?'1 edit':'2 edits')+' not applied (unexpected number of matches)'));
    assert.equal(summary.getAttribute('aria-label'),summary.textContent);
  }
  const existing={call_id:'existing',name:'create_file',arguments:{path:'existing.test.mjs'}};
  tool(31,'tool.started',existing);tool(32,'tool.failed',{...existing,data:{failure_code:'target_exists',message:'SECRET'}});
  assert.match(doc.getElementById('activity-finished').textContent,/Path already exists · Nothing created/);
  const finishedSummary=doc.querySelector('#activity-finished > summary');
  assert.match(finishedSummary.textContent,/1 file creation blocked \(already exists\)/);
  const another={...existing,call_id:'another'};
  tool(33,'tool.started',another);tool(34,'tool.failed',{...another,data:{failure_code:'target_exists'}});
  assert.match(finishedSummary.textContent,/2 file creations blocked \(already exists\)/);
  assert.equal(finishedSummary.getAttribute('aria-label'),finishedSummary.textContent);
  const unknown={...invalid,call_id:'unknown',arguments:{path:'other.cpp'}};
  tool(23,'tool.started',unknown);tool(24,'tool.failed',{...unknown,data:{failure_code:'SECRET'}});
  assert.doesNotMatch(doc.getElementById('activity-finished').textContent,/SECRET/);
  tool(3,'tool.started',{call_id:'fail',name:'create_file',arguments:{path:'failed.md'}});tool(4,'tool.failed',{call_id:'fail',name:'create_file',data:{error:'Native failure fixture'}});assert.equal(doc.querySelector('#activity-finished [data-state=failed] .activity-tool-state').textContent,'Failed');send({type:'reset-run'});assert.equal(doc.querySelectorAll('.activity-item').length,0);
 }finally{win.close();}
});

test('desktop activity distinguishes permission status from inspecting a document',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  for(const [seq,action] of [[1,'status'],[2,'inspect']]){
   send({type:'event',event:{run_id:'root',seq,kind:'tool.started',data:{activity_id:'item'+seq,name:'desktop_use',
    arguments:{action,text:'PRIVATE',path:'PRIVATE',document:'PRIVATE'}}}});
  }
  const rows=doc.getElementById('activity-running');
  assert.match(rows.textContent,/Desktop access/);
  assert.match(rows.textContent,/Focused document/);
  assert.doesNotMatch(rows.textContent,/PRIVATE/);
 }finally{win.close();}
});

test('MCP activity never treats peer arguments as native targets or actions',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const alias='mcp_'+'b'.repeat(48);
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  let seq=0;
  for(const args of [{path:'private-path',action:'type'},{profile:'private-profile'},{url:'https://private-host.example/?private-query'},{executable:'private-executable'}]){
   const id='op'+seq,data={call_id:id,name:alias,operation_id:id,arguments_json:JSON.stringify(args)};
   send({type:'event',event:{run_id:'root',seq:++seq,kind:'tool.started',data}});
   const row=doc.querySelector('[data-phase="working"].activity-item');
   const check=()=>{
    assert.doesNotMatch(row.outerHTML,/private-/);
    assert.equal(JSON.parse(row.querySelector('pre:last-child').textContent).target,'');
    assert.doesNotMatch(row.querySelector('summary').textContent,/type/);
   };
   check();
   const op={id,run_id:'root',tool:'mcp_tool',state:'executing',arguments_json:JSON.stringify({alias,peer_tool:'lookup',server_config_id:'catalogue'})};
   send({type:'operations',operations:[op]});
   assert.equal(row.querySelector('strong').textContent,'lookup · catalogue');
   send({type:'event',event:{run_id:'root',seq:++seq,kind:'tool.completed',data}});
   check();
  }
 }finally{win.close();}
});

test('MCP activity rejects unsafe identities and unrelated bindings during history restore',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const alias='mcp_'+'c'.repeat(48);
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  const operations=[{alias,peer_name:'https://private-host.example/?private-query'},{alias,peer_tool:'read',server_config_id:'private-\u202espoof'},{alias:'mcp_'+'d'.repeat(48),peer_tool:'private-other'}]
    .map((args,i)=>({run_id:'root',id:'op'+i,tool:'mcp_tool',state:'succeeded',arguments_json:JSON.stringify(args)}));
  send({type:'operations',operations});
  operations.forEach(({id},i)=>send({type:'event',event:{run_id:'root',seq:i+1,kind:'tool.completed',data:{call_id:id,name:alias,operation_id:id}}}));
  const rows=[...doc.querySelectorAll('.activity-item')];
  assert.deepEqual(rows.map(row=>row.querySelector('strong').textContent),['MCP tool','read','MCP tool']);
  for(const row of rows)assert.doesNotMatch(row.outerHTML,/private-/);
 }finally{win.close();}
});

test('MCP rows resolve native opaque aliases and animate only while calling',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data})),alias='mcp_'+'a'.repeat(48);
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});send({type:'event',event:{run_id:'root',seq:1,kind:'tool.started',data:{call_id:'mcp-call',name:alias,arguments:{query:'example query'}}}});
  const row=doc.querySelector('.activity-item');assert.equal(row.querySelector('strong').textContent,'MCP tool');assert.equal(row.querySelector('.activity-tool-state').textContent,'Calling');assert.equal(row.dataset.phase,'working');
  const op={id:'external',run_id:'root',tool:'mcp_tool',state:'awaiting_approval',arguments_json:JSON.stringify({alias,server_config_id:'search-service',peer_tool:'web_search',arguments_json:'{"query":"example query"}'})};send({type:'operations',operations:[op]});assert.equal(row.querySelector('strong').textContent,'web_search · search-service');assert.equal(row.dataset.phase,'waiting');
  send({type:'operations',operations:[{...op,state:'executing'}]});assert.equal(row.dataset.phase,'working');send({type:'mcp-inputs',requests:[{run_id:'child',operation_id:'external'}]});
  assert.equal(row.dataset.phase,'working');
  send({type:'owned-event',child_id:'child',event:{run_id:'child',seq:1,kind:'run.cancelled'}});
  assert.equal(doc.getElementById('activity-now').textContent,'Working…');
  send({type:'mcp-inputs',requests:[{run_id:'root',operation_id:'external'}]});assert.equal(row.dataset.phase,'input');assert.equal(row.querySelector('.activity-tool-state').textContent,'Input');send({type:'mcp-inputs',requests:[]});assert.equal(row.dataset.phase,'working');
  send({type:'event',event:{run_id:'root',seq:2,kind:'tool.completed',data:{call_id:'mcp-call',name:alias,data:{content:[]}}}});send({type:'operations',operations:[{...op,state:'executed'}]});assert.equal(row.dataset.phase,'completed');assert.equal(row.querySelector('.activity-tool-state').textContent,'Called');assert.equal(row.querySelector('strong').textContent,'web_search · search-service');assert.equal(row.open,false);
 }finally{win.close();}
});

test('Metrics is keyboard accessible and cycles back to Files',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const key=(id,key)=>doc.getElementById('details-'+id).dispatchEvent(new win.KeyboardEvent('keydown',{key,bubbles:true}));
  key('files','End');assert.equal(doc.activeElement.id,'details-metrics');
  assert.equal(doc.getElementById('inspector-metrics').hidden,false);
  assert.equal(doc.getElementById('inspector-activity').hidden,true);
  key('metrics','ArrowRight');assert.equal(doc.activeElement.id,'details-files');
  key('files','ArrowLeft');assert.equal(doc.activeElement.id,'details-metrics');
 }finally{win.close();}
});

test('direct agent reports live targets without copying drafts or secrets into Activity',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  let tick,now=500;win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};win.clearInterval=()=>{tick=undefined;};
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const emit=(seq,kind,data={})=>send({type:'event',event:{run_id:'root',seq,kind,data}});
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  emit(1,'budget.model_call.started');emit(1,'budget.model_call.started');send({type:'status',text:'running'});
  assert.equal(doc.getElementById('activity-now').textContent,'Waiting for model…');
  emit(undefined,'model.text',{pending:true,text:''});
  assert.equal(doc.getElementById('activity-now').textContent,'Receiving model output…');
  emit(2,'model.text',{text:'SECRET'});
  now+=17000;tick();
  assert.match(doc.querySelector('.activity-time').textContent,/Request 1 · 1 chunk · No update for 17s/);
  const file={name:'edit_file',operation_id:'a',activity_id:'a',arguments:{path:'src/a.cpp',new_text:'SECRET'}};
  const cmd={name:'run_command',activity_id:'b',operation_id:'b',arguments:{executable:'ctest',arguments:['SECRET']}};
  emit(3,'tool.started',file);emit(4,'tool.started',cmd);
  const live=doc.querySelector('.live-activity');
  assert.equal(live.dataset.motion,'active');
  send({type:'cancelling',run_id:'root'});send({type:'status',text:'running'});
  assert.equal(live.dataset.motion,'off');
  assert.equal(doc.getElementById('activity-now').textContent,'Cancelling…');
  send({type:'cancel-error',run_id:'root'});
  assert.notEqual(doc.getElementById('activity-now').textContent,'Cancelling…');
  assert.equal(live.dataset.motion,'active');
  const current=doc.getElementById('activity-running'),history=doc.getElementById('activity-finished');
  assert.equal(current.children.length,2);assert.match(current.textContent,/src\/a.cpp/);
  assert.match(current.textContent,/Preparing/);assert.doesNotMatch(current.textContent,/Writing/);
  emit(5,'operation.executing',{operation_id:'a'});assert.match(current.textContent,/Writing/);
  emit(6,'tool.completed',{...cmd,data:{exit_code:1,elapsed_ms:109,stderr:'SECRET'}});
  emit(7,'tool.completed',{...file,data:{elapsed_ms:24}});
  emit(3,'tool.started',file);emit(8,'tool.started',file);emit(9,'run.completed');
  assert.equal(current.children.length,0);assert.equal(history.querySelectorAll('.activity-item').length,2);
  assert.match(history.textContent,/Failed/);assert.match(history.textContent,/24 ms/);
  assert.doesNotMatch(doc.querySelector('.live-activity').textContent,/SECRET/);assert.equal(tick,undefined);
 }finally{win.close();}
});

test('activity links a cancelled service receipt to its own row and preserves other failures',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  for(const id of ['first','second'])for(const kind of ['tool.started','tool.failed']){
   send({type:'event',event:{run_id:'root',kind,data:{activity_id:id,operation_id:id,name:'dev_server',arguments:{action:'start',port:5174}}}});
  }
  send({type:'operations',operations:[{id:'second',state:'succeeded',run_id:'root',tool:'run_process',
    result_json:JSON.stringify({operation_id:'second',termination:'cancelled',process_tree_retired:true})}]});
  send({type:'status',text:'cancelled'});
  const rows=doc.querySelectorAll('#activity-finished .activity-item');
  assert.match(rows[0].textContent,/Failed/);assert.match(rows[1].textContent,/Cancelled/);
  assert.doesNotMatch(rows[1].textContent,/Failed/);
 }finally{win.close();}
});

test('recovery notice explains a skipped action and stays scoped to the selected run',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=id=>send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const emit=(seq,kind,run_id='app_one',type='event')=>send({type,event:{seq,run_id,kind,data:{text:'PRIVATE'}}});
  const note=doc.querySelector('.activity-recovery');
  select('timeout');
  send({type:'event',event:{seq:1,run_id:'timeout',kind:'agent.model_timeout_retry',
    data:{source:'provider',phase:'response_body',text:'PRIVATE'}}});
  assert.match(note.textContent,/provider timed out before returning any model output/);
  assert.doesNotMatch(note.textContent,/PRIVATE|headers/);
  emit(2,'agent.model_timeout_retry','timeout');
  assert.match(note.textContent,/No response headers/);
  for(const [shape,reason] of [['missing_tool',/omitted the tool name/],['non_object',/JSON object/],
      ['syntax',/malformed JSON/],['trailing_content',/extra content/],['receipt',/unverified tool result/]]){
    const id='correction_'+shape;
    select(id);
    const event=(seq,kind,data)=>send({type:'event',event:{seq,run_id:id,kind,data:{...data,text:'PRIVATE'}}});
    event(1,'agent.invalid_proposal',{shape});
    event(2,'budget.model_call.finished',{});
    event(3,'agent.incomplete_action_retry',{action_error:'invalid_action'});
    assert.match(note.textContent,reason);
    assert.match(note.textContent,/correction/i);
    assert.doesNotMatch(note.textContent,/PRIVATE/);
    event(4,'budget.model_call.started',{});
    event(5,'agent.incomplete_action_retry',{action_error:'invalid_action'});
    assert.match(note.textContent,/invalid action format/);
  }
  for(const state of ['running','failed']){
    const id='sequence_'+state;
    send({type:'runs',selected:id,runs:[{id,state}]});
    const event=(seq,kind,data)=>send({type:'event',event:{seq,run_id:id,kind,data:{...data,text:'PRIVATE'}}});
    event(1,'agent.invalid_proposal',{shape:'edit_syntax'});
    event(2,'agent.incomplete_action_retry',{action_error:'invalid_edit'});
    assert.match(note.textContent,/correction was requested/);
    event(3,'run.failed',{reason:'provider_incomplete_action',action_error:'invalid_sequence'});
    assert.match(note.textContent,/Invalid action sequence/);
    assert.doesNotMatch(note.textContent,/PRIVATE|correction was requested/);
    event(4,'agent.incomplete_action_retry',{action_error:'empty'});
    assert.match(note.textContent,/Invalid action sequence/);
  }
  select('evidence');emit(1,'agent.test_evidence_restored','evidence');
  emit(2,'tool.started','evidence');
  assert.match(note.textContent,/recorded CTest failure/);
  assert.doesNotMatch(note.textContent,/PRIVATE|Earlier attempt/);
  select('app_one');emit(1,'agent.incomplete_action_retry','other');emit(2,'agent.provider_context_retry','app_one','owned-event');
  assert.equal(note.hidden,true);
  emit(3,'agent.incomplete_action_retry');emit(4,'budget.model_call.started');
  assert.equal(note.hidden,false);assert.match(note.textContent,/Incomplete reply skipped/);
  emit(5,'agent.provider_context_retry');assert.match(note.textContent,/less context/);
  emit(6,'agent.file_continuation');assert.match(note.textContent,/output limit.*rest of the file/);
  emit(7,'agent.browser_evidence_required');assert.match(note.textContent,/browser check/);
  emit(8,'agent.command_repeat_skipped');assert.match(note.textContent,/Skipped a duplicate command/);
  assert.doesNotMatch(note.textContent,/success/);
  send({type:'event',event:{seq:9,run_id:'app_one',kind:'agent.incomplete_action_retry',data:{action_error:'invalid_edit',text:'PRIVATE'}}});
  assert.match(note.textContent,/proposed edit had an invalid format/);assert.doesNotMatch(note.textContent,/PRIVATE/);
  const skipped=(seq,previous_exit_code)=>send({type:'event',event:{seq,kind:'agent.command_repeat_skipped',run_id:'app_one',data:{previous_exit_code,text:'PRIVATE'}}});
  skipped(10,2);assert.match(note.textContent,/Previous exit code 2/);
  skipped(11,0);assert.match(note.textContent,/Previous exit code 0/);
  skipped(12,'PRIVATE');assert.doesNotMatch(note.textContent,/exit code|success/);
  emit(13,'agent.command_evidence_required');assert.match(note.textContent,/Checking the reply against command results/);
  assert.doesNotMatch(note.textContent,/PRIVATE/);
  emit(14,'agent.command_report_corrected');assert.match(note.textContent,/could not confirm/);
  assert.doesNotMatch(note.textContent,/PRIVATE/);
  const empty=(seq,retry_format)=>send({type:'event',event:{seq,run_id:'app_one',kind:'agent.incomplete_action_retry',
    data:{action_error:'empty',retry_format,text:'PRIVATE'}}});
  empty(15,'json');
  assert.match(note.textContent,/no usable reply text/);
  assert.match(note.textContent,/output tokens/);
  assert.match(note.textContent,/complete reply/);
  assert.doesNotMatch(note.textContent,/PRIVATE/);
  empty(16,'PRIVATE');
  assert.doesNotMatch(note.textContent,/requested a complete reply|PRIVATE/);
  send({type:'event',event:{seq:17,run_id:'app_one',kind:'agent.incomplete_action_retry',
    data:{action_error:'invalid_action',text:'PRIVATE'}}});
  assert.match(note.textContent,/invalid action format.*did not run/i);
  assert.doesNotMatch(note.textContent,/PRIVATE/);
  send({type:'event',event:{seq:18,run_id:'app_one',kind:'agent.incomplete_action_retry',data:{action_error:'missing_plan',text:'PRIVATE'}}});
  assert.match(note.textContent,/required plan.*before starting work/);assert.doesNotMatch(note.textContent,/PRIVATE/);
  send({type:'event',event:{seq:19,run_id:'app_one',kind:'agent.file_continuation',data:{timeout_kind:'deadline',text:'PRIVATE'}}});
  assert.match(note.textContent,/timed out.*not been written/);assert.doesNotMatch(note.textContent,/PRIVATE/);
  for(const [seq,shape,pattern] of [[20,'trailing_content',/extra content/],[21,'syntax',/malformed JSON/],[22,'PRIVATE',/invalid proposal/],[23,'edit_multiple',/repeated markers/]]){
    send({type:'event',event:{seq,run_id:'app_one',kind:'agent.invalid_proposal',data:{shape,text:'PRIVATE'}}});
    assert.match(note.textContent,pattern);assert.doesNotMatch(note.textContent,/PRIVATE/);
  }
  send({type:'event',event:{seq:24,run_id:'app_one',kind:'agent.incomplete_action_retry',data:{action_error:'invalid_edit'}}});
  assert.match(note.textContent,/repeated markers.*correction was requested/);
  send({type:'event',event:{seq:25,run_id:'app_one',kind:'agent.invalid_proposal',data:{shape:'command_arguments',text:'PRIVATE'}}});
  send({type:'event',event:{seq:26,run_id:'app_one',kind:'agent.incomplete_action_retry',data:{action_error:'invalid_block'}}});
  assert.match(note.textContent,/argument strings.*No command.*correction was requested/);
  send({type:'event',event:{seq:27,run_id:'app_one',kind:'agent.invalid_proposal',data:{shape:'rebuild_required',text:'PRIVATE'}}});
  assert.match(note.textContent,/skipped.*executable.*source changed.*Rebuild/i);
  assert.doesNotMatch(note.textContent,/PRIVATE/);
  for(const [seq,shape,pattern] of [[28,'edit_anchors',/verify all changes/],[29,'edit_block_limit',/the edit block limit/],[30,'build_failed',/build failed.*Rebuild/],[31,'edit_anchor_missing',/did not match/],[32,'edit_anchor_ambiguous',/matched more than once/],[33,'edit_anchor_partial',/inside a line/],[34,'edit_anchor_order',/out of order/],[35,'command_envelope',/unsupported JSON command format.*No command/],[36,'edit_file_object',/raw file JSON.*did not apply/],[37,'command_json',/invalid JSON.*No command/],[38,'command_list',/at most 64 arguments.*No command/],[39,'command_chain',/chained commands.*No command ran/]]){
    send({type:'event',event:{seq,run_id:'app_one',kind:'agent.invalid_proposal',data:{shape,text:'PRIVATE'}}});
    assert.match(note.textContent,pattern);assert.doesNotMatch(note.textContent,/PRIVATE/);
  }
  for(const [seq,shape,pattern] of [[40,'create_end',/END_CREATE/],[42,'create_sequence',/duplicate/]]){
    send({type:'event',event:{seq,run_id:'app_one',kind:'agent.invalid_proposal',data:{shape,text:'PRIVATE'}}});
    send({type:'event',event:{seq:seq+1,run_id:'app_one',kind:'agent.incomplete_action_retry',data:{action_error:'invalid_block'}}});
    assert.match(note.textContent,pattern);assert.match(note.textContent,/correction was requested/);
    assert.doesNotMatch(note.textContent,/PRIVATE/);
  }
  emit(44,'operation.awaiting_approval','app_one');
  emit(43,'agent.file_continuation','app_one');
  assert.match(note.textContent,/^Earlier attempt · The new file list/);
  emit(45,'agent.file_continuation','app_one');
  assert.doesNotMatch(note.textContent,/Earlier attempt/);
  select('app_two');assert.equal(note.hidden,true);assert.equal(note.textContent,'');
  send({type:'runs',selected:'app_two',runs:[{id:'app_two',state:'failed'}]});
  send({type:'event',event:{seq:23,run_id:'app_two',kind:'agent.file_continuation',data:{timeout_kind:'deadline'}}});
  assert.equal(note.hidden,false);assert.match(note.textContent,/timed out/);
  emit(24,'run.failed','app_two');
  emit(25,'agent.provider_context_retry','app_two');
  assert.match(note.textContent,/timed out/);
 }finally{win.close();}
});

test('Activity separates connection from first token and restores the backend start time',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  const modelClock=doc.createElement('div');modelClock.id='model-call-clock';doc.body.append(modelClock);
  let tick,now=71000;win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};win.clearInterval=()=>{tick=undefined;};
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const emit=(seq,kind,data={})=>send({type:'event',event:{run_id:'current',seq,kind,data}});
  const phase=()=>doc.getElementById('activity-now').textContent;
  const clock=()=>doc.querySelector('.activity-time').textContent;
  send({type:'runs',selected:'current',runs:[{id:'current',state:'running'}]});
  emit(1,'run.running',{started_ms:11000});emit(2,'budget.model_call.started');
  emit(3,'model.http_response',{status:200,request_id:'SECRET'});emit(4,'model.http_first_body');
  now+=3000;emit(4,'model.http_first_body');tick();
  assert.equal(phase(),'Waiting for first token…');
  assert.equal(clock(),'Elapsed 63s · Request 1 · Last update 3s ago');
  emit(5,'model.reasoning',{text:'SECRET'});assert.equal(phase(),'Thinking…');
  emit(6,'model.text',{pending:true});assert.equal(phase(),'Receiving model output…');
  now+=18000;tick();assert.match(clock(),/No update for 18s/);
  send({type:'event',event:{run_id:'current',kind:'agent.provider_traffic',data:{at_ms:now}}});tick();
  assert.match(clock(),/No update for 18s/);
  assert.equal(doc.getElementById('activity-now').dataset.stalled,'true');
  modelClock.toggleAttribute('data-provider-traffic',true);tick();
  assert.match(clock(),/No reply update for 18s/);
  assert.equal(phase(),'Receiving model output…');
  assert.equal(doc.getElementById('activity-now').dataset.stalled,'true');
  modelClock.toggleAttribute('data-provider-traffic',false);tick();
  assert.match(clock(),/No update for 18s/);
  emit(7,'model.usage');tick();assert.match(clock(),/Last update 0s ago/);
  assert.doesNotMatch(doc.querySelector('.live-activity').textContent,/SECRET/);
  emit(8,'agent.incomplete_action_retry',{retry_format:'json'});
  emit(9,'budget.model_call.started',{});assert.equal(phase(),'Waiting for complete reply…');
  emit(10,'model.http_response',{status:200});assert.equal(phase(),'Receiving complete reply…');
  emit(11,'budget.model_call.finished',{});
  emit(12,'budget.model_call.started',{});assert.equal(phase(),'Waiting for model…');
  emit(13,'agent.incomplete_action_retry',{retry_format:'stream'});
  emit(14,'budget.model_call.started',{});assert.equal(phase(),'Waiting for model…');
  emit(15,'budget.model_call.finished');
  const attempt_id='c'.repeat(32);
  emit(16,'budget.model_call.started',{attempt_id});
  emit(17,'agent.model_call_limits',{attempt_id:'d'.repeat(32),response_format:'json'});
  assert.equal(phase(),'Waiting for model…');
  emit(18,'agent.model_call_limits',{attempt_id,response_format:'json'});
  assert.equal(phase(),'Waiting for complete reply…');
  emit(20,'model.http_first_body');assert.equal(phase(),'Receiving complete reply…');
  now+=17000;tick();
  emit(21,'budget.model_call.finished',{attempt_id:'d'.repeat(32)});
  emit(19,'model.reasoning');
  assert.equal(phase(),'Receiving complete reply…');
  tick();assert.match(clock(),/No update for 17s/);
  emit(22,'budget.model_call.interrupted',{attempt_id});
  assert.notEqual(phase(),'Receiving complete reply…');
  emit(23,'budget.model_call.started');
  let sequence=24;
  for(const [draft,label] of [['create','Drafting a new file…'],['command','Drafting a command…'],
    ['edit','Drafting an edit…'],['tool','Drafting a tool request…'],['SECRET','Receiving model output…']]){
    emit(sequence++,'model.text',{pending:true,draft,text:'SECRET'});
    assert.equal(phase(),label);
    assert.doesNotMatch(doc.querySelector('.live-activity').textContent,/SECRET/);
  }
  const probes=[];win.xMindView={postMessage:m=>probes.push(m)};
  emit(sequence++,'budget.model_call.started',{attempt_id,at_ms:now-30000});
  emit(sequence++,'agent.model_call_limits',{attempt_id,response_format:'stream',deadline_ms:900000});
  tick();tick();
  assert.equal(probes.length,1);
  assert.equal(probes[0].type,'check-model-wait');
  assert.match(clock(),/Request limit 900s/);
  send({type:'model-wait-status',run_id:'other',attempt_id,confirmed:true});tick();
  assert.doesNotMatch(clock(),/confirmed/);
  send({type:'model-wait-status',run_id:'current',attempt_id,confirmed:true});tick();
  assert.match(clock(),/Backend confirmed run active/);
  now+=30000;tick();assert.equal(probes.length,2);
  emit(sequence++,'budget.model_call.finished',{attempt_id});
  emit(sequence++,'agent.model_timeout_retry',{rejected_attempt:attempt_id});
  assert.match(doc.querySelector('.live-activity').textContent,/Retrying the model request once/);
  // A replayed retry retains its own clock, including across fresh headers.
  emit(sequence++,'budget.model_call.started',{attempt_id,at_ms:now-26000});
  emit(sequence++,'agent.model_call_limits',{attempt_id,response_format:'json'});
  emit(sequence++,'model.http_first_body');
  tick();assert.match(clock(),/Awaiting complete reply for 26s/);
  assert.equal(doc.getElementById('activity-now').dataset.stalled,'true');
  emit(sequence++,'budget.model_call.interrupted',{attempt_id});tick();
  assert.doesNotMatch(clock(),/Awaiting/);
  emit(sequence++,'budget.model_call.started',{attempt_id,at_ms:now+341});
  tick();assert.doesNotMatch(clock(),/Awaiting/);
  now+=1341;tick();assert.match(clock(),/Awaiting first output for 1s/);
  emit(sequence++,'budget.model_call.finished',{attempt_id});
  emit(sequence++,'budget.model_call.started',{attempt_id,at_ms:now+1001});
  now+=2000;tick();assert.doesNotMatch(clock(),/Awaiting/);
  emit(sequence++,'budget.model_call.finished',{attempt_id});
  for(const at_ms of [now+1,10999,'1',0]){
    emit(sequence++,'budget.model_call.started',{attempt_id,at_ms});tick();
    assert.doesNotMatch(clock(),/Awaiting/);
    emit(sequence++,'budget.model_call.finished',{attempt_id});
  }
  emit(sequence++,'budget.model_call.started',{attempt_id,at_ms:now});tick();
  assert.match(clock(),/Awaiting first output for 0s/);
  assert.equal(doc.getElementById('activity-now').dataset.stalled,'false');
  now+=15000;tick();assert.equal(doc.getElementById('activity-now').dataset.stalled,'true');
  emit(sequence++,'model.tool_delta');tick();
  assert.equal(doc.getElementById('activity-now').dataset.stalled,'false');
  assert.doesNotMatch(clock(),/Awaiting/);
  emit(sequence++,'budget.model_call.finished',{attempt_id});
  emit(sequence++,'budget.model_call.started',{attempt_id,at_ms:now});
  emit(sequence++,'model.http_response',{status:503.5});assert.equal(phase(),'Waiting for model…');
  emit(sequence++,'model.http_response',{status:429,request_id:'SECRET',message:'SECRET'});
  assert.equal(phase(),'Provider HTTP 429 · Waiting for backend…');
  now+=16000;tick();assert.match(clock(),/No update for 16s/);
  assert.doesNotMatch(doc.querySelector('.live-activity').textContent,/SECRET|Awaiting first output/);
  emit(sequence++,'budget.model_call.finished',{attempt_id});
  emit(sequence++,'budget.model_call.started',{attempt_id:'a'.repeat(32),at_ms:now});
  emit(sequence-3,'model.http_response',{status:429});assert.equal(phase(),'Waiting for model…');
  emit(sequence,'run.completed');assert.equal(tick,undefined);
 }finally{win.close();}
});

test('Review opens the matching pending operation without deciding or guessing between similar paths',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  doc.getElementById('details-activity').click();
  send({type:'event',event:{run_id:'root',seq:1,kind:'tool.started',data:{call_id:'edit',name:'create_file',arguments:{path:'a.js'}}}});
  const list=doc.getElementById('operation-activity'),operations=doc.getElementById('operations');
  let decisions=0,scrolled;
  const ops=['other','correct','ambiguous'].map(id=>{
   const section=doc.createElement('section'),allow=doc.createElement('button');
   allow.onclick=()=>decisions++;section.append(allow);section.dataset.operationId=id;
   section.scrollIntoView=()=>scrolled=id;operations.append(section);
   return {id,run_id:id==='other'?'different':'root',tool:'create_file',state:'awaiting_approval',arguments_json:'{"path":"a.js"}'};
  });
  const row=doc.querySelector('.activity-item'),summary=row.querySelector('summary');
  send({type:'operations',operations:ops.slice(0,2)});list.open=false;summary.click();
  assert.equal(list.open,true);assert.equal(row.open,false);assert.equal(scrolled,'correct');
  assert.equal(doc.activeElement,operations.children[1]);
  send({type:'operations',operations:ops});scrolled=null;summary.click();
  assert.equal(scrolled,null);assert.equal(doc.activeElement,list.querySelector('summary'));
  send({type:'operations',operations:[]});summary.click();
  assert.equal(row.open,true);assert.equal(decisions,0);
 }finally{win.close();}
});

test('failed run keeps confirmed edits visible without counting denied or unrelated changes',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=id=>send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const summary=()=>{
   const label=doc.querySelector('#activity-finished summary');
   assert.equal(label.getAttribute('aria-label'),label.textContent);
   return label.textContent;
  };
  select('root');
  let seq=0;
  for(const [run_id,id,state] of [['root','a','succeeded'],['root','b','denied'],['child','a','succeeded']]){
   const data={activity_id:id,operation_id:id,name:'edit_file',arguments:{path:'same.cpp'}};
   for(const kind of ['tool.started','operation.'+state,state==='denied'?'tool.failed':'tool.completed'])
    send({type:'event',event:{run_id,seq:++seq,kind,data}});
  }
  assert.doesNotMatch(summary(),/applied/);
  send({type:'event',event:{run_id:'root',seq:++seq,kind:'run.failed',data:{reason:'provider_timeout'}}});
  assert.match(summary(),/· 1 edit applied$/);
  select('next');
  assert.doesNotMatch(summary(),/applied/);
 }finally{win.close();}
});

test('bound activity follows confirmed operation phases across delayed snapshots and denied edits',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  const emit=(seq,kind,id,data={})=>send({type:'event',event:{run_id:'root',seq,kind,data:{operation_id:id,...data}}});
  const tool=id=>({activity_id:'call-'+id,name:'edit_file',arguments:{path:'src/check.cpp'}});
  const snapshot=(id,state)=>send({type:'operations',operations:[{id,state,run_id:'root',tool:'replace_file',arguments_json:'{"path":"src/check.cpp"}'}]});
  const label=()=>doc.querySelector('#activity-running .activity-tool-state')?.textContent;
  const now=doc.getElementById('activity-now');
  emit(1,'tool.started','a',tool('a'));
  emit(2,'operation.awaiting_approval','a');
  assert.equal(label(),'Review');assert.equal(now.textContent,'Waiting for approval · 1');
  snapshot('a','awaiting_approval');assert.equal(now.textContent,'Waiting for approval · 1');
  emit(5,'operation.executing','a');emit(4,'operation.ready','a');
  snapshot('a','awaiting_approval');
  assert.equal(label(),'Writing');assert.doesNotMatch(now.textContent,/approval/);
  emit(6,'operation.succeeded','a');
  assert.equal(label(),'Finishing');
  emit(7,'tool.completed','a',tool('a'));
  emit(8,'tool.started','b',tool('b'));
  emit(9,'operation.awaiting_approval','b');
  emit(10,'operation.denied','b');emit(11,'tool.failed','b',{...tool('b'),data:{elapsed_ms:3309}});
  snapshot('b','awaiting_approval');
  emit(12,'run.cancelled','b');
  const rows=doc.querySelectorAll('#activity-finished .activity-item');
  assert.equal(rows.length,2);
  assert.equal(rows[0].querySelector('.activity-tool-state').textContent,'Edited');
  assert.equal(rows[1].querySelector('.activity-tool-state').textContent,'Denied');
  assert.match(rows[1].querySelector('summary').getAttribute('aria-label'),/denied/i);
  assert.equal(JSON.parse(rows[1].lastElementChild.textContent).state,'denied');
  assert.match(rows[1].textContent,/3309 ms/);assert.equal(now.textContent,'Cancelled');
 }finally{win.close();}
});

test('stream health freezes motion without resetting clocks or reviving a settled run',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  let time=100000,tick;win.Date.now=()=>time;win.setInterval=fn=>{tick=fn;return 1;};
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const stream=(state,run_id='root')=>send({type:'stream-state',state,run_id});
  const now=doc.getElementById('activity-now');
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  send({type:'event',event:{run_id:'root',seq:1,kind:'tool.started',data:{activity_id:'a',name:'read_file',arguments:{path:'file.js'}}}});
  const row=doc.querySelector('#activity-running .activity-item');
  stream('retrying','other');assert.equal(row.dataset.phase,'working');
  stream('retrying');assert.equal(now.dataset.state,'waiting');assert.match(now.textContent,/Reconnecting/);
  assert.equal(row.dataset.phase,'disconnected');
  assert.equal(doc.querySelector('.live-activity').dataset.motion,'off');
  stream('polling');assert.match(now.textContent,/saved progress/i);
  time+=18000;tick();stream('live');
  assert.equal(row.dataset.phase,'working');assert.equal(row.dataset.stalled,'true');
  assert.match(doc.querySelector('.activity-time').textContent,/No update for 18s/);
  send({type:'submission-disconnected'});assert.equal(row.dataset.phase,'disconnected');
  stream('interrupted');stream('SECRET');assert.match(now.textContent,/interrupted/i);
  send({type:'status',text:'completed'});stream('retrying');
  assert.equal(now.textContent,'Completed');assert.equal(row.dataset.phase,'interrupted');
 }finally{win.close();}
});

test('terminal snapshots stop selected activity and retain delayed evidence without restarting work',()=>{
 for(const phase of ['completed','failed','cancelled'])for(const replay of [false,true]){
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
   win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
   const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
   const select=state=>send({type:'runs',selected:'root',runs:[{id:'root',state}]});
   const tool={...(replay?{}:{activity_id:'edit'}),operation_id:'op',name:'edit_file',arguments:{path:'src/target.cpp'}};
   const emit=(seq,kind,data=tool)=>send({type:'event',event:{run_id:'root',seq,kind,data}});
   const live=doc.getElementById('activity-running'),history=doc.getElementById('activity-finished'),now=doc.getElementById('activity-now');
   select(replay?phase:'running');
   emit(1,'run.running');emit(2,'tool.started');
   if(!replay){
    assert.equal(live.children.length,1);
    send({type:'status',text:phase});
   }
   select('running');
   send({type:'mcp-inputs',requests:[{run_id:'root',operation_id:'op'}]});
   send({type:'operations',operations:[{run_id:'root',id:'op',tool:'replace_file',state:'awaiting_approval'}]});
   assert.equal(live.children.length,0);
   assert.equal(now.textContent,{completed:'Completed',failed:'Run failed',cancelled:'Cancelled'}[phase]);
   assert.equal(history.querySelectorAll('.activity-item').length,1);
   assert.match(history.textContent,/target.cpp/);assert.match(history.textContent,/Interrupted/);
   emit(5,'run.'+phase);emit(4,'tool.completed',{...tool,data:{elapsed_ms:321}});
   emit(2,'tool.started');emit(4,'tool.completed',{...tool,data:{elapsed_ms:321}});
   assert.equal(live.children.length,0);
   assert.equal(history.querySelectorAll('.activity-item').length,1);
   assert.match(history.textContent,/321 msEdited/);
  }finally{win.close();}
 }
});

test('reconnect binds early receipts by run and operation and late results cannot revive settled work',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=()=>send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  const emit=(seq,kind,id,run='root',data={})=>send({type:run==='root'?'event':'owned-event',child_id:run,
    event:{run_id:run,seq,kind,data:{operation_id:id,...data}}});
  const edit={activity_id:'edit-1',name:'edit_file',arguments:{path:'src/check.cpp'}};
  const now=doc.getElementById('activity-now'),live=doc.getElementById('activity-running'),finished=doc.getElementById('activity-finished');
  select();
  emit(5,'operation.executing','op','parallel');
  emit(4,'operation.awaiting_approval','op');
  emit(3,'tool.started','op','root',edit);
  emit(2,'tool.started','op','parallel',edit);
  assert.deepEqual([...live.querySelectorAll('.activity-tool-state')].map(item=>item.textContent),['Review','Writing']);
  assert.equal(now.textContent,'Waiting for approval · 1');
  emit(6,'operation.denied','op');emit(7,'tool.failed','op','root',edit);
  emit(9,'run.cancelled','op');
  emit(8,'run.completed','op','parallel');
  emit(7,'tool.completed','op','parallel',{...edit,data:{elapsed_ms:55}});
  emit(1,'run.running','op');emit(2,'tool.started','other','root',{...edit,activity_id:'late'});
  emit(8,'model.text','op');select();
  assert.equal(now.textContent,'Cancelled');assert.equal(live.children.length,0);
  assert.equal(finished.querySelectorAll('.activity-item').length,2);
  assert.match(finished.textContent,/Denied/);assert.match(finished.textContent,/55 msEdited/);
  send({type:'reset-run'});select();emit(1,'tool.started','op','root',edit);
  assert.match(live.textContent,/Preparing/);assert.doesNotMatch(live.textContent,/Denied/);
 }finally{win.close();}
});

test('restored tool activity stays quiet until a fresh operation update in either replay order',()=>{
 const {activityReceipts}=require('../browser.js');
 for(const order of ['start','ready','snapshot']){
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
   let now=10000;
   win.Date.now=()=>now;
   const open=()=>activityReceipts(win.sessionStorage,'workspace',()=>now);
   const event=(seq,kind)=>({type:'event',event:{run_id:'root',seq,kind,data:{operation_id:'op',activity_id:'a',name:'run_command',arguments:{executable:'node'}}}});
   const start=event(1,'tool.started'),ready=event(2,'operation.ready');
   const first=open();first.stamp(start);now+=3000;first.stamp(ready);first.flush();
   now+=19000;
   const replay=open();
   win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
   const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
   send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
   const snapshot={type:'operations',operations:[{id:'op',run_id:'root',tool:'run_process',state:'ready'}]};
   if(order==='snapshot')send(snapshot);
   for(const message of order==='ready'?[ready,start]:[start,ready])send(replay.stamp(message));
   const row=doc.querySelector('#activity-running .activity-item');
   assert.equal(row.dataset.stalled,'true');
   assert.equal(row.querySelector('small:last-child').textContent,'22s · No update for 19s');
   send(snapshot);
   assert.equal(row.dataset.stalled,'true');
   now+=1000;send(replay.stamp(event(3,'operation.executing')));
   assert.equal(row.dataset.stalled,'false');
   assert.equal(row.querySelector('small:last-child').textContent,'Observed 0s','Execution observation must exclude the earlier 23s of preparation');
  }finally{win.close();}
 }
});

test('approval duration survives reload separately from the most recent run update',()=>{
 const {activityReceipts}=require('../browser.js');
 const saved=new Map(),storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
 let now=10000;
 const open=()=>activityReceipts(storage,'workspace',()=>now);
 const start={type:'event',event:{run_id:'root',seq:2,kind:'tool.started',data:{name:'edit_file',operation_id:'private-op',activity_id:'a',arguments:{path:'private.cpp'}}}};
 const review={type:'event',event:{run_id:'root',seq:3,kind:'operation.awaiting_approval',data:{operation_id:'private-op'}}};
 const first=open();first.stamp(start);now+=3000;first.stamp(review);first.flush();
 assert.doesNotMatch(JSON.stringify([...saved]),/private|edit_file/);
 now+=19000;
 const replay=open();
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.Date.now=()=>now;
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  send(replay.stamp(start));send(replay.stamp(review));
  assert.equal(doc.querySelector('#activity-running small:last-child').textContent,'22s');
  assert.match(doc.querySelector('.activity-time').textContent,/Last update 19s ago/);
  assert.equal(doc.querySelector('#activity-running .activity-tool-state').textContent,'Review');
 }finally{win.close();}
});

test('file details follow the exact edit through history paging without copying snapshots or granting approval',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.XMindPatchReview=require('../../../extensions/vscode/patch-review.js');
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const run_id='root',pathName='src/app.vue';
  const select=selected=>send({type:'runs',selected,runs:[{id:selected,state:'running'}]});
  const edit=id=>{
   for(const kind of ['tool.started','tool.completed'])send({type:'event',event:{run_id,kind,data:{
    name:'edit_file',operation_id:id,activity_id:'call-'+id,arguments:{path:pathName,folder_id:'src'}}}});
  };
  const operation=(id,changes={},fields={})=>({id,run_id,tool:'replace_file',state:'succeeded',
   arguments_json:JSON.stringify({folder_id:'src',path:pathName,before_content:'PRIVATE',after_content:'PRIVATE '+id,...changes}),...fields});
  const operations=(...operations)=>send({type:'operations',operations});
  const reviews=()=>[...doc.querySelectorAll('#activity-finished .activity-file-review')];
  select(run_id);edit('first');edit('second');
  const sections=['second','first'].map(id=>{
   const section=doc.createElement('section');section.dataset.operationId=id;
   const button=doc.createElement('button');button.onclick=()=>assert.fail('Unexpected decision');
   section.append(button);doc.getElementById('operations').append(section);return section;
  });
  operations(operation('second'),operation('first'));
  assert.equal(reviews().length,2);
  reviews()[0].click();assert.equal(doc.activeElement,sections[1]);
  reviews()[1].click();assert.equal(doc.activeElement,sections[0]);
  const stale=reviews()[0];
  for(const invalid of [
   operation('first',{path:'elsewhere/app.vue'}),operation('first',{folder_id:'other'}),
   operation('first',{after_content:null}),operation('first',{}, {state:'awaiting_approval'}),
   operation('first',{}, {run_id:'other'})
  ]){
   operations(invalid);assert.equal(reviews().length,0);
   stale.click();assert.equal(doc.activeElement,sections[0]);
  }
  operations(operation('first',{}, {state:'denied'}));
  for(let i=0;i<100;i++)edit('more-'+i);
  const earlier=doc.getElementById('activity-earlier');
  earlier.querySelector('summary').click();
  const archived=earlier.querySelector('.activity-file-review');
  archived.click();assert.equal(doc.activeElement,sections[1]);
  assert.doesNotMatch(doc.querySelector('.live-activity').textContent,/PRIVATE/);
  operations();assert.equal(earlier.querySelector('.activity-file-review'),null);
  select('other');sections[0].focus();archived.click();assert.equal(doc.activeElement,sections[0]);
 }finally{win.close();}
});

test('command activity joins exact process receipts in either order and exposes failures in collapsed rows',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  const tool=(id,kind,data)=>send({type:'event',event:{run_id:'root',kind,data:{
   name:'run_command',activity_id:id,operation_id:id,arguments:{executable:'make'},data}}});
  const receipt=(id,exit_code,termination='exited',operation_id=id,run_id='root')=>({
   id,run_id,tool:'run_process',state:'succeeded',result_json:JSON.stringify({
    operation_id,exit_code,termination,process_tree_retired:true,stdout:'PRIVATE',stderr:'PRIVATE'})});
  const operations=(...operations)=>send({type:'operations',operations});
  const rows=()=>doc.querySelectorAll('#activity-finished .activity-item > summary');
  tool('a','tool.started');tool('b','tool.started');
  operations(receipt('a',2),receipt('b',8,'exited','foreign'));
  assert.equal(rows().length,0);
  tool('a','tool.completed',{elapsed_ms:12007});
  tool('b','tool.completed',{elapsed_ms:8742,exit_code:0});
  assert.match(rows()[0].textContent,/Exit 2 · 12007 ms.*Nonzero exit/);
  assert.match(rows()[0].getAttribute('aria-label'),/Nonzero exit.*Exit 2/);
  assert.match(rows()[1].textContent,/Exit 0 · 8742 ms.*Ran/);
  operations(receipt('b',137,'timed_out','b','other'));
  assert.match(rows()[1].textContent,/Exit 0.*Ran/);
  tool('c','tool.started');tool('c','tool.failed',{exit_code:137});
  operations(receipt('c',137,'timed_out'));
  assert.match(rows()[2].textContent,/Exit 137.*Timed out/);
  assert.match(rows()[2].getAttribute('aria-label'),/timed out.*Exit 137/);
  operations();
  assert.match(rows()[0].textContent,/Exit 2.*Nonzero exit/);
  assert.match(rows()[2].textContent,/Timed out/);
  tool('d','tool.started');tool('d','tool.completed',{elapsed_ms:13578,exit_code:0});
  assert.match(rows()[3].textContent,/Exit 0 · 13578 ms total/);
  const timed=receipt('d',0);
  timed.result_json=JSON.stringify({...JSON.parse(timed.result_json),elapsed_ms:1175});
  operations(timed);
  assert.match(rows()[3].textContent,/Exit 0 · 1175 ms process/);
  assert.match(rows()[3].getAttribute('aria-label'),/1175 ms process · 13578 ms total/);
  const detail=JSON.parse(rows()[3].parentElement.querySelector('pre:not(.activity-output)').textContent);
  assert.equal(detail.process_elapsed_ms,1175);assert.equal(detail.tool_elapsed_ms,13578);
  const review=()=>rows()[3].parentElement.querySelector('.activity-command-review');
  const section=doc.createElement('section'),other=doc.createElement('section');
  section.dataset.operationId='d';other.dataset.operationId='a';
  section.append(doc.createElement('button'));
  doc.getElementById('operations').append(other,section);
  review().click();
  assert.equal(doc.activeElement,section);
  assert.ok(doc.getElementById('operation-activity').open);
  const stale=review();
  operations(receipt('d',0,'exited','wrong'));
  assert.equal(review(),null);
  operations(timed);
  operations(receipt('d',0,'exited','d','another-run'));
  assert.equal(review(),null);
  other.tabIndex=-1;other.focus();stale.click();assert.equal(doc.activeElement,other);
  operations(timed);
  other.dataset.operationId='d';
  review().click();assert.equal(doc.activeElement,other);
  assert.match(review().textContent,/unavailable/);
  other.remove();review().click();assert.equal(doc.activeElement,section);
  const tap=receipt('tap',1);
  tap.result_json=JSON.stringify({...JSON.parse(tap.result_json),truncated:false});
  tap.reported_tests={runner:'TAP',total:3,passed:1,failed:1,skipped:0,todo:1,raw:'PRIVATE'};
  operations(tap);
  tool('tap','tool.started');tool('tap','tool.failed',{exit_code:1});
  assert.match(rows()[4].textContent,/TAP reported 3 tests · 1 passed · 1 failed · 1 todo/);
  assert.match(rows()[4].getAttribute('aria-label'),/Exit 1.*TAP reported/);
  assert.doesNotMatch(rows()[4].textContent,/Nonzero exit/);
  operations(tap);
  assert.equal(rows()[4].querySelectorAll('.activity-test-counts').length,1);
  assert.match(rows()[4].querySelector('.activity-test-counts').textContent,/1 failed/);
  const node=receipt('node',0);
  node.result_json=JSON.stringify({...JSON.parse(node.result_json),truncated:false});
  node.reported_tests={runner:'Node',total:6,passed:6,failed:0,skipped:0,todo:0};
  operations(node);tool('node','tool.started');tool('node','tool.completed',{exit_code:0});
  assert.match(rows()[5].textContent,/Node reported 6 tests · 6 passed · 0 failed/);
  const aborted=receipt('aborted',1);
  aborted.result_json=JSON.stringify({...JSON.parse(aborted.result_json),truncated:false});
  aborted.reported_tests={runner:'Node',total:2,passed:1,failed:0,cancelled:1,skipped:0,todo:0};
  const cpp=receipt('cpp',8);
  cpp.result_json=JSON.stringify({...JSON.parse(cpp.result_json),truncated:false});
  cpp.reported_tests={runner:'CTest',total:4,passed:1,failed:1,skipped:2,todo:0};
  operations(cpp);tool('cpp','tool.started');tool('cpp','tool.failed',{exit_code:8});
  assert.match(rows()[6].getAttribute('aria-label'),/Exit 8.*CTest reported 4 tests · 1 passed · 1 failed · 2 skipped/);
  const zero={...cpp,id:'zero',result_json:JSON.stringify({...JSON.parse(cpp.result_json),operation_id:'zero',exit_code:0})};
  tool('zero','tool.started');tool('zero','tool.completed',{exit_code:0});
  operations(zero);
  assert.match(rows()[7].textContent,/Exit 0.*Tests failed/);
  assert.match(rows()[7].getAttribute('aria-label'),/Tests failed.*Exit 0/);
  assert.equal(rows()[7].parentElement.dataset.state,'failed');
  assert.match(doc.querySelector('#activity-finished > summary').textContent,/3 commands with failing tests/);
  const detailZero=JSON.parse(rows()[7].parentElement.querySelector('pre:not(.activity-output)').textContent);
  assert.equal(detailZero.state,'failed');assert.equal(detailZero.tool_state,'completed');
  assert.equal(detailZero.exit_code,0);assert.equal(detailZero.assertion_failed,true);
  tool('other','tool.started');tool('other','tool.completed',{exit_code:0});
  operations({...zero,id:'other',arguments_json:JSON.stringify({profile_id:'expected'}),
   result_json:JSON.stringify({...JSON.parse(zero.result_json),operation_id:'other',profile_id:'foreign'})});
  assert.doesNotMatch(rows()[8].textContent,/CTest|Tests failed/);
  operations(receipt('b',9));
  assert.match(rows()[1].textContent,/Conflicting exits.*Failed/);
  tool('negative','tool.started');tool('negative','tool.failed',{exit_code:1});
  assert.match(rows()[9].textContent,/Exit 1.*Failed/);
  operations(receipt('negative',1));
  assert.match(rows()[9].textContent,/Exit 1.*Nonzero exit/);
  assert.equal(JSON.parse(rows()[9].parentElement.querySelector('pre:not(.activity-output)').textContent).state,'failed');
  operations({...receipt('broken',1),state:'failed'});
  tool('broken','tool.started');tool('broken','tool.failed',{exit_code:1});
  assert.match(rows()[10].textContent,/Exit 1.*Failed/);
  operations(aborted);tool('aborted','tool.started');tool('aborted','tool.failed',{exit_code:1});
  assert.match(rows()[11].getAttribute('aria-label'),/Exit 1.*Node reported 2 tests · 1 passed · 0 failed · 1 cancelled/);
  assert.match(doc.querySelector('#activity-finished > summary').textContent,/1 command with cancelled tests/);
  const empty={...zero,id:'empty',result_json:JSON.stringify({...JSON.parse(zero.result_json),operation_id:'empty'}),
    reported_tests:{runner:'CTest',total:0,passed:0,failed:0,skipped:0,todo:0}};
  operations(empty);tool('empty','tool.started');tool('empty','tool.completed',{exit_code:0});
  assert.match(rows()[12].getAttribute('aria-label'),/Exit 0.*CTest reported 0 tests · No tests ran/);
  assert.doesNotMatch(rows()[12].textContent,/passed|failed/i);
  assert.match(doc.querySelector('#activity-finished > summary').textContent,/1 command with no tests run/);
  // An invalid later snapshot must not erase the verified terminal result.
  const malformed={...empty,reported_tests:{...empty.reported_tests,passed:1}};
  operations(malformed);
  assert.match(rows()[12].textContent,/No tests ran/);
  operations({...malformed,id:'invalid',result_json:JSON.stringify({...JSON.parse(empty.result_json),operation_id:'invalid'})});
  tool('invalid','tool.started');tool('invalid','tool.completed',{exit_code:0});
  assert.doesNotMatch(rows()[13].textContent,/No tests ran|CTest/);
  assert.match(doc.querySelector('#activity-finished > summary').textContent,/1 command with no tests run/);
  const signalled=(id,signal,termination='exited',operation=id)=>{
    const item=receipt(id,134,termination,operation);
    item.result_json=JSON.stringify({...JSON.parse(item.result_json),termination_signal:signal,elapsed_ms:305});
    return item;
  };
  tool('abort','tool.started');tool('abort','tool.failed',{exit_code:134,elapsed_ms:68393});
  assert.doesNotMatch(rows()[14].textContent,/Signal/);
  operations(signalled('abort',6));
  assert.match(rows()[14].textContent,/Signal 6 · status 134 · 305 ms process.*Failed/);
  assert.match(rows()[14].getAttribute('aria-label'),/Signal 6 · status 134 · 305 ms process · 68393 ms total/);
  assert.equal(JSON.parse(rows()[14].parentElement.querySelector('pre:not(.activity-output)').textContent).termination_signal,6);
  operations(signalled('early',6));tool('early','tool.started');tool('early','tool.failed',{exit_code:134});
  assert.match(rows()[15].textContent,/Signal 6 · status 134/);
  for(const item of [receipt('ordinary',134),signalled('wrong',9),signalled('string','6'),
                     signalled('timeout',6,'timed_out'),signalled('foreign',6,'exited','different'),signalled('conflict',6)]){
    operations(item);tool(item.id,'tool.started');tool(item.id,'tool.failed',{exit_code:item.id==='conflict'?1:134});
    assert.doesNotMatch(Array.from(rows()).at(-1).getAttribute('aria-label'),/Signal/);
  }
  const ignored=receipt('ignored',0);
  ignored.result_json=JSON.stringify({...JSON.parse(ignored.result_json),truncated:false});
  ignored.reported_tests={runner:'Rust',total:1,passed:0,failed:0,skipped:1,todo:0};
  operations(ignored);tool('ignored','tool.started');tool('ignored','tool.completed',{exit_code:0});
  assert.match(Array.from(rows()).at(-1).textContent,/Exit 0.*Rust reported 1 test.*1 skipped.*No pass or fail result/);
  const rust=receipt('rust',101);
  rust.result_json=JSON.stringify({...JSON.parse(rust.result_json),truncated:false});
  rust.reported_tests={runner:'Rust',total:3,passed:1,failed:1,skipped:1,todo:0};
  operations(rust);tool('rust','tool.started');tool('rust','tool.failed',{exit_code:101});
  assert.match(Array.from(rows()).at(-1).textContent,/Exit 101.*Rust reported 3 tests · 1 passed · 1 failed · 1 skipped/);
  assert.doesNotMatch(doc.querySelector('#activity-finished').textContent,/PRIVATE/);
 }finally{win.close();}
});

test('duplicate long session titles keep identity off the visible label through selection and delete review',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/'}),win=dom.window,doc=win.document;
 try{
  const sent=[];win.xMindView={postMessage:m=>sent.push(m)};
  doc.getElementById("workspace-config-open").disabled=false;
  doc.getElementById('workspace-picker').append(new win.Option('Workspace','workspace'));
  const source=doc.getElementById('sessions'),title='Edit intervals.mk to add one more regression check that a negati';
  for(const id of ['9560b6ffc5','f84b85946b','other']){
   const text=id==='other'?'Unique':title,option=new win.Option(text,id);
   option.dataset.sessionId=id;option.dataset.sessionTitle=text;source.append(option);
  }
  source.value='f84b85946b';
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const buttons=[...doc.querySelectorAll('.conversation-link')];
  assert.deepEqual(buttons.map(b=>b.textContent),[title,title,'Unique']);
  assert.equal(doc.getElementById('current-session').textContent.trim(),title);
  assert.equal(buttons[1].title,title+' · f84b85946b');
  assert.equal(source.selectedOptions[0].dataset.sessionTitle,title);
  const remove=buttons[1].parentElement.querySelector('[data-action="delete"]');
  assert.match(remove.getAttribute('aria-label'),/f84b85946b/);
  remove.click();
  assert.match(doc.getElementById('session-action-dialog').textContent,/f84b85946b/);
  assert.equal(sent.filter(m=>m.action==='delete').length,0);
 }finally{win.close();}
});

test('browser activity names the action and only binds a safe origin to the exact operation',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  let seq=0;
  const tool=(id,action,kind='tool.started')=>send({type:'event',event:{run_id:'root',kind,seq:++seq,
   data:{activity_id:id,operation_id:id,name:'browser_use',arguments:{action,text:'SECRET',path:'SECRET'},data:{elapsed_ms:17}}}});
  tool('nav','navigate');tool('choose','select');tool('other','SECRET');
  tool('up','upload');tool('down','download');tool('listing','downloads');
  const rows=[...doc.querySelectorAll('#activity-running .activity-item')];
  assert.deepEqual(rows.map(row=>row.querySelector('strong').textContent),
    ['Open page','Select option','Browser action','Upload file','Download file','List downloads']);
  assert.deepEqual(rows.map(row=>row.dataset.kind),['browser','browser','browser','upload','download','browser']);
  const operation=run_id=>({id:'nav',run_id,tool:'mcp_tool',state:'awaiting_approval',arguments_json:JSON.stringify({
   peer_tool:'browser_use',arguments_json:JSON.stringify({action:'navigate',url:'https://example.org/SECRET?q=SECRET'})})});
  send({type:'operations',operations:[operation('different')]});
  assert.doesNotMatch(rows[0].textContent,/example/);
  send({type:'operations',operations:[operation('root')]});
  assert.match(rows[0].querySelector('summary').textContent,/https:\/\/example.org/);
  tool('choose','select','tool.completed');
  assert.equal(doc.querySelectorAll('#activity-finished .activity-item').length,1);
  assert.equal(JSON.parse(rows[1].querySelector('pre:not(.activity-output)').textContent).action,'Select option');
  tool('down','download','tool.completed');
  tool('up','upload','tool.failed');
  assert.equal(doc.querySelector('#activity-finished [data-kind=upload]').dataset.state,'failed');
  assert.equal(doc.querySelector('#activity-finished [data-kind=download]').dataset.state,'completed');
  for(const row of rows)assert.doesNotMatch(row.textContent,/SECRET/);
 }finally{win.close();}
});

test('focused live command follows its result without taking focus from another control',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  doc.getElementById('details-activity').click();
  const tool=(id,kind,exit_code)=>send({type:'event',event:{run_id:'root',kind,data:{
   name:'run_command',activity_id:id,operation_id:id,arguments:{executable:'node'},data:{exit_code}}}});
  const history=doc.getElementById('activity-finished');
  for(const [id,code,expand] of [['success',0,true],['failure',8,false]]){
   history.open=false;
   tool(id,'tool.started');
   const row=doc.querySelector('#activity-running .activity-item'),summary=row.querySelector('summary');
   row.open=expand;summary.focus();
   assert.equal(doc.activeElement,summary);
   tool(id,'tool.completed',code);
   assert.equal(history.open,true);
   assert.equal(history.contains(row),true);
   assert.equal(row.open,expand);
   assert.equal(doc.activeElement,summary);
   assert.match(summary.getAttribute('aria-label'),new RegExp('Exit '+code));
  }
  history.open=false;
  tool('background','tool.started');
  const prompt=doc.getElementById('prompt');prompt.focus();
  tool('background','tool.completed',0);
  assert.equal(doc.activeElement,prompt);
  assert.equal(history.open,false);
  assert.equal(history.querySelectorAll('.activity-item').length,3);
 }finally{win.close();}
});

test('a fresh window restores the executing command clock without counting approval or freshening quiet output',()=>{
 for(const early of [false,true]){
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
   let now=100000,tick,seq=0;
   win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
   win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
   const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
   send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
   const event=(kind,data={})=>send({type:'event',executionObservedMs:now,lastObservedMs:now,
    event:{run_id:'root',seq:++seq,kind,data:{operation_id:'op',activity_id:'op',...data}}});
   event('run.running',{started_ms:10000});
   const start=()=>event('tool.started',{name:'run_command',arguments:{executable:'cmake'}});
   if(!early)start();
   event('operation.executing',{tool:'run_process',at_ms:40000});
   if(early)start();
   const row=doc.querySelector('#activity-running summary');
   tick();assert.match(row.textContent,/Executing 60s.*No update for 60s/);
   event('process.status',{operation_id:'other',state:'running',at_ms:99000});tick();
   assert.doesNotMatch(row.textContent,/Process confirmed/);
   event('process.status',{state:'running',at_ms:65000});tick();
   assert.match(row.textContent,/Process confirmed running 35s ago/);
   event('process.status',{state:'waiting_for_children',at_ms:66000});tick();
   assert.match(row.textContent,/Command exited · Waiting for child processes/);
   assert.doesNotMatch(row.textContent,/Process confirmed running/);
   const stream=doc.createElement('section');stream.dataset.operationId='op';
   doc.getElementById('process-streams').append(stream);
   event('process.output',{at_ms:70000});tick();
   assert.match(row.textContent,/Executing 60s.*No update for 30s/);
   stream.dataset.outputBytes='82000';
   event('process.progress',{output_bytes:82000,at_ms:80000});tick();
   assert.match(row.textContent,/Executing 60s.*No update for 20s/);
   assert.match(doc.querySelector('.activity-time').textContent,/Last update 20s ago/);
   now+=1000;
   for(const at_ms of [now+90000,2000,79000,null,'82000']){
    event('process.output',{at_ms});tick();
    assert.match(row.textContent,/Executing 61s.*No update for 21s/);
   }
   event('process.output',{at_ms:now});tick();
   assert.doesNotMatch(row.textContent,/No update/);
   event('run.completed');
   assert.doesNotMatch(doc.querySelector('#activity-finished').textContent,/Executing 61s/);
  }finally{win.close();}
 }
});
test('command clock excludes approval and keeps its observed start across reload and output',()=>{
 const {activityReceipts}=require('../browser.js');
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  let now=10000,tick;
  win.Date.now=()=>now;win.setInterval=fn=>{tick=fn;return 1;};
  const open=()=>activityReceipts(win.sessionStorage,'workspace',()=>now);
  const event=(seq,kind)=>({type:'event',event:{run_id:'root',seq,kind,data:{operation_id:'op',activity_id:'a',name:'run_command',arguments:{executable:'sleep'}}}});
  const events=[event(1,'tool.started'),event(2,'operation.awaiting_approval'),event(3,'operation.executing'),event(4,'process.output')];
  const prior=open();prior.stamp(events[0]);prior.stamp(events[1]);now+=60000;prior.stamp(events[2]);
  now+=5000;prior.stamp(events[3]);prior.flush();now+=17000;
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
  const snapshot=(run_id,timeout_ms)=>send({type:'operations',operations:[{id:'op',run_id,tool:'run_process',state:'executing',arguments_json:JSON.stringify({timeout_ms,background:false,arguments:['PRIVATE']})}]});
  snapshot('other',99000);
  const replay=open();for(const event of events)send(replay.stamp(event));
  const row=doc.querySelector('#activity-running .activity-item');
  assert.doesNotMatch(row.textContent,/99s|PRIVATE/);
  snapshot('root',120000);
  assert.match(row.textContent,/Observed 22s · Limit 120s/);
  const accessible=()=>row.querySelector('summary').getAttribute('aria-label');
  const running=accessible();
  assert.match(running,/Running · Limit 120s$/);
  assert.equal(doc.querySelector('#activity-now').textContent,'Running command');
  assert.match(doc.querySelector('.activity-time').textContent,/Last update 17s ago/);
  assert.equal(row.dataset.stalled,'true');
  now+=3000;tick();assert.match(row.textContent,/Observed 25s · Limit 120s/);
  assert.match(row.textContent,/No update for 20s/);
  assert.equal(accessible(),running,'Timer ticks must not change the accessible name');
  const stream=doc.createElement('section');
  stream.dataset.operationId='op';stream.dataset.outputBytes='45000';
  doc.getElementById('process-streams').append(stream);
  const progress=(seq,bytes,run_id='root',operation_id='op')=>send({type:'event',event:{
    seq,run_id,kind:'process.progress',data:{operation_id,output_bytes:bytes}}});
  progress(5,45000,'other');progress(6,45000,'root','unrelated');progress(7,12345);
  assert.equal(accessible(),running);
  progress(8,45000);tick();
  assert.match(row.textContent,/45,000 bytes observed · Preview limited/);
  assert.doesNotMatch(row.textContent,/No update/);
  assert.match(accessible(),/45,000 bytes observed/);
  stream.dataset.outputBytes='42000';progress(9,42000);
  stream.dataset.outputBytes='50000';progress(8,50000);
  assert.match(accessible(),/45,000 bytes observed/);
  snapshot('root','PRIVATE');
  assert.doesNotMatch(accessible(),/Limit|PRIVATE/);
  assert.doesNotMatch(row.textContent,/PRIVATE|82s/);
  send({type:'event',event:{seq:10,run_id:'root',kind:'run.failed'}});
  progress(11,50000);
  assert.equal(doc.querySelector('#activity-running').children.length,0);
 }finally{win.close();}
});

test('reviewed command replaces an uncertain phase only with matching reconciliation evidence',()=>{
 for(const first of [true,false]){
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
   win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
   const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
   const event=(seq,kind)=>send({type:'event',event:{run_id:'root',seq,kind,data:{name:'run_command',activity_id:'a',operation_id:'op',arguments:{executable:'sleep'}}}});
   const receipt=(artifact='op',ack=true)=>send({type:'operations',operations:[{
    id:'op',tool:'run_process',run_id:'root',state:'failed',arguments_json:'{"profile_id":"workspace-command"}',
    result_json:JSON.stringify({operation_id:'op',profile_id:'workspace-command',process_tree_retired:true,termination:'timed_out',elapsed_ms:120025,exit_code:137,
     output_artifact:{operation_id:artifact,state:'complete'},reconciliation:{acknowledges_possible_side_effects:ack,reconciled_unix_ms:10000,note:'PRIVATE'}})
   }]});
   send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
   event(1,'tool.started');
   if(first)receipt();
   event(2,'operation.uncertain');event(3,'run.failed');
   const row=doc.querySelector('#activity-finished .activity-item');
   if(!first){
    assert.match(row.textContent,/Uncertain/);
    receipt('other');receipt('op',false);
    assert.match(row.textContent,/Uncertain/);
    receipt();
   }
   event(4,'operation.uncertain');
   assert.equal(row.dataset.phase,'timed_out');
   assert.match(row.textContent,/Exit 137 · 120025 ms process.*Timed out/);
   assert.equal(JSON.parse(row.querySelector('pre:not(.activity-output)').textContent).state,'timed_out');
   assert.doesNotMatch(row.textContent,/PRIVATE/);
   assert.equal(doc.querySelectorAll('#activity-finished .activity-item').length,1);
  }finally{win.close();}
 }
});

test('only current, recent Activity elements can animate and only with no motion preference',()=>{
 const dom=new JSDOM('<!DOCTYPE html><head></head>');
 try{
  const doc=dom.window.document,style=doc.createElement('style');
  style.textContent=['../../../extensions/vscode/media/chat.css','../layout.css','../browser.css']
   .map(name=>fs.readFileSync(path.join(__dirname,name),'utf8')).join('\n');
  doc.head.append(style);
  const animated=[];
  function collect(rules,media=''){
   for(const rule of rules){
    if(rule.media)collect(rule.cssRules,rule.media.mediaText);
    if(!rule.selectorText)continue;
    const animation=rule.style.getPropertyValue('animation');
    if(!animation||animation==='none'||animation.startsWith('workspace-loading'))continue;
    assert.match(media,/prefers-reduced-motion:\s*no-preference/,rule.selectorText);
    for(const selector of rule.selectorText.split(',')){
     assert.match(selector,/^\s*\.live-activity\[data-motion=active\] /);
     assert.match(selector,/:not\(\[data-stalled=true\]\)/);
     animated.push(selector);
    }
   }
  }
  collect(style.sheet.cssRules);
  assert.equal(animated.length,2);
  assert.ok(animated.some(s=>s.includes('.activity-now[data-state=running]')));
  assert.ok(animated.some(s=>s.includes('#activity-running [data-phase=working]')));
 }finally{dom.window.close();}
});

test('Activity binds browser checks to the exact tool receipt in either arrival order',()=>{
 for(const early of [false,true]){
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
   win.xMindView={postMessage(){}};
   win.TextDecoder=TextDecoder;win.TextEncoder=TextEncoder;
   for(const file of ['../../../extensions/vscode/patch-review.js','../../../extensions/vscode/media/chat.js','../layout.js'])
    new (require('node:vm').Script)(fs.readFileSync(path.join(__dirname,file),'utf8')).runInContext(dom.getInternalVMContext());
   const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
   send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
   const check=(id,passed,bind=id,kind='tool.completed')=>{
    const plan={server_config_id:'xmind-browser',peer_tool:'browser_check',config_revision:1,
     arguments_json:JSON.stringify({expect:'PRIVATE',url:'http://localhost/PRIVATE'})};
    const result={passed,reason:'expect',matched:true,typed:false,clicked:false,status:200,errors:0,text:'PRIVATE'};
    const response={jsonrpc:'2.0',id:'req',result:{content:[{type:'text',text:JSON.stringify(result)}]}};
    const receipt={acknowledged_by_peer:true,operation_id:bind,request_id:'req',server_config_id:plan.server_config_id,config_revision:1,response_json:JSON.stringify(response)};
    const ops=()=>send({type:'operations',operations:[{id,run_id:'root',tool:'mcp_tool',state:'succeeded',expires_unix_ms:0,arguments_json:JSON.stringify(plan),result_json:JSON.stringify(receipt)}]});
    if(early)ops();
    for(const event of ['tool.started',kind])send({type:'event',event:{run_id:'root',kind:event,data:{name:'browser_check',operation_id:id,activity_id:id,arguments:{port:5173},data:{elapsed_ms:100}}}});
    if(!early)ops();
   };
   check('bad',false);check('ok',true);check('foreign',true,'other');check('conflict',true,'conflict','tool.failed');
   send({type:'operations',operations:[]});
   const history=doc.getElementById('activity-finished'),rows=history.querySelectorAll('.activity-item > summary');
   assert.equal(rows.length,4);
   assert.match(rows[0].textContent,/expected text not visible/i);
   assert.match(rows[0].getAttribute('aria-label'),/failed.*expected text not visible/i);
   assert.equal(rows[0].parentElement.dataset.state,'failed');
   assert.equal(rows[0].getAttribute('aria-label').match(/failed/g).length,1);
   assert.ok(rows[0].querySelector('.activity-check-result'));
   assert.match(rows[1].textContent,/Passed/);
   assert.match(rows[2].textContent,/unavailable/i);
   assert.doesNotMatch(rows[3].textContent,/Passed/);
   assert.match(history.querySelector('summary').textContent,/1 failed browser check/);
   assert.doesNotMatch(history.textContent,/PRIVATE/);
  }finally{win.close();}
 }
});

test('older activity pages preserve failures, focus, redaction and scope during new completions',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=id=>send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const tool=(n,kind)=>send({type:'event',event:{kind,run_id:'root',data:{name:'read_file',activity_id:'a'+n,
   arguments:{path:'src/task-'+n+'.js?PRIVATE',content:'PRIVATE'},data:{elapsed_ms:n,offset:1,lines_read:2,has_more:false,raw:'PRIVATE'}}}});
  const finish=n=>{tool(n,'tool.started');tool(n,n===0?'tool.failed':'tool.completed');};
  select('root');
  tool('active','tool.started');
  for(let i=0;i<128;i++)finish(i);
  const history=doc.getElementById('activity-finished'),older=doc.getElementById('activity-earlier');
  assert.equal(doc.querySelectorAll('#activity-running .activity-item').length,1);
  assert.equal(history.querySelectorAll('.activity-item').length,100);
  assert.match(history.querySelector('summary').textContent,/28 earlier/);
  assert.equal(older.hidden,false);
  older.querySelector('summary').click();
  const page=()=>[...older.querySelectorAll('.activity-item')];
  assert.equal(page().length,25);
  assert.match(page()[0].textContent,/task-3\.js/);
  const back=older.querySelector('button');
  back.focus();back.click();
  assert.equal(doc.activeElement,back);
  assert.equal(back.getAttribute('aria-disabled'),'true');
  back.click();assert.equal(page().length,3);
  assert.match(page()[0].textContent,/task-0\.js.*Failed/s);
  assert.match(page()[1].textContent,/Lines 1–2/);
  const first=page()[0].querySelector('summary');
  first.focus();first.click();
  finish(128);finish(0);
  assert.equal(doc.activeElement,first);
  assert.equal(page()[0].open,true);
  assert.equal(page().length,3);
  assert.doesNotMatch(older.textContent,/PRIVATE/);
  assert.equal(older.querySelectorAll('.activity-item[data-state=failed]').length,1);
  assert.match(history.querySelector('summary').textContent,/29 earlier/);
  older.querySelectorAll('button')[1].click();
  assert.match(page()[0].textContent,/task-3\.js/);
  select('other');
  assert.equal(older.hidden,true);assert.equal(page().length,0);
  assert.doesNotMatch(history.textContent,/task-/);
 }finally{win.close();}
});

test('earlier commands reconcile late receipts in place without replaying or stealing focus',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=id=>send({type:'runs',selected:id,runs:[{id,state:'running'}]});
  const emit=(kind,id,data={})=>send({type:'event',event:{run_id:'root',kind,data:{
    name:'run_command',activity_id:'row-'+id,operation_id:id,arguments:{executable:'make',arguments:['PRIVATE']},data}}});
  const receipt=(id,run_id='root',bind=id,review=false)=>({
    run_id,id,tool:'run_process',state:review?'failed':'succeeded',arguments_json:JSON.stringify({profile_id:'make'}),
    result_json:JSON.stringify({operation_id:bind,profile_id:'make',process_tree_retired:true,stdout:'PRIVATE',
     exit_code:review?137:0,elapsed_ms:123,truncated:false,termination:review?'timed_out':'exited',
     ...(review?{output_artifact:{operation_id:id,state:'complete'},
       reconciliation:{acknowledges_possible_side_effects:true,reconciled_unix_ms:420,note:'PRIVATE'}}:{})}),
    reported_tests:{runner:'CTest',total:2,passed:1,failed:1,skipped:0,todo:0}});
  const ops=(...operations)=>send({type:'operations',operations});
  select('root');
  emit('tool.started','first');emit('tool.completed','first',{exit_code:0,elapsed_ms:230});
  emit('tool.started','second');emit('operation.uncertain','second');emit('tool.failed','second');
  emit('tool.started','late');
  // The status snapshot settles all 101 live tools before their events.
  for(let i=0;i<100;i++)emit('tool.started','n'+i);
  send({type:'status',text:'failed'});
  const older=doc.getElementById('activity-earlier');
  older.querySelector('summary').click();
  const [row,second]=older.querySelectorAll('.activity-item');
  const focus=row.querySelector('summary');focus.focus();focus.click();
  ops(receipt('first','foreign'),receipt('first','root','wrong'));
  assert.doesNotMatch(row.textContent,/CTest/);
  const arrive=()=>ops(receipt('first'),receipt('second','root','second',true));
  arrive();arrive();
  const archivedReview=()=>row.querySelector('.activity-command-review');
  assert.ok(archivedReview());
  ops();
  assert.equal(archivedReview(),null);
  assert.equal(doc.activeElement,focus);assert.ok(row.open);
  assert.match(row.textContent,/Exit 0 · 123 ms process.*CTest.*Tests failed/);
  assert.equal(JSON.parse(row.querySelector('pre').textContent).tool_elapsed_ms,230);
  assert.match(second.textContent,/Exit 137.*Timed out/);
  assert.doesNotMatch(older.textContent,/PRIVATE|Uncertain/);
  assert.match(older.querySelector('summary').textContent,/2 failed/);
  const delayed=older.querySelectorAll('.activity-item')[2];
  assert.match(delayed.textContent,/Interrupted/);
  emit('tool.completed','late',{elapsed_ms:620,exit_code:3,stdout:'PRIVATE'});
  emit('tool.completed','late',{elapsed_ms:1,exit_code:0});
  assert.match(delayed.textContent,/Exit 3 · 620 ms total.*Failed/);
  assert.doesNotMatch(delayed.textContent,/PRIVATE/);
  assert.match(older.querySelector('summary').textContent,/3 failed/);
  assert.equal(doc.activeElement,focus);
  assert.equal(doc.querySelectorAll('#activity-running .activity-item').length,0);
  arrive();
  const command=doc.createElement('section');
  command.dataset.operationId='first';doc.getElementById('operations').append(command);
  archivedReview().click();assert.equal(doc.activeElement,command);
  select('other');arrive();
  assert.equal(older.querySelectorAll('.activity-item').length,0);
 }finally{win.close();}
});
test('large catalogues filter locally without selecting a different session or exposing archives',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/'}),win=dom.window,doc=win.document;
 try{
  win.xMindView={postMessage(){assert.fail('filter sent a backend message')}};
  doc.getElementById('workspace-picker').append(new win.Option('Workspace','workspace'));
  const source=doc.getElementById('sessions');
  for(let i=0;i<180;i++){
   const title=i>=177?'Vue helper':'Session '+i,id='catalogue-'+i;
   const option=new win.Option(title,id);
   Object.assign(option.dataset,{sessionId:id,sessionTitle:title,sessionActive:String(i===178)});
   source.append(option);
  }
  source.dataset.archivedSessionIds='["catalogue-179"]';source.dataset.archiveAvailable='true';
  source.value='catalogue-0';let changes=0;source.onchange=()=>changes++;
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const search=doc.querySelector('#session-filter'),running=doc.querySelector('#running-sessions');
  const rows=()=>[...doc.querySelectorAll('.session-row')].map(row=>row.dataset.sessionId);
  const filter=value=>{search.value=value;search.dispatchEvent(new win.Event('input'));};
  assert.equal(rows().length,179);
  search.focus();filter('  VUE helper ');
  assert.equal(doc.activeElement,search);
  assert.deepEqual(rows(),['catalogue-177','catalogue-178']);
  running.click();assert.deepEqual(rows(),['catalogue-178']);
  assert.equal(doc.querySelector('.conversation-link').textContent,'Vue helper');
  assert.match(doc.querySelector('.conversation-link').title,/catalogue-178/);
  filter('catalogue-177');assert.deepEqual(rows(),[]);
  assert.match(doc.querySelector('.empty-session-list').textContent,/matching/i);
  running.click();assert.deepEqual(rows(),['catalogue-177']);
  search.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(rows().length,179);
  assert.equal(source.value,'catalogue-0');assert.equal(changes,0);
  filter('catalogue-178');search.dispatchEvent(new win.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
  assert.equal(doc.activeElement,doc.querySelector('.conversation-link'));
  doc.activeElement.click();assert.equal(changes,1);assert.equal(source.value,'catalogue-178');
  doc.querySelector('.archived-sessions-toggle').click();filter('Vue');
  assert.deepEqual(rows(),['catalogue-179']);
 }finally{dom.window.close();}
});

test('active CTest progress uses complete stdout counters only and retires with the command',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  send({type:'runs',selected:'r',runs:[{id:'r',state:'running'}]});
  let seq=0;
  const event=(kind,operation_id='op',extra={})=>send({type:'event',event:{seq:++seq,run_id:'r',kind,
    data:{operation_id,activity_id:operation_id,name:'run_command',arguments:{executable:'ctest'},...extra}}});
  event('tool.started');event('operation.executing');
  const row=doc.querySelector('#activity-running summary');
  const stream=doc.createElement('section');stream.dataset.operationId='op';
  stream.innerHTML='<details class="process-output"><summary>stdout · 220 retained bytes · UTF-8; controls escaped</summary><pre></pre></details><details class="process-output"><summary>stderr</summary><pre>59/62 Test #59: private ... Passed  1 sec\n</pre></details>';
  doc.getElementById('process-streams').append(stream);
  const output=stream.querySelector('pre');
  output.textContent='  1/62 Test  #1: SECRET_NAME ......   Passed   0.01 sec\n  2/62 Test #2: secret ...';
  event('process.output','other');
  assert.doesNotMatch(row.textContent,/1\/62/);
  event('process.output');
  assert.match(row.textContent,/CTest output · 1\/62/);
  assert.doesNotMatch(row.textContent,/SECRET|private|2\/62|59\/62/);
  output.textContent+='***Failed  0.01 sec\n    Start  3: hidden\n';
  event('process.output');
  assert.match(row.getAttribute('aria-label'),/CTest output · 2\/62/);
  assert.doesNotMatch(row.textContent,/Failed|hidden/);
  output.textContent+='61/62 Test #61: fake ...... Passed   1 sec\n';
  event('process.output');
  assert.doesNotMatch(row.textContent,/61\/62/);
  stream.dataset.outputBytes='90000';
  event('process.progress','op',{output_bytes:90000});
  assert.doesNotMatch(row.textContent,/CTest output/);
  event('run.failed');
  assert.doesNotMatch(doc.getElementById('activity-finished').textContent,/CTest output/);
 }finally{win.close();}
});

test('active Ninja counters stay scoped to validated build stdout and retire on completion',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  let seq=0;
  for(const [id,executable] of [['cm','/opt/homebrew/bin/cmake'],['nj','C:\\bin\\ninja.exe'],['other','echo']]){
   send({type:'runs',selected:id,runs:[{id,state:'running'}]});
   const event=kind=>send({type:'event',event:{seq:++seq,run_id:id,kind,
    data:{operation_id:id,activity_id:id,name:'run_command',arguments:{executable}}}});
   event('tool.started');event('operation.executing');
   const row=doc.querySelector('#activity-running summary');
   const stream=doc.createElement('section');stream.dataset.operationId=id;
   stream.innerHTML='<details class="process-output"><summary>stdout · 120 retained bytes · UTF-8</summary><pre></pre></details><details class="process-output"><summary>stderr · 32 retained bytes · UTF-8</summary><pre>[1/7] SECRET\n</pre></details>';
   doc.getElementById('process-streams').append(stream);
   const show=text=>{stream.querySelector('pre').textContent=text;event('process.output');};
   show('[0/2] Re-checking globbed directories...\n[1/354] Building CXX object PRIVATE\n[2/354] Building');
   if(id==='other'){assert.doesNotMatch(row.textContent,/Ninja output/);event('run.completed');continue;}
   assert.match(row.textContent,/Ninja output · 1\/354/);
   assert.doesNotMatch(row.textContent,/SECRET|PRIVATE|2\/354|1\/7/);
   show('[1/2] Building CXX object path\nwarning\n[2/2] Linking CXX executable target\n');
   assert.match(row.getAttribute('aria-label'),/Ninja output · 2\/2/);
   assert.doesNotMatch(row.textContent,/Success|Completed/);
   for(const invalid of ['[2/2] Linking exe\n','[1/2] test\n[2/3] changed\n','[1/1] test\n[2/1] invalid\n','[1/2] a\n[1/2] b\n']){
    show(invalid);assert.doesNotMatch(row.textContent,/Ninja output/);
   }
   show('[1/2] Building target\n');
   for(const bytes of [45000,46000]){
    stream.dataset.outputBytes=String(bytes);
    send({type:'event',event:{seq:++seq,run_id:id,kind:'process.progress',data:{operation_id:id,output_bytes:bytes}}});
    assert.ok(row.getAttribute('aria-label').includes('Last Ninja step in preview · 1/2 · '+bytes.toLocaleString('en-US')+' bytes observed'));
    assert.doesNotMatch(row.textContent,/Ninja output/);
   }
   event('run.completed');
   assert.doesNotMatch(doc.getElementById('activity-finished').textContent,/Last Ninja step/);
   assert.doesNotMatch(doc.getElementById('activity-finished').textContent,/Ninja output/);
  }
 }finally{win.close();}
});

test('Activity separates latest test results from history by completion sequence and selected run',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=(selected,state='running')=>send({type:'runs',selected,runs:[{id:selected,state}]});
  const event=(seq,id,kind,exit_code,name='run_command')=>send({type:'event',event:{seq,kind,run_id:'r',data:{
   name,activity_id:id,operation_id:id,arguments:{executable:'runner'},data:{exit_code}}}});
  const report=(id,passed,failed,extra={},exit_code=failed?1:0)=>({
   id,run_id:'r',tool:'run_process',state:'succeeded',result_json:JSON.stringify({
    operation_id:id,exit_code,termination:'exited',elapsed_ms:1234,process_tree_retired:true,truncated:false}),
   reported_tests:{runner:'Rust',total:7,passed,failed,skipped:0,todo:0,raw:'PRIVATE',...extra}});
  select('r');
  const panel=doc.querySelector('.activity-tests');
  assert.ok(panel.hidden);
  event(1,'a','tool.started');event(2,'b','tool.started');
  event(4,'a','tool.completed',0);event(3,'b','tool.failed',1);
  const a=report('a',7,0),b=report('b',6,1,{runner:'TAP'});
  send({type:'operations',operations:[a]});
  assert.equal(panel.dataset.result,'passed');
  assert.ok(panel.querySelector('details').hidden);
  send({type:'operations',operations:[a,b]});
  assert.equal(panel.querySelector('strong').textContent,'Rust · 7/7 passed');
  assert.match(panel.textContent,/0 failed · 1.234s/);
  assert.equal(panel.querySelector('li').textContent,'TAP · 6/7 passed · 1 failed · 1.234s · Exit 1');
  assert.ok(!panel.querySelector('details').open);
  event(5,'c','tool.started');event(6,'c','tool.completed',0);
  send({type:'operations',operations:[a,b,report('c',7,1,{},0)]});
  assert.equal(panel.querySelector('strong').textContent,'Rust · 7/7 passed');
  event(7,'d','tool.started');event(8,'d','tool.completed',0);
  send({type:'operations',operations:[report('d',5,0,{skipped:1,cancelled:1})]});
  assert.equal(panel.dataset.result,'partial');
  assert.match(panel.textContent,/1 cancelled · 1 skipped/);
  event(9,'e','tool.started');event(10,'e','tool.completed',0);
  send({type:'operations',operations:[report('e',5,2,{},0)]});
  select('r','completed');
  assert.equal(panel.dataset.result,'failed');
  assert.equal(panel.querySelector('strong').textContent,'Rust · 5/7 passed');
  assert.equal(panel.querySelectorAll('li').length,3);
  assert.doesNotMatch(panel.textContent,/PRIVATE/);
  select('other');
  assert.ok(panel.hidden);
  assert.equal(panel.querySelectorAll('li').length,0);
 }finally{win.close();}
});

test('Activity keeps the last finished command visible while waiting for the model',()=>{
 const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
 try{
  win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
  const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
  const select=(selected,state='running')=>send({type:'runs',selected,runs:[{id:selected,state}]});
  const emit=(seq,kind,id,executable,exit_code)=>send({type:'event',event:{seq,kind,run_id:'root',data:{
   name:'run_command',activity_id:id,operation_id:id,arguments:{executable,arguments:['PRIVATE']},
   data:{exit_code,elapsed_ms:340,stdout:'PRIVATE'}}}});
  select('root');
  const result=doc.getElementById('activity-command-result');
  emit(1,'tool.started','a','ctest');emit(2,'tool.started','b','make');
  assert.ok(result.hidden);
  emit(4,'tool.completed','a','ctest',0);
  emit(3,'tool.failed','b','make',1);
  emit(5,'budget.model_call.started');
  assert.equal(doc.getElementById('activity-now').textContent,'Waiting for model…');
  assert.equal(result.hidden,false);
  assert.equal(result.textContent,'Last command · ctest · Ran · Exit 0 · 340 ms total');
  send({type:'operations',operations:[{id:'a',run_id:'root',tool:'run_process',state:'succeeded',
   result_json:JSON.stringify({operation_id:'a',exit_code:0,termination:'exited',process_tree_retired:true,truncated:false}),
   reported_tests:{runner:'CTest',total:2,passed:1,failed:1,skipped:0,todo:0}}]});
  assert.match(result.textContent,/Tests failed · Exit 0 .*CTest reported 2 tests · 1 passed · 1 failed/);
  assert.doesNotMatch(result.textContent,/PRIVATE/);
  assert.equal(doc.getElementById('activity-finished').open,false);
  select('root','completed');assert.ok(result.hidden);
  select('next');assert.equal(result.textContent,'');
 }finally{win.close();}
});

test('completed Activity restores worker claims even when call IDs repeat',()=>{
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
    win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
    const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
    let seq=0;
    const event=(kind,data)=>send({type:'event',event:{run_id:'root',seq:++seq,kind,data}});
    send({type:'runs',selected:'root',runs:[{id:'root',state:'completed'}]});
    const operations=['first','second'].map((attempt_id,passed)=>{
      const id='op-'+attempt_id,exit_code=1-passed;
      const tool={name:'run_process',activity_id:'root:'+attempt_id+':0',call_id:'repeat',arguments:{}};
      event('tool.started',tool);
      event('worker.process.effect_claimed',{attempt_id,operation_id:id,call_id:tool.call_id});
      event('tool.completed',{...tool,data:{exit_code}});
      return {id,run_id:'root',tool:'run_process',state:'succeeded',result_json:JSON.stringify({
        operation_id:id,exit_code,termination:'exited',process_tree_retired:true,truncated:false}),
        reported_tests:{runner:'Node',total:1,passed,failed:1-passed,skipped:0,todo:0}};
    });
    event('run.completed',{});
    send({type:'operations',operations:operations.reverse()});
    assert.equal(doc.querySelector('.activity-tests strong').textContent,'Node · 1/1 passed');
    assert.equal(doc.querySelector('.activity-tests li').textContent,'Node · 0/1 passed · 1 failed · Exit 1');
    assert.equal(doc.querySelectorAll('.activity-test-counts').length,2);
  }finally{win.close();}
});

test('worker process binds only its own attempt and shows safe local summaries',()=>{
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
    win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
    const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
    let seq=0;
    const event=(kind,data)=>send({type:'event',event:{run_id:'root',seq:++seq,kind,data}});
    send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
    event('tool.started',{activity_id:'root:first:0',call_id:'call',name:'run_process',
      arguments:{profile:'ssh',arguments:['-T','-oBatchMode=yes','-i','PRIVATE','-p','22','user@node-12','grep PRIVATE config; systemctl --user show service']}});
    const card=doc.querySelector('.activity-item');
    assert.match(card.textContent,/node-12 · Inspect service · Search files/);
    assert.doesNotMatch(card.textContent,/PRIVATE|user@|BatchMode/);
    const binding={call_id:'call',operation_id:'op'};
    event('operation.executing',{operation_id:'op',tool:'run_process'});
    event('worker.process.effect_claimed',{...binding,attempt_id:'other'});
    event('operation.uncertain',{operation_id:'op',tool:'run_process'});
    assert.doesNotMatch(card.textContent,/Uncertain/);
    event('worker.process.effect_claimed',{...binding,attempt_id:'first'});
    assert.match(card.textContent,/Uncertain/);
    assert.match(card.textContent,/Check before retrying/);
    event('tool.started',{activity_id:'root:second:0',name:'edit_file',arguments:{path:'main.cpp',content:'PRIVATE'}});
    assert.match(doc.querySelectorAll('.activity-item')[1].textContent,/Edit file/);
    assert.doesNotMatch(doc.querySelectorAll('.activity-item')[1].textContent,/PRIVATE/);
  }finally{win.close();}
});

test('browser peer activity uses the exact worker claim and hides page input',()=>{
  const dom=new JSDOM(browserHtml(),{runScripts:'outside-only',url:'http://localhost/ui/'}),win=dom.window,doc=win.document;
  try{
    win.eval(fs.readFileSync(path.join(__dirname,'../layout.js'),'utf8'));
    const send=data=>win.dispatchEvent(new win.MessageEvent('message',{source:win,origin:win.location.origin,data}));
    const alias='mcp_'+'a'.repeat(48);
    send({type:'runs',selected:'root',runs:[{id:'root',state:'running'}]});
    send({type:'event',event:{run_id:'root',seq:1,kind:'tool.started',data:{activity_id:'root:attempt:0',call_id:'call',name:alias}}});
    const op=(id,action)=>({id,run_id:'root',tool:'mcp_tool',state:'executing',arguments_json:JSON.stringify({
      alias,peer_tool:'browser_use',server_config_id:'browser-1-2-3',arguments_json:JSON.stringify({action,text:'PRIVATE'})})});
    send({type:'operations',operations:[op('a','type'),op('b','click')]});
    const row=doc.querySelector('.activity-item');
    assert.doesNotMatch(row.textContent,/Fill field|Click control|PRIVATE/);
    send({type:'event',event:{run_id:'root',seq:2,kind:'worker.remote.effect_claimed',data:{attempt_id:'attempt',call_id:'call',operation_id:'a'}}});
    assert.match(row.textContent,/Browser · Fill field/);
    assert.doesNotMatch(row.outerHTML,/Click control|PRIVATE/);
  }finally{win.close();}
});

'use strict';
// Browser-only arrangement of the shared view. Existing controllers keep sole
// ownership of workspace/session selection and folder management.
(() => {
  const byId=id=>document.getElementById(id),make=(tag,text,cls)=>{const value=document.createElement(tag);if(text)value.textContent=text;if(cls)value.className=cls;return value;};
  const preference=(key,fallback)=>{try{return localStorage.getItem('xmind.browser.'+key)||fallback;}catch{return fallback;}};
  const savePreference=(key,value)=>{try{localStorage.setItem('xmind.browser.'+key,String(value));}catch{}};
  const folderIcon=(size=22)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:String(size),height:String(size),fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);path.setAttribute('d','M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z M3 10h18');svg.append(path);return svg;};
  const actionIcon=name=>{const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');for(const [key,value]of Object.entries({viewBox:'0 0 24 24',width:'16',height:'16',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);const path=document.createElementNS(ns,'path');path.setAttribute('d',({rename:'m16 3 5 5-12 12H4v-5Z M14 5l5 5',archive:'M4 4h16v4H4z M6 8v12h12V8 M10 12h4',restore:'M4 8h5M4 8V3 M4 8a8 8 0 1 1-1 8',delete:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',settings:'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2'})[name]);svg.append(path);if(name==='settings')for(const radius of [6,2.5]){const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r',String(radius));svg.append(circle);}return svg;};
  const sidebarIcon=side=>{const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.7','aria-hidden':'true'}))svg.setAttribute(key,value);const frame=document.createElementNS(ns,'rect');for(const [key,value] of Object.entries({x:'3',y:'4',width:'18',height:'16',rx:'2'}))frame.setAttribute(key,value);const divider=document.createElementNS(ns,'path');divider.setAttribute('d',side==='left'?'M9 4v16':'M15 4v16');svg.append(frame,divider);return svg;};
  const layout=document.querySelector('.browser-layout'),chat=byId('agent-sidebar'),files=document.querySelector('.runtime-pane');
  if(!layout||!chat||!files)return;
  document.body.classList.add('conversation-layout');
  const folderDialog=byId('workspace-config-dialog'),folderTargets=make('div');folderTargets.hidden=true;
  folderDialog.querySelector(':scope > p:not([id])')?.remove();
  for(const element of [folderDialog.querySelector('label[for="workspace-picker"]'),byId('workspace-picker'),byId('workspace-switch-note'),byId('workspace-membership-note')])if(element)folderTargets.append(element);
  folderDialog.append(folderTargets);byId('workspace-config-title').textContent='Folders';folderDialog.querySelector('.workspace-config-folders h3')?.remove();
  const addFolder=byId('add-workspace-folder'),plus=document.createElementNS('http://www.w3.org/2000/svg','svg'),plusPath=document.createElementNS('http://www.w3.org/2000/svg','path');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','aria-hidden':'true'}))plus.setAttribute(key,value);
  plusPath.setAttribute('d','M12 5v14M5 12h14');plus.append(plusPath);addFolder.replaceChildren(plus);addFolder.setAttribute('aria-label','Add folder');addFolder.title='Add folder';byId('workspace-config-close').before(addFolder);
  const folderList=byId('workspace-config-folders-list');
  const renderFolderRows=()=>{for(const row of folderList.children){if(row.querySelector('.folder-item-icon'))continue;const name=row.querySelector('strong'),path=row.querySelector('small');if(!name||!path)continue;
    const icon=make('span',undefined,'folder-item-icon');icon.append(folderIcon());
    const info=make('div',undefined,'folder-item-info');row.title=path.textContent;info.append(name,path);row.append(icon,info);
  }};
  new MutationObserver(renderFolderRows).observe(folderList,{childList:true,subtree:true});renderFolderRows();
  function setupStorage(dialog){
    const storage=make('section');storage.id='storage-settings';
    const location=make('code'),dest=make('input'),browse=make('button','Browse…'),move=make('button','Review move'),cancel=make('button','Cancel'),status=make('p');
    location.id='storage-current';
    dest.type='text';dest.id='storage-destination';dest.autocomplete='off';dest.maxLength=155;
    dest.placeholder='Full path to a new folder';
    const label=make('label','New data folder');label.htmlFor=dest.id;
    for(const action of [move,browse,cancel])action.type='button';
    const field=make('div',undefined,'storage-field');field.append(dest,browse);
    const actions=make('div',undefined,'storage-actions');actions.append(move,cancel);
    const inventory=make('ul');inventory.id='storage-inventory';inventory.hidden=true;
    status.setAttribute('role','status');
    storage.append(make('h3','Storage'),make('p','Current data folder'),location,
      make('p','Sessions, history, settings and encrypted credentials move together for all workspaces. Project files stay where they are. The runtime and workspace index stay in the original location.'),
      label,field,status,inventory,actions);
    dialog.append(storage);
    let review,busy=false,previewId=0;
    function updateStorage(){
      const current=dialog.dataset.storage;
      location.textContent=current||'Storage controls are unavailable for this server.';
      if(review&&review.from!==current&&!busy){review=null;status.textContent='The folder changed. Review the new location.';}
      dest.disabled=browse.disabled=!current||busy||!!review;
      move.disabled=busy||!current||!dest.value.trim()||dest.value.trim()===current;
      move.textContent=busy?(review?'Moving…':'Checking…'):review?'Move data':'Review move';
      inventory.hidden=!review;
      if(!review)inventory.replaceChildren();
      cancel.hidden=!review||busy;
    }
    new MutationObserver(updateStorage).observe(dialog,{attributes:true,attributeFilter:['data-storage']});
    dest.oninput=()=>{status.textContent='';updateStorage();};
    cancel.onclick=()=>{review=null;status.textContent='';updateStorage();};
    dialog.addEventListener('close',()=>{++previewId;if(!busy||!review)cancel.onclick();});
    async function postStorage(operation,payload){
      const response=await fetch('/ui/workspaces/'+operation,{method:'POST',headers:{'Content-Type':'application/json'},
        credentials:'same-origin',redirect:'error',body:JSON.stringify(payload)});
      const result=await response.json();
      if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:'Could not save the new location. Check the folder and available space.');
      return result;
    }
    browse.onclick=async()=>{
      browse.disabled=true;
      try{
        const result=await postStorage('pick',{});
        if(result.root&&!result.cancelled){dest.value=result.root.replace(/[\\/]$/,'')+'\\xMind';dest.oninput();}
      }catch(error){status.textContent=error.message;}
      finally{updateStorage();}
    };
    move.onclick=async()=>{
      if(busy)return;
      if(!review){
        const from=dialog.dataset.storage,to=dest.value.trim(),request=++previewId;
        busy=true;updateStorage();status.textContent='Checking which databases will move…';
        try{
          const result=await postStorage('storage',{from,to,confirmation:''});
          if(request!==previewId)return;
          if(from!==dialog.dataset.storage)throw new Error('The current folder changed. Review the move again.');
          if(typeof result.confirmation!=='string'||!result.confirmation||!Array.isArray(result.workspaces)||
             result.workspaces.some(item=>typeof item?.name!=='string'||typeof item.root!=='string')||
             typeof result.shared_models!=='boolean'||(!result.shared_models&&!result.workspaces.length))
            throw new Error('The server could not confirm which databases will move.');
          for(const item of result.workspaces){
            const row=make('li');row.append(make('strong',item.name),make('code',item.root));inventory.append(row);
          }
          if(result.shared_models)inventory.append(make('li','Shared models and encrypted provider keys'));
          status.textContent='Move these items to '+to+'? xMind will verify the copy and keep the original for recovery.';
          review={from,to,confirmation:result.confirmation};
        }catch(error){if(request===previewId)status.textContent=error.message;}
        finally{busy=false;updateStorage();}
        return;
      }
      busy=true;updateStorage();status.textContent='Copying and checking workspace databases…';
      try{
        const result=await postStorage('storage',review);
        if(!result.storage)throw new Error('Check the current location before trying again.');
        dialog.dataset.storage=result.storage;dest.value='';
        status.textContent='Data moved. You can keep working. The recovery copy remains in '+review.from+'.';
      }catch(error){status.textContent=error.message;}
      finally{busy=false;review=null;updateStorage();}
    };
    updateStorage();
  }
  // Keep the existing forms and their credential handling. The browser supplies
  // the navigation and a place to finish model selection inside the dialog.
  function setupSettings(){
    const dialog=byId('provider-settings'),form=byId('provider-form');
    dialog.dataset.modelPreview='true';
    const heading=form.querySelector('.settings-heading'),body=make('div',undefined,'settings-body');
    const nav=make('div',undefined,'settings-tabs'),tabs=[],panes=[];
    nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Settings categories');
    nav.setAttribute('aria-orientation','vertical');
    body.append(nav);dialog.prepend(heading,body);
    function selectPane(index,focus=false){
      tabs.forEach((tab,i)=>{
        tab.tabIndex=i===index?0:-1;
        tab.setAttribute('aria-selected',String(i===index));
        panes[i].hidden=i!==index;
      });
      if(focus)tabs[index].focus();
    }
    setupStorage(dialog);
    for(const [title,id] of [['Models','provider-form'],['Connections','connection-settings'],['MCP','mcp-settings'],['Storage','storage-settings'],['About','settings-info']]){
      const index=tabs.length,tab=make('button',title),pane=make('div',undefined,'settings-pane');
      tab.type='button';tab.id='settings-tab-'+id;pane.id='settings-pane-'+id;
      tab.setAttribute('role','tab');tab.setAttribute('aria-controls',pane.id);
      pane.setAttribute('role','tabpanel');pane.setAttribute('aria-labelledby',tab.id);
      tab.onclick=()=>selectPane(index);
      tab.onkeydown=event=>{
        const end=tabs.length-1;
        const next={ArrowUp:index?index-1:end,ArrowDown:index===end?0:index+1,Home:0,End:end}[event.key];
        if(typeof next==='number'){event.preventDefault();selectPane(next,true);}
      };
      tabs.push(tab);panes.push(pane);nav.append(tab);pane.append(byId(id));body.append(pane);
    }
    selectPane(0);
    const about=byId('settings-info');
    about.before(make('h3','About xMind'),make('p','xMind runs on your computer. Conversations and workspace settings are saved locally.'));
    about.textContent='Provider keys are encrypted in your local profile. Model requests go to the provider you select.';
    const bar=make('div',undefined,'mcp-heading'),add=make('button','+ Profile');
    add.id='provider-add';add.type='button';bar.append(make('h3','Models'),add);form.prepend(bar);
    const profiles=byId('provider-profile'),provider=byId('provider-name'),key=byId('provider-key');
    const note=byId('settings-status'),fetch=byId('settings-save');
    byId('provider-key-status').classList.add('redundant-setting-note');
    const providerLabel=form.querySelector('label[for="provider-name"]');
    if(providerLabel)providerLabel.textContent='Provider';
    form.querySelector(':scope > p.hint:last-child')?.remove();
    const fields=make('div',undefined,'settings-selection'),label=make('label','Model');
    const model=make('select'),save=make('button','Save and use model','primary');
    model.id='settings-model';label.htmlFor=model.id;save.type='button';save.id='settings-apply';
    fields.hidden=true;fields.append(label,model,save);form.append(fields);
    let serial=0,pending;
    function resetSelection(){
      pending=undefined;model.disabled=false;fields.hidden=true;model.replaceChildren();delete note.dataset.state;
    }
    const profileControls=byId('profile-controls');
    const syncAdd=()=>{add.hidden=profileControls.hidden;add.disabled=!profiles.value;};
    new MutationObserver(syncAdd).observe(profileControls,{attributes:true,childList:true,subtree:true});
    syncAdd();
    add.onclick=()=>{
      profiles.value='';profiles.dispatchEvent(new Event('change',{bubbles:true}));provider.focus();
    };
    profiles.addEventListener('change',()=>{resetSelection();syncAdd();});
    provider.addEventListener('change',resetSelection);
    byId('profile-use').addEventListener('click',resetSelection);
    key.addEventListener('input',()=>{
      if(!fields.hidden){resetSelection();note.textContent='Fetch models again to use the new key.';}
    });
    form.addEventListener('submit',resetSelection);
    dialog.addEventListener('close',()=>{resetSelection();selectPane(0);});
    dialog.addEventListener('settings-section',event=>{
      const index=panes.findIndex(pane=>pane.contains(event.detail));
      selectPane(index<0?0:index);syncAdd();
    });
    dialog.addEventListener('models-fetched',event=>{
      event.preventDefault();
      if(event.detail){
        const placeholder=new Option('Choose a model','');
        placeholder.disabled=true;
        model.replaceChildren(placeholder,...event.detail.ids.map(id=>new Option(id,id)));
        model.value=event.detail.ids.includes(event.detail.model)?event.detail.model:'';
      }else{
        // Older single-provider backends expose discovery through the footer.
        const source=byId('model');
        model.replaceChildren(...Array.from(source.options,option=>option.cloneNode(true)));
        model.value=source.value;
      }
      save.disabled=!model.value;fields.hidden=false;
      const count=Array.from(model.options).filter(option=>!option.disabled).length;
      note.dataset.state='ready';
      note.textContent='Fetched '+count+(count===1?' model.':' models.')+' Choose a model and save to use it.';
      if(!panes[0].hidden)model.focus();
    });
    model.onchange=()=>{save.disabled=!model.value;};
    save.onclick=()=>{
      if(!model.value||pending||fields.hidden||fetch.disabled)return;
      pending=++serial;save.disabled=true;model.disabled=true;delete note.dataset.state;
      note.textContent='Saving model…';
      window.xMindView.postMessage({type:'model',id:model.value,settingsTicket:pending});
    };
    window.addEventListener('message',event=>{
      if(event.source!==window||event.origin!==location.origin||!dialog.open)return;
      const message=event.data;
      if(message?.type==='provider-clear'||(message?.type==='settings-state'&&!message.busy&&!message.complete&&!message.activeLookup)){
        resetSelection();return;
      }
      if(message?.type!=='settings-model-result'||!pending||pending!==message.settingsTicket)return;
      if(message.saved){resetSelection();dialog.close();return;}
      if(message.reason==='busy'){
        pending=undefined;model.disabled=false;save.disabled=!model.value;
        note.textContent='A run is active in this workspace. Wait for it to finish, then save again.';
      }else{
        resetSelection();
        note.textContent=message.reason==='session'?'Profile saved. The conversation changed before the model could be applied. Refresh the conversation and choose the model again.':
          message.reason==='changed'?'Provider or conversation settings changed. Refresh and fetch models again.':
          'Could not save the model. Check the profile and fetch models again.';
      }
      note.dataset.state='error';
    });
  }
  setupSettings();
  const gitDetails=document.querySelector('.workspace-git-details');
  if(gitDetails){const actions=make('div',undefined,'workspace-actions');for(const id of ['workspace-vcs-status','workspace-vcs-init'])if(byId(id))actions.append(byId(id));gitDetails.querySelector('summary').after(actions);}
  const status=byId('status'),compactStatus=()=>{status.hidden=['Ready','completed','queued','running','paused'].includes(status.textContent.trim());};
  new MutationObserver(compactStatus).observe(status,{childList:true,subtree:true,characterData:true});compactStatus();
  const navigation=make('aside',undefined,'workspace-navigation');navigation.id='workspace-navigation';navigation.setAttribute('aria-label','Workspaces and conversations');
  const heading=make('header'),title=make('strong','Workspaces'),add=make('button','＋');add.type='button';add.setAttribute('aria-label','Add workspace');add.title='Create workspace from a folder';add.onclick=()=>byId('add-workspace').click();heading.append(title,add);navigation.append(heading);
  const list=make('nav');list.id='workspace-conversations';list.setAttribute('aria-label','Workspace conversations');navigation.append(list);
  const filters=make('div',undefined,'session-filters');
  const search=make('input'),running=make('button','Running');
  search.id='session-filter';search.type='search';search.placeholder='Find session';search.autocomplete='off';
  search.setAttribute('aria-label','Find sessions by title or ID in expanded workspaces');
  search.setAttribute('aria-controls',list.id);
  running.id='running-sessions';running.type='button';running.title='Show only running sessions';
  running.setAttribute('aria-controls',list.id);running.setAttribute('aria-pressed','false');
  filters.append(search,running);list.before(filters);
  layout.prepend(navigation);
  const inspector=make('aside',undefined,'context-inspector');inspector.id='context-inspector';inspector.setAttribute('aria-label','Workspace details');
  const controls=make('header',undefined,'inspector-controls'),tabs=make('div');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Workspace detail views');
  const close=make('button','×');close.type='button';close.setAttribute('aria-label','Hide details');
  const panels=make('div',undefined,'inspector-panels'),activity=make('section');activity.id='inspector-activity';activity.setAttribute('role','tabpanel');activity.setAttribute('aria-labelledby','details-activity');
  files.id='inspector-files';files.setAttribute('role','tabpanel');files.setAttribute('aria-labelledby','details-files');
  const selection=make('details',undefined,'inspector-run');selection.append(make('summary','Run details'));for(const id of ['run-picker','run-context','context-view'])if(byId(id))selection.append(byId(id));activity.append(selection,byId('run-activity'));
  activity.prepend(document.querySelector('.conversation-tools'));
  const agentSettings=make('details',undefined,'agent-settings');agentSettings.append(make('summary','Agent settings'));for(const id of ['skills-view','agent-picker','workflow-picker'])if(byId(id))agentSettings.append(byId(id));activity.append(agentSettings);
  const changes=make('section');changes.id='inspector-changes';changes.setAttribute('role','tabpanel');changes.setAttribute('aria-labelledby','details-changes');
  if(gitDetails){gitDetails.open=true;changes.append(gitDetails);}
  changes.prepend(byId('workspace-vcs-state'));changes.append(byId('browser-review'));
  files.querySelector('.workspace-heading').hidden=true;files.querySelector('.file-tree-heading').remove();
  const canvas=byId('workspace-canvas'),filePreview=files.querySelector('.file-preview'),back=make('button','←');back.type='button';back.setAttribute('aria-label','Back to files');back.title='Back to files';
  back.onclick=()=>{canvas.dataset.preview='false';byId('workspace-find-query').focus();};filePreview.querySelector('header').prepend(back);
  window.addEventListener('workspace-file-preview',()=>{canvas.dataset.preview='true';});
  new MutationObserver(()=>{if(canvas.hidden)canvas.dataset.preview='false';}).observe(canvas,{attributes:true,attributeFilter:['hidden']});
  const filesEmpty=make('p','Workspace files will appear when the workspace is ready.','inspector-empty');files.append(filesEmpty);
  const syncFilesEmpty=()=>filesEmpty.hidden=!canvas.hidden;new MutationObserver(syncFilesEmpty).observe(canvas,{attributes:true,attributeFilter:['hidden']});syncFilesEmpty();
  selection.prepend(activity.querySelector('.conversation-tools'));activity.append(selection,agentSettings);
  activity.querySelector('#events').parentElement.querySelector('summary').textContent='Diagnostic log';
  const terminalPanel=byId('browser-terminal-panel');inspector.append(terminalPanel);
  const metricsPanel=make('section');metricsPanel.id='inspector-metrics';metricsPanel.setAttribute('role','tabpanel');metricsPanel.setAttribute('aria-labelledby','details-metrics');
  panels.append(files,changes,activity,metricsPanel);inspector.prepend(controls,panels);layout.append(inspector);
  const toggle=make('button',undefined,'sidebar-toggle');toggle.append(sidebarIcon('right'));toggle.id='details-toggle';toggle.type='button';toggle.setAttribute('aria-label','Toggle right sidebar');toggle.setAttribute('aria-controls',inspector.id);toggle.setAttribute('aria-expanded','true');toggle.title='Hide right sidebar';
  const leftToggle=make('button',undefined,'sidebar-toggle');leftToggle.append(sidebarIcon('left'));leftToggle.id='workspace-toggle';leftToggle.type='button';leftToggle.setAttribute('aria-label','Toggle left sidebar');leftToggle.setAttribute('aria-controls',navigation.id);leftToggle.setAttribute('aria-expanded','true');leftToggle.title='Hide left sidebar';
  const toolbar=document.querySelector('.browser-bar');toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Global toolbar');
  toolbar.prepend(leftToggle);
  const context=make('div',undefined,'header-context'),workspaceContext=make('button',undefined,'header-workspace'),separator=make('span','/','header-context-separator'),sessionContext=make('button',undefined,'header-session'),sessionLabel=make('span',undefined,'header-session-label');
  workspaceContext.id='current-workspace';workspaceContext.type='button';workspaceContext.setAttribute('aria-label','Workspace settings');workspaceContext.onclick=()=>byId('workspace-config-open').click();
  sessionContext.id='current-session';sessionContext.type='button';sessionContext.setAttribute('aria-label','Rename current session');sessionContext.onclick=()=>byId('rename').click();
  const renameIcon=byId('rename').querySelector('svg').cloneNode(true);sessionContext.append(sessionLabel,renameIcon);context.append(workspaceContext,separator,sessionContext);toolbar.querySelector('strong').after(context);
  if(byId('settings'))toolbar.append(byId('settings'));toolbar.append(toggle);
  const terminalButton=make('button',undefined,'sidebar-toggle'),terminalSource=byId('workspace-terminal-toggle');terminalButton.id='global-terminal-toggle';terminalButton.type='button';terminalButton.setAttribute('aria-label','Toggle terminal');terminalButton.title='Terminal';
  terminalButton.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 5 7 7-7 7m10 0h7"/></svg>';
  terminalButton.onclick=()=>terminalSource.click();const syncTerminal=()=>{terminalButton.disabled=terminalSource.disabled;terminalButton.setAttribute('aria-pressed',String(terminalSource.getAttribute('aria-pressed')==='true'));};new MutationObserver(syncTerminal).observe(terminalSource,{attributes:true,attributeFilter:['disabled','aria-pressed']});syncTerminal();
  toolbar.querySelector('.local-node')?.remove();
  // Connection lifecycle is automatic. Retain controller targets offscreen so
  // restoring a local session cannot reintroduce manual connection controls.
  const connectionTargets=make('div');connectionTargets.hidden=true;
  for(const id of ['connect-view','disconnect-view','refresh'])if(byId(id))connectionTargets.append(byId(id));toolbar.append(connectionTargets);
  // Workspace creation belongs to the sidebar +. The existing controller keeps
  // its command target, while workspace settings only manage existing folders.
  byId('add-workspace').hidden=true;document.querySelector('.conversation-header').hidden=true;
  const leftDivider=make('div',undefined,'pane-divider'),rightDivider=make('div',undefined,'pane-divider');leftDivider.id='workspace-divider';rightDivider.id='details-divider';
  navigation.after(leftDivider);inspector.before(rightDivider);
  leftToggle.onclick=()=>{navigation.hidden=!navigation.hidden;leftDivider.hidden=navigation.hidden;leftToggle.setAttribute('aria-expanded',String(!navigation.hidden));leftToggle.title=navigation.hidden?'Show left sidebar':'Hide left sidebar';};
  const resize=(divider,pane,variable,min,max,reversed=false)=>{
    const current=()=>Math.round(pane.getBoundingClientRect().width);
    const set=value=>{const other=reversed?navigation:inspector,available=layout.getBoundingClientRect().width-(other.hidden?0:other.getBoundingClientRect().width)-290;const limit=Math.max(min,Math.min(max,available));const width=Math.max(min,Math.min(limit,value));layout.style.setProperty(variable,width+'px');divider.setAttribute('aria-valuenow',String(Math.round(width)));};
    divider.tabIndex=0;divider.setAttribute('role','separator');divider.setAttribute('aria-orientation','vertical');divider.setAttribute('aria-label',reversed?'Resize details panel':'Resize workspace sidebar');divider.setAttribute('aria-valuemin',String(min));divider.setAttribute('aria-valuemax',String(max));divider.setAttribute('aria-valuenow',String(current()));
    let drag;
    divider.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();drag={x:event.clientX,width:current()};divider.setPointerCapture(event.pointerId);divider.classList.add('dragging');};
    divider.onpointermove=event=>{if(drag)set(drag.width+(event.clientX-drag.x)*(reversed?-1:1));};
    const end=()=>{if(drag&&reversed)savePreference('details.width',current());drag=undefined;divider.classList.remove('dragging');};divider.onpointerup=end;divider.onpointercancel=end;divider.onlostpointercapture=end;
    divider.onkeydown=event=>{const step=event.shiftKey?32:12;if(event.key==='Home'){event.preventDefault();set(min);}else if(event.key==='End'){event.preventDefault();set(max);}else if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();set(current()+(event.key==='ArrowRight'?step:-step)*(reversed?-1:1));}else return;if(reversed)savePreference('details.width',current());};
    if(reversed){const saved=Number(preference('details.width',''));if(saved>=min&&saved<=max)set(saved);}
  };
  resize(leftDivider,navigation,'--workspace-pane-width',140,360);resize(rightDivider,inspector,'--details-pane-width',240,640,true);
  let selected='files';
  const panelNames=['files','changes','activity','metrics'];
  const choose=name=>{selected=panelNames.includes(name)?name:'files';for(const panel of [files,changes,activity,metricsPanel])panel.hidden=panel.id!=='inspector-'+selected;if(selected==='activity')byId('run-activity').open=true;for(const button of tabs.children){button.setAttribute('aria-selected',String(button.dataset.panel===selected));button.tabIndex=button.dataset.panel===selected?0:-1;}inspector.hidden=false;rightDivider.hidden=false;toggle.setAttribute('aria-expanded','true');toggle.title='Hide right sidebar';savePreference('details.tab',selected);};
  for(const [name,label] of [['files','Files'],['changes','Changes'],['activity','Activity'],['metrics','Metrics']]){const tab=make('button',label);tab.type='button';tab.id='details-'+name;tab.dataset.panel=name;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','inspector-'+name);tab.onclick=()=>choose(name);tab.onkeydown=event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const index=panelNames.indexOf(name),next=event.key==='Home'?'files':event.key==='End'?panelNames.at(-1):panelNames[(index+(event.key==='ArrowRight'?1:panelNames.length-1))%panelNames.length];choose(next);byId('details-'+next).focus();}};tabs.append(tab);}
  controls.append(tabs,terminalButton,close);
  const overlay=window.matchMedia?.('(max-width:850px)');
  const hideInspector=()=>{
    inspector.hidden=true;rightDivider.hidden=true;
    toggle.setAttribute('aria-expanded','false');toggle.title='Show right sidebar';
  };
  close.onclick=()=>{hideInspector();toggle.focus();};
  toggle.onclick=()=>{if(inspector.hidden)choose(selected);else close.click();};
  choose(preference('details.tab','files'));
  if(overlay?.matches)hideInspector();
  overlay?.addEventListener('change',event=>{
    if(event.matches&&!inspector.hidden){
      const focused=inspector.contains(document.activeElement);
      hideInspector();
      if(focused)toggle.focus();
    }
  });
  // Approval review reveals its actual controls even when details were hidden.
  byId('approval-review').addEventListener('click',()=>choose('activity'));
  // Failure details live in the conversation. An overlay would cover them.
  byId('failure-review').addEventListener('click',()=>{
    if(overlay?.matches)hideInspector();
    else choose('activity');
  });
  document.addEventListener('keydown',event=>{if(['Tab','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))navigation.classList.add('keyboard-navigation');},{capture:true});
  document.addEventListener('pointerdown',()=>navigation.classList.remove('keyboard-navigation'),{capture:true});
  const originalSessions=byId('sessions');originalSessions.classList.add('navigation-source');
  let showArchived=false,archiveWorkspace,pendingAction;
  const archiveToggle=make('button','Archived sessions','archived-sessions-toggle');archiveToggle.type='button';archiveToggle.hidden=true;archiveToggle.onclick=()=>{showArchived=!showArchived;running.setAttribute('aria-pressed','false');refresh();};navigation.append(archiveToggle);
  const sessionNotice=make('p',undefined,'session-action-notice');sessionNotice.hidden=true;sessionNotice.setAttribute('role','status');navigation.append(sessionNotice);
  const actionDialog=make('dialog',undefined,'session-action-dialog'),actionForm=make('form'),actionHeading=make('h2'),actionClose=make('button','×','session-action-close'),actionLabel=make('label','Name'),actionInput=make('input'),actionDescription=make('p'),actionError=make('p',undefined,'session-action-error'),actionButtons=make('div',undefined,'session-action-buttons'),actionCancel=make('button','Cancel'),actionSave=make('button','Save');
  actionDialog.id='session-action-dialog';actionHeading.id='session-action-heading';actionDialog.setAttribute('aria-labelledby',actionHeading.id);actionInput.id='session-action-name';actionInput.maxLength=256;actionInput.autocomplete='off';actionLabel.htmlFor=actionInput.id;actionClose.type='button';actionClose.setAttribute('aria-label','Close session action');actionCancel.type='button';actionSave.type='submit';actionError.setAttribute('role','alert');actionButtons.append(actionCancel,actionSave);actionForm.append(actionHeading,actionClose,actionLabel,actionInput,actionDescription,actionError,actionButtons);actionDialog.append(actionForm);document.body.append(actionDialog);
  const closeActionDialog=()=>{if(!pendingAction){actionDialog.close();actionInput.value='';[...list.querySelectorAll('.session-row')].find(row=>row.dataset.sessionId===actionDialog.dataset.sessionId)?.querySelector('.conversation-link')?.focus();}};actionClose.onclick=closeActionDialog;actionCancel.onclick=closeActionDialog;actionDialog.oncancel=event=>{event.preventDefault();closeActionDialog();};
  const sendSessionAction=(target,action,title)=>{pendingAction={...target,action};actionSave.disabled=true;actionCancel.disabled=true;actionClose.disabled=true;actionInput.disabled=true;sessionNotice.hidden=true;window.xMindView.postMessage({type:'sidebar-session-action',id:target.id,action,...(action==='rename'?{title,expected_title:target.title}:{})});};
  const chooseSessionAction=(target,action)=>{
    if(!target)return;
    if(action==='archive'||action==='restore'){sendSessionAction(target,action);return;}
    actionDialog.dataset.action=action;actionDialog.dataset.sessionId=target.id;actionDialog.dataset.expectedTitle=target.title;
    actionHeading.textContent=action==='rename'?'Rename session':'Delete session?';actionLabel.hidden=actionInput.hidden=action!=='rename';actionDescription.hidden=action==='rename';actionDescription.textContent='Delete “'+(target.displayTitle||target.title)+'”? You won’t be able to restore it from the app.';actionInput.value=target.title;actionInput.disabled=false;actionError.hidden=true;actionError.textContent='';actionSave.textContent=action==='rename'?'Save':'Delete';actionSave.classList.toggle('danger',action==='delete');actionSave.disabled=actionCancel.disabled=actionClose.disabled=false;actionDialog.showModal();(action==='rename'?actionInput:actionCancel).focus();
  };
  actionForm.onsubmit=event=>{event.preventDefault();if(pendingAction)return;const action=actionDialog.dataset.action,title=actionInput.value.trim();if(action==='rename'&&!title){actionError.hidden=false;actionError.textContent='Enter a session name.';return;}sendSessionAction({id:actionDialog.dataset.sessionId,title:actionDialog.dataset.expectedTitle},action,title);};
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin)return;const result=event.data;if(!pendingAction||!['sidebar-session-result','session-delete-result'].includes(result?.type)||result.id!==pendingAction.id)return;
    const operation=pendingAction;pendingAction=undefined;actionSave.disabled=actionCancel.disabled=actionClose.disabled=actionInput.disabled=false;refresh();
    if(result.success){actionDialog.close();sessionNotice.hidden=false;sessionNotice.textContent=operation.action==='archive'?'Session archived. Open Archived sessions to restore it.':operation.action==='restore'?'Session restored.':operation.action==='delete'?'Session deleted.':'Session renamed.';}
    else if(actionDialog.open){actionError.hidden=false;actionError.textContent=result.text||'The session could not be updated.';}
    else{sessionNotice.hidden=false;sessionNotice.textContent=result.text||'The session could not be updated.';}
    if(result.success)queueMicrotask(()=>{const target=[...list.querySelectorAll('.session-row')].find(row=>row.dataset.sessionId===operation.id)?.querySelector('.conversation-link')||(!archiveToggle.hidden?archiveToggle:list.querySelector('.conversation-link'));target?.focus();});
  });
  const sessionCatalogues=new Map();let sourceWorkspaceId=byId('workspace-picker').value||undefined,navigationSignature,defaultExpanded=false;
  let savedExpanded;try{savedExpanded=JSON.parse(preference('workspace.expanded','null'));}catch{}
  const expandedWorkspaces=new Set(Array.isArray(savedExpanded)?savedExpanded.filter(id=>typeof id==='string').slice(0,256):[]);
  const saveExpanded=()=>savePreference('workspace.expanded',JSON.stringify([...expandedWorkspaces]));
  const requestSessions=(id,force=false)=>{
    const existing=sessionCatalogues.get(id);if(existing?.loading||existing&&!force)return;
    sessionCatalogues.set(id,{options:[],archived:new Set(),...existing,loading:true,error:undefined});
    queueMicrotask(()=>window.xMindView?.postMessage({type:'workspace-session-list',workspace_id:id}));
  };
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin)return;const message=event.data;
    if(message?.type==='sessions'){sourceWorkspaceId=message.workspace_id;queueMicrotask(refresh);return;}
    if(message?.type!=='workspace-session-catalogue'||![...byId('workspace-picker').options].some(option=>option.value===message.workspace_id))return;
    const old=sessionCatalogues.get(message.workspace_id);
    if(message.error)sessionCatalogues.set(message.workspace_id,{options:[],archived:new Set(),...old,loading:false,error:message.error});
    else sessionCatalogues.set(message.workspace_id,{options:message.sessions.map(item=>({value:item.id,textContent:item.title,dataset:{sessionId:item.id,sessionTitle:item.title,sessionActive:String(item.active)}})),archived:new Set(message.sessions.filter(item=>item.archived).map(item=>item.id)),archiveAvailable:message.archive_capability===true,loading:false});
    refresh();
  });
  const refresh=()=>{
    const picker=byId('workspace-picker'),active=picker.value;if(archiveWorkspace!==active){showArchived=false;archiveWorkspace=active;search.value='';running.setAttribute('aria-pressed','false');sessionNotice.hidden=true;}
    const switching=byId('workspace-control').dataset.switching==='true';navigation.setAttribute('aria-busy',String(switching));
    if(!defaultExpanded&&active){defaultExpanded=true;if(!Array.isArray(savedExpanded))expandedWorkspaces.add(active);}
    if(sourceWorkspaceId===active&&!switching)sessionCatalogues.set(active,{options:[...originalSessions.options].filter(option=>option.dataset.sessionId).map(option=>({value:option.value,textContent:option.textContent,dataset:{...option.dataset}})),archived:new Set(JSON.parse(originalSessions.dataset.archivedSessionIds||'[]')),archiveAvailable:originalSessions.dataset.archiveAvailable==='true',loading:false});
    for(const id of expandedWorkspaces)if([...picker.options].some(option=>option.value===id)&&!sessionCatalogues.has(id))requestSessions(id);
    const query=search.value.trim().toLowerCase(),onlyRunning=running.getAttribute('aria-pressed')==='true';
    running.hidden=showArchived;
    const signature=JSON.stringify([active,switching,showArchived,query,onlyRunning,[...expandedWorkspaces],[...sessionCatalogues].map(([id,value])=>[id,value.options,[...value.archived],value.loading,value.error]),!!pendingAction,byId('add-workspace').disabled,byId('workspace-config-open').disabled,byId('rename').disabled,byId('rename').hidden,originalSessions.value,originalSessions.dataset.archivedSessionIds,originalSessions.dataset.archiveAvailable,[...picker.options].map(option=>[option.value,option.textContent,option.title,option.dataset.workspaceName])]);
    if(signature===navigationSignature)return;navigationSignature=signature;
    const focused=document.activeElement,focusedSession=focused.closest('.session-row')?.dataset.sessionId,focusedSessionWorkspace=focused.closest('.session-row')?.dataset.workspaceId,focusedWorkspace=focused.closest('.workspace-row')?.querySelector('.workspace-toggle')?.dataset.workspaceId,focusedAction=focused.dataset.action,workspaceAction=focused.classList.contains('workspace-new-session')?'new':focused.classList.contains('workspace-configure')?'configure':focused.classList.contains('workspace-disclosure')?'expand':'select';
    list.replaceChildren();add.disabled=byId('add-workspace').disabled;
    const archived=new Set(JSON.parse(originalSessions.dataset.archivedSessionIds||'[]')),archiveCount=[...originalSessions.options].filter(item=>archived.has(item.value)).length;archiveToggle.hidden=originalSessions.dataset.archiveAvailable!=='true'||(!showArchived&&archiveCount===0);archiveToggle.textContent='Archived sessions ('+archiveCount+')';archiveToggle.setAttribute('aria-pressed',String(showArchived));
    const workspace=picker.selectedOptions[0],session=sourceWorkspaceId===active?originalSessions.selectedOptions[0]:undefined;
    workspaceContext.textContent=switching?'Switching workspace…':workspace?.dataset.workspaceName||workspace?.textContent||'Workspace';workspaceContext.title=workspaceContext.textContent;workspaceContext.disabled=switching||byId('workspace-config-open').disabled;
    sessionLabel.textContent=session?.dataset.sessionTitle||session?.textContent||'New session';sessionContext.title=sessionLabel.textContent;sessionContext.disabled=switching||byId('rename').disabled||byId('rename').hidden;
    for(const option of picker.options){
      const name=option.dataset.workspaceName||option.textContent;
      const group=make('section',undefined,'workspace-group'),row=make('div',undefined,'workspace-row'),select=make('button',undefined,'workspace-toggle'),configure=make('button',undefined,'workspace-configure');configure.append(actionIcon('settings'));
      const icon=folderIcon(18);icon.classList.add('workspace-folder-icon');const label=make('span',name,'workspace-name'),chevron=document.createElementNS('http://www.w3.org/2000/svg','svg'),arrow=document.createElementNS('http://www.w3.org/2000/svg','path');for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'12',height:'12',fill:'none',stroke:'currentColor','stroke-width':'1.8','aria-hidden':'true'}))chevron.setAttribute(key,value);arrow.setAttribute('d','m9 5 7 7-7 7');chevron.append(arrow);chevron.classList.add('workspace-chevron');select.append(icon,label,chevron);
      const expanded=expandedWorkspaces.has(option.value),title=make('div',undefined,'workspace-title'),disclosure=make('button',undefined,'workspace-disclosure');
      select.removeChild(chevron);select.type='button';select.disabled=switching&&option.value!==active;select.setAttribute('aria-busy',String(switching&&option.value===active));select.dataset.workspaceId=option.value;select.title=option.title||option.textContent;select.classList.toggle('selected',option.value===active);title.classList.toggle('selected',option.value===active);
      select.onclick=()=>{
        expandedWorkspaces.add(option.value);saveExpanded();
        if(picker.value===option.value)refresh();
        else picker.value=option.value;
        // Another tab may have moved the shared browser session even when
        // this row still appears selected. Let the controller check it.
        picker.dispatchEvent(new Event('change',{bubbles:true}));
      };
      disclosure.type='button';disclosure.append(chevron);disclosure.setAttribute('aria-label','Toggle sessions in '+name);disclosure.setAttribute('aria-expanded',String(expanded));disclosure.title=expanded?'Collapse sessions':'Expand sessions';disclosure.onclick=()=>{if(expandedWorkspaces.has(option.value))expandedWorkspaces.delete(option.value);else{expandedWorkspaces.add(option.value);if(option.value!==active)requestSessions(option.value,true);}saveExpanded();refresh();[...list.querySelectorAll('.workspace-toggle')].find(button=>button.dataset.workspaceId===option.value)?.parentElement.querySelector('.workspace-disclosure')?.focus();};title.append(select,disclosure);
      const fresh=make('button',undefined,'workspace-new-session');fresh.type='button';fresh.append(plus.cloneNode(true));fresh.setAttribute('aria-label','New session in '+name);fresh.title='New session';fresh.disabled=switching||option.value!==active||byId('new').disabled;fresh.onclick=()=>{showArchived=false;byId('new').click();};
      configure.type='button';configure.setAttribute('aria-label','Configure '+option.textContent+' folders');configure.title='Manage workspace folders';configure.disabled=switching||option.value!==active||byId('workspace-config-open').disabled;configure.onclick=()=>byId('workspace-config-open').click();const toolbar=make('div',undefined,'workspace-toolbar hover-toolbar');toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Workspace actions for '+name);toolbar.append(fresh,configure);row.append(title,toolbar);group.append(row);
      if(expanded){
        const sessions=make('div',undefined,'workspace-sessions');
        // The native selection changes before its session catalogue arrives.
        // Keep local disclosure available without placing the previous
        // workspace's conversations under the newly selected workspace.
        const catalogue=sessionCatalogues.get(option.value),hiddenForSwitch=switching&&option.value===active,workspaceArchived=catalogue?.archived||new Set(),showWorkspaceArchived=option.value===active&&showArchived;
        if(hiddenForSwitch||catalogue?.loading)sessions.append(make('p','Loading sessions…','empty-session-list'));
        if(catalogue?.error)sessions.append(make('p',catalogue.error,'empty-session-list'));
        const visible=hiddenForSwitch?[]:Array.from(catalogue?.options||[]).filter(s=>s.dataset.sessionId&&workspaceArchived.has(s.value)===showWorkspaceArchived);
        const titles=new Map(),prefixes=new Map();
        for(const s of visible){
          const title=s.dataset.sessionTitle||s.textContent,prefix=s.value.slice(0,8);
          titles.set(title,(titles.get(title)||0)+1);
          prefixes.set(prefix,(prefixes.get(prefix)||0)+1);
        }
        // Preserve duplicate title tags even if the filter leaves one match.
        for(const session of visible){
          if(onlyRunning&&session.dataset.sessionActive!=='true')continue;
          if(query&&![session.dataset.sessionTitle||session.textContent,session.value].some(value=>value.toLowerCase().includes(query)))continue;
          const row=make('div',undefined,'session-row'),button=make('button',session.textContent,'conversation-link'),toolbar=make('div',undefined,'session-toolbar hover-toolbar'),current=option.value===active&&session.value===originalSessions.value;row.dataset.sessionId=session.value;row.dataset.workspaceId=option.value;row.classList.toggle('selected',current);button.type='button';button.disabled=switching;button.title=session.dataset.sessionTitle||session.textContent;button.classList.toggle('selected',current);if(current)button.setAttribute('aria-current','page');button.onclick=()=>{if(option.value!==active){window.xMindView.postMessage({type:'workspace-session-select',workspace_id:option.value,id:session.value});return;}originalSessions.value=session.value;originalSessions.dispatchEvent(new Event('change',{bubbles:true}));};
          // Match the identifier shown to a parent application. Keep the
          // original title for rename comparisons and persisted history.
          if(button.title==='CLI session'||titles.get(button.title)>1){
            const prefix=session.value.slice(0,8),tag=prefixes.get(prefix)>1?session.value:prefix;
            // Keep duplicate IDs in hover text and action reviews, outside the title.
            if(button.title==='CLI session')button.textContent+=' · '+tag;
            button.title+=' · '+session.value;
            if(current)sessionContext.title=button.title;
          }
          toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Session actions for '+button.title);
          for(const [action,label]of [['rename','Rename'],[workspaceArchived.has(session.value)?'restore':'archive',workspaceArchived.has(session.value)?'Restore':'Archive'],['delete','Delete']]){
            const control=make('button',undefined,'session-inline-action'+(action==='delete'?' danger':''));control.type='button';control.dataset.sessionActionId=session.value;control.dataset.action=action;control.title=label;control.setAttribute('aria-label',label+' '+button.title);control.append(actionIcon(action));
            control.disabled=option.value!==active||switching||!!pendingAction||byId('workspace-config-open').disabled||(action==='rename'&&byId('rename').hidden)||(['archive','restore'].includes(action)&&catalogue?.archiveAvailable!==true)||(['archive','delete'].includes(action)&&session.dataset.sessionActive==='true');control.onclick=event=>{event.stopPropagation();chooseSessionAction({id:session.value,title:session.dataset.sessionTitle||session.textContent,displayTitle:button.title},action);};toolbar.append(control);
          }
          row.append(button,toolbar);sessions.append(row);
        }
        if(!sessions.children.length)sessions.append(make('p',query||onlyRunning?'No matching sessions.':showWorkspaceArchived?'No archived sessions.':'No sessions yet.','empty-session-list'));
        group.append(sessions);
      }
      list.append(group);
    }
    if(focusedSession){const row=[...list.querySelectorAll('.session-row')].find(item=>item.dataset.sessionId===focusedSession&&item.dataset.workspaceId===focusedSessionWorkspace);row?.querySelector('.conversation-link')?.focus({preventScroll:true});if(focusedAction)row?.querySelector('[data-action="'+focusedAction+'"]')?.focus({preventScroll:true});}
    else if(focusedWorkspace){const row=[...list.querySelectorAll('.workspace-row')].find(item=>item.querySelector('.workspace-toggle').dataset.workspaceId===focusedWorkspace);row?.querySelector(workspaceAction==='new'?'.workspace-new-session':workspaceAction==='configure'?'.workspace-configure':workspaceAction==='expand'?'.workspace-disclosure':'.workspace-toggle')?.focus({preventScroll:true});}
  };
  search.oninput=()=>{refresh();list.scrollTop=0;};
  search.onkeydown=event=>{
    if(event.isComposing)return;
    if(event.key==='Escape'&&search.value){event.preventDefault();event.stopPropagation();search.value='';search.oninput();}
    if(event.key==='ArrowDown'){event.preventDefault();list.querySelector('.conversation-link:not(:disabled)')?.focus();}
  };
  running.onclick=()=>{
    running.setAttribute('aria-pressed',String(running.getAttribute('aria-pressed')!=='true'));
    refresh();list.scrollTop=0;
  };
  const observer=new MutationObserver(refresh);observer.observe(byId('workspace-control'),{attributes:true,attributeFilter:['data-switching']});for(const id of ['workspace-picker','sessions'])observer.observe(byId(id),{childList:true,subtree:true,attributes:true});
  for(const id of ['workspace-config-open','add-workspace','rename','new'])observer.observe(byId(id),{attributes:true,attributeFilter:['disabled','hidden']});
  originalSessions.addEventListener('change',refresh);byId('workspace-picker').addEventListener('change',refresh);refresh();
  // Bound composer menus reuse the existing native select/change contracts.
  let openComposerMenu;
  for(const [id,width]of [['footer-provider',320],['model',260],['access-mode',180]]){
    const source=byId(id),shell=make('div',undefined,'composer-picker'),trigger=make('button',undefined,'composer-picker-trigger'),label=make('span'),popup=make('div',undefined,'composer-picker-menu');
    source.classList.add('composer-picker-source');shell.dataset.picker=id;trigger.type='button';trigger.id=id+'-trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-label',source.getAttribute('aria-label'));trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-controls',id+'-options');trigger.setAttribute('aria-expanded','false');
    const arrow=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');arrow.setAttribute('viewBox','0 0 16 16');arrow.setAttribute('aria-hidden','true');path.setAttribute('d','m4 6 4 4 4-4');arrow.append(path);trigger.append(label,arrow);shell.append(trigger);source.after(shell);
    popup.id=id+'-options';popup.hidden=true;popup.setAttribute('role','listbox');popup.setAttribute('aria-label',source.getAttribute('aria-label'));document.body.append(popup);
    let signature;
    const close=(focus=false)=>{popup.hidden=true;trigger.setAttribute('aria-expanded','false');if(openComposerMenu?.popup===popup)openComposerMenu=undefined;if(focus)trigger.focus();};
    const options=()=>[...popup.querySelectorAll('button:not(:disabled)')];
    const focusOption=button=>{button?.focus();button?.scrollIntoView?.({block:'nearest'});};
    const renderOptions=()=>{const focused=popup.contains(document.activeElement)?document.activeElement.dataset.value:undefined;popup.replaceChildren();for(const option of source.options){const text=option.dataset.profileModel?option.textContent+' · '+option.dataset.profileModel:option.textContent;const item=make('button',text,'composer-picker-option');item.type='button';item.disabled=option.disabled;item.dataset.value=option.value;item.title=text;item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));item.onclick=()=>{if(source.disabled)return;if(source.value!==option.value){source.value=option.value;source.dispatchEvent(new Event('change',{bubbles:true}));}close(true);sync();};popup.append(item);}if(focused!==undefined)focusOption(options().find(item=>item.dataset.value===focused));};
    const sync=()=>{const next=JSON.stringify([source.hidden,source.disabled,source.value,source.title,[...source.options].map(option=>[option.value,option.textContent,option.dataset.profileModel,option.disabled])]);if(signature===next)return;signature=next;shell.hidden=source.hidden;trigger.disabled=source.disabled;trigger.classList.toggle('full-access',id==='access-mode'&&source.value==='full');const selected=source.selectedOptions[0]?.textContent||'Choose';label.textContent=id==='access-mode'?(source.value==='full'?'Full access':'Default'):selected;trigger.title=selected+' · '+source.title;if(source.hidden||source.disabled)close();if(!popup.hidden){renderOptions();position();}};
    const position=()=>{const composerWidth=source.closest('.composer')?.getBoundingClientRect().width||width;popup.style.width=Math.min(width,window.innerWidth-16,composerWidth)+'px';const anchor=trigger.getBoundingClientRect(),height=Math.min(popup.getBoundingClientRect().height,260);popup.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-popup.getBoundingClientRect().width-8))+'px';popup.style.top=Math.max(8,anchor.top-height-5)+'px';};
    const open=()=>{if(trigger.disabled)return;openComposerMenu?.close();sync();renderOptions();popup.hidden=false;position();trigger.setAttribute('aria-expanded','true');openComposerMenu={popup,trigger,close};};
    trigger.onclick=()=>popup.hidden?open():close();trigger.onkeydown=event=>{if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();if(popup.hidden)open();const items=options();focusOption(event.key==='End'||event.key==='ArrowUp'?items.at(-1):items.find(item=>item.getAttribute('aria-selected')==='true')||items[0]);}else if(event.key==='Escape')close(true);};
    popup.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();close(true);}else if(event.key==='Tab')close();else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const items=options(),index=items.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;focusOption(items[next]);}};
    new MutationObserver(sync).observe(source,{attributes:true,childList:true,subtree:true});source.addEventListener('change',sync);sync();
  }
  document.addEventListener('pointerdown',event=>{if(openComposerMenu&&!openComposerMenu.popup.contains(event.target)&&!openComposerMenu.trigger.contains(event.target))openComposerMenu.close();},{capture:true});
  document.addEventListener('focusin',event=>{if(openComposerMenu&&!openComposerMenu.popup.contains(event.target)&&event.target!==openComposerMenu.trigger)openComposerMenu.close();});
  window.addEventListener('resize',()=>openComposerMenu?.close());
  document.addEventListener('scroll',event=>{if(openComposerMenu&&!openComposerMenu.popup.contains(event.target))openComposerMenu.close();},{capture:true});
  // A bounded display projection of native events, never an execution owner.
  const liveActivity=make('section',undefined,'live-activity');liveActivity.setAttribute('aria-label','Live tool activity');
  const now=make('div',undefined,'activity-now'),nowDot=make('span',undefined,'activity-dot'),nowText=make('span','Ready');now.id='activity-now';now.setAttribute('role','status');now.setAttribute('aria-live','polite');nowDot.setAttribute('aria-hidden','true');now.append(nowDot,nowText);
  const runningList=make('div'),finished=make('details',undefined,'activity-finished'),finishedLabel=make('summary','Finished'),finishedList=make('div'),activityEmpty=make('p','Tool calls and file operations will appear here as xMind works.','inspector-empty');
  runningList.id='activity-running';finished.id='activity-finished';finished.append(finishedLabel,finishedList);finished.hidden=true;liveActivity.append(now,runningList,finished,activityEmpty);activity.prepend(liveActivity);
  const goalPanel=make('section',undefined,'activity-goal');
  goalPanel.hidden=true;goalPanel.setAttribute('aria-label','Session goal');
  liveActivity.insertBefore(goalPanel,runningList);
  let goalDisplayKey,goalReview;
  function displayGoal({goal,workspace,selected,unavailable}){
    // Keep focus and unfinished selections across identical polling responses.
    const key=JSON.stringify([goal,workspace,selected,unavailable]);
    if(key===goalDisplayKey)return;
    goalDisplayKey=key;goalReview=undefined;goalPanel.replaceChildren();
    goalPanel.hidden=!goal?.revision&&!unavailable;
    if(unavailable){goalPanel.append(make('p','Goal status unavailable. Reconnecting…'));return;}
    if(!goal?.revision)return;
    const labels={active:'Active',queued:'Queued',running:'Running',paused:'Waiting for input',
      failed:'Attempt failed',cancelled:'Attempt cancelled',review:'Needs review',completed:'Accepted'};
    const heading=make('div',undefined,'goal-heading');
    heading.append(make('strong','Goal · revision '+goal.revision),make('span',labels[goal.status]||goal.status));
    goalPanel.dataset.state=goal.status;
    const details=make('details'),criteria=make('ol'),review=goal.status==='review'&&goal.run_id===selected;
    details.open=review;
    details.append(make('summary',goal.objective));
    goalPanel.append(heading,details);
    if(goal.status==='review')details.append(make('p',review?
      'Check the outputs, then select the task that satisfies each criterion.':
      'Select run '+goal.run_id+' in Run details to review its outputs.'));
    const choices=[];
    for(const [index,text] of goal.criteria.entries()){
      const row=make('li');criteria.append(row);
      if(review){
        const label=make('label',text),select=make('select'),placeholder=make('option','Choose a completed task');
        placeholder.value='';select.append(placeholder);
        for(const task of goal.tasks)if(task.state==='completed'){
          const option=make('option',task.id);option.value=task.id;select.append(option);
        }
        label.append(select);row.append(label);choices.push(select);
      }else{
        row.append(make('span',text));
        if(goal.evidence[index])row.append(make('code',goal.evidence[index]));
      }
    }
    details.append(criteria);
    if(!review)return;
    const accept=make('button','Accept goal');
    accept.type='button';details.append(accept);
    const sync=()=>{accept.disabled=!choices.length||choices.some(select=>!select.value);};
    for(const select of choices)select.onchange=sync;
    sync();
    goalReview={session:goal.session_id,run:goal.run_id,revision:goal.revision,release:()=>{
      for(const select of choices)select.disabled=false;
      accept.textContent='Accept goal';sync();
    }};
    accept.onclick=()=>{
      if(accept.disabled||goalDisplayKey!==key)return;
      accept.disabled=true;accept.textContent='Saving…';
      for(const select of choices)select.disabled=true;
      window.xMindView.postMessage({type:'goal-accept',workspace,session:goal.session_id,
        run:goal.run_id,revision:goal.revision,evidence:choices.map(select=>select.value)});
    };
  }
  // Retain only projected text and evidence for older rows. Never keep
  // detached tool cards, command tails, raw arguments or review controls.
  const earlier=make('details'),earlierLabel=make('summary'),earlierPage=make('div');
  const paging=make('div',undefined,'activity-paging'),range=make('span');
  const backPage=make('button','Older'),nextPage=make('button','Newer');
  earlier.id='activity-earlier';earlier.hidden=true;
  range.setAttribute('role','status');
  backPage.type=nextPage.type='button';
  paging.append(backPage,range,nextPage);earlier.append(earlierLabel,paging,earlierPage);
  finishedList.before(earlier);
  const archive=[],archivedKeys=new Map(),archivedOperations=new Map(),pageSize=25;
  let pageStart=0,pageEnd=0,earlierFailures=0;
  function updateRange(){
    earlier.hidden=!archive.length;
    earlierLabel.textContent='Earlier activity · '+archive.length+(earlierFailures?' · '+earlierFailures+' failed':'');
    // Native disabled would drop keyboard focus when reaching either end.
    backPage.setAttribute('aria-disabled',String(pageStart===0));
    nextPage.setAttribute('aria-disabled',String(pageEnd>=archive.length));
    const text=pageEnd?(pageStart+1)+'–'+pageEnd:'';
    if(range.textContent!==text)range.textContent=text;
  }
  function paintEarlier(card,saved){
    card.dataset.state=saved.state;card.dataset.phase=saved.phase;
    const label=make('span',undefined,'activity-tool-label');
    label.append(make('strong',saved.title));
    for(const text of saved.notes)label.append(make('small',text,'activity-test-counts'));
    card.firstElementChild.replaceChildren(label,make('span',saved.outcome,'activity-tool-state'));
    card.lastElementChild.textContent=saved.detail;
    syncActivityReview(saved,card.lastElementChild);
  }
  function showPage(start,end){
    pageStart=start;pageEnd=end;
    earlierPage.replaceChildren(...archive.slice(start,end).map(saved=>{
      const card=make('details',undefined,'activity-item'),summary=make('summary');
      card.append(summary,make('pre'));
      paintEarlier(card,saved);
      return card;
    }));
    updateRange();
  }
  earlierLabel.addEventListener('click',()=>{
    if(!earlier.open)showPage(Math.max(0,archive.length-pageSize),archive.length);
  });
  backPage.onclick=()=>{if(pageStart>0)showPage(Math.max(0,pageStart-pageSize),pageStart);};
  nextPage.onclick=()=>{if(pageEnd<archive.length)showPage(pageEnd,Math.min(archive.length,pageEnd+pageSize));};
  function clearEarlier(){
    archive.length=0;archivedKeys.clear();archivedOperations.clear();earlierFailures=0;earlier.open=false;showPage(0,0);
  }
  // Display only fixed descriptions. Model drafts and provider errors can contain private input.
  const recoveryNote=make('p',undefined,'activity-recovery');
  recoveryNote.hidden=true;now.after(recoveryNote);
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
  const rejectedProposalLabels=new Map([
    ['rebuild_required','xMind skipped the executable because its source changed. Rebuild before testing.'],
    ['build_failed','xMind skipped the executable because its build failed. Rebuild before testing.'],
    ['command_envelope','The model returned an unsupported JSON command format. No command in this proposal ran.'],
    ['command_json','The command contained invalid JSON. No command in this proposal ran.'],
    ['command_list','The command needs a list with one program and at most 64 arguments. No command in this proposal ran.'],
    ['command_arguments','The command lacked a valid list of program and argument strings. No command in this proposal ran.'],
    ['command_chain','The proposal chained commands inside compiler arguments. No command ran. Submit the build and tests separately.'],
    ['command_sequence','The command sequence was too long or included extra text. No command in this proposal ran.'],
    ['create_end','A new file lacked a complete block ending with END_CREATE. xMind skipped the entire proposal.'],
    ['create_sequence','The new file list contained an invalid path, a duplicate, extra text or too many files. xMind skipped the entire proposal.'],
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
    ['edit_gap','The omitted lines could not be verified. xMind skipped this edit.'],
    ['edit_unobserved','The edit named a file outside the current observation. xMind skipped this edit.'],
    ['edit_syntax','The edit path or block format was invalid. xMind skipped this edit.'],
    ['missing_tool','The model omitted the tool name. xMind skipped the proposal.'],
    ['non_object','The action must be a JSON object. xMind skipped the proposal.'],
    ['receipt','The model supplied an unverified tool result. xMind ignored it.']
  ]);
  const recoveryReasons=new Map([
    ['agent.model_timeout_retry','No response headers arrived. Retrying the model request once with the recorded tool results.'],
    ['agent.test_evidence_restored','Using the recorded CTest failure from this session. No test was rerun to retrieve it.'],
    ['agent.invalid_proposal','xMind skipped an invalid proposal.'],
    ['agent.incomplete_action_retry','Incomplete reply skipped. xMind retried without executing that reply.'],
    ['agent.provider_context_retry','The provider rejected the input length. xMind retried with less context.'],
    ['agent.file_continuation','The model reached its output limit. xMind requested the rest of the file.'],
    ['agent.browser_evidence_required','xMind requested a browser check before reporting success.'],
    ['agent.command_evidence_required','Checking the reply against command results. Any proposed command still follows the selected permissions.'],
    ['agent.command_report_corrected','The reply mentioned a skipped command that xMind could not confirm. Check the recorded results in Activity.'],
    ['agent.command_repeat_skipped','Skipped a duplicate command. Review the earlier result in Activity.']
  ]);
  let recoverySequence=0,pendingActionReason;
  const clearRecovery=()=>{recoverySequence=0;pendingActionReason=undefined;recoveryNote.hidden=true;recoveryNote.textContent='';};
  const activityRows=new Map(),seenEvents=new Set();let activityRun,activityPhase='Ready',activityStage='',activityCounter=0,activityApprovals=0,outputFrame;
  // Keep ticking metadata outside the live region so screen readers announce phase changes only.
  const clockLine=make('div',undefined,'activity-time');
  clockLine.hidden=true;now.after(clockLine);
  const modelClock=byId('model-call-clock');
  if(modelClock)clockLine.after(modelClock);
  const commandResult=make('div',undefined,'activity-time');
  commandResult.id='activity-command-result';
  commandResult.setAttribute('role','status');
  commandResult.hidden=true;
  (modelClock||clockLine).after(commandResult);
  let waitCheckAt,waitCheckedAt,waitConfirmed,waitLimit;
  function resetWaitCheck(){
    waitCheckAt=waitCheckedAt=waitConfirmed=waitLimit=undefined;
  }
  let nextDocument=false,documentCall=false,formatAttempt,liveAttempt,finishedAttempt,modelSequence=0;
  // Match the shared model timer. A slightly early start can become
  // visible on the next tick without a replay or a new provider event.
  const activityClockSkewMs=1000;
  let startedAt,lastUpdate,ticker,requestNumber=0,fragments=0,backendStart,awaitingSince;
  const seconds=ms=>Math.max(0,Math.floor(ms/1000))+'s';
  const searchLimits=new Map([
    ['matches','match limit'],['output','result size limit'],['time','time limit'],
    ['bytes','file size budget'],['files','file count limit'],['entries','entry limit'],
    ['directories','directory limit'],['listing','directory listing limit'],
    ['ignore_metadata','ignore file limit'],['ignore_matching','ignore rule limit']
  ]);
  const executingCommand=row=>row.kind==='command'&&row.state==='running'&&row.operationPhase==='executing'&&row.card.dataset.phase==='working';
  function tickActivity(){
    const time=Date.now(),active=[...activityRows.values()].filter(row=>row.state==='running');
    const commandActive=active.some(executingCommand);
    const solo=commandActive&&active.length===1?active[0]:undefined;
    const quiet=time-(solo?.commandUpdate??solo?.executingSince??lastUpdate);
    // Replaying headers in a newly opened tab is not fresh model output.
    const waiting=awaitingSince!==undefined&&awaitingSince<=time&&activityPhase==='running'&&!streamNotice&&
      !stoppingRun&&!activityApprovals&&!pendingMcpOperations.size&&!active.length;
    const stalled=(waiting?time-awaitingSince:quiet)>=15000 && now.dataset.state==='running';
    now.dataset.stalled=String(stalled);
    const parts=[backendStart&&backendStart<=time?'Elapsed '+seconds(time-backendStart):'Observed '+seconds(time-startedAt)];
    if(!commandActive&&requestNumber)parts.push('Request '+requestNumber);
    if(!commandActive&&fragments)parts.push(fragments+(fragments===1?' chunk':' chunks'));
    // The shared call clock validates run, attempt and timestamp before marking traffic.
    const silence=modelClock?.hasAttribute('data-provider-traffic')?'No reply update for ':'No update for ';
    if(waiting)parts.push((documentCall?'Awaiting complete reply for ':'Awaiting first output for ')+seconds(time-awaitingSince));
    else parts.push(stalled&&!commandActive?silence+seconds(quiet):'Last update '+seconds(quiet)+' ago');
    if(waiting&&time-awaitingSince>=30000){
      if(waitLimit)parts.push('Request limit '+seconds(waitLimit));
      if(!waitCheckAt||time-waitCheckAt>=30000){
        waitCheckAt=time;
        window.xMindView?.postMessage({type:'check-model-wait',run_id:activityRun,attempt_id:liveAttempt});
      }
      if(waitCheckedAt)parts.push(waitConfirmed?'Backend confirmed run active '+seconds(time-waitCheckedAt)+' ago':'Run status unavailable');
    }
    clockLine.textContent=parts.join(' · ');
    for(const row of active){
      if(row.operationPhase==='uncertain'){
        row.duration.textContent=row.receipt?.reconciled?'Reviewed':'Outcome unknown · Check before retrying';
        row.card.dataset.stalled='false';
        continue;
      }
      const silent=time-(executingCommand(row)?row.commandUpdate??row.executingSince??row.updated:row.updated);
      row.card.dataset.stalled=String(silent>=15000);
      if(executingCommand(row)&&(row.executingSince||row.executionObserved||row.commandLimit||row.progressLabel)){
        // Older events have only the local observation clock. Never include review time.
        const timing=row.executingSince?'Executing '+seconds(time-row.executingSince):
          row.executionObserved?'Observed '+seconds(time-row.executionObserved):'';
        const quietLabel=silent>=15000?'No update for '+seconds(silent):'';
        row.duration.textContent=[timing,row.commandLimit,row.progressLabel,row.waitingForChildren?'Command exited · Waiting for child processes':row.lastCheck?'Process confirmed running '+seconds(time-row.lastCheck)+' ago':'',quietLabel].filter(Boolean).join(' · ');
        continue;
      }
      row.duration.textContent=seconds(time-row.started)+(silent>=15000 && row.card.dataset.phase==='working'?' · No update for '+seconds(silent):'');
    }
  }
  function monitorActivity(busy){
    if(busy){
      if(ticker===undefined){
        startedAt=lastUpdate=Date.now();
        ticker=window.setInterval(tickActivity,1000);
      }
      clockLine.hidden=false;tickActivity();
    }else{
      window.clearInterval(ticker);ticker=backendStart=undefined;clockLine.hidden=true;
      clockLine.textContent='';now.dataset.stalled='false';
    }
  }
  const operationStates=new Map(),earlyOperations=new Map(),settledRuns=new Map();
  const pendingMcpOperations=new Map();
  const operationKey=(run,id)=>JSON.stringify([run,id]);
  // Keep only the phase, never the original tool arguments or output.
  function remember(map,key,value){
    map.set(key,value);
    if(map.size>4096)map.delete(map.keys().next().value);
  }
  // Snapshot refresh and the event stream can arrive in either order.
  // Only exact operation identities can advance a row past review.
  const operationRank={prepared:1,awaiting_approval:2,ready:3,executing:4,succeeded:5,failed:5,denied:5,cancelled:5,uncertain:5};
  function advanceOperation(row,state,observed=Date.now()){
    if(!Object.hasOwn(operationRank,state)||operationRank[state]<=(operationRank[row.operationPhase]||0))return;
    row.operationPhase=state;
    row.updated=Math.max(row.updated,observed);
  }
  const validExit=code=>Number.isSafeInteger(code)&&code>=-2147483648&&code<=4294967295;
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
  // Copy only validated counts. Never retain arbitrary fields from a runner.
  function testSummary(report,elapsed){
    const {runner,total,passed,failed,skipped,todo,cancelled=0}=report;
    const score=total?passed+'/'+total+' passed':'No tests ran';
    const detail=[failed+' failed',cancelled&&cancelled+' cancelled',skipped&&skipped+' skipped',
      todo&&todo+' todo',Number.isSafeInteger(elapsed)&&elapsed>=0&&(elapsed/1000)+'s'].filter(Boolean).join(' · ');
    return {runner,score,detail,allPassed:total>0&&total===passed};
  }
  function processReceipt(item){
    if(item.tool!=='run_process'||!['succeeded','failed'].includes(item.state))return;
    if(typeof reviewedRestart==='function'&&reviewedRestart(item))return {reconciled:true,outputLost:true};
    const result=parseArguments(item.result_json);
    if(!item.id||result?.operation_id!==item.id||result.process_tree_retired!==true||
       !['cancelled','timed_out','exited'].includes(result.termination))return;
    // Never retain stdout, stderr or the command line in the activity cache.
    const expectedProfile=parseArguments(item.arguments_json)?.profile_id;
    if(expectedProfile!==undefined&&expectedProfile!==result.profile_id)return;
    const tests=result.termination==='exited'&&completeTestOutput(item,result)?reportedTestLabel(item.reported_tests):'';
    const review=result.reconciliation;
    const reconciled=item.state==='failed'&&['cancelled','timed_out'].includes(result.termination)&&
      review?.acknowledges_possible_side_effects===true&&Number.isSafeInteger(review.reconciled_unix_ms)&&review.reconciled_unix_ms>0&&
      result.output_artifact?.operation_id===item.id&&result.output_artifact.state==='complete'&&
      typeof result.profile_id==='string'&&!!result.profile_id&&result.profile_id===expectedProfile;
    // A normal exit can have the same numeric status as a process signal.
    const signal=result.termination_signal;
    const signalled=result.termination==='exited'&&Number.isInteger(signal)&&signal>0&&signal<128&&
      result.exit_code===128+signal;
    return {termination:result.termination,signal:signalled?signal:undefined,reconciled,tests,testFailure:!!tests&&item.reported_tests.failed>0,
      report:tests?testSummary(item.reported_tests,result.elapsed_ms):undefined,
      emptyTests:!!tests&&item.reported_tests.total===0,
      cancelledTests:!!tests&&item.reported_tests.cancelled>0,exit:validExit(result.exit_code)?result.exit_code:undefined,
      elapsed:Number.isSafeInteger(result.elapsed_ms)&&result.elapsed_ms>=0?result.elapsed_ms:undefined};
  }
  const syncOperationRows=()=>{
    const approvals=new Set([...operationStates.values()].filter(item=>item.state==='awaiting_approval'&&!settledRuns.has(item.run)).map(item=>operationKey(item.run,item.id)));
    for(const row of activityRows.values())syncOperationRow(row,approvals);
    activityApprovals=approvals.size;
  };
  // Commands and paths may repeat. Navigate only to a validated, settled
  // operation in the current snapshot. Never infer an ID from a filename.
  function syncActivityReview(row,detail){
    const {scope,boundId,kind,name,resource}=row;
    const command=kind==='command';
    if(!command&&kind!=='write'&&kind!=='delete')return;
    const available=()=>{
      if(scope!==activityRun||!boundId)return false;
      const item=operationStates.get(operationKey(scope,boundId));
      if(command)return item?.reviewable;
      const tool=name==='edit_file'?'replace_file':name==='delete_file'?'patch_file':name;
      const folder=row.args?.folder_id??row.folder;
      return item?.fileReview&&item.tool===tool&&resource&&item.path===resource&&
        (!folder||item.folder===folder)&&(name!=='delete_file'||item.fileReview==='delete');
    };
    const existing=detail.parentElement.querySelector('.activity-operation-review');
    if(!available()){existing?.remove();return;}
    if(existing)return;
    const title=command?'View command details':'View file details';
    const inspect=make('button',title,'activity-operation-review '+(command?'activity-command-review':'activity-file-review'));
    inspect.type='button';
    inspect.addEventListener('click',()=>{
      if(!inspect.isConnected||!available())return;
      const matches=[...byId('operations').children].filter(el=>el.dataset.operationId===boundId);
      if(matches.length!==1){
        inspect.textContent=command?'Command details unavailable':'File details unavailable';
        return;
      }
      inspect.textContent=title;
      byId('run-activity').open=true;
      byId('operation-activity').open=true;
      const section=matches[0];
      section.tabIndex=-1;
      section.focus({preventScroll:true});
      section.scrollIntoView?.({block:'start',behavior:'auto'});
    });
    detail.before(inspect);
  }
  function syncOperationRow(row,approvals){
    const bound=row.boundId&&operationStates.get(operationKey(row.scope,row.boundId));
    const matches=row.boundId?(bound?[bound]:[]):[...operationStates.values()].filter(item=>item.run===row.scope&&(row.isMcp?item.tool==='mcp_tool'&&item.alias===row.name:item.tool===(row.name==='edit_file'?'replace_file':row.name)&&item.path===row.args.path&&(!row.args.folder_id||item.folder===row.args.folder_id)&&(!item.profile||!row.args.profile||item.profile===row.args.profile))),prepared=matches.filter(item=>['awaiting_approval','executing','prepared'].includes(item.state)).at(-1),binding=matches.at(-1);
    if(row.isMcp){
      const peer=binding?.tool==='mcp_tool'&&binding.alias===row.name?binding:undefined;
      // Show only the fixed action label after binding the exact browser
      // operation. Never infer one from model arguments or a repeated alias.
      const action=row.boundId&&peer?.browserAction;
      row.card.querySelector('strong').textContent=action?'Browser · '+action:peer?.peerTool?
        peer.peerTool+(peer.server?' · '+peer.server:''):'MCP tool';
    }
    if(row.boundId&&row.name==='browser_use'&&row.args.action==='navigate'&&binding?.origin&&!row.resource){
      row.resource=binding.origin;
      row.duration.before(make('small',row.resource));
      if(row.evidence){
        row.evidence.target=row.resource;
        row.detail.textContent=JSON.stringify(row.evidence,null,2);
      }
    }
    if(row.boundId){
      const key=operationKey(row.scope,row.boundId);
      if(earlyOperations.has(key)){
        const early=earlyOperations.get(key);
        advanceOperation(row,early.state,early.observed);
        if(early.executionObserved)row.executionObserved=early.executionObserved;
        if(early.executingSince)row.executingSince=early.executingSince;
        earlyOperations.delete(key);
      }
      // A first snapshot may already be present when the saved start is replayed.
      advanceOperation(row,binding?.state,row.operationPhase?Date.now():row.observed);
      if(binding?.tool==='run_process')row.commandLimit=binding.commandLimit;
      if(row.state==='running'&&row.operationPhase==='awaiting_approval')approvals.add(key);
      else approvals.delete(key);
    }
    // A process receipt may arrive before or after the tool event. Only
    // associate it by exact run and operation, never by executable or profile.
    if(row.boundId&&binding?.receipt&&(!row.receipt||binding.receipt.reconciled))row.receipt=binding.receipt;
    const receipt=row.receipt;
    // Reconciliation happens after the terminal event. A verified failed
    // receipt supersedes the earlier uncertainty, even on out-of-order replay.
    const operation=row.operationPhase==='uncertain'&&receipt?.reconciled?'failed':row.operationPhase;
    const finished=row.state!=='running';
    const command=finished&&row.kind==='command';
    if(finished)syncActivityReview(row,row.detail);
    const code=command?(row.evidence?.exit_code??receipt?.exit):undefined;
    const conflict=command&&receipt?.exit!==undefined&&code!==receipt.exit;
    const signal=command&&!conflict&&receipt?.signal;
    const outcome=['denied','cancelled','uncertain'].includes(operation)?operation:
      finished&&receipt?.termination==='cancelled'?'cancelled':
      command&&receipt?.termination==='timed_out'?'timed_out':
      operation==='failed'||conflict||(code!==undefined&&code!==0)?'failed':undefined;
    // Preserve the process exit and MCP transport separately from assertions.
    if(row.boundId&&binding?.check&&
       (row.name==='browser_check'||(row.isMcp&&binding.alias===row.name)))row.check=binding.check;
    const check=finished&&row.check;
    const testsFailed=command&&!conflict&&receipt?.testFailure;
    const checkFailed=check&&check.startsWith('failed');
    const awaiting=row.boundId?operation==='awaiting_approval':prepared?.state==='awaiting_approval';
    const assertionFailure=testsFailed||checkFailed;
    const phase=outcome||(assertionFailure?'failed':undefined)||(row.state==='running'?(operation==='succeeded'?'finishing':awaiting?'waiting':prepared&&pendingMcpOperations.has(operationKey(prepared.run,prepared.id))?'input':activityPhase==='paused'?'paused':streamNotice?'disconnected':'working'):row.state);
    // Rendering a phase (including replay after reload) is not tool progress.
    row.card.dataset.phase=phase;
    const pending=phase==='waiting'?matches.filter(item=>item.state==='awaiting_approval'):[];
    row.reviewId=pending.length===1?pending[0].id:undefined;
    if(code!==undefined)row.evidence.exit_code=code;
    if(conflict)row.evidence.process_exit_code=receipt.exit;
    if(signal)row.evidence.termination_signal=signal;
    else delete row.evidence.termination_signal;
    if(outcome&&row.evidence&&row.evidence.state!==outcome){
      row.card.dataset.state=outcome==='cancelled'?'interrupted':'failed';
      row.evidence.state=outcome;
    }
    const verbs={find_program:['Looking up','Checked'],desktop_use:['Checking','Checked'],run_command:['Running','Ran'],run_validation:['Testing','Tested'],dev_server:['Checking','Checked'],browser_use:['Browsing','Browsed'],browser_check:['Checking','Checked'],download:['Downloading','Downloaded'],read_file:['Reading','Read'],list_files:['Listing','Listed'],search_files:['Searching','Searched'],create_file:['Creating','Created'],replace_file:['Updating','Updated'],patch_file:['Editing','Edited'],edit_file:['Editing','Edited'],run_process:['Running','Ran'],delete_file:['Deleting','Deleted']};
    const verb=(row.isMcp?['Calling','Called']:verbs[row.name]||[row.label,row.label])[row.state==='running'?0:1];row.stateLabel.textContent=phase==='cancelled'?'Cancelled':phase==='waiting'?'Review':phase==='input'?'Input':phase==='paused'?'Paused':row.state==='failed'?'Failed':row.state==='interrupted'?'Interrupted':row.state==='skipped'?'Skipped':verb;
    if(phase==='disconnected')row.stateLabel.textContent='Last seen';
    if(row.state==='running'&&phase==='working'&&row.boundId){
      if(row.kind==='write')row.stateLabel.textContent=operation==='executing'?'Writing':'Preparing';
      if(row.kind==='command')row.stateLabel.textContent=operation==='executing'?'Running':'Preparing';
    }
    if(outcome||phase==='finishing')row.stateLabel.textContent=phase[0].toUpperCase()+phase.slice(1);
    if(phase==='timed_out')row.stateLabel.textContent='Timed out';
    if(phase==='failed'&&receipt?.outputLost)row.stateLabel.textContent='Failed · reviewed';
    // Tool wall time includes review and dispatch. The process timer starts
    // later, so its value must come from the exact process receipt.
    const processMs=command?receipt?.elapsed:undefined;
    if(processMs!==undefined)row.evidence.process_elapsed_ms=processMs;
    if(assertionFailure){
      row.card.dataset.state='failed';
      row.evidence.tool_state=row.state;
      row.evidence.state=phase;
      row.evidence.assertion_failed=true;
    }
    if(command&&!conflict&&receipt?.cancelledTests)row.evidence.tests_cancelled=true;
    else delete row.evidence.tests_cancelled;
    if(command&&!conflict&&receipt?.emptyTests)row.evidence.no_tests_run=true;
    else delete row.evidence.no_tests_run;
    if(check)row.evidence.browser_check=check==='passed'&&phase!=='completed'?'conflicting result':check;
    if(check||outcome||code!==undefined||processMs!==undefined){
      const detail=JSON.stringify(row.evidence,null,2);
      if(row.detail.textContent!==detail)row.detail.textContent=detail;
    }
    const exit=conflict?'Conflicting exits':signal?'Signal '+signal+' · status '+code:code===undefined?'':'Exit '+code;
    const toolTime=command&&row.elapsed?row.elapsed+' total':'';
    const processTime=processMs===undefined?'':processMs+' ms process';
    const tests=command&&!conflict?receipt?.tests:'';
    row.testResult=tests?receipt.report:undefined;
    if(command){
      row.duration.textContent=[exit,processTime||toolTime].filter(Boolean).join(' · ');
      if(tests){
        if(!row.testLabel){
          row.testLabel=make('small',undefined,'activity-test-counts');
          row.duration.after(row.testLabel);
        }
        row.testLabel.textContent=tests;
      }else if(row.testLabel){
        row.testLabel.remove();row.testLabel=undefined;
      }
    }
    if(check){
      const label=row.evidence.browser_check;
      if(!row.checkLabel){
        row.checkLabel=make('small',undefined,'activity-check-result');
        row.duration.after(row.checkLabel);
      }
      row.checkLabel.textContent='Browser check · '+label;
      if(phase==='completed')row.stateLabel.textContent=label==='passed'?'Passed':'Unknown';
      if(checkFailed)row.stateLabel.textContent='Failed';
    }
    const zeroWithFailures=testsFailed&&code===0&&phase==='failed';
    if(zeroWithFailures)row.stateLabel.textContent='Tests failed';
    // Keep the backend failure in the activity evidence. A verified
    // nonzero exit alone cannot establish whether a negative test failed.
    const nonzero=phase==='failed'&&!signal&&operation==='succeeded'&&receipt?.termination==='exited'&&
      receipt.exit===code&&code>0&&!assertionFailure&&!conflict&&row.name==='run_command'&&!row.isMcp;
    if(nonzero)row.stateLabel.textContent='Nonzero exit';
    const phaseLabel=nonzero?'Nonzero exit':zeroWithFailures?'Tests failed':executingCommand(row)?['Running',row.commandLimit,row.progressLabel].filter(Boolean).join(' · '):
      phase==='waiting'?'Waiting for approval':phase==='input'?'Waiting for input':phase==='timed_out'?'timed out':phase;
    row.summary.title=(row.isMcp?row.card.querySelector('strong').textContent:row.label)+(row.resource?' · '+row.resource:'')+' · '+phaseLabel;
    const assertion=row.evidence?.browser_check;
    const detail=phase==='failed'&&assertion?.startsWith('failed')?assertion.slice('failed · '.length):assertion;
    for(const field of [exit,processTime,toolTime,tests,row.readRange,row.searchReport,detail])if(field)row.summary.title+=' · '+field;
    row.summary.setAttribute('aria-label',row.summary.title);row.card.classList.toggle('needs-review',phase==='waiting');
  }
  let stoppingRun,terminalSnapshot,streamNotice;
  const streamLabels=new Map([
    ['retrying','Reconnecting to live updates…'],
    ['polling','Live updates interrupted · Checking saved progress'],
    ['interrupted','Live updates interrupted · Reconnect to check progress']
  ]);
  const terminalPhase=phase=>['completed','failed','cancelled'].includes(phase);
  function settleActivity(scope,phase){
    remember(settledRuns,scope,phase);
    for(const [key,owner] of pendingMcpOperations)if(owner===scope)pendingMcpOperations.delete(key);
    for(const row of activityRows.values()){
      if(row.scope===scope&&row.state==='running')renderActivityRow(row,'interrupted');
    }
  }
  function applyRunSnapshot(phase){
    activityPhase=phase;
    if(!activePhase())activityStage='';
    // Polling may observe settlement before the event stream catches up.
    // Replay tool starts and recovery notices until the terminal event arrives.
    if(activityRun&&terminalPhase(phase)&&!settledRuns.has(activityRun)){
      terminalSnapshot=activityRun;
      settleActivity(activityRun,phase);
    }
    syncActivity();
  }
  const draftProgressLabels=new Map([
    ['create','Drafting a new file…'],['edit','Drafting an edit…'],
    ['command','Drafting a command…'],['tool','Drafting a tool request…']
  ]);
  const activePhase=()=>['queued','running','paused'].includes(activityPhase);
  const testPanel=make('section',undefined,'activity-tests');
  const testHeading=make('div','Latest test result'),testScore=make('strong'),testDetail=make('div');
  const testHistory=make('details'),testHistoryLabel=make('summary'),attempts=make('ol');
  testPanel.hidden=true;
  testPanel.setAttribute('aria-label','Test results');
  testScore.setAttribute('role','status');
  testHistory.append(testHistoryLabel,attempts);
  testPanel.append(testHeading,testScore,testDetail,testHistory);
  finished.before(testPanel);
  let lastTestView='';
  function syncTestResults(history){
    // Completion sequence is independent of start order and receipt arrival.
    const reports=[];
    let editSequence=0;
    for(const row of [...archive,...history]){
      if(row.scope!==activityRun||!row.sequence)continue;
      if(row.testResult)reports.push(row);
      if((row.kind==='write'||row.kind==='delete')&&row.operationPhase==='succeeded')
        editSequence=Math.max(editSequence,row.sequence);
    }
    reports.sort((a,b)=>a.sequence-b.sequence);
    const latest=reports.pop();
    testPanel.hidden=!latest;
    if(!latest){
      if(!lastTestView)return;
      lastTestView='';
      testHistory.open=false;
      testScore.textContent=testDetail.textContent=testHistoryLabel.textContent='';
      attempts.replaceChildren();
      return;
    }
    const describe=row=>{
      const {runner,score,detail,allPassed}=row.testResult;
      const exit=row.receipt.exit;
      const failed=row.receipt.testFailure||row.receipt.signal||exit>0||row.operationPhase==='failed';
      const state=failed?'failed':allPassed&&exit===0&&row.state==='completed'?'passed':'partial';
      return {state,title:runner+' · '+score,detail:detail+(exit?' · Exit '+exit:'')};
    };
    const current=describe(latest),prior=reports.map(describe),stale=editSequence>latest.sequence;
    const key=JSON.stringify([current,prior,stale]);
    if(lastTestView===key)return;
    lastTestView=key;
    testPanel.dataset.result=stale?'partial':current.state;
    testScore.textContent=current.title;
    testDetail.textContent=current.detail+(stale?' · Before latest edit':'');
    testHistory.hidden=!prior.length;
    testHistoryLabel.textContent='Earlier test results ('+prior.length+')';
    attempts.replaceChildren(...prior.map(({title,detail})=>make('li',title+' · '+detail)));
  }
  const syncActivity=()=>{
    if(settledRuns.has(activityRun))activityPhase=settledRuns.get(activityRun);
    syncOperationRows();
    trimActivity();
    const executing=[...activityRows.values()].find(row=>row.state==='running'),activeCount=[...activityRows.values()].filter(row=>row.state==='running').length,busy=activePhase()||!!executing;
    if(!activePhase()||activityRun!==stoppingRun)stoppingRun=undefined;
    const notice=busy&&streamNotice;
    // A local Stop request suspends motion even while the backend still reports running.
    liveActivity.dataset.motion=busy&&!notice&&!stoppingRun&&activityPhase==='running'&&
      !activityApprovals&&!pendingMcpOperations.size?'active':'off';
    const working=activeCount===1&&executing.operationPhase==='uncertain'?'Outcome unknown · Review required':activeCount>1?'Working · '+activeCount:executing&&executingCommand(executing)?'Running command':'Working…';
    const label=notice?(stoppingRun?'Cancellation unconfirmed · ':'')+notice:stoppingRun?'Cancelling…':activityApprovals?'Waiting for approval · '+activityApprovals:pendingMcpOperations.size?'Waiting for input · '+pendingMcpOperations.size:activityPhase==='paused'?'Paused':executing?working:activityStage||(activityPhase==='running'?'Working…':activityPhase==='queued'?'Starting…':activityPhase==='paused'?'Paused':activityPhase==='completed'?'Completed':activityPhase==='failed'?'Run failed':activityPhase==='cancelled'?'Cancelled':'Ready');
    if(nowText.textContent!==label)nowText.textContent=label;now.dataset.state=notice||activityApprovals||pendingMcpOperations.size||activityPhase==='paused'?'waiting':busy?'running':activityPhase==='failed'?'failed':'idle';
    byId('details-activity').dataset.live=String(busy||activityApprovals>0);activityEmpty.hidden=busy||!!activityStage||activityRows.size>0;finished.hidden=finishedList.children.length===0&&!archive.length;
    let finishedText='Finished · '+finishedList.children.length+(archive.length?' recent · '+archive.length+' earlier'+(earlierFailures?' ('+earlierFailures+' failed)':''):'');
    const history=[...activityRows.values()].filter(row=>row.state!=='running');
    syncTestResults(history);
    // Parallel commands can finish in a different order than they started.
    // Use the same reconciled outcome as history, including late test receipts.
    let latest;
    if(activePhase())for(const row of history){
      if(row.scope===activityRun&&row.commandSequence>(latest?.commandSequence||0))latest=row;
    }
    let result='';
    if(latest){
      const exe=latest.args.executable;
      const name=typeof exe==='string'&&/^[a-zA-Z0-9_.+-]{1,48}$/.test(exe)?exe:'';
      result=['Last command',name,latest.stateLabel.textContent,latest.duration.textContent,
        latest.testLabel?.textContent].filter(Boolean).join(' · ');
    }
    if(commandResult.textContent!==result)commandResult.textContent=result;
    commandResult.hidden=!result;
    const failedTests=history.filter(row=>row.evidence?.assertion_failed&&row.kind==='command').length;
    const cancelledTests=history.filter(row=>row.evidence?.tests_cancelled).length;
    const emptyTests=history.filter(row=>row.evidence?.no_tests_run).length;
    const failedChecks=history.filter(row=>row.evidence?.browser_check?.startsWith('failed')).length;
    const conflicts=history.filter(row=>row.state==='failed'&&row.name==='create_file'&&
      !row.isMcp&&row.evidence?.failure_code==='target_exists').length;
    const unmatched=history.filter(row=>row.state==='failed'&&row.name==='edit_file'&&!row.isMcp&&
      ['too_few_matches','too_many_matches'].includes(row.evidence?.failure_code)).length;
    if(unmatched)finishedText+=' · '+unmatched+(unmatched===1?' edit':' edits')+' not applied (unexpected number of matches)';
    if(conflicts)finishedText+=' · '+conflicts+(conflicts===1?' file creation blocked':' file creations blocked')+' (already exists)';
    if(failedTests&&testPanel.hidden)finishedText+=' · '+failedTests+(failedTests===1?' command':' commands')+' with failing tests';
    if(cancelledTests)finishedText+=' · '+cancelledTests+(cancelledTests===1?' command':' commands')+' with cancelled tests';
    if(emptyTests)finishedText+=' · '+emptyTests+(emptyTests===1?' command':' commands')+' with no tests run';
    if(failedChecks)finishedText+=' · '+failedChecks+' failed browser check'+(failedChecks===1?'':'s');
    if(activityPhase==='failed'){
      const edits=new Set();
      for(const row of activityRows.values()){
        if(row.scope===activityRun&&row.boundId&&row.operationPhase==='succeeded'&&
           ['edit_file','replace_file','create_file'].includes(row.name))edits.add(row.boundId);
      }
      if(edits.size)finishedText+=' · '+edits.size+(edits.size===1?' edit applied':' edits applied');
    }
    if(finishedLabel.textContent!==finishedText){
      finishedLabel.textContent=finishedText;
      finishedLabel.setAttribute('aria-label',finishedText);
    }
    monitorActivity(busy);
  };
  const clearActivity=()=>{resetWaitCheck();clearRecovery();monitorActivity(false);awaitingSince=formatAttempt=liveAttempt=finishedAttempt=undefined;modelSequence=0;nextDocument=documentCall=false;requestNumber=fragments=0;activityRows.clear();clearEarlier();seenEvents.clear();operationStates.clear();earlyOperations.clear();settledRuns.clear();terminalSnapshot=streamNotice=undefined;pendingMcpOperations.clear();runningList.replaceChildren();finishedList.replaceChildren();finished.open=false;activityStage='';activityApprovals=0;activityPhase='Ready';};
  const parseArguments=value=>{try{return typeof value==='string'?JSON.parse(value):value&&typeof value==='object'?value:{};}catch{return {};}};
  const toolLabel=name=>({'find_program':'Program lookup','read_file':'Reading file','list_files':'Listing files','search_files':'Searching files','create_file':'Creating file','replace_file':'Updating file','patch_file':'Editing file','edit_file':'Editing file','run_process':'Command','delete_file':'Deleting file'}[name]||String(name||'Tool').replaceAll('_',' '));
  const cleanTarget=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').split(/[?#]/)[0].slice(0,4096):'';
  // Describe observable actions locally. Never echo command bodies, option
  // values, search terms, patch text, or arbitrary MCP arguments.
  function activityPurpose(name,args){
    const actions={read_file:'Read file',list_files:'List directory',search_files:'Search file contents',
      create_file:'Create file',replace_file:'Replace file',patch_file:'Apply patch',edit_file:'Edit file',
      delete_file:'Delete file',find_program:'Locate executable',wait_process:'Wait for process',
      stop_process:'Stop process',run_validation:'Run validation',browser_check:'Check browser state',
      browser_use:'Interact with browser',desktop_use:'Interact with desktop',download:'Download file'};
    if(/^mcp_[0-9a-f]{48}$/.test(name))return 'Call external tool';
    if(!['run_process','run_command'].includes(name))return Object.hasOwn(actions,name)?actions[name]:toolLabel(name);
    const profile=cleanTarget(args.profile||args.profile_id||args.executable).split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/,'');
    const argv=Array.isArray(args.arguments)&&args.arguments.every(x=>typeof x==='string')?args.arguments:[];
    if(profile==='scp'||profile==='sftp')return 'Transfer files';
    let prefix='',command=[profile,...argv].join(' ');
    if(profile==='ssh'){
      let i=0;
      while(i<argv.length&&argv[i].startsWith('-')){
        const option=argv[i++];
        if(option==='--')break;
        if(/^-[BbcDEeFIiJLlmOopQRSWw]$/.test(option))i++;
        else if(!/^-(?:[46AaCfGgKkMNnqsTtVvXxYy]+|[BbcDEeFIiJLlmOopQRSWw].+)$/.test(option))return 'Remote command';
      }
      const host=(argv[i]||'').split('@').pop();
      if(!/^[a-z0-9][a-z0-9._-]{0,95}$/i.test(host))return 'Remote command';
      prefix=host+' · ';
      command=argv.slice(i+1).join(' ');
    }
    const categories=[
      [/\bsystemctl\b[^;&|\n]*\b(restart|start|stop|enable|disable|reload)\b/i,'Change service state'],
      [/\b(ctest|pytest|unittest|npm test)\b/i,'Run tests'],
      [/\b(cmake|ninja|make|msbuild|dotnet build)\b/i,'Build or configure project'],
      [/\b(scp|rsync|sftp)\b/i,'Transfer files'],
      [/\b(git)\s+(status|diff|log|show|branch)\b/i,'Inspect repository'],
      [/\b(journalctl|tail)\b/i,'Read logs or file output'],
      [/\bsystemctl\b/i,'Inspect service'],
      [/\b(nvidia-smi|lscpu|df|free|uptime|lsblk)\b/i,'Check system resources'],
      [/\b(grep|rg|find)\b/i,'Search files'],
      [/\b(cat|head|ls|stat|dir|type)\b/i,'Inspect files']
    ];
    const labels=categories.filter(([pattern])=>pattern.test(command)).slice(0,2).map(([,label])=>label);
    return prefix+(labels.join(' · ')||(prefix?'Remote command':args.background?'Start background process':'Run command'));
  }
  const resourceLabel=args=>{
    if(args.port && Number.isInteger(args.port))return 'localhost:'+args.port;
    if(args.url||args.uri){try{const u=new URL(args.url||args.uri);return /^https?:$/.test(u.protocol)?u.origin:'';}catch{return '';}}
    const label=cleanTarget(args.path||args.file_path||args.executable||args.profile||args.profile_id);
    return label.includes('://')?'':label;
  };
  const visualFor=name=>({
    find_program:'read',read_file:'read',list_files:'read',search_files:'read',edit_file:'write',replace_file:'write',
    patch_file:'write',create_file:'write',delete_file:'delete',run_process:'command',run_command:'command',
    run_validation:'command',browser_use:'browser',browser_check:'browser',dev_server:'browser',download:'download'
  })[name]||'peer';
  const icons={
    read:['M4 2h10l4 4v14H4Z M14 2v5h4','M7 10h8m-8 4h6'],
    write:['M4 3h9M4 3v17h15v-7M7 17h5','M9 13l1-4 8-8 3 3-8 8Z'],
    command:['M2 4h20v16H2Z M6 9l3 3-3 3','M12 15h5'],
    browser:['M2 4h20v16H2Z M2 8h20','M10 10v7l2-2 3 3 1-1-3-3 3-1Z'],
    download:['M3 16v5h18v-5','M12 4v11m-5-5 5 5 5-5'],
    upload:['M3 16v5h18v-5','M12 16V5m-5 5 5-5 5 5'],
    delete:['M5 7h14l-1 14H6Z','M3 4h18M9 2h6'],
    peer:['M2 6h4v12H2ZM18 6h4v12h-4Z','M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0']
  };
  // Only display fixed action names and a URL origin. Never project typed
  // text, query strings, filenames or arbitrary model fields into activity.
  const browserActions=new Map(Object.entries({
    navigate:'Open page',snapshot:'Read page',accessibility:'Read accessibility tree',search:'Search web',
    click:'Click control',type:'Fill field',select:'Select option',hover:'Hover over control',drag:'Drag control',
    enter:'Press Enter',key:'Press key',scroll:'Scroll page',wait:'Wait for text',back:'Go back',forward:'Go forward',
    reload:'Reload page',tabs:'List tabs',new_tab:'Open tab',switch_tab:'Switch tab',close_tab:'Close tab',
    console:'Read console',network:'Check network',mobile:'Use mobile view',desktop:'Restore desktop view',
    dialog:'Read dialog',accept:'Accept dialog',dismiss:'Dismiss dialog',upload:'Upload file',download:'Download file',
    downloads:'List downloads',pdf:'Read PDF',screenshot:'Capture screenshot'
  }));
  // Peer schemas are independent of native tool schemas. Even a field
  // named "path" can contain private input. Only show bound identifiers.
  const peerIdentifier=value=>typeof value==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(value)?value:'';
  function makeActivityRow(scope,data){
    const isMcp=/^mcp_[0-9a-f]{48}$/.test(data.name);
    const raw=isMcp?{}:parseArguments(data.arguments||data.arguments_json)||{};
    const desktop=data.name==='desktop_use';
    const browser=data.name==='browser_use';
    const args=desktop?{action:raw.action}:browser?{action:raw.action,url:raw.url}:raw;
    const kind=browser&&(args.action==='upload'||args.action==='download')?args.action:visualFor(data.name);
    const resource=desktop?(args.action==='status'?'Desktop access':args.action==='inspect'?'Focused document':'Desktop MCP'):resourceLabel(args);
    const card=make('details',undefined,'activity-item'),summary=make('summary'),dot=make('span',undefined,'activity-dot');
    const label=make('span',undefined,'activity-tool-label'),stateLabel=make('span',undefined,'activity-tool-state');
    const detail=make('pre'),output=make('pre',undefined,'activity-output'),duration=make('small');
    const target=browser?(browserActions.get(args.action)||'Browser action'):isMcp?'MCP tool':(args.path||args.executable?resource.split(/[\\/]/).pop():resource)||toolLabel(data.name);
    const action=['start','stop','restart','status','snapshot','click','open','navigate','type','scroll'].includes(args.action)?args.action:'';
    label.append(make('strong',data.name==='search_files'&&target==='.'?'Workspace':target));
    if(resource&&resource!==target&&!isMcp)label.append(make('small',resource));
    if(action&&!browser)label.append(make('small',action));
    const purpose=activityPurpose(data.name,args);
    if(purpose&&purpose!==target)label.append(make('small',purpose,'activity-purpose'));
    label.append(duration);
    dot.setAttribute('aria-hidden','true');
    const paths=icons[kind];
    dot.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[0]+'"/><path d="'+paths[1]+'"/></svg>';
    card.dataset.kind=kind;output.hidden=true;summary.append(dot,label,stateLabel);card.append(summary,output,detail);
    const row={scope,name:data.name,callId:data.call_id,activityId:typeof data.activity_id==="string"?data.activity_id:"",isMcp,args,card,summary,detail,output,stateLabel,kind,duration,
      started:Date.now(),updated:Date.now(),boundId:data.operation_id,operationId:data.operation_id,
      label:toolLabel(data.name),resource,state:'running',tail:''};
    summary.addEventListener('click',event=>{
      if(card.dataset.phase!=='waiting')return;
      event.preventDefault();
      const list=byId('operation-activity');
      // A tool name or path can match several operations. Never choose one
      // arbitrarily or move focus to an Allow button.
      const sections=row.reviewId?[...byId('operations').children].filter(item=>item.dataset.operationId===row.reviewId):[];
      const section=sections.length===1?sections[0]:undefined;
      byId('run-activity').open=true;
      list.open=true;
      const target=section||list.querySelector('summary');
      if(section)section.tabIndex=-1;
      target.focus({preventScroll:true});
      target.scrollIntoView?.({block:'start',behavior:'auto'});
    });
    return row;
  }
  const renderActivityRow=(row,state,result,archived=false)=>{
    if(state==='completed'&&!row.isMcp&&row.name==='edit_file'&&result?.skipped==='duplicate_edit')
      state='skipped';
    const prior=row.state;row.state=state;row.card.dataset.state=state;row.stateLabel.textContent=state==='running'?'Running':state==='completed'?'Done':state==='failed'?'Failed':'Interrupted';
    const focused=document.activeElement;
    const follow=state!=='running'&&row.card.contains(focused);
    if(state!=='running'&&prior==='running'&&!follow)row.card.open=false;
    if(state==='running')runningList.append(row.card);
    else{
      delete row.card.dataset.stalled;
      row.elapsed=Number.isSafeInteger(result?.elapsed_ms)&&result.elapsed_ms>=0?result.elapsed_ms+' ms':'';
      row.duration.textContent=row.elapsed;
      // Keep a keyboard user's place when this very row settles. Other
      // completions must not open history, move focus or scroll the pane.
      if(follow){finished.hidden=false;finished.open=true;}
      if(follow&&typeof finishedList.moveBefore==='function'&&row.card.isConnected)
        finishedList.moveBefore(row.card,null);
      else if(!archived)finishedList.append(row.card);
      if(follow){
        if(document.activeElement!==focused)focused.focus({preventScroll:true});
        focused.scrollIntoView?.({block:'nearest',inline:'nearest'});
      }
    }
    const evidence={tool:row.isMcp?'MCP':row.name,target:row.resource,state};
    if(row.name==='browser_use')evidence.action=browserActions.get(row.args.action)||'Browser action';
    if(state==='skipped'){
      evidence.reason='duplicate_edit';
      row.duration.before(make('small','Already applied'));
    }
    if(state==='failed' && !row.isMcp && row.name==='create_file' && result?.failure_code==='target_exists'){
      evidence.failure_code='target_exists';
      row.duration.before(make('small','Path already exists · Nothing created'));
    }
    if(state==='failed' && !row.isMcp && row.name==='edit_file'){
      const reason=new Map([['invalid_arguments','Invalid edit arguments'],['content_conflict','Text did not match'],['duplicate_binding','Duplicate local declaration'],
        ['too_many_matches','More matches than requested · Edit not applied'],
        ['too_few_matches','Fewer matches than requested · Edit not applied'],
        ['command_input_changed','Command input changed'],
        ['file_version_conflict','File changed'],['workspace_access_denied','Path denied'],
        ['file_unavailable','File unavailable'],['permission_denied','Permission denied']]).get(result?.failure_code);
      if(reason){
        evidence.failure_code=result.failure_code;
        row.duration.before(make('small',reason));
      }
    }
    if(row.kind==='command'&&row.elapsed)evidence.tool_elapsed_ms=result.elapsed_ms;
    if(row.kind==='command'&&validExit(result?.exit_code))evidence.exit_code=result.exit_code;
    if(row.name==='find_program'&&!row.isMcp&&state==='completed'&&typeof result?.found==='boolean'){
      row.searchReport=result.found?'Found locally · Not run':'Not found in command search';
      row.duration.before(make('small',row.searchReport));
      evidence.found=result.found;
    }
    if(row.name==='list_files'&&!row.isMcp&&state==='completed'&&result){
      const {offset,entry_count:n,next_offset:next,scan_limit:limited=false,truncated}=result;
      if(Number.isSafeInteger(offset)&&offset>0&&offset<=1000&&Number.isSafeInteger(n)&&n>=0&&n<=64&&
         offset+n<=1001&&typeof limited==='boolean'&&truncated===(limited||next!==undefined)&&
         (next===undefined||(n===64&&next===offset+n&&next<=1000))){
        const span=n===0?'No entries on this page':n===1?'Entry '+offset:'Entries '+offset+'–'+(offset+n-1);
        row.readRange=span+(next!==undefined?' · More available':'')+(limited?' · Scan limit reached':!truncated?' · End of listing':'');
        row.duration.before(make('small',row.readRange));
        Object.assign(evidence,{offset,entry_count:n,truncated,scan_limit:limited});
        if(next!==undefined)evidence.next_offset=next;
      }
    }
    if(row.name==='read_file'&&!row.isMcp&&state==='completed'&&result){
      const {offset,lines_read:count,has_more:more,content_sha256:revision}=result;
      if(Number.isSafeInteger(offset)&&offset>0&&Number.isSafeInteger(count)&&count>=0&&count<=200&&
         Number.isSafeInteger(offset+count)&&typeof more==='boolean'&&(count||!more)){
        const span=count===0?'No lines':count===1?'Line '+offset:'Lines '+offset+'–'+(offset+count-1);
        row.readRange=span+(more?' · More available':' · End of file');
        row.duration.before(make('small',row.readRange));
        Object.assign(evidence,{offset,lines_read:count,has_more:more});
        if(typeof revision==='string'&&/^[0-9a-f]{64}$/.test(revision))evidence.content_sha256=revision;
      }
    }
    if(row.name==='search_files'&&!row.isMcp&&state==='completed'&&Number.isSafeInteger(result?.matches)&&result.matches>=0&&
       Number.isSafeInteger(result.scanned_files)&&result.scanned_files>=0&&typeof result.truncated==='boolean'){
      const {matches,scanned_files,truncated}=result;
      const skipped=Number.isSafeInteger(result.skipped_entries)&&result.skipped_entries>0?result.skipped_entries:0;
      const ignored=Number.isSafeInteger(result.ignored_entries)&&result.ignored_entries>=0?result.ignored_entries:undefined;
      const limits=truncated&&Array.isArray(result.limits)?
        [...new Set(result.limits.slice(0,10).filter(key=>searchLimits.has(key)))]:[];
      const report=matches+(matches===1?' match':' matches')+' · '+scanned_files+(scanned_files===1?' file':' files')+
        (ignored?' · '+ignored+' ignored':'')+(skipped?' · '+skipped+' skipped':'')+
        (truncated?' · Partial results':'')+(limits.length?' ('+limits.map(key=>searchLimits.get(key)).join(', ')+')':'');
      row.searchReport=report;
      row.duration.before(make('small',report));
      Object.assign(evidence,{matches,scanned_files,truncated,skipped_entries:skipped});
      if(ignored!==undefined)evidence.ignored_entries=ignored;
      if(limits.length)evidence.limits=limits;
    }
    row.evidence=evidence;row.detail.textContent=JSON.stringify(evidence,null,2);
  };
  function saveEarlier(saved,row){
    if(saved.state==='failed')earlierFailures--;
    Object.assign(saved,{testResult:row.testResult,state:row.card.dataset.state,phase:row.card.dataset.phase,
      toolState:row.state,resource:row.resource,elapsed:row.elapsed,readRange:row.readRange,searchReport:row.searchReport,
      fixed:[...row.summary.querySelectorAll('small')].filter(el=>
        el!==row.duration&&el!==row.testLabel&&el!==row.checkLabel).map(el=>el.textContent),
      title:row.summary.querySelector('strong').textContent,
      notes:[...row.summary.querySelectorAll('small')].map(el=>el.textContent).filter(Boolean),
      outcome:row.stateLabel.textContent,detail:row.detail.textContent,
      operationPhase:row.operationPhase,receipt:row.receipt,check:row.check});
    if(saved.state==='failed')earlierFailures++;
    if(saved.index>=pageStart&&saved.index<pageEnd)
      paintEarlier(earlierPage.children[saved.index-pageStart],saved);
  }
  // Reuse the current-row projection only when an exact binding advances.
  // The temporary card never enters the live list or receives focus.
  function reconcileEarlier(key){
    const saved=archivedOperations.get(key);
    if(!saved)return;
    const binding=operationStates.get(key),early=earlyOperations.get(key);
    const rank=operationRank[saved.operationPhase]||0;
    if(!(operationRank[binding?.state]>rank||operationRank[early?.state]>rank||
       (binding?.receipt&&(!saved.receipt||(binding.receipt.reconciled&&!saved.receipt.reconciled)))||
       (binding?.check&&binding.check!==saved.check)))return;
    refreshEarlier(saved);
  }
  function refreshEarlier(saved,completion){
    const row=makeActivityRow(saved.scope,{name:saved.name,operation_id:saved.boundId,arguments:{action:saved.action}});
    Object.assign(row,{state:saved.toolState,resource:saved.resource,elapsed:saved.elapsed,
      readRange:saved.readRange,searchReport:saved.searchReport,evidence:JSON.parse(saved.detail),operationPhase:saved.operationPhase,
      receipt:saved.receipt,check:saved.check});
    row.card.dataset.state=saved.state;
    row.summary.querySelector('strong').textContent=saved.title;
    row.summary.querySelector('.activity-purpose')?.remove();
    for(const text of saved.fixed)row.duration.before(make('small',text));
    row.duration.textContent=saved.elapsed||'';
    row.detail.textContent=saved.detail;
    if(completion)renderActivityRow(row,completion.state,completion.result,true);
    syncOperationRow(row,new Set());
    saveEarlier(saved,row);
    updateRange();
  }
  function trimActivity(){
    while(finishedList.childElementCount>100){
      const card=[...finishedList.children].find(item=>!item.contains(document.activeElement));
      const entry=[...activityRows].find(([,row])=>row.card===card);
      if(!entry)return;
      const [key,row]=entry;
      const saved={index:archive.length,sequence:row.sequence,scope:row.scope,name:row.name,kind:row.kind,boundId:row.boundId,folder:row.args.folder_id,
        action:row.args.action==='navigate'?'navigate':undefined};
      saveEarlier(saved,row);
      archive.push(saved);archivedKeys.set(key,saved);
      if(row.boundId)archivedOperations.set(operationKey(row.scope,row.boundId),saved);
      card.remove();activityRows.delete(key);updateRange();
    }
  }
  // A counter from complete stdout lines only. Exit status comes from the operation.
  const commandProgress=(stream,executable)=>{
    const program=executable.split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/,'');
    if(!['ctest','cmake','ninja'].includes(program))return '';
    if(stream.dataset.outputBytes)return '';
    const stdout=[...stream.querySelectorAll('.process-output')].find(part=>{
      const label=part.querySelector('summary').textContent;
      return label.startsWith('stdout · ')&&label.includes('UTF-8');
    });
    if(!stdout)return '';
    const ctest=program==='ctest';
    const pattern=ctest?/^ *([1-9]\d{0,6})\/([1-9]\d{0,6}) Test +# *[1-9]\d{0,6}: [^\n]+\n/gm:
      /^\[([1-9]\d{0,6})\/([1-9]\d{0,6})\] [^\n]+\n/gm;
    let done=0,total=0;
    for(const match of stdout.querySelector('pre').textContent.matchAll(pattern)){
      if(+match[1]!==done+1||+match[1]>+match[2]||(total&&total!==+match[2]))return '';
      done++;total=+match[2];
    }
    return done?(ctest?'CTest':'Ninja')+' output · '+done+'/'+total:'';
  };
  const flushOutput=()=>{outputFrame=undefined;for(const row of activityRows.values())if(row.outputDirty){row.outputDirty=false;const follow=row.output.scrollHeight-row.output.scrollTop-row.output.clientHeight<24;row.output.hidden=false;row.output.textContent=row.tail;if(follow)row.output.scrollTop=row.output.scrollHeight;}};
  function recordCommandUpdate(row,data,now){
    if(!row.executingSince||row.boundId!==data.operation_id)return;
    const at=data.at_ms;
    // Old backends omitted output timestamps. A malformed or reordered
    // timestamp must not make a quiet command look newly active.
    const stamp=at===undefined?row.updated:at;
    if(Number.isSafeInteger(stamp)&&stamp>=(row.commandUpdate??row.executingSince)&&stamp<=now)
      row.commandUpdate=stamp;
  }
  const handleActivityEvent=(event,child,lastObservedMs,toolStartedMs,executionObservedMs)=>{
    if(!event||typeof event.kind!=='string')return;
    const kind=event.kind,data=event.data||{},scope=child||event.run_id||activityRun||'root';
    if(!child && activityRun && event.run_id && event.run_id!==activityRun)return;
    const receipt=Number.isSafeInteger(event.seq)?scope+':'+event.seq:undefined;if(receipt&&seenEvents.has(receipt))return;if(receipt){seenEvents.add(receipt);if(seenEvents.size>4096)seenEvents.delete(seenEvents.values().next().value);}
    if(kind==='agent.provider_traffic')return;
    const late=settledRuns.has(scope);
    const replay=late&&scope===terminalSnapshot;
    // Surface the final sequence rejection even when restoring a settled run.
    // The earlier correction notice describes a different model request.
    if(!child&&(!late||replay)&&event.run_id===activityRun&&Number.isSafeInteger(event.seq)&&
       event.seq>recoverySequence&&kind==='run.failed'&&data.reason==='provider_incomplete_action'&&
       data.action_error==='invalid_sequence'){
      recoverySequence=event.seq;pendingActionReason=undefined;
      recoveryNote.textContent='Invalid action sequence. xMind skipped this proposal.';
      recoveryNote.hidden=false;
    }
    if(!child&&(!late||replay)&&Number.isSafeInteger(event.seq)&&event.seq>recoverySequence&&
       (kind==='tool.started'||kind==='operation.awaiting_approval'||kind==='run.completed')){
      recoverySequence=event.seq;
      if(!recoveryNote.hidden&&recoveryNote.textContent!==recoveryReasons.get('agent.test_evidence_restored')&&
         !recoveryNote.textContent.startsWith('Earlier attempt · '))
        recoveryNote.textContent='Earlier attempt · '+recoveryNote.textContent;
    }
    if(replay&&kind.startsWith('run.')&&terminalPhase(kind.slice(4)))terminalSnapshot=undefined;
    // Restored worker tools receive their operation identity after tool.started.
    const workerClaim=kind==='worker.process.effect_claimed'||kind==='worker.remote.effect_claimed';
    if(late&&!kind.startsWith('operation.')&&kind!=='tool.completed'&&kind!=='tool.failed'&&
       !(replay&&(kind==='tool.started'||workerClaim||(!child&&recoveryReasons.has(kind)))))return;
    // Stale model events cannot reset silence or replace the current phase.
    // Tool and operation receipts still reconcile independently by identity.
    if(!child&&!late&&(kind.startsWith('model.')||kind.startsWith('budget.model_call.')||
       kind==='agent.model_call_limits'||kind==='agent.incomplete_action_retry')){
      if(Number.isSafeInteger(event.seq)&&event.seq<=modelSequence)return;
      if((kind==='budget.model_call.finished'||kind==='budget.model_call.interrupted'||kind==='agent.model_call_limits')&&
         liveAttempt&&liveAttempt!==data.attempt_id)return;
      if(kind==='agent.incomplete_action_retry'&&data.rejected_attempt!==undefined&&
         (!finishedAttempt||finishedAttempt!==data.rejected_attempt))return;
      if(Number.isSafeInteger(event.seq))modelSequence=event.seq;
    }
    if(kind==='process.status'){
      if(late||!['running','waiting_for_children'].includes(data.state)||!data.operation_id||!Number.isSafeInteger(data.at_ms))return;
      const rows=[...activityRows.values()].filter(row=>row.scope===scope&&executingCommand(row)&&
        row.boundId===data.operation_id&&row.operationId===data.operation_id);
      if(rows.length!==1)return;
      const row=rows[0],now=Date.now();
      if(data.at_ms<=(row.commandUpdate??row.executingSince)||data.at_ms>now)return;
      recordCommandUpdate(row,data,now);
      if(row.commandUpdate!==data.at_ms)return;
      row.lastCheck=data.at_ms;
      row.waitingForChildren=data.state==='waiting_for_children';
      lastUpdate=Math.max(lastUpdate||0,data.at_ms);
      syncActivity();
      return;
    }
    if(kind==='process.progress'){
      // The shared renderer validates monotonic counts and the stream profile.
      // Only update the exact executing command. Late samples cannot start a clock.
      const stream=[...byId('process-streams').children].find(card=>card.dataset.operationId===data.operation_id);
      const rows=[...activityRows.values()].filter(row=>row.scope===scope&&executingCommand(row)&&
        row.operationId===data.operation_id&&(!row.boundId||row.boundId===data.operation_id));
      if(!stream||rows.length!==1||!Number.isSafeInteger(data.output_bytes)||
         stream.dataset.outputBytes!==String(data.output_bytes)||data.output_bytes<=(rows[0].observedBytes||0))return;
      const row=rows[0],now=Date.now();
      row.observedBytes=data.output_bytes;
      const bytes=data.output_bytes.toLocaleString('en-US')+' bytes observed · Preview limited';
      row.progressLabel=row.previewStep?'Last Ninja step in preview · '+row.previewStep+' · '+bytes:bytes;
      lastUpdate=row.updated=Number.isSafeInteger(lastObservedMs)&&lastObservedMs>0&&lastObservedMs<=now?lastObservedMs:now;
      recordCommandUpdate(row,data,now);
      syncActivity();
      return;
    }
    const received=Date.now();
    if(!late)lastUpdate=Number.isSafeInteger(lastObservedMs)&&lastObservedMs>0&&lastObservedMs<=received?lastObservedMs:received;
    if(!child&&kind==='run.running'&&!backendStart&&Number.isSafeInteger(data.started_ms)&&data.started_ms>0&&data.started_ms<=received+activityClockSkewMs)
      backendStart=data.started_ms;
    if(!child&&['model.text','model.reasoning','model.tool_delta','model.refusal','model.usage','model.finish'].includes(kind))
      awaitingSince=undefined;
    if(!child&&kind==='model.http_response'&&liveAttempt&&Number.isInteger(data.status)&&data.status>=400&&data.status<=599){
      // Stop the first-output wait, but leave settlement to the native run.
      awaitingSince=undefined;
      activityStage='Provider HTTP '+data.status+' · Waiting for backend…';syncActivity();return;
    }
    if(!child&&(kind==='model.http_first_body'||(kind==='model.http_response'&&Number.isInteger(data.status)&&data.status>=200&&data.status<300))){
      activityStage=documentCall?'Receiving complete reply…':'Waiting for first token…';syncActivity();return;
    }
    if(!child&&kind==='agent.model_call_limits'&&formatAttempt&&formatAttempt===data.attempt_id){
      formatAttempt=undefined;
      if(Number.isSafeInteger(data.deadline_ms)&&data.deadline_ms>0&&data.deadline_ms<=900000)
        waitLimit=data.deadline_ms;
      if(data.response_format==='json'||data.response_format==='stream'){
        documentCall=data.response_format==='json';
        activityStage=documentCall?'Waiting for complete reply…':'Waiting for model…';syncActivity();
      }
      return;
    }
    if(!child&&(kind==='budget.model_call.finished'||kind==='budget.model_call.interrupted')){
      finishedAttempt=kind==='budget.model_call.finished'?liveAttempt:undefined;
      awaitingSince=liveAttempt=formatAttempt=undefined;
      activityStage='';syncActivity();return;
    }
    if(workerClaim){
      // The backend creates an operation after tool.started. Model call IDs
      // may repeat in later attempts, even inside the same run.
      if(![data.attempt_id,data.call_id,data.operation_id].every(v=>typeof v==='string'&&v))return;
      const prefix=scope+':'+data.attempt_id+':';
      const matches=[...activityRows.values()].filter(row=>row.scope===scope&&
        (kind==='worker.process.effect_claimed'?row.name==='run_process':row.isMcp)&&
        row.callId===data.call_id&&row.activityId?.startsWith(prefix)&&/^\d+$/.test(row.activityId.slice(prefix.length)));
      if(matches.length!==1)return;
      const row=matches[0];
      if(row.boundId||(row.operationId&&row.operationId!==data.operation_id))return;
      row.boundId=row.operationId=data.operation_id;
      syncActivity();
      return;
    }
    if(kind.startsWith('operation.')&&data.operation_id){
      const row=[...activityRows.values()].find(item=>item.scope===scope&&item.boundId===data.operation_id);
      const phase=kind.slice('operation.'.length);
      const executionObserved=phase==='executing'&&Number.isSafeInteger(executionObservedMs)&&
        executionObservedMs>0&&executionObservedMs<=received?executionObservedMs:undefined;
      const executingSince=phase==='executing'&&data.tool==='run_process'&&Number.isSafeInteger(data.at_ms)&&
        data.at_ms>0&&data.at_ms<=received&&(child||!backendStart||data.at_ms>=backendStart)?data.at_ms:undefined;
      if(row){
        if(executingSince&&!row.executingSince)row.executingSince=executingSince;
        if(executionObserved&&!row.executionObserved)row.executionObserved=executionObserved;
        advanceOperation(row,phase,lastUpdate);syncActivity();
      }else if((!late||replay||archivedOperations.has(operationKey(scope,data.operation_id)))&&Object.hasOwn(operationRank,phase)){
        const key=operationKey(scope,data.operation_id);
        if(operationRank[phase]>(operationRank[earlyOperations.get(key)?.state]||0))
          remember(earlyOperations,key,{state:phase,observed:lastUpdate,executionObserved,executingSince});
        if(archivedOperations.has(key)){reconcileEarlier(key);syncActivity();}
      }
      return;
    }
    if(!child && kind==='budget.model_call.started'){
      pendingActionReason=undefined;
      formatAttempt=typeof data.attempt_id==='string'&&/^[a-f0-9]{32}$/.test(data.attempt_id)?data.attempt_id:undefined;
      resetWaitCheck();liveAttempt=formatAttempt;finishedAttempt=undefined;
      awaitingSince=liveAttempt&&event.run_id===activityRun&&Number.isSafeInteger(data.at_ms)&&
        data.at_ms>0&&data.at_ms<=received+activityClockSkewMs&&(!backendStart||data.at_ms>=backendStart)?data.at_ms:undefined;
      documentCall=nextDocument;nextDocument=false;
      requestNumber++;fragments=0;activityStage=documentCall?'Waiting for complete reply…':'Waiting for model…';syncActivity();return;
    }
    if(!child&&recoveryReasons.has(kind)&&(!activityRun||!event.run_id||event.run_id===activityRun)){
      if(Number.isSafeInteger(event.seq)){
        if(event.seq<=recoverySequence)return;
        recoverySequence=event.seq;
      }
      if(kind==='agent.incomplete_action_retry')nextDocument=data.retry_format==='json';
      // A model-call finish can separate the rejection from its retry.
      // Keep only the local label and consume it at most once.
      const reason=pendingActionReason;
      pendingActionReason=undefined;
      if(kind==='agent.invalid_proposal'){
        if(['missing_tool','non_object','syntax','trailing_content','receipt'].includes(data.shape))
          pendingActionReason=rejectedProposalLabels.get(data.shape);
        recoveryNote.textContent=rejectedProposalLabels.get(data.shape)||recoveryReasons.get(kind);
        recoveryNote.hidden=false;return;
      }
      const code=data?.previous_exit_code;
      recoveryNote.textContent=kind==='agent.model_timeout_retry'&&data.source==='provider'&&data.phase==='response_body'
        ?'The provider timed out before returning any model output. Retrying once with the recorded tool results.':
        kind==='agent.command_repeat_skipped'&&Number.isInteger(code)&&code>=0&&code<=255
        ?'Skipped a duplicate command. Previous exit code '+code+'.' :
        kind==='agent.file_continuation'&&data.timeout_kind==='deadline'
        ?'The model timed out while drafting a file. xMind requested the rest of the file. The draft has not been written.':
        kind==='agent.incomplete_action_retry'&&data.action_error==='empty'&&data.retry_format==='json'
        ?'The provider returned no usable reply text. It can report output tokens even when the reply is empty. xMind skipped that attempt and requested a complete reply.':
        kind==='agent.incomplete_action_retry'&&data.action_error==='invalid_action'
        ?(reason&&reason===recoveryNote.textContent?reason+' xMind requested a correction.':
          'The model used an invalid action format. xMind did not run that proposal and requested a correction.'):
        kind==='agent.incomplete_action_retry'&&data.action_error==='missing_plan'
        ?'The model did not submit the required plan. xMind requested a plan before starting work.':
        kind==='agent.incomplete_action_retry'&&data.action_error==='invalid_block'
          ?blockRetryLabel(recoveryNote.textContent):
        kind==='agent.incomplete_action_retry'&&data.action_error==='invalid_edit'
        ?editRetryLabel(recoveryNote.textContent):recoveryReasons.get(kind);
      recoveryNote.hidden=false;return;
    }
    if(!kind.startsWith('tool.')&&kind!=='process.output'){
      if(['run.queued','run.running','run.paused','run.completed','run.failed','run.cancelled'].includes(kind)){
        const phase=kind.slice(4);
        if(!child){activityPhase=phase;if(!activePhase())activityStage='';}
        if(terminalPhase(phase))settleActivity(scope,phase);
        syncActivity();
      }
      else if(!child&&(kind==='model.text'||kind==='model.reasoning'||kind==='model.tool_delta')){
        if(kind==='model.text'&&!data.pending)fragments++;
        const stage=kind==='model.text'&&data.pending?(draftProgressLabels.get(data.draft)||'Receiving model output…'):
          kind==='model.tool_delta'?'Preparing tools…':kind==='model.text'?'Writing response…':'Thinking…';
        if(activityStage!==stage){activityStage=stage;syncActivity();}
      }
      return;
    }
    if(kind==='process.output'){
      const stream=[...byId('process-streams').children].find(card=>card.dataset.operationId===data.operation_id),candidates=[...activityRows.values()].filter(row=>row.scope===scope&&['run_process','run_command','run_validation'].includes(row.name)&&row.state==='running'&&(!row.operationId||row.operationId===data.operation_id));
      // Reuse the shared renderer's validated, offset-aware UTF-8 output.
      if(stream&&candidates.length===1){
        const row=candidates[0];row.updated=lastUpdate;row.operationId=data.operation_id;
        recordCommandUpdate(row,data,received);
        if(row.name==='run_command'&&row.boundId===data.operation_id&&!row.observedBytes&&typeof row.args?.executable==='string'){
          const label=commandProgress(stream,row.args.executable);
          row.previewStep=label.startsWith('Ninja output · ')?label.slice('Ninja output · '.length):'';
          if(label!==row.progressLabel){row.progressLabel=label;syncActivity();}
        }
        row.tail=[...stream.querySelectorAll('.process-output')].map(part=>part.querySelector('summary').textContent+'\n'+part.querySelector('pre').textContent).join('\n').slice(-4000);row.outputDirty=true;if(outputFrame===undefined)outputFrame=window.requestAnimationFrame?window.requestAnimationFrame(flushOutput):setTimeout(flushOutput,16);}
      return;
    }
    if(!['tool.started','tool.completed','tool.failed'].includes(kind))return;
    const identity=data.activity_id||data.call_id||data.plan_node_id;let key=identity?scope+':'+identity:undefined,row=key&&activityRows.get(key);
    const saved=key?archivedKeys.get(key):data.operation_id&&archivedOperations.get(operationKey(scope,data.operation_id));
    const toolState=kind==='tool.started'?(late?'interrupted':'running'):
      kind==='tool.failed'||data.data?.error||(Number.isInteger(data.data?.exit_code)&&data.data.exit_code!==0)?'failed':'completed';
    if(saved){
      // A terminal status can precede the last tool event during replay.
      if(late&&saved.toolState==='interrupted'&&kind!=='tool.started'&&saved.name===data.name&&
         (!data.operation_id||data.operation_id===saved.boundId)){
        refreshEarlier(saved,{state:toolState,result:data.data});
        syncActivity();
      }
      return;
    }
    if(!row&&kind!=='tool.started'&&!identity){
      const candidates=[...activityRows.values()].filter(item=>item.scope===scope&&item.name===data.name&&
        (data.operation_id?item.boundId===data.operation_id:item.state==='running'));
      if(candidates.length===1)row=candidates[0];
    }
    if(row && (kind==='tool.started'||(row.state!=='running'&&!(late&&row.state==='interrupted'))))return;
    if(!row){key=key||scope+':display-'+(++activityCounter);row=makeActivityRow(scope,data);activityRows.set(key,row);}
    if(kind==='tool.started'){
      row.started=Number.isSafeInteger(toolStartedMs)&&toolStartedMs>0&&toolStartedMs<=received?toolStartedMs:lastUpdate;
      row.updated=row.started;
      row.observed=lastUpdate;
    }
    if(!child&&event.run_id===activityRun&&kind!=='tool.started'&&Number.isSafeInteger(event.seq))
      row.sequence=event.seq;
    if(!child&&event.run_id===activityRun&&kind!=='tool.started'&&row.kind==='command'&&
       row.boundId&&row.boundId===data.operation_id&&row.name===data.name&&Number.isSafeInteger(event.seq))
      row.commandSequence=event.seq;
    renderActivityRow(row,toolState,kind==='tool.started'?undefined:data.data);
    if(!late)activityStage='';
    syncActivity();
  };
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin)return;const message=event.data;if(!message||typeof message!=='object')return;
    if(message.type==='session-goal'){displayGoal(message);return;}
    if(message.type==='goal-review-settled'){
      if(goalReview&&goalReview.session===message.session&&goalReview.run===message.run&&
        goalReview.revision===message.revision)goalReview.release();
      return;
    }
    if(message.type==='reset-run')displayGoal({});
    if(message.type==='model-wait-status'){
      if(waitCheckAt&&liveAttempt&&message.run_id===activityRun&&message.attempt_id===liveAttempt){
        waitCheckedAt=Date.now();
        waitConfirmed=message.confirmed===true;
      }
      return;
    }
    if(message.type==='stream-state'&&message.run_id===activityRun){
      if(message.state==='live')streamNotice=undefined;
      else if(streamLabels.has(message.state))streamNotice=streamLabels.get(message.state);
      else return;
      syncActivity();
    }
    else if(message.type==='submission-disconnected'){streamNotice=streamLabels.get('retrying');syncActivity();}
    else if(message.type==='cancelling'&&message.run_id===activityRun){stoppingRun=activityRun;syncActivity();}
    else if(message.type==='cancel-error'&&message.run_id===stoppingRun){stoppingRun=undefined;syncActivity();}
    else if(message.type==='history'||message.type==='reset-run'||message.type==='user'){
      clearActivity();
      if(message.loadingRun||message.type==='user'){
        activityRun=undefined;
        if(message.loadingRun){activityPhase='loading';activityStage='Loading run…';}
        else activityPhase='queued';
      }
      syncActivity();
    }
    else if(message.type==='run-load-failed'&&activityPhase==='loading'){
      activityPhase='failed';activityStage='Could not load run';
      syncActivity();
    }
    else if(message.type==='runs'){if(activityRun!==message.selected){clearActivity();activityRun=message.selected;}applyRunSnapshot(message.runs?.find(run=>run.id===message.selected)?.state||'Ready');}
    else if(message.type==='status'&&['Ready','queued','running','paused','completed','failed','cancelled'].includes(message.text))applyRunSnapshot(message.text);
    else if(message.type==='operations'){const items=message.operations||[],ids=new Set(items.map(item=>operationKey(item.run_id,item.id)));for(const id of operationStates.keys())if(!ids.has(id))operationStates.delete(id);for(const item of items){
      const key=operationKey(item.run_id,item.id),old=operationStates.get(key);
      const receipt=processReceipt(item);
      const check=globalThis.browserCheckOutcome?.(item);
      // Reuse the operation viewer's validation. Never retain file snapshots
      // or render proposed text in the compact Activity history.
      let plan;
      if(['create_file','replace_file','patch_file'].includes(item.tool)&&
         ['succeeded','failed','cancelled','denied','uncertain'].includes(item.state)){
        try{plan=globalThis.XMindPatchReview?.fileReview(item);}catch{}
      }
      const args=plan||parseArguments(item.arguments_json)||{};
      const fileReview=plan&&(item.tool==='patch_file'?plan.action:item.tool);
      const limit=args.timeout_ms;
      const commandLimit=item.tool==='run_process'&&args.background===false&&Number.isSafeInteger(limit)&&limit>0&&limit<=86400000?
        'Limit '+limit/1000+'s':undefined;
      if(old){
        old.state=item.state;old.reviewable=!!receipt;
        old.fileReview=old.tool===item.tool&&old.path===args.path&&old.folder===args.folder_id?fileReview:undefined;
        if(check)old.check=check;if(receipt)old.receipt=receipt;
        old.commandLimit=commandLimit;reconcileEarlier(key);continue;
      }
      const browser=item.tool==='mcp_tool'&&args.peer_tool==='browser_use'?parseArguments(args.arguments_json):null;
      const browserAction=/^browser-\d+-\d+-\d+$/.test(args.server_config_id||'')?browserActions.get(browser?.action):undefined;
      const origin=browser?.action==='navigate'?resourceLabel({url:browser.url}):'';
      operationStates.set(key,{id:item.id,receipt,reviewable:!!receipt,fileReview,check,commandLimit,origin,browserAction,alias:args.alias,peerTool:peerIdentifier(args.peer_tool||args.peer_name),server:peerIdentifier(args.server_config_id),run:item.run_id,tool:item.tool,path:args.path,folder:args.folder_id,profile:args.profile||args.profile_id,state:item.state});
      reconcileEarlier(key);
    }
    // Earlier rows keep their outcome even if the operation leaves the snapshot.
    for(let i=pageStart;i<pageEnd;i++){
      const saved=archive[i];
      syncActivityReview(saved,earlierPage.children[i-pageStart].lastElementChild);
    }
    syncActivity();}
    else if(message.type==='mcp-inputs'){
      pendingMcpOperations.clear();
      for(const {run_id,operation_id} of message.requests||[]){
        if(run_id&&operation_id&&!settledRuns.has(run_id))
          pendingMcpOperations.set(operationKey(run_id,operation_id),run_id);
      }
      syncActivity();
    }
    else if(['event','owned-event','graph-event'].includes(message.type))handleActivityEvent(message.event,message.type==='event'?undefined:message.child_id||message.event?.run_id||'child',message.lastObservedMs,message.toolStartedMs,message.executionObservedMs);
  });
  syncActivity();
  // Native comparison controls stay in Changes; terminal remains independent.
  byId('workspace-vcs-diff').addEventListener('click',()=>choose('changes'));
})();

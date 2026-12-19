'use strict';
const {isLocalHostConnection}=require('./native-runtime');
// Thin editor access adapter. Native owns profile discovery, startup, process
// identity, storage and execution. The host never receives backend credentials.
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {BackendClient,backendOrigin}=require('./client');
const posixHost=platform=>platform==='darwin'||platform==='linux';
function canonicalPath(value,platform='win32'){
  if(typeof value!=='string'||!value||value.length>32760||/[\x00-\x1f]/.test(value))throw new Error('Invalid local workspace path.');
  if(posixHost(platform)){
    if(!path.posix.isAbsolute(value)||path.posix.normalize(value)!==value||value.includes('\\')||
       (value.length>1&&value.endsWith('/')))throw new Error('Invalid local POSIX workspace path.');
    return value;
  }
  const ordinary=value.startsWith('\\\\?\\UNC\\')?'\\\\'+value.slice(8):value.startsWith('\\\\?\\')?value.slice(4):value;
  if(!/^[A-Za-z]:[\\/]/.test(ordinary)&&!/^\\\\[^\\/]+\\[^\\/]+(?:\\|$)/.test(ordinary))throw new Error('Local xMind requires an absolute Windows workspace.');
  const normalized=path.win32.normalize(ordinary);
  // Windows volume letters are case-insensitive even when a directory has
  // NTFS case sensitivity enabled. realpath() commonly uppercases this one
  // character while VS Code's extensionUri may lowercase it.
  return /^[A-Za-z]:[\\/]/.test(normalized)?normalized[0].toUpperCase()+normalized.slice(1):normalized;
}
// Canonical authority comparisons retain casing: NTFS can have two distinct
// case-sensitive siblings. Storage exclusion is deliberately conservative.
const keyPath=value=>canonicalPath(value).replace(/[\\]+$/,'');
const contained=(parent,child)=>{const root=keyPath(parent).toLowerCase(),candidate=keyPath(child).toLowerCase();return root===candidate||candidate.startsWith(root+'\\');};
function workspaceMetadata(value,platform){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==4||
    !['configured','root','workspace_id','authority_id'].every(key=>Object.hasOwn(value,key))||typeof value.configured!=='boolean')throw new Error('Update the native backend to verify its workspace.');
  if(!value.configured){if(value.root!==null||value.workspace_id!==null||value.authority_id!==null)throw new Error('Invalid backend workspace metadata.');return Object.freeze({...value});}
  const host=platform??(value.root?.startsWith?.('/')?'linux':'win32');
  canonicalPath(value.root,host);
  const identity=posixHost(host)?/^posix-local-file-v1:[0-9]+:[0-9]+$/:/^windows-local-file-v1:[A-Za-z0-9:._-]{1,200}$/;
  if(typeof value.workspace_id!=='string'||!identity.test(value.workspace_id)||typeof value.authority_id!=='string'||!/^[a-f0-9]{32}$/.test(value.authority_id))throw new Error('Invalid backend workspace identity.');
  return Object.freeze({...value});
}
const backendModes=require('./package.json').contributes.configuration.properties['agentflow.backendMode'].enum;
function machineSetting(vscode,name){
  // The installed package determines which modes exist. Preserve settings
  // from other installations without attempting a managed runtime launch.
  if(name==='backendMode'&&backendModes.length===1)return backendModes[0];
  const inspected=vscode.workspace.getConfiguration('agentflow').inspect?.(name);
  return inspected?.globalValue??inspected?.defaultValue;
}
async function providerConfigurationPath(context,vscode,io,setting){
  if(setting)return canonicalPath(setting);
  // Development installs have a fixed source layout. Never search an opened
  // workspace for provider credentials.
  if(vscode.ExtensionMode?.Development===undefined||context.extensionMode!==vscode.ExtensionMode.Development)return undefined;
  const extensionRoot=context.extensionUri?.fsPath;
  if(typeof extensionRoot!=='string'||!path.win32.isAbsolute(extensionRoot))return undefined;
  const candidate=path.win32.resolve(extensionRoot,'..','..','.config','providers.yaml');
  try{
    const info=await io.lstat(candidate);
    if(!info.isFile()||info.isSymbolicLink()||canonicalPath(await io.realpath(candidate))!==canonicalPath(candidate))throw new Error('Development provider configuration is aliased or not a regular file.');
    return canonicalPath(candidate);
  }catch(error){if(error.code==='ENOENT')return undefined;throw error;}
}
async function languageServerConfigurationPath(context,vscode,io,setting){
  if(setting)return canonicalPath(setting);
  if(vscode.ExtensionMode?.Development===undefined||context.extensionMode!==vscode.ExtensionMode.Development)return undefined;
  const extensionRoot=context.extensionUri?.fsPath;
  if(typeof extensionRoot!=='string'||!path.win32.isAbsolute(extensionRoot))return undefined;
  const candidate=path.win32.resolve(extensionRoot,'..','..','.config','language-servers.yaml');
  try{
    const info=await io.lstat(candidate);
    if(!info.isFile()||info.isSymbolicLink()||canonicalPath(await io.realpath(candidate))!==canonicalPath(candidate))throw new Error('Development language-server configuration is aliased or not a regular file.');
    return canonicalPath(candidate);
  }catch(error){if(error.code==='ENOENT')return undefined;throw error;}
}
async function processConfigurationPath(context,vscode,io,setting){
  if(setting)return canonicalPath(setting);
  if(vscode.ExtensionMode?.Development===undefined||context.extensionMode!==vscode.ExtensionMode.Development)return undefined;
  const extensionRoot=context.extensionUri?.fsPath;
  if(typeof extensionRoot!=='string'||!path.win32.isAbsolute(extensionRoot))return undefined;
  const candidate=path.win32.resolve(extensionRoot,'..','..','.config','processes.yaml');
  try{
    const info=await io.lstat(candidate);
    if(!info.isFile()||info.isSymbolicLink()||canonicalPath(await io.realpath(candidate))!==canonicalPath(candidate))throw new Error('Development process configuration is aliased or not a regular file.');
    return canonicalPath(candidate);
  }catch(error){if(error.code==='ENOENT')return undefined;throw error;}
}
async function mcpConfigurationPath(context,vscode,io,setting){
  if(setting)return canonicalPath(setting);
  if(vscode.ExtensionMode?.Development===undefined||context.extensionMode!==vscode.ExtensionMode.Development)return undefined;
  const extensionRoot=context.extensionUri?.fsPath;
  if(typeof extensionRoot!=='string'||!path.win32.isAbsolute(extensionRoot))return undefined;
  const candidate=path.win32.resolve(extensionRoot,'..','..','.config','mcp.json');
  try{
    const info=await io.lstat(candidate);
    if(!info.isFile()||info.isSymbolicLink()||canonicalPath(await io.realpath(candidate))!==canonicalPath(candidate))throw new Error('Development MCP configuration is aliased or not a regular file.');
    return canonicalPath(candidate);
  }catch(error){if(error.code==='ENOENT')return undefined;throw error;}
}

class WorkspaceBackend {
  constructor(vscode,context,resolveRuntime,dependencies={}){
    this.vscode=vscode;this.context=context;this.resolveRuntime=resolveRuntime;
    this.deps={fs,spawn,fetch:(...args)=>fetch(...args),random:()=>crypto.randomBytes(32).toString('hex'),directoryNonce:()=>crypto.randomBytes(16).toString('hex'),sleep:ms=>new Promise(resolve=>setTimeout(resolve,ms)),now:()=>Date.now(),platform:process.platform,arch:process.arch,env:process.env,...dependencies};
    this.epoch=0;this.adapters=new Map();this.active=undefined;this.disposed=false;this.connecting=undefined;this.backendUpgradeRequested=false;
  }
  signature(){return JSON.stringify((this.vscode.workspace.workspaceFolders||[]).map(folder=>folder.uri.toString()));}
  invalidate(){this.epoch++;this.active=undefined;}
  requestBackendUpgrade(){this.backendUpgradeRequested=true;}
  dispose(){this.disposed=true;this.invalidate();for(const owner of this.adapters.values())this.closeAdapter(owner);this.adapters.clear();/* Only view adapters close; native backends persist. */}
  async selectedFolder(forcePick=false,external=false){
    if(!this.vscode.workspace.isTrusted)throw new Error('Trust the workspace before starting its local xMind backend.');
    if(!isLocalHostConnection(this.vscode.env?.remoteName))throw new Error('xMind requires a local extension host.');
    if(!(external&&posixHost(this.deps.platform))&&(this.deps.platform!=='win32'||this.deps.arch!=='x64'))
      throw new Error('Managed local xMind currently requires a local Windows x64 extension host. On macOS or Linux select the external backend and attach to a running local xMind server.');
    const folders=this.vscode.workspace.workspaceFolders||[];
    if(!folders.length)throw new Error('Open a folder in VS Code before using local xMind.');
    if(folders.length>32||folders.some(folder=>folder.uri.scheme!=='file'))throw new Error('Managed local xMind requires file workspace folders on this extension host.');
    let selected=folders.length===1?folders[0]:undefined;
    const saved=this.context.workspaceState.get('xmind.activeWorkspaceRoot');
    if(!selected&&!forcePick)selected=folders.find(folder=>folder.uri.toString()===saved);
    if(!selected){
      const item=await this.vscode.window.showQuickPick(folders.map(folder=>({label:folder.name,description:folder.uri.fsPath,folder})),{title:'xMind: Choose active workspace root',placeHolder:'Native execution currently uses one root from this workspace folder set.'});
      selected=item?.folder;
      if(!selected)throw new Error('Choose an active workspace root to use local xMind.');
    }
    if(!folders.includes(selected))throw new Error('The selected workspace folder changed.');
    await this.context.workspaceState.update('xmind.activeWorkspaceRoot',selected.uri.toString());
    return {folder:selected,roots:folders.map(folder=>({name:folder.name,uri:folder.uri.toString(),fsPath:folder.uri.fsPath})),signature:this.signature()};
  }

  closeAdapter(owner){
    if(owner.child&&owner.child.exitCode==null)owner.child.kill();
    this.context.secrets.delete?.('xmind.auth:'+owner.origin).catch(()=>{});
  }
  async connect(forcePick=false){
    for(;;){
      if(this.disposed)throw new Error('Workspace connection closed.');
      const pending=this.connecting;
      if(pending){
        if(pending.epoch===this.epoch&&!forcePick)return pending.promise;
        // Complete stale startup cleanup before connecting the current root.
        // Its rejection must not consume a later folder-selection request.
        try{await pending.promise;}catch{}
        continue;
      }
      const operation={epoch:this.epoch,promise:undefined};
      operation.promise=this.open(forcePick,this.backendUpgradeRequested).finally(()=>{if(this.connecting===operation)this.connecting=undefined;});
      this.connecting=operation;return operation.promise;
    }
  }
  async open(forcePick,upgradeBackend=false){
    const epoch=this.epoch,selection=await this.selectedFolder(forcePick);
    const current=()=>!this.disposed&&this.vscode.workspace.isTrusted&&isLocalHostConnection(this.vscode.env?.remoteName)&&this.epoch===epoch&&selection.signature===this.signature();
    const canonical=canonicalPath(await this.deps.fs.realpath(selection.folder.uri.fsPath));
    const roots=await Promise.all(selection.roots.map(async root=>canonicalPath(await this.deps.fs.realpath(root.fsPath))));
    const scope=crypto.createHash('sha256').update(keyPath(canonical)).digest('hex');
    const config={runtimeDirectory:machineSetting(this.vscode,'runtimeDirectory'),stdlibSource:machineSetting(this.vscode,'stdlibSource'),providerConfigPath:await providerConfigurationPath(this.context,this.vscode,this.deps.fs,machineSetting(this.vscode,'providerConfigPath')),languageServerConfigPath:await languageServerConfigurationPath(this.context,this.vscode,this.deps.fs,machineSetting(this.vscode,'languageServerConfigPath')),processConfigPath:await processConfigurationPath(this.context,this.vscode,this.deps.fs,machineSetting(this.vscode,'processConfigPath')),mcpConfigPath:await mcpConfigurationPath(this.context,this.vscode,this.deps.fs,machineSetting(this.vscode,'mcpConfigPath'))};
    const runtime=await this.resolveRuntime(this.context,{platform:this.deps.platform,arch:this.deps.arch,remoteName:this.vscode.env?.remoteName??null},config);
    if(runtime.qualified!==true)throw new Error('Managed profiles require bundled verified pure-library sources. Clear stdlibSource or use an external development server.');
    if(!current())throw new Error('Workspace changed while preparing its backend.');
    const retained=this.adapters.get(scope);
    if(retained){
      if(roots.some(root=>contained(root,retained.privateDirectory)||contained(retained.privateDirectory,root)||contained(root,retained.profileDirectory)||contained(retained.profileDirectory,root)))throw new Error('Private native storage overlaps the opened folder set. Existing storage was preserved.');
      if(upgradeBackend){this.closeAdapter(retained);this.adapters.delete(scope);}
      else try{await this.observe(retained);await this.importProviders(retained.origin,await this.context.secrets.get(`xmind.auth:${retained.origin}`),runtime.providerConfig);if(!current())throw new Error('Workspace changed while reconnecting.');this.active={...retained,epoch,signature:selection.signature,roots:selection.roots};return this.active;}
      catch(error){if(!current())throw error;this.closeAdapter(retained);this.adapters.delete(scope);}
    }
    let privateRoot=canonicalPath(runtime.privateStateRoot);
    if(roots.some(root=>contained(root,privateRoot)||contained(privateRoot,root))){
      const local=this.deps.env.LOCALAPPDATA;if(!local)throw new Error('Configure private view storage outside the workspace folders.');
      privateRoot=path.win32.join(canonicalPath(local),'xMind','ViewHosts');
    }
    if(roots.some(root=>contained(root,privateRoot)||contained(privateRoot,root)))throw new Error('Private view storage overlaps the opened folder set.');
    await this.deps.fs.mkdir(privateRoot,{recursive:true});privateRoot=canonicalPath(await this.deps.fs.realpath(privateRoot));
    if(roots.some(root=>contained(root,privateRoot)||contained(privateRoot,root)))throw new Error('Private view storage resolves inside a workspace.');
    // Native creates the leaf with its explicit user owner and protected DACL.
    // Node's default owner can be a group on an elevated Windows host.
    const nonce=this.deps.directoryNonce();
    if(typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce))throw new Error('Invalid private view directory nonce.');
    const directory=canonicalPath(path.win32.join(privateRoot,'native-view-'+nonce));
    if(!contained(privateRoot,directory)||roots.some(root=>contained(root,directory)||contained(directory,root)))throw new Error('View rendezvous escaped private storage.');
    try{await this.deps.fs.lstat(directory);throw new Error('View rendezvous already exists; its data was preserved.');}catch(error){if(error.code!=='ENOENT')throw error;}
    const ready=path.win32.join(directory,'ready.json'),token=this.deps.random();
    if(!/^[a-f0-9]{64}$/.test(token))throw new Error('Invalid local view authentication.');
    // Keep SQLite and native package DLL paths under a short canonical
    // per-user path. Windows package caches can expand AppData paths past the
    // native runtime's legacy DLL-loading limit.
    let profileRoot;
    const configuredProfileRoot=machineSetting(this.vscode,'profileRoot')||this.deps.profileRoot;
    if(configuredProfileRoot)profileRoot=canonicalPath(configuredProfileRoot);
    else{
      const userProfile=this.deps.env.USERPROFILE;
      if(!userProfile)throw new Error('Local xMind profile storage requires the Windows user profile directory.');
      const userRoot=canonicalPath(await this.deps.fs.realpath(userProfile));
      let profileParent=path.win32.join(userRoot,'.xMind');
      await this.deps.fs.mkdir(profileParent,{recursive:true});
      profileParent=canonicalPath(await this.deps.fs.realpath(profileParent));
      profileRoot=path.win32.join(profileParent,'p');
      if(profileRoot.length>84){
        profileRoot=path.win32.join(userRoot,'p');
      }
      if(profileRoot.length>84)throw new Error('The local Windows profile location is too long for native runtime preparation.');
    }
    if(roots.some(root=>contained(root,profileRoot)||contained(profileRoot,root)))throw new Error('Local profile storage overlaps an opened workspace.');
    const args=['view','--workspace',canonical,'--profile-root',profileRoot,'--ready-file',ready];
    if(upgradeBackend)args.push('--upgrade-backend');
    // Native scopes host-authorized provider import to this exact trusted path.
    // Pass only the path, never the YAML contents or credentials, to the adapter.
    if(runtime.providerConfig)args.push('--trusted-provider-config',runtime.providerConfig);
    if(runtime.languageServerConfig)args.push('--language-server-config',runtime.languageServerConfig);
    if(runtime.processConfig)args.push('--process-config',runtime.processConfig);
    if(runtime.mcpConfig)args.push('--mcp-config',runtime.mcpConfig);
    const workspaceEdits=machineSetting(this.vscode,'workspaceEdits')!==false;
    if(workspaceEdits===false)args.push('--read-only');
    else if(upgradeBackend)args.push('--workspace-edits','approved');
    if(!current())throw new Error('Workspace changed before starting its native view.');
    const env={...this.deps.env,XMIND_VIEW_TOKEN:token};for(const key of Object.keys(env))if(key.startsWith('XMIND_UI_')||key==='XMIND_API_KEY'||key==='XMIND_AUTH_TOKEN')delete env[key];
    const child=this.deps.spawn(runtime.nativeProgram,args,{cwd:canonical,env,windowsHide:true,stdio:'ignore'});
    let failed=false;child.once('error',()=>{failed=true;});child.once('exit',()=>{failed=true;});child.unref?.();
    let owner;
    try{
      const started=this.deps.now();let nextProgress=started+5000,metadata;
      // A cold verified generation or an idle owner handoff can outlive one
      // observation interval. Keep this exact live child; only exit, invalid
      // metadata or an explicit workspace/disposal change ends its startup.
      while(!failed&&current()){
        try{const info=await this.deps.fs.lstat(ready);if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size>16384)throw new Error('Invalid native view metadata file.');metadata=JSON.parse(await this.deps.fs.readFile(ready,'utf8'));break;}catch(error){if(!['ENOENT','EACCES','EPERM','EBUSY'].includes(error.code))throw error;await this.deps.sleep(100);}
        const now=this.deps.now();if(current()&&!failed&&now>=nextProgress){nextProgress=now+5000;try{this.deps.onProgress?.({elapsedMs:now-started,processId:child.pid,root:canonical});}catch{/* A view notification cannot retire native startup. */}}
      }
      if(!current())throw new Error('Workspace changed while its native view became ready.');
      if(failed||!metadata){
        let detail='The native view did not become ready. Its backend/profile was preserved; reconnect to inspect the same owner.';
        try{const errorFile=path.win32.join(directory,'error.json'),info=await this.deps.fs.lstat(errorFile);if(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&info.size<=4096){const error=JSON.parse(await this.deps.fs.readFile(errorFile,'utf8'));if(error.process_id===child.pid&&error.error_code==='native_view_startup_failed'&&typeof error.detail==='string'&&error.detail.length>0&&error.detail.length<=1024)detail=error.detail;}}catch{}
        throw new Error(detail);
      }
      const physicalDirectory=canonicalPath(await this.deps.fs.realpath(directory));
      // Native alone creates the fresh protected leaf and validates its entire
      // physical path. MSIX can redirect that creation without a reparse point.
      // Accept a relocation only when native published that exact destination
      // with our fresh nonce; retain the collision and all-folder overlap guards.
      if((keyPath(physicalDirectory)!==keyPath(directory)||metadata.rendezvous_directory!==undefined)&&
        (typeof metadata.rendezvous_directory!=='string'||keyPath(canonicalPath(metadata.rendezvous_directory))!==keyPath(physicalDirectory)||
         path.win32.basename(physicalDirectory)!==path.win32.basename(directory)))throw new Error('View rendezvous resolves to a different directory.');
      if(roots.some(root=>contained(root,physicalDirectory)||contained(physicalDirectory,root)))throw new Error('View rendezvous resolves inside an opened workspace.');
      if(metadata.process_id!==child.pid||typeof metadata.process_birth!=='string'||!/^[1-9][0-9]{0,19}$/.test(metadata.process_birth)||!Number.isSafeInteger(metadata.backend_process_id)||metadata.backend_process_id<1||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(metadata.origin))throw new Error('Native view process metadata differs.');
      const actual=workspaceMetadata(metadata.workspace),profileDirectory=canonicalPath(metadata.profile_directory);
      if(!actual.configured||keyPath(actual.root)!==keyPath(canonical)||roots.some(root=>contained(root,profileDirectory)||contained(profileDirectory,root)))throw new Error('Native workspace or private profile differs from the opened folder set.');
      owner={origin:metadata.origin,canonical,scope,metadata:actual,child,pid:child.pid,backendPid:metadata.backend_process_id,privateDirectory:physicalDirectory,profileDirectory,runtime};
      await this.context.secrets.store('xmind.auth:'+owner.origin,token);
      await this.observe(owner);
      await this.importProviders(owner.origin,token,runtime.providerConfig);
      if(!current())throw new Error('Workspace changed while authenticating its native view.');
      this.adapters.set(scope,owner);this.active={...owner,epoch,signature:selection.signature,roots:selection.roots};if(upgradeBackend)this.backendUpgradeRequested=false;return this.active;
    }catch(error){if(owner)this.closeAdapter(owner);else if(child.exitCode==null)child.kill();throw error;}
  }
  async openBrowser(){
    if(this.active&&!this.active.profileDirectory)throw new Error('The embedded browser requires a managed local xMind profile. Start xmind web for the intended workspace.');
    const owner=await this.connect(),epoch=this.epoch,signature=this.signature();
    const verifyWeb=this.deps.verifyWebRuntime||require('./native-runtime').verifyNativeWebRuntime;
    await verifyWeb(path.win32.dirname(owner.runtime.nativeProgram));
    const args=['web','--workspace',owner.canonical,'--profile-root',path.win32.dirname(owner.profileDirectory),'--assets',path.win32.join(this.context.extensionUri.fsPath,'browser-runtime','assets'),'--upgrade-backend'];
    if(owner.runtime.providerConfig)args.push('--config',owner.runtime.providerConfig);
    if(owner.runtime.mcpConfig)args.push('--mcp-config',owner.runtime.mcpConfig);
    const env={...this.deps.env};for(const key of Object.keys(env))if(key.startsWith('XMIND_UI_')||['XMIND_API_KEY','XMIND_AUTH_TOKEN','XMIND_VIEW_TOKEN'].includes(key))delete env[key];
    const metadata=await new Promise((resolve,reject)=>{
      const child=this.deps.spawn(owner.runtime.nativeProgram,args,{cwd:owner.canonical,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
      let stdout='',stderr='',overflow=false;
      child.stdout.on('data',bytes=>{if(Buffer.byteLength(stdout)+bytes.length<=16384)stdout+=bytes;else overflow=true;});
      child.stderr.on('data',bytes=>{if(Buffer.byteLength(stderr)+bytes.length<=4096)stderr+=bytes;});
      child.once('error',reject);
      child.once('close',code=>{
        if(code!==0||overflow){reject(new Error(stderr.trim()||'Native browser startup failed; the profile was preserved.'));return;}
        try{resolve(JSON.parse(stdout));}catch{reject(new Error('Invalid native browser metadata'));}
      });
    });
    if(this.disposed||epoch!==this.epoch||signature!==this.signature()||!this.vscode.workspace.isTrusted)throw new Error('Workspace changed while opening its native browser.');
    const browserUrl=new URL(metadata.url);
    if(metadata.transport!=='embedded-fastapi/xlang3-ipc'||browserUrl.hostname!=='127.0.0.1'||metadata.url!==backendOrigin(browserUrl.origin)+'/ui/')throw new Error('Invalid native browser metadata.');
    if(!Number.isSafeInteger(metadata.process_id)||metadata.process_id<1||typeof metadata.process_birth!=='string'||!/^[1-9][0-9]{0,19}$/.test(metadata.process_birth)||typeof metadata.profile_directory!=='string'||keyPath(canonicalPath(metadata.profile_directory))!==keyPath(owner.profileDirectory))throw new Error('Native browser owner differs from this workspace.');
    if(metadata.process_id!==owner.backendPid){this.closeAdapter(owner);this.adapters.delete(owner.scope);this.invalidate();await this.connect();}
    return metadata.url;
  }
  stateFields(){
    if(this.active?.profileDirectory)return {workspace_id:this.active.metadata.workspace_id,profile_directory:this.active.profileDirectory};
    if(this.active?.consolePrefix)return {workspace_id:this.active.metadata.workspace_id};
  }
  async readWorkspace(origin,token,prefix=''){
    const signal=AbortSignal.timeout(2000);
    let response,metadata;
    try{
      response=await this.deps.fetch(origin+prefix+'/v1/workspace',{headers:{Authorization:'Bearer '+token},redirect:'error',signal});
      if(response.ok)metadata=await response.json();
    }catch(error){
      const timeout=signal.aborted||error?.name==='TimeoutError';
      if(response&&!timeout)throw new Error('The local xMind server returned an invalid workspace response.');
      throw Object.assign(new Error(timeout?'The local xMind server took too long to respond.':'Could not reach the local xMind server.'),
        {code:timeout?'workspace_timeout':'workspace_offline'});
    }
    if(response.status===401)throw Object.assign(new Error('The local xMind server rejected the server token.'),{code:'workspace_auth'});
    if(!response.ok)throw new Error('Cannot verify the local native workspace.');
    return {metadata:workspaceMetadata(metadata,this.deps.platform),
      registered:response.headers?.get?.('X-XMind-Console-Workspaces')==='1'};
  }
  async importProviders(origin,token,providerConfig){
    this.providerImportPending=false;
    if(!providerConfig)return;
    const client=new BackendClient(origin,()=>token,this.deps.fetch);
    try{const current=await client.providerProfiles();await client.importProviderConfiguration(providerConfig,current.revision);}
    catch(error){if(error.status===409){this.providerImportPending=true;return;}throw error;}
  }
  async verifyFolder(canonical,actual,selectedPath){
    if(!actual.configured)throw new Error('The attached backend workspace differs from the opened folder.');
    if(!posixHost(this.deps.platform)){
      if(keyPath(actual.root)!==keyPath(canonical))throw new Error('The attached backend workspace differs from the opened folder.');
      return;
    }
    if(actual.root!==canonical||await this.deps.fs.realpath(selectedPath)!==canonical)
      throw new Error('The attached backend workspace differs from the opened folder.');
    const info=await this.deps.fs.stat(canonical,{bigint:true});
    if(!info.isDirectory()||actual.workspace_id!=='posix-local-file-v1:'+info.dev+':'+info.ino)
      throw new Error('The opened workspace identity changed. Reconnect before submitting work.');
  }
  async attach(origin,token){
    origin=backendOrigin(origin);
    const epoch=this.epoch,selection=await this.selectedFolder(false,true);
    const selectedPath=selection.folder.uri.fsPath;
    const canonical=canonicalPath(await this.deps.fs.realpath(selectedPath),this.deps.platform);
    const primary=await this.readWorkspace(origin,token);
    let actual=primary.metadata,consolePrefix='';
    if(posixHost(this.deps.platform)&&primary.registered&&actual.configured&&actual.root!==canonical){
      const info=await this.deps.fs.stat(canonical,{bigint:true});
      if(!info.isDirectory())throw new Error('The selected workspace is not a directory.');
      const id='posix-local-file-v1:'+info.dev+':'+info.ino;
      if(!/^posix-local-file-v1:[0-9]+:[0-9]+$/.test(id))throw new Error('Invalid workspace identity.');
      consolePrefix='/v1/console-workspaces/'+id;
      actual=(await this.readWorkspace(origin,token,consolePrefix)).metadata;
      if(actual.workspace_id!==id)throw new Error('The registered workspace identity changed.');
    }
    await this.verifyFolder(canonical,actual,selectedPath);
    if(epoch!==this.epoch||selection.signature!==this.signature()||this.disposed||!this.vscode.workspace.isTrusted||!isLocalHostConnection(this.vscode.env?.remoteName))throw new Error('Workspace changed while attaching.');
    const scope=crypto.createHash('sha256').update(posixHost(this.deps.platform)?canonical:keyPath(canonical)).digest('hex');
    this.active={origin,canonical,selectedPath,scope,metadata:actual,consolePrefix,epoch,signature:selection.signature,roots:selection.roots};return this.active;
  }
  async observe(owner,allowRestart=false){
    const token=await this.context.secrets.get(`xmind.auth:${owner.origin}`);
    if(typeof token!=='string'||!/^[\x21-\x7e]{32,256}$/.test(token))throw new Error('Local workspace authentication is unavailable.');
    const {metadata:actual}=await this.readWorkspace(owner.origin,token,owner.consolePrefix);
    if(!actual.configured||actual.workspace_id!==owner.metadata.workspace_id||(!posixHost(this.deps.platform)&&keyPath(actual.root)!==keyPath(owner.canonical)))throw new Error('The local native workspace owner changed.');
    if(posixHost(this.deps.platform))await this.verifyFolder(owner.canonical,actual,owner.selectedPath);
    if(!allowRestart&&actual.authority_id!==owner.metadata.authority_id)
      throw new Error('The local native workspace owner changed.'+(posixHost(this.deps.platform)?' Use Refresh history to verify the restarted server.':''));
    return actual;
  }
  // Only an explicit user refresh can accept a new server for the same
  // authenticated POSIX folder. Background reads and writes stay pinned.
  async refreshAuthority(){
    const active=this.active;
    if(!active||active.profileDirectory||!posixHost(this.deps.platform))return false;
    const ticket={owner:active.scope,epoch:this.epoch,origin:active.origin,signature:active.signature,authority:active.metadata.authority_id};
    this.assert(ticket);
    const actual=await this.observe(active,true);
    this.assert(ticket);
    if(this.active!==active)throw new Error('Workspace changed during refresh.');
    if(ticket.authority===actual.authority_id)return false;
    active.metadata=actual;
    return true;
  }
  assert(ticket){
    const active=this.active;
    if(ticket.authority&&ticket.authority!==active?.metadata.authority_id)throw new Error('The local native workspace owner changed.');
    if(this.upgrading||this.disposed||!this.vscode.workspace.isTrusted||!isLocalHostConnection(this.vscode.env?.remoteName)||!active||ticket.owner!==active.scope||ticket.epoch!==this.epoch||ticket.origin!==active.origin||ticket.signature!==this.signature())throw new Error('The selected workspace changed before admission.');
  }
  async prepare(){
    const active=this.active;if(!active)throw new Error('Connect the opened workspace before submitting work.');
    const ticket={owner:active.scope,epoch:this.epoch,origin:active.origin,signature:active.signature,authority:active.metadata.authority_id};
    this.assert(ticket);const actual=await this.observe(active);this.assert(ticket);
    return {...ticket,fields:{expected_workspace_id:actual.workspace_id,expected_workspace_authority_id:actual.authority_id}};
  }
  async status(){
    const active=this.active;
    if(!active)return {origin:null,configured:false,root:null,workspace_id:null,authority_id:null};
    const ticket={owner:active.scope,epoch:this.epoch,origin:active.origin,signature:active.signature};
    this.assert(ticket);const actual=await this.observe(active);this.assert(ticket);return {origin:active.origin,...actual,provider_import_pending:this.providerImportPending===true};
  }
}
module.exports={WorkspaceBackend,workspaceMetadata,canonicalPath,machineSetting,providerConfigurationPath,languageServerConfigurationPath,processConfigurationPath};

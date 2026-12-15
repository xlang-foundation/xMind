// Real VS Code Extension Development Host bootstrap, without synthetic APIs.
// Test-host use only: --extensionTestsPath selects in-memory VS Code storage.
// Interactive previews use normal activation in the development host instead.
// The CLI supplies its local access token privately in the process environment.
// Remain open for interactive inspection; no agent/model output is fabricated.
'use strict';
const fs=require('node:fs');
const vscode=require('vscode');
exports.run=async()=>{
  const pipe=process.env.XMIND_UI_TOKEN_PIPE;
  delete process.env.XMIND_UI_TOKEN_PIPE;
  const origin=process.env.XMIND_UI_BACKEND_ORIGIN;
  const ready=process.env.XMIND_UI_READY_FILE;
  if(!origin || !ready) throw new Error('UI bootstrap configuration is missing.');
  if(!vscode.workspace.isTrusted)throw new Error('Trust the benchmark workspace before connecting.');
  if(pipe){
    const info=fs.lstatSync(pipe);
    if(!info.isFIFO()||info.uid!==process.getuid()||(info.mode&0o077)!==0)throw new Error('Invalid private test pipe.');
  }
  const token=pipe?(await fs.promises.readFile(pipe,'utf8')).trim():process.env.XMIND_UI_BOOTSTRAP_TOKEN;
  delete process.env.XMIND_UI_BOOTSTRAP_TOKEN;
  if(!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(origin)||new URL(origin).origin!==origin)throw new Error('Expected local backend origin.');
  await vscode.workspace.getConfiguration('agentflow').update('backendUrl',origin,vscode.ConfigurationTarget.Global);
  await vscode.workspace.getConfiguration('agentflow').update('backendMode','external',vscode.ConfigurationTarget.Global);
  const api=await vscode.extensions.getExtension('agentflow-local.agentflow').activate();
  if(token) await vscode.commands.executeCommand('agentflow.configureToken',token);
  for(const group of vscode.window.tabGroups.all) for(const tab of group.tabs) {
    if(tab.label==='xMind' && tab.input instanceof vscode.TabInputWebview) await vscode.window.tabGroups.close(tab);
  }
  await vscode.commands.executeCommand('agentflow.open');
  const actual=await api.workspaceStatus();
  if(!actual.configured||actual.origin!==origin||!vscode.workspace.workspaceFolders.some(folder=>
    fs.realpathSync(folder.uri.fsPath)===fs.realpathSync(actual.root)))throw new Error('The selected native workspace was not verified.');
  fs.writeFileSync(ready,JSON.stringify({opened:true,location:'sidebar',origin,time:new Date().toISOString(),scope:'Actual VS Code sidebar provider opened; no live model configured or rendered screenshot verified'})+'\n');
  await new Promise(()=>{});
};

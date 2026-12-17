'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtemp,readFile,rm,readdir}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const source=require('../package.json');
const packager=import('../scripts/package-external.mjs');

test('external package defaults to attachment without changing managed prepublish',async()=>{
  const {clientManifest}=await packager;
  const client=clientManifest(source);
  const mode=p=>p.contributes.configuration.properties['agentflow.backendMode'];
  assert.equal(mode(client).default,'external');
  assert.deepEqual(mode(client).enum,['external']);
  assert.equal(mode(source).default,'managed');
  assert.match(source.scripts['vscode:prepublish'],/package-native-runtime.mjs --verify-web/);
  assert.equal(client.scripts,undefined);
  assert.deepEqual(Object.keys(client.dependencies).sort(),['dompurify','marked']);
  assert.equal(client.main,source.main);
  assert.equal(client.version,source.version);
});

test('external builder rejects unsupported targets before staging',async()=>{
  const {build}=await packager;
  for(const target of ['win32-x64','darwin','linux','',undefined])
    await assert.rejects(build(target,'unused.vsix'),/Expected a macOS or Linux target/);
  await assert.rejects(build('linux-x64','not-an-archive'),/output .vsix/);
});

test('candidate versions only affect the packaged manifest',async()=>{
  const {clientManifest}=await packager;
  const original=source.version;
  assert.equal(clientManifest(source,'0.1.88').version,'0.1.88');
  assert.equal(source.version,original);
  for(const value of ['0.1','0.1.03','0.1.1-rc','../1.2.3','',null])
    assert.throws(()=>clientManifest(source,value),/major.minor.patch/);
});

test('an installed external client ignores stale managed mode without changing user settings',async t=>{
  const {build}=await packager;
  const dir=await mkdtemp(join(tmpdir(),'xmind-mode-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const archive=join(dir,'client.vsix');
  const built=await build('darwin-arm64',archive,'0.1.88');
  const {mkdir,writeFile,unlink}=require('node:fs/promises');
  const {dirname}=require('node:path');
  const installed=join(dir,'installed');
  const zip=await require('yauzl').openPromise(archive);
  try{
    for await(const entry of zip.eachEntry()){
      if(entry.fileName==='[Content_Types].xml')continue;
      const name=entry.fileName==='extension.vsixmanifest'?'.vsixmanifest':entry.fileName.slice(10);
      const destination=join(installed,name);
      await mkdir(dirname(destination),{recursive:true});
      const stream=await zip.openReadStreamPromise(entry);
      const data=await require('node:stream/consumers').buffer(stream);
      await writeFile(destination,data);
    }
  }finally{zip.close();}
  const {verifyInstalled}=await import('../scripts/verify-installed-client.mjs');
  const verify=()=>verifyInstalled(archive,built.sha256,installed);
  const manifest=join(installed,'package.json');
  const config=JSON.parse(await readFile(manifest));
  config.__metadata={installedTimestamp:1};
  await writeFile(manifest,JSON.stringify(config));
  assert.deepEqual(await verify(),{target:built.target,version:built.version,files:built.files,sha256:built.sha256});
  await assert.rejects(verifyInstalled(archive,'0'.repeat(64),installed),/digest mismatch/);
  await writeFile(join(installed,'extra.js'),'');
  await assert.rejects(verify(),/Unexpected installed file/);
  await unlink(join(installed,'extra.js'));
  await writeFile(manifest,JSON.stringify({...config,main:'other.js'}));
  await assert.rejects(verify(),/manifest mismatch/);
  await writeFile(manifest,JSON.stringify(config));
  const renderer=join(installed,'media/chat.js');
  await writeFile(renderer,'');
  await assert.rejects(verify(),/Installed bytes differ/);
  await unlink(renderer);
  await assert.rejects(verify(),/Missing or duplicate/);
  assert.equal(require(manifest).version,'0.1.88');
  const settings={backendMode:'managed',backendUrl:'http://127.0.0.1:8765'};
  const vscode={workspace:{getConfiguration:()=>({inspect:key=>({globalValue:settings[key]})})}};
  const {machineSetting}=require(join(installed,'workspace-backend.js'));
  assert.equal(machineSetting(vscode,'backendMode'),'external');
  assert.equal(machineSetting(vscode,'backendUrl'),settings.backendUrl);
  assert.equal(require('../workspace-backend').machineSetting(vscode,'backendMode'),'managed');
  assert.equal(settings.backendMode,'managed');
});

test('all external targets ship identical client files and distinct platform manifests',async t=>{
  const {build}=await packager;
  const dir=await mkdtemp(join(tmpdir(),'xmind-vsix-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const targets=['darwin-arm64','darwin-x64','linux-arm64','linux-x64'];
  const digests=new Set();
  for(const target of targets){
    const output=join(dir,target+'.vsix');
    const result=await build(target,output);
    assert.equal(result.target,target);
    assert.equal(result.version,source.version);
    assert.equal(result.sha256,createHash('sha256').update(await readFile(output)).digest('hex'));
    const zip=await require('yauzl').openPromise(output);
    const files=new Map();
    let platform;
    try{
      for await(const entry of zip.eachEntry()){
        const stream=await zip.openReadStreamPromise(entry);
        const bytes=await require('node:stream/consumers').buffer(stream);
        if(entry.fileName==='extension.vsixmanifest')
          platform=bytes.toString().match(/TargetPlatform="([^"]+)"/)?.[1];
        if(!entry.fileName.startsWith('extension/'))continue;
        assert(!files.has(entry.fileName));
        files.set(entry.fileName,createHash('sha256').update(bytes).digest());
      }
    }finally{zip.close();}
    assert.equal(platform,target);
    assert.equal(files.size,result.files);
    const review=require('../scripts/review-asset.cjs')();
    assert.deepEqual(files.get('extension/browser-runtime/assets/patch-review.js'),createHash('sha256').update(review).digest());
    const digest=createHash('sha256');
    for(const name of [...files.keys()].sort())digest.update(name+'\0').update(files.get(name));
    assert.equal(result.clientSha256,digest.digest('hex'));
    digests.add(result.clientSha256);
  }
  assert.equal(digests.size,1);
  assert.deepEqual((await readdir(dir)).sort(),targets.map(target=>target+'.vsix'));
});

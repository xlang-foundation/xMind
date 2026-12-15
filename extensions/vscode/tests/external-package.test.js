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

test('Linux client archive passes byte inventory and leaves only the verified package',async t=>{
  const {build}=await packager;
  const dir=await mkdtemp(join(tmpdir(),'xmind-vsix-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const output=join(dir,'client.vsix');
  const result=await build('linux-x64',output);
  assert.equal(result.target,'linux-x64');
  assert.equal(result.version,source.version);
  assert.equal(result.sha256,createHash('sha256').update(await readFile(output)).digest('hex'));
  assert.deepEqual(await readdir(dir),['client.vsix']);
});

// Diskless guest. Only the explicit vue_live boot enables the provider relay.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {lstatSync,mkdirSync,symlinkSync,linkSync,readdirSync,existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
const cwd='/tmp/vue-benchmark';
assert.equal(process.platform,'linux');
assert.equal(process.arch,'arm64');
assert.equal(process.ppid,1);
assert.equal(process.env.HOME,'/vue-home');
const live=process.argv[2]==='--live-vue';
assert.ok(readFileSync('/proc/cmdline','utf8').trim().endsWith('rdinit=/init -- /'+(live?'vue_live':'vue_build')));
const log=live?console.error:console.log;
mkdirSync('/bin');
mkdirSync('/usr/bin',{recursive:true});
for(const name of ['sh','dirname','sed','uname','readlink'])symlinkSync('/busybox','/bin/'+name);
linkSync('/node','/usr/bin/node');
linkSync('/git','/usr/bin/git');
mkdirSync(cwd+'/.git/refs',{recursive:true});
function run(cmd,args){
  const r=spawnSync(cmd,args,{cwd,stdio:['ignore',live?2:1,2],timeout:180000,env:{CI:'1',NO_COLOR:'1',HOME:process.env.HOME,PATH:cwd+'/node_modules/.bin:/usr/bin:/bin'}});
  assert.ifError(r.error);
  assert.equal(r.status,0,cmd+' failed '+(r.signal||r.status));
}
run('/usr/bin/git',['rev-parse','HEAD']);
for(const line of readFileSync('/linux-vue-npm.txt','utf8').trim().split('\n')){
  const [name,version]=line.split(' ');
  const destination=cwd+'/node_modules/'+name;
  mkdirSync(destination,{recursive:true});
  run('/busybox',['tar','xzf','/vue-'+name.split('/').at(-1)+'-'+version+'.tgz',
                  '-C',destination,'--strip-components=1']);
  assert.equal(JSON.parse(readFileSync(destination+'/package.json')).name,name);
}
for(const pkg of ['esbuild','rollup','@swc/core']){
  const require=createRequire(cwd+'/package.json');
  assert.ok(require.resolve(pkg));
}
const dirs=readdirSync(cwd+'/packages',{withFileTypes:true}).filter(f=>f.isDirectory())
  .map(f=>f.name).filter(name=>{
    const p=cwd+'/packages/'+name+'/package.json';
    return existsSync(p)&&!JSON.parse(readFileSync(p)).private;
  });
assert.equal(dirs.length,11);
for(const name of dirs)assert.ok(!existsSync(cwd+'/packages/'+name+'/dist'));
if(live){
  log('VUE XMIND '+createHash('sha256').update(readFileSync('/xmind')).digest('hex'));
  const digest=()=>{
    const hash=createHash('sha256');
    for(const file of readFileSync('/vue-files','utf8').split('\0').filter(Boolean)){
      if(file.startsWith('.git/'))continue;
      const path=cwd+'/'+file;
      if(lstatSync(path).isFile())hash.update(file+'\0').update(createHash('sha256').update(readFileSync(path)).digest());
    }
    return hash.digest('hex');
  };
  const before=digest();
  if(existsSync('/check-vue-readonly.mjs'))run('/node',['/check-default-provider.mjs','/xmind','/','/ui',cwd]);
  assert.ok(!existsSync(cwd+'/temp/xmind-unit.json'));
  const {restarted}=await import('./linux-web-guest.mjs');
  assert.equal(digest(),before);
  log('VUE SOURCE unchanged',before);
  const audit=['mixed','recovery','send','receipt','cleared','timeout','readonly','stop-stall'].find(name=>existsSync('/check-vue-'+name+'.mjs'));
  if(audit){
    const {DatabaseSync}=await import('node:sqlite');
    const file='/tmp/state.sqlite';
    const db=new DatabaseSync(file,{readOnly:true});
    const sessions=db.prepare('SELECT DISTINCT session_id FROM runs').all();
    db.close();
    assert.equal(sessions.length,1);
    const session=sessions[0].session_id;
    run('/node',['/check-vue-'+audit+'.mjs',file,session,...(['mixed','recovery','timeout','readonly','stop-stall'].includes(audit)?[cwd]:[]),...(restarted?['--restart']:[])]);
    log('VUE '+audit.toUpperCase()+' PASS '+session);
    process.exit(0);
  }
}else run('/vue-command',[]);
let count=0;
for(const name of dirs){
  const base=cwd+'/packages/'+name+'/dist/';
  const files=readdirSync(base).filter(f=>f.endsWith('.js'));
  const options=JSON.parse(readFileSync(base+'../package.json')).buildOptions;
  const expected=[];
  for(const format of options.formats){
    const id=(options.filename||name)+'.'+format.replace(/^(.*)-runtime$/,'runtime.$1');
    expected.push(id+'.js');
    if(options.prod!==false && options.env!=='development' && !format.startsWith('esm-bundler'))
      expected.push(id+'.prod.js');
  }
  assert.deepEqual(files.sort(),expected.sort(),name);
  for(const file of files)assert.ok(readFileSync(base+file).length>100,file);
  log('VUE PACKAGE '+name+' '+files.length);
  count+=files.length;
}
const dist=cwd+'/packages/vue/dist/';
const require=createRequire(cwd+'/package.json');
const version=require('./package.json').version;
for(const suffix of ['global','global.prod','runtime.global','runtime.global.prod']){
  const context={console:{info:log,warn:log,log,error:log}};
  runInNewContext(readFileSync(dist+'vue.'+suffix+'.js','utf8'),context,{timeout:3000});
  const v=context.Vue;
  assert.equal(v.version,version);
  const state=v.ref(2), doubled=v.computed(()=>state.value*2);
  assert.equal(doubled.value,4);
  state.value=7;
  assert.equal(doubled.value,14);
  if(!suffix.startsWith('runtime'))assert.equal(v.compile('<p>{{ x }}</p>')({x:'ready'},[]).children,'ready');
}
log(`VUE BUILD ${version} ${dirs.length} packages ${count} JS files, four globals`);
if(!live)run('/vue-command',['--unit']);
run('/node',['/linux-vue-report.mjs',cwd,live?cwd+'/temp/xmind-unit.json':'/tmp/unit.json']);
{
  const bundles=()=>dirs.flatMap(name=>{
    const dir=cwd+'/packages/'+name+'/dist/';
    return readdirSync(dir).filter(f=>f.endsWith('.js')).sort().map(file=>[
      name+'/'+file,createHash('sha256').update(readFileSync(dir+file)).digest('hex')
    ]);
  });
  const built=bundles();
  log('VUE BUNDLES '+createHash('sha256').update(JSON.stringify(built)).digest('hex'));
  // Vue removes its dist directories when no target formats are specified.
  run('/node',['scripts/build.js']);
  assert.deepEqual(bundles(),built);
  log('VUE REBUILD '+built.length+' identical JS files');
  run('/node',['node_modules/vitest/vitest.mjs','run','packages/','--project','unit*',
    '--maxWorkers=2','--reporter=json','--outputFile=/tmp/independent.json']);
  run('/node',['/linux-vue-report.mjs',cwd,'/tmp/independent.json']);
}
run('/node',['node_modules/vitest/vitest.mjs','run','packages/reactivity/__tests__/gc.spec.ts',
             '--config','vitest.reactivity-gc.config.ts','--reporter=json','--outputFile=/tmp/gc.json']);
const gc=JSON.parse(readFileSync('/tmp/gc.json'));
assert.equal(gc.success,true);
assert.equal(gc.numPassedTests,4);
log('VUE GC 4 passed');
log('VUE PASS build and unit projects');
{
  // Match Vue's check, build-dts and test-dts-only scripts. Keep diagnostics
  // from each independent check even if a different check failed.
  const tsc='node_modules/typescript/bin/tsc';
  const check=(name,...args)=>{
    try{
      run('/node',args);
      log('VUE TYPES '+name+' passed');
      return true;
    }catch(e){
      log('VUE TYPES '+name+' failed',e.message);
      return false;
    }
  };
  const source=check('source',tsc,'--incremental','--noEmit');
  const emitted=check('emit',tsc,'-p','tsconfig.build.json','--noCheck');
  const bundled=emitted&&check('bundle','node_modules/rollup/dist/bin/rollup','-c','rollup.dts.config.js');
  const built=bundled&&check('built-consumer',tsc,'-p','packages-private/dts-built-test/tsconfig.json');
  const tests=check('type-tests',tsc,'-p','packages-private/dts-test/tsconfig.test.json');
  assert.ok(source&&built&&tests,'Vue TypeScript checks failed');
}

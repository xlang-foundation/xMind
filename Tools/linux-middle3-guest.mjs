// Boot only with the disposable ARM64 vue_live image. The user reviews
// both sources and commands in Edge. Stop the relay before checking files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,renameSync,existsSync,lstatSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {ledger} from './check-edge-usage.mjs';

assert.equal(process.platform,'linux');
assert.equal(process.arch,'arm64');
assert.equal(process.ppid,1);
assert.equal(process.argv[2],'--live-vue');
const cwd='/tmp/vue-benchmark',file='/tmp/state.sqlite';
const programs=['middle3','middle3_test'];
const sources=['middle3.hpp',...programs.map(x=>x+'.cpp')];
const allowed=new Set([...sources,...programs]);
renameSync('/vue-benchmark',cwd);
process.chdir(cwd);
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
function inventory(){
  const hash=createHash('sha256');
  for(const path of readdirSync('.',{recursive:true}).sort()){
    if(allowed.has(path))continue;
    const st=lstatSync(path);
    assert.ok(st.isFile()||st.isDirectory());
    hash.update(path+'\0');
    if(st.isFile())hash.update(digest(path));
  }
  return hash.digest('hex');
}
for(const path of allowed)assert.ok(!existsSync(path));
const original=inventory();
console.error('MEDIAN BASE',original,digest('/xmind'));
await import('./linux-web-guest.mjs');
assert.equal(inventory(),original);
const db=new DatabaseSync(file,{readOnly:true});
let runs,operationCount;
try{
  runs=db.prepare('SELECT session_id,id,state FROM runs ORDER BY rowid').all();
  console.error('MEDIAN RUNS',JSON.stringify(runs));
  assert.ok(runs.length);
  console.error('MEDIAN USAGE',JSON.stringify(ledger(file,runs[0].session_id)));
  const ops=db.prepare('SELECT id,tool,state,decision_actor,arguments,result FROM operations ORDER BY rowid').all();
  operationCount=ops.length;
  const saved=new Map(),built=new Set(),launched=new Set();
  for(const op of ops){
    console.error('MEDIAN OP',op.id,op.tool,op.state);
    // Preserve denied attempts in the qualification count below, but
    // collect evidence for the successful recovery before failing it.
    if(op.state==='denied')continue;
    assert.equal(op.state,'succeeded');
    assert.equal(op.decision_actor,'local-owner');
    const args=JSON.parse(op.arguments),r=JSON.parse(op.result);
    if(op.tool==='create_file'){
      assert.ok(sources.includes(r.path)&&!saved.has(r.path));
      assert.ok(lstatSync(r.path).isFile());
      assert.equal(digest(r.path),r.after_sha256);
      saved.set(r.path,r.after_sha256);
      console.error('MEDIAN SOURCE',r.path,r.after_sha256);
      continue;
    }
    assert.equal(op.tool,'run_process');
    assert.equal(saved.size,sources.length);
    assert.equal(r.exit_code,0);
    assert.equal(r.process_tree_retired,true);
    assert.equal(r.truncated,false);
    assert.equal(r.stderr.byte_count,0);
    const argv=args.arguments;
    if(args.executable.startsWith('/usr/bin/')&&args.executable.includes('g++')){
      const name=argv[argv.indexOf('-o')+1];
      assert.ok(argv.includes('-o')&&programs.includes(name)&&!built.has(name));
      assert.ok(argv.includes(name+'.cpp')&&argv.includes('-std=c++17')&&!argv.some(a=>a.startsWith('-DNDEBUG')));
      assert.ok(lstatSync(name).isFile());
      built.add(name);
      console.error('MEDIAN BUILD',name,digest(name));
    }else{
      const name=programs.find(p=>cwd+'/'+p===args.executable);
      assert.ok(built.has(name)&&!launched.has(name));
      assert.deepEqual(argv,name==='middle3'?['9','-5','2']:[]);
      if(name==='middle3')assert.equal(r.stdout.data,'2\n');
      launched.add(name);
      console.error('MEDIAN RUN',name,r.exit_code);
    }
  }
  assert.equal(launched.size,2);
}finally{db.close();}
function execute(program,args){
  const r=spawnSync(program,args,{cwd,timeout:45000,env:{PATH:'/usr/bin:/bin',HOME:'/tmp',LANG:'C'},stdio:['ignore',2,2]});
  if(r.error)throw r.error;
  assert.equal(r.status,0);
}
execute('/node',['/check-mid3-cli.mjs',...programs.map(name=>cwd+'/'+name)]);
const outputs=programs.map(name=>'/tmp/'+name+'-independent');
programs.forEach((name,i)=>{
  assert.ok(!existsSync(outputs[i]));
  execute('/usr/bin/g++',['-std=c++17','-Wall','-Wextra','-pedantic',name+'.cpp','-o',outputs[i]]);
});
execute('/node',['/check-mid3-cli.mjs',...outputs]);
assert.equal(inventory(),original);
console.error('MEDIAN INDEPENDENT PASS');
assert.equal(operationCount,7);
assert.equal(runs.length,1);
assert.equal(runs[0].state,'completed');
console.error('MEDIAN LINUX PASS');

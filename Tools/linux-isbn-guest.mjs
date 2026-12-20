// Manual Edge benchmark in the diskless ARM64 guest. Only the fixed TLS
// relay is enabled. The temporary profile must be revoked before shutdown.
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
renameSync('/vue-benchmark',cwd);
process.chdir(cwd);
function inventory(){
  const hash=createHash('sha256');
  for(const path of readdirSync('.',{recursive:true}).sort()){
    if(path==='isbn'||path==='isbn.cpp')continue;
    const st=lstatSync(path);
    assert.ok(st.isFile()||st.isDirectory());
    hash.update(path+'\0');
    if(st.isFile())hash.update(createHash('sha256').update(readFileSync(path)).digest());
  }
  return hash.digest('hex');
}
for(const name of ['isbn','isbn.cpp'])assert.ok(!existsSync(name));
const original=inventory();
console.error('ISBN BASE',original,createHash('sha256').update(readFileSync('/xmind')).digest('hex'));
await import('./linux-web-guest.mjs');
assert.equal(inventory(),original);
const db=new DatabaseSync(file,{readOnly:true});
let session,runs,verified;
try{
  const sessions=db.prepare('SELECT DISTINCT session_id FROM runs').all();
  assert.equal(sessions.length,1);
  session=sessions[0].session_id;
  runs=db.prepare('SELECT id,state FROM runs ORDER BY rowid').all();
  console.error('ISBN RUNS',session,JSON.stringify(runs));
  const failures=db.prepare("SELECT run_id,json_extract(payload,'$.reason') reason FROM events WHERE kind='run.failed' ORDER BY seq").all();
  console.error('ISBN FAILURES',JSON.stringify(failures.map(({run_id,reason})=>
    [run_id,['provider_transport_error','provider_timeout','provider_incomplete_action','provider_http_error'].includes(reason)?reason:'other'])));
  const ops=db.prepare('SELECT id,tool,state,decision_actor,arguments,result FROM operations ORDER BY rowid').all();
  const saved=[];
  let build=false,test=false,demo=false;
  for(const op of ops){
    const args=JSON.parse(op.arguments),result=JSON.parse(op.result);
    console.error('ISBN OP',op.id,op.tool,op.state,result.exit_code??'-',result.stdout?.byte_count??'-',result.stderr?.byte_count??'-');
    if(op.state!=='succeeded')continue;
    assert.equal(op.decision_actor,'local-owner');
    if(op.tool==='create_file'||op.tool==='replace_file'){
      assert.ok(result.path==='isbn.cpp');
      saved.push(result.after_sha256);
      build=test=demo=false;
    }else{
      assert.equal(op.tool,'run_process');
      assert.ok(result.process_tree_retired);
      assert.ok(Array.isArray(args.arguments));
      if(result.exit_code!==0)continue;
      const argv=args.arguments;
      if(args.executable.startsWith('/usr/bin/')&&args.executable.includes('g++')&&
         argv.includes('isbn.cpp')&&argv.includes('-std=c++17')&&
         argv.some((v,i)=>v==='-o'&&argv[i+1]==='isbn')){
        build=true;
        test=demo=false;
      }
      if(build&&args.executable===cwd+'/isbn'&&result.stderr.byte_count===0){
        if(!argv.length)test=true;
        if(argv.length===1&&/^97[89][0-9]{10}$/.test(argv[0])&&result.stdout.data==='valid\n')demo=true;
      }
    }
  }
  assert.ok(saved.length&&lstatSync('isbn.cpp').isFile());
  const source=readFileSync('isbn.cpp');
  const digest=createHash('sha256').update(source).digest('hex');
  console.error('ISBN SOURCE',source.length,digest);
  assert.equal(digest,saved.at(-1));
  console.error('ISBN RECEIPTS',JSON.stringify({build,test,demo}));
  verified=build&&test&&demo;
}finally{db.close();}
// Rebuild from the reviewed source after xMind and the relay have stopped.
function execute(program,args){
  const r=spawnSync(program,args,{cwd,timeout:45000,env:{PATH:'/usr/bin:/bin',HOME:'/tmp',LANG:'C'},stdio:['ignore',2,2]});
  if(r.error)throw r.error;
  assert.equal(r.status,0);
}
assert.ok(!existsSync('/tmp/isbn-independent'));
execute('/usr/bin/g++',['-std=c++17','-Wall','-Wextra','-pedantic','isbn.cpp','-o','/tmp/isbn-independent']);
execute('/node',['/check-isbn-cli.mjs','/tmp/isbn-independent']);
assert.equal(inventory(),original);
console.error('ISBN INDEPENDENT PASS');
console.error('ISBN USAGE',JSON.stringify(ledger(file,session)));
assert.equal(runs.at(-1).state,'completed');
assert.ok(verified);
console.error('ISBN LINUX PASS');

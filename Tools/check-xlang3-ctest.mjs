// Compare a saved CTest catalogue with the built inventory and actual run.
// Read only local evidence. Never run programs named by the inventory.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,join,relative,sep} from 'node:path';

const [baseline,built,root,sdk,log,selection,...extra]=process.argv.slice(2);
assert.ok(sdk&&!extra.length,'Usage: node Tools/check-xlang3-ctest.mjs baseline.json built.json build-dir sdk-xlang3 [LastTest.log [first,last]]');
function inventory(path){
  const data=JSON.parse(readFileSync(path,'utf8'));
  assert.equal(data.kind,'ctestInfo');
  assert.equal(data.version.major,1);
  const names=data.tests.map(t=>t.name);
  assert.ok(names.length&&names.every(n=>/^xlang3_[A-Za-z0-9_]+$/.test(n)));
  assert.equal(new Set(names).size,names.length);
  return data.tests;
}
const before=inventory(baseline),tests=inventory(built);
assert.deepEqual(tests.map(t=>t.name),before.map(t=>t.name));
const runtime=realpathSync(sdk),dir=realpathSync(root);
let drivers=0;
for(const [i,t] of tests.entries()){
  assert.ok(t.command?.length,'Missing executable for '+t.name);
  const exe=realpathSync(t.command[0]);
  if(/[/\\]python(?:3(?:\.\d+)?)?(?:\.exe)?$/i.test(before[i].command?.[0]??'')){
    assert.equal(exe,runtime,t.name);
    const args=before[i].command.slice(1);
    if(/^xlang3_cli_(ssl|hashlib|argon2)_module$/.test(t.name)){
      assert.equal(args.length,6);
      args[5]=join(dirname(runtime),'lib','python3.14');
    }
    assert.deepEqual(t.command.slice(1),args,t.name);
    drivers++;
  }else{
    if(before[i].command)assert.deepEqual(t.command,before[i].command,t.name);
    const path=relative(dir,exe);
    assert.ok(path&&!isAbsolute(path)&&path.split(sep)[0]!=='..',t.name);
  }
  assert.deepEqual(t.properties,before[i].properties,t.name);
  assert.ok(!t.properties.some(p=>p.name==='DISABLED'&&p.value),t.name);
}
console.log('Registered',tests.length,'SDK drivers',drivers);
if(log){
  const text=readFileSync(log,'utf8').replaceAll('\r\n','\n');
  assert.match(text,/^Start testing: /);
  assert.match(text,/\nEnd testing: [^\n]+\n*$/);
  const sections=text.split(/^(?=\d+\/\d+ Testing: )/m).slice(1);
  const [start,end]=selection===undefined?[1,tests.length]:selection.split(',').map(Number);
  if(selection!==undefined){
    assert.match(selection,/^[1-9]\d*,[1-9]\d*$/);
    assert.ok(start<=end&&end<=tests.length,'Invalid selection');
    console.log('Selected cases',start,'through',end);
  }
  assert.equal(sections.length,end-start+1,'Incomplete or duplicated test log');
  const seen=new Set(),failed=[];
  for(const section of sections){
    const [first,second,command]=section.split('\n',3);
    const [,id,count,name]=first.match(/^(\d+)\/(\d+) Testing: (.+)$/)??[];
    const t=tests[Number(id)-1];
    assert.ok(Number(id)>=start&&Number(id)<=end&&t&&t.name===name&&!seen.has(name)&&Number(count)===tests.length,first);
    seen.add(name);
    assert.equal(second,id+'/'+count+' Test: '+name);
    assert.equal(command,'Command: '+t.command.map(arg=>'"'+arg+'"').join(' '),name);
    const verdicts=[...section.matchAll(/^Test (Passed|Failed)\.\n"([^"]+)" end time: /gm)];
    assert.equal(verdicts.length,1,name);
    assert.equal(verdicts[0][2],name);
    if(verdicts[0][1]==='Failed')failed.push(name);
  }
  console.log('Passed',seen.size-failed.length,'Failed',failed.length,failed.join(' '));
  if(failed.length)process.exitCode=1;
}

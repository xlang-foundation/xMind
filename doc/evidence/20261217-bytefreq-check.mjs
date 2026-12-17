// Independent CLI checks. Only run with an inspected local executable.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const hex=n=>n.toString(16).padStart(2,'0').toUpperCase();
const all=Array.from({length:256},(_,i)=>hex(i));
function expected(bytes){
  const sorted=bytes.map(b=>b.toUpperCase()).sort();
  const groups=[];
  for(let i=0;i<sorted.length;){
    let j=i+1;
    while(sorted[j]===sorted[i])++j;
    groups.push(sorted[i]+'='+(j-i));
    i=j;
  }
  return groups.join(' ')+'\n';
}
const valid=[[],['ff','0A','FF'],['00'],['00','FF','01','10','09','0a'],
  all.slice().reverse(),all.concat(all.map(b=>b.toLowerCase())),Array(300).fill('7f')];
for(let k=1;k<=32;k++){
  valid.push(Array.from({length:k*3},(_,i)=>{
    const b=hex((i*i+k*17)%256);
    return i%2 ? b.toLowerCase() : b;
  }));
}
const bad=['','0','123','000','0x','0x11',' 0','BB ','\tF','f\n','-A','+1','zz','1G','G1','é','０A','::','--','/0'];
const invalid=bad.flatMap(b=>[[b],['ff',b,'00']]);
assert.equal(expected(valid[1]),'0A=1 FF=2\n');
assert.equal(expected(valid[6]),'7F=300\n');
assert.equal(expected(valid[4]),all.map(b=>b+'=1').join(' ')+'\n');
assert.ok(valid.every(args=>args.every(a=>/^[0-9a-f]{2}$/i.test(a))));
assert.ok(bad.every(a=>!/^[0-9a-f]{2}$/i.test(a)));
if(process.argv[2]==='--check-fixtures'){
  console.log(valid.length,'valid and',invalid.length,'invalid fixtures checked');
}else{
  assert.equal(process.argv.length,3,'Pass one path to a reviewed bytefreq executable');
  const exe=resolve(process.argv[2]);
  for(const [cases,ok] of [[valid,true],[invalid,false]]){
    let passed=0;
    for(const args of cases){
      const run=spawnSync(exe,args,{encoding:'utf8',timeout:3000,maxBuffer:65536});
      if(run.error)throw run.error;
      const output=ok?expected(args):'';
      if(run.status===(ok?0:1)&&run.stdout.replaceAll('\r\n','\n')===output&&
         (ok||run.stderr.trim().length>0))passed++;
      else if(!process.exitCode){
        console.error('First mismatch',JSON.stringify({args,status:run.status,output,actual:run.stdout,stderr:run.stderr}).slice(0,600));
        process.exitCode=1;
      }
    }
    console.log(ok?'valid':'invalid',passed,'of',cases.length,'passed');
  }
}

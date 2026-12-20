// Independent checksum test for the compact eight-character ISSN exercise.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const program=process.argv[2]??'./issn';
const checks='0123456789X';
const stems=new Set(['0000000','9999999','0317847','0378595','2434561']);
for(let i=0;i<7;i++){
  for(let d=0;d<10;d++){
    const digits=[...'1234567'];
    digits[i]=String(d);
    stems.add(digits.join(''));
  }
}
const cases=new Map(),seen=new Set();
for(const stem of stems){
  let matches=0;
  for(const check of checks){
    const input=stem+check;
    const valid=[...input].reduce((sum,c,i)=>sum+(8-i)*checks.indexOf(c),0)%11===0;
    cases.set(input,valid);
    if(valid){matches++;seen.add(check);}
  }
  assert.equal(matches,1);
}
assert.equal(seen.size,11);
for(const input of ['2434561X','03178471','03785955'])assert.equal(cases.get(input),true);
for(const input of ['','0317847','003178471','0317-8471','0317 8471','03178471\n',
  ' 03178471','03178471 ','0317847１','2434561x','X434561X','X0000000','0317X471',
  '0317\t471','+3178471','0317847A','0'.repeat(1024)])cases.set(input,false);
let failures=0;
for(const [input,valid] of cases){
  const result=spawnSync(program,[input],{encoding:'utf8',timeout:3000});
  if(result.error)throw result.error;
  const expected=valid?'valid':'invalid';
  if(result.status!==(valid?0:1)||result.stderr!==''||
     ![expected,expected+'\n'].includes(result.stdout)){
    if(++failures<=5)console.error('Mismatch',JSON.stringify(input.slice(0,24)),expected,result.status,JSON.stringify(result.stdout.slice(0,50)));
  }
}
assert.equal(failures,0,'incorrect ISSN outputs or exit codes out of '+cases.size);
console.log('ISSN CLI PASS',stems.size,'valid',cases.size-stems.size,'invalid');

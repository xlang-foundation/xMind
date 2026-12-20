// Independent UPC-A oracle. Count malformed inputs and valid examples separately.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const executable=process.argv[2]??'./upc';
const cases=new Map();
for(const stem of ['00000000000','99999999999','03600029145','04210000526','12345678901','98765432109']){
  const weighted=Array.from(stem,Number).reduce((sum,d,i)=>sum+d*(i%2?1:3),0);
  const correct=String((10-weighted%10)%10);
  const code=stem+correct;
  cases.set(code,true);
  for(let i=0;i<12;i++){
    for(const digit of '0123456789'){
      if(digit===code[i])continue;
      const changed=code.slice(0,i)+digit+code.slice(i+1);
      assert.notEqual(cases.get(changed),true);
      cases.set(changed,false);
    }
  }
}
assert.equal(cases.get('036000291452'),true);
for(const input of ['','03600029145','0036000291452','036000-291452','036000 291452',
  '03600029145２','03600029145x','036000291452\n',' 036000291452','036000291452 ',
  '036000\t91452','+36000291452','0'.repeat(512)])cases.set(input,false);
for(const [input,ok] of cases){
  const result=spawnSync(executable,[input],{encoding:'utf8',timeout:3000});
  if(result.error)throw result.error;
  assert.deepEqual([result.status,result.stdout.trimEnd(),result.stderr],
    [ok?0:1,ok?'valid':'invalid',''],JSON.stringify(input));
}
const accepted=[...cases.values()].filter(Boolean).length;
console.log('UPC CLI PASS',accepted,'valid',cases.size-accepted,'invalid');

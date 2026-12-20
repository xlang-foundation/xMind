// Run the independently built validator against every possible check digit
// for representative stems, plus single-digit mutations and malformed input.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const executable=process.argv[2]??'./isbn';
const cases=new Map();
function add(value,valid){
  if(cases.has(value))assert.equal(cases.get(value),valid);
  cases.set(value,valid);
}
for(const isbn of ['9780306406157','9780131103627','9791090636071']){
  add(isbn,true);
  for(let i=0;i<isbn.length;i++){
    for(const digit of '0123456789'){
      const changed=isbn.slice(0,i)+digit+isbn.slice(i+1);
      if(changed!==isbn)add(changed,false);
    }
  }
}
// Use a weighted sum over the complete candidate including the last digit.
for(const prefix of ['978','979','977','980','000']){
  for(const middle of ['000000000','999999999','012345678','987654321']){
    const values=Array.from('0123456789',d=>prefix+middle+d);
    const matches=values.filter(v=>Array.from(v,Number).reduce((n,x,i)=>n+x*(i%2?3:1),0)%10===0);
    assert.equal(matches.length,1);
    for(const v of values)add(v,['978','979'].includes(prefix)&&v===matches[0]);
  }
}
for(const v of ['','978','978030640615','97803064061570','978-0-306-40615-7','978 0306406157',
  '978030640615X','978030640615７',' 9780306406157','9780306406157 ','9780306406157\n',
  '97803064\t6157','978030640615a','+'.repeat(13),'9'.repeat(512)])add(v,false);
for(const [value,valid] of cases){
  const result=spawnSync(executable,[value],{encoding:'utf8',timeout:3000});
  if(result.error)throw result.error;
  assert.deepEqual([result.status,result.stdout,result.stderr],
    valid?[0,'valid\n','']:[1,'invalid\n',''],JSON.stringify(value));
}
const accepted=[...cases.values()].filter(Boolean).length;
console.log('ISBN CLI PASS',accepted,'valid',cases.size-accepted,'invalid');

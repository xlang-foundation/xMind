// Independent CLI oracle for the Vue workspace C++ project exercise.
// The small grid uses direct divisor enumeration, independent of Euclid's algorithm.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const [binary]=process.argv.slice(2);
assert.ok(binary);
let checks=0,failures=0;
function verify(args,expected){
  const proc=spawnSync(binary,args.map(String),{encoding:'utf8',timeout:3000,maxBuffer:32768});
  if(proc.error)throw proc.error;
  const ok=proc.signal===null&&proc.status===0&&proc.stdout.trim()===String(expected)&&proc.stderr==='';
  checks++;
  if(!ok&&++failures<=5)console.error('Mismatch',JSON.stringify(args),'expected',expected,'status',proc.status);
}
for(let a=0;a<=20;a++)for(let b=0;b<=20;b++){
  let d=Math.max(a,b);
  while(d>0&&(a%d||b%d))d--;
  verify([a,b],d);
}
for(const [a,b,d] of [[123456789012345,98765432109876,3],[48,18,6],[270,192,6],[99991,0,99991],[46368,28657,1],[2147483647,2147483647,2147483647],[2147483646,2147483644,2]]){
  verify([a,b],d);
  if(a!==b)verify([b,a],d);
}
console.log('GCD CLI',checks-failures,'passed',failures,'failed');
if(failures)process.exitCode=1;

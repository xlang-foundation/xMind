// Exercise the project through its public CLI, independently of its tests.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const [binary,tests]=process.argv.slice(2);
assert.ok(binary&&tests,'Supply both the CLI and test executable paths');
function run(exe,args){
  const result=spawnSync(exe,args.map(String),{encoding:'utf8',timeout:3000,maxBuffer:32768});
  if(result.error)throw result.error;
  assert.equal(result.signal,null);
  assert.equal(result.status,0,`Unexpected exit for ${exe} ${args.join(' ')}`);
  return result;
}
run(tests,[]);
const values=[-2147483648,-9,-1,0,1,2,9,2147483647];
let count=0;
for(const x of values)for(const y of values)for(const z of values){
  const args=[x,y,z];
  const expected=[...args].sort((a,b)=>a-b)[1];
  const result=run(binary,args);
  assert.equal(result.stderr,'');
  assert.equal(result.stdout.trim(),String(expected),args.join(' '));
  count++;
}
console.log(`Generated tests exited 0 and ${count} independent median checks passed`);

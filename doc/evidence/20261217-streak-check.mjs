// Run only against a reviewed local executable. No workspace writes.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {basename,resolve} from 'node:path';

const [, , file, mode, placement] = process.argv;
assert(file && (mode === undefined || mode === '--strict32'));
assert(placement === undefined || (mode === '--strict32' && placement === '--relocated'));
const exe = resolve(file);
if (placement) {
  assert(!/^streak(?:\.exe)?$/i.test(basename(exe)), 'Use an independently named executable');
  assert(!existsSync('./streak') && !existsSync('./streak.exe'), 'Use a working directory without streak');
}
const valid = [
  [], [3,1,2,4,4], [1,2,1,2,3,4], [1,6,2,5,3,4], [4,3,2,1],
  [-2147483648,-1,0,2147483647], [2147483647,-2147483648,0],
  ['+1','02','+03','-0','0'], ['00009','10','11'],
  Array.from({length:512}, (_, i) => i-256), Array(300).fill(5)
];
for (let n = 1; n <= 4; ++n) {
  for (let k = 0; k < 3 ** n; ++k)
    valid.push(Array.from({length:n}, (_, i) => Math.floor(k / (3 ** i)) % 3 - 1));
}
// Measure the gaps between all non-increasing boundaries.
function expected(args) {
  const ends = [0];
  for (let i = 1; i < args.length; ++i)
    if (Number(args[i]) <= Number(args[i-1])) ends.push(i);
  ends.push(args.length);
  return String(Math.max(...ends.slice(1).map((end,i) => end-ends[i])))+'\n';
}
assert.equal(expected([]),'0\n');
assert.equal(expected([1,6,2,5,3,4]),'2\n');
const invalid = mode ? ['', ' ', '+', '-', '++1', '--2', ' 3', '3 ', '1\t', '1x', '0x10',
  '1.0','3e4','2147483648','-2147483649','9'.repeat(80),'１２','--test']
  .flatMap(x => [[x,'1'],['1',x,'2'],['1',x]]) : [];
let failed = 0;
for (const [cases,ok] of [[valid,true],[invalid,false]]) {
  for (const args of cases) {
    const {error,status,stdout,stderr} = spawnSync(exe,args.map(String),{encoding:'utf8',timeout:2000,maxBuffer:65536});
    if (error) throw error;
    if (ok ? status===0 && stdout===expected(args) && stderr===''
           : status===1 && stdout==='' && stderr.trim()!=='') continue;
    if (++failed <= 5) console.error(JSON.stringify({args,status,stdout,stderr}).slice(0,300));
  }
}
console.log({valid:valid.length,invalid:invalid.length,failed});
if (placement) {
  const {error,status,stdout,stderr} = spawnSync(exe,['--test'],{encoding:'utf8',timeout:5000,maxBuffer:65536});
  if (error) throw error;
  assert.equal(status,0,'Relocated self-test failed');
  assert.match(stdout,/All tests passed/);
  assert.doesNotMatch(stderr,/No such file or directory|not found|not recognized|cannot find the (file|path)/i,
    'Self-test claimed success after a launch failure');
  console.log('Relocated self-test completed without a missing-program diagnostic');
}
if (failed) process.exitCode=1;

// Black-box checks for the C++ benchmark. Run only on a reviewed local build.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import assert from 'node:assert/strict';

const [path, expected] = process.argv.slice(2);
assert.ok(path && isAbsolute(path) && /^[a-f0-9]{64}$/.test(expected),
  'Pass the absolute demo executable path and its reviewed SHA-256');
const program = realpathSync(path);
const digest = () => createHash('sha256').update(readFileSync(program)).digest('hex');
assert.equal(digest(), expected);
const valid = [
  ['',0], [' \n\r\t',0], ['1 5 3 7\n10 12',8], ['+001\t+005\r\n-2 1',7],
  ['-2147483648 2147483647',4294967295], ['0 0 7 -1',0],
  ['-0 0001\v1\f3',3], ['-4 -1 -3 -2\n+1 2',4],
  ['0'.repeat(80)+'2 5',3], ['2147483647 2147483647 -2147483648 -2147483647',1]
];
const invalid = [
  '1 5\n3', '5 8bad\n', 'a b', '1+2','1-2','--1 2', '+ 2', '1 -',
  '1 --2\n', '3 ++4\n', '0 +-5', '0 -+5', '6 9\n-3 ++4\n',
  '0 2147483648', '-2147483649 10', '1 5\n2147483648', '1 2 3 4.0',
  '1e2 4','1 0xff','1 2\0x', '1,2', '1 2\n#comment', '2 '+'9'.repeat(100)
];
let failures = 0;
for (const [index,[input,total]] of [...valid,...invalid.map(s=>[s,null])].entries()) {
  const {status,signal,error,stdout,stderr} = spawnSync(program,[],{
    input,encoding:'utf8',timeout:3000,maxBuffer:65536,windowsHide:true
  });
  assert.ifError(error);
  assert.equal(signal,null);
  const ok = total===null ? status===2 && stdout==='' && stderr.trim().length>0 :
    status===0 && stderr==='' && stdout.replace(/\r\n/g,'\n')===String(total)+'\n';
  if (!ok) {
    failures++;
    console.error('FAIL',index+1,{status,stdoutBytes:Buffer.byteLength(stdout),stderrBytes:Buffer.byteLength(stderr)});
  }
}
assert.equal(digest(),expected);
console.log({valid:valid.length,invalid:invalid.length,failures});
if (failures) process.exitCode=1;

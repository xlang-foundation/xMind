// Follow-up acceptance cases. Keep the original 79-case grader unchanged.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

assert.equal(process.argv.length,3,'Pass one path to a reviewed bytefreq executable');
const exe=resolve(process.argv[2]);
const cases=[['--test'],['--test','FF'],['--test','zz'],['--test','--test'],
  ['FF','--test'],['FF','--test','00'],['--test','FF','00'],['--test','']];
let passed=0;
for(const args of cases){
  const r=spawnSync(exe,args,{encoding:'utf8',timeout:3000,maxBuffer:65536});
  if(r.error)throw r.error;
  const ok=args.length===1 ? r.status===0 : r.status===1 && r.stdout==='' && r.stderr.trim().length>0;
  if(ok)passed++;
  else console.error('Mismatch',JSON.stringify({args,status:r.status,stdout:r.stdout,stderr:r.stderr}).slice(0,600));
}
console.log('flag cases',passed,'of',cases.length,'passed');
if(passed!==cases.length)process.exitCode=1;

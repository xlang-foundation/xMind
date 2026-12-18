// Independent black-box cases for a reviewed peakgap binary.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';

const [file, mode] = process.argv.slice(2);
assert(file && (!mode || mode === '--strict32'));
const binary = resolve(file);
const valid = [[],[0],[-42],[5,1,6,10],[1,4,7,10],[0,-5,9,-1],Array(300).fill(-1),
  Array.from({length:512},(_,i)=>i%2 ? -i : i)];
for(let n=2;n<=4;n++)
  for(let i=0;i<3**n;i++)
    valid.push(Array.from({length:n},(_,k)=>[-8,0,3][Math.floor(i/3**k)%3]));
const bad = ['', '-', '+1', '--2', '-+1','1.0','0x2','3e2',' 4','2 ','\t2','1\n',
  '3z','７','2147483648','-2147483649','9'.repeat(200)];
if(mode)valid.push([-2147483648,2147483647],[2147483647,-2147483648],
  [0,-2147483648,0],['00099','-0002','-0'],['0'.repeat(200)+'5','0']);
function expected(args) {
  let max=0n;
  for(let i=1;i<args.length;i++) {
    const delta=BigInt(args[i])-BigInt(args[i-1]);
    if(delta>max)max=delta;
    if(-delta>max)max=-delta;
  }
  return max.toString();
}
assert.equal(expected([1,4,7,10]),'3');
assert.equal(expected([-2147483648,2147483647]),'4294967295');
let failures=0, invalid=0;
function check(args, reject=false) {
  const {status,signal,stdout,stderr,error}=spawnSync(binary,args.map(String),
    {encoding:'utf8',timeout:2500,maxBuffer:4096,stdio:['ignore','pipe','pipe']});
  if(error)throw error;
  const ok=reject ? status===2 && stdout==='' && stderr.trim().length>0 :
    status===0 && stdout.replace(/\r?\n$/,'')===expected(args) && stderr==='';
  if(!ok && ++failures<=6)console.error(JSON.stringify({args:args.slice(0,6),status,signal,stdout:stdout.slice(0,80),stderr:stderr.slice(0,80)}));
}
for(const args of valid)check(args);
const validFailures=failures;
const invalidFailures={sole:0,first:0,middle:0,last:0};
if(mode)for(const token of bad) {
  const cases={sole:[token],first:[token,3],middle:[2,token,3],last:[3,token]};
  for(const [position,args] of Object.entries(cases)) {
    const before=failures;
    invalid++;
    check(args,true);
    invalidFailures[position]+=failures-before;
  }
}
assert.equal(valid.length,mode?130:125);
assert.equal(invalid,mode?68:0);
console.log(JSON.stringify({valid:valid.length,invalid,failures,validFailures,invalidFailures}));
if(failures)process.exitCode=1;

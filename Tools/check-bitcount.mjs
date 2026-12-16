// Independent checks for a reviewed bitcount executable in the Mac benchmark.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const [program,mode,...extra]=process.argv.slice(2);
assert.ok(program&&(!mode||mode==='--strict')&&!extra.length,
  'Usage: node Tools/check-bitcount.mjs <executable> [--strict]');
const executable=resolve(program);
const execute=args=>{
  const result=spawnSync(executable,args,{encoding:'utf8',timeout:3000,maxBuffer:65536});
  assert.ifError(result.error);
  assert.equal(result.signal,null);
  return result;
};
const values=new Set(['0','1','42','00042','010','08','00000000']);
for(let i=0n;i<64n;i++){
  const power=1n<<i;
  for(const x of [power-1n,power,power+1n])values.add(String(x));
}
values.add(String((1n<<64n)-1n));
let seed=47n;
for(let i=0;i<64;i++){
  seed=BigInt.asUintN(64,6364136223846793005n*seed+1442695040888963407n);
  values.add(String(seed));
}
const failures=[];
for(const text of values){
  const {status,stdout,stderr}=execute([text]);
  const expected=BigInt(text).toString(2).replaceAll('0','').length;
  if(status!==0||stderr!==''||stdout.replace(/\r?\n$/,'')!==String(expected))
    failures.push({text,expected,status,stdout:stdout.slice(0,60)});
}
const self=execute(['--self-test']);
if(self.status!==0)failures.push({selfTest:self.status});
const invalid=[[],[''],['1','2'],['--self-test','x'],['-1'],['+3'],[' 0'],['7 '],['12.5'],
  ['3x'],['0xff'],['18446744073709551616'],['9'.repeat(100)]];
if(mode)for(const args of invalid){
  const {status,stdout,stderr}=execute(args);
  if(status!==2||stdout!==''||!stderr.trim())failures.push({args,status});
}
console.log({valid:values.size,invalid:mode?invalid.length:0,selfTest:self.status,failures:failures.length});
if(failures.length){console.error(failures.slice(0,5));process.exitCode=1;}

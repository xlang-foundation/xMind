// Review the generated source and binary before running this independent
// checker. Invoke from the benchmark root with the binary as argument.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

assert.equal(process.argv.length,3);
const exe=resolve(process.argv[2]);
const results={};
function check(group,args,expected){
  const p=spawnSync(exe,args,{encoding:'utf8',timeout:2500,maxBuffer:16384});
  if(p.error)throw p.error;
  const ok=group==='invalid'
    ?p.status===2&&p.stdout===''&&p.stderr.trim().length>0
    :p.status===0&&p.stderr===''&&(group==='self'||p.stdout.trim()===String(expected));
  const row=results[group]??={passed:0,failed:0};
  if(ok)row.passed++;
  else{
    row.failed++;
    console.error(group,args.map(s=>s.slice(0,40)),{expected,status:p.status,signal:p.signal});
    process.exitCode=1;
  }
}
function decimal(group,s){
  const n=BigInt(s);
  check(group,[s],n===0n?0:Number((n-1n)%9n)+1);
}
check('self',['--self-test']);
for(const s of ['0','00','000023','9875','10','999999999','2147483647','4294967295','18446744073709551615'])decimal('valid',s);
for(let i=1;i<=64;i++)decimal('valid',String(i**4+31*i));
for(const s of ['9'.repeat(1000),'0'.repeat(1024),'1234567890'.repeat(200)+'17','18446744073709551616'])decimal('long',s);
for(const args of [[],['1','2'],['--self-test','2']])check('invalid',args);
for(const s of ['',' ',' 1','2 ','-1','+2','0.1','1e2','abc','2a','123\n','1\t2','0x10','１２','--help'])check('invalid',[s]);
console.log(JSON.stringify(results));

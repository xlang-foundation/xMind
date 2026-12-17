// Supply a reviewed local executable. Does not change the workspace.
import {spawnSync} from 'node:child_process';
import {strict as assert} from 'node:assert';
const inputs=new Set(['','A','AB','AAAA','AAABBCA','ABCABC','Z'.repeat(10),'A'.repeat(255)+'Z'.repeat(1000),'ABCDEFGHIJKLMNOPQRSTUVWXYZ','AAABBBBAAAAA','ZZZYYYZZZ']);
let seed=108;
for(let i=1;i<=50;i++){
 let s='';
 for(let j=0;j<i;j++){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 s+=String.fromCharCode(65+(seed%26)).repeat((seed>>>12)%27+1)
 }
 inputs.add(s)
}
let passes=0;
for(const input of inputs){
 const expected=Array.from(input.matchAll(/([A-Z])\1*/g),m=>m[0].length+m[1]).join('')+'\n';
 const p=spawnSync(process.argv[2],[input],{timeout:2500,encoding:'utf8'});
 assert.ifError(p.error);
 assert.equal(p.status,0);
 assert.equal(p.stdout,expected);
 passes++;
}
console.log('valid cases passed',passes);
// The second user turn adds error handling. Keep the first turn grade separate.
if(process.argv[3]==='--invalid'){
 const invalid=[[],['A','B'],['',''],['a'],['AZa'],['0'],['A9Z'],['A Z'],['A\tB'],
                ['Z\n'],['--help'],['@'],['['],['Ü'],['中文'],['A'.repeat(1024)+'!']];
 let failures=0;
 for(const args of invalid){
  const p=spawnSync(process.argv[2],args,{timeout:2500,encoding:'utf8'});
  assert.ifError(p.error);
  if(p.status!==1||p.stdout!==''||!p.stderr.trim()){
   console.error('Unexpected result for',JSON.stringify(args).slice(0,70),'exit',p.status);
   failures++;
  }
 }
 console.log('invalid cases passed',invalid.length-failures,'of',invalid.length);
 assert.equal(failures,0);
}

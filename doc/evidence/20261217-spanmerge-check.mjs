// Independent black-box checks. Run only against a reviewed executable.
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

// Sweep endpoint events. Open before closing at the same coordinate.
function expected(ranges){
  const events=ranges.flatMap(([a,b])=>[[a,1],[b,-1]]);
  events.sort(([x,i],[y,j])=>x-y||j-i);
  const output=[];
  let depth=0,start;
  for(const [x,delta] of events){
    if(!depth)start=x;
    depth+=delta;
    if(!depth)output.push(start+':'+x);
  }
  return output.join(' ')+'\n';
}
const valid=[[],[[8,10],[1,3],[3,6]],[[0,0]],[[-6,-2],[-3,1],[1,1]],
  [[3,3],[2,2],[1,1]],[[2,8],[1,10],[1,10],[5,6]],
  [[-2147483648,-2147483648],[2147483647,2147483647]],
  [[0,4],[8,9],[3,8],[4,4]],[[1,2],[3,4]],[[5,9],[1,7],[9,11]]];
assert.equal(expected(valid[1]),'1:6 8:10\n');
assert.equal(expected(valid[4]),'1:1 2:2 3:3\n');
let seed=128;
const random=n=>(seed=(Math.imul(1664525,seed)+1013904223)>>>0)%n;
for(let i=0;i<50;i++){
  valid.push(Array.from({length:1+random(30)},()=>{
    const left=random(201)-100;
    return [left,left+random(13)];
  }));
}
const invalid=[[''],[':'],['1'],[':3'],['3:'],['a:3'],['3:b'],['1:2x'],['1:2:3'],
  ['2:1'],['-1:-2'],['--1:2'],['1.0:2'],['1,2'],['1:2','x'],['3:1','0:1']];
if(process.argv.length!==3)throw Error('Provide one executable path');
const binary=resolve(process.argv[2]);
function grade(name,items,check){
  let failed=0;
  for(const args of items){
    const proc=spawnSync(binary,args,{encoding:'utf8',timeout:2000,maxBuffer:65536});
    if(proc.error||!check(proc,args)){
      failed++;
      if(failed<=4)console.error(name,JSON.stringify(args),proc.error?.code??proc.status);
    }
  }
  console.log(name,items.length-failed,'of',items.length,'passed');
  if(failed)process.exitCode=1;
}
grade('valid',valid.map(group=>group.map(range=>range.join(':'))),
  (proc,args)=>proc.status===0&&proc.stdout===expected(args.map(x=>x.split(':').map(Number))));
grade('invalid',invalid,proc=>proc.status===1&&!!proc.stderr.trim());

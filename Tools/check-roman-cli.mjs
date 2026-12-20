// Run in the reviewed benchmark workspace after a forced build.
// This oracle composes digits by place, independently of the greedy converter.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const digits=[
  ['', 'I','II','III','IV','V','VI','VII','VIII','IX'],
  ['', 'X','XX','XXX','XL','L','LX','LXX','LXXX','XC'],
  ['', 'C','CC','CCC','CD','D','DC','DCC','DCCC','CM'],
  ['', 'M','MM','MMM']
];
for(let i=1;i<=3999;i++){
  const expected=digits[3][Math.floor(i/1000)]+digits[2][Math.floor(i/100)%10]+digits[1][Math.floor(i/10)%10]+digits[0][i%10];
  const r=spawnSync('./roman',[String(i)],{encoding:'utf8',timeout:3000});
  assert.equal(r.status,0,'exit for '+i);
  assert.equal(r.stdout,expected+'\n','conversion for '+i);
  assert.equal(r.stderr,'','unexpected error for '+i);
}
console.error('CLI PASS 3999 valid inputs');
for(const args of [[],['0'],['4000'],['-1'],['abc'],['12x'],['1','2'],['4294967297'],['+1'],[' 1'],['1 '],[''],['1.2']]){
  const r=spawnSync('./roman',args,{encoding:'utf8',timeout:3000});
  assert.equal(r.status,1,'rejection of '+JSON.stringify(args));
  assert.equal(r.stdout,'','unexpected output for '+JSON.stringify(args));
  assert.match(r.stderr,/^(Usage|Error): [^\r\n]+\n$/,'diagnostic for '+JSON.stringify(args));
  assert.ok(!r.stderr.includes('\\n'),'literal newline escape for '+JSON.stringify(args));
}
console.error('CLI PASS 13 invalid arguments');

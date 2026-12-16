// Independent CLI checks for an already reviewed benchmark executable.
// No build steps, shell expansion or project test helpers.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';

const [path,mode,...extra]=process.argv.slice(2);
assert.ok(path&&(!mode||mode==='--check-arity')&&!extra.length,
  'Usage: node Tools/check-rot13.mjs <executable> [--check-arity]');
const executable=resolve(path);
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const shifted='NOPQRSTUVWXYZABCDEFGHIJKLMnopqrstuvwxyzabcdefghijklm';
const reference=text=>text.replace(/[a-zA-Z]/g,c=>shifted[alphabet.indexOf(c)]);
let count=0;
function run(args){
  const result=spawnSync(executable,args,{encoding:'utf8',timeout:3000,maxBuffer:65536});
  assert.ifError(result.error);
  assert.equal(result.signal,null);
  count++;
  return result;
}
function check(text){
  const {status,stdout,stderr}=run([text]);
  assert.equal(status,0,JSON.stringify(text));
  assert.equal(stderr,'');
  const output=stdout.replace(/\r?\n$/,'');
  assert.equal(output,reference(text));
  return output;
}
const cases=['','  ','Hello, World!','aMzZnN','--help','-n','1234',
  'a\tb\nC!','漢字 café 😃','  Keep  spaces  ',alphabet,alphabet.repeat(80),
  ...Array.from({length:95},(_,i)=>String.fromCharCode(i+32))];
for(const text of cases)assert.equal(check(check(text)),text);
const self=run(['--self-test']);
assert.equal(self.status,0,self.stderr);
if(mode){
  for(const args of [[],['one','two'],['--self-test','x']]){
    const {status,stdout,stderr}=run(args);
    assert.equal(status,2);
    assert.equal(stdout,'');
    assert.match(stderr,/\busage\b/i);
  }
}
console.log({cases:cases.length,invocations:count,arity:!!mode});

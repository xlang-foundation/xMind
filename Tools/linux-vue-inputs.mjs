// Emit tracked workspace paths, known benchmark additions and the Git data
// needed for rev-parse and grep. Exclude config, hooks and all generated dist files.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
const digest=data=>createHash('sha256').update(data).digest('hex');
assert.equal(git('rev-parse','HEAD').trim(),'50aaa3c75d4caed0a73b85e870ed907a76f9ec44');
const list=git('ls-files','-z');
assert.equal(digest(list),'551709797cbbc617155437a01767ea655a34d232f18cfd6fd9d07dcf643269a3');
const additions=git('ls-files','--others','--exclude-standard','-z','--','packages','packages-private','scripts')
  .split('\0').filter(Boolean);
assert.deepEqual(additions,['packages/reactivity/__tests__/computedReattach.spec.ts','packages/reactivity/src/linkCleanup.ts']);
const inputs=[...list.split('\0').filter(Boolean),...additions];
assert.equal(digest(readFileSync('vitest.reactivity-gc.config.ts')),
  '446ad2a48ad3fd32b4f13423bee79daca55a75ba8e04f90e95a17de68b4fd93b');
inputs.push('vitest.reactivity-gc.config.ts');
const paths=new Set(['.']);
function add(path){
  if(paths.has(path))return;
  if(path.startsWith('/')||path.split('/').includes('..'))throw Error('Unexpected path');
  add(dirname(path));
  assert.ok(!lstatSync(path).isSymbolicLink());
  paths.add(path);
}
for(const f of inputs){
  assert.ok(lstatSync(f).isFile());
  add(f);
}
console.error('Vue source input',inputs.length,digest(inputs.map(f=>digest(readFileSync(f))+' '+f).join('\n')));
for(const f of ['HEAD','shallow','index'])add('.git/'+f);
for(const f of readdirSync('.git/objects/pack')){
  assert.match(f,/^pack-[a-f0-9]{40}\.(pack|idx|rev)$/);
  add('.git/objects/pack/'+f);
}
paths.delete('.');
process.stdout.write([...paths].join('\0')+'\0');

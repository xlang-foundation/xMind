// Run only after inspecting the generated module. Bind execution to the reviewed bytes.
// node Tools/check-cinema-search.mjs WORKSPACE EXPECTED_SHA256
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [workspace,expectedHash]=process.argv.slice(2);
const source=readFileSync(resolve(workspace,'cinema/名字 filter.mjs'));
assert.ok(/^[0-9a-f]{64}$/.test(expectedHash)&&createHash('sha256').update(source).digest('hex')===expectedHash);
const {matchesName}=await import('data:text/javascript;base64,'+source.toString('base64'));
const rows=JSON.parse(readFileSync(resolve(workspace,'cinema/stars.json'),'utf8'));
assert.equal(rows.length,1593);
const cases=[['Shu Qi','qI',true],['巩俐','巩',true],['梁朝伟','刘',false],['Shu Qi','',true],['Shu Qi',' qI ',true],['巩俐','  ',true],['张曼玉','\t曼\n',true],['Shu Qi','u q',true]];
let failures=0;
for(const [name,q,expected] of cases){
 if(matchesName(name,q)!==expected){failures++;console.log('Failure',JSON.stringify([name,q,expected]));}
}
console.log('Focused cases',cases.length,'failures',failures);
let misses=0;
for(const {name} of rows){
 const query=' '+name.toUpperCase()+' ';
 if(matchesName(name,query)!==true)misses++;
}
console.log('Padded names',rows.length,'failures',misses);
assert.equal(failures+misses,0);

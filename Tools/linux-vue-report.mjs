// Ignore timing, machine paths and completion order. Keep test multiplicity.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {relative} from 'node:path';
const [root,report]=process.argv.slice(2);
const result=JSON.parse(readFileSync(report,'utf8'));
assert.equal(result.success,true);
assert.equal(result.numFailedTests,0);
const cases=[];
for(const suite of result.testResults){
  const path=relative(root,suite.name);
  assert.ok(path.startsWith('packages/'));
  for(const test of suite.assertionResults){
    assert.ok(['passed','skipped'].includes(test.status));
    cases.push(JSON.stringify([path,test.fullName,test.status]));
  }
}
assert.equal(cases.length,result.numTotalTests);
assert.equal(result.testResults.length,186);
assert.equal(result.numPassedTests,4192);
assert.equal(result.numPendingTests,6);
const hash=createHash('sha256').update(cases.sort().join('\n')).digest('hex');
console.log('VUE INVENTORY '+result.numPassedTests+' passed '+result.numPendingTests+' skipped '+hash);

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {viewSuites, testSummary, suitePassed, expectedTests} from './view-contract-inventory.mjs';

test('all reviewed test files have a job and renamed inputs require review', () => {
  const tracked=execFileSync('git',['ls-files','--','extensions/vscode','views/browser'],
    {encoding:'utf8',cwd:new URL('../',import.meta.url)}).trim().split(/\r?\n/);
  const suites=viewSuites(tracked);
  assert.equal(suites.extension.length,25);
  assert.equal(suites.browser.length,9);
  assert.deepEqual(tracked.filter(p=>p.endsWith('.test.cjs')&&!suites.browser.includes(p)),
    ['views/browser/tests/planning-routes.test.cjs','views/browser/tests/server.test.cjs']);
  assert.throws(()=>viewSuites(tracked.slice(1)),/inventory/);
  assert.throws(()=>viewSuites([...tracked.slice(0,-1),'views/browser/replacement.js']),/inventory/);
});

test('only one complete TAP summary with the reviewed totals passes', () => {
  for(const [name,n] of Object.entries(expectedTests)){
    const tap=['TAP version 13','# tests '+n,'# pass '+n,'# fail 0','# cancelled 0','# skipped 0','# todo 0'].join('\r\n');
    assert.ok(suitePassed(name,testSummary(tap,0)));
    assert.ok(!suitePassed(name,testSummary(tap,1)));
    for(const changed of [tap.replaceAll(String(n),String(n-1)),tap.replaceAll(String(n),String(n+1)),tap+'\n# tests '+n,
      tap.replace('# todo 0',''),tap.replace('# skipped 0','# skipped 1'),tap.replace('# cancelled 0','# cancelled 1')])
      assert.ok(!suitePassed(name,testSummary(changed,0)));
  }
});

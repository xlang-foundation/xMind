// Reviewed against the staged source and generated UI. Keep native HTTP
// cases in the separate embedded xlang3 job.
export const expectedTests = {extension: 732, browser: 257};
const inputs = [
  'extensions/vscode/.vscodeignore',
  'extensions/vscode/LICENSE',
  'extensions/vscode/README.md',
  'extensions/vscode/backend-auth.js',
  'extensions/vscode/browser-view.js',
  'extensions/vscode/client.js',
  'extensions/vscode/edit-review.js',
  'extensions/vscode/editor-selection.js',
  'extensions/vscode/extension.js',
  'extensions/vscode/git-changes-tree.js',
  'extensions/vscode/language-server-editor.js',
  'extensions/vscode/media/chat.css',
  'extensions/vscode/media/chat.js',
  'extensions/vscode/media/xmind.svg',
  'extensions/vscode/native-runtime.js',
  'extensions/vscode/package-lock.json',
  'extensions/vscode/package.json',
  'extensions/vscode/patch-review.js',
  'extensions/vscode/scripts/package-external.mjs',
  'extensions/vscode/scripts/package-native-runtime.mjs',
  'extensions/vscode/scripts/pip-bootstrap.mjs',
  'extensions/vscode/scripts/review-asset.cjs',
  'extensions/vscode/terminal.js',
  'extensions/vscode/tests/agent-selection.test.js',
  'extensions/vscode/tests/backend-auth.test.js',
  'extensions/vscode/tests/backend-smoke.js',
  'extensions/vscode/tests/browser-view.test.js',
  'extensions/vscode/tests/client-context.test.js',
  'extensions/vscode/tests/client-mcp-authorization.test.js',
  'extensions/vscode/tests/client-mcp-resources.test.js',
  'extensions/vscode/tests/client-planning.test.js',
  'extensions/vscode/tests/client-timer-binding.test.js',
  'extensions/vscode/tests/client.test.js',
  'extensions/vscode/tests/editor-selection.test.js',
  'extensions/vscode/tests/extension-host.test.js',
  'extensions/vscode/tests/external-package.test.js',
  'extensions/vscode/tests/git-changes-tree.test.js',
  'extensions/vscode/tests/graph-tree-observer.test.js',
  'extensions/vscode/tests/language-server-editor.test.js',
  'extensions/vscode/tests/mcp-authorization-controller.test.js',
  'extensions/vscode/tests/native-runtime-package.test.js',
  'extensions/vscode/tests/native-runtime.test.js',
  'extensions/vscode/tests/plan-fixture.js',
  'extensions/vscode/tests/provider-profile-controller.test.js',
  'extensions/vscode/tests/renderer.test.js',
  'extensions/vscode/tests/session-model.test.js',
  'extensions/vscode/tests/session-permissions.test.js',
  'extensions/vscode/tests/terminal.test.js',
  'extensions/vscode/tests/vcs.test.js',
  'extensions/vscode/tests/workspace-backend.test.js',
  'extensions/vscode/webview.js',
  'extensions/vscode/workspace-backend.js',
  'views/browser/browser.css',
  'views/browser/browser.js',
  'views/browser/build.mjs',
  'views/browser/layout.css',
  'views/browser/layout.js',
  'views/browser/page.cjs',
  'views/browser/requirements-web.txt',
  'views/browser/routes.cjs',
  'views/browser/terminal.js',
  'views/browser/tests/classic-script.test.cjs',
  'views/browser/tests/connection.test.cjs',
  'views/browser/tests/controller.test.cjs',
  'views/browser/tests/launcher-build.test.cjs',
  'views/browser/tests/layout.test.cjs',
  'views/browser/tests/mcp-authorization-routes.test.cjs',
  'views/browser/tests/native-contract.mjs',
  'views/browser/tests/native-host.mjs',
  'views/browser/tests/planning-routes.test.cjs',
  'views/browser/tests/responsive-layout.test.cjs',
  'views/browser/tests/server.test.cjs',
  'views/browser/tests/stream-deadline.test.cjs',
  'views/browser/tests/terminal.test.cjs',
  'views/browser/xmind.png',
  'views/browser/xmind_web.py',
  'views/browser/xmind_web_routes.json',
];

export function viewSuites(tracked) {
  if (tracked.length !== inputs.length || tracked.some((p,i) => p !== inputs[i]))
    throw Error('View sources differ from the reviewed inventory. Check changed files and test counts.');
  const native = ['planning-routes.test.cjs','server.test.cjs'];
  return {
    extension: inputs.filter(p => p.endsWith('.test.js')).map(p => p.slice('extensions/vscode/'.length)),
    browser: inputs.filter(p => p.endsWith('.test.cjs') && !native.some(name => p === 'views/browser/tests/'+name))
  };
}

export function testSummary(log, exitCode) {
  const count = key => {
    const matches = [...log.matchAll(new RegExp('^# '+key+' (\\d+)\\r?$','gm'))];
    return matches.length === 1 ? Number(matches[0][1]) : null;
  };
  return {exitCode, tests:count('tests'), passed:count('pass'), failed:count('fail'),
    skipped:count('skipped'), cancelled:count('cancelled'), todo:count('todo')};
}

export function suitePassed(name, result) {
  return Object.hasOwn(expectedTests,name) && result.exitCode === 0 &&
    result.tests === expectedTests[name] && result.passed === result.tests &&
    result.failed === 0 && result.skipped === 0 && result.cancelled === 0 && result.todo === 0;
}

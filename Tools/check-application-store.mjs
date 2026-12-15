// Read-only integration check for a completed CLI turn with one successful
// operation. The host database must be a fresh path in a private directory.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {closeSync, openSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {applicationStore} from './application-store-v1.mjs';

const [program, api, workspace, session_id, request_id, ajv, file, phase] = process.argv.slice(2);
const Ajv = createRequire(import.meta.url)(ajv);
const schema = JSON.parse(readFileSync(new URL('../doc/watch-v1.schema.json', import.meta.url)));
const validate = new Ajv({strict: false}).compile(schema);
const connection = {program, port: Number(api), token: process.env.XMIND_AUTH_TOKEN};
const scope = {workspace, caller: 'test', backend: 'local', validate};
const open = () => {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA synchronous=FULL');
  return [db, applicationStore(db, scope)];
};
const count = db => db.prepare('SELECT count(*) AS n FROM host_events_v1 WHERE request_id=?').get(request_id).n;
if (phase) {
  const [db, store] = open();
  const expected = Number(phase);
  assert.equal(count(db), 0);
  await assert.rejects(store.resume({...connection, diagnostics:false}, request_id), /Diagnostics mode/);
  // Exit inside an uncommitted INSERT. No normal JS cleanup or database close.
  db.function('interrupt_write', () => process.exit(78));
  db.exec(`CREATE TEMP TRIGGER interrupt_write AFTER INSERT ON host_events_v1
    WHEN (SELECT count(*) FROM host_events_v1) = ${expected}
    BEGIN SELECT interrupt_write(); END;`);
  await store.resume(connection, request_id);
  assert.fail('Expected the host to exit inside the transaction');
} else {
  closeSync(openSync(file, 'wx', 0o600));
  const [db, store] = open();
  // Seed the pre-receipt state for an existing turn. No prompt is submitted.
  const input = {request_id, session_id, prompt: 'Replay fixture only'};
  db.exec('BEGIN');
  assert.throws(() => store.reserve(input), /autocommit/);
  db.exec('ROLLBACK');
  for (const invalid of [{token:'unexpected'}, {workspace_revision:0}, {prompt:' '}, {prompt:'界'.repeat(350000)}])
    assert.throws(() => store.reserve({...input, ...invalid}), /Invalid submission/);
  // Abort before discovery. The durable intent must precede even the first spawn.
  await assert.rejects(store.start({...connection, diagnostics:true, signal:AbortSignal.abort()}, input), {name:'AbortError'});
  assert.deepEqual(store.state(request_id).recover, {request_id, session_id});
  await assert.rejects(store.start(connection, input), /UNIQUE/);
  for (const change of [{caller:'other'}, {backend:'other'}, {workspace:workspace+'-other'}])
    assert.throws(() => applicationStore(db, {...scope, ...change}).state(request_id), /Unknown request/);
  const missing = randomUUID();
  store.reserve({...input, request_id:missing});
  const unknown = await store.resume(connection, missing);
  assert.equal(unknown.unconfirmed, true);
  assert.ok(store.state(missing).recover);
  db.close();

  for (const n of [1, 2]) {
    const child = spawnSync(process.execPath, [...process.argv.slice(1), String(n)],
      {timeout: 30000, stdio: ['ignore', 'ignore', 'inherit']});
    assert.equal(child.status, 78);
    const [check, saved] = open();
    assert.equal(count(check), n - 1);
    const snapshot = saved.state(request_id);
    if (n === 1) assert.deepEqual(snapshot.recover, {request_id, session_id});
    else assert.ok(snapshot.checkpoint.seq > 0);
    console.log('Interrupted write', n, 'durable events', count(check));
    check.close();
  }

  const [final, resumed] = open();
  const [other, concurrent] = open();
  const first = resumed.events(request_id);
  assert.equal(first.length, 1);
  let detached;
  await assert.rejects(resumed.resume({...connection, onCommit: async cursor => {
    detached = cursor;
    assert.deepEqual(concurrent.state(request_id).checkpoint, cursor);
    throw Error('Host window closed');
  }}, request_id), /Host window closed/);
  assert.ok(detached.seq > first[0].seq);
  assert.equal(concurrent.events(request_id).length, 2);
  await assert.rejects(resumed.resume({...connection, diagnostics:false}, request_id), /Diagnostics mode/);
  const [result, duplicate] = await Promise.all([
    resumed.resume(connection, request_id), concurrent.resume({...connection, diagnostics:true}, request_id)
  ]);
  assert.deepEqual(duplicate, result);
  other.close();
  assert.equal(result.terminal, 'run.completed');
  assert.equal(result.code, 0);
  const events = final.prepare('SELECT event FROM host_events_v1 WHERE request_id=? ORDER BY seq')
    .all(request_id).map(row => JSON.parse(row.event));
  assert.ok(events.every((e, i) => e.seq > (events[i-1]?.seq ?? 0) &&
    e.run_id === result.checkpoint.run_id && e.session_id === session_id && e.request_id === request_id));
  for (const kind of ['run.queued', 'operation.executing', 'operation.succeeded', 'run.completed'])
    assert.equal(events.filter(e => e.kind === kind).length, 1, kind);
  assert.equal(events.at(-1).seq, result.checkpoint.seq);
  assert.equal(final.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  final.close();
  const [reopened, cached] = open();
  assert.deepEqual(await cached.resume({}, request_id), result);
  const offline = [];
  for (;;) {
    const next = cached.events(request_id, {after: offline.at(-1)?.seq ?? 0, limit: 5});
    if (!next.length) break;
    assert.ok(next.length <= 5 && next[0].seq > (offline.at(-1)?.seq ?? 0));
    offline.push(...next);
  }
  assert.deepEqual(offline, events);
  for (const change of [{caller:'other'}, {backend:'other'}, {workspace:workspace+'-other'}])
    assert.throws(() => applicationStore(reopened, {...scope, ...change}).events(request_id), /Unknown request/);
  assert.equal(count(reopened), events.length);
  reopened.close();
  console.log('Verified', events.length, 'events through', result.checkpoint.seq, 'and offline terminal recovery');
}

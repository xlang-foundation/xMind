// External application example. The host owns this private database and its
// lifecycle. Never point it at the xMind runtime's database.
import {isAbsolute} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {followTurn, readQueuedTurn, readTurnOutcomes} from './application-client-v1.mjs';

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const terminalCodes = new Map([['run.completed', 0], ['run.failed', 1], ['run.cancelled', 130]]);
// Match the native watch projection even for old or inconsistent receipts.
const providerCodes = new Map([
  [400, ['context_length_exceeded']], [401, ['invalid_api_key']], [404, ['model_not_found']],
  [429, ['rate_limit_exceeded','concurrency_limit_exceeded','insufficient_quota']],
  [501, ['unsupported_capability']], [503, ['model_unavailable','service_unavailable']]
]);
function recordHttpFailure(request, {status, provider_error_code, retry_at_ms}) {
  if (!Number.isInteger(status) || status < 400 || status > 599) return;
  request.http_status = status;
  if (providerCodes.get(status)?.includes(provider_error_code))
    request.provider_error_code = provider_error_code;
  if ((status === 429 || status === 503) && Number.isSafeInteger(retry_at_ms) &&
      retry_at_ms >= 0 && retry_at_ms <= 253402300799999)
    request.retry_at_ms = retry_at_ms;
}

const actionErrors = new Set(['empty','output_limit','invalid_action','invalid_sequence','missing_field','missing_plan','invalid_block','invalid_edit']);

// db implements the synchronous DatabaseSync interface. Use autocommit so
// reserve cannot return before the intent is durable. The last event itself
// is the checkpoint, eliminating a second write and a crash window.
export function applicationStore(db, {backend, caller, workspace, validate, busyTimeoutMs}) {
  if (![backend, caller].every(validId) || !isAbsolute(workspace) || typeof validate !== 'function')
    throw Error('Invalid host scope');
  function autocommit() {
    if (db.isTransaction !== false) throw Error('Use a dedicated autocommit connection');
  }
  autocommit();
  // Other app windows can be committing a checkpoint when this connection
  // claims a retry. Wait inside SQLite, never by repeating a CLI submission.
  if (busyTimeoutMs === undefined) busyTimeoutMs = db.prepare('PRAGMA busy_timeout').get().timeout || 1000;
  if (!Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 0 || busyTimeoutMs > 2147483647)
    throw Error('Invalid host busy timeout');
  db.exec(`PRAGMA busy_timeout=${busyTimeoutMs}`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS host_requests_v1 (
      request_id TEXT PRIMARY KEY NOT NULL, backend TEXT NOT NULL,
      caller TEXT NOT NULL, workspace TEXT NOT NULL, envelope TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS host_events_v1 (
      request_id TEXT NOT NULL REFERENCES host_requests_v1(request_id),
      seq INTEGER NOT NULL, event TEXT NOT NULL, PRIMARY KEY(request_id, seq)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS host_observation_v1 (
      request_id TEXT PRIMARY KEY NOT NULL REFERENCES host_requests_v1(request_id) ON DELETE CASCADE,
      diagnostics INTEGER NOT NULL CHECK(diagnostics IN (0,1))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS host_tool_receipts_v1 (
      request_id TEXT PRIMARY KEY NOT NULL REFERENCES host_requests_v1(request_id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS host_provider_rejection_v1 (
      request_id TEXT PRIMARY KEY NOT NULL REFERENCES host_requests_v1(request_id) ON DELETE CASCADE,
      reason TEXT NOT NULL CHECK(reason IN ('provider_not_configured','provider_key_unavailable'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS host_busy_v1 (
      request_id TEXT PRIMARY KEY NOT NULL REFERENCES host_requests_v1(request_id) ON DELETE CASCADE
    ) STRICT;
  `);
  const insert = db.prepare('INSERT INTO host_requests_v1 VALUES (?, ?, ?, ?, ?)');
  const remember = db.prepare('INSERT INTO host_observation_v1 VALUES (?, ?)');
  const enableReceipts = db.prepare('INSERT INTO host_tool_receipts_v1 VALUES (?)');
  const receipts = db.prepare('SELECT 1 FROM host_tool_receipts_v1 WHERE request_id=?');
  const observation = db.prepare('SELECT diagnostics FROM host_observation_v1 WHERE request_id=?');
  const request = db.prepare(`SELECT envelope FROM host_requests_v1
    WHERE request_id=? AND backend=? AND caller=? AND workspace=?`);
  const latest = db.prepare('SELECT seq,event FROM host_events_v1 WHERE request_id=? ORDER BY seq DESC LIMIT 1');
  const page = db.prepare(`SELECT seq,event FROM host_events_v1
    WHERE request_id=? AND seq>? AND seq<=? ORDER BY seq LIMIT ?`);
  const append = db.prepare('INSERT INTO host_events_v1 VALUES (?, ?, ?)');
  const previous = db.prepare('SELECT event FROM host_events_v1 WHERE request_id=? AND seq=?');
  // SQLite can reuse the last deleted rowid. Assign a fresh receipt so a
  // delayed window cannot claim a later rejection of the same request.
  // Keep lastInsertRowid exactly representable for DatabaseSync.run().
  const markBusy = db.prepare(`INSERT INTO host_busy_v1(rowid, request_id)
    SELECT (random() & 0x1fffffffffffff), ?
    WHERE NOT EXISTS (SELECT 1 FROM host_events_v1 WHERE request_id=?)`);
  const busy = db.prepare('SELECT rowid AS receipt FROM host_busy_v1 WHERE request_id=?');
  const claim = db.prepare(`DELETE FROM host_busy_v1 WHERE request_id=? AND rowid=?
    AND NOT EXISTS (SELECT 1 FROM host_events_v1 WHERE request_id=?)`);

  const markProvider = db.prepare(`INSERT INTO host_provider_rejection_v1(rowid, request_id, reason)
    SELECT (random() & 0x1fffffffffffff), ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM host_events_v1 WHERE request_id=?)`);
  const provider = db.prepare('SELECT rowid AS receipt, reason FROM host_provider_rejection_v1 WHERE request_id=?');
  const claimProvider = db.prepare(`DELETE FROM host_provider_rejection_v1 WHERE request_id=? AND rowid=?
    AND NOT EXISTS (SELECT 1 FROM host_events_v1 WHERE request_id=?)`);

  function reserve(input, options) {
    const envelope = JSON.stringify(input);
    const saved = JSON.parse(envelope);
    if (Buffer.byteLength(envelope) > 1046528 || !validId(saved?.request_id) ||
        Object.keys(saved).some(key => !['request_id', 'session_id', 'workspace_revision', 'prompt'].includes(key)) ||
        (saved.workspace_revision !== undefined &&
          (!Number.isSafeInteger(saved.workspace_revision) || saved.workspace_revision < 1)) ||
        (saved.session_id !== undefined && !validId(saved.session_id)) ||
        typeof saved.prompt !== 'string' || !saved.prompt.trim())
      throw Error('Invalid submission');
    return persist(saved, envelope, options);
  }

  function persist(saved, envelope, {diagnostics = false, toolReceipts = false} = {}) {
    if (typeof toolReceipts !== 'boolean') throw Error('Invalid tool receipt mode');
    if (typeof diagnostics !== 'boolean') throw Error('Invalid diagnostics mode');
    autocommit();
    // The mode determines which events can be recovered after a checkpoint.
    // Keep it atomic with the intent and out of the native exec envelope.
    db.exec('BEGIN IMMEDIATE');
    try {
      insert.run(saved.request_id, backend, caller, workspace, envelope);
      remember.run(saved.request_id, Number(diagnostics));
      if (toolReceipts) enableReceipts.run(saved.request_id);
      db.exec('COMMIT');
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
    return saved;
  }

  function state(id) {
    autocommit();
    const row = request.get(id, backend, caller, workspace);
    if (!row) throw Error('Unknown request in this host scope');
    const input = JSON.parse(row.envelope);
    if (input.request_id !== id) throw Error('Invalid saved identity');
    const attached = Object.hasOwn(input, 'run_id');
    if (attached && (!validId(input.run_id) || !validId(input.session_id) ||
        Object.keys(input).length !== 3)) throw Error('Invalid saved watch identity');
    const last = latest.get(id);
    if (!last) {
      // A foreign submission has no exec key to recover. Even before the
      // first event, reconnect only to the exact run selected by the caller.
      if (attached) return {checkpoint: {...input, seq: 0}};
      const rejection = provider.get(id);
      if (rejection) return {code:1, providerError:rejection.reason, admitted:false};
      if (busy.get(id)) return {code:8, busy:true, admitted:false};
      return {recover: {request_id: id, session_id: input.session_id}};
    }
    const event = JSON.parse(last.event);
    if (validate(event) !== true || event.request_id !== id || event.seq !== last.seq ||
        (attached && event.run_id !== input.run_id) ||
        (input.session_id !== undefined && event.session_id !== input.session_id))
      throw Error('Invalid stored event');
    const {request_id, run_id, session_id, seq, kind} = event;
    const checkpoint = {request_id, run_id, session_id, seq};
    return terminalCodes.has(kind) ? {checkpoint, terminal: kind, code: terminalCodes.get(kind)} : {checkpoint};
  }

  // Read only committed records in this host scope. A UI can catch up after
  // losing a notification without a CLI connection or a second submission.
  function events(id, {after = 0, limit = 32} = {}) {
    if (!Number.isSafeInteger(after) || after < 0 ||
        !Number.isInteger(limit) || limit < 1 || limit > 100)
      throw Error('Invalid event page');
    const {checkpoint} = state(id);
    if (!checkpoint) return [];
    return readPage(id, after, limit, checkpoint);
  }

  function readPage(id, after, limit, checkpoint) {
    return page.all(id, after, checkpoint.seq, limit).map(row => {
      const event = JSON.parse(row.event);
      if (validate(event) !== true || event.request_id !== id || event.seq !== row.seq ||
          event.run_id !== checkpoint.run_id || event.session_id !== checkpoint.session_id ||
          (terminalCodes.has(event.kind) && row.seq !== checkpoint.seq))
        throw Error('Invalid stored event');
      return event;
    });
  }

  const sum = values => {
    const known = values.filter(v => v != null);
    if (!known.length) return null;
    const n = known.reduce((a,b) => a+b, 0);
    if (!Number.isSafeInteger(n)) throw Error('Usage exceeds safe integer range');
    return n;
  };

  // Bound every page to the same committed cursor, even if another window
  // is still watching the run. No additional writes or backend calls.
  function usage(id) {
    return readUsage(id, state(id));
  }

  function readUsage(id, {checkpoint, terminal}) {
    if (!savedDiagnostics(id)) throw Error('Usage requires diagnostics');
    const requests = [];
    let after = 0, current, finished, finishedAttempt, failure_reason, cancellation_reason;
    while (checkpoint && after < checkpoint.seq) {
      const rows = readPage(id, after, 100, checkpoint);
      if (!rows.length) throw Error('Missing saved events');
      for (const {kind, payload, seq} of rows) {
        after = seq;
        // A tool loop can fail the turn after a successful model call.
        // Keep only the schema-validated terminal code at turn scope.
        if (kind === 'run.failed' && terminal === kind && seq === checkpoint.seq &&
            typeof payload.reason === 'string') failure_reason = payload.reason;
        if (kind === 'run.cancelled' && terminal === kind && seq === checkpoint.seq &&
            payload.reason === 'permission_denied') cancellation_reason = payload.reason;
        // A retry marker immediately follows its rejected attempt, possibly
        // on another page. Never apply a late marker to an unrelated call.
        const previous = finished, previousAttempt = finishedAttempt;
        finished = finishedAttempt = undefined;
        // Rejected responses have no assistant receipt. Only an adjacent,
        // identified rejection may fill a missing first-token measurement.
        if (previous && previous.first_token_ms == null && previous.attempt_id &&
            (kind === 'agent.incomplete_action_retry' ||
              (kind === 'run.failed' && payload.reason === 'provider_incomplete_action')) &&
            payload.rejected_attempt === previous.attempt_id &&
            Number.isSafeInteger(payload.first_token_ms) && payload.first_token_ms >= 0 &&
            payload.first_token_ms <= previous.elapsed_ms)
          previous.first_token_ms = payload.first_token_ms;
        if (kind === 'budget.model_call.started') {
          if (current) throw Error('Overlapping model calls');
          current = {seq, attempt_id: payload.attempt_id, status: 'running'};
          if (payload.at_ms !== undefined) current.started_ms = payload.at_ms;
          requests.push(current);
        } else if (kind === 'agent.provider_traffic') {
          // A sampled body read can be a keepalive. It never advances output,
          // proves a live connection on replay, or starts another request.
          if (current?.attempt_id && current.attempt_id === payload.attempt_id &&
              Number.isSafeInteger(current.started_ms) && Number.isSafeInteger(payload.at_ms) &&
              payload.at_ms >= current.started_ms && payload.at_ms > (current.last_provider_data_ms ?? 0)) {
            current.last_provider_data_ms = payload.at_ms;
            if (payload.sse_comment === true) current.last_provider_comment_ms = payload.at_ms;
          }
        } else if (kind === 'agent.model_call_limits') {
          if (current?.attempt_id && current.attempt_id === payload.attempt_id && !current.limits &&
              payload.deadline_ms <= payload.remaining_ms && payload.remaining_ms <= payload.run_ms) {
            const {deadline_ms, idle_ms, remaining_ms, run_ms} = payload;
            const {first_output_ms} = payload;
            if ([deadline_ms, idle_ms].every(ms => Number.isSafeInteger(ms) && ms > 0 && ms <= 600000) &&
                [remaining_ms, run_ms].every(ms => Number.isSafeInteger(ms) && ms > 0 && ms <= 1800000) &&
                (first_output_ms === undefined || (Number.isSafeInteger(first_output_ms) && first_output_ms > 0 && first_output_ms <= deadline_ms))) {
              current.limits = {deadline_ms, idle_ms, remaining_ms, run_ms};
              if (first_output_ms !== undefined) current.limits.first_output_ms = first_output_ms;
            }
          }
        } else if (kind === 'budget.model_call.finished' || kind === 'budget.model_call.interrupted') {
          if (current && payload.attempt_id && current.attempt_id && current.attempt_id !== payload.attempt_id)
            throw Error('Mismatched model call');
          if (current) {
            current.status = kind === 'budget.model_call.interrupted' ? 'interrupted' : 'finished';
            if (current.status === 'finished') {
              finished = current;
              finishedAttempt = payload.attempt_id;
              if (current.attempt_id && payload.attempt_id === current.attempt_id) {
                if (Number.isSafeInteger(payload.elapsed_ms) && payload.elapsed_ms >= 0) {
                  current.elapsed_ms = payload.elapsed_ms;
                  if (Number.isSafeInteger(payload.first_token_ms) && payload.first_token_ms >= 0 &&
                      payload.first_token_ms <= payload.elapsed_ms) current.first_token_ms = payload.first_token_ms;
                } else if (Number.isSafeInteger(current.started_ms) && Number.isSafeInteger(payload.at_ms) &&
                           payload.at_ms >= current.started_ms) current.elapsed_ms = payload.at_ms - current.started_ms;
              }
            }
          }
          current = undefined;
        } else if (previous && kind === 'run.cancelled') {
          // Closing the local budget on Stop does not confirm a provider reply.
          previous.status = 'unconfirmed';
        } else if (previous && kind === 'agent.read_answer_retry' && previousAttempt &&
                   previous.attempt_id === previousAttempt && payload.rejected_attempt === previousAttempt) {
          // The public watch marker requires a response-body timeout without
          // output. Preserve the measured attempt clock and unknown usage.
          previous.status = 'retried';
          previous.retry_reason = 'read_answer_timeout';
          previous.failure = 'provider_timeout';
          previous.timeout_kind = payload.timeout_kind;
          previous.received_output = false;
        } else if (previous && (kind === 'agent.command_evidence_required' ||
                   (kind === 'agent.incomplete_action_retry' && previous.attempt_id &&
                    payload.rejected_attempt === previous.attempt_id))) {
          previous.status = 'retried';
          previous.retry_reason = kind === 'agent.command_evidence_required' ? 'command_evidence' : 'incomplete_action';
          if (previous.retry_reason === 'incomplete_action' &&
              actionErrors.has(payload.action_error)) {
            previous.action_error = payload.action_error;
            if (payload.retry_format === 'stream' || (['empty','missing_plan'].includes(payload.action_error) && payload.retry_format === 'json'))
              previous.retry_format = payload.retry_format;
          }
        } else if (previous && kind === 'run.failed' &&
                   ['provider_timeout','provider_http_error','provider_protocol_error','provider_incomplete_action'].includes(payload.reason)) {
          previous.status = 'failed';
          previous.failure = payload.reason;
          if (payload.reason === 'provider_http_error') recordHttpFailure(previous, payload);
          // Only the watch schema's enumerated stream code belongs here.
          // Stream failure can follow successful HTTP response headers.
          if (payload.reason === 'provider_protocol_error' && typeof payload.protocol_error_code === 'string')
            previous.protocol_error_code = payload.protocol_error_code;
          if (payload.reason === 'provider_incomplete_action' && actionErrors.has(payload.action_error) &&
              (!Object.hasOwn(payload, 'rejected_attempt') || payload.rejected_attempt === previous.attempt_id)) {
            previous.action_error = payload.action_error;
            if (payload.action_error === 'empty' && ['empty','missing','null','whitespace'].includes(payload.content_state))
              previous.content_state = payload.content_state;
          }
          if (payload.reason === 'provider_timeout') {
            // Keep the final request's observed phase separate from its
            // configured limits. Only the finish event sets model duration.
            for (const key of ['phase','response_format','timeout_kind','idle_ms','deadline_ms','received_output'])
              if (Object.hasOwn(payload, key)) previous[key] = payload[key];
            if (payload.received_output === true && previous.first_token_ms == null &&
                Number.isSafeInteger(payload.first_token_ms) && payload.first_token_ms >= 0 &&
                Number.isSafeInteger(payload.elapsed_ms) && payload.first_token_ms <= payload.elapsed_ms &&
                (previous.elapsed_ms == null || payload.first_token_ms <= previous.elapsed_ms))
              previous.first_token_ms = payload.first_token_ms;
          }
        } else if (kind === 'model.usage' || kind === 'conversation.assistant') {
          const u = kind === 'model.usage' ? payload : payload.usage;
          if (!u || !Object.keys(u).length) continue;
          // The final assistant message can mirror a finished request. It
          // cannot update any later attempt or count as another request.
          if (!current && kind === 'conversation.assistant') continue;
          if (!current) throw Error('Unattributed model usage');
          if (u.input_tokens_scope === 'uncached') current.split = true;
          const fields = {
            input: u.prompt_tokens ?? u.input_tokens ?? u.promptTokenCount,
            output: u.completion_tokens ?? u.output_tokens ?? u.candidatesTokenCount,
            cache: u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens ?? u.cached_tokens ?? u.cache_read_input_tokens ?? u.cachedContentTokenCount,
            cache_write: u.cache_creation_input_tokens,
            total: u.total_tokens ?? u.totalTokenCount
          };
          for (const [key, value] of Object.entries(fields))
            if (value !== undefined) current[key] = value;
        }
      }
    }
    for (const r of requests) {
      if (r.split) {
        delete r.split;
        r.uncached = r.input;
        const parts = [r.uncached, r.cache, r.cache_write];
        r.input = sum(parts);
        if (parts.includes(undefined)) r.input_partial = true;
      }
      if (r.total === undefined && r.input != null && r.output != null) {
        r.total = sum([r.input, r.output]);
        if (r.input_partial) r.total_partial = true;
      }
    }
    if (terminal && current) current.status = 'unconfirmed';
    const model_ms = sum(requests.map(r => r.elapsed_ms));
    return {seq: checkpoint?.seq ?? 0, terminal, requests, totals: tokenTotals(requests), model_ms,
      ...(failure_reason ? {failure_reason} : {}),
      ...(cancellation_reason ? {cancellation_reason} : {}),
      model_ms_partial: requests.some(r => r.elapsed_ms == null),
      recorded_retries: requests.filter(r => r.status === 'retried').length};
  }

  function tokenTotals(requests) {
    const totals = {};
    for (const key of ['input', 'output', 'cache', 'total']) {
      totals[key] = sum(requests.map(r => r[key]));
      if (requests.some(r => r[key] == null || r[key + '_partial'])) totals[key + '_partial'] = true;
    }
    return totals;
  }

  // Scope is the host's explicit selection. Each turn is pinned to its
  // committed cursor, even if a second window is still receiving events.
  function sessionUsage(session_id, ids) {
    if (!validId(session_id) || !Array.isArray(ids) || !ids.every(validId))
      throw Error('Invalid session selection');
    const runs = new Set();
    const turns = [...new Set(ids)].map(request_id => {
      const saved = state(request_id);
      const cursor = saved.checkpoint;
      if (!cursor?.seq) throw Error('No recorded events for request');
      if (cursor.session_id !== session_id) throw Error('Request belongs to another session');
      if (runs.has(cursor.run_id)) throw Error('Duplicate run under different request IDs');
      runs.add(cursor.run_id);
      return {request_id, run_id: cursor.run_id, ...readUsage(request_id, saved)};
    });
    const requests = turns.flatMap(t => t.requests);
    const paired = requests.filter(r => !r.input_partial && r.input != null &&
      r.cache != null && r.cache <= r.input);
    const denominator = sum(paired.map(r => r.input));
    return {
      session_id, turns, request_count: requests.length,
      failed_turns: turns.filter(t => t.terminal === 'run.failed').length,
      cancelled_turns: turns.filter(t => t.terminal === 'run.cancelled').length,
      recorded_retries: requests.filter(r => r.status === 'retried').length,
      totals: tokenTotals(requests),
      model_ms: sum(requests.map(r => r.elapsed_ms)),
      model_ms_partial: requests.some(r => r.elapsed_ms == null),
      cache_rate: denominator ? sum(paired.map(r => r.cache)) / denominator : null,
      cache_rate_requests: paired.length
    };
  }

  // Return display-only text from one failed attempt. Do not fold the
  // preview into completed answers, request inputs, or executable actions.
  function unfinishedReply(id) {
    const {checkpoint, terminal} = state(id);
    if (terminal !== 'run.failed' || !savedDiagnostics(id)) return;
    let after = 0, current;
    while (after < checkpoint.seq) {
      const rows = readPage(id, after, 100, checkpoint);
      if (!rows.length) throw Error('Missing saved events');
      for (const {kind, payload, seq} of rows) {
        after = seq;
        if (kind === 'budget.model_call.started') {
          current = /^[a-f0-9]{32}$/.test(payload.attempt_id ?? '')
            ? {attempt_id:payload.attempt_id, text:'', truncated:false} : undefined;
          continue;
        }
        if (!current) continue;
        if (kind === 'run.failed') {
          const restart = current.interrupted && payload.reason === 'server_restart';
          const broken = current.finished && (payload.reason === 'provider_timeout' ||
            (payload.reason === 'provider_protocol_error' && ['chat_stream_error','chat_quota_exhausted','chat_concurrency_limit',
              'chat_authentication','chat_model_unavailable','chat_context_limit'].includes(payload.protocol_error_code)));
          if ((!restart && !broken) || !current.text.trim()) return;
          const {attempt_id, truncated} = current;
          const text = truncated ? current.text.replace(/[\uD800-\uDBFF]$/, '') : current.text;
          return {attempt_id, reason:payload.reason, text, truncated};
        }
        if (current.interrupted || current.finished) {
          current = undefined;
        } else if (kind === 'budget.model_call.interrupted' || kind === 'budget.model_call.finished') {
          if (payload.attempt_id !== current.attempt_id) current = undefined;
          else if (kind === 'budget.model_call.finished') current.finished = true;
          else if (payload.reason === 'server_restart' && payload.was_started === true) current.interrupted = true;
          else current = undefined;
        } else if (kind === 'model.text' && !payload.pending && typeof payload.text === 'string') {
          const remaining = 16384 - current.text.length;
          current.text += payload.text.slice(0, remaining);
          if (payload.text.length > remaining) current.truncated = true;
        } else if (!['model.usage','agent.model_call_limits','agent.provider_traffic','agent.work_plan','progress'].includes(kind)) {
          current = undefined;
        }
      }
    }
  }

  function commit(id, event) {
    autocommit();
    db.exec('BEGIN IMMEDIATE');
    try {
      const last = latest.get(id);
      if (last && last.seq >= event.seq) {
        const row = previous.get(id, event.seq);
        // Replayed observations may carry a different observation timestamp.
        if (!row || !isDeepStrictEqual({...JSON.parse(row.event), observed_ms: event.observed_ms}, event))
          throw Error('Conflicting replay');
      } else {
        if (last) {
          const old = JSON.parse(last.event);
          if (old.run_id !== event.run_id || old.session_id !== event.session_id || terminalCodes.has(old.kind))
            throw Error('Unexpected event after saved checkpoint');
        }
        append.run(id, event.seq, JSON.stringify(event));
      }
      db.exec('COMMIT');
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  function savedDiagnostics(id, diagnostics) {
    // Older host databases have no mode and retain their caller's default.
    const stored = observation.get(id);
    if (stored) {
      const original = stored.diagnostics === 1;
      if (diagnostics !== undefined && diagnostics !== original)
        throw Error('Diagnostics mode differs from saved request');
      return original;
    }
    return diagnostics;
  }

  function savedToolReceipts(id, requested) {
    const enabled = !!receipts.get(id);
    if (requested !== undefined && requested !== enabled)
      throw Error('Tool receipt mode differs from saved request');
    return enabled;
  }

  function follow({program, port, token, signal, stopOnInput = true, diagnostics, toolReceipts, onCommit}, source, beforeExec) {
    const id = (source.input ?? source.recover ?? source.checkpoint).request_id;
    diagnostics = savedDiagnostics(id, diagnostics);
    return followTurn({program, port, token, signal, stopOnInput, diagnostics, toolReceipts: savedToolReceipts(id, toolReceipts), workspace, validate,
      ...source, beforeExec, commit: async (event, cursor) => {
        commit(id, event);
        // Each observer may notify independently. Never hold a write lock
        // while rendering, and let a failed observer detach after persistence.
        await onCommit?.(cursor);
      }});
  }

  function checkObserver({onCommit}) {
    if (onCommit !== undefined && typeof onCommit !== 'function') throw Error('Invalid commit observer');
  }

  async function submit(connection, input, beforeExec) {
    const result = await follow(connection, {input}, beforeExec);
    if (result.providerError) {
      autocommit();
      markProvider.run(input.request_id, result.providerError, input.request_id);
    } else if (result.busy) {
      autocommit();
      markBusy.run(input.request_id, input.request_id);
    }
    return result;
  }

  async function retryRejected(connection, id, lookup, consume, message) {
    checkObserver(connection);
    // Consume the confirmed rejection before dispatch. If this process dies
    // or the receipt is lost, only read-only reconciliation is available.
    autocommit();
    const row = request.get(id, backend, caller, workspace);
    if (!row) throw Error('Unknown request in this host scope');
    const input = JSON.parse(row.envelope);
    // A local mode mismatch cannot have dispatched anything.
    savedDiagnostics(id, connection.diagnostics);
    savedToolReceipts(id, connection.toolReceipts);
    const rejection = lookup.get(id);
    if (input.request_id !== id || Object.hasOwn(input, 'run_id') || !rejection)
      throw Error(message);
    return submit(connection, input, () => {
      autocommit();
      if (consume.run(id,rejection.receipt,id).changes !== 1)
        throw Error(message);
      return true;
    });
  }

  return {
    reserve, state, events, usage, sessionUsage, unfinishedReply,
    async outcomes({program, port, token, signal}, id) {
      const {checkpoint, terminal} = state(id);
      if (!terminal) throw Error('No terminal checkpoint for this request');
      return readTurnOutcomes({program, port, token, signal, workspace, checkpoint, terminal});
    },
    async followQueued(connection, identity) {
      checkObserver(connection);
      const options = {...connection, workspace};
      const item = await readQueuedTurn(options, identity);
      if (item.state !== 'claimed') return {item};
      const {run_id, session_id} = item;
      const target = {request_id: run_id, session_id, run_id};
      autocommit();
      const row = request.get(run_id, backend, caller, workspace);
      if (!row) persist(target, JSON.stringify(target), options);
      else if (!isDeepStrictEqual(JSON.parse(row.envelope), target))
        throw Error('Queue claim conflicts with saved request');
      const saved = state(run_id);
      return {item, result: saved.terminal ? saved : await follow(options, saved)};
    },
    async attach(connection, identity) {
      checkObserver(connection);
      const saved = JSON.parse(JSON.stringify(identity ?? {}));
      if (!validId(saved?.request_id) || !validId(saved.run_id) || !validId(saved.session_id) ||
          Object.keys(saved).length !== 3) throw Error('Expected only request, run and session IDs');
      persist(saved, JSON.stringify(saved), connection);
      return follow(connection, {checkpoint: {...saved, seq: 0}});
    },
    async start(connection, input) {
      checkObserver(connection);
      return submit(connection, reserve(input, connection));
    },
    retryBusy(connection, id) {
      return retryRejected(connection, id, busy, claim, 'No confirmed capacity rejection');
    },
    retryProvider(connection, id) {
      return retryRejected(connection, id, provider, claimProvider, 'No confirmed provider rejection');
    },
    async resume(connection, id) {
      checkObserver(connection);
      const saved = state(id);
      if (saved.terminal || saved.busy || saved.providerError) return saved;
      // No call path from resume to exec, even when admission is unknown.
      return follow(connection, saved);
    }
  };
}

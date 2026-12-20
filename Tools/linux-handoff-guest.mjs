// Deterministic model responses on Linux and macOS. Real CLI and native tools.
import assert from "node:assert/strict";
import { readTurnOutcomes } from "./application-client-v1.mjs";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:https";
import {
  copyFileSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  linkSync,
  existsSync,
} from "node:fs";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { execFile, spawnSync } from "node:child_process";

export async function handoff(root, local) {
  const program = local?.program ?? "/xmind", node = local?.node ?? "/node";
  const key = randomBytes(32).toString("hex"),
    auth = randomBytes(32).toString("hex");
  const source =
    "module.exports = (value, min, max) => Math.max(min, Math.min(max, value));\n";
  const test = `const test=require('node:test'), assert=require('node:assert/strict'), clamp=require('./clamp.cjs');
for(const [a,b] of [[-7,-2],[-2,-2],[0,0],[3,3],[9,3]]) test('clamp '+a,()=>assert.equal(clamp(a,-2,3),b));
`;
  const reversed = `const test=require('node:test'), assert=require('node:assert/strict'), clamp=require('./clamp.cjs');
test('reversed bounds',()=>assert.equal(clamp(0,3,-2),0));
`;
  const original = "Math.max(min, Math.min(max, value))";
  const replacement = "Math.max(Math.min(min, max), Math.min(Math.max(min, max), value))";
  const fixed = source.replace(original, replacement);
  const file = root + "/clamp.cjs";
  writeFileSync(root + "/reversed.test.cjs", reversed, { flag: "wx" });
  writeFileSync(root + "/clamp.test.cjs", test, { flag: "wx" });
  if (local) {
    local.files.set("clamp.test.cjs", [test]);
    local.files.set("reversed.test.cjs", [reversed]);
    local.files.set("clamp.cjs", [source, fixed]);
  } else {
    assert.equal(process.platform, "linux");
    mkdirSync("/usr/bin", { recursive: true });
    if (!existsSync("/usr/bin/node")) linkSync("/node", "/usr/bin/node");
    copyFileSync("/outage.crt", "/etc/ssl/certs/ca-certificates.crt");
  }
  let port,
    calls = 0,
    session,
    first,
    cursor,
    creation;
  let failure;
  const peer = createServer(
    local?.tls ?? { key: readFileSync("/outage.key"), cert: readFileSync("/outage.crt") },
    (req, res) => respond(req, res).catch(error => {
      failure ??= error;
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }),
  );
  async function respond(req, res) {
    assert.ok(req.headers.authorization === "Bearer " + key);
    if (req.method === "GET" && req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          object: "list",
          data: [{ id: "handoff-test", object: "model" }],
        }),
      );
      return;
    }
    assert.equal(req.url, "/v1/chat/completions");
    let text = "";
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    assert.equal(body.model, "handoff-test");
    assert.ok(body.stream);
    const step = ++calls;
    console.error("HANDOFF model", step);
    assert.ok(step <= 10);
    const previousResult = () => {
      const results = body.messages.filter(m => m.role === "tool");
      const result = results.find(m => m.tool_call_id === "handoff-" + (step - 1));
      assert.ok(result, "Missing preceding tool result");
      return result.content;
    };
    const observed = (needle) => assert.ok(previousResult().includes(needle), "Missing " + needle);
    const testsReported = (passed, failed) => {
      // The bounded stdout tail may omit the summary at the beginning.
      const {exit_code, reported_tests: counts} = JSON.parse(previousResult());
      assert.equal(exit_code, failed ? 1 : 0);
      assert.deepEqual([counts.passed, counts.failed, counts.total], [passed, failed, passed + failed]);
    };
    if (step === 6) {
      testsReported(0, 1);
      observed("reversed bounds");
      assert.equal(readFileSync(file, "utf8"), source);
    }
    if (step === 7) observed(original);
    if (step === 8) assert.equal(readFileSync(file, "utf8"), fixed);
    if (step === 9) testsReported(1, 0);
    if (step === 10) testsReported(6, 0);
    if (step === 2) assert.equal(readFileSync(file, "utf8"), source);
    if (step === 4) testsReported(5, 0);
    const call = (name, args) => ({
      tool_calls: [
        {
          index: 0,
          id: "handoff-" + step,
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        },
      ],
    });
    const tests = (...paths) => call("run_command", {
      executable: "node", arguments: ["--test", ...paths],
    });
    const delta = [
      call("create_file", { path: "clamp.cjs", content: source }),
      { content: "Created clamp.cjs." },
      tests("clamp.test.cjs"),
      { content: "Five tests passed." },
      tests("reversed.test.cjs"),
      call("read_file", { path: "clamp.cjs" }),
      call("edit_file", { path: "clamp.cjs", old_text: original, new_text: replacement }),
      tests("reversed.test.cjs"),
      tests("clamp.test.cjs", "reversed.test.cjs"),
      { content: "Reversed bounds failed before the fix. All six tests now pass." },
    ][step-1];
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "X-Request-ID": "fixture-" + step,
    });
    for (const event of [
      { choices: [{ index: 0, delta, finish_reason: null }] },
      {
        choices: [
          {
            index: 0,
            delta: {},
            finish_reason: delta.tool_calls ? "tool_calls" : "stop",
          },
        ],
      },
      {
        choices: [],
        usage: {
          prompt_tokens: 100 + step,
          completion_tokens: 10,
          total_tokens: 110 + step,
          prompt_tokens_details: { cached_tokens: 20 },
        },
      },
    ])
      res.write("data: " + JSON.stringify(event) + "\n\n");
    res.end("data: [DONE]\n\n");
  }
  peer.listen(0, "127.0.0.1");
  await once(peer, "listening");
  async function cli(args, input = "", expected = 0) {
    return new Promise((resolve, reject) => {
      const child = execFile(
        program,
        ["--port", port, ...args],
        {
          cwd: root,
          env: {
            ...process.env,
            XMIND_AUTH_TOKEN: auth,
            ...(args[0] === "save-profile" ? { TEST_KEY: key } : {}),
          },
          timeout: 16000,
        },
        (err, out, stderr) => {
          try {
            assert.ok(![key, auth].some((x) => (out + stderr).includes(x)));
            if ((err?.code ?? 0) !== expected)
              console.error(args[0], stderr.slice(0, 170));
            assert.equal(err?.code ?? 0, expected);
            resolve(
              !args.includes("--jsonl")
                ? [JSON.parse(out)]
                : out
                    .trim()
                    .split(/\r?\n/)
                    .map((line) => JSON.parse(line)),
            );
          } catch (e) {
            reject(e);
          }
        },
      );
      child.stdin.end(input);
    });
  }
  const scoped = ["--workspace", root];
  return {
    auth,
    base: "https://127.0.0.1:" + peer.address().port + "/v1",
    async configure(child) {
      let output = "";
      for await (const chunk of child.stdout.iterator({
        destroyOnReturn: false,
      })) {
        output += chunk;
        const match = output.match(
          /Server listening on http:\/\/127\.0\.0\.1:(\d+)/,
        );
        if (match) {
          port = match[1];
          child.stdout.resume();
          break;
        }
      }
      assert.ok(port);
      await cli([
        "save-profile",
        "handoff",
        "openai.compatible",
        "handoff-test",
        "0",
        "TEST_KEY",
        "--activate",
      ]);
      const [caps] = await cli([...scoped, "capabilities", "--json"]);
      assert.ok(caps.jsonl_commands.includes("exec"));
      const events = await cli(
        ["exec", ...scoped, "--stdin", "--jsonl", "--protocol", "1"],
        JSON.stringify({
          request_id: "clamp-create",
          prompt:
            "Create clamp.cjs exporting a function that clamps a number to a minimum and maximum. Leave the tests alone.",
        }),
        4,
      );
      const last = events.at(-1);
      session = last.session_id;
      first = last.run_id;
      cursor = last.seq;
      console.error("HANDOFF CLI", session, first, last.kind, cursor);
      assert.ok(session && first && cursor);
      assert.equal(last.kind, "operation.awaiting_approval");
      assert.equal(last.request_id, "clamp-create");
      const [proposal] = await cli([
        ...scoped,
        "review",
        first,
        last.payload.operation_id,
        "--json",
      ]);
      creation = proposal.operation_id;
      assert.equal(proposal.session_id, session);
      assert.equal(proposal.tool, "create_file");
      const args = JSON.parse(proposal.arguments_json);
      assert.equal(args.path, "clamp.cjs");
      assert.equal(args.after_content, source);
      const [commands] = await cli([...scoped, "commands", session, "--json"]);
      console.error("HANDOFF permission", commands.access_mode);
      assert.equal(commands.access_mode, "default");
      assert.equal(commands.workspace.workspace_id, proposal.workspace_id);
      assert.equal(
        commands.workspace.workspace_revision,
        proposal.workspace_revision,
      );
      assert.ok(!existsSync(file));
    },
    get failure() { return failure; },
    dispose() {
      peer.close();
      peer.closeAllConnections();
    },
    async close() {
      this.dispose();
      if (failure) throw failure;
      const db = new DatabaseSync(local?.db ?? "/tmp/state.sqlite", { readOnly: true });
      const runs = db
        .prepare("select id,session_id,state from runs order by rowid")
        .all();
      const ops = db
        .prepare("select id,run_id,tool,state from operations order by rowid")
        .all();
      db.close();
      console.error("HANDOFF journal " + JSON.stringify({ runs, ops, calls }));
      assert.equal(runs.length, 3);
      assert.equal(ops[0].id, creation);
      assert.deepEqual(
        ops.map((o) => o.state),
        ["succeeded", "succeeded", "succeeded", "succeeded", "succeeded", "succeeded"],
      );
      assert.equal(runs[0].id, first);
      assert.ok(
        runs.every((r) => r.session_id === session && r.state === "completed"),
      );
      assert.equal(readFileSync(file, "utf8"), fixed);
      assert.equal(readFileSync(root + "/reversed.test.cjs", "utf8"), reversed);
      assert.equal(readFileSync(root + "/clamp.test.cjs", "utf8"), test);
      assert.deepEqual(
        ops.map((o) => o.tool),
        ["create_file", "run_process", "run_process", "replace_file", "run_process", "run_process"],
      );
      const resumed = await cli([
        ...scoped,
        "watch",
        first,
        "--after",
        String(cursor),
        "--jsonl",
      ]);
      assert.ok(resumed.every((e) => e.seq > cursor && e.run_id === first));
      assert.equal(resumed.at(-1).kind, "run.completed");
      const [usage] = await cli([
        ...scoped,
        "usage",
        session,
        "--diagnostics",
        "--json",
      ]);
      assert.deepEqual(
        usage.turns.map((t) => t.run_id),
        runs.map((r) => r.id),
      );
      assert.deepEqual(
        usage.turns.map((t) => t.requests.length),
        [2, 2, 6],
      );
      assert.deepEqual(
        usage.turns.flatMap((t) =>
          t.requests.map((r) => [r.input, r.output, r.cache, r.total]),
        ),
        Array.from({length: 10}, (_, i) => [101+i, 10, 20, 111+i]),
      );
      for (const [field, value] of Object.entries({
        input: 1055,
        output: 100,
        total: 1155,
        cache: 200,
      }))
        assert.equal(usage.summary[field].value, value);
      for (const [i, run] of runs.entries()) {
        const [outcome] = await cli([...scoped, "outcomes", run.id, "--json"]);
        assert.equal(outcome.session_id, session);
        assert.equal(outcome.run_id, run.id);
        const expected = ops.filter(op => op.run_id === run.id);
        assert.deepEqual(outcome.operations.map(op => op.operation_id), expected.map(op => op.id));
        const checks = outcome.operations.filter(op => op.process).map(({process}) => [
          process.exit_code, process.reported_tests?.passed, process.reported_tests?.failed,
        ]);
        const host = await readTurnOutcomes({
          program, port: Number(port), token: auth, workspace: root,
          checkpoint: {run_id:run.id, session_id:session}, terminal:"run.completed",
        });
        assert.deepEqual(host.operations.map(op => op.operation_id), expected.map(op => op.id));
        const labels = host.operations.filter(op => op.process).map(op => op.process.test_status);
        assert.deepEqual(labels, [[], ["passed"], ["failed","passed","passed"]][i]);
        console.error("HANDOFF test outcomes", i+1, JSON.stringify(checks), labels.join(" "));
        assert.deepEqual(checks, [[], [[0,5,0]], [[1,0,1],[0,1,0],[0,6,0]]][i]);
      }
      assert.equal(calls, 10);
      const independent = spawnSync(node, ["--test", "clamp.test.cjs", "reversed.test.cjs"], {
        cwd: root,
        encoding: "utf8",
        timeout: 5000,
      });
      assert.equal(independent.status, 0);
      assert.match(independent.stdout, /pass 6/);
      const oracle = spawnSync(
        node,
        [
          "-e",
          "const f=require('./clamp.cjs');for(let i=-50;i<=50;i++)for(const [a,b] of [[1,7],[7,1],[1,1]])if(f(i,a,b)!==[a,b,i].sort((x,y)=>x-y)[1])process.exit(1)",
        ],
        { cwd: root, timeout: 5000 },
      );
      assert.equal(oracle.status, 0);
      console.error("HANDOFF PASS 3 turns 10 requests 6 tests");
    },
  };
}

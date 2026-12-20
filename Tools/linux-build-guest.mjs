// Opt-in experiment inside the disposable ARM64 guest only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  unlinkSync,
} from "node:fs";
import { createServer } from "node:net";

const sources = ["intervals.cpp", "intervals.hpp", "intervals_test.cpp"];
const recipe = "intervals.mk";
const original = new Map();
function run(cwd, program, args, input = "") {
  const proc = spawnSync(program, args, {
    cwd,
    env: { PATH: "/usr/bin:/bin", LC_ALL: "C" },
    input,
    encoding: "utf8",
    timeout: 30000,
  });
  assert.ifError(proc.error);
  assert.equal(proc.signal, null);
  return proc;
}
export function prepare(workspace) {
  assert.equal(workspace, "/tmp/vue-benchmark");
  for (const name of [...sources, recipe]) {
    original.set(name, readFileSync("/" + name, "utf8"));
    copyFileSync("/" + name, workspace + "/" + name);
  }
  const pre = run(workspace, "/usr/bin/make", ["-f", recipe, "check"]);
  assert.equal(pre.status, 2);
  assert.match(pre.stderr, /clang\+\+: No such file or directory/);
  console.error("BASELINE make exit 2, missing clang++");
  prepareProvider();
}
export function prepareProvider() {
  mkdirSync("/etc/ssl/certs", { recursive: true });
  writeFileSync("/etc/hosts", "127.0.0.1 localhost serve.cantorai.com\n");
  copyFileSync("/cacert.pem", "/etc/ssl/certs/ca-certificates.crt");
  writeFileSync("/tmp/state.key", randomBytes(64), { flag: "wx", mode: 0o600 });
}
export async function listen(bridge) {
  const relay = createServer(bridge.accept);
  relay.listen(443, "127.0.0.1");
  await once(relay, "listening");
  return relay;
}
export function verify(workspace) {
  // Compare against pre-launch contents, even if the original files on disk changed.
  for (const name of sources)
    assert.ok(
      readFileSync(workspace + "/" + name, "utf8") === original.get(name),
      "Source changed: " + name,
    );
  const revised = readFileSync(workspace + "/" + recipe, "utf8");
  const expected = original.get(recipe).replaceAll("clang++", "$(CXX)");
  assert.ok(revised === expected, "Expected only the two CXX substitutions");
  console.error(
    "Reviewed Makefile SHA256",
    createHash("sha256").update(revised).digest("hex"),
  );
  for (const binary of ["intervals_test", "intervals_demo"]) {
    assert.ok(
      existsSync(workspace + "/" + binary),
      "Missing agent-built " + binary,
    );
    unlinkSync(workspace + "/" + binary);
  }
  const built = run(workspace, "/usr/bin/make", [
    "-f",
    recipe,
    "check",
    "CXX=g++",
  ]);
  assert.equal(built.status, 0);
  assert.match(built.stdout, /PASS 1006 interval checks/);
  assert.match(built.stdout, /-fsanitize=undefined/);
  console.error("INDEPENDENT clean GCC build and 1006 interval checks passed");
  const cases = [
    ["-2147483648 2147483647\n", "4294967295\n"],
    ["", "0\n"],
    ["5 1\n0 4\n2 7\n", "7\n"],
  ];
  for (const [input, output] of cases) {
    const r = run(workspace, "./intervals_demo", [], input);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, output);
  }
  for (const input of ["--1 3", "2147483648 5", "0 2 3", "1 0x10"]) {
    const r = run(workspace, "./intervals_demo", [], input);
    assert.equal(r.status, 2);
    assert.equal(r.stderr, "invalid input\n");
  }
  console.error("INDEPENDENT seven CLI checks passed");
}

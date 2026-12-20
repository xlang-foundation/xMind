// The host drives Edge. The guest alone reads the native journal.
import { observeJournal } from "./mcp-review-journal.mjs";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";

export async function prepare(workspace) {
  const mode = readFileSync("/mcp-mode", "utf8").trim();
  assert.ok(["peer-error", "disconnect", "inherited-write", "form-lost"].includes(mode));
  const fixture = spawn(
    "/mcp_dispatch",
    [
      workspace,
      "/",
      "/stdlib",
      "/node",
      "/Native/tests/posix_mcp_dispatch_peer.mjs",
      "--cli-recovery",
    ],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const closed = once(fixture, "close");
  const lines = createInterface({ input: fixture.stdout })[
    Symbol.asyncIterator
  ]();
  while (true) {
    const { value, done } = await lines.next();
    assert.ok(!done, "No matching recovery journal");
    if (!value.startsWith("{")) continue;
    const record = JSON.parse(value);
    if (record.mode !== mode) {
      fixture.stdin.write("done\n");
      continue;
    }
    const db = record.db;
    const verify = observeJournal(db, mode);
    return {
      db,
      async verify() {
        const after = verify();
        fixture.stdin.write("done\n");
        while (!(await lines.next()).done) fixture.stdin.write("done\n");
        assert.deepEqual(await closed, [0, null]);
        console.error(
          "LINUX MCP JOURNAL PASS",
          mode,
          after.row.state,
          after.events,
        );
      },
    };
  }
}

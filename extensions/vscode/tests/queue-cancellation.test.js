"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { BackendClient } = require("../client");

const token = "synthetic-client-token-32-bytes-long";
const receipt = {
  id: "held",
  session_id: "saved",
  workspace_id: "posix-local-file-v1:1:2",
  workspace_revision: 1,
  created_ms: 3,
  state: "cancelled",
};
const item = {
  ...receipt,
  state: "queued",
  hold_reason: "previous_turn_failed",
  content: "Check the generated file",
};
const cancel = (client) => client.cancelSessionInput("saved", "held", item);
function bind(client, id) {
  client.bindWorkspace({
    active: {
      consolePrefix: "/v1/console-workspaces/" + id,
      metadata: { workspace_id: id },
    },
    prepare: async () => ({
      origin: client.baseUrl,
      fields: { expected_workspace_id: id },
    }),
    assert: () => {},
  });
}

for (const phase of [
  "authentication",
  "cancellation",
  "receipt authentication",
  "receipt",
]) {
  for (const change of ["origin", "workspace"]) {
    test(
      "queue cancellation rejects " + change + " switch during " + phase,
      async () => {
        const calls = [],
          ready = Promise.withResolvers(),
          resume = Promise.withResolvers();
        let armed = false;
        async function pause(point) {
          if (armed && point === phase) {
            ready.resolve();
            await resume.promise;
          }
        }
        const client = new BackendClient(
          "http://localhost:8765",
          async () => {
            await pause(
              calls.length ? "receipt authentication" : "authentication",
            );
            return token;
          },
          async (url, options) => {
            if (url.endsWith("/health"))
              return Response.json({ inbox_receipts: true });
            calls.push(options.method);
            await pause(
              options.method === "DELETE" ? "cancellation" : "receipt",
            );
            return options.method === "DELETE"
              ? new Response(null, { status: 204 })
              : Response.json(receipt);
          },
        );
        bind(client, receipt.workspace_id);
        await client.health();
        armed = true;
        const pending = cancel(client);
        await ready.promise;
        if (change === "origin") client.baseUrl = "http://localhost:8766";
        else bind(client, "posix-local-file-v1:3:4");
        resume.resolve();
        await assert.rejects(pending, /changed/i);
        assert.deepEqual(
          calls,
          phase === "authentication"
            ? []
            : phase === "receipt"
              ? ["DELETE", "GET"]
              : ["DELETE"],
        );
      },
    );
  }
}

for (const failure of ["get", "update"]) {
  test(
    "confirmed queue cancellation survives local receipt " +
      failure +
      " failure",
    async () => {
      const calls = [];
      const client = new BackendClient(
        "http://localhost:8765",
        () => token,
        async (url, options) => {
          if (url.endsWith("/health"))
            return Response.json({ inbox_receipts: true });
          calls.push(options.method);
          if (options.method === "DELETE") throw Error("response lost");
          return Response.json(
            url.endsWith("/inbox") ? { items: [] } : receipt,
          );
        },
      );
      let stored = "held",
        fail = true;
      const store = {
        get: () => {
          if (fail && failure === "get") throw Error("storage unavailable");
          return stored;
        },
        update: (k, value) => {
          assert.equal(value, undefined);
          if (fail) throw Error("read only");
          stored = value;
        },
      };
      client.bindTurnStore(receipt.workspace_id, store);
      await client.health();
      assert.deepEqual(await cancel(client), receipt);
      assert.equal(stored, "held");
      fail = false;
      await assert.rejects(
        client.recoverQueuedInput("saved", item.content, [], "held"),
        /cancelled/,
      );
      assert.equal(stored, undefined);
      assert.deepEqual(calls, ["DELETE", "GET", "GET", "GET"]);
    },
  );
}

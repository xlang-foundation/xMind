import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

export function observeJournal(db, mode) {
  function snapshot() {
    const journal = new DatabaseSync(db, { readOnly: true });
    try {
      if (mode === "form-lost") {
        const forms = journal.prepare(
          "select run_id,operation_id,state,request_key from mcp_input_requests",
        ).all();
        assert.deepEqual(forms.map(row => ({ ...row })), [
          { run_id: "run", operation_id: mode, state: "answered", request_key: "confirm-10" },
        ]);
      }
      return {
        row: journal
          .prepare("select state,result from operations where id=?")
          .get(mode),
        events: journal
          .prepare(
            "select count(*) n from events where kind='operation.reconciled'",
          )
          .get().n,
        count: journal.prepare("select count(*) n from operations").get().n,
      };
    } finally {
      journal.close();
    }
  }
  const before = snapshot();
  assert.equal(before.row.state, "uncertain");
  assert.equal(before.events, 0);
  return () => {
    const after = snapshot();
    if (mode === "peer-error") {
      assert.equal(after.row.state, "failed");
      assert.equal(after.events, 1);
      assert.equal(after.count, before.count);
      const { reconciliation, ...receipt } = JSON.parse(after.row.result);
      assert.equal(reconciliation.note, "Checked the recorded fixture marker.");
      assert.deepEqual(receipt, JSON.parse(before.row.result));
    } else assert.deepEqual(after, before);
    return after;
  };
}

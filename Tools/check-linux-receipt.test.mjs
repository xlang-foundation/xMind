import test from "node:test";
import assert from "node:assert/strict";
import {receipt} from "./check-linux-receipt.mjs";

const boot = [
  "XMIND KERNEL Linux 6.12.115-0-virt aarch64",
  "XMIND START /web_ui",
  "XMIND WAIT /web_ui status=0",
  "XMIND GUEST PASS"
].join("\n");

test("accept a single ordered exit for the requested guest program", () => {
  assert.equal(receipt("boot\r\n" + boot.replaceAll("\n", "\r\n") + "\r\n", "web_ui"), boot);
  const cli = boot.replaceAll("web_ui", "application_cli");
  assert.equal(receipt(cli, "application_cli"), cli);
  for (const invalid of [cli, boot + "\n" + boot, boot.replace("status=0", "status=1"),
    boot.replace("aarch64", "x86_64"), "Initramfs unpacking failed\n" + boot,
    boot.split("\n").reverse().join("\n"), "XMIND GUEST PASS"]) {
    assert.throws(() => receipt(invalid, "web_ui"), assert.AssertionError);
  }
});

test("Edge must agree with the guest browser session and attachment mode", () => {
  const id = "a".repeat(32), log = boot + "\nBROWSER JOURNAL PASS " + id + " snapshot";
  const check = ui => receipt(log, "web_ui", "handoff-browser-existing", ui);
  const ui = "BROWSER EDGE PASS 159.0 existing " + id;
  assert.equal(check(ui), boot);
  for (const invalid of [ui.replace("existing", "managed"), ui.replace(id, "b".repeat(32)), ui + "\n" + ui]) {
    assert.throws(() => check(invalid), assert.AssertionError);
  }
});

test("a lost write must match the original request and both reviewed runs", () => {
  const request = "xmind-" + "b".repeat(32) + "-4";
  const ui = "HTTP WRITE EDGE PASS 159.0 " + request + "\nHTTP WRITE REVIEW PASS original blocked";
  const check = (result, methods = ["tools/call"]) => receipt(boot + "\nHTTP WRITE JOURNAL PASS " +
    JSON.stringify({request, methods, runs:[{}, {id:"original"}, {id:"blocked"}]}),
    "web_ui", "handoff-http-write", result);
  assert.equal(check(ui), boot);
  assert.throws(() => check(ui.replace("-4", "-5")), assert.AssertionError);
  assert.throws(() => check(ui.replace("original blocked", "blocked original")), assert.AssertionError);
  assert.throws(() => check(ui, ["tools/call", "tools/call"]), assert.AssertionError);
});

test("empty reply evidence must match the selected scenario and the same Edge run", () => {
  const id = "empty-edit-failed " + "a".repeat(32) + " app_" + "b".repeat(64);
  const guest = boot + "\nEMPTY JOURNAL PASS " + id;
  const edge = "EMPTY EDGE PASS " + id;
  const verify = (mode, ui) => receipt(guest, "web_ui", mode, ui);
  assert.equal(verify("handoff-empty-edit-failed", edge), boot);
  assert.throws(() => verify("handoff-empty-edit", edge));
  assert.throws(() => verify("handoff-empty-edit-failed", edge.slice(0,-1) + "c"));
  assert.throws(() => verify("handoff-empty-edit-failed", edge + "\n" + edge));
});

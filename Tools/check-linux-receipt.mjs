// Validate the guest exit record before accepting any individual UI assertions.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

function unique(text, prefix) {
  const rows = text.split(/\r?\n/).filter(line => line.startsWith(prefix));
  assert.equal(rows.length, 1, "Expected exactly one " + prefix);
  return rows[0].slice(prefix.length);
}

export function receipt(log, scenario, mode, result) {
  assert.match(scenario, /^[a-z][a-z0-9_]*$/);
  assert.ok(!log.includes("Initramfs unpacking failed"), "Guest image unpack failed");
  const records = log.split(/\r?\n/).filter(line => line.startsWith("XMIND "));
  assert.deepEqual(records, [
    "XMIND KERNEL Linux 6.12.115-0-virt aarch64",
    "XMIND START /" + scenario,
    "XMIND WAIT /" + scenario + " status=0",
    "XMIND GUEST PASS"
  ]);
  if(mode==="handoff-empty"||mode==="handoff-empty-short"){
    const journal=unique(log,"EMPTY JOURNAL PASS ");
    assert.equal(unique(result,"EMPTY EDGE PASS "),journal);
    assert.equal(journal.split(" ")[0],mode.endsWith("-short")?"short":"success");
  } else if (mode === "handoff-http-write") {
    const journal = JSON.parse(unique(log, "HTTP WRITE JOURNAL PASS "));
    const ui = unique(result, "HTTP WRITE EDGE PASS ");
    assert.match(ui, /^\d+(?:\.\d+)+ xmind-[a-f0-9]{32}-[1-9]\d*$/);
    assert.equal(ui.split(" ")[1], journal.request);
    assert.deepEqual(unique(result, "HTTP WRITE REVIEW PASS ").split(" "),
      [journal.runs[1].id, journal.runs[2].id]);
    assert.equal(journal.methods.filter(name => name === "tools/call").length, 1);
  } else if (mode?.startsWith("handoff-browser-")) {
    const session = unique(log, "BROWSER JOURNAL PASS ").split(" ")[0];
    assert.match(session, /^[a-f0-9]{32}$/);
    const ui = unique(result, "BROWSER EDGE PASS ");
    assert.deepEqual(ui.split(" ").slice(1), [mode.slice("handoff-browser-".length), session]);
  }
  return records.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [log, scenario, mode, result] = process.argv.slice(2);
  console.log(receipt(readFileSync(log, "utf8"), scenario, mode, result && readFileSync(result, "utf8")));
}

import assert from "node:assert/strict";

// Exercise the same permission choices and persistence in both desktop clients.
export async function desktopApproval(page,store,linux=false,afterDenial){
  const q=id=>page.locator("#"+id);
  const ops=store.prepare("select id,run_id,tool,state,arguments,result from operations order by rowid");
  for(const [i,choice] of ["Deny","Allow tool"].entries()){
    await q("prompt").fill(linux?"Check desktop permissions on Linux. Can you type? No shell commands. No edits.":"Check the current desktop permissions on this Mac. Is Accessibility granted and can you type? No shell commands. No edits.");
    await q("send").click();
    await page.getByRole("button",{name:"Review pending action",exact:true}).first().click();
    const card=page.locator("section[data-operation-id]").filter({hasText:"Check desktop accessibility"});
    const button=card.getByRole("button",{name:choice,exact:true});
    await button.waitFor();
    const rows=ops.all();
    assert.equal(rows.length,i+1);
    const row=rows.at(-1),plan=JSON.parse(row.arguments);
    assert.equal(row.id,await card.getAttribute("data-operation-id"));
    assert.equal(row.state,"awaiting_approval");
    assert.equal(row.tool,"mcp_tool");
    assert.equal(plan.server_config_id,"xmind-desktop");
    assert.equal(plan.peer_tool,"desktop_use");
    assert.deepEqual(JSON.parse(plan.arguments_json),{action:"status"});
    await button.click();
    const outcome=i?q("history").getByText(linux?/Linux AT-SPI is available\. No document is selected\. Typing is disabled/:/macOS Accessibility is (not )?granted\. No document is selected\. Typing is disabled/):q("history").getByText("MCP tool · denied",{exact:true});
    await outcome.waitFor();
    await page.reload();
    await outcome.waitFor();
    const executions=store.prepare("select count(*) n from events where kind='operation.executing' and run_id=?");
    assert.equal(executions.get(row.run_id).n,i);
    if(!i)await afterDenial?.();
    if(i){
      const receipt=JSON.parse(ops.all()[i].result);
      assert.equal(receipt.operation_id,row.id);
      assert.equal(receipt.acknowledged_by_peer,true);
      const response=JSON.parse(receipt.response_json);
      assert.equal(response.id,receipt.request_id);
      assert.equal(response.result.isError,false);
      const status=JSON.parse(response.result.content[0].text);
      assert.equal(typeof status.accessibility,"boolean");
      assert.equal(status.bound,false);
      assert.equal(status.input_enabled,false);
      if(linux)assert.equal(status.accessibility,true);
      assert.equal(await outcome.innerText(),(linux?"Linux AT-SPI is available. ":"macOS Accessibility is "+(status.accessibility?"":"not ")+
        "granted. ")+"No document is selected. Typing is disabled for this read-only connection.");
    }
    console.error(choice,row.run_id,await outcome.innerText());
  }
  assert.deepEqual(ops.all().map(o=>o.state),["denied","succeeded"]);
  const runs=store.prepare("select state,session_id from runs order by rowid").all();
  assert.deepEqual(runs.map(r=>r.state),["cancelled","completed"]);
  assert.equal(runs[0].session_id,runs[1].session_id);
  assert.equal(store.prepare("select count(*) n from events where kind like 'model.%'").get().n,0);
  return runs[0].session_id;
}

import assert from "node:assert/strict";
export async function review(page, mode) {
  await page.getByText("MCP dispatch", { exact: true }).first().waitFor();
  if ((await page.locator("#sessions").inputValue()) !== "session")
    await page.getByText("MCP dispatch", { exact: true }).first().click();
  await page.waitForFunction(
    () => document.querySelector("#runs").value === "run",
  );
  await page.locator("#details-activity").click();
  const activity = page.locator("#operation-activity");
  await activity.waitFor();
  if (!(await activity.evaluate((el) => el.open)))
    await page.locator("#operation-activity-summary").click();
  const ops = page.locator("#operations");
  const resolve = ops.getByRole("button", {
    name: "Resolve recorded MCP error",
  });
  assert.ok(["peer-error", "disconnect", "inherited-write", "form-lost"].includes(mode));
  if (mode === "peer-error") {
    await resolve.waitFor();
    assert.ok(await resolve.isDisabled());
    await ops
      .getByLabel("MCP error review note")
      .fill("Checked the recorded fixture marker.");
    await ops
      .getByRole("checkbox", { name: /reviewed this tool error/ })
      .check();
    await resolve.click();
    await resolve.waitFor({ state: "detached" });
  } else {
    await ops.getByText(/Check the target/).waitFor();
    assert.equal(await resolve.count(), 0);
  }
}

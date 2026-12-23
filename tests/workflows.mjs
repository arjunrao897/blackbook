import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(process.env.BLACKBOOK_TEST_ORIGIN ? 20000 : 4000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const base = new URL(
    process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
  ).origin;
  await p.goto(base);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const field = (label, v) => p.getByLabel(label, { exact: true }).fill(v);
  const dlg = p.getByRole("dialog");
  const book = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("blackbook-demo-v1")));
  await click("Deposit");
  await field("Amount in USDT", "100.50");
  await click("Review payment");
  await click("Confirm demo payment");
  await p.waitForURL("**/#transactions");
  assert.equal((await book()).entries[0].amount, 10050);
  await click("Partners");
  await click("Add partner");
  await field("Partner name", "Ridge");
  await field("Partner ID for CSV", "ridge");
  await field("BNB Smart Chain address", "0x" + "9".repeat(40));
  await field("Commission rate (%)", "7.5");
  await p.getByRole("checkbox").check();
  await click("Save partner");
  await p.locator("nav").getByText("Payouts").click();
  await click("Import fees");
  const csv = "event_id,partner_id,fees,reversals\nj1,ridge,1500,100";
  await field("Source and period", "January");
  await field("CSV preview", csv);
  await click("Import events");
  await click("Import fees");
  await field("Source and period", "January");
  await field("CSV preview", csv);
  await p.getByText(/Duplicate event ID/).waitFor();
  await click("Close");
  await click("Review payouts");
  assert.equal(await dlg.locator(".review").count(), 5);
  assert.equal(await dlg.getByText("Harbor Labs").count(), 0);
  await click("Confirm demo payment");
  await p.waitForURL("**/#transactions");
  assert.equal(
    (await book()).entries.find((e) => e.name === "Ridge").amount,
    10500,
  );
  await p.reload();
  await p.locator("nav").getByText("Payouts").click();
  assert.equal(
    await p.getByRole("button", { name: "Review payouts" }).isDisabled(),
    true,
  );
  await click("Invoices");
  await click("New invoice");
  await field("Bill to", "Maple");
  await field("Description", "Sponsorship");
  await field("Amount in USDT", "120");
  await field("Due date", "2027-01-15");
  await click("Create invoice");
  await click("Record payment");
  await click("Mark as paid");
  await click("Overview");
  await click("Send");
  await field("Recipient wallet", "0x" + "9".repeat(40));
  await field("Amount in USDT", "99999999");
  await click("Review payment");
  assert.ok(
    await p.getByRole("button", { name: "Confirm demo payment" }).isDisabled(),
  );
  await click("Close");
  await click("Withdraw");
  await field("Recipient wallet", "0x" + "9".repeat(40));
  await field("Amount in USDT", "12");
  await click("Review payment");
  await click("Confirm demo payment");
  await p.waitForURL("**/#transactions");
  assert.equal((await book()).entries[0].kind, "Withdrawal");
  await p.setViewportSize({ width: 375, height: 810 });
  await click("Toggle sidebar");
  await click("Wallet");
  await click("Connect wallet");
  await click("Continue in demo mode");
  await click("Hide amounts");
  assert.equal(await p.locator(".number").innerText(), "•••• USDT");
  for (const route of [
    "overview",
    "wallet",
    "payouts",
    "transactions",
    "partners",
    "settings",
    "invoices",
  ]) {
    await p.goto(base + "/#" + route);
    await p.waitForTimeout(120);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      375,
      route,
    );
  }
  assert.deepEqual(errors, []);
  console.log("Demo workflows and phone layouts passed.");
} finally {
  await browser.close();
}

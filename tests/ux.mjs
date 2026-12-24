import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";

const origin = new URL(
  process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
).origin;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  for (const width of [1280, 375]) {
    const p = await browser.newPage({ viewport: { width, height: 812 } });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => p.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const fill = (name, value) => p.getByLabel(name).fill(value);
    const dialog = p.getByRole("dialog");
    const fits = async (loc) =>
      assert(await loc.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    const go = async (name) => {
      if (width < 901) await click("Toggle sidebar");
      await p.locator("nav").getByText(name).click();
    };
    await p.goto(origin);
    await button("Demo mode").waitFor();
    if (width < 901) {
      await click("Toggle sidebar");
      await fits(p.locator("aside"));
      await click("Close sidebar");
      await p.locator("aside").waitFor({ state: "hidden" });
    } else assert.equal(await button("Close sidebar").count(), 0);

    for (const period of ["7", "14", "30"]) {
      await p.getByLabel("Chart period").selectOption(period);
      for (const day of [p.locator(".day").first(), p.locator(".day").last()]) {
        await day.hover();
        const tip = p.locator(".tip");
        assert.equal((await tip.innerText()).match(/USDT/g)?.length, 2);
        const box = await tip.boundingBox();
        assert(box.x >= 0 && box.x + box.width <= width);
      }
    }
    await click("Hide amounts");
    await p.locator(".day").last().hover();
    assert.equal(await p.locator(".tip").count(), 0);
    await click("Reveal amounts");
    await click("Send");
    await fill("Recipient wallet", "0x123");
    await fill("Amount in USDT", "1");
    await click("Review payment");
    const error = await dialog.locator(".error").innerText();
    assert.match(error, /valid BNB Smart Chain wallet address/);
    assert.doesNotMatch(error, /argument|version|0x123/i);
    await click("Close");
    await go("Payouts");
    await click("Import fees");
    await fill("Source and period", "Rounding");
    const header = "event_id,partner_id,fees,reversals";
    await fill(
      "CSV preview",
      header + "\nround1,nova,1.05,0\nround2,nova,1.05,0",
    );
    const items = dialog.locator(".event-preview li");
    assert.deepEqual(await items.locator("b").allTextContents(), [
      "0.1575 USDT",
      "0.1575 USDT",
    ]);
    assert.match(
      await dialog.innerText(),
      /0\.31 USDT in whole-cent commissions/,
    );
    assert.match(await dialog.innerText(), /0\.005 USDT/);
    assert.match(await items.first().innerText(), /\(1.05 − 0.00\) × 15%/);
    await fits(dialog);
    await fill(
      "CSV preview",
      [
        header,
        ...Array.from({ length: 500 }, (_, i) => "long-" + i + ",nova,1.05,0"),
      ].join("\n"),
    );
    assert.equal(await items.count(), 500);
    await items.last().scrollIntoViewIfNeeded();
    await fits(dialog);
    await click("Close");
    await click("Review payouts");
    const fees = dialog
      .locator(".review .line")
      .filter({ hasText: "Estimated payout fee" });
    assert.deepEqual(await fees.locator("strong").allTextContents(), [
      "1.28 USDT",
      "1.99 USDT",
      "1.14 USDT",
      "1.82 USDT",
    ]);
    assert.equal(
      await dialog
        .locator(".line")
        .filter({ hasText: "Total estimated fees" })
        .locator("strong")
        .innerText(),
      "6.23 USDT",
    );
    await fits(dialog);
    await click("Close");

    // Rehearse the exact affiliate fixture in a fresh, isolated demo.
    await go("Partners");
    await click("Add partner");
    await fill("Partner name", "Affiliate B");
    await fill("Partner ID for CSV", "affiliate_b");
    await fill("Commission rate (%)", "10");
    const recipient = "0x" + "9".repeat(40);
    await fill("BNB Smart Chain address", recipient);
    await p.getByRole("checkbox").check();
    await click("Save partner");
    await go("Payouts");
    await click("Import fees");
    await fill("Source and period", "Affiliate test");
    await p
      .getByLabel("Upload fee events")
      .setInputFiles(
        fileURLToPath(new URL("./affiliate-test.csv", import.meta.url)),
      );
    assert.equal(await items.first().locator("b").innerText(), "0.50 USDT");
    await click("Import events");
    await p.locator("button.item").filter({ hasText: "Affiliate B" }).click();
    await click("Review payout");
    assert.equal(await dialog.locator(".review").count(), 1);
    assert.equal(await fees.locator("strong").innerText(), "0.03 USDT");
    assert.match(await dialog.innerText(), /0.53 USDT/);
    await click("Confirm demo payment");
    await p.waitForURL("**/#transactions");
    await p.locator("button.tr").first().click();
    await click("Privacy report");
    assert.match(await dialog.innerText(), /No funds moved/);
    await fits(dialog);
    const filePromise = p.waitForEvent("download");
    await click("Download redacted report");
    const file = await filePromise;
    const html = await (
      await import("node:fs/promises")
    ).readFile(await file.path(), "utf8");
    assert.match(html, /Demo payout/);
    assert.doesNotMatch(
      html,
      /Affiliate B|0x[0-9a-f]{40}|0\.50|bb-affiliate-001|<script/i,
    );
    await click("Back to transaction");
    await click("Close");
    await go("Wallet");
    await click("Withdraw");
    await fill("Recipient wallet", recipient);
    await fill("Amount in USDT", "1.00");
    await click("Review payment");
    assert.match(await dialog.innerText(), /Private to public/);
    assert.match(await dialog.innerText(), /1.03 USDT/);
    await click("Confirm demo payment");
    await p.waitForURL("**/#transactions");
    await go("Settings");
    await click("Reset demo");
    await fits(dialog);
    await click("Cancel");
    await dialog.waitFor({ state: "hidden" });
    const data = await p.evaluate(() =>
      JSON.parse(localStorage.getItem("blackbook-demo-v1")),
    );
    assert.deepEqual(
      data.entries.slice(0, 2).map((e) => [e.kind, e.amount, e.fee]),
      [
        ["Withdrawal", 100, 3],
        ["Payout", 50, 3],
      ],
    );
    assert.equal(data.entries[1].events[0], "bb-affiliate-001");
    assert.deepEqual(errors, []);
    await p.close();
    console.log(
      width,
      "px passed all six UX checks, individual payout and withdrawal simulation.",
    );
  }
} finally {
  await browser.close();
}

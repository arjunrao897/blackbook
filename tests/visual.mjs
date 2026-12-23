import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage();
  p.on("pageerror", (e) => console.error(e.message));
  const base = new URL(
    process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
  ).origin;
  await p.goto(base);
  await p.getByText("Private balance").waitFor({ timeout: 15000 });
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390, 1024, 760, 350]) {
    await p.setViewportSize({ width, height: 950 });
    await p.screenshot({
      path: "test-results/" + width + ".png",
      fullPage: true,
    });
    console.log(
      width,
      await p.evaluate(() => document.documentElement.scrollWidth),
    );
  }
} finally {
  await browser.close();
}

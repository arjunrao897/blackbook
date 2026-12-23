import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base = new URL(
  process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
).origin;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(25000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const status = await p.request.get(base + "/api/book", { maxRedirects: 0 });
  const missing = process.env.EXPECT_UNAVAILABLE === "1";
  assert.equal(status.status(), missing ? 503 : 200);
  assert.deepEqual(await status.json(), { storage: !missing, embedded: true });
  const r = await p.goto(base);
  assert.equal(r.status(), 200);
  assert.equal(new URL(p.url()).origin, base);
  await p.getByRole("button", { name: "Demo mode" }).click();
  const login = p.getByRole("button", { name: "Sign in or create a wallet" });
  if (missing) {
    await p.getByText(/Live sign-in is paused/).waitFor();
    assert.equal(await login.count(), 0);
    console.log("Unavailable database blocks sign-in and preserves demo.");
  } else {
    const config = p.waitForResponse(
      (r) =>
        r.url() === "https://authproxy.turnkey.com/v1/wallet_kit_config" &&
        r.request().method() === "POST",
    );
    await login.click();
    assert.equal((await config).status(), 200);
    await p.getByPlaceholder("Enter your email").waitFor();
    await p.getByText("Log in with passkey", { exact: true }).waitFor();
    console.log(
      "Workspace storage, Turnkey configuration, email and passkey controls passed.",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

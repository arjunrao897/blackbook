// Read an existing public mainnet receipt into a local disposable fixture.
// No wallet or private balance is inferred from the receipt. All Hinkal calls
// are mocked. This never creates a remote workspace or signs a payment.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { Wallet, getBytes } from "ethers";

const origin = "http://127.0.0.1:3295";
const signer = Wallet.createRandom();
const owner = signer.address;
const reference = randomUUID();
const address = Wallet.createRandom().address;
const hash =
  "0x0bf73acb19c2029e51e23963c29b23614a63da6327b058c0222068563f022fe8";
const differentRun =
  "0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12";
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3295"],
  {
    env: {
      ...process.env,
      BLOB_STORE_ID: "",
      DATABASE_URL: "",
      VERCEL: "",
      BLACKBOOK_UNSIGNED_PAYOUT: "",
    },
    stdio: "inherit",
  },
);
let browser;
try {
  for (let i = 0; i < 55; i++) {
    if (server.exitCode !== null) throw Error("Test server failed");
    if ((await fetch(origin).catch(() => null))?.ok) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(21000);
  const call = (op, data = {}) =>
    page.request.post(origin + "/api/book", {
      headers: { origin, "content-type": "application/json" },
      data: { op, owner, ...data },
    });
  const { msg } = await (await call("challenge")).json();
  assert(msg.startsWith("Sign in to Blackbook at 127.0.0.1:3295"));
  const book = await (
    await call("login", { signature: await signer.signMessage(msg) })
  ).json();
  book.partners.push({
    id: "pilot",
    name: "Mock partner",
    verified: true,
    address,
    rate: 1000,
  });
  book.events.push({
    id: "qa-event",
    source: "QA",
    partner: "pilot",
    fees: 1500,
    reversal: 0,
    rate: 1000,
    share: 150,
  });
  book.entries.push({
    id: reference,
    name: "Mock partner",
    kind: "Payout",
    events: ["qa-event"],
    address,
    status: "Pending",
    at: Date.UTC(2026, 11, 24, 8, 11, 15),
    amount: 150,
    fee: 3,
  });
  assert.equal((await call("save", { book })).status(), 200);
  const request = { hash, reference, version: 1 };
  assert.equal((await call("matchPayout", request)).status(), 400);
  assert.equal(
    (
      await call("matchPayout", { ...request, attested: true, version: 0 })
    ).status(),
    409,
  );
  assert.equal(
    (await call("checkPayout", { ...request, owner: address })).status(),
    401,
  );
  await call("disconnect");
  let attempts = 0;
  await page.route("https://api.hinkal.io/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!["/create-session", "/balance"].includes(path)) attempts++;
    await route.fulfill({ json: { success: true, balances: [] } });
  });
  await page.exposeFunction("testSigner", async ({ method, params }) => {
    if (method === "eth_chainId") return "0x38";
    if (method === "wallet_switchEthereumChain") return null;
    if (["eth_accounts", "eth_requestAccounts"].includes(method))
      return [owner];
    if (method === "personal_sign")
      return signer.signMessage(getBytes(params[0]));
    attempts++;
    throw Error("Unexpected wallet request");
  });
  await page.addInitScript(
    () => (window.ethereum = { request: window.testSigner }),
  );
  await page.goto(origin);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const modal = page.getByRole("dialog");
  await click("Demo mode");
  await click("Connect browser wallet");
  await page.getByText("Mainnet", { exact: true }).waitFor();
  await click("Transactions");
  await click("Review pending");
  await click("Reconcile payout");
  const field = page.getByLabel("Original Hinkal transaction hash");
  await field.fill(differentRun);
  await click("Check receipt");
  await modal.getByRole("alert").waitFor();
  assert.match(await modal.innerText(), /time does not match/);
  await field.fill(hash);
  await click("Check receipt");
  await modal.getByText("Hinkal receipt checked").waitFor();
  assert(await button("Confirm match").isDisabled());
  const initial = await (await call("reload")).json();
  assert.equal(initial.version, 1);
  assert.equal(initial.entries[0].status, "Pending");
  await page.getByRole("checkbox").check();
  await click("Confirm match");
  await modal.getByText("Matched by owner").waitFor();
  await click("Privacy report");
  await modal.getByText("Receipt checked", { exact: true }).waitFor();
  assert.match(await modal.innerText(), /0\.0226800273241819/);
  assert.match(await modal.innerText(), /manually matched/);
  const download = page.waitForEvent("download");
  await click("Download redacted report");
  const html = await readFile(await (await download).path(), "utf8");
  for (const sensitive of [
    "Mock partner",
    hash,
    reference,
    address,
    "0.02268",
    "1.50",
    "qa-event",
    "141182402",
  ])
    assert(!html.includes(sensitive));
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    assert(
      await modal.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    );
    await modal.screenshot({ path: "test-results/matched-" + width + ".png" });
  }
  const updated = await (await call("reload")).json();
  assert.equal(updated.version, 2);
  assert.equal(updated.entries[0].hash, hash);
  assert.equal(updated.entries[0].status, "Confirmed");
  assert.equal(updated.entries[0].relayFeeUsdt, "0.0226800273241819");
  assert.deepEqual(updated.events, book.events);
  assert.equal(
    (
      await call("matchPayout", { ...request, attested: true, version: 2 })
    ).status(),
    422,
  );
  assert.equal(
    (await call("save", { book: { ...book, version: 2 } })).status(),
    409,
  );
  assert.equal(
    (
      await call("save", { book: { ...updated, name: "Snapshot preserved" } })
    ).status(),
    200,
  );
  assert.equal(attempts, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Local authenticated reconciliation, stale and unrelated receipt rejection, fee, redaction and history preservation passed.",
  );
} finally {
  await browser?.close();
  server.kill();
}

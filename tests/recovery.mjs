// Local Next.js build only. Generate a disposable wallet and mock every relay call.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { Wallet, getBytes } from "ethers";

const origin = "http://127.0.0.1:3294";
const signer = Wallet.createRandom();
const owner = signer.address;
const id = randomUUID();
const address = Wallet.createRandom().address;
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3294"],
  {
    env: {
      ...process.env,
      BLOB_STORE_ID: "",
      DATABASE_URL: "",
      VERCEL: "",
      BLACKBOOK_UNSIGNED_PAYOUT: createHash("sha256")
        .update([owner.toLowerCase(), id, 50].join(":"))
        .digest("hex"),
    },
    stdio: "inherit",
  },
);
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null)
      throw Error("Local test server did not start");
    if ((await fetch(origin).catch(() => null))?.ok) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(9000);
  const call = async (op, data = {}) =>
    page.request.post(origin + "/api/book", {
      headers: { origin, "content-type": "application/json" },
      data: { op, owner, ...data },
    });
  const { msg } = await (await call("challenge")).json();
  assert(msg.startsWith("Sign in to Blackbook at 127.0.0.1:3294"));
  const book = await (
    await call("login", { signature: await signer.signMessage(msg) })
  ).json();
  book.partners.push({
    id: "affiliate_b",
    name: "Affiliate B",
    verified: true,
    address,
    rate: 1000,
  });
  book.events.push({
    id: "test",
    source: "QA",
    partner: "affiliate_b",
    fees: 500,
    reversal: 0,
    rate: 1000,
    share: 50,
  });
  book.entries.push({
    id,
    name: "Affiliate B",
    kind: "Payout",
    events: ["test"],
    address,
    status: "Pending",
    at: Date.now(),
    amount: 50,
    fee: 3,
  });
  assert.equal((await call("save", { book })).status(), 200);
  assert.equal(
    (await call("releaseUnsigned", { version: 0, reference: id })).status(),
    409,
  );
  assert.equal(
    (
      await call("releaseUnsigned", { version: 1, reference: randomUUID() })
    ).status(),
    409,
  );
  await call("disconnect");
  assert.equal((await call("reload")).status(), 401);
  let submitted = 0,
    attempts = 0;
  await page.route("https://api.hinkal.io/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!["/create-session", "/get-fee", "/balance"].includes(path))
      submitted++;
    await route.fulfill({
      json: {
        success: true,
        feeAmount: "20000000000000000",
        hinkalVariableRateBps: 10,
        balances: [
          {
            chainId: 56,
            tokenAddress: "0x55d398326f99059fF775485246999027B3197955",
            balance: "970000000000000000",
          },
        ],
      },
    });
  });
  await page.exposeFunction("testSigner", async ({ method, params }) => {
    if (method === "eth_chainId") return "0x38";
    if (method === "wallet_switchEthereumChain") return null;
    if (["eth_accounts", "eth_requestAccounts"].includes(method))
      return [owner];
    if (method === "personal_sign")
      return signer.signMessage(getBytes(params[0]));
    if (method === "eth_signTypedData_v4") {
      attempts++;
      throw Error(
        "HTTP 429 Signing is disabled because your organization is over its allotted quota.",
      );
    }
    throw Error("Unexpected method " + method);
  });
  await page.addInitScript(
    () => (window.ethereum = { request: window.testSigner }),
  );
  await page.goto(origin);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Demo mode");
  await click("Connect browser wallet");
  await page.getByText("Mainnet", { exact: true }).waitFor();
  await page.locator("button.tr").first().click();
  await click("Restore unpaid commission");
  assert.equal(
    (await (await call("reload")).json()).entries[0].status,
    "Pending",
  );
  await page.getByRole("checkbox").check();
  await click("Restore unpaid commission");
  await page.waitForURL("**/#payouts");
  const restored = await (await call("reload")).json();
  assert.equal(restored.entries[0].status, "Failed");
  assert.equal(restored.events.length, 1);
  assert.equal(
    (
      await call("releaseUnsigned", {
        version: restored.version,
        reference: id,
      })
    ).status(),
    409,
  );
  await click("Review payouts");
  await click("Authorize on mainnet");
  await page.getByText(/This payment was not submitted/).waitFor();
  assert.equal(attempts, 1);
  assert.equal(submitted, 0);
  assert.deepEqual(await (await call("reload")).json(), restored);
  assert(
    await page.getByRole("button", { name: "Review payouts" }).isEnabled(),
  );
  console.log(
    "Authenticated recovery and signing rejection passed. No relay, duplicate, or stranded reservation.",
  );
} finally {
  await browser?.close();
  server.kill();
}

import { chromium } from "playwright-core";
import { Wallet, getBytes, toUtf8String } from "ethers";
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
  p.setDefaultTimeout(14000);
  const signer = Wallet.createRandom();
  await p.exposeFunction("requestTestWallet", async ({ method, params }) => {
    if (method === "eth_chainId") return "0x38";
    if (method === "wallet_switchEthereumChain") return null;
    if (method === "eth_accounts" || method === "eth_requestAccounts")
      return [signer.address];
    if (method === "personal_sign") {
      const text = toUtf8String(params[0]);
      assert.ok(
        text.startsWith(
          "Sign in to Blackbook at " +
            new URL(base).host +
            "\nWallet: " +
            signer.address +
            "\n",
        ) || text.startsWith("Authorize Hinkal session\nSession ID: "),
      );
      assert.ok(!text.includes("can also be used to submit transactions"));
      return signer.signMessage(getBytes(params[0]));
    }
    throw Error("Unsupported wallet request");
  });
  await p.addInitScript(
    () => (window.ethereum = { request: window.requestTestWallet }),
  );
  p.on("requestfailed", (req) =>
    console.log(new URL(req.url()).pathname, req.failure()?.errorText),
  );
  await p.goto(base);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Demo mode");
  await click("Connect browser wallet");
  await p
    .getByText("Mainnet", { exact: true })
    .or(p.locator(".error"))
    .first()
    .waitFor();
  if (await p.locator(".error").count())
    throw Error(await p.locator(".error").first().innerText());
  await click("Send");
  await p.getByLabel("Recipient wallet").fill(Wallet.createRandom().address);
  await p.getByLabel("Amount in USDT").fill("1");
  await click("Review payment");
  await p.getByText(/Insufficient or stale/).waitFor();
  assert.ok(
    await p.getByRole("button", { name: "Authorize on mainnet" }).isDisabled(),
  );
  await click("Close");
  await click("Mainnet");
  await click("Disconnect");
  await p.getByText("Demo mode").waitFor();
  console.log(
    "Browser sign-in, live session, balance, quote, insufficient funds and disconnect passed.",
  );
} finally {
  await browser.close();
}

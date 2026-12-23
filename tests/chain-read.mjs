import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { getAddress } from "ethers";

const origin = new URL(
  process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
).origin;
const rpc =
  process.env.NEXT_PUBLIC_BSC_RPC || "https://bsc-dataseed.bnbchain.org";
const usdt = "0x55d398326f99059fF775485246999027B3197955";
const pool = "0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage();
  await p.goto(origin);
  assert.equal(new URL(p.url()).origin, origin);
  const results = await p.evaluate(
    async ({ rpc, usdt, pool }) => {
      const calls = [
        ["eth_chainId", []],
        ["eth_getCode", [pool, "latest"]],
        ["eth_call", [{ to: usdt, data: "0x313ce567" }, "latest"]],
        ["eth_gasPrice", []],
      ];
      const values = await Promise.all(
        calls.map(async ([method, params], i) => {
          const r = await fetch(rpc, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: i + 1, method, params }),
          });
          if (!r.ok) throw Error("RPC HTTP " + r.status);
          const { result, error } = await r.json();
          if (error) throw Error(error.message);
          return result;
        }),
      );
      const data = await (
        await fetch("https://api.hinkal.io/contract-addresses")
      ).json();
      return {
        chain: Number(values[0]),
        contractBytes: (values[1].length - 2) / 2,
        decimals: Number(values[2]),
        gasWei: Number(values[3]),
        hinkal: data.addresses["56"].hinkalAddress,
      };
    },
    { rpc, usdt, pool },
  );
  assert.equal(results.chain, 56);
  assert.equal(results.decimals, 18);
  assert.equal(getAddress(results.hinkal), pool);
  assert.ok(results.contractBytes > 0 && results.gasWei > 0);
  console.log(
    "Browser BNB RPC access, Hinkal address, deployed code and USDT decimals passed.",
    results,
  );
} finally {
  await browser.close();
}

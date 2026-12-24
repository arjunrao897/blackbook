// Public receipt verification only. No account, private endpoint or signature.
import assert from "node:assert/strict";
import { formatUnits, id } from "ethers";

const rpc = process.env.BSC_RPC_URL || "https://bsc-dataseed.bnbchain.org/";
const hash =
  "0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12";
const pool = "0x7cb60446d7635c68edf1c568cac74a1f98c1cfa4";
const token = "0x55d398326f99059ff775485246999027b3197955";
const transfer = id("Transfer(address,address,uint256)");

async function read(method, params) {
  const res = await fetch(rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15000),
  });
  assert(res.ok, `RPC HTTP ${res.status}`);
  const { error, result } = await res.json();
  assert(
    !error && result,
    `Missing result for ${method}. Check the BNB Chain RPC endpoint.`,
  );
  return result;
}

const chain = await read("eth_chainId", []);
assert.equal(Number(chain), 56, "Expected BNB Smart Chain mainnet");
const receipt = await read("eth_getTransactionReceipt", [hash]);
assert.equal(receipt.transactionHash.toLowerCase(), hash);
assert.equal(Number(receipt.blockNumber), 141165225);
assert.equal(Number(receipt.status), 1);
assert.equal(receipt.to.toLowerCase(), pool);
const movements = receipt.logs.filter(
  (log) => log.address.toLowerCase() === token && log.topics[0] === transfer,
);
assert.equal(movements.length, 1, "Expected a single public USDT movement");
const [fee] = movements;
assert.equal("0x" + fee.topics[1].slice(-40).toLowerCase(), pool);
assert.equal(
  "0x" + fee.topics[2].slice(-40).toLowerCase(),
  receipt.from.toLowerCase(),
);
assert.equal(BigInt(fee.data), 22539090924559671n);

console.log(
  "Confirmed Hinkal transaction on BNB Chain at block",
  Number(receipt.blockNumber),
);
console.log(
  "Only public USDT transfer was the relayer fee of",
  formatUnits(fee.data, 18),
  "USDT.",
);
console.log(
  "The private credit was checked separately in the affiliate wallet.",
);

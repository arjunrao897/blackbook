// Read public receipts only. No wallet, signing or private balance queries.
import assert from "node:assert/strict";
import { formatUnits, id, zeroPadValue } from "ethers";

const rpc = process.env.BSC_RPC_URL || "https://bsc-dataseed.bnbchain.org/";
const payouts = [
  {
    label: "Recorded demo",
    hash: "0x0bf73acb19c2029e51e23963c29b23614a63da6327b058c0222068563f022fe8",
    block: 141182402,
    fee: 22680027324181900n,
  },
  {
    label: "First funded test",
    hash: "0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12",
    block: 141165225,
    fee: 22539090924559671n,
  },
];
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
for (const { label, hash, block, fee } of payouts) {
  const tx = await read("eth_getTransactionByHash", [hash]);
  const receipt = await read("eth_getTransactionReceipt", [hash]);
  assert.equal(tx.hash.toLowerCase(), hash);
  assert.equal(receipt.transactionHash.toLowerCase(), hash);
  assert.equal(Number(tx.blockNumber), block);
  assert.equal(Number(receipt.blockNumber), block);
  assert.equal(tx.blockHash, receipt.blockHash);
  assert.equal(Number(receipt.status), 1);
  assert.equal(tx.to.toLowerCase(), pool);
  assert.equal(receipt.to.toLowerCase(), pool);
  assert.equal(tx.from.toLowerCase(), receipt.from.toLowerCase());
  assert.equal(BigInt(tx.value), 0n);
  assert.equal(tx.input.slice(0, 10).toLowerCase(), "0x50fe69df");
  const movements = receipt.logs.filter(
    (log) => log.topics[0]?.toLowerCase() === transfer,
  );
  assert.equal(movements.length, 1, "Expected a single Transfer event");
  const [movement] = movements;
  assert.equal(movement.address.toLowerCase(), token);
  assert.equal(movement.topics.length, 3);
  assert.equal(movement.topics[1].toLowerCase(), zeroPadValue(pool, 32));
  assert.equal(movement.topics[2].toLowerCase(), zeroPadValue(tx.from, 32));
  assert.equal(BigInt(movement.data), fee);
  console.log(
    `${label} — BNB Chain block ${block}, Hinkal relay fee ${formatUnits(fee, 18)} USDT`,
  );
}
console.log(
  "Public receipts verify the relay calls and fees. Check the recipient’s private credit separately.",
);

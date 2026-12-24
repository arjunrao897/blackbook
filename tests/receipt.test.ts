import assert from "node:assert/strict";
import test from "node:test";
import { id, toBeHex, zeroPadValue, type Provider } from "ethers";
import { blank, token, unit, type Entry } from "../lib/ledger";
import { verifyPayoutReceipt } from "../lib/receipt";
import { pool } from "../lib/wallet";

const hash = "0x" + "ab".repeat(32);
const uppercase = "0x" + "AB".repeat(32);
const other = "0x" + "cc".repeat(32);
const relayer = "0x" + "ba".repeat(20);
const blockTime = Date.UTC(2026, 11, 24, 8, 11, 19);

function fixture() {
  const entry: Entry = {
    id: "payout",
    name: "Affiliate",
    address: "0x" + "12".repeat(20),
    kind: "Payout",
    amount: 150,
    fee: 3,
    at: blockTime - 4000,
    status: "Pending",
    events: ["event"],
  };
  const book = blank();
  book.entries.push(entry);
  const block = { hash: other, timestamp: blockTime / 1000 };
  const network = { chainId: 56n };
  const tx = {
    hash,
    blockHash: block.hash,
    blockNumber: 141182402,
    to: pool,
    from: relayer,
    chainId: 56n,
    value: 0n,
    data: "0x50fe69df" + "00".repeat(32),
  };
  const fee = {
    address: token,
    topics: [
      id("Transfer(address,address,uint256)"),
      zeroPadValue(pool, 32),
      zeroPadValue(relayer, 32),
    ],
    data: toBeHex(22680027324181900n, 32),
    removed: false,
  };
  const receipt = {
    ...tx,
    logs: [fee, { ...fee, address: pool, topics: [other] }],
    status: 1,
    confirmations: async () => 3,
  };
  const reader = {
    getNetwork: async () => network,
    getTransaction: async () => tx,
    getTransactionReceipt: async () => receipt,
    getBlock: async () => block,
  };
  function check(input = hash, t = entry) {
    return verifyPayoutReceipt(reader as unknown as Provider, book, t, input);
  }
  return { book, entry, block, network, tx, fee, receipt, reader, check };
}

test("receipt verification reads exact USDT fees and never modifies the ledger", async () => {
  const { check, entry, book } = fixture();
  const evidence = {
    hash,
    feeUsdt: "0.0226800273241819",
    blockNumber: 141182402,
    blockTime,
    confirmations: 3,
  };
  const before = structuredClone(book);
  assert.deepEqual(await check(" " + uppercase + " "), evidence);
  assert.deepEqual(book, before);
  entry.hash = hash;
  for (const status of ["Submitted", "Confirmed"] as const) {
    entry.status = status;
    assert.deepEqual(await check(), evidence);
  }
});

test("malformed, conflicting and stale records are declined before RPC lookup", async () => {
  const { check, reader, entry, book } = fixture();
  reader.getNetwork = async () => {
    throw Error("unexpected RPC");
  };
  await assert.rejects(check("0x1"), /original/);
  await assert.rejects(check("z".repeat(66)), /original/);
  await assert.rejects(check(hash, { ...entry, amount: 50 }), /changed/);
  await assert.rejects(check(hash, { ...entry, events: ["other"] }), /changed/);
  book.entries.push({ ...entry, id: "another", hash: uppercase });
  await assert.rejects(check(), /already linked/);
  book.entries.pop();
  entry.hash = other;
  await assert.rejects(check(), /different transaction/);
  entry.hash = undefined;
  entry.status = "Failed";
  await assert.rejects(check(), /unavailable/);
  entry.status = "Pending";
  entry.kind = "Withdrawal";
  await assert.rejects(check(), /unavailable/);
});

test("require the correct mainnet call, successful receipt, confirmations and block time", async () => {
  const invalid: Array<(f: ReturnType<typeof fixture>) => void> = [
    ({ network }) => {
      network.chainId = 97n;
    },
    ({ tx }) => {
      tx.chainId = 97n;
    },
    ({ tx }) => {
      tx.to = token;
    },
    ({ tx }) => {
      tx.hash = other;
    },
    ({ tx }) => {
      tx.data = "0xa9059cbb";
    },
    ({ tx }) => {
      tx.value = 1n;
    },
    ({ receipt }) => {
      receipt.to = token;
    },
    ({ receipt }) => {
      receipt.from = pool;
    },
    ({ receipt }) => {
      receipt.hash = other;
    },
    ({ receipt }) => {
      receipt.status = 0;
    },
    ({ receipt }) => {
      receipt.confirmations = async () => 2;
    },
    ({ block }) => {
      block.hash = hash;
    },
    ({ block }) => {
      block.timestamp += 901;
    },
    ({ block }) => {
      block.timestamp -= 66;
    },
  ];
  for (const change of invalid) {
    const f = fixture();
    change(f);
    await assert.rejects(
      f.check(),
      /mainnet|relayed|succeed|confirmations|time/,
      change.toString(),
    );
  }
});

test("only one public token movement matching a bounded relay fee is accepted", async () => {
  const invalid: Array<(f: ReturnType<typeof fixture>) => void> = [
    ({ fee }) => {
      fee.removed = true;
    },
    ({ fee }) => {
      fee.address = pool;
    },
    ({ fee }) => {
      fee.topics[1] = zeroPadValue(relayer, 32);
    },
    ({ fee }) => {
      fee.topics[2] = zeroPadValue(pool, 32);
    },
    ({ fee }) => {
      fee.data = "0x01";
    },
    ({ fee }) => {
      fee.data = toBeHex(0n, 32);
    },
    ({ fee }) => {
      fee.data = toBeHex(3n * unit + 1n, 32);
    },
    ({ receipt }) => {
      receipt.logs.shift();
    },
    ({ receipt, fee }) => {
      receipt.logs.push({ ...fee, address: relayer });
    },
  ];
  for (const change of invalid) {
    const f = fixture();
    change(f);
    await assert.rejects(f.check(), /fee/, change.toString());
  }
});

test("RPC problems keep a payout reserved and do not expose internal errors", async () => {
  const { check, reader, entry } = fixture();
  reader.getTransaction = async () => {
    throw Error("sensitive RPC details");
  };
  await assert.rejects(
    check(),
    /^Error: BNB Chain lookup failed.*without resending\.$/,
  );
  assert.equal(entry.status, "Pending");
  assert.equal(entry.hash, undefined);
});

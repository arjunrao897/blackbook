import test from "node:test";
import assert from "node:assert/strict";
import { Wallet, verifyTypedData } from "ethers";
import {
  cents,
  example,
  outstanding,
  readCsv,
  sample,
  reserve,
  total,
  unit,
  type Entry,
} from "../lib/ledger";
import { charge, operation } from "../lib/wallet";
test("money and demo accounting", () => {
  for (const v of ["-2", "4.321", "1e4", "NaN", "0"])
    assert.throws(() => cents(v));
  const book = example();
  assert.equal(total(book.entries), 12845075);
  assert.equal(outstanding(book).filter((r) => r.p.verified).length, 4);
  assert.equal(charge(200, { flat: "20000000000000000", bps: 25, at: 0 }), 3);
});
test("reject invalid events, excess reversals and duplicate imports", () => {
  const b = example();
  const { rows } = readCsv(b, "jan", sample);
  assert.equal(rows[0].share, 18375);
  b.events.push(...rows);
  assert.equal(readCsv(b, "feb", sample).errors.length, 2);
  assert.equal(
    readCsv(b, "feb", sample.split("\n")[0] + "\nb,nova,1,2\na,unknown,1,0")
      .errors.length,
    2,
  );
});
test("a submitted or pending payout cannot be paid again, held partners blocked", () => {
  const b = example();
  for (const r of outstanding(b)) {
    const e: Entry = {
      ...b.entries[0],
      name: r.p.name,
      address: r.p.address,
      events: r.rows.map((r) => r.id),
      amount: r.amount,
      status: "Pending",
    };
    if (!r.p.verified) {
      assert.throws(() => reserve(b, e));
      continue;
    }
    const paid = reserve(b, { ...e, id: "test" });
    assert.throws(() => reserve(paid, { ...e, id: "other" }));
  }
});
test("typed data binds chain, amount, recipient and fee", async () => {
  const wallet = Wallet.createRandom();
  const domain = { name: "Hinkal Enclave", chainId: 56 };
  const t = example().entries[0];
  const { types, body, value } = operation(
    t,
    { flat: "11000", bps: 10, at: 0 },
    "session",
    "nonce",
  );
  assert.equal(body.amounts[0], String(BigInt(t.amount) * unit));
  const signature = await wallet.signTypedData(domain, types, value);
  assert.equal(
    verifyTypedData(domain, types, value, signature),
    wallet.address,
  );
  assert.equal(body.recipientAddress, t.address);
  assert.equal(body.feeAmount, "11000");
});
test("per-operation body is signed and sent without session header, using a mock relay", async () => {
  const { Hinkal } = await import("../lib/wallet");
  const { JsonRpcProvider } = await import("ethers");
  const provider = new JsonRpcProvider("http://127.0.0.1:1", 56, {
    staticNetwork: true,
  });
  const wallet = Wallet.createRandom().connect(provider);
  const h = new Hinkal(wallet, wallet.address);
  const previous = globalThis.fetch;
  let broadcasts = 0;
  const simulatedHash = "0x" + "a".repeat(64);
  globalThis.fetch = async (url, options) => {
    const path = new URL(String(url)).pathname;
    const header = new Headers(options?.headers).get(
      "x-hinkal-request-signature",
    );
    if (path === "/balance") {
      assert.equal(header?.length, 128);
      return Response.json({
        success: true,
        balances: [
          {
            chainId: 56,
            tokenAddress: (await import("../lib/ledger")).token,
            balance: String(100000000n * unit),
          },
        ],
      });
    }
    assert.equal(path, "/transfer");
    assert.equal(header, null);
    const body = JSON.parse(String(options?.body));
    assert.equal(body.signature.length, 132);
    assert.equal(body.recipientAddress, example().entries[0].address);
    return Response.json({
      success: true,
      nonce: body.nonce,
      txHash: simulatedHash,
    });
  };
  try {
    const result = await h.send(
      example().entries[0],
      { flat: "1100", bps: 10, at: Date.now() },
      () => broadcasts++,
      async () => {},
    );
    assert.equal(result, simulatedHash);
    assert.equal(broadcasts, 1);
  } finally {
    globalThis.fetch = previous;
    provider.destroy();
  }
});

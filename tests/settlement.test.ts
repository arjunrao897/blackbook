import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Wallet, JsonRpcProvider } from "ethers";
import {
  blank,
  readCsv,
  reserve,
  outstanding,
  token,
  unit,
  type Entry,
} from "../lib/ledger";
import { Hinkal, WorkspaceConflict, signingQuotaError } from "../lib/wallet";
import { finishEntry } from "../lib/settlement";
import { recoverablePayout, releaseUnsigned } from "../lib/payout-recovery";

const owner = Wallet.createRandom().address;
function fixture() {
  const b = blank();
  const p = {
    id: "affiliate_b",
    name: "Affiliate B",
    address: Wallet.createRandom().address,
    rate: 1000,
    verified: true,
  };
  b.partners.push(p);
  b.events = readCsv(
    b,
    "Test",
    "event_id,partner_id,fees,reversals\naff-test-001,affiliate_b,5.00,0",
  ).rows;
  const t: Entry = {
    id: randomUUID(),
    kind: "Payout",
    name: p.name,
    address: p.address,
    amount: 50,
    fee: 3,
    status: "Pending",
    at: Date.now(),
    events: [b.events[0].id],
  };
  const book = reserve(b, t);
  book.version = 4;
  return { book, t };
}
test("release only a reviewed unsigned payout once, preserving its event and audit record", (t) => {
  const { book, t: entry } = fixture();
  const old = process.env.BLACKBOOK_UNSIGNED_PAYOUT;
  t.after(() => {
    if (old) process.env.BLACKBOOK_UNSIGNED_PAYOUT = old;
    else delete process.env.BLACKBOOK_UNSIGNED_PAYOUT;
  });
  delete process.env.BLACKBOOK_UNSIGNED_PAYOUT;
  assert.equal(recoverablePayout(owner, book), undefined);
  process.env.BLACKBOOK_UNSIGNED_PAYOUT = createHash("sha256")
    .update([owner.toLowerCase(), entry.id, 50].join(":"))
    .digest("hex");
  assert.equal(recoverablePayout(owner, book), entry.id);
  assert.equal(outstanding(book).length, 0);
  assert.equal(releaseUnsigned(owner, book, "wrong"), undefined);
  assert.equal(releaseUnsigned("other", book, entry.id), undefined);
  for (const patch of [
    { hash: "0xabc" },
    { status: "Submitted" as const },
    { amount: 51 },
    { events: [] },
  ]) {
    assert.equal(
      recoverablePayout(owner, { ...book, entries: [{ ...entry, ...patch }] }),
      undefined,
    );
  }
  assert.equal(
    recoverablePayout(owner, {
      ...book,
      entries: [entry, { ...entry, id: randomUUID() }],
    }),
    undefined,
  );
  const released = releaseUnsigned(owner, book, entry.id)!;
  assert.equal(released.entries[0].status, "Failed");
  assert.equal(outstanding(released)[0].amount, 50);
  assert.equal(released.events.length, 1);
  assert.equal(releaseUnsigned(owner, released, entry.id), undefined);
  assert.equal(
    outstanding(reserve(released, { ...entry, id: randomUUID() })).length,
    0,
  );
});

test("a 409 merges only the payment result and refuses an altered or submitted record", async () => {
  const { book, t } = fixture();
  const hash = "0x" + "f".repeat(64);
  for (const result of [hash, undefined]) {
    let saves = 0;
    const updated = await finishEntry(
      book,
      t,
      result,
      async (b) => {
        if (++saves === 1) throw new WorkspaceConflict();
        return { ...b, version: b.version + 1 };
      },
      async () => ({ ...book, version: 5, name: "Other tab" }),
    );
    assert.equal(saves, 2);
    assert.equal(updated.version, 6);
    assert.equal(updated.name, "Other tab");
    assert.equal(updated.entries[0].hash, result);
    assert.equal(updated.entries[0].status, result ? "Submitted" : "Failed");
  }
  await assert.rejects(
    finishEntry(
      book,
      t,
      undefined,
      async () => {
        throw new WorkspaceConflict();
      },
      async () => ({ ...book, entries: [{ ...t, hash, status: "Submitted" }] }),
    ),
    /record changed/,
  );
});

test("quota refusal never reserves or relays, conflicts stop the relay, uncertain submissions stay reserved", async (ctx) => {
  const { book, t } = fixture();
  const provider = new JsonRpcProvider("http://127.0.0.1:1", 56, {
    staticNetwork: true,
  });
  const signer = Wallet.createRandom().connect(provider);
  const original = globalThis.fetch;
  ctx.after(() => {
    globalThis.fetch = original;
    provider.destroy();
  });
  const h = new Hinkal(signer, signer.address);
  const quote = { flat: "20000000000000000", bps: 10, at: Date.now() };
  const log: string[] = [];
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === "/balance")
      return Response.json({
        success: true,
        balances: [
          { tokenAddress: token, chainId: 56, balance: String(97n * unit) },
        ],
      });
    log.push(path);
    throw Error("Relay response lost");
  };
  const failure = new Error("Signing failed", {
    cause: new Error(
      "429 Signing is disabled because your organization is over its allotted quota.",
    ),
  });
  ctx.mock.method(signer, "signTypedData", async () => {
    log.push("rejected");
    throw failure;
  });
  await assert.rejects(
    h.send(
      t,
      quote,
      () => log.push("broadcast"),
      async () => {
        log.push("reserve");
      },
    ),
    signingQuotaError,
  );
  assert.deepEqual(log, ["rejected"]);
  ctx.mock.restoreAll();
  await assert.rejects(
    h.send(
      t,
      quote,
      () => log.push("broadcast"),
      async () => {
        throw new WorkspaceConflict();
      },
    ),
    WorkspaceConflict,
  );
  assert.deepEqual(log, ["rejected"]);
  await assert.rejects(
    h.send(
      t,
      quote,
      () => log.push("broadcast"),
      async () => {
        log.push("reserved");
      },
    ),
    /Relay response lost/,
  );
  assert.deepEqual(log, ["rejected", "reserved", "broadcast", "/transfer"]);
  assert.equal(outstanding(book).length, 0);
});

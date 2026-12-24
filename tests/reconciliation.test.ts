import assert from "node:assert/strict";
import test from "node:test";
import type { Provider } from "ethers";
import {
  blank,
  outstanding,
  readCsv,
  reserve,
  type Entry,
} from "../lib/ledger";
import {
  pendingPayout,
  applyMatch,
  refreshEntries,
  preservesMatches,
} from "../lib/reconciliation";
import { finishEntry } from "../lib/settlement";
import { pool, RetryableSave } from "../lib/wallet";

const evidence = {
  hash: "0x" + "ab".repeat(32),
  blockNumber: 500,
  confirmations: 3,
  blockTime: 140000,
  feeUsdt: "0.0225",
};
function fixture() {
  const book = blank();
  const partner = {
    name: "Affiliate",
    id: "a",
    rate: 1000,
    address: "0x" + "2".repeat(40),
    verified: true,
  };
  book.partners.push(partner);
  book.events = readCsv(
    book,
    "sample",
    "event_id,partner_id,fees,reversals\na1,a,14.90,0\na2,a,0.10,0",
  ).rows;
  const entry: Entry = {
    id: "p1",
    kind: "Payout",
    name: partner.name,
    address: partner.address,
    at: 136000,
    status: "Pending",
    amount: 150,
    fee: 3,
    events: ["a1", "a2"],
  };
  return { book: reserve(book, entry), entry };
}
test("matching is ledger-only, owner-attested and preserves the reserved events and other records", () => {
  const { book, entry } = fixture();
  const initial = structuredClone(book);
  assert.throws(
    () => applyMatch(book, "p1", evidence, false),
    /private credit/,
  );
  const result = applyMatch(book, "p1", evidence, true);
  assert.equal(result.entries[0].status, "Confirmed");
  assert.equal(result.entries[0].hash, evidence.hash);
  assert.ok(result.entries[0].reconciledAt);
  assert.equal(result.entries[0].relayFeeUsdt, evidence.feeUsdt);
  assert.deepEqual(book, initial);
  assert.deepEqual(result.events, book.events);
  assert.deepEqual(outstanding(result), []);
  assert.throws(
    () => applyMatch(result, "p1", evidence, true),
    /cannot be matched/,
  );
  assert.equal(preservesMatches(book, result), false);
  assert.equal(preservesMatches(result, { ...result, name: "Updated" }), true);
  assert.equal(preservesMatches(result, book), false);
  assert.equal(preservesMatches(result, { ...result, entries: [] }), false);
  book.entries.push({
    ...entry,
    id: "other",
    events: [],
    hash: evidence.hash.toUpperCase(),
  });
  assert.throws(() => applyMatch(book, "p1", evidence, true), /already linked/);
});
test("refuse mismatched totals, duplicate reservations and missing events", () => {
  for (const patch of [
    { amount: 149 },
    { events: ["a1", "a1"] },
    { events: ["none"] },
    { events: [] },
    { hash: evidence.hash },
    { status: "Failed" as const },
  ]) {
    const { book, entry } = fixture();
    book.entries[0] = { ...entry, ...patch };
    assert.throws(() => pendingPayout(book, "p1"));
  }
  const { book, entry } = fixture();
  book.entries.push({ ...entry, id: "p2" });
  assert.throws(() => pendingPayout(book, "p1"));
});
test("a lost success response reloads the recorded hash without another write or signature", async () => {
  const { book, entry } = fixture();
  let writes = 0;
  const recorded = {
    ...book,
    version: 1,
    entries: [{ ...entry, hash: evidence.hash, status: "Submitted" as const }],
  };
  const updated = await finishEntry(
    book,
    entry,
    evidence.hash,
    async () => {
      writes++;
      throw new RetryableSave();
    },
    async () => recorded,
  );
  assert.equal(writes, 1);
  assert.deepEqual(updated, recorded);
});
test("refresh isolates lookup errors, keeps unlinked payouts locked and updates known receipts only", async () => {
  const { book, entry } = fixture();
  const h = (i: number) => "0x" + String(i).repeat(64);
  const rows = [1, 2, 3, 4, 5, 6].map((i) => ({
    ...entry,
    id: String(i),
    events: [],
    kind: "Withdrawal" as const,
    hash: h(i),
    status: "Submitted" as const,
  }));
  book.entries.push(...rows);
  const provider = {
    getTransactionReceipt: async (hash: string) => {
      if (hash === h(1)) throw Error("timeout");
      if (hash === h(2)) return null;
      return {
        hash,
        to: hash === h(6) ? entry.address : pool,
        status: hash === h(3) ? 0 : 1,
        confirmations: async () => (hash === h(4) ? 2 : 3),
      };
    },
  } as unknown as Provider;
  const result = await refreshEntries(book, provider);
  assert.equal(result.unchecked, 1);
  assert.deepEqual(
    result.book.entries.map((e) => e.status),
    [
      "Pending",
      "Submitted",
      "Submitted",
      "Failed",
      "Submitted",
      "Confirmed",
      "Submitted",
    ],
  );
  assert.deepEqual(outstanding(result.book), []);
});

test("new snapshots cannot alter booked fees, release a confirmed payment or reassign its transaction", () => {
  const { book, entry } = fixture();
  const submitted = {
    ...book,
    entries: [{ ...entry, hash: evidence.hash, status: "Submitted" as const }],
  };
  const confirmed = {
    ...book,
    entries: [
      {
        ...submitted.entries[0],
        status: "Confirmed" as const,
        relayFeeUsdt: evidence.feeUsdt,
      },
    ],
  };
  assert.equal(preservesMatches(book, submitted), true);
  assert.equal(preservesMatches(submitted, confirmed), true);
  assert.equal(
    preservesMatches(book, { ...book, events: [...book.events.slice(1)] }),
    false,
  );
  assert.equal(
    preservesMatches(submitted, {
      ...confirmed,
      entries: [{ ...confirmed.entries[0], hash: "0x" + "a".repeat(64) }],
    }),
    false,
  );
  assert.equal(
    preservesMatches(confirmed, {
      ...confirmed,
      entries: [{ ...confirmed.entries[0], status: "Failed" }],
    }),
    false,
  );
  assert.equal(
    preservesMatches(confirmed, {
      ...confirmed,
      entries: [
        ...confirmed.entries,
        { ...confirmed.entries[0], id: "another" },
      ],
    }),
    false,
  );
  assert.equal(
    preservesMatches(confirmed, { ...confirmed, entries: [] }),
    false,
  );
  assert.equal(
    preservesMatches(book, {
      ...book,
      entries: [{ ...entry, status: "Failed" }],
    }),
    true,
  );
});

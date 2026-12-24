import assert from "node:assert/strict";
import test from "node:test";
import {
  blank,
  commissionBreakdown,
  commissionCarry,
  displayEvent,
  outstanding,
  readCsv,
  reserve,
  type Book,
  type Entry,
} from "../lib/ledger";

const header = "event_id,partner_id,fees,reversals\n";

function workspace() {
  const b = blank();
  b.partners = ["a", "b"].map((id) => ({
    id,
    name: id.toUpperCase(),
    address: "0x" + id.repeat(40),
    rate: 1000,
    verified: true,
  }));
  return b;
}

function add(b: Book, rows: string) {
  const preview = readCsv(b, "test", header + rows);
  assert.deepEqual(preview.errors, []);
  b.events.push(...preview.rows);
  return preview;
}

function payout(b: Book, id: string, status: Entry["status"]) {
  const due = outstanding(b)[0];
  return reserve(b, {
    id,
    status,
    kind: "Payout",
    name: due.p.name,
    address: due.p.address,
    amount: due.amount,
    fee: 3,
    events: due.rows.map((row) => row.id),
    at: 1,
  });
}

test("100 small trades match one 19 USDT aggregate at a 10% share", () => {
  const all = workspace();
  const result = add(
    all,
    Array.from({ length: 100 }, (_, i) => i + ",a,0.19,0").join("\n"),
  );
  assert.equal(result.amount, 190);
  assert.equal(result.amount, add(workspace(), "aggregate,a,19,0").amount);
  assert.deepEqual(result.carry, []);
  assert.equal(outstanding(all)[0].amount, 190);
  assert.deepEqual(displayEvent(result.rows[0]), {
    fees: "0.19",
    reversal: "0.00",
    share: "0.019",
    rate: "10",
  });
  assert.deepEqual(commissionCarry(all), []);
});

test("sub-cent commissions accrue per partner, including across rate changes", () => {
  const b = workspace();
  const first = add(b, "1,a,0.05,0\n2,b,0.05,0");
  assert.equal(first.amount, 0);
  assert.deepEqual(first.carry, [
    { partner: "a", amount: "0.005" },
    { partner: "b", amount: "0.005" },
  ]);
  assert.equal(outstanding(b).length, 0);
  b.partners[0].rate = 2000;
  const second = add(b, "3,a,0.025,0");
  assert.equal(second.amount, 1);
  assert.deepEqual(second.carry, []);
  const due = outstanding(b);
  assert.equal(due.length, 1);
  assert.equal(due[0].amount, 1);
  assert.deepEqual(
    due[0].rows.map((r) => r.rate),
    [1000, 2000],
  );
  assert.deepEqual(commissionCarry(b), [{ partner: "b", amount: "0.005" }]);
  const persisted: Book = JSON.parse(JSON.stringify(b));
  assert.deepEqual(commissionCarry(persisted), commissionCarry(b));
  assert.equal(add(persisted, "4,b,0.05,0").amount, 1);
  assert.deepEqual(commissionCarry(persisted), []);
});

test("retained fractions survive pending, paid and failed reservations without double credit", () => {
  const b = workspace();
  const first = add(b, "1,a,0.19,0");
  assert.match(
    commissionBreakdown(first.rows),
    /Carried forward · −0.009 USDT/,
  );
  const pending = payout(b, "pending", "Pending");
  assert.deepEqual(outstanding(pending), []);
  assert.equal(
    readCsv(pending, "again", header + "1,a,0.19,0").errors.length,
    1,
  );
  const second = add(pending, "2,a,0.01,0");
  assert.match(
    commissionBreakdown(second.rows),
    /Prior carry applied · \+0.009 USDT/,
  );
  assert.deepEqual(
    outstanding(pending)[0].rows.map((r) => r.id),
    ["2"],
  );
  assert.equal(second.amount, 1);
  const paid = payout(pending, "paid", "Confirmed");
  assert.deepEqual(outstanding(paid), []);
  paid.entries[1].status = "Failed";
  assert.equal(outstanding(paid)[0].amount, 1);
  assert.deepEqual(
    outstanding(paid)[0].rows.map((r) => r.id),
    ["1"],
  );
  const retried = payout(paid, "retried", "Submitted");
  assert.deepEqual(outstanding(retried), []);
  assert.equal(add(retried, "3,a,0.09,0").amount, 0);
  assert.equal(add(retried, "4,a,0.01,0").amount, 1);
  assert.deepEqual(commissionCarry(retried), []);
});

test("preserve 18 input decimals, four rate digits and exact reversals through serialization", () => {
  const b = workspace();
  b.partners[0].rate = 1;
  const first = add(
    b,
    "small,a,999999999.000000000000000002,999999999.000000000000000001",
  );
  const row = JSON.parse(JSON.stringify(first.rows[0]));
  assert.deepEqual(displayEvent(row), {
    fees: "999,999,999.000000000000000002",
    reversal: "999,999,999.000000000000000001",
    rate: "0.01",
    share: "0.0000000000000000000001",
  });
  assert.equal(first.amount, 0);
  assert.deepEqual(commissionCarry(b), [
    { partner: "a", amount: "0.0000000000000000000001" },
  ]);
  assert.equal(add(b, "cross,a,99.999999999999999999,0").amount, 1);
  assert.deepEqual(commissionCarry(b), []);
});

test("legacy events and payouts keep their original amounts; fractions only accrue for new rows", () => {
  const b = workspace();
  b.events.push({
    id: "old",
    partner: "a",
    source: "old",
    rate: 1000,
    fees: 19,
    reversal: 0,
    share: 1,
  });
  assert.equal(displayEvent(b.events[0]).legacyRounded, true);
  assert.match(commissionBreakdown(b.events), /0.01 \(legacy rounding\)/);
  const old = JSON.stringify(b.events);
  const pending = payout(b, "old-payout", "Pending");
  assert.equal(add(pending, "new,a,0.01,0").amount, 0);
  assert.equal(JSON.stringify([pending.events[0]]), old);
  assert.deepEqual(commissionCarry(pending), [
    { partner: "a", amount: "0.001" },
  ]);
  assert.equal(pending.entries[0].amount, 1);
  assert.deepEqual(outstanding(pending), []);
  pending.entries[0].status = "Failed";
  assert.equal(outstanding(pending)[0].amount, 1);
});

test("reject duplicate, malformed, oversized, zero and fully reversed events without changing accruals", () => {
  const b = workspace();
  add(b, "old,a,0.09,0");
  const before = JSON.stringify(b);
  const result = readCsv(
    b,
    "test",
    header +
      [
        "old,a,0.01,0",
        "1,a,0.05,0.050000000000000001",
        "2,a,1e2,0",
        "3,a,1.0000000000000000001,0",
        "4,a,0,0",
        "5,a,-1,0",
        "6,a,1,1",
        "7,a,1234567890,0",
        "8,a,1,-1",
        "9,a,0.01,0",
        "9,a,0.01,0",
      ].join("\n"),
  );
  assert.equal(result.errors.length, 10);
  assert.equal(result.amount, 1);
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.carry, []);
  assert.equal(JSON.stringify(b), before);
  b.partners[0].rate = 10000;
  const rows = Array.from(
    { length: 500 },
    (_, i) => i + ",a,999999999.999999999999999999,0",
  );
  assert.throws(
    () => readCsv(b, "test", header + rows.join("\n") + "\nmore,a,1,0"),
    /1–500/,
  );
  const big = add(b, rows.join("\n"));
  assert.equal(big.amount, 50_000_000_000_000);
  assert(Number.isSafeInteger(big.amount));
  assert(Buffer.byteLength(JSON.stringify(b)) < 2000000);
});

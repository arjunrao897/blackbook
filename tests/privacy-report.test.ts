import test from "node:test";
import assert from "node:assert/strict";
import type { Entry } from "../lib/ledger";
import { payoutReport, redactedReport } from "../lib/privacy-report";

const evidence = {
  hash: "0x" + "b".repeat(64),
  blockNumber: 92837461,
  feeUsdt: "0.024539090924559671",
};
const payout: Entry = {
  id: "reference-765",
  name: "Example Partners <script>alert(1)</script>",
  kind: "Payout",
  address: "0x" + "a".repeat(40),
  at: 1980023619041,
  amount: 812345,
  fee: 3,
  hash: evidence.hash,
  status: "Confirmed",
  events: ["secret-event-765"],
  breakdown: "sensitive rate",
  failure: "sensitive incident",
  reconciledAt: 1980023657891,
};

test("privacy evidence only applies to the matching, confirmed mainnet payout", () => {
  const report = payoutReport(payout, false, evidence);
  assert.equal(report.checked?.feeUsdt, evidence.feeUsdt);
  assert.match(report.summary, /cannot verify the private credit/);
  assert.match(report.review!, /owner manually matched/);
  assert.equal(
    payoutReport({ ...payout, reconciledAt: undefined }, false, evidence)
      .review,
    undefined,
  );
  assert.equal(payoutReport(payout, false).checked, undefined);
  for (const invalid of [
    { ...evidence, hash: "0x" + "f".repeat(64) },
    { ...evidence, feeUsdt: "0.0" },
    { ...evidence, feeUsdt: "1.0 USDT" },
    { ...evidence, blockNumber: 0 },
  ]) {
    assert.equal(payoutReport(payout, false, invalid).checked, undefined);
  }
  assert.equal(
    payoutReport({ ...payout, hash: "invalid" }, false, evidence).hash,
    undefined,
  );
  assert.equal(
    payoutReport({ ...payout, kind: "Withdrawal" }, false, evidence).checked,
    undefined,
  );
});

test("a demo, uncertain or failed payout never reports a verified receipt", () => {
  const demo = payoutReport(payout, true, evidence);
  assert.equal(demo.hash, undefined);
  assert.equal(demo.checked, undefined);
  assert.equal(demo.review, undefined);
  assert.match(demo.summary, /Simulated/);
  for (const status of ["Pending", "Submitted", "Failed"] as const) {
    const report = payoutReport({ ...payout, status }, false, evidence);
    assert.equal(report.checked, undefined);
    assert.equal(report.review, undefined);
    assert.match(
      report.summary,
      status === "Failed" ? /failed attempt/ : /Do not resend/,
    );
  }
});

test("the offline report uses fixed copy and omits all payment data and external resources", () => {
  const file = redactedReport(payout, false, evidence);
  for (const expected of [
    "Receipt checked",
    "Trading platform",
    "Affiliate",
    "Public on BNB Chain",
    "Deposits and withdrawals are public",
    "default-src 'none'",
  ]) {
    assert.ok(file.includes(expected));
  }
  for (const sensitive of [
    "Example Partners",
    "<script",
    "sensitive",
    payout.address,
    payout.id,
    payout.hash!,
    payout.events![0],
    String(payout.at),
    String(payout.reconciledAt),
    String(payout.amount),
    "8,123.45",
    evidence.feeUsdt,
    String(evidence.blockNumber),
    "href=",
    "src=",
    "https:",
    "http:",
  ]) {
    assert.ok(!file.includes(sensitive));
  }
  const alternative = {
    ...payout,
    id: "other",
    amount: 14253,
    address: "other",
    hash: "0x" + "c".repeat(64),
    at: 1,
  };
  assert.equal(
    file,
    redactedReport(alternative, false, {
      hash: alternative.hash,
      blockNumber: 67,
      feeUsdt: "0.001",
    }),
  );
  assert.match(redactedReport(payout, true, evidence), /Simulated/);
});

import { getAddress, ZeroAddress } from "ethers";
import Papa from "papaparse";
import { allocateCommission, carryAmounts, carryByPartner } from "./commission";
export {
  commissionBreakdown,
  commissionCarry,
  displayEvent,
} from "./commission";

export type Partner = {
  id: string;
  name: string;
  address: string;
  rate: number;
  verified: boolean;
  previous?: string;
};
export type Entry = {
  id: string;
  name: string;
  address: string;
  kind: "Payout" | "Deposit" | "Withdrawal" | "Transfer" | "Invoice";
  status: "Completed" | "Pending" | "Submitted" | "Confirmed" | "Failed";
  amount: number;
  fee: number;
  at: number;
  hash?: string;
  reconciledAt?: number;
  relayFeeUsdt?: string;
  failure?: string;
  events?: string[];
  breakdown?: string;
  invoice?: string;
};
export type FeeEvent = {
  id: string;
  source: string;
  partner: string;
  fees: number;
  reversal: number;
  rate: number;
  // Allocated whole cents. The optional strings preserve sub-cent precision
  // in JSON without changing the denomination of existing ledger fields.
  share: number;
  feeUnits?: string;
  reversalUnits?: string;
  carryAfter?: string;
};
export type Invoice = {
  id: string;
  name: string;
  description: string;
  due: string;
  amount: number;
  paid?: string;
  vault?: { address: string; expires: number };
};
export type Book = {
  name: string;
  partners: Partner[];
  events: FeeEvent[];
  entries: Entry[];
  invoices: Invoice[];
  version: number;
};
export const usd = (n: number) =>
  (n / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const fmtDate = (at: number) =>
  new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export const brief = (s: string) => s.slice(0, 6) + "…" + s.slice(-4);
export const token = "0x55d398326f99059fF775485246999027B3197955";
export const unit = 10n ** 16n;
export const incoming = (t: Entry) =>
  t.kind === "Deposit" || t.kind === "Invoice";
export function address(s: string) {
  let a: string;
  try {
    a = getAddress(s.trim());
  } catch {
    throw Error(
      "Enter a valid BNB Smart Chain wallet address. Copy the full address starting with 0x and check the capitalization.",
    );
  }
  if (a === ZeroAddress || a === token)
    throw Error("Choose a valid recipient wallet.");
  return a;
}
export function cents(s: string, allowZero = false) {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s.trim()))
    throw Error("Enter up to 9 digits and 2 decimals.");
  const n = Math.round(Number(s) * 100);
  if (!n && !allowZero) throw Error("Enter an amount above zero.");
  return n;
}
export function total(entries: Entry[]) {
  return entries.reduce(
    (a, t) =>
      a +
      (t.status === "Completed"
        ? (incoming(t) ? t.amount : -t.amount) - t.fee
        : 0),
    0,
  );
}
export const sample =
  "event_id,partner_id,fees,reversals\ntrade-001,nova,1250.00,25.00\ntrade-002,atlas,4200.00,0.00";
export function readCsv(book: Book, source: string, text: string) {
  const parsed = Papa.parse<string[]>(text.trim(), {
    skipEmptyLines: "greedy",
  });
  if (
    parsed.errors.length ||
    parsed.data.shift()?.join(",") !== "event_id,partner_id,fees,reversals"
  )
    throw Error("Use the four column headers from the template.");
  if (
    !source.trim() ||
    source.length > 50 ||
    !parsed.data.length ||
    parsed.data.length > 500
  )
    throw Error("Include a source and 1–500 rows.");
  const ids = new Set(book.events.map((e) => e.id)),
    carry = carryByPartner(book),
    errors: string[] = [],
    rows: FeeEvent[] = [];
  parsed.data.forEach(([id, partner, fee, rev, ...more], i) => {
    try {
      if (more.length || !/^[-\w.]{1,80}$/.test(id))
        throw Error("Invalid event ID or columns.");
      if (ids.has(id)) throw Error("Duplicate event ID.");
      const p = book.partners.find((p) => p.id === partner);
      if (!p) throw Error("Unknown partner ID.");
      rows.push(allocateCommission(id, source, p, fee ?? "", rev ?? "", carry));
      ids.add(id);
    } catch (e) {
      errors.push("Row " + (i + 2) + " · " + (e as Error).message);
    }
  });
  return {
    rows,
    errors,
    amount: rows.reduce((sum, row) => sum + row.share, 0),
    carry: carryAmounts(carry, new Set(rows.map((row) => row.partner))),
  };
}
export function outstanding(b: Book) {
  const used = new Set(
    b.entries.flatMap((t) => (t.status === "Failed" ? [] : (t.events ?? []))),
  );
  return b.partners
    .map((p) => {
      const rows = b.events.filter(
        (e) => e.partner === p.id && !used.has(e.id),
      );
      return { p, rows, amount: rows.reduce((s, r) => s + r.share, 0) };
    })
    .filter((r) => r.amount > 0);
}
export function reserve(b: Book, t: Entry) {
  if (b.entries.some((e) => e.id === t.id)) throw Error("Already recorded.");
  if (t.kind === "Payout") {
    const r = outstanding(b).find((r) => r.p.address === t.address);
    if (
      !r?.p.verified ||
      r.amount !== t.amount ||
      r.rows.map((e) => e.id).join() !== t.events?.join()
    )
      throw Error("Payout changed. Review again.");
  }
  if (!Number.isSafeInteger(t.amount) || t.amount <= 0 || t.fee < 0)
    throw Error("Invalid payment.");
  return { ...b, entries: [t, ...b.entries] };
}
export function blank(): Book {
  return {
    name: "My business",
    partners: [],
    entries: [],
    events: [],
    invoices: [],
    version: 0,
  };
}
export function example(): Book {
  const names = [
    "Nova Capital",
    "Atlas Trading",
    "Orbit Labs",
    "Vertex Markets",
    "Harbor Labs",
    "Prism Finance",
  ];
  const b = blank();
  b.name = "Meridian Labs";
  b.partners = names.map((name, i) => ({
    name,
    id: name.split(" ")[0].toLowerCase(),
    address: "0x" + String(i + 1).repeat(40),
    rate: [1500, 1200, 2000, 1500, 1800, 1000][i],
    verified: i !== 4,
  }));
  b.events = readCsv(
    b,
    "December • Trading fees",
    sample.split("\n")[0] +
      "\n" +
      [8400, 16400, 5600, 12000, 4000]
        .map((f, i) => ["dec-" + i, b.partners[i].id, f, 0].join(","))
        .join("\n"),
  ).rows;
  const now = Date.now();
  const days = (n: number) =>
    new Date(now + n * 86400000).toISOString().slice(0, 10);
  b.invoices = [
    {
      id: "INV-002",
      name: "Helix Finance",
      description: "Liquidity services",
      amount: 450000,
      due: days(7),
    },
    {
      id: "INV-001",
      name: "Orbit Labs",
      description: "Market analytics",
      amount: 825000,
      due: days(-1),
      paid: "BB-8041",
    },
  ];
  function add(i: number, kind: Entry["kind"], amount: number, ago: number) {
    const p = b.partners[i];
    b.entries.push({
      name: p?.name ?? "Treasury wallet",
      kind,
      id: "BB-" + (8043 - b.entries.length),
      at:
        ago < 1
          ? now - Math.round(ago * (now - new Date(now).setHours(0, 0, 0, 0)))
          : new Date(now).setHours(
              22 - (ago % 1) * 20 - 24 * Math.floor(ago),
              0,
              0,
              0,
            ),
      amount: Math.round(amount * 100),
      address: p?.address ?? "0x" + "8".repeat(40),
      status: "Completed",
      fee: 0,
      ...(kind === "Invoice" ? { invoice: "INV-001" } : {}),
    });
  }
  add(0, "Payout", 2450, 0.02);
  add(7, "Deposit", 12000, 0.09);
  add(2, "Invoice", 8250, 0.26);
  add(1, "Payout", 1820.5, 0.8);
  add(3, "Transfer", 3500, 1.05);
  add(5, "Payout", 1240, 1.45);
  add(7, "Deposit", 15800, 1.5);
  [
    10600, 14300, 8900, 16700, 12300, 18900, 14700, 11000, 19800, 13500, 9800,
    15100, 18500, 7200, 16000, 5200, 8100, 21100, 6200, 16500, 6800, 5700, 9500,
    8600, 12500, 11900, 8000, 6300,
  ].forEach((v, i) => {
    add(7, "Deposit", v, i + 2.01);
    add(
      i % 6,
      "Payout",
      Math.round(v * (0.42 + ((i * 7) % 11) / 15)),
      i + 2.02,
    );
  });
  add(7, "Deposit", (12845075 - total(b.entries)) / 100, 35);
  return b;
}

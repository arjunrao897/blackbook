import { formatUnits, parseUnits } from "ethers";
import type { Book, FeeEvent, Partner } from "./ledger";

// USDT has 18 decimals. Multiplying its base units by basis points keeps
// another 4 digits, so no division is needed until we allocate whole cents.
const tokenCent = 10n ** 16n;
const commissionCent = tokenCent * 10000n;
const wholeUnits = new Intl.NumberFormat("en-US");

function parseFee(raw: string) {
  const s = raw.trim();
  if (!/^\d{1,9}(\.\d{1,18})?$/.test(s))
    throw Error("Enter up to 9 digits and 18 decimals for fees and reversals.");
  return parseUnits(s, 18);
}

function decimal(amount: bigint, places: number) {
  const [whole, fraction] = formatUnits(amount, places).split(".");
  return wholeUnits.format(BigInt(whole)) + "." + fraction.padEnd(2, "0");
}

// Rows are append-only. The latest carry for each partner is an accrual,
// independent of whether any of the allocated cents are currently reserved.
// Old rows without a carry keep their original booked share.
export function carryByPartner(book: Book) {
  const carry = new Map<string, bigint>();
  for (const row of book.events)
    if (row.carryAfter !== undefined)
      carry.set(row.partner, BigInt(row.carryAfter));
  return carry;
}

export function carryAmounts(
  carry: Map<string, bigint>,
  touched?: Set<string>,
) {
  return Array.from(carry)
    .filter(([id, value]) => value > 0n && (!touched || touched.has(id)))
    .map(([partner, value]) => ({ partner, amount: decimal(value, 22) }));
}

export function commissionCarry(book: Book) {
  return carryAmounts(carryByPartner(book));
}

export function allocateCommission(
  id: string,
  source: string,
  partner: Partner,
  rawFee: string,
  rawReversal: string,
  carry: Map<string, bigint>,
): FeeEvent {
  const fees = parseFee(rawFee);
  const reversal = parseFee(rawReversal);
  if (!fees) throw Error("Enter a fee above zero.");
  if (reversal > fees) throw Error("Reversal exceeds fees.");
  if (reversal === fees) throw Error("Net fees must be above zero.");
  if (
    !Number.isInteger(partner.rate) ||
    partner.rate < 1 ||
    partner.rate > 10000
  )
    throw Error("Invalid partner commission rate.");
  const before = carry.get(partner.id) ?? 0n;
  const earned = (fees - reversal) * BigInt(partner.rate);
  const available = before + earned;
  const after = available % commissionCent;
  // Allocate the cent when its threshold is crossed. Assignments are immutable,
  // so releasing a failed reservation cannot recalculate a later paid one.
  carry.set(partner.id, after);
  return {
    id,
    source,
    partner: partner.id,
    rate: partner.rate,
    fees: Number(fees / tokenCent),
    reversal: Number(reversal / tokenCent),
    share: Number(available / commissionCent),
    ...(fees % tokenCent ? { feeUnits: fees.toString() } : {}),
    ...(reversal % tokenCent ? { reversalUnits: reversal.toString() } : {}),
    ...(before || after ? { carryAfter: after.toString() } : {}),
  };
}

function eventValues(row: FeeEvent) {
  const fees = row.feeUnits
    ? BigInt(row.feeUnits)
    : BigInt(row.fees) * tokenCent;
  const reversal = row.reversalUnits
    ? BigInt(row.reversalUnits)
    : BigInt(row.reversal) * tokenCent;
  const allocated = BigInt(row.share) * commissionCent;
  const exact = (fees - reversal) * BigInt(row.rate);
  const legacyRounded = row.carryAfter === undefined && exact !== allocated;
  const earned = legacyRounded ? allocated : exact;
  return {
    adjustment: allocated - earned,
    display: {
      fees: decimal(fees, 18),
      reversal: decimal(reversal, 18),
      share: decimal(earned, 22),
      rate: String(row.rate / 100),
      ...(legacyRounded ? { legacyRounded: true } : {}),
    },
  };
}

export function displayEvent(row: FeeEvent) {
  return eventValues(row).display;
}

export function commissionBreakdown(rows: FeeEvent[]) {
  let adjustment = 0n;
  const lines = rows.map((row) => {
    const { adjustment: delta, display } = eventValues(row);
    adjustment += delta;
    const { fees, reversal, rate, share, legacyRounded } = display;
    const operator = legacyRounded ? "→" : "=";
    const suffix = legacyRounded ? " (legacy rounding)" : "";
    return `${row.id} · (${fees} − ${reversal}) × ${rate}% ${operator} ${share}${suffix}`;
  });
  if (adjustment > 0n)
    lines.push("Prior carry applied · +" + decimal(adjustment, 22) + " USDT");
  if (adjustment < 0n)
    lines.push("Carried forward · −" + decimal(-adjustment, 22) + " USDT");
  return lines.join("\n");
}

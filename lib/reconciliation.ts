import type { Book, Entry } from "./ledger";
import { verifyPayoutReceipt, type PayoutEvidence } from "./receipt";
import { pool } from "./wallet";
import type { Provider } from "ethers";

export function pendingPayout(book: Book, reference: string) {
  const matches = book.entries.filter((e) => e.id === reference);
  const entry = matches[0];
  if (
    matches.length !== 1 ||
    entry.kind !== "Payout" ||
    entry.status !== "Pending" ||
    entry.hash ||
    entry.failure ||
    entry.reconciledAt ||
    !entry.events?.length
  )
    throw Error("This record cannot be matched. Refresh the workspace.");
  const ids = new Set(entry.events);
  const rows = book.events.filter((e) => ids.has(e.id));
  if (
    ids.size !== entry.events.length ||
    rows.length !== ids.size ||
    new Set(rows.map((e) => e.id)).size !== ids.size ||
    new Set(rows.map((e) => e.partner)).size !== 1 ||
    rows.reduce((sum, row) => sum + row.share, 0) !== entry.amount ||
    book.entries.some(
      (other) =>
        other !== entry &&
        other.status !== "Failed" &&
        other.events?.some((id) => ids.has(id)),
    )
  )
    throw Error("The reserved commission no longer matches its fee events.");
  return entry;
}

// The only manual transition is from an unchanged, reserved payout to a
// matched receipt. No funds move, and no event is released back to Payouts.
export function applyMatch(
  book: Book,
  reference: string,
  evidence: PayoutEvidence,
  attested: boolean,
): Book {
  if (attested !== true)
    throw Error("Confirm the original hash and private credit first.");
  const entry = pendingPayout(book, reference);
  if (
    book.entries.some(
      (e) => e.hash?.toLowerCase() === evidence.hash.toLowerCase(),
    )
  )
    throw Error("This transaction is already linked to another record.");
  return {
    ...book,
    entries: book.entries.map((e) =>
      e === entry
        ? {
            ...entry,
            hash: evidence.hash,
            relayFeeUsdt: evidence.feeUsdt,
            status: "Confirmed",
            reconciledAt: Date.now(),
          }
        : e,
    ),
  };
}

// Existing owner's saves contain a complete snapshot. Preserve historical
// matches and keep the operator-attested transition on its dedicated path.
export function preservesMatches(current: Book, next: Book) {
  const old = new Map(current.entries.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const hashes = new Set<string>();
  // Existing accruals (including fractional carry) are append-only.
  if (
    current.events.length > next.events.length ||
    current.events.some(
      (row, i) => JSON.stringify(row) !== JSON.stringify(next.events[i]),
    )
  )
    return false;
  for (const e of next.entries) {
    const prior = old.get(e.id);
    if (seen.has(e.id)) return false;
    seen.add(e.id);
    if (e.hash && e.kind !== "Invoice") {
      if (hashes.has(e.hash.toLowerCase())) return false;
      hashes.add(e.hash.toLowerCase());
    }
    if (prior?.reconciledAt !== undefined || e.reconciledAt !== undefined) {
      if (JSON.stringify(prior) !== JSON.stringify(e)) return false;
    }
    if (prior?.kind !== "Payout") continue;
    if (prior.status === "Confirmed" || prior.status === "Failed") {
      if (JSON.stringify(prior) !== JSON.stringify(e)) return false;
      continue;
    }
    if (
      prior.kind !== e.kind ||
      prior.address !== e.address ||
      prior.at !== e.at ||
      prior.fee !== e.fee ||
      prior.name !== e.name ||
      prior.amount !== e.amount ||
      prior.breakdown !== e.breakdown ||
      JSON.stringify(prior.events) !== JSON.stringify(e.events) ||
      (prior.hash && prior.hash !== e.hash)
    )
      return false;
    if (
      prior.status === e.status &&
      JSON.stringify(prior) === JSON.stringify(e)
    )
      continue;
    if (prior.status === "Pending" && !prior.hash) {
      // The regular submission path can only store the relay response or
      // record a local stop before broadcast. It cannot confirm a missing hash.
      if (
        !(e.status === "Submitted" && /^0x[a-f0-9]{64}$/i.test(e.hash ?? "")) &&
        !(e.status === "Failed" && !e.hash)
      )
        return false;
    } else if (!prior.hash || !["Confirmed", "Failed"].includes(e.status))
      return false;
  }
  return current.entries.every((e) => e.kind !== "Payout" || seen.has(e.id));
}

export async function refreshEntries(book: Book, provider: Provider) {
  let unchecked = 0;
  const entries: Entry[] = [];
  for (const entry of book.entries) {
    let next = entry;
    if (
      entry.hash &&
      (entry.status === "Submitted" || entry.status === "Pending")
    ) {
      try {
        const receipt = await provider.getTransactionReceipt(entry.hash);
        if (
          receipt &&
          receipt.hash.toLowerCase() === entry.hash.toLowerCase() &&
          receipt.to?.toLowerCase() === pool.toLowerCase() &&
          (await receipt.confirmations()) >= 3
        ) {
          if (receipt.status === 0 && entry.status === "Submitted") {
            next = {
              ...entry,
              status: "Failed",
              failure: "Transaction reverted on BNB Chain.",
            };
          } else if (receipt.status === 1) {
            if (entry.kind === "Payout") {
              const verified = await verifyPayoutReceipt(
                provider,
                book,
                entry,
                entry.hash,
              );
              next = {
                ...entry,
                status: "Confirmed",
                relayFeeUsdt: verified.feeUsdt,
              };
            } else next = { ...entry, status: "Confirmed" };
          }
        }
      } catch {
        // Isolate RPC failures so other receipts can still be reconciled.
        unchecked++;
      }
    }
    entries.push(next);
  }
  const changed = entries.some((e, i) => e !== book.entries[i]);
  return { book: changed ? { ...book, entries } : book, unchecked };
}

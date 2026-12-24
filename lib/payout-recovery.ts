import { createHash } from "node:crypto";
import type { Book } from "./ledger";

// A missing hash alone cannot distinguish a signing rejection from a lost
// relay response. Only allow an independently reviewed incident, scoped to
// the authenticated owner, immutable reference and amount in cents.
export function recoverablePayout(owner: string, book: Book) {
  const approved = process.env.BLACKBOOK_UNSIGNED_PAYOUT;
  if (!approved) return;
  const t = book.entries.find(
    (e) =>
      e.kind === "Payout" &&
      e.status === "Pending" &&
      !e.hash &&
      createHash("sha256")
        .update([owner.toLowerCase(), e.id, e.amount].join(":"))
        .digest("hex") === approved,
  );
  if (!t || t.events?.length !== 1) return;
  const eventId = t.events[0];
  const rows = book.events.filter((e) => e.id === eventId);
  if (rows.length !== 1 || rows[0].share !== t.amount) return;
  if (
    !book.partners.some(
      (p) => p.id === rows[0].partner && p.address === t.address && p.verified,
    )
  )
    return;
  if (
    book.entries.some(
      (e) =>
        e !== t &&
        (e.id === t.id ||
          (e.status !== "Failed" && e.events?.includes(eventId))),
    )
  )
    return;
  return t.id;
}

export function releaseUnsigned(
  owner: string,
  book: Book,
  ref: string,
): Book | undefined {
  if (!ref || recoverablePayout(owner, book) !== ref) return;
  return {
    ...book,
    entries: book.entries.map((e) =>
      e.id === ref
        ? {
            ...e,
            status: "Failed",
            failure: "Signing failed before submission.",
          }
        : e,
    ),
  };
}

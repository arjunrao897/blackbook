import type { Book, Entry } from "./ledger";
import { RetryableSave, WorkspaceConflict } from "./wallet";

// Retry only the ledger update. Never re-sign or repeat the transfer.
export async function finishEntry(
  current: Book,
  pending: Entry,
  hash: string | undefined,
  save: (book: Book) => Promise<Book>,
  reload: () => Promise<Book>,
) {
  const minVersion = current.version;
  for (const delay of [0, 150, 450, 1000]) {
    if (delay) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      try {
        current = await reload();
      } catch (error) {
        if (error instanceof RetryableSave) continue;
        throw error;
      }
      if (current.version < minVersion) continue;
    }
    const matches = current.entries.filter((e) => e.id === pending.id);
    const entry = matches[0];
    if (
      matches.length !== 1 ||
      entry.kind !== pending.kind ||
      entry.address !== pending.address ||
      entry.amount !== pending.amount ||
      entry.at !== pending.at ||
      entry.fee !== pending.fee ||
      JSON.stringify(entry.events) !== JSON.stringify(pending.events)
    )
      break;
    if (
      hash &&
      entry.hash === hash &&
      ["Submitted", "Confirmed"].includes(entry.status)
    )
      return current;
    if (!hash && !entry.hash && entry.status === "Failed") return current;
    if (entry.status !== "Pending" || entry.hash) break;
    const next: Entry = hash
      ? { ...entry, status: "Submitted", hash }
      : { ...entry, status: "Failed" };
    try {
      return await save({
        ...current,
        entries: current.entries.map((e) => (e === entry ? next : e)),
      });
    } catch (e) {
      if (!(e instanceof WorkspaceConflict) && !(e instanceof RetryableSave))
        throw e;
    }
  }
  throw Error(
    "Payment record changed. Check the original transaction before continuing.",
  );
}

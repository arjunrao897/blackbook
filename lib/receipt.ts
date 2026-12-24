import {
  formatUnits,
  id,
  isHexString,
  zeroPadValue,
  type Provider,
} from "ethers";
import { token, unit, type Book, type Entry } from "./ledger";
import { chainId, pool } from "./wallet";

export type PayoutEvidence = {
  hash: string;
  feeUsdt: string;
  blockNumber: number;
  blockTime: number; // UTC epoch milliseconds, like Entry.at
  confirmations: number;
};

type Reader = Pick<
  Provider,
  "getNetwork" | "getTransaction" | "getTransactionReceipt" | "getBlock"
>;
const transfer = id("Transfer(address,address,uint256)");
// Hinkal's relayed call on BNB Chain. Other operations can use the same
// selector, so also check the entire set of public token movements.
const selector = "0x50fe69df";
const minute = 60_000;

async function read<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch {
    // Do not expose wallet/RPC internals or credentials to the UI.
    throw Error(
      "BNB Chain lookup failed. Retry verification without resending.",
    );
  }
}

/**
 * Read-only evidence for the public side of a private payout. Neither a valid
 * receipt nor its timing establishes the private amount or recipient. Before
 * linking a missing hash, require the operator to attest to the original
 * transaction and the recipient's separate private balance check.
 */
export async function verifyPayoutReceipt(
  provider: Reader,
  book: Book,
  entry: Entry,
  hash: string,
): Promise<PayoutEvidence> {
  if (typeof hash !== "string" || !isHexString(hash.trim(), 32))
    throw Error("Enter the original 0x transaction hash with 64 hex digits.");
  hash = hash.trim().toLowerCase();

  const matches = book.entries.filter((row) => row.id === entry.id);
  const row = matches[0];
  if (
    matches.length !== 1 ||
    row.kind !== "Payout" ||
    !["Pending", "Submitted", "Confirmed"].includes(row.status) ||
    row.kind !== entry.kind ||
    row.status !== entry.status ||
    row.address !== entry.address ||
    row.at !== entry.at ||
    row.amount !== entry.amount ||
    row.fee !== entry.fee ||
    row.hash !== entry.hash ||
    JSON.stringify(row.events) !== JSON.stringify(entry.events) ||
    !Number.isSafeInteger(row.at) ||
    !Number.isSafeInteger(row.amount) ||
    row.amount <= 0 ||
    !Number.isSafeInteger(row.fee) ||
    row.fee <= 0
  )
    throw Error("Payout unavailable or changed. Reload the workspace.");
  if (row.hash && row.hash.toLowerCase() !== hash)
    throw Error("This payout already has a different transaction hash.");
  if (book.entries.some((e) => e !== row && e.hash?.toLowerCase() === hash))
    throw Error("This transaction is already linked to another record.");

  const network = await read(() => provider.getNetwork());
  if (network.chainId !== BigInt(chainId))
    throw Error("Switch to BNB Smart Chain mainnet to verify this payout.");
  const [tx, receipt] = await read(() =>
    Promise.all([
      provider.getTransaction(hash),
      provider.getTransactionReceipt(hash),
    ]),
  );
  if (!tx || !receipt)
    throw Error("No mined transaction found. Check the hash and try again.");
  if (receipt.status !== 1)
    throw Error("This transaction did not succeed. Do not resend.");
  if (
    receipt.hash.toLowerCase() !== hash ||
    tx.hash.toLowerCase() !== hash ||
    tx.chainId !== network.chainId ||
    tx.blockNumber !== receipt.blockNumber ||
    tx.blockHash !== receipt.blockHash ||
    tx.to?.toLowerCase() !== pool.toLowerCase() ||
    receipt.to?.toLowerCase() !== pool.toLowerCase() ||
    tx.from.toLowerCase() !== receipt.from.toLowerCase() ||
    tx.from.toLowerCase() === row.address.toLowerCase() ||
    tx.value !== 0n ||
    !tx.data.toLowerCase().startsWith(selector)
  )
    throw Error("This transaction does not match a relayed Hinkal payout.");

  const [block, confirmations] = await read(() =>
    Promise.all([
      provider.getBlock(receipt.blockNumber),
      receipt.confirmations(),
    ]),
  );
  if (
    !block ||
    block.hash !== receipt.blockHash ||
    !Number.isSafeInteger(confirmations) ||
    confirmations < 3
  )
    throw Error("Wait for three BNB Chain confirmations, then check again.");
  const blockTime = block.timestamp * 1000;
  // Allow some client clock skew and relay latency. Never choose a payout
  // automatically from time or fee, even if there is only one candidate.
  if (
    !Number.isSafeInteger(blockTime) ||
    blockTime < row.at - minute ||
    blockTime > row.at + 15 * minute
  )
    throw Error("The transaction time does not match the recorded payout.");

  const transfers = receipt.logs.filter(
    (log) => log.topics[0]?.toLowerCase() === transfer,
  );
  const fee = transfers[0];
  if (
    transfers.length !== 1 ||
    fee.removed ||
    fee.address.toLowerCase() !== token.toLowerCase() ||
    fee.topics.length !== 3 ||
    fee.topics[1].toLowerCase() !== zeroPadValue(pool, 32).toLowerCase() ||
    fee.topics[2].toLowerCase() !== zeroPadValue(tx.from, 32).toLowerCase() ||
    !isHexString(fee.data, 32)
  )
    throw Error("Expected only a USDT fee from Hinkal to the relayer.");
  const paid = BigInt(fee.data);
  if (paid <= 0n || paid > BigInt(row.fee) * unit)
    throw Error("The relay fee is outside the approved payout estimate.");

  return {
    hash,
    feeUsdt: formatUnits(paid, 18),
    blockNumber: receipt.blockNumber,
    blockTime,
    confirmations,
  };
}

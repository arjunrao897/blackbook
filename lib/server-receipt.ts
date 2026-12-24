import { BrowserProvider } from "ethers";
import { verifyPayoutReceipt } from "./receipt";
import type { Book, Entry } from "./ledger";

// Fixed RPC destination. No private workspace fields go to the RPC node.
// Use fetch so deployments can bound each lookup and disable response caching.
export async function checkPublicReceipt(
  book: Book,
  entry: Entry,
  hash: string,
) {
  const signal = AbortSignal.timeout(14000);
  let id = 0;
  const provider = new BrowserProvider({
    async request({ method, params }) {
      const res = await fetch(
        process.env.BSC_RPC_URL || "https://bsc-dataseed.bnbchain.org/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          cache: "no-store",
          body: JSON.stringify({ jsonrpc: "2.0", method, params, id: ++id }),
        },
      );
      if (!res.ok) throw Error("RPC unavailable");
      const response = await res.json();
      if (response.error || response.result === undefined)
        throw Error("RPC lookup failed");
      return response.result;
    },
  });
  try {
    return await verifyPayoutReceipt(provider, book, entry, hash);
  } finally {
    provider.destroy();
  }
}

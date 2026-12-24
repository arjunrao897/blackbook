import {
  BrowserProvider,
  Contract,
  JsonRpcProvider,
  SigningKey,
  sha256,
  toUtf8Bytes,
  randomBytes,
  getAddress,
  type Signer,
  type Eip1193Provider,
} from "ethers";
import { address, token, unit, type Entry, type Book } from "./ledger";
export class WorkspaceConflict extends Error {}
export class RetryableSave extends Error {}
export function signingQuotaError(error: unknown) {
  for (
    let depth = 0;
    depth < 5 && error && typeof error === "object";
    depth++
  ) {
    const detail = error as { message?: string; cause?: unknown };
    if (
      /allotted quota|signing is disabled|signing quota/i.test(
        detail.message ?? "",
      )
    )
      return true;
    error = detail.cause;
  }
  return false;
}
export const chainId = 56;
export const pool = "0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4";
export const rpc = () =>
  new JsonRpcProvider(
    process.env.NEXT_PUBLIC_BSC_RPC || "https://bsc-dataseed.bnbchain.org",
    56,
  );
export async function localApi(op: string, data: object = {}) {
  let res, info;
  try {
    res = await fetch("/api/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op, ...data }),
      signal: AbortSignal.timeout(30000),
    });
    info = await res.json();
  } catch {
    throw new RetryableSave(
      "Could not reach the workspace. Refresh to check your records.",
    );
  }
  if (res.status >= 500)
    throw new RetryableSave(info.error ?? "Workspace unavailable.");
  if (res.status === 409) throw new WorkspaceConflict(info.error);
  if (!res.ok) throw Error(info.error);
  return info;
}
export async function browserSigner() {
  const eth = (window as Window & { ethereum?: Eip1193Provider }).ethereum;
  if (!eth)
    throw Error(
      "Open this app in a browser with an EVM wallet such as MetaMask.",
    );
  await eth.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: "0x38" }],
  });
  return new BrowserProvider(eth).getSigner();
}
export async function login(signer: Signer) {
  const owner = getAddress(await signer.getAddress());
  const { msg } = await localApi("challenge", { owner });
  if (
    !msg.startsWith(
      "Sign in to Blackbook at " + location.host + "\nWallet: " + owner + "\n",
    )
  )
    throw Error("Sign-in domain mismatch.");
  const { recoveryId, ...book }: Book & { recoveryId?: string } =
    await localApi("login", {
      owner,
      signature: await signer.signMessage(msg),
    });
  const live = new Hinkal(signer, owner);
  await live.open();
  return { book, live, recoveryId };
}
export type Quote = { flat: string; bps: number; at: number };
export function charge(amount: number, q: Quote) {
  const fees =
    BigInt(q.flat) + (BigInt(amount) * unit * BigInt(q.bps)) / 10000n;
  return Number((fees + unit - 1n) / unit);
}
export function operation(
  t: Entry,
  q: Quote,
  sessionId: string,
  nonce: string,
) {
  const deposit = t.kind === "Deposit";
  const primary = deposit
    ? "Deposit"
    : t.kind === "Withdrawal"
      ? "Withdraw"
      : "Transfer";
  const amount = (BigInt(t.amount) * unit).toString();
  const fields = (pairs: string[]) =>
    pairs.map((item) => {
      const [name, type] = item.split(":");
      return { name, type };
    });
  const types = {
    TokenAmount: fields(["token:address", "amount:int256"]),
    [primary]: fields([
      "nonce:string",
      "sessionId:string",
      "chainId:uint256",
      "tokenAmounts:TokenAmount[]",
      ...(deposit
        ? []
        : ["recipient:string", "feeToken:address", "feeAmount:uint256"]),
    ]),
  };
  const base = { nonce, sessionId, chainId };
  const fees = deposit ? {} : { feeToken: token, feeAmount: q.flat };
  const value = {
    ...base,
    tokenAmounts: [{ token, amount }],
    ...(deposit ? {} : { recipient: address(t.address) }),
    ...fees,
  };
  const body = {
    ...base,
    tokenAddresses: [token],
    amounts: [amount],
    ...(deposit ? {} : { recipientAddress: address(t.address) }),
    ...fees,
  };
  return { types, value, body, path: "/" + primary.toLowerCase() };
}
export class Hinkal {
  private key = new SigningKey(randomBytes(32));
  private sessionId = crypto.randomUUID();
  constructor(
    public signer: Signer,
    public owner: string,
    public logout?: () => Promise<unknown>,
  ) {}
  private async request(
    path: string,
    data: Record<string, unknown>,
    read = false,
  ) {
    const payload = read
      ? new URLSearchParams(data as Record<string, string>).toString()
      : JSON.stringify(data);
    const raw =
      path === "/create-session"
        ? payload
        : (read ? "GET " : "POST ") + path + "\n" + payload;
    const { r, s } = this.key.sign(sha256(toUtf8Bytes(raw)));
    const res = await fetch(
      "https://api.hinkal.io" + path + (read ? "?" + payload : ""),
      {
        method: read ? "GET" : "POST",
        body: read ? undefined : payload,
        cache: "no-store",
        signal: AbortSignal.timeout(90000),
        headers: {
          "Content-Type": "application/json",
          ...(read || path === "/create-session" || path === "/receive-address"
            ? { "x-hinkal-request-signature": r.slice(2) + s.slice(2) }
            : {}),
        },
      },
    );
    const result = await res.json();
    if (
      !res.ok ||
      !result.success ||
      (result.nonce && result.nonce !== data.nonce)
    )
      throw Error(
        "Hinkal could not verify " +
          path +
          " (" +
          res.status +
          "). Check your session and activity.",
      );
    return result;
  }
  async open() {
    const clientPublicKey = this.key.compressedPublicKey.slice(2);
    const sessionId = this.sessionId;
    const signature = await this.signer.signMessage(
      [
        "Authorize Hinkal session",
        "Session ID: " + sessionId,
        "Public Key: " + clientPublicKey,
      ].join("\n"),
    );
    await this.request("/create-session", {
      signature,
      address: this.owner,
      sessionId,
      clientPublicKey,
      nonce: crypto.randomUUID(),
      useEIP712: true,
    });
  }
  private read(path: string, extra = {}) {
    return this.request(
      path,
      {
        sessionId: this.sessionId,
        nonce: crypto.randomUUID(),
        chainId: "56",
        ...extra,
      },
      true,
    );
  }
  async receive(fresh = false) {
    const { record } = await this.request("/receive-address", {
      sessionId: this.sessionId,
      nonce: crypto.randomUUID(),
      chainId,
      forceFresh: fresh,
    });
    const expires = Number(record.expiry) * 1000;
    if (
      record.network !== "evm" ||
      !Number.isSafeInteger(expires) ||
      expires <= Date.now() ||
      (record.chainIds && !record.chainIds.includes(chainId))
    )
      throw Error("No active BNB Chain receive address.");
    return { address: address(record.vaultAddress), expires };
  }
  async balance() {
    const { balances } = await this.read("/balance");
    if (!Array.isArray(balances)) throw Error("Balance unavailable.");
    return Number(
      BigInt(
        balances.find(
          (b) =>
            Number(b.chainId) === 56 && getAddress(b.tokenAddress) === token,
        )?.balance ?? 0,
      ) / unit,
    );
  }
  async quote(): Promise<Quote> {
    const q = await this.read("/get-fee", {
      feeToken: token,
      tokenAddresses: token,
      externalActionId: "Transact",
    });
    const bps = q.hinkalVariableRateBps + (q.partnerFeeBps ?? 0);
    if (!Number.isInteger(bps) || bps < 0 || !/^\d+$/.test(q.feeAmount))
      throw Error("Fee unavailable.");
    return { flat: q.feeAmount, bps, at: Date.now() };
  }
  async check() {
    const provider = this.signer.provider!;
    if (
      (await provider.getNetwork()).chainId !== 56n ||
      getAddress(await this.signer.getAddress()) !== this.owner
    )
      throw Error("Reconnect the original wallet on BNB Chain.");
    if (
      provider instanceof BrowserProvider &&
      getAddress((await provider.send("eth_accounts", []))[0]) !== this.owner
    )
      throw Error("Wallet changed. Reconnect.");
  }
  async send(
    t: Entry,
    q: Quote,
    broadcasting: () => void,
    reservePayment: () => Promise<void>,
  ) {
    await this.check();
    const deposit = t.kind === "Deposit";
    const amount = BigInt(t.amount) * unit;
    if (deposit) {
      const usdt = new Contract(
        token,
        [
          "function balanceOf(address) view returns(uint256)",
          "function allowance(address,address) view returns(uint256)",
          "function approve(address,uint256) returns(bool)",
        ],
        this.signer,
      );
      if ((await usdt.balanceOf(this.owner)) < amount)
        throw Error("Insufficient public USDT on BNB Chain.");
      await reservePayment();
      if ((await usdt.allowance(this.owner, pool)) < amount) {
        const approval = await usdt.approve(pool, amount);
        await approval.wait();
      }
    } else {
      if (t.amount + t.fee > (await this.balance()))
        throw Error("Insufficient private USDT.");
      if (Date.now() - q.at > 60000)
        throw Error("Quote expired. Review again.");
    }
    const { types, value, body, path } = operation(
      t,
      q,
      this.sessionId,
      crypto.randomUUID(),
    );
    const signature = await this.signer.signTypedData(
      { name: "Hinkal Enclave", chainId },
      types,
      value,
    );
    await this.check();
    if (!deposit) {
      if (Date.now() - q.at > 60000)
        throw Error("Quote expired. Review again.");
      // A declined signature cannot leave a locked commission. Still require
      // a successful version-checked reservation before releasing a signature.
      await reservePayment();
      if (Date.now() - q.at > 60000)
        throw Error("Quote expired. Review again.");
      broadcasting();
      const { txHash } = await this.request(path, { ...body, signature });
      if (!/^0x[0-9a-f]{64}$/i.test(txHash))
        throw Error("Missing transaction hash.");
      return txHash as string;
    }
    const { txData } = await this.request(path, { ...body, signature });
    if (
      getAddress(txData.to) !== pool ||
      BigInt(txData.value ?? 0) !== 0n ||
      !/^0x[0-9a-f]{8,}$/i.test(txData.data)
    )
      throw Error("Unexpected deposit transaction.");
    await this.check();
    broadcasting();
    const tx = await this.signer.sendTransaction({
      chainId,
      to: pool,
      data: txData.data,
      value: 0n,
    });
    return tx.hash;
  }
}

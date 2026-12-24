"use client";
import {
  useState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import type { Signer } from "ethers";
import Papa from "papaparse";
import { QRCodeSVG } from "qrcode.react";
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  Layers,
  Users,
  FileText,
  Settings,
  LifeBuoy,
  PanelLeft,
  Bell,
  ChevronRight,
  ChevronsUpDown,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpFromLine,
  Eye,
  EyeOff,
  ShieldCheck,
  Download,
  Plus,
  Search,
  RefreshCw,
  LockKeyhole,
  X,
  Check,
  Copy,
  Upload,
  LogOut,
  ChevronDown,
  ChevronLeft,
  Printer,
  CheckCircle2,
} from "lucide-react";
import {
  Brand,
  Bnb,
  Usdt,
  Waves,
  Mark,
  Status,
  Chart,
  History,
  Privacy,
} from "./visuals";
import {
  type Book,
  type Partner,
  type Invoice,
  type Entry,
  example,
  outstanding,
  readCsv,
  commissionBreakdown,
  commissionCarry,
  displayEvent,
  usd,
  cents,
  total,
  address,
  brief,
  fmtDate,
  sample,
  reserve,
  incoming,
} from "../lib/ledger";
import {
  type Hinkal,
  type Quote,
  charge,
  signingQuotaError,
  localApi,
  login,
  browserSigner,
} from "../lib/wallet";
import { PrivacyReport } from "./privacy-report";
import { Reconcile, rememberHash } from "./reconcile";
import { refreshEntries } from "../lib/reconciliation";
import type { PayoutEvidence } from "../lib/receipt";
import { finishEntry } from "../lib/settlement";
const Embedded = dynamic(() => import("./embedded"), {
  ssr: false,
  loading: () => <p>Loading Turnkey…</p>,
});
const configured = !!(
  process.env.NEXT_PUBLIC_ORGANIZATION_ID &&
  process.env.NEXT_PUBLIC_AUTH_PROXY_CONFIG_ID
);
const nav = [
  ["Overview", LayoutDashboard],
  ["Wallet", Wallet],
  ["Transactions", ArrowLeftRight],
  ["Payouts", Layers],
  ["Partners", Users],
  ["Invoices", FileText],
  ["Settings", Settings],
] as const;
type Page = (typeof nav)[number][0];
type Action = "Deposit" | "Transfer" | "Withdrawal";
const key = "blackbook-demo-v1";
function saveFile(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
function readDemo() {
  const data = localStorage.getItem(key);
  if (data) return JSON.parse(data) as Book;
  const seed = example();
  localStorage.setItem(key, JSON.stringify(seed));
  return seed;
}
const id = () => crypto.randomUUID();
function errorText(e: unknown) {
  if (signingQuotaError(e))
    return "Turnkey has paused signing for this organization. Ask your admin to check the signing quota in Account Settings.";
  const m = e instanceof Error ? e.message : "Please try again.";
  if (/rejected|denied/i.test(m)) return "Wallet request cancelled.";
  return m.length > 190
    ? "Could not complete the request. Check your connection and wallet."
    : m;
}
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="between line">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
function Carry({
  rows,
  preview = false,
}: {
  rows: ReturnType<typeof commissionCarry>;
  preview?: boolean;
}) {
  if (!rows.length) return null;
  const amounts = rows.map(({ partner, amount }) => (
    <Line key={partner} label={partner}>
      {amount} USDT
    </Line>
  ));
  return preview ? (
    <section className="carry-list event-preview">
      <h3>Fractional balance carried forward</h3>
      {amounts}
    </section>
  ) : (
    <details className="panel carry-list">
      <summary>
        Fractional commissions · {rows.length}{" "}
        {rows.length === 1 ? "partner" : "partners"}
      </summary>
      <p>
        Unpaid fractions stay with each partner and count toward their next
        whole cent.
      </p>
      {amounts}
    </details>
  );
}
function Field({
  label,
  name,
  initial = "",
  hint = "",
  money = false,
}: {
  label: string;
  name: string;
  initial?: string;
  hint?: string;
  money?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        required
        defaultValue={initial}
        placeholder={hint}
        maxLength={money ? 12 : 100}
        inputMode={money ? "decimal" : "text"}
      />
    </label>
  );
}
function CopyText({ value }: { value: string }) {
  const [ok, set] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={() =>
        navigator.clipboard
          .writeText(value)
          .then(() => {
            set(true);
            setTimeout(() => set(false), 1800);
          })
          .catch(() => window.prompt("Copy this value", value))
      }
    >
      {ok ? <Check /> : <Copy />}
      {ok ? "Copied" : "Copy"}
    </button>
  );
}
function route(): Page {
  return (
    nav.find((n) => n[0].toLowerCase() === location.hash.slice(1))?.[0] ??
    "Overview"
  );
}
export default function Home() {
  const [book, setBook] = useState<Book>(),
    [page, setPage] = useState<Page>("Overview"),
    [live, setLive] = useState<Hinkal>(),
    [recoveryId, setRecoveryId] = useState<string>(),
    [balance, setBalance] = useState<number>(),
    [hide, mask] = useState(false),
    [menu, toggle] = useState(false),
    [compact, collapse] = useState(false);
  const [modal, show] = useState(""),
    [busy, work] = useState(false),
    [error, fail] = useState(""),
    [toast, notify] = useState(""),
    [query, search] = useState(""),
    [filter, filterBy] = useState("All"),
    [offset, paginate] = useState(0);
  const [partner, edit] = useState<Partner>(),
    [invoice, view] = useState<Invoice>(),
    [entry, inspect] = useState<Entry>(),
    [csv, setCsv] = useState(""),
    [source, setSource] = useState(""),
    [action, act] = useState<Action>("Transfer"),
    [target, setTarget] = useState(""),
    [amount, setAmount] = useState(""),
    [quote, setQuote] = useState<Quote>(),
    [draft, setDraft] = useState<Entry[]>([]),
    [unread, mark] = useState(true);
  const [receipt, setReceipt] = useState<{
    evidence?: PayoutEvidence;
    error?: string;
    checking?: boolean;
  }>({});
  useEffect(() => {
    if (
      modal !== "Privacy report" ||
      !live ||
      !book ||
      !entry?.hash ||
      entry.status !== "Confirmed" ||
      hide
    ) {
      setReceipt({});
      return;
    }
    let active = true;
    setReceipt({ checking: true });
    localApi("checkPayout", {
      owner: live.owner,
      version: book.version,
      reference: entry.id,
      hash: entry.hash,
    })
      .then((evidence) => {
        if (active) setReceipt({ evidence });
      })
      .catch(() => {
        if (active) setReceipt({ error: "unavailable" });
      });
    return () => {
      active = false;
    };
  }, [modal, live, book, entry, hide]);
  const [storage, setStorage] = useState<boolean>();
  useEffect(() => {
    if (modal !== "Connect wallet") return;
    const cancel = new AbortController();
    setStorage(undefined);
    fetch("/api/book", { cache: "no-store", signal: cancel.signal })
      .then(async (r) => r.ok && (await r.json()).storage === true)
      .then((ok) => {
        if (!cancel.signal.aborted) setStorage(ok);
      })
      .catch(() => {
        if (!cancel.signal.aborted) setStorage(false);
      });
    return () => cancel.abort();
  }, [modal]);
  const [vault, setVault] = useState<Invoice["vault"]>();
  const dialog = useRef<HTMLDivElement>(null),
    lock = useRef(false);
  useEffect(() => {
    const update = () => {
      setPage(route());
      search("");
      filterBy("All");
      paginate(0);
      toggle(false);
      window.scrollTo(0, 0);
    };
    update();
    setBook(readDemo());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(""), 4500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    if (!modal) return;
    const before = document.activeElement as HTMLElement;
    dialog.current?.focus();
    if (dialog.current) dialog.current.scrollTop = 0;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !lock.current) {
        show("");
        fail("");
      }
      if (e.key === "Tab" && modal !== "Connect wallet") {
        const els = dialog.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select,a[href],textarea",
        );
        if (!els?.length) return;
        const first = els[0],
          last = els[els.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === dialog.current)
        ) {
          last.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === last) {
          first.focus();
          e.preventDefault();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, [modal]);
  useEffect(() => {
    if (!live) return;
    const eth = (
      window as Window & {
        ethereum?: {
          on?: (name: string, listener: () => void) => void;
          removeListener?: (name: string, listener: () => void) => void;
        };
      }
    ).ethereum;
    const end = () => {
      window.location.reload();
    };
    if (!live.logout) {
      eth?.on?.("accountsChanged", end);
      eth?.on?.("chainChanged", end);
    }
    const timeout = window.setTimeout(end, 59 * 60000);
    return () => {
      window.clearTimeout(timeout);
      eth?.removeListener?.("accountsChanged", end);
      eth?.removeListener?.("chainChanged", end);
    };
  }, [live]);
  if (!book)
    return (
      <main className="loading">
        <Brand />
        <p>Opening workspace…</p>
      </main>
    );
  const b = book,
    demo = !live,
    owner = live?.owner ?? "Demo wallet";
  const money = (v: number) => (hide ? "••••" : usd(v));
  const available = demo ? total(b.entries) : balance;
  const due = outstanding(b),
    ready = due.filter((r) => r.p.verified);
  const pending = live
    ? b.entries.filter(
        (t) => t.status === "Pending" && !t.hash && t.kind === "Payout",
      )
    : [];
  const carry = page === "Payouts" ? commissionCarry(b) : [];
  const showError = (e: unknown) => fail(errorText(e));
  function open(name: string) {
    fail("");
    setVault(undefined);
    if (name) notify("");
    show(name);
    toggle(false);
  }
  function go(p: Page) {
    open("");
    location.hash = p.toLowerCase();
    toggle(false);
  }
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    work(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      showError(e);
    } finally {
      lock.current = false;
      work(false);
    }
  }
  async function commit(next: Book) {
    const updated = { ...next, version: next.version + 1 };
    if (live) await localApi("save", { book: next, owner });
    else {
      if (readDemo().version !== next.version)
        throw Error("Workspace changed in another tab. Reload first.");
      localStorage.setItem(key, JSON.stringify(updated));
    }
    setBook(updated);
    return updated;
  }
  function save(next: Book, msg: string) {
    return run(async () => {
      await commit(next);
      open("");
      notify(msg);
    });
  }
  function connect(s?: Signer, logout?: () => Promise<unknown>) {
    run(async () => {
      const result = await login(s ?? (await browserSigner()));
      const funds = await result.live.balance();
      result.live.logout = logout;
      setBalance(funds);
      setLive(result.live);
      setRecoveryId(result.recoveryId);
      setBook(result.book);
      search("");
      filterBy("All");
      paginate(0);
      setDraft([]);
      go("Overview");
      notify("Connected to BNB Chain mainnet.");
    });
  }
  function disconnect() {
    run(async () => {
      await localApi("disconnect");
      await live?.logout?.();
      setBook(readDemo());
      setLive(undefined);
      setRecoveryId(undefined);
      setBalance(undefined);
      setDraft([]);
      go("Overview");
    });
  }
  function refresh() {
    run(async () => {
      if (!live) {
        setBook(readDemo());
        notify("Workspace refreshed.");
        return;
      }
      await live.check();
      const current: Book = await localApi("reload", { owner });
      setBook(current);
      const [funds, refreshed] = await Promise.all([
        live.balance().catch(() => undefined),
        refreshEntries(current, live.signer.provider!),
      ]);
      setBalance(funds);
      if (refreshed.book !== current) await commit(refreshed.book);
      if (funds === undefined)
        throw Error(
          "Ledger refreshed. Private balance unavailable. Try Refresh again.",
        );
      if (refreshed.unchecked)
        throw Error(
          "Some receipts could not be verified. Their status is unchanged. Refresh again without resending.",
        );
      notify("Balance and on-chain status refreshed.");
    });
  }
  function start(kind: Action, to = "") {
    act(kind);
    setAmount("");
    setTarget(to);
    open(
      kind === "Transfer"
        ? "Send privately"
        : kind === "Deposit"
          ? "Deposit USDT"
          : "Withdraw USDT",
    );
  }
  function review(items?: typeof due) {
    run(async () => {
      if (hide) throw Error("Reveal amounts before reviewing.");
      const q =
        action === "Deposit" && !items
          ? { flat: "0", bps: 0, at: Date.now() }
          : live
            ? await live.quote()
            : { flat: "20000000000000000", bps: 10, at: Date.now() };
      const base = {
        status: (demo ? "Completed" : "Pending") as Entry["status"],
        at: Date.now(),
      };
      let rows: Entry[];
      if (items) {
        rows = items.map(({ p, rows, amount }) => ({
          ...base,
          id: id(),
          name: p.name,
          address: p.address,
          amount,
          fee: charge(amount, q),
          kind: "Payout",
          events: rows.map((r) => r.id),
          breakdown: commissionBreakdown(rows),
        }));
      } else {
        const value = cents(amount),
          to = action === "Deposit" ? owner : address(target);
        const p = b.partners.find((p) => p.address === to);
        if (p && !p.verified)
          throw Error("Verify this partner’s wallet before paying.");
        rows = [
          {
            ...base,
            id: id(),
            kind: action,
            name:
              action === "Deposit" ? "Treasury wallet" : (p?.name ?? brief(to)),
            address: to,
            amount: value,
            fee: charge(value, q),
          },
        ];
      }
      if (!rows.length) throw Error("No eligible recipients.");
      setDraft(rows);
      setQuote(q);
      open("Review payment");
    });
  }
  const net = draft.reduce((a, r) => a + r.amount, 0),
    fees = draft.reduce((a, r) => a + r.fee, 0),
    deposit = draft[0]?.kind === "Deposit";
  const insufficient =
    !deposit && (available === undefined || available < net + fees);
  function settle() {
    run(async () => {
      if (insufficient || !quote || hide)
        throw Error("Review the payment again.");
      let current = b;
      for (const item of draft) {
        const t = { ...item, at: Date.now() };
        if (live && !deposit && Date.now() - quote.at > 60000) {
          open("");
          throw Error("Quote expired. Review remaining payments again.");
        }
        const reserved = reserve(current, t);
        if (!live) {
          current = reserved;
          continue;
        }
        let recorded = false;
        let sent = false;
        let hash: string | undefined;
        const finish = () =>
          finishEntry(current, t, hash, commit, () =>
            localApi("reload", { owner }),
          );
        try {
          hash = await live.send(
            t,
            quote,
            () => {
              sent = true;
              setBalance(undefined);
            },
            async () => {
              current = await commit(reserved);
              recorded = true;
            },
          );
          if (t.kind === "Payout") rememberHash(t.id, hash);
          current = await finish();
          if (t.kind === "Payout") rememberHash(t.id);
          setBook(current);
        } catch (e) {
          open("");
          if (!sent) {
            if (recorded) {
              try {
                setBook(await finish());
              } catch {
                throw Error(
                  "Payment stopped before submission. The record could not be updated. Reconnect and check it before continuing.",
                );
              }
            }
            if (!deposit && signingQuotaError(e))
              throw Error(
                "Turnkey signature limit reached. This payment was not submitted. Ask your admin to check billing before trying again.",
              );
            throw e;
          }
          if (hash)
            throw Error(
              "Submitted but not saved. Do not resend. Check BscScan with this hash " +
                hash,
            );
          throw Error(
            "Submission uncertain. Do not resend. Check the original wallet and reconcile this pending record.",
          );
        }
      }
      if (!live) await commit(current);
      else setBalance(undefined);
      go("Transactions");
      mark(true);
      notify(
        live
          ? "Submitted. Refresh to check confirmation."
          : draft.length === 1
            ? "Demo payment completed."
            : "Demo payouts completed.",
      );
    });
  }
  const matches = (text: string) =>
    text.toLowerCase().includes(query.toLowerCase().trim());
  const transactions = b.entries.filter(
    (t) =>
      matches([t.name, t.address, t.id, t.hash, t.kind].join(" ")) &&
      (filter === "All" || filter === t.kind || filter === t.status),
  );
  const inspectEntry = (e: Entry) => {
    inspect(e);
    open("Transaction details");
  };
  function exportRows() {
    const rows = page === "Transactions" ? transactions : b.entries;
    saveFile(
      "blackbook-" + (demo ? "demo" : "mainnet") + ".csv",
      Papa.unparse(
        rows.map((t) => ({
          reference: t.id,
          utc: new Date(t.at).toISOString(),
          type: t.kind,
          name: t.name,
          address: t.address,
          status: t.status,
          USDT: (t.amount / 100).toFixed(2),
          estimatedFee: (t.fee / 100).toFixed(2),
          verifiedRelayFeeUSDT: t.relayFeeUsdt ?? "",
          matchedByOwnerUTC: t.reconciledAt
            ? new Date(t.reconciledAt).toISOString()
            : "",
          feeEventIds: t.events?.join(" ") ?? "",
          hash: t.hash ?? "",
        })),
        { escapeFormulae: true },
      ),
    );
  }
  function partnerForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const name = String(f.get("name")).trim(),
        to = address(String(f.get("address"))),
        rate = cents(String(f.get("rate"))),
        slug = partner?.id ?? String(f.get("id")).trim();
      if (!name || !/^[-\w]{1,40}$/.test(slug) || rate > 10000)
        throw Error("Check the name, ID and percentage (up to 100).");
      if (
        b.partners.some(
          (p) => p.id !== partner?.id && (p.id === slug || p.address === to),
        )
      )
        throw Error("This partner ID or address is in use.");
      const changed = !!partner && to !== partner.address;
      const p = {
        id: slug,
        name,
        address: to,
        rate,
        verified: !changed && f.has("verified"),
        previous: changed ? partner.address : partner?.previous,
      };
      save(
        {
          ...b,
          partners: partner
            ? b.partners.map((x) => (x.id === p.id ? p : x))
            : [p, ...b.partners],
        },
        changed
          ? "Address changed. Payouts held until verified."
          : "Partner saved.",
      );
    } catch (e) {
      showError(e);
    }
  }
  function receive(inv?: Invoice) {
    if (!live) return;
    run(async () => {
      const v = await live.receive(!!inv || !!vault);
      if (!inv) {
        setVault(v);
        return;
      }
      const updated = { ...inv, vault: v };
      await commit({
        ...b,
        invoices: b.invoices.map((i) => (i.id === inv.id ? updated : i)),
      });
      view(updated);
    });
  }
  function vaultInfo(v: NonNullable<Invoice["vault"]>) {
    if (v.expires <= Date.now())
      return (
        <p className="error">
          Address expired. Request a new address before paying.
        </p>
      );
    return (
      <>
        <p>
          Pay in BEP-20 USDT on BNB Smart Chain before{" "}
          {new Date(v.expires).toUTCString()}. The public transfer is visible.
          Hinkal screens payments before private credit and deducts fees. Never
          use an expired address.
        </p>
        <div className="qr">
          <QRCodeSVG value={v.address} />
        </div>
        <code>{v.address}</code>
        <span className="noprint">
          <CopyText value={v.address} />
        </span>
      </>
    );
  }
  function newInvoice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(async () => {
      const inv = {
        id: "INV-" + String(b.invoices.length + 1).padStart(3, "0"),
        name: String(f.get("name")).trim(),
        description: String(f.get("description")).trim(),
        due: String(f.get("due")),
        amount: cents(String(f.get("amount"))),
      };
      if (!inv.name || !inv.description)
        throw Error("Enter client and description.");
      await commit({ ...b, invoices: [inv, ...b.invoices] });
      view(inv);
      open("Invoice");
    });
  }
  const addPartner = (p?: Partner) => {
    if (p && hide) {
      fail("Reveal amounts before editing commission rates.");
      return;
    }
    edit(p);
    open(p ? "Partner details" : "Add partner");
  };
  const importFiles = () => {
    setSource("");
    setCsv("");
    open("Import fees");
  };
  let preview: ReturnType<typeof readCsv> | undefined,
    csvError = "";
  if (csv && modal === "Import fees")
    try {
      preview = readCsv(b, source, csv);
    } catch (e) {
      csvError = errorText(e);
    }
  const filterInput = (
    <div className="search">
      <Search size={17} />
      <input
        aria-label="Search"
        placeholder={"Search " + page.toLowerCase()}
        value={query}
        onChange={(e) => {
          search(e.target.value);
          paginate(0);
        }}
      />
    </div>
  );
  const walletCard = (
    <section className="balance">
      <Waves />
      <div className="between">
        <span className="row">
          Private balance{" "}
          <button
            aria-label={hide ? "Reveal amounts" : "Hide amounts"}
            className="icon"
            onClick={() => mask(!hide)}
          >
            {hide ? <EyeOff /> : <Eye />}
          </button>
        </span>
        <span className="network">
          <Bnb /> BNB Chain
        </span>
      </div>
      <div className="number">
        {available === undefined ? (
          <button onClick={refresh}>Refresh balance</button>
        ) : (
          <>
            {money(available)} <small>USDT</small>
          </>
        )}
      </div>
      <div className="secure">
        <ShieldCheck size={16} />
        Protected by Hinkal
      </div>
      <div className="row actions">
        <button onClick={() => start("Deposit")}>
          <Plus />
          Deposit
        </button>
        <button onClick={() => start("Transfer")}>
          <ArrowUpRight />
          Send
        </button>
        <button onClick={() => start("Withdrawal")}>
          <ArrowUpFromLine />
          Withdraw
        </button>
      </div>
    </section>
  );
  const recent = (
    <section className="panel">
      <div className="between title">
        <h2>Recent transactions</h2>
        <button className="link" onClick={() => go("Transactions")}>
          View all <ArrowRight />
        </button>
      </div>
      <History rows={b.entries.slice(0, 5)} open={inspectEntry} hide={hide} />
    </section>
  );
  const side = (
    <>
      <div className="between">
        <Brand />
        <button
          aria-label="Close sidebar"
          className="icon close-sidebar"
          onClick={() => toggle(false)}
        >
          <X />
        </button>
      </div>
      <button className="workspace" onClick={() => open("Workspace")}>
        <span className="company">M</span>
        <span>{b.name}</span>
        <ChevronsUpDown size={15} />
      </button>
      <nav>
        {nav.map(([p, Icon], i) => (
          <div key={p}>
            {[0, 3].includes(i) && (
              <small>{i ? "Payments" : "Workspace"}</small>
            )}
            <button
              aria-current={p === page ? "page" : undefined}
              className={p === page ? "active" : ""}
              onClick={() => go(p)}
            >
              <Icon />
              {p}
              {p === "Payouts" && !!ready.length && <i>{ready.length}</i>}
            </button>
          </div>
        ))}
      </nav>
      <div className="bottom">
        <button onClick={() => open("Help center")}>
          <LifeBuoy />
          Help center
        </button>
        <button className="profile" onClick={() => open("Workspace")}>
          <span className="avatar">{demo ? "JD" : owner.slice(2, 4)}</span>
          <span>
            {demo ? "Jordan Davis" : brief(owner)}
            <small>Owner</small>
          </span>
          <ChevronsUpDown size={16} />
        </button>
      </div>
    </>
  );
  return (
    <div className={compact ? "app compact" : "app"}>
      {menu && <div className="backdrop" onClick={() => toggle(false)} />}
      <aside className={menu ? "reveal" : ""}>{side}</aside>
      <div className="shell">
        <header>
          <div className="row">
            <button
              className="icon"
              aria-label="Toggle sidebar"
              onClick={() =>
                window.innerWidth <= 900 ? toggle(!menu) : collapse(!compact)
              }
            >
              <PanelLeft />
            </button>
            <span className="separator" />
            <span className="crumb">Workspace</span>
            <ChevronRight className="crumb" size={15} />
            <strong>{page}</strong>
          </div>
          <div className="row">
            <button
              className={"mode " + (demo ? "" : "live")}
              onClick={() => open(demo ? "Connect wallet" : "Workspace")}
            >
              <i />
              {demo ? "Demo mode" : "Mainnet"}
              <ChevronDown size={14} />
            </button>
            <span className="separator" />
            <button
              className="icon"
              aria-label="Notifications"
              onClick={() => {
                mark(false);
                open("Notifications");
              }}
            >
              <Bell />
              {unread && <i />}
            </button>
          </div>
        </header>
        <main>
          <div className="between heading">
            <h1>{page}</h1>
            <div className="row">
              {["Transactions", "Overview", "Wallet"].includes(page) &&
                !demo && (
                  <button onClick={refresh} disabled={busy}>
                    <RefreshCw />
                    Refresh
                  </button>
                )}
              {["Overview", "Transactions"].includes(page) && (
                <button
                  disabled={hide || !transactions.length}
                  onClick={exportRows}
                >
                  <Download />
                  Export<span className="wide"> report</span>
                </button>
              )}
              {page === "Wallet" && (
                <button
                  onClick={() => (live ? disconnect() : open("Connect wallet"))}
                >
                  <Wallet />
                  {demo ? "Connect wallet" : "Disconnect"}
                </button>
              )}
              {page === "Partners" && (
                <button className="primary" onClick={() => addPartner()}>
                  <Plus />
                  Add partner
                </button>
              )}
              {page === "Invoices" && (
                <button className="primary" onClick={() => open("New invoice")}>
                  <Plus />
                  New invoice
                </button>
              )}
              {page === "Payouts" && (
                <button disabled={hide} onClick={importFiles}>
                  <Upload />
                  Import fees
                </button>
              )}
              {hide && !["Wallet", "Overview"].includes(page) && (
                <button aria-label="Reveal amounts" onClick={() => mask(false)}>
                  <EyeOff />
                </button>
              )}
            </div>
          </div>
          {error && !modal && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!!pending.length && ["Transactions", "Payouts"].includes(page) && (
            <div className="note pending-note">
              <ShieldCheck size={18} />
              <div>
                <strong>
                  {pending.length}{" "}
                  {pending.length === 1 ? "payout needs" : "payouts need"}{" "}
                  review
                </strong>
                <p>
                  Reserved commissions cannot be paid again. Review the original
                  receipts before making any changes.
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  if (pending.length === 1) inspectEntry(pending[0]);
                  else open("Pending payouts");
                }}
              >
                Review pending
              </button>
            </div>
          )}
          {page === "Overview" && (
            <>
              <div className="cards">
                {walletCard}
                <Chart entries={b.entries} hide={hide} />
              </div>
              {recent}
            </>
          )}
          {page === "Wallet" && (
            <>
              <div className="cards">
                {walletCard}
                <section className="panel pad">
                  <h2>Wallet details</h2>
                  <Line label="Account">
                    {demo ? owner : brief(owner)}
                    {live && <CopyText value={owner} />}
                  </Line>
                  <Line label="Asset">
                    <span className="row">
                      <Usdt />
                      USDT
                    </span>
                  </Line>
                  <Line label="Network">
                    <span className="row">
                      <Bnb />
                      BNB Smart Chain
                    </span>
                  </Line>
                  <button className="link" onClick={() => open("Receive USDT")}>
                    <ArrowDownLeft />
                    Receive funds
                  </button>
                </section>
              </div>
              {recent}
            </>
          )}
          {page === "Transactions" && (
            <section className="panel">
              <div className="tools">
                {filterInput}
                <select
                  aria-label="Filter transactions"
                  value={filter}
                  onChange={(e) => {
                    filterBy(e.target.value);
                    paginate(0);
                  }}
                >
                  {[
                    "All",
                    "Deposit",
                    "Withdrawal",
                    "Transfer",
                    "Payout",
                    "Invoice",
                    "Pending",
                    "Submitted",
                    "Confirmed",
                    "Completed",
                    "Failed",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </div>
              <History
                hide={hide}
                rows={transactions.slice(offset, offset + 10)}
                open={inspectEntry}
              />
              <div className="between foot">
                <span>
                  {transactions.length ? offset + 1 : 0}–
                  {Math.min(transactions.length, offset + 10)} of{" "}
                  {transactions.length}
                </span>
                <div className="row">
                  <button
                    aria-label="Previous page"
                    disabled={offset === 0}
                    onClick={() => paginate(offset - 10)}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    aria-label="Next page"
                    disabled={offset + 10 >= transactions.length}
                    onClick={() => paginate(offset + 10)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
            </section>
          )}
          {page === "Partners" && (
            <section className="panel">
              <div className="tools">{filterInput}</div>
              {b.partners
                .filter((p) => matches(p.name + p.id + p.address))
                .map((p) => (
                  <button
                    className="item"
                    key={p.id}
                    onClick={() => addPartner(p)}
                  >
                    <Mark name={p.name} />
                    <strong>
                      {p.name}
                      <small>{p.id}</small>
                    </strong>
                    <span className="wide">{brief(p.address)}</span>
                    <span className="wide">
                      {hide ? "••" : p.rate / 100 + "%"} share
                    </span>
                    <Status value={p.verified ? "Verified" : "On hold"} />
                    <ChevronRight />
                  </button>
                ))}
              {!b.partners.some((p) => matches(p.name + p.id + p.address)) && (
                <p className="empty">
                  No partners found. Add a partner to set their commission.
                </p>
              )}
            </section>
          )}
          {page === "Payouts" && (
            <>
              <section className="panel pad summary">
                <div>
                  <p>Ready for payout · {ready.length} partners</p>
                  <h1>
                    {money(ready.reduce((a, r) => a + r.amount, 0))}{" "}
                    <small>USDT</small>
                  </h1>
                </div>
                <div>
                  <p>On hold · {due.length - ready.length} partners</p>
                  <h2>
                    {money(
                      due
                        .filter((r) => !r.p.verified)
                        .reduce((a, r) => a + r.amount, 0),
                    )}{" "}
                    USDT
                  </h2>
                </div>
                <button
                  disabled={!ready.length || busy || hide}
                  className="primary"
                  onClick={() => review(ready)}
                >
                  Review payouts
                  <ArrowRight />
                </button>
              </section>
              <section className="panel">
                <h2 className="title">Partner commissions</h2>
                {due.map((r) => (
                  <button
                    className="item"
                    key={r.p.id}
                    onClick={() => {
                      edit(r.p);
                      open("Commission details");
                    }}
                  >
                    <Mark name={r.p.name} />
                    <strong>
                      {r.p.name}
                      <small>
                        {r.rows.length} fee event
                        {r.rows.length === 1 ? "" : "s"}
                      </small>
                    </strong>
                    <span className="wide">{brief(r.p.address)}</span>
                    <Status value={r.p.verified ? "Ready" : "On hold"} />
                    <b>
                      {money(r.amount)} <em>USDT</em>
                    </b>
                    <ChevronRight />
                  </button>
                ))}
                {!due.length && (
                  <p className="empty">
                    {carry.length
                      ? "No whole cents ready yet. Fractional commissions carry forward."
                      : "No unpaid commissions. Import trading fees to start."}
                  </p>
                )}
              </section>
              {!hide && <Carry rows={carry} />}
              <div className="note">
                <LockKeyhole size={18} />
                Only verified partners are included. Review each commission to
                see the fee calculation or make an individual payout.
              </div>
            </>
          )}
          {page === "Invoices" && (
            <section className="panel">
              <div className="tools">{filterInput}</div>
              {b.invoices
                .filter((i) => matches(i.name + i.id))
                .map((i) => (
                  <button
                    className="item"
                    key={i.id}
                    onClick={() => {
                      view(i);
                      open("Invoice");
                    }}
                  >
                    <FileText />
                    <strong>
                      {i.name}
                      <small>{i.id}</small>
                    </strong>
                    <span className="wide">Due {i.due}</span>
                    <Status
                      value={
                        i.paid
                          ? "Paid"
                          : i.due < new Date().toISOString().slice(0, 10)
                            ? "Overdue"
                            : "Open"
                      }
                    />
                    <b>
                      {money(i.amount)} <em>USDT</em>
                    </b>
                    <ChevronRight />
                  </button>
                ))}
              {!b.invoices.some((i) => matches(i.name + i.id)) && (
                <p className="empty">No invoices found</p>
              )}
            </section>
          )}
          {page === "Settings" && (
            <section className="panel pad settings">
              <h2>Workspace settings</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = String(
                    new FormData(e.currentTarget).get("name"),
                  ).trim();
                  if (name) save({ ...b, name }, "Workspace updated.");
                }}
              >
                <Field label="Business name" name="name" initial={b.name} />
                <button disabled={busy}>Save changes</button>
              </form>
              <Line label="Display amounts">
                <button onClick={() => mask(!hide)}>
                  {hide ? "Reveal" : "Hide"}
                </button>
              </Line>
              <Line label="Wallet">
                <button
                  onClick={() => (demo ? open("Connect wallet") : disconnect())}
                >
                  {demo ? "Connect wallet" : "Disconnect"}
                </button>
              </Line>
              <Line label="Storage">
                {demo ? "This browser" : "Wallet-linked workspace"}
              </Line>
              {demo && (
                <button onClick={() => open("Reset demo")}>Reset demo</button>
              )}
            </section>
          )}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
        </div>
      )}
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) open("");
          }}
        >
          <div
            className="dialog"
            role="dialog"
            tabIndex={-1}
            ref={dialog}
            aria-modal="true"
            aria-label={modal}
          >
            <div className="between">
              <h2>{modal}</h2>
              <button
                aria-label="Close"
                className="icon noprint"
                disabled={busy}
                onClick={() => open("")}
              >
                <X />
              </button>
            </div>
            {modal === "Workspace" && (
              <>
                <Line label="Workspace">{b.name}</Line>
                <Line label="Wallet">{demo ? owner : brief(owner)}</Line>
                <p>
                  {demo
                    ? "You’re using sample data stored in this browser. No real funds move."
                    : "BNB Smart Chain · Mainnet. Reconnect with the same wallet to return to your records."}
                </p>
                {demo ? (
                  <button
                    className="primary"
                    onClick={() => open("Connect wallet")}
                  >
                    <Wallet />
                    Connect wallet
                  </button>
                ) : (
                  <button onClick={disconnect}>
                    <LogOut />
                    Disconnect
                  </button>
                )}
                <button onClick={() => go("Settings")}>
                  <Settings />
                  Workspace settings
                </button>
              </>
            )}
            {modal === "Connect wallet" && (
              <>
                <p>
                  Open a separate live workspace on BNB Chain. Demo records stay
                  in this browser.
                </p>
                <div className="note">
                  <ShieldCheck size={20} />
                  <div>
                    Sign in to Blackbook, then authorize a Hinkal session. Each
                    payment requires a separate signature. Your workspace stores
                    counterparty and payment details off-chain.
                  </div>
                </div>
                {storage === undefined ? (
                  <p role="status">Checking workspace storage…</p>
                ) : !storage ? (
                  <p className="error" role="alert">
                    Live sign-in is paused because workspace storage is
                    unavailable. You can still use the demo.
                  </p>
                ) : (
                  <>
                    {configured ? (
                      <Embedded busy={busy} connect={connect} />
                    ) : (
                      <p>
                        Embedded sign-in needs Turnkey configuration. You can
                        use a browser wallet now.
                      </p>
                    )}
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => connect()}
                    >
                      <Wallet />
                      Connect browser wallet
                    </button>
                  </>
                )}
                <button onClick={() => open("")}>Continue in demo mode</button>
              </>
            )}
            {modal === "Reset demo" && (
              <>
                <p>
                  Replace all demo records in this browser with the original
                  sample data?
                </p>
                <div className="reset-actions">
                  <button onClick={() => open("")} disabled={busy}>
                    Cancel
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      save(
                        { ...example(), version: b.version },
                        "Demo restored.",
                      )
                    }
                  >
                    Reset demo data
                  </button>
                </div>
              </>
            )}
            {modal === "Help center" && (
              <>
                <h3>First payout</h3>
                <p>
                  Add a partner and verify their BNB address independently.
                  Import the trading fee CSV in Payouts. Review the rate and
                  reversals before approving. Open a payout in Transactions to
                  check its privacy report and download a redacted copy.
                </p>
                <Privacy kind="Transfer" />
                <h3>Access and recovery</h3>
                <p>
                  Sign in with your original wallet and account. Keep a backup
                  sign-in method with your wallet provider. Blackbook cannot
                  recover keys. If a submission is uncertain, check the original
                  wallet and Hinkal before doing anything else. Use Reconcile
                  payout only if you have the original hash and independently
                  confirmed the affiliate’s private credit.
                </p>
                <a
                  href="https://hinkal.io/docs/hinkal-api-faq"
                  target="_blank"
                  rel="noreferrer"
                >
                  Hinkal documentation ↗
                </a>
              </>
            )}
            {modal === "Notifications" && (
              <>
                {!!ready.length && (
                  <button onClick={() => go("Payouts")}>
                    {ready.length} partner payouts ready <ArrowRight />
                  </button>
                )}
                {!!(due.length - ready.length) && (
                  <button onClick={() => go("Partners")}>
                    Review unverified partners <ArrowRight />
                  </button>
                )}
                {b.entries.slice(0, 3).map((t) => (
                  <button key={t.id} onClick={() => inspectEntry(t)}>
                    {t.kind} · {t.status}
                    <small>{fmtDate(t.at)}</small>
                  </button>
                ))}
                {!due.length && !b.entries.length && <p>You’re up to date.</p>}
              </>
            )}
            {modal === "Receive USDT" && (
              <>
                {demo ? (
                  <p>
                    Demo funds are simulated. Use Deposit to add sample USDT.
                  </p>
                ) : (
                  <>
                    {vault ? (
                      vaultInfo(vault)
                    ) : (
                      <>
                        <div className="qr">
                          <QRCodeSVG value={owner} />
                        </div>
                        <code>{owner}</code>
                        <CopyText value={owner} />
                        <p>
                          Receive BEP-20 USDT at this public BNB Smart Chain
                          address, then use Deposit to shield it. For direct
                          private credit you can request a temporary Hinkal
                          address.
                        </p>
                      </>
                    )}
                    <button disabled={busy} onClick={() => receive()}>
                      {vault
                        ? "Generate fresh address"
                        : "Request Hinkal receive address"}
                    </button>
                  </>
                )}
                <button onClick={() => start("Deposit")}>Deposit USDT</button>
              </>
            )}
            {["Deposit USDT", "Withdraw USDT", "Send privately"].includes(
              modal,
            ) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  review();
                }}
              >
                <Privacy kind={action} />
                {action !== "Deposit" ? (
                  <>
                    <label>
                      Recipient wallet
                      <input
                        required
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                        placeholder="0x…"
                        autoComplete="off"
                      />
                    </label>
                    <select
                      aria-label="Choose a partner"
                      value={
                        b.partners.some((p) => p.address === target)
                          ? target
                          : ""
                      }
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">Choose a verified partner</option>
                      {b.partners
                        .filter((p) => p.verified)
                        .map((p) => (
                          <option key={p.id} value={p.address}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </>
                ) : (
                  live && (
                    <button type="button" onClick={() => open("Receive USDT")}>
                      Show public funding address
                    </button>
                  )
                )}
                <label>
                  Amount in USDT
                  <input
                    required
                    placeholder="0.00"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <p>
                  {demo ? "Demo · " : ""}
                  {action === "Deposit"
                    ? demo
                      ? "Add simulated funds"
                      : "From your connected wallet"
                    : available === undefined
                      ? "Refresh your balance"
                      : money(available) + " USDT available"}
                </p>
                <button className="primary" disabled={busy || hide}>
                  Review payment <ArrowRight />
                </button>
                {hide && (
                  <button type="button" onClick={() => mask(false)}>
                    Reveal amounts
                  </button>
                )}
              </form>
            )}
            {modal === "Review payment" && quote && (
              <>
                <Privacy kind={draft[0].kind} />
                {draft.map((t) => (
                  <div className="review" key={t.id}>
                    <Line label={t.name}>{money(t.amount)} USDT</Line>
                    {t.kind === "Payout" && (
                      <Line label="Estimated payout fee">
                        {money(t.fee)} USDT
                      </Line>
                    )}
                    <code>{t.address}</code>
                  </div>
                ))}
                <Line label={deposit ? "Shield amount" : "Recipients receive"}>
                  {money(net)} USDT
                </Line>
                <Line
                  label={
                    draft[0].kind === "Payout"
                      ? "Total estimated fees"
                      : "Estimated fee"
                  }
                >
                  {money(fees)} USDT
                </Line>
                <Line label={deposit ? "Deposit total" : "Estimated debit"}>
                  {money(net + fees)} USDT
                </Line>
                {insufficient && (
                  <p className="error">
                    Insufficient or stale balance. Refresh your wallet or
                    deposit funds.
                  </p>
                )}
                <p>
                  {demo
                    ? "Demo only. No funds will move."
                    : deposit
                      ? "BNB network gas is additional. Approve only the displayed amount."
                      : "BNB Chain mainnet · " +
                        draft.length +
                        " individual signatures. Fees rounded up to cents. Quotes expire in 60 seconds."}
                </p>
                <button
                  className="primary"
                  disabled={busy || insufficient}
                  onClick={settle}
                >
                  <LockKeyhole />
                  {demo ? "Confirm demo payment" : "Authorize on mainnet"}
                </button>
              </>
            )}
            {modal === "Pending payouts" &&
              pending.map((t) => (
                <button key={t.id} onClick={() => inspectEntry(t)}>
                  {t.name} · {money(t.amount)} USDT
                  <small>{fmtDate(t.at)}</small>
                  <ChevronRight />
                </button>
              ))}
            {modal === "Privacy report" && entry?.kind === "Payout" && (
              <>
                <PrivacyReport
                  entry={entry}
                  demo={demo}
                  hide={hide}
                  {...receipt}
                />
                <button className="noprint" onClick={() => inspectEntry(entry)}>
                  Back to transaction
                </button>
              </>
            )}
            {modal === "Reconcile payout" && live && entry && !hide && (
              <>
                <Reconcile
                  key={entry.id}
                  entry={entry}
                  owner={owner}
                  version={b.version}
                  busy={busy}
                  run={run}
                  clearError={() => fail("")}
                  match={async (hash) => {
                    await live.check();
                    const updated: Book = await localApi("matchPayout", {
                      owner,
                      reference: entry.id,
                      version: b.version,
                      hash,
                      attested: true,
                    });
                    setBook(updated);
                    inspectEntry(
                      updated.entries.find((t) => t.id === entry.id)!,
                    );
                    notify("Receipt matched. No new payment sent.");
                  }}
                />
                <button disabled={busy} onClick={() => inspectEntry(entry)}>
                  Back to transaction
                </button>
              </>
            )}
            {modal === "Transaction details" && entry && (
              <>
                <div className="receipt">
                  <Brand />
                  <h1>{money(entry.amount)} USDT</h1>
                  <Status value={entry.status} />
                </div>
                <Line label={entry.kind}>{entry.name}</Line>
                <Line label="Network">
                  BNB Chain · {demo ? "Demo" : "Mainnet"}
                </Line>
                <Line label="Time">{new Date(entry.at).toLocaleString()}</Line>
                {entry.relayFeeUsdt ? (
                  <Line label="Relay fee">
                    {hide ? "••••" : entry.relayFeeUsdt} USDT
                  </Line>
                ) : (
                  <Line label="Est. fee">{money(entry.fee)} USDT</Line>
                )}
                {entry.reconciledAt && (
                  <Line label="Matched by owner">
                    {new Date(entry.reconciledAt).toLocaleString()}
                  </Line>
                )}
                <Line label="Reference">{entry.id}</Line>
                <code>{entry.address}</code>
                {entry.breakdown && !hide && (
                  <pre className="breakdown">{entry.breakdown}</pre>
                )}
                {entry.kind === "Payout" && (
                  <button
                    className="noprint"
                    disabled={busy}
                    onClick={() => open("Privacy report")}
                  >
                    <ShieldCheck />
                    Privacy report
                  </button>
                )}
                {entry.hash && (
                  <a
                    href={"https://bscscan.com/tx/" + entry.hash}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on BscScan ↗
                  </a>
                )}
                {!demo &&
                entry.status === "Pending" &&
                recoveryId === entry.id &&
                !entry.hash ? (
                  <form
                    className="noprint"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(async () => {
                        const updated: Book = await localApi(
                          "releaseUnsigned",
                          { owner, reference: entry.id, version: b.version },
                        );
                        setBook(updated);
                        setRecoveryId(undefined);
                        go("Payouts");
                        notify(
                          "Original commission restored. No payment was sent.",
                        );
                      });
                    }}
                  >
                    <p>
                      Turnkey rejected this signature. Restore the original
                      commission only if you verified that no payment was
                      submitted. This marks the attempt as failed and keeps its
                      history.
                    </p>
                    <label className="check">
                      <input type="checkbox" required disabled={busy || hide} />
                      I verified that this payment was never submitted.
                    </label>
                    <button className="primary" disabled={busy || hide}>
                      Restore unpaid commission
                    </button>
                  </form>
                ) : (
                  !demo && (
                    <p>
                      {entry.failure ??
                        (entry.status === "Pending"
                          ? "Unresolved submission. Do not resend. Check your wallet history."
                          : "Chain confirmation alone does not verify the recipient’s private balance. Confirm receipt separately.")}
                    </p>
                  )
                )}
                {live &&
                  entry.kind === "Payout" &&
                  entry.status === "Pending" &&
                  !entry.hash &&
                  recoveryId !== entry.id && (
                    <button
                      className="primary noprint"
                      disabled={busy || hide}
                      onClick={() => open("Reconcile payout")}
                    >
                      <RefreshCw />
                      Reconcile payout
                    </button>
                  )}
                <button
                  className="noprint"
                  disabled={hide}
                  onClick={() => window.print()}
                >
                  <Printer />
                  Print or save receipt
                </button>
              </>
            )}
            {["Add partner", "Partner details"].includes(modal) && (
              <form onSubmit={partnerForm}>
                <Field
                  label="Partner name"
                  name="name"
                  initial={partner?.name}
                />
                {!partner ? (
                  <Field
                    label="Partner ID for CSV"
                    name="id"
                    hint="e.g. delta"
                  />
                ) : (
                  <Line label="Partner ID">{partner.id}</Line>
                )}
                <Field
                  label="BNB Smart Chain address"
                  name="address"
                  initial={partner?.address}
                  hint="0x…"
                />
                {partner?.previous && (
                  <p>Previous address · {partner.previous}</p>
                )}
                <Field
                  label="Commission rate (%)"
                  name="rate"
                  initial={partner ? String(partner.rate / 100) : ""}
                  money
                />
                <label className="check">
                  <input
                    name="verified"
                    type="checkbox"
                    defaultChecked={partner?.verified}
                  />
                  I independently verified this wallet.
                </label>
                <p>
                  New rates apply to future imports. Changing an address puts
                  payouts on hold until you verify it again.
                </p>
                <button className="primary" disabled={busy}>
                  Save partner
                </button>
                {partner?.verified && (
                  <button
                    type="button"
                    onClick={() => start("Transfer", partner.address)}
                  >
                    Send privately
                  </button>
                )}
              </form>
            )}
            {modal === "Import fees" && (
              <>
                <p>
                  Import up to 500 trading fee events in USDT. Each event ID
                  must be unique across this workspace. Fees and reversals
                  accept up to 18 decimal places.
                </p>
                <button onClick={() => saveFile("fees.csv", sample)}>
                  <Download />
                  Download template
                </button>
                <label>
                  Source and period
                  <input
                    placeholder="Exchange · December"
                    maxLength={50}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  />
                </label>
                <input
                  type="file"
                  aria-label="Upload fee events"
                  accept=".csv,text/csv"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 200000) {
                      setCsv("");
                      fail("File too large. Use a CSV under 200 KB.");
                      return;
                    }
                    fail("");
                    setCsv(await f.text());
                  }}
                />
                <label>
                  CSV preview
                  <textarea
                    rows={5}
                    value={csv}
                    placeholder={sample}
                    onChange={(e) => setCsv(e.target.value)}
                  />
                </label>
                {csvError && <p className="error">{csvError}</p>}
                {preview && (
                  <>
                    <p>
                      {preview.rows.length} valid{" "}
                      {preview.rows.length === 1 ? "event" : "events"} ·{" "}
                      {money(preview.amount)} USDT in whole-cent commissions
                    </p>
                    {preview.errors.map((s) => (
                      <p key={s} className="error">
                        {s}
                      </p>
                    ))}
                    {!!preview.rows.length && (
                      <section aria-label="Commission calculations">
                        <h3>Commission per event</h3>
                        <p>
                          Exact shares accumulate per partner. Whole cents are
                          payable and smaller fractions carry forward.
                        </p>
                        {!hide && !preview.errors.length && (
                          <Carry rows={preview.carry} preview />
                        )}
                        <ul
                          className="event-preview"
                          tabIndex={0}
                          aria-label="Fee events"
                        >
                          {preview.rows.map((row) => {
                            const value = displayEvent(row);
                            return (
                              <li key={row.id}>
                                <div className="between">
                                  <strong>
                                    {row.partner} · {row.id}
                                  </strong>
                                  <b>{hide ? "••••" : value.share} USDT</b>
                                </div>
                                <small>
                                  {hide
                                    ? "••••"
                                    : "(" +
                                      value.fees +
                                      " − " +
                                      value.reversal +
                                      ") × " +
                                      value.rate +
                                      "%"}
                                </small>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    )}
                  </>
                )}
                <button
                  className="primary"
                  disabled={
                    busy || !preview?.rows.length || !!preview.errors.length
                  }
                  onClick={() =>
                    save(
                      { ...b, events: [...b.events, ...preview!.rows] },
                      "Fees imported.",
                    )
                  }
                >
                  Import events
                </button>
              </>
            )}
            {modal === "Commission details" &&
              partner &&
              due
                .filter((r) => r.p.id === partner.id)
                .map((r) => (
                  <div className="stack" key={partner.id}>
                    <h3>{r.p.name}</h3>
                    <code>{r.p.address}</code>
                    {r.rows.map((row) => {
                      const value = displayEvent(row);
                      return (
                        <div key={row.id}>
                          <p>
                            {row.source} · {row.id}
                          </p>
                          <Line label="Fees − reversals">
                            {hide
                              ? "••••"
                              : value.fees + " − " + value.reversal}
                          </Line>
                          <Line
                            label={
                              hide
                                ? "Commission"
                                : value.rate +
                                  "% share" +
                                  (value.legacyRounded
                                    ? " · legacy rounding"
                                    : "")
                            }
                          >
                            {hide ? "••••" : value.share} USDT
                          </Line>
                        </div>
                      );
                    })}
                    <Line label="Payable now">{money(r.amount)} USDT</Line>
                    {!hide && (
                      <Carry
                        rows={carry.filter((x) => x.partner === partner.id)}
                        preview
                      />
                    )}
                    {r.p.verified ? (
                      <button
                        className="primary"
                        disabled={busy || hide}
                        onClick={() => review([r])}
                      >
                        Review payout
                      </button>
                    ) : (
                      <button onClick={() => addPartner(r.p)}>
                        Verify partner
                      </button>
                    )}
                  </div>
                ))}
            {modal === "New invoice" && (
              <form onSubmit={newInvoice}>
                <Field label="Bill to" name="name" />
                <Field label="Description" name="description" />
                <Field label="Amount in USDT" name="amount" money />
                <label>
                  Due date
                  <input type="date" name="due" required />
                </label>
                <button className="primary" disabled={busy}>
                  Create invoice
                </button>
              </form>
            )}
            {modal === "Invoice" && invoice && (
              <>
                <div className="receipt">
                  <h3>
                    {b.name} · {invoice.id}
                  </h3>
                  <h1>{money(invoice.amount)} USDT</h1>
                  <Status value={invoice.paid ? "Paid" : "Open"} />
                </div>
                <Line label="Bill to">{invoice.name}</Line>
                <Line label="Description">{invoice.description}</Line>
                <Line label="Due">{invoice.due}</Line>
                {demo ? (
                  <p>Demo invoice · No payment required.</p>
                ) : invoice.vault ? (
                  vaultInfo(invoice.vault)
                ) : (
                  <>
                    <p>
                      Pay in BEP-20 USDT on BNB Smart Chain. Public address and
                      payment amount will be visible.
                    </p>
                    <code>{owner}</code>
                    <div className="qr">
                      <QRCodeSVG value={owner} />
                    </div>
                  </>
                )}
                {!demo &&
                  !invoice.paid &&
                  (!invoice.vault || invoice.vault.expires <= Date.now()) && (
                    <button
                      className="noprint"
                      disabled={busy}
                      onClick={() => receive(invoice)}
                    >
                      Use a new Hinkal receive address
                    </button>
                  )}
                {invoice.paid && (
                  <Line label="Payment reference">{invoice.paid}</Line>
                )}
                <button
                  className="noprint"
                  disabled={hide}
                  onClick={() => window.print()}
                >
                  <Printer />
                  Print or save PDF
                </button>
                {!invoice.paid && (
                  <button
                    className="noprint"
                    disabled={hide}
                    onClick={() => open("Record payment")}
                  >
                    Record payment
                  </button>
                )}
              </>
            )}
            {modal === "Record payment" && invoice && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const ref = demo
                    ? id()
                    : String(new FormData(e.currentTarget).get("ref")).trim();
                  if (!demo && !/^0x[a-f0-9]{64}$/i.test(ref)) {
                    fail("Enter a BNB Chain transaction hash.");
                    return;
                  }
                  if (
                    b.invoices.some(
                      (i) => i.paid?.toLowerCase() === ref.toLowerCase(),
                    )
                  ) {
                    fail("Reference already used.");
                    return;
                  }
                  const next = {
                    ...b,
                    invoices: b.invoices.map((i) =>
                      i.id === invoice.id ? { ...i, paid: ref } : i,
                    ),
                  };
                  save(
                    demo
                      ? reserve(next, {
                          id: ref,
                          invoice: invoice.id,
                          kind: "Invoice",
                          amount: invoice.amount,
                          name: invoice.name,
                          address: owner,
                          fee: 0,
                          at: Date.now(),
                          status: "Completed",
                        })
                      : next,
                    "Payment recorded.",
                  );
                }}
              >
                <p>
                  {demo
                    ? "Simulate receiving " +
                      money(invoice.amount) +
                      " USDT in the demo wallet."
                    : "This is a manual record. Verify the public deposit independently. It will not change your shielded balance."}
                </p>
                {!demo && (
                  <Field label="Verified transaction hash" name="ref" />
                )}
                <button className="primary" disabled={busy}>
                  Mark as paid
                </button>
              </form>
            )}
            {busy && (
              <p role="status">
                {modal === "Reconcile payout"
                  ? "Checking the receipt and workspace…"
                  : "Working… Check your wallet for any requests."}
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

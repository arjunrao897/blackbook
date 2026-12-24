import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  ChevronRight,
  ShieldCheck,
  ChevronDown,
} from "lucide-react";
import { type Entry, fmtDate, usd, incoming } from "../lib/ledger";

export function Brand() {
  return (
    <div className="brand">
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="currentColor"
        aria-hidden
      >
        <path d="M1 7 15 1h14L15 7v18L1 31zM18 9l13-6v10l-13 6zm0 13 13-6v9l-13 6z" />
      </svg>
      Blackbook
    </div>
  );
}
export function Bnb() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="16" fill="#f4b900" />
      <path
        fill="white"
        d="m16 4 7 7-2.8 2.8L16 9.6l-4.2 4.2L9 11zm0 24-7-7 2.8-2.8 4.2 4.2 4.2-4.2L23 21zM4 16l3-3 3 3-3 3zm9 0 3-3 3 3-3 3zm9 0 3-3 3 3-3 3z"
      />
    </svg>
  );
}
export function Usdt() {
  return (
    <svg width="19" height="19" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#25ad8a" />
      <path d="M7.8 8h16.4v4H18v13h-4V12H7.8Z" fill="white" />
      <ellipse
        cx="16"
        cy="16.2"
        rx="10.8"
        ry="2.2"
        stroke="white"
        strokeWidth="1.35"
        fill="none"
      />
    </svg>
  );
}
export function Waves() {
  return (
    <svg
      className="waves"
      viewBox="0 0 550 270"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id="wave">
          <stop stopColor="#0c875c" stopOpacity="0" />
          <stop offset=".45" stopColor="#32c589" stopOpacity=".48" />
          <stop offset="1" stopColor="#8ffac3" stopOpacity=".95" />
        </linearGradient>
      </defs>
      {Array.from({ length: 66 }, (_, i) => (
        <path
          key={i}
          d={`M 30 ${260 + i * 1.1} C 245 ${285 - i * 4.6}, 385 ${-110 + i * 6.4}, 580 ${66 + i * 3.2}`}
          fill="none"
          stroke="url(#wave)"
          strokeWidth=".85"
        />
      ))}
    </svg>
  );
}
export function Mark({ name }: { name: string }) {
  const marks: Record<string, [string, string]> = {
    "Nova Capital": [
      "#151a25",
      "M3 21 10 4h5L8 21zm8 0 5-12 5 12h-5l-1-3-1 3z",
    ],
    "Atlas Trading": ["#2864e8", "M2 20 11 4l3 6-5 10zm10 0 4-8 6 8z"],
    "Orbit Labs": [
      "#7654de",
      "M4 10a8 8 0 0 1 15-3L6 18a8 8 0 0 1-2-8m4 10L21 9A9 9 0 0 1 8 20",
    ],
    "Vertex Markets": ["#f57639", "M2 5h5l5 10 5-10h5l-8 15h-4z"],
    "Prism Finance": ["#0a9489", "m12 2 9 18h-5l-4-9-4 9H3z"],
    "Harbor Labs": ["#254455", "M4 4h6v6h4V4h6v16h-6v-6h-4v6H4z"],
  };
  const m = marks[name];
  return (
    <span
      className="mark"
      style={Array.isArray(m) ? { background: m[0], color: "white" } : {}}
    >
      {Array.isArray(m) ? (
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path fill="currentColor" d={m[1]} />
        </svg>
      ) : name.includes("wallet") ? (
        <Wallet size={18} />
      ) : (
        name.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}
export function Status({ value }: { value: string }) {
  return <span className={"status " + value.split(" ")[0]}>{value}</span>;
}
export function History({
  rows,
  hide,
  open,
}: {
  rows: Entry[];
  hide: boolean;
  open: (t: Entry) => void;
}) {
  return (
    <div className="table">
      <div className="tr head">
        <span>Counterparty</span>
        <span>Type</span>
        <span>Date</span>
        <span>Status</span>
        <span>Amount</span>
        <span />
      </div>
      {rows.map((t) => (
        <button className="tr" key={t.id} onClick={() => open(t)}>
          <strong>
            <Mark name={t.name} />
            <span>
              {t.name}
              <small className="mobile">
                {t.kind} · {t.status}
              </small>
            </span>
          </strong>
          <span className="type">
            {incoming(t) ? <ArrowDownLeft /> : <ArrowUpRight />}
            {t.kind}
          </span>
          <span>{fmtDate(t.at)}</span>
          <span>
            <Status value={t.status} />
          </span>
          <b className={incoming(t) ? "positive" : ""}>
            {hide ? "••••" : (incoming(t) ? "+" : "−") + usd(t.amount)}{" "}
            <em>USDT</em>
          </b>
          <ChevronRight size={16} />
        </button>
      ))}
      {!rows.length && <p className="empty">No matching transactions</p>}
    </div>
  );
}
export function Chart({ entries, hide }: { entries: Entry[]; hide: boolean }) {
  const [range, setRange] = useState(7),
    [hover, focus] = useState<number | null>(null);
  const days = Array.from({ length: range }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1 - range);
    const rows = entries.filter(
      (e) =>
        ["Completed", "Confirmed"].includes(e.status) &&
        new Date(e.at).toDateString() === d.toDateString(),
    );
    return {
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      day: d.toLocaleDateString("en-US", { weekday: "short" }),
      values: [true, false].map((v) =>
        rows.filter((e) => incoming(e) === v).reduce((a, e) => a + e.amount, 0),
      ),
    };
  });
  const max = Math.max(100, ...days.flatMap((d) => d.values));
  const scale = 10 ** Math.floor(Math.log10(max)) / 2;
  const top = Math.ceil(max / (scale * 0.8)) * scale * 0.8;
  const compact = (n: number) =>
    new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(n / 100);
  return (
    <section className="chart panel">
      <div className="between">
        <h2>Cash flow</h2>
        <div className="select">
          <select
            aria-label="Chart period"
            value={range}
            onChange={(e) => {
              setRange(+e.target.value);
              focus(null);
            }}
          >
            {[7, 14, 30].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
      </div>
      <div className="legend">
        <i />
        Inflow
        <i />
        Outflow
      </div>
      <div className="bars" onMouseLeave={() => focus(null)}>
        {[1, 0.75, 0.5, 0.25, 0].map((r) => (
          <div key={r} className="gridline" style={{ bottom: r * 100 + "%" }}>
            <span>{hide ? "••" : compact(r * top)}</span>
          </div>
        ))}
        {days.map((d, i) => (
          <div
            className="day"
            key={i}
            onMouseEnter={() => focus(i)}
            onClick={() => focus(i)}
            tabIndex={0}
            onFocus={() => focus(i)}
            onBlur={() => focus(null)}
          >
            {d.values.map((v, j) => (
              <i
                key={j}
                style={{ height: hide ? "0%" : (100 * v) / top + "%" }}
              />
            ))}
            {(range === 7 || i % Math.ceil(range / 6) === 0) && (
              <small>{range === 7 ? d.day : d.label}</small>
            )}
          </div>
        ))}
        {hover !== null && !hide && (
          <div
            className="tip"
            style={{
              left: ((hover + 0.5) * 100) / range + "%",
              transform: `translateX(-${((hover + 0.5) * 100) / range}%)`,
            }}
          >
            {days[hover].label}
            <br />
            In &nbsp; {usd(days[hover].values[0])} USDT
            <br />
            Out {usd(days[hover].values[1])} USDT
          </div>
        )}
      </div>
    </section>
  );
}

export function Privacy({ kind }: { kind: string }) {
  return (
    <div className="note">
      <ShieldCheck size={19} />
      <div>
        <strong>
          {kind === "Deposit"
            ? "Public to private"
            : kind === "Withdrawal"
              ? "Private to public"
              : "Private to private"}
        </strong>
        <p>
          {kind === "Deposit"
            ? "Your funding wallet and amount are visible on BNB Chain. Shielding can require a token approval and BNB for gas."
            : kind === "Withdrawal"
              ? "The recipient and amount will be public. A relayer submits the withdrawal."
              : "Hinkal shields the amount and direct wallet link on-chain. The recipient needs Hinkal to access the funds. Timing can still reveal patterns."}
        </p>
      </div>
    </div>
  );
}

"use client";

import {
  ArrowUpRight,
  Building2,
  Download,
  Globe,
  LockKeyhole,
  Wallet,
} from "lucide-react";
import { brief, usd, type Entry } from "../lib/ledger";
import {
  audiences,
  limits,
  payoutReport,
  redactedReport,
  type VerifiedFee,
} from "../lib/privacy-report";
import styles from "./privacy-report.module.css";

const icons = [Building2, Wallet, Globe];

type Props = {
  entry: Entry;
  demo: boolean;
  hide?: boolean;
  evidence?: VerifiedFee;
  checking?: boolean;
  error?: string;
};

export function PrivacyReport({
  entry,
  demo,
  hide,
  evidence,
  checking,
  error,
}: Props) {
  const { hash, checked, status, summary, review } = payoutReport(
    entry,
    demo,
    checking || error ? undefined : evidence,
  );
  function download() {
    const file = new Blob([redactedReport(entry, demo, checked)], {
      type: "text/html;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "blackbook-privacy-report.html";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  }
  return (
    <div className={styles.report}>
      <section className={styles.record} aria-label="Payout evidence">
        <div className={styles.heading}>
          <span>
            <LockKeyhole size={14} aria-hidden />
            Hinkal · Private payout
          </span>
          <b>{demo ? "Demo" : "BNB Chain"} · USDT</b>
        </div>
        <div className={styles.values}>
          <div>
            <small>Commission in ledger</small>
            <strong>{hide ? "••••" : usd(entry.amount)}</strong>
          </div>
          <div>
            <small>Public relay fee</small>
            <strong>
              {checked
                ? hide
                  ? "••••"
                  : checked.feeUsdt
                : demo
                  ? "No transaction"
                  : "Unverified"}
            </strong>
          </div>
        </div>
        {hash && !hide && (
          <div className={styles.explorer}>
            {checked && <span>Block {checked.blockNumber}</span>}
            <a
              href={"https://bscscan.com/tx/" + hash}
              target="_blank"
              rel="noreferrer"
            >
              BscScan · {brief(hash)} <ArrowUpRight size={14} aria-hidden />
            </a>
          </div>
        )}
      </section>
      <div role="status" className={styles.evidence}>
        <h3>{checking && !demo ? "Checking receipt…" : status}</h3>
        {(!checking || demo) && <p>{summary}</p>}
        {review && <p>{review}</p>}
        {error && !demo && (
          <p className={styles.warning}>
            Receipt check unavailable. Review the original transaction.
          </p>
        )}
      </div>
      <section>
        <h3>Who can see what?</h3>
        <dl className={styles.visibility}>
          {audiences.map(({ title, detail }, index) => {
            const Icon = icons[index];
            return (
              <div key={title}>
                <dt>
                  <Icon size={17} aria-hidden />
                  {title}
                </dt>
                <dd>{detail}</dd>
              </div>
            );
          })}
        </dl>
        <p className={styles.limits}>{limits}</p>
      </section>
      <div className={styles.action}>
        <button
          type="button"
          className="primary"
          disabled={checking && !demo}
          onClick={download}
        >
          <Download aria-hidden /> Download redacted report
        </button>
        <small>Offline HTML · No names, dates, amounts or identifiers.</small>
      </div>
    </div>
  );
}

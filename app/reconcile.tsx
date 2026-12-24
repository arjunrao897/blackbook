"use client";
import { useState } from "react";
import { CheckCircle2, ExternalLink, ShieldCheck } from "lucide-react";
import { type Entry, usd } from "../lib/ledger";
import { type PayoutEvidence } from "../lib/receipt";
import { localApi } from "../lib/wallet";

// A tab can retain the returned hash if storage fails after broadcast. This
// is only a hint for the operator, never trusted as authorization or proof.
function key(id: string) {
  return "bb-receipt:" + id;
}
export function rememberHash(id: string, hash?: string) {
  try {
    if (hash) sessionStorage.setItem(key(id), hash);
    else sessionStorage.removeItem(key(id));
  } catch {
    // The ledger remains authoritative even when tab storage is unavailable.
  }
}
function rememberedHash(id: string) {
  try {
    return sessionStorage.getItem(key(id)) ?? "";
  } catch {
    return "";
  }
}

export function Reconcile({
  entry,
  owner,
  version,
  busy,
  run,
  match,
  clearError,
}: {
  entry: Entry;
  owner: string;
  version: number;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  match: (hash: string) => Promise<void>;
  clearError: () => void;
}) {
  const [hash, setHash] = useState(() => rememberedHash(entry.id));
  const [evidence, setEvidence] = useState<PayoutEvidence>();
  const [checked, attest] = useState(false);
  return (
    <form
      className="match"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          if (!evidence) {
            setEvidence(
              await localApi("checkPayout", {
                owner,
                version,
                reference: entry.id,
                hash: hash.trim(),
              }),
            );
          } else if (checked && evidence.hash === hash.trim().toLowerCase()) {
            await match(evidence.hash);
            rememberHash(entry.id);
          }
        });
      }}
    >
      <div className="note">
        <ShieldCheck size={18} />
        <div>
          <strong>Match an existing payment</strong>
          <p>
            This updates the ledger only. Do not resend the payout. Leave it
            pending if you cannot confirm the original transaction.
          </p>
        </div>
      </div>
      <div>
        <h3>
          {entry.name} · {usd(entry.amount)} USDT
        </h3>
        <code>{entry.address}</code>
        <small>{new Date(entry.at).toLocaleString()}</small>
      </div>
      <label>
        Original Hinkal transaction hash
        <input
          required
          placeholder="0x…"
          value={hash}
          disabled={busy}
          spellCheck={false}
          autoComplete="off"
          maxLength={80}
          pattern="0x[A-Fa-f0-9]{64}"
          title="Enter 0x followed by 64 hex digits"
          onChange={(e) => {
            setHash(e.target.value.trim());
            setEvidence(undefined);
            attest(false);
            clearError();
          }}
        />
      </label>
      {evidence && (
        <>
          <section className="match-evidence">
            <h3>
              <CheckCircle2 size={16} /> Hinkal receipt checked
            </h3>
            <a
              href={"https://bscscan.com/tx/" + evidence.hash}
              target="_blank"
              rel="noreferrer"
            >
              BNB Chain · Block {evidence.blockNumber}{" "}
              <ExternalLink size={13} />
            </a>
            <p>
              {new Date(evidence.blockTime).toLocaleString()} ·{" "}
              {evidence.confirmations.toLocaleString("en-US")} confirmations
            </p>
            <p>Relay fee · {evidence.feeUsdt} USDT</p>
          </section>
          <p>
            The public receipt cannot prove who was paid or how much. Check the
            original relay record and the affiliate’s private balance before
            matching.
          </p>
          <label className="check">
            <input
              required
              type="checkbox"
              checked={checked}
              disabled={busy}
              onChange={(e) => attest(e.target.checked)}
            />
            I verified this is the original transaction and the affiliate
            received {usd(entry.amount)} USDT privately.
          </label>
        </>
      )}
      <button
        className="primary"
        disabled={busy || !hash.trim() || (!!evidence && !checked)}
      >
        {evidence ? "Confirm match" : "Check receipt"}
      </button>
    </form>
  );
}

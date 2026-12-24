import type { Entry } from "./ledger";
import type { PayoutEvidence } from "./receipt";

// Only the receipt verifier supplies these values. Never use the quote as the
// observed fee, or a receipt from a previously selected payout.
export type VerifiedFee = Pick<
  PayoutEvidence,
  "hash" | "blockNumber" | "feeUsdt"
>;

export const audiences = [
  {
    title: "Trading platform",
    detail:
      "Operators see the affiliate, wallet, fee events, rate and commission in the workspace.",
  },
  {
    title: "Affiliate",
    detail:
      "Affiliates see their private balance. The platform chooses whether to share the calculation.",
  },
  {
    title: "Public on BNB Chain",
    detail:
      "Observers see the time, Hinkal call and relay fee. The commission and direct wallet link stay shielded.",
  },
] as const;

export const limits =
  "Deposits and withdrawals are public. Timing and distinctive amounts can still suggest a relationship.";

export function payoutReport(
  entry: Entry,
  demo: boolean,
  evidence?: VerifiedFee,
) {
  const hash =
    !demo && entry.hash && /^0x[a-f0-9]{64}$/i.test(entry.hash)
      ? entry.hash
      : undefined;
  const confirmed =
    entry.kind === "Payout" && entry.status === "Confirmed" && !demo;
  const checked =
    confirmed &&
    hash &&
    evidence &&
    evidence.hash.toLowerCase() === hash.toLowerCase() &&
    Number.isSafeInteger(evidence.blockNumber) &&
    evidence.blockNumber > 0 &&
    /^\d+(\.\d{1,18})?$/.test(evidence.feeUsdt) &&
    /[1-9]/.test(evidence.feeUsdt)
      ? evidence
      : undefined;
  const reviewed = confirmed && hash && !!entry.reconciledAt;
  const status = demo
    ? "Demo payout"
    : checked
      ? "Receipt checked"
      : confirmed
        ? "Confirmed in workspace"
        : entry.status === "Failed"
          ? "Failed payout"
          : entry.status === "Submitted"
            ? "Awaiting confirmation"
            : "Unresolved payout";
  const summary = demo
    ? "Simulated payout. No funds moved and there is no public receipt."
    : checked
      ? "The only public USDT transfer was the relay fee. The receipt cannot verify the private credit."
      : confirmed
        ? "The workspace records a confirmation. The public fee is unverified in this report."
        : entry.status === "Failed"
          ? "The workspace records a failed attempt. This report provides no evidence of payment."
          : "Settlement is uncertain. Check the original payment and the affiliate’s private balance. Do not resend.";
  const review = reviewed
    ? "The owner manually matched the receipt and checked the affiliate’s balance change."
    : undefined;
  return { hash, checked, status, summary, review };
}

// Build from a fixed vocabulary. Never serialize an entry, DOM fragment,
// operator-supplied message or raw receipt into a file intended for sharing.
export function redactedReport(
  entry: Entry,
  demo: boolean,
  evidence?: VerifiedFee,
) {
  const { status, summary, review } = payoutReport(entry, demo, evidence);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Blackbook · Redacted privacy report</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f8f6;color:#162b26;font:15px/1.5 system-ui,sans-serif}
main{max-width:680px;margin:4vh auto;background:white;padding:clamp(20px,5vw,46px);border:1px solid #dae7e1;border-radius:18px}
header{display:flex;justify-content:space-between;gap:1em;flex-wrap:wrap;color:#08664d;align-items:center}
b,h1,h2{letter-spacing:-.03em}b{font-size:20px}h1{font-size:28px;line-height:1.2}h2{font-size:16px;margin:0 0 4px}
p{margin:0;color:#41534e}p+p{margin-top:6px}section{background:#eff8f3;padding:18px;border-radius:12px;margin:20px 0}
dt{font-weight:650}dd{margin:3px 0 14px;color:#41534e}footer{margin-top:20px;padding-top:16px;border-top:1px solid #dae7e1;font-size:13px}
@media print{body{background:white}main{padding:0;border:0;margin:0 auto}}
</style>
</head>
<body>
<main>
<header><b>Blackbook</b><span>Redacted · ${demo ? "Demo" : "BNB Chain mainnet"}</span></header>
<h1>Affiliate payout privacy report</h1>
<section><h2>${status}</h2><p>${summary}</p>${review ? `<p>${review}</p>` : ""}</section>
<h2>Who can see what in a Hinkal private payout?</h2>
<dl>${audiences.map(({ title, detail }) => `<dt>${title}</dt><dd>${detail}</dd>`).join("")}</dl>
<p>${limits}</p>
<footer><p>This summary omits names, wallet addresses, references, amounts, dates and transaction links. It cannot establish that an affiliate was paid.</p></footer>
</main>
</body>
</html>`;
}

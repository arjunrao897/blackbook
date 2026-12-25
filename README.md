# Blackbook

**Private USDT affiliate payouts for trading platforms on BNB Smart Chain.**

[Watch the mainnet demo](https://youtu.be/9NPKr5Zr0Bk) · [Try Blackbook](https://blackbook-iota.vercel.app) · [Read the X introduction](https://x.com/useblackbook/status/2136133818528751856) · [Source code](https://github.com/arjunrao897/blackbook)

A trading platform needs to explain every commission to its finance team. Paying affiliates directly from a public treasury lets competitors follow the same payments, identify recurring partners and estimate their earnings. Blackbook keeps the calculation in the platform’s workspace and uses the **Hinkal API** to settle the payout privately.

In the recorded mainnet run, the affiliate’s private balance rose by **1.50 USDT**. The [public payout receipt](https://bscscan.com/tx/0x0bf73acb19c2029e51e23963c29b23614a63da6327b058c0222068563f022fe8) shows a single USDT transfer of **0.0226800273241819 USDT** from Hinkal to the relayer. We verified the credit separately in the affiliate wallet.

Built for [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) · **Hinkal — Private Transactions on BNB Chain**

## Follow the mainnet payment

We controlled both MetaMask accounts on **BNB Smart Chain mainnet (chain ID 56)**. We used sample trading fees and real BEP-20 USDT. The video combines the funded payment with a separate commission preview and a later review of the original receipt.

| In the video | What to check |
| --- | --- |
| [00:00 · The business problem](https://youtu.be/9NPKr5Zr0Bk?t=0) | Compare what the affiliate received with what a competitor can see on the explorer. |
| [00:22 · Fund the treasury](https://youtu.be/9NPKr5Zr0Bk?t=22) | A **2.00 USDT** public-to-private deposit increases the displayed private balance from 0.47 to 2.47 USDT. |
| [00:36 · Calculate the commission](https://youtu.be/9NPKr5Zr0Bk?t=36) | The operator verifies the destination and imports a fee report. **(15.00 − 0.00) × 10% = 1.50 USDT**. Blackbook rejects the duplicate event and carries fractional cents forward. |
| [01:09 · Pay privately](https://youtu.be/9NPKr5Zr0Bk?t=69) | The platform covers the relay fee. The affiliate’s displayed private balance rises from **0.47 to 1.97 USDT**. Public USDT stays unchanged. |
| [01:39 · Withdraw](https://youtu.be/9NPKr5Zr0Bk?t=99) | The affiliate withdraws **1.00 USDT** to a public address while holding **zero BNB**. The relayer charges USDT. |
| [01:51 · Recover a missing receipt](https://youtu.be/9NPKr5Zr0Bk?t=111) | The commission stays reserved. The owner checks the original relay and private credit, then matches the payment without sending funds again. |
| [02:11 · Share a privacy report](https://youtu.be/9NPKr5Zr0Bk?t=131) | Compare the internal commission with the public fee, then export a redacted explanation of what each party sees. |

The [mainnet report](MAINNET.md) separates the recorded payout in block **141182402** from the earlier funded test in block **141165225**. You can [verify both receipts](MAINNET.md#check-the-public-receipts) with a read-only script and no wallet.

## Try a payout without a wallet

The [live app](https://blackbook-iota.vercel.app) opens in **Demo mode**. The dashboard below contains fictional data. Demo records stay in your browser and no funds move.

1. Open **Payouts → Import fees**. Enter `December trading fees` under **Source and period** and paste the [example CSV](examples/demo-fees.csv) into **CSV preview**.

   ```csv
   event_id,partner_id,fees,reversals
   bb-demo-001,prism,15.00,0.00
   ```

2. Check the **1.50 USDT** commission at 10% and select **Import events**.
3. Select **Prism Finance → Review payout** for the individual payment. The demo shows a 0.03 USDT estimated fee and a 1.53 USDT estimated debit. Choose **Confirm demo payment**.
4. Open the new payout in **Transactions**. Find `bb-demo-001` on the receipt and choose **Privacy report → Download redacted report**.
5. Return to **Payouts** and import the same CSV again. Blackbook flags the duplicate and disables the import. **Settings → Reset demo** restores the sample workspace.

![Blackbook in Demo mode showing a fictional treasury, cash flow and recent payments](docs/dashboard.png)

## What stays private

| Observer | What they can see |
| --- | --- |
| Public chain observer | The deposit account and amount, Hinkal call, relayer, fee, time and public withdrawal destination and amount. The private payout shields the direct wallet link and commission amount. |
| Trading platform | Affiliate identity, wallet, agreed rate, source events, calculation, payment status and receipts. |
| Affiliate | Their private balance and any statement the platform shares. |
| Hinkal API | The client sends the signed operation, including the recipient and amount for a transfer, to Hinkal for processing. |
| Database administrators | Stored off-chain business records, including partner addresses and fee events. |

Timing, distinctive amounts and shared records can still reveal relationships. A public receipt alone cannot establish who received the private payment or how much. The offline HTML report omits names, addresses, amounts, dates, identifiers and transaction links. Treat printed receipts and CSV exports as sensitive.

## How Blackbook works

| Stage | Implementation |
| --- | --- |
| Calculate | The [ledger](lib/ledger.ts) snapshots the rate at import, rejects duplicate IDs and holds changed destinations for operator verification. [Integer arithmetic](lib/commission.ts) preserves each partner’s fractional earnings across imports and payouts. Two 0.06 USDT fees at 10% earn 0.012 USDT, with 0.01 payable and 0.002 carried forward. |
| Authorize | The [wallet client](lib/wallet.ts) opens a Hinkal session, reads private balances and obtains fee quotes. The owner signs each operation. The client uses Hinkal’s [deposit](https://hinkal.io/docs/hinkal-api-api-reference-deposit), [transfer](https://hinkal.io/docs/hinkal-api-api-reference-transfer) and [withdrawal](https://hinkal.io/docs/hinkal-api-api-reference-withdraw) endpoints. |
| Settle | The [workspace API](app/api/book/route.ts) and [storage adapters](lib/workspace-store.ts) enforce versioned writes. [Settlement](lib/settlement.ts) reserves a signed payout before relay. Batch payments run sequentially and may partially settle. |
| Reconcile | [Receipt checks](lib/receipt.ts) require three confirmations, the correct network, Hinkal call, time window and relay fee. [Matching rules](lib/reconciliation.ts) require the owner to confirm the private credit separately. Leave uncertain payouts reserved. |
| Report | The [interface](app/page.tsx) connects fee events to payout receipts. The [privacy report](app/privacy-report.tsx) distinguishes the commission from the verified public fee. The [export](lib/privacy-report.ts) uses fixed text to keep identifying fields out of the file. |

## Run locally

Use **Node.js 24** and npm. Demo mode needs no credentials, hosted database or funded wallet.

```sh
git clone https://github.com/arjunrao897/blackbook.git
cd blackbook
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To verify a fresh checkout, run `npm test`, `npm run check` and `npm run build`. See [setup and testing](docs/SETUP.md) for browser tests, storage and wallet configuration.

**Scope.** Blackbook is a single-owner hackathon prototype with CSV imports. Wallet verification is an operator attestation. Live exchange ingestion and multi-user approvals are outside this build. The funded runs used MetaMask. Optional Turnkey sign-in depends on provider configuration and signing quota. The application has not undergone an independent security audit.

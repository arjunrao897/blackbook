# Blackbook

**Private USDT affiliate payouts for trading platforms on BNB Smart Chain.**

[Try the demo](https://blackbook-iota.vercel.app) · [Watch the 77-second pitch](https://github.com/arjunrao897/blackbook/raw/refs/heads/main/docs/blackbook-pitch.mp4) · [Inspect the payout on BscScan](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12) · [Mainnet results](MAINNET.md)

A trading platform needs a record of how it calculated each commission. Paying affiliates directly from a public treasury can also give competitors a map of its partner network. Blackbook keeps the calculation in the platform’s workspace and settles the commission through the Hinkal API.

Built for the **Hinkal · Private Transactions on BNB Chain** track of the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon).

![Blackbook demo dashboard with a fictional treasury, cash flow and recent partner transactions](docs/dashboard.png)

## Try a payout without a wallet

The [live app](https://blackbook-iota.vercel.app) opens in **Demo mode**. The sample records live in your browser. These steps use simulated balances and require no signatures.

1. Open **Payouts → Import fees**. Enter a source such as `December trading fees` and paste the [example CSV](examples/demo-fees.csv) into **CSV preview**.

   ```csv
   event_id,partner_id,fees,reversals
   bb-demo-001,prism,15.00,0.00
   ```

2. Check that Prism Finance earns **1.50 USDT** at its 10% rate. Select **Import events**.
3. Open **Prism Finance → Review payout**. Check the destination, commission and estimated fee, then select **Confirm demo payment**.
4. Open the new payout in **Transactions** to inspect the calculation. Return to **Payouts** and import the same file again. Blackbook flags the duplicate and blocks the import.

**Settings → Reset demo** restores the original sample data. Use **Demo mode → Connect browser wallet** only if you intend to switch to a separate mainnet workspace.

## What happened on mainnet

On **December 24, 2026**, two controlled MetaMask accounts completed the full affiliate flow on BNB Smart Chain, chain ID **56**. We used [synthetic fee data](examples/mainnet-test.csv) and settled in **real BEP-20 USDT**. The affiliate began with zero BNB.

| Step | Observed result |
| --- | --- |
| Treasury deposit | Approved exactly 2.00 USDT and shielded 2.00 USDT through Hinkal. Remaining allowance was zero. |
| Commission calculation | 15.00 USDT in trading fees, zero reversals and a 10% share produced one 1.50 USDT commission. |
| [Private payout](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12) | The affiliate’s private balance rose from 0.00 to **1.50 USDT**. The treasury’s outstanding commission returned to zero. |
| Duplicate protection | Reimporting the same event produced `Row 2 · Duplicate event ID.` |
| Public withdrawal | The affiliate received **1.00 USDT** publicly and still held zero BNB. |

**Measured cost for this run** was **0.0000465426 BNB** in approval and deposit gas, plus **0.044579 USDT** in combined Hinkal relay fees. MetaMask handled signing without Turnkey. Fees vary with the network and quote.

The [payout transaction](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12) shows the relayer calling Hinkal. Neither test wallet address appeared in its input or logs. The public receipt verifies execution. We verified the **1.50 USDT** credit separately by reconnecting the recipient wallet and checking its private balance. [See the calculation and evidence limits](MAINNET.md).

## What stays private

| Observer | What they can see |
| --- | --- |
| Public chain observer | The deposit account and amount, the relayer’s interaction with Hinkal, relay fees, timing, and the public withdrawal recipient and amount. The private payout hides the direct wallet link and commission amount. |
| Trading platform | Partner identity, verified destination, agreed rate, source events, payment records and receipts. |
| Affiliate | Their private balance and any statement the platform shares with them. |
| Workspace administrators | The off-chain records stored by the application. Access to the database and exported reports requires protection. |

Timing and distinctive amounts can still suggest relationships. We omit the deposit and withdrawal links from this public report because publishing them together would identify both test wallets.

## How it works

- **Partner controls.** A wallet change puts the partner on hold until the operator verifies it again. Verification is an operator attestation.
- **Commission ledger.** Each event saves its rate at import. Blackbook calculates `(fees − reversals) × rate` in integer cents and rounds down per event. A single invalid row blocks the whole file.
- **Hinkal settlement.** The wallet authorizes a session and signs individual operations. Blackbook uses Hinkal’s deposit, private transfer and withdrawal endpoints. Batch payouts run sequentially and can partially settle.
- **Reconciliation.** Blackbook checks for three confirmations. A missing hash leaves an uncertain payment locked. Check the original payment and both balances before taking further action.

| Implementation | Source |
| --- | --- |
| Dashboard, partners, CSV preview, payouts, invoices and receipts | [Next.js interface](app/page.tsx) |
| Fee calculations, holds and duplicate checks | [Ledger](lib/ledger.ts) |
| Wallet connection, Hinkal sessions, quotes and signed operations | [Wallet integration](lib/wallet.ts) |
| Wallet authentication and versioned storage | [Workspace API](app/api/book/route.ts) · [Storage adapters](lib/workspace-store.ts) |
| Conflict handling and restricted recovery | [Settlement](lib/settlement.ts) · [Recovery checks](lib/payout-recovery.ts) |

## Run locally

Use **Node.js 24** and npm. Demo mode needs no API key, database setup or funded wallet.

```sh
git clone https://github.com/arjunrao897/blackbook.git
cd blackbook
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Run `npm test`, `npm run check` and `npm run build` to verify the code. See [setup and testing](docs/SETUP.md) for browser tests, storage, deployment and optional embedded wallets.

## Current scope

Blackbook is a hackathon prototype. Trading data comes from CSV exports. Live exchange ingestion and multi-user approvals are outside this build. The mainnet run used **MetaMask**. Turnkey email and passkey sign-in are optional and depend on the organization’s signing quota.

The source includes a tested fix for pre-submission signing failures and a restricted recovery flow. The hosted demo currently runs the earlier release. The mainnet test above used that release. The application has not undergone an independent security audit.

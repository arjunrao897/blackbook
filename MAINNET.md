# Blackbook mainnet evidence

[Project overview](README.md) · [Mainnet video](https://youtu.be/9NPKr5Zr0Bk) · [Try the app](https://blackbook-iota.vercel.app)

On December 24, 2026, we ran two independent payout tests using two controlled MetaMask accounts on BNB Smart Chain (chain ID 56). Each run used a distinct sample fee event and real USDT. The two payouts have different receipts and relay fees.

| Run | Hinkal payout on BscScan | Public relay fee in USDT | Affiliate private balance shown in Blackbook |
| --- | --- | ---: | --- |
| [Recorded demo](https://youtu.be/9NPKr5Zr0Bk?t=78) | [Block 141182402](https://bscscan.com/tx/0x0bf73acb19c2029e51e23963c29b23614a63da6327b058c0222068563f022fe8) | 0.0226800273241819 | 0.47 → 1.97 USDT |
| First funded test | [Block 141165225](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12) | 0.022539090924559671 | 0.00 → 1.50 USDT |

## Check the public receipts

Open either transaction and inspect the token transfers. Both transactions succeeded. Each shows a single USDT transfer from the [Hinkal contract](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4) to the relayer. That transfer pays the relay fee. The commission does not appear as a public USDT transfer.

For a read-only check, use Node.js 24 in the repository root. No wallet, account or signing key is required.

```sh
npm ci
node scripts/verify-payout.mjs
```

The [verification script](scripts/verify-payout.mjs) checks chain ID 56, transaction hashes, block numbers, success status, the Hinkal destination and method, zero native value, and the direction and exact amount of each [USDT](https://bscscan.com/token/0x55d398326f99059fF775485246999027B3197955) fee. It prints one line per payout. Set `BSC_RPC_URL` to another BNB Smart Chain mainnet RPC if the default provider is unavailable.

**What requires a wallet check.** The receipt alone cannot establish the affiliate’s identity or the private amount. We checked the private credit in the affiliate wallet. [Watch the balance change](https://youtu.be/9NPKr5Zr0Bk?t=88). We also compared both known wallet addresses with each payout’s calldata and logs. Neither address appeared literally. This comparison is separate from the public script, which needs no wallet addresses.

Funding and withdrawal endpoints remain public. Timing, repeated amounts and information shared off-chain can reveal relationships. We omit the deposit and withdrawal hashes here to avoid linking the two accounts.

## How the recorded payment was reconciled

The [reconciliation sequence](https://youtu.be/9NPKr5Zr0Bk?t=111) shows the owner matching the original payout after the workspace lacked its transaction hash. Blackbook reserves the commission during review. The owner checks the original transaction, separately confirms the recipient’s private credit and records the match. This updates the ledger without issuing another payment.

The [automated reconciliation test](tests/match.mjs) uses a disposable local workspace, simulated private balances and the two real receipts above. It rejects the earlier receipt for the later payout, checks the matching fee and verifies the offline export excludes identifying fields. Run `npm run build` and then `node tests/match.mjs` with Chromium and RPC access. See [testing instructions](docs/SETUP.md).

<details>
<summary>View the privacy report from the local test with the recorded mainnet receipt</summary>

The commission comes from the test ledger. The fee and block come from the public receipt. The screenshot illustrates the in-app report before redaction.

![Blackbook privacy report with a 1.50 USDT sample commission and the verified relay fee from block 141182402](docs/privacy-report.png)

</details>

## First funded test

The platform registered a verified affiliate with a 10% commission. The [test CSV](examples/mainnet-test.csv) contains one event with 15.00 USDT in fees and no reversal. Blackbook calculated a **1.50 USDT** commission. The operator chose the individual payout, reviewed the fee and signed the Hinkal transfer. The same CSV could not be imported a second time.

| Step | Evidence | Result |
| --- | --- | --- |
| Approve | BEP-20 approval receipt | Exact allowance of 2.00 USDT to the Hinkal contract |
| Shield | Deposit receipt and treasury wallet | 2.00 USDT private credit, no remaining allowance |
| Pay | [Relayed transaction in block 141165225](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12) | Successful contract call, one public USDT transfer for the relayer fee |
| Verify credit | Affiliate reconnected and refreshed the Hinkal balance | 0.00 → 1.50 USDT private, with no public USDT credit at this point |
| Withdraw | Withdrawal receipt and affiliate wallet | 1.00 USDT public credit, with zero BNB in the affiliate wallet |

### Cost and balance check for the first run

| Cost | Paid by | Measured amount |
| --- | --- | ---: |
| Approval and deposit gas | Treasury | 0.0000465426 BNB |
| Private payout relay | Treasury | 0.022539090924559671 USDT |
| Withdrawal relay | Affiliate | 0.022040091925560673 USDT |
| **Combined relay fees** | **Both accounts** | **0.044579182850120344 USDT** |

The relay fees cover on-chain submission of those two operations. The affiliate received the full 1.50 USDT commission. The platform paid the payout fee separately. The withdrawal fee came from the affiliate’s private balance. This run used no Turnkey signatures.

| Balance after the test | USDT, rounded to six decimals |
| --- | ---: |
| Treasury private balance | 0.477461 |
| Affiliate private balance | 0.477960 |
| Affiliate public withdrawal | 1.000000 |
| Combined relay fees | 0.044579 |
| **Total accounted for** | **2.000000** |

Blackbook rounds estimated fees up and truncates displayed private balances to cents. Both private balances therefore displayed **0.47 USDT**. The table reconciles the full deposit including fractional cents.

## Reproducing the test

Use [Demo mode](README.md#try-a-payout-without-a-wallet) for a no-cost review. The following steps spend real assets and are optional.

1. Use two accounts you control. Connect each using **Connect browser wallet**, check the network and full account addresses, test reconnection and record both opening balances. Disconnect between accounts.
2. Fund only the treasury's own public account with BEP-20 USDT and native BNB for gas. This run shielded 2.00 USDT. Check fresh estimates before signing. Never transfer directly to the token or pool contract.
3. In the treasury workspace choose **Wallet → Deposit**. Check the approval amount, wait for the deposit to confirm and refresh the private balance.
4. Register the second account as partner `mm_affiliate` at 10%. Check its full address independently. Import the [mainnet test CSV](examples/mainnet-test.csv) once into a fresh workspace.
5. Open that partner's commission, verify **Private to private**, the 1.50 USDT amount and the current fee. Authorize once. Check the original transaction after three confirmations, then confirm the private balance change in the recipient workspace.
6. From the recipient workspace, review a 1.00 USDT **Private to public** withdrawal to a controlled address. Allow for the fresh fee. Confirm the public credit and the remaining private balance.

Stop on any uncertain outcome. Check the original transaction and both wallets before proceeding. Never create a new event to retry a commission.

[Hinkal deposit](https://hinkal.io/docs/hinkal-api-api-reference-deposit) · [Private transfer](https://hinkal.io/docs/hinkal-api-api-reference-transfer) · [Withdrawal](https://hinkal.io/docs/hinkal-api-api-reference-withdraw) · [Fee quote](https://hinkal.io/docs/hinkal-api-api-reference-get-fee)

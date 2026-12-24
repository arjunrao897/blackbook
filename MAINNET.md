# Blackbook mainnet test

[Project overview](README.md) · [Live demo](https://blackbook-iota.vercel.app) · [Inspect the private payout](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12)

## What was tested

On December 24, 2026, a trading platform and an affiliate used two separate, controlled MetaMask accounts on BNB Smart Chain (56). Both started with zero private USDT. The trading fees were synthetic. The approval, deposit, payout and withdrawal were real transactions.

The platform registered a verified affiliate with a 10% commission. The [test CSV](examples/mainnet-test.csv) contained one event with 15.00 USDT in fees and no reversal. Blackbook calculated a **1.50 USDT** commission. The operator chose the individual payout, reviewed the fee and signed the Hinkal transfer. The same CSV could not be imported a second time.

| Step | Evidence | Result |
| --- | --- | --- |
| Approve | BEP-20 approval receipt | Exact allowance of 2.00 USDT to the Hinkal contract |
| Shield | Deposit receipt and treasury wallet | 2.00 USDT private credit, no remaining allowance |
| Pay | [Relayed transaction in block 141165225](https://bscscan.com/tx/0xd721a2d4651835524e464b5c78897527f05bc9d8184fbe43d1811830de59bc12) | Successful contract call, one public USDT transfer for the relayer fee |
| Reconcile | Affiliate reconnected and refreshed the Hinkal balance | 0.00 → 1.50 USDT private, with no public USDT credit at this point |
| Withdraw | Withdrawal receipt and affiliate wallet | 1.00 USDT public credit, with zero BNB in the affiliate wallet |

## Check the public receipt

With Node.js 24 and dependencies installed, run the following command. It only reads the public chain and requires no wallet or account.

```sh
node scripts/verify-payout.mjs
```

The [verification script](scripts/verify-payout.mjs) checks chain ID, block, transaction status, the [Hinkal contract](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4) and the single [USDT](https://bscscan.com/token/0x55d398326f99059fF775485246999027B3197955) transfer from that contract to the relayer. Set `BSC_RPC_URL` to use a different BNB Chain RPC provider.

The public receipt does **not** identify the affiliate or establish the private credit amount. During the test we compared the known wallet addresses with the payout input and event logs. Neither appeared as a literal address. We independently checked the recipient's private balance through Blackbook. This is evidence for one transaction, not a guarantee against inference from timing or other information.

The deposit and withdrawal are public. We keep their hashes and the test account addresses separate from the public payout report to avoid mapping the two wallets to one another.

## Cost and reconciliation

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

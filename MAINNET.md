# Blackbook private payment test

Estimate captured on 23 December 2026 around 14:30 UTC for BNB Smart Chain (56). No transfer, approval or deposit was submitted. Turnkey sign-in options loaded on the hosted site. Account enrollment, recovery and actual settlement are unverified.

## Funding

For a **1 USDT** private payment, start with **2 BEP-20 USDT and 0.0002 BNB** at the verified sender wallet. For a **5 USDT** payment, use **6 BEP-20 USDT and 0.0002 BNB** instead. The BNB reserve is approximately four times the simulated gas cost. The receiving wallet needs no BNB to check its private balance. Both examples exclude the cost of transferring funds into the sender from an exchange, cashing out, other withdrawals and wallet-provider billing.

| Component | Estimate |
|---|---:|
| BNB gas price | 0.05 gwei |
| Initial USDT approval | 46,576 gas |
| Deposit of 2 USDT | 901,092 gas |
| Approval and deposit of 2 USDT | 0.0000473834 BNB |
| Approval and deposit of 6 USDT | 0.000047384 BNB |
| Hinkal API transfer quote | 0.020721662404220072 USDT + 0.10% |
| Private debit for 1 USDT sent | about 1.02172 USDT |
| Private debit for 5 USDT sent | about 5.02572 USDT |

The app rounds fee estimates up to cents. Both example transfers would display a 0.03 USDT fee. The remaining USDT stays in the sender’s shielded balance subject to actual fees. The relayer covers on-chain submission of the private transfer through its USDT fee. Avoid counting BNB gas a second time.

## Evidence and limits

An unfunded ephemeral wallet opened a real Hinkal API session and obtained a chain 56 Transact quote in USDT. Hinkal built an unsigned deposit transaction for simulation. The BNB Chain public RPC and PublicNode both returned 901,092 gas for the 2 USDT deposit using eth_estimateGas with temporary balance and allowance overrides. The 6 USDT estimate used PublicNode. No blockchain state was changed. Estimates can change with the sender, allowance, gas market, fee rates, screening or provider limits. This exercise does not establish a contractual minimum.

Before spending, verify both accounts, reconnect them and compare addresses. Fund only the sending wallet's own public address, never the pool contract. Select Deposit and check approvals, network and gas. Wait for a private balance, then use Send to the second controlled address. Review the fresh fee before signing. Save the hash, check chain confirmation and confirm the recipient's private balance separately. Stop if submission is unclear and reconcile the original record before retrying.

[Hinkal deposit](https://hinkal.io/docs/hinkal-api-api-reference-deposit) · [Hinkal fees](https://hinkal.io/docs/hinkal-api-api-reference-get-fee) · [Hinkal transfer](https://hinkal.io/docs/hinkal-api-api-reference-transfer)

## Hosted verification

On 23 December 2026 at 16:18 UTC, the deployed site passed an unfunded browser-wallet session check on BNB Chain. For a separate off-chain simulation, Hinkal built a fresh unsigned 2 USDT deposit. Both BNB RPC providers estimated 901,080 gas with simulated balances and allowance. With the earlier approval estimate of 46,576 gas and the refreshed price of 0.05 gwei, the combined estimate was 0.0000473828 BNB. The refreshed Hinkal quote was 0.020715331849925581 USDT plus 10 basis points. Request another quote when ready to sign.

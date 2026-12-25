# Running Blackbook

[Back to Blackbook](../README.md)

## Run and test

Use Node.js 24, npm and a modern browser. Run `npm ci`, then `npm run dev`. For a production build, run `npm run build` and `npm start`. Use localhost or HTTPS. The browser needs a secure context for passkeys and random UUIDs. Keep a single instance with a persistent disk for the default SQLite database.

- `npm test` runs unit tests, including a mock relay. `npm run check` checks types.
- After `npm run build`, run `node tests/recovery.mjs` to test the authenticated recovery form and a signing quota refusal. It starts a local server on port 3294, creates a disposable SQLite workspace and mocks Hinkal.
- `node tests/match.mjs` starts a local server on port 3295 and checks reconciliation against two existing BNB Chain receipts. It needs a working RPC, uses a synthetic workspace, mocks private balances and makes no payments. The test also verifies the downloaded redaction and checks that the earlier transaction cannot be linked to the later payout.
- With the app on localhost port 3000, run `node tests/ux.mjs` for both viewport sizes and `npm run ui` for Chromium workflows and screenshots, followed by `npm run auth` for local server authentication and isolation. Set `CHROME_PATH` if Chromium is outside /usr/bin. Auth tests create random empty workspaces in your local test database.
- Optional `npm run live-read` uses an ephemeral EVM test signer in Chromium, opens a real Hinkal session, requests a balance and fee quote, checks the insufficient funds guard, and disconnects. It refuses any transaction signature. `npx tsx tests/hinkal-read.ts` checks the same API from Node without the UI.

## Vercel test deployment

The shared demo is [blackbook-iota.vercel.app](https://blackbook-iota.vercel.app). It uses a dedicated Next.js project on Node.js 24 and private Vercel Blob storage in iad1. The production deployment uses the two public Turnkey settings and a production-only Blob connection with short-lived OIDC credentials. Vercel deployments are managed separately from GitHub. Verify the deployed revision before using a new feature.

For a new deployment, set the public Turnkey variables before building only if you want embedded wallets. Connect a dedicated private Blob store to expose BLOB_STORE_ID on the server, or provide a dedicated PostgreSQL connection via DATABASE_URL. Use only one of the two. Switching storage requires migrating business records and reconciling pending payments first. A Vercel deployment with missing or inaccessible storage keeps the demo usable and disables live sign-in.

For an authorized test site, set BLACKBOOK_TEST_ORIGIN to the exact HTTPS origin. Run `npm run ready` to check storage and the Turnkey email and passkey controls without signing up. This test requires the browser to be able to open the URL. The API returns only storage connectivity and configuration flags. Run `npm run auth` to test wallet isolation, writes, version conflicts and reconnect and `npm run live-read` for Hinkal. Those two checks create test records. Run `node tests/chain-read.mjs` to check BNB RPC access, network ID, deployed Hinkal address, bytecode and USDT decimals from the test origin. They use random wallets without funds and send no payments. Use a stable origin for passkeys and test recovery before any deposit.

## Demo walkthrough

1. The Overview shows a private balance, cash flow and recent transactions. Use the eye to mask amounts on the dashboard. This is a display choice only. All demo records are stored in this browser.
2. Open Payouts and inspect a commission. Five partners have unpaid commissions. Four can be paid. Harbor Labs is held. Open the review to see the exact set and fee estimate. Confirmation simulates settlement and updates the transaction history. Review a transaction to print an individual statement.
3. Download the CSV template from Import fees. Supply a source and period. Rates are captured at import, using the current partner agreement. Enter positive net fees with up to 18 decimal places. Each partner accumulates fractional commissions until they reach a whole cent. Expand **Fractional commissions** on the Payouts page to see the remainder. IDs are unique across the workspace. The whole import waits if any row fails validation.
4. Partners lets you create IDs and commission rates. A changed wallet must be independently verified again. Verification is an operator attestation. There is no automated ownership proof.
5. Create, print and manually reconcile invoices. Export transactions from the dashboard or filter before exporting in Transactions. Settings resets demo data only.

## Commission precision

On new imports, Blackbook calculates net fees in token base units and applies the stored partner rate in basis points using integer arithmetic. An individual event can earn less than one cent. Whole cents are assigned to the row that crosses the threshold. The receipt shows any net adjustment from a previous or future payout. Only the same partner can use the remaining fraction. Failed payments release the original allocated amount, with no second accrual. Historical rows retain their original share, including the earlier per-event rounding policy.

For example, two 1.05 USDT fee events at 15% each earn 0.1575 USDT. Blackbook makes 0.31 USDT available and retains 0.005 USDT. This works across separate uploads, including after a payment. The payout denomination remains 0.01 USDT.

## Live configuration

Select Demo mode or open Wallet and choose Connect wallet. A supported injected EVM wallet works without Turnkey. The first signature signs in to this server. A second creates a read session with Hinkal. Reloading returns to the demo until the same wallet signs in again. This is a single-owner workspace. No production account or organization is included.

Copy .env.example to .env.local for optional provider configuration. Rebuild after editing public variables.

- **Embedded wallets** — In the [Turnkey dashboard](https://app.turnkey.com), configure a dedicated organization, enable Embedded Wallets Auth Proxy, add the actual app origin and passkey relying-party domain, enable desired sign-in options, and configure Ethereum account creation. Set NEXT_PUBLIC_ORGANIZATION_ID and NEXT_PUBLIC_AUTH_PROXY_CONFIG_ID. See the [provider guide](https://docs.turnkey.com/solutions/embedded-wallets/integration-guide/react/getting-started). Verify backup sign-in and recovery with zero funds before use. Keep private keys and API secrets out of browser variables.
- **Database** — Local instances without either remote store use .data/books.sqlite. Private Blob uses hashed wallet paths, uncached reads and conditional ETag writes. Session records expire logically. Expired objects may remain until removed. For Supabase, first run [supabase.sql](../supabase.sql) in a dedicated project using the table owner, then set DATABASE_URL on the server to the corresponding TLS connection. Ensure the server trusts the provider CA and the database owner can create tables. Never expose the session or workspace tables through a public API. Vercel requires persistent remote storage. The PostgreSQL path was tested over TLS with an isolated PostgreSQL 17 instance. Verify the hosted environment separately.
- **Chain** — NEXT_PUBLIC_BSC_RPC can override the public BNB Chain RPC. Use an endpoint appropriate for a browser. The [Hinkal API](https://hinkal.io/docs/hinkal-api-description-authentication) supports standard wallet-authorized operations without a partner secret.

### Turnkey setup helper

In the dedicated Blackbook organization, enable Auth Proxy under Embedded Wallets → Configuration, select email OTP and passkeys, and save. Use your actual origin and a stable relying-party domain. Email OTP is useful for checking access on a temporary preview before enrolling a passkey on a long-lived domain.

Run `npm run turnkey -- PUBLIC_AUTH_PROXY_CONFIG_ID` with the public UUID from the dashboard. You can append the expected public organization UUID as a second argument to check it independently. The helper uses the [Wallet Kit configuration endpoint](https://docs.turnkey.com/api-reference/auth-proxy/wallet-kit-config) to look up the organization and check for enabled providers. It fills in .env.local and refuses to overwrite a different organization. Rebuild and restart, then confirm Blackbook opens the same empty wallet across two sign-ins. Never supply a private key, OTP, seed phrase or signing API secret to this helper.

Review the [mainnet costs and receipt checks](../MAINNET.md) before funding any wallet.

## Payment boundaries

The signing session requests EIP-712 mode. A per-operation signature authorizes each transfer. A batch is sequential and may only partly settle. Transfers, payouts and withdrawals require a successful signature followed by a version-checked reservation before the relay request. Deposits reserve before token approval. After a workspace conflict, Blackbook can retry saving a result against the same unchanged reservation. This never repeats the relay request. Three confirmations mark a chain transaction confirmed. The recipient should check their Hinkal private balance separately. The browser uses the wallet address to route via the [transfer API](https://hinkal.io/docs/hinkal-api-api-reference-transfer).

### Matching a missing payout receipt

1. Sign in with the original trading platform wallet. Open **Transactions → Refresh**. Blackbook reloads the workspace before checking saved hashes. A failed RPC call leaves the corresponding record unchanged.
2. For a pending payout with no hash, choose **Review pending → Reconcile payout**. Enter the original Hinkal relay transaction hash. The same tab may prefill a hash if a previous workspace save failed. Never use the deposit, withdrawal or another affiliate’s transaction.
3. **Check receipt** reads BNB Chain from the server. It requires chain 56, three confirmations, a successful call to the Hinkal pool, the expected method and a single public USDT movement to the relayer within the fee estimate. The block timestamp must fall between one minute before and fifteen minutes after the record. A reused hash, changed workspace or mismatched event total blocks the match. Set the optional server-only `BSC_RPC_URL` if the default endpoint is unavailable.
4. Separately verify the original relay result and private credit with the affiliate. A matching public receipt alone cannot establish the amount or recipient. With both checks complete, select the confirmation box and **Confirm match**. The server checks the receipt and saved version again. It records the original hash, verified relay fee and operator confirmation time. No new transfer or signature is requested. If anything is uncertain, leave the commission reserved.

### Sharing a privacy report

Open a payout in **Transactions → Privacy report**. A confirmed mainnet receipt is checked against the public chain when the report opens with amounts visible. Demo and unresolved entries have explicit status labels. The report separates internal commission records from public relay evidence. **Download redacted report** generates offline HTML containing only the status, disclosure boundaries and limitations. The transaction CSV and printed receipt are private operational records and include identifying details.

### Signing failures and pending payouts

If Turnkey pauses signing, check the existing organization's usage in Account Settings. Reconnecting can require new signatures. Keep the original fee event. A new event ID can duplicate the commission.

A missing hash alone cannot establish that a payment failed. Check the original signing result, relay requests, wallet history and both balances. Leave any uncertain submission locked. For an independently verified signing rejection before submission, a server-side incident approval can enable **Restore unpaid commission** in the authenticated owner's transaction details. This action checks the original payout and workspace revision, retains the failed attempt and restores the original commission. It sends no funds. Remove the incident approval after recovery.

A public deposit reveals its funding endpoint and amount. A deposit can require a separate USDT approval and BNB gas. A withdrawal reveals its recipient and amount. Private transfers shield the public link and amount, but timing, business records and endpoints can still disclose information. The app stores names, addresses, invoices, fee events and transaction records in the workspace database. Those records are readable by database administrators. Keep production records out of the demo and restrict exports.

A live invoice defaults to a public address. A Hinkal receive address can be requested instead. Check the displayed expiry, screening and settlement fees before sharing. The QR contains only the address. Payment reconciliation is manual. The dashboard reflects recorded activity and excludes unrelated wallet history.

## Operating limits

This is a single-owner prototype. Before using it for customer funds, review authorization, storage access, backups, request throttling, deposit calldata and wallet recovery with an independent security reviewer.

## Reproduce the earlier demo walkthrough

The [submission video](https://youtu.be/9NPKr5Zr0Bk) shows a real mainnet payment and follow-up checks. The [earlier silent walkthrough](blackbook-pitch.mp4) uses fictional dashboard data.

With the app running locally, run `node tests/walkthrough.mjs`. Chromium captures the fictional workspace. FFmpeg with libx264 generates a silent, captioned video in `test-results/blackbook.mp4`. The mainnet cards summarize the first funded test on December 24. The script never requests a live signature.

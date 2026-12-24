# Blackbook

A business wallet for trading platforms that pay partners a share of trading fees. This standalone Next.js app targets the [Hinkal track](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon). It uses BNB Smart Chain mainnet (56) and BEP-20 USDT (18 decimals). The initial workspace contains fictional records. No real funds are required for the demo.

## Run and test

Use Node.js 24, npm and a modern browser. Run `npm ci`, then `npm run dev`. For a production build, run `npm run build` and `npm start`. Use localhost or HTTPS. The browser needs a secure context for passkeys and random UUIDs. Keep a single instance with a persistent disk for the default SQLite database.

- `npm test` runs unit tests, including a mock relay. `npm run check` checks types.
- After `npm run build`, run `node tests/recovery.mjs` to test the authenticated recovery form and a signing quota refusal. It starts a local server on port 3294, creates a disposable SQLite workspace and mocks Hinkal.
- With the app on localhost port 3000, run `npm run ui` for Chromium workflows and screenshots, followed by `npm run auth` for local server authentication and isolation. Set CHROME_PATH if Chromium is outside /usr/bin. Auth tests create random empty workspaces in your local test database.
- Optional `npm run live-read` uses an ephemeral EVM test signer in Chromium, opens a real Hinkal session, requests a balance and fee quote, checks the insufficient funds guard, and disconnects. It refuses any transaction signature. `npx tsx tests/hinkal-read.ts` checks the same API from Node without the UI.

## Vercel test deployment

The test deployment is [blackbook-iota.vercel.app](https://blackbook-iota.vercel.app). It uses a dedicated Next.js project on Node.js 24 and private Vercel Blob storage in iad1. The production deployment uses the two public Turnkey settings and a production-only Blob connection with short-lived OIDC credentials. No Git remote is connected. Local changes need a separate deployment.

For a new deployment, set the public Turnkey variables before building. Connect a dedicated private Blob store to expose BLOB_STORE_ID on the server, or provide a dedicated PostgreSQL connection via DATABASE_URL. Use only one of the two. Switching storage requires migrating business records and reconciling pending payments first. A Vercel deployment with missing or inaccessible storage keeps the demo usable and disables live sign-in.

For an authorized test site, set BLACKBOOK_TEST_ORIGIN to the exact HTTPS origin. Run `npm run ready` to check storage and the Turnkey email and passkey controls without signing up. This test requires the browser to be able to open the URL. The API returns only storage connectivity and configuration flags. Run `npm run auth` to test wallet isolation, writes, version conflicts and reconnect and `npm run live-read` for Hinkal. Those two checks create test records. Run `node tests/chain-read.mjs` to check BNB RPC access, network ID, deployed Hinkal address, bytecode and USDT decimals from the test origin. They use random wallets without funds and send no payments. Use a stable origin for passkeys and test recovery before any deposit.

## Demo walkthrough

1. The Overview shows a private balance, cash flow and recent transactions. Use the eye to mask amounts on the dashboard. This is a display choice only. All demo records are stored in this browser.
2. Open Payouts and inspect a commission. Five partners have unpaid commissions. Four can be paid. Harbor Labs is held. Open the review to see the exact set and fee estimate. Confirmation simulates settlement and updates the transaction history. Review a transaction to print an individual statement.
3. Download the CSV template from Import fees. Supply a source and period. Rates are captured at import, using the current partner agreement. Each row computes (fees minus reversals) times rate, rounded down to cents per event. IDs are unique across the workspace. The whole import waits if any row fails validation.
4. Partners lets you create IDs and commission rates. A changed wallet must be independently verified again. Verification is an operator attestation. There is no automated ownership proof.
5. Create, print and manually reconcile invoices. Export transactions from the dashboard or filter before exporting in Transactions. Settings resets demo data only.

## Live configuration

Select Demo mode or open Wallet and choose Connect wallet. A supported injected EVM wallet works without Turnkey. The first signature signs in to this server. A second creates a read session with Hinkal. Reloading returns to the demo until the same wallet signs in again. This is a single-owner workspace. No production account or organization is included.

Copy .env.example to .env.local for optional provider configuration. Rebuild after editing public variables.

- **Embedded wallets** — In the [Turnkey dashboard](https://app.turnkey.com), configure a dedicated organization, enable Embedded Wallets Auth Proxy, add the actual app origin and passkey relying-party domain, enable desired sign-in options, and configure Ethereum account creation. Set NEXT_PUBLIC_ORGANIZATION_ID and NEXT_PUBLIC_AUTH_PROXY_CONFIG_ID. See the [provider guide](https://docs.turnkey.com/solutions/embedded-wallets/integration-guide/react/getting-started). Verify backup sign-in and recovery with zero funds before use. Keep private keys and API secrets out of browser variables.
- **Database** — Local instances without either remote store use .data/books.sqlite. Private Blob uses hashed wallet paths, uncached reads and conditional ETag writes. Session records expire logically. Expired objects may remain until removed. For Supabase, first run supabase.sql in a dedicated project using the table owner, then set DATABASE_URL on the server to the corresponding TLS connection. Ensure the server trusts the provider CA and the database owner can create tables. Never expose the session or workspace tables through a public API. Vercel requires persistent remote storage. The PostgreSQL path was tested over TLS with an isolated PostgreSQL 17 instance. Verify the hosted environment separately.
- **Chain** — NEXT_PUBLIC_BSC_RPC can override the public BNB Chain RPC. Use an endpoint appropriate for a browser. The [Hinkal API](https://hinkal.io/docs/hinkal-api-description-authentication) supports standard wallet-authorized operations without a partner secret.

### Turnkey setup helper

In the dedicated Blackbook organization, enable Auth Proxy under Embedded Wallets → Configuration, select email OTP and passkeys, and save. Use your actual origin and a stable relying-party domain. Email OTP is useful for checking access on a temporary preview before enrolling a passkey on a long-lived domain.

Run `npm run turnkey -- PUBLIC_AUTH_PROXY_CONFIG_ID` with the public UUID from the dashboard. You can append the expected public organization UUID as a second argument to check it independently. The helper uses the [Wallet Kit configuration endpoint](https://docs.turnkey.com/api-reference/auth-proxy/wallet-kit-config) to look up the organization and check for enabled providers. It fills in .env.local and refuses to overwrite a different organization. Rebuild and restart, then confirm Blackbook opens the same empty wallet across two sign-ins. Never supply a private key, OTP, seed phrase or signing API secret to this helper.

See the [BNB Chain test budget](MAINNET.md) before funding any wallet.

## Payment boundaries

The signing session requests EIP-712 mode. A per-operation signature authorizes each transfer. A batch is sequential and may only partly settle. Transfers, payouts and withdrawals require a successful signature followed by a version-checked reservation before the relay request. Deposits reserve before token approval. After a workspace conflict, Blackbook can retry saving a result against the same unchanged reservation. This never repeats the relay request. Three confirmations mark a chain transaction confirmed. The recipient should check their Hinkal private balance separately. The browser uses the wallet address to route via the [transfer API](https://hinkal.io/docs/hinkal-api-api-reference-transfer).

### Signing failures and pending payouts

If Turnkey pauses signing, check the existing organization's usage in Account Settings. Reconnecting can require new signatures. Keep the original fee event. A new event ID can duplicate the commission.

A missing hash alone cannot establish that a payment failed. Check the original signing result, relay requests, wallet history and both balances. Leave any uncertain submission locked. For an independently verified signing rejection before submission, a server-side incident approval can enable **Restore unpaid commission** in the authenticated owner's transaction details. This action checks the original payout and workspace revision, retains the failed attempt and restores the original commission. It sends no funds. Remove the incident approval after recovery.

A public deposit reveals its funding endpoint and amount. A deposit can require a separate USDT approval and BNB gas. A withdrawal reveals its recipient and amount. Private transfers shield the public link and amount, but timing, business records and endpoints can still disclose information. The app stores names, addresses, invoices, fee events and transaction records in the workspace database. Those records are readable by database administrators. Keep production records out of the demo and restrict exports.

A live invoice defaults to a public address. A Hinkal receive address can be requested instead. Check the displayed expiry, screening and settlement fees before sharing. The QR contains only the address. Payment reconciliation is manual. The dashboard reflects recorded activity and excludes unrelated wallet history.

## Before handling funds

This build is an integration prototype. The live read path was tested with a temporary signer. The hosted Turnkey configuration returned email and passkey options. Production passed storage, wallet authentication, concurrent update, reconnect and unfunded Hinkal balance and quote tests. Actual account enrollment, passkey recovery, hosted PostgreSQL, receive addresses and funded transactions still require verification. Test with two controlled wallets, record the fresh quote, explicitly approve the spending amount and gas, verify the recipient credit and reconnect both sides. No funds were moved during development.

Before commercial operation add independent transaction simulation and deposit calldata verification, provider attestation checks, hardened authorization for multi-user approvals, audit logging, request throttling, tested recovery and backups, and a financial security review. Pending entries cannot be automatically reconciled after a lost relay response. Quote estimates round upward to cents. Only the flat relay fee is passed as an explicit fee amount. Verify final token deltas before relying on the accounting.

## Submission

The [track brief](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) requires a mainnet flow. The simulation and read-only checks do not satisfy that requirement. For a submission, include the live app, source repository, introductory X post and pitch video. Keep private amounts, full partner details and keys out of public artifacts.

## Walkthrough

With the server running on port 3000, run `node tests/walkthrough.mjs` to produce a captioned 50-second demo from Chromium captures. It uses the demo workspace, Playwright and FFmpeg with libx264. The video is written to test-results/blackbook.mp4. It illustrates simulated payouts.

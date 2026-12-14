# Buyer workspace

From this directory, run `npm ci` and `npm run dev`, then open http://localhost:3000. Use Node.js 22 or newer.

The buyer page previews the four order stages with the shared scenario. For live Preprod lookups, use a **Blockfrost** port on **Cardano Preprod** in the [Demeter console](https://console.demeter.run). Set `DEMETER_PREPROD_API_KEY` in `.env.local` and restart the app. The app uses Demeter's standard Preprod endpoint and keeps the key on the server.

## Views

- `/` is the buyer view, `/supplier` the supplier view and `/financier` the financier view. Each takes `?stage=Ordered|Shipped|Accepted|Paid`. All show who holds each claim, the linked supplier payments, the early payment offer and the final payout, with fixture aliases and test amounts.
- `lib/order-source.ts` is the data adapter. The pages use the fixture by default.
- To read a live order, set `LIVING_IOU_ORDER_ID` (`policyId.assetName`), `LIVING_IOU_SENIOR_POLICY`, `LIVING_IOU_RESERVE_POLICY` and `DEMETER_PREPROD_API_KEY`. `lib/chain-order-source.ts` finds the one output holding the order NFT, checks it sits at the order script address, decodes its inline datum (`lib/order-datum.ts`) and refuses an order whose datum names other claim policies. The header then reads "Live Preprod data". A failed read shows the reason and the fixture, never fixture data labelled as live.
- `lib/tx-status.ts` defines the five action states: waiting for signature, submitted, confirmed, rejected and stale. A submitted transaction stays pending until the indexer reports it.

## Wallet integration

- `lib/preprod-transfer.ts` prepares a small unsigned ADA transfer with Mesh. Pass inputs and the change address from the connected Preprod wallet, plus current protocol parameters from a Preprod provider. The wallet handles signing and submission. Test ADA transfers are separate from the order action flow.
- `lib/create-order.ts` encodes the seed, order NFT name, mint redeemer, and initial datum from the shapes in draft PR #11. It does not build or submit a mint transaction. Verify the encodings again when the Aiken blueprint changes.
- The action checker previews order updates. Building, signing, and submitting order transactions still need to be wired to the deployed validator.

Run `npm test`, `npm run typecheck` and `npm run build` before opening a PR.

## Pages and sidebar

The dark sidebar (`app/app-shell.tsx`) links four pages. Buyer, Supplier and Financier take `?stage=Ordered|Shipped|Accepted|Paid` and read the order through `lib/load-order.ts` (fixture, or live Preprod when the variables above are set).

- `/` Buyer: order header, who holds each claim, linked supplier payments, final payout and the transaction lookup.
- `/supplier` (`app/supplier/`): claims in circulation, each holder's balance and what each supplier is paid at maturity, PO progress, a "Pay supplier" form with status banners, activity, the early payment offer and the action check (`app/action-panel.tsx`).
- `/financier` (`app/financier/`): the early payment offer, the eligibility checks that mirror the Midnight proof (`lib/eligibility.ts`), and a disabled "Buy claim" button until the builder and proof are connected.
- `/wallet` (`app/wallet/`): connect Lace on Preprod, send test ADA, and see the transaction hash with a Cardanoscan link.

### Pay supplier (TransferForPO)

`lib/transfer-flow.ts` runs the transfer through `preflight` in `lib/transition.ts`, the same rules as the validator, so caps, parent funding, balance and the one-time 1% reserve reward match the chain.

- Fixture, stage Shipped: the demo starts right after shipment (tier 1 holds $90,000, reserve $10,000, no PO funded). Signature, submission and confirmation are simulated and labelled "(simulated)". The demo is saved in this browser tab (`lib/demo-store.ts`), so a reload keeps it and the Financier page at stage Shipped shows the same order. "Reset demo" starts over; closing the tab clears it.
- Live order: the form checks the transfer with `/api/actions`. It shows whether it passes and how many signatures it needs. Nothing is signed or sent until a TransferForPO transaction builder exists.

Demo walk-through (fixture, Shipped):

1. Pay Nimal’s factory → Kamala $40,000. Nimal’s factory shows $51,000 (with the $1,000 reserve reward), Kamala $40,000, reserve $9,000.
2. Pay Kamala → Tier-3 supplier $9,000. Rejected: over the $8,000 cap.
3. Pay Kamala → Tier-3 supplier $8,000. Confirmed.
4. Open Financier: the Tier-3 supplier's $8,000 claim shows "Eligible for financing" and the $7,880 offer.

### Wallet setup

- Set `DEMETER_PREPROD_API_KEY` for order reads and the transaction lookup, and `BLOCKFROST_PREPROD_PROJECT_ID` for the wallet page's protocol parameters (`/api/protocol-parameters`, read through Mesh). Both are read only on the server. Never give them a `NEXT_PUBLIC_` name.
- Set Lace to Preprod. Mainnet is blocked with a "Switch Lace to Preprod" message, but Preview and SanchoNet report the same testnet network id, so the page can't tell them apart.

### Still waiting on

- TransferForPO and FinanceSlice transaction builders, to sign and submit live transfers and claim sales.
- The Midnight eligibility proof, so "Buy claim" can be enabled.

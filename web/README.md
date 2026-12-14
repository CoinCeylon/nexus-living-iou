# Buyer workspace

From this directory, run `npm ci` and `npm run dev`, then open http://localhost:3000. Use Node.js 22 or newer.

The buyer page previews the four order stages with the shared scenario. For live Preprod lookups, use a **Blockfrost** port on **Cardano Preprod** in the [Demeter console](https://console.demeter.run). Set `DEMETER_PREPROD_API_KEY` in `.env.local` and restart the app. The app uses Demeter's standard Preprod endpoint and keeps the key on the server.

## Views

- `/` is the buyer view, `/supplier?who=tier1|tier2|tier3` the supplier view and `/financier` the financier view. Each takes `?stage=Ordered|Shipped|Accepted|Paid`. All show who holds each claim, the linked supplier payments, the early payment offer and the final payout, with fixture aliases and test amounts.
- `lib/order-source.ts` is the data adapter. The pages use the fixture by default. To read an existing live Preprod order, also set `LIVING_IOU_ORDER_ID`, `LIVING_IOU_SENIOR_POLICY`, and `LIVING_IOU_RESERVE_POLICY` in `.env.local`.
- To read a live order, set `LIVING_IOU_ORDER_ID` (`policyId.assetName`), `LIVING_IOU_SENIOR_POLICY`, `LIVING_IOU_RESERVE_POLICY` and `DEMETER_PREPROD_API_KEY`. `lib/chain-order-source.ts` finds the one output holding the order NFT, decodes its inline datum (`lib/order-datum.ts`) and refuses an order whose datum names other claim policies. The header then reads "Live Preprod data". A failed read shows the reason and the fixture, never fixture data labelled as live.
- `lib/tx-status.ts` defines the five action states: waiting for signature, submitted, confirmed, rejected and stale. A submitted transaction stays pending until the indexer reports it.

## Wallet integration

- `lib/preprod-transfer.ts` prepares a small unsigned ADA transfer with Mesh. Pass inputs and the change address from the connected Preprod wallet, plus current protocol parameters from a Preprod provider. The wallet handles signing and submission. Test ADA transfers are separate from the order action flow.
- `lib/create-order.ts` encodes the seed, order NFT name, mint redeemer, and initial datum from the shapes in draft PR #11. It does not build or submit a mint transaction. Verify the encodings again when the Aiken blueprint changes.
- The action checker previews order updates. Building, signing, and submitting order transactions still need to be wired to the deployed validator.

Run `npm test`, `npm run typecheck` and `npm run build` before opening a PR.

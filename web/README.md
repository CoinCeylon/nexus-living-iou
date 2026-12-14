# Buyer workspace

From this directory, run `npm ci` and `npm run dev`, then open http://localhost:3000. Use Node.js 22 or newer.

The buyer page previews the four order stages with the shared scenario. To look up a real test transaction, copy `.env.example` to `.env.local` and set `BLOCKFROST_PREPROD_PROJECT_ID` to a Cardano Preprod project ID. Paste a Preprod transaction hash into the lookup. The project ID stays on the server.

## Views

- `/` is the buyer view, `/supplier?who=tier1|tier2|tier3` the supplier view and `/financier` the financier view. Each takes `?stage=Ordered|Shipped|Accepted|Paid`. All show who holds each claim, the linked supplier payments, the early payment offer and the final payout, with fixture aliases and test amounts.
- `lib/order-source.ts` is the data adapter. The pages use the fixture today. Replace it with a chain-backed `OrderSource` (`getOrder(orderId)`) when the validator is deployed.
- `lib/tx-status.ts` defines the five action states: waiting for signature, submitted, confirmed, rejected and stale. A submitted transaction stays pending until the indexer reports it.

## Wallet integration

- `lib/preprod-transfer.ts` prepares a small unsigned ADA transfer with Mesh. Pass inputs and the change address from the connected Preprod wallet, plus current protocol parameters from a Preprod provider. The wallet handles signing and submission. Test ADA transfers are separate from the order action flow.
- `lib/create-order.ts` encodes the seed, order NFT name, mint redeemer, and initial datum from the shapes in draft PR #11. It does not build or submit a mint transaction. Verify the encodings again when the Aiken blueprint changes.
- Live order writes, deployed policy configuration, and chain order reads are follow-up work. Do not mint orders against the draft validator while it rejects order spends.

Run `npm test`, `npm run typecheck` and `npm run build` before opening a PR.

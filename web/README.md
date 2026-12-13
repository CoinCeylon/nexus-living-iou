# Buyer workspace

From this directory, run `npm ci` and `npm run dev`, then open http://localhost:3000. Use Node.js 22 or newer.

The buyer page previews the four order stages with the shared scenario. To look up a real test transaction, copy `.env.example` to `.env.local` and set `BLOCKFROST_PREPROD_PROJECT_ID` to a Cardano Preprod project ID. Paste a Preprod transaction hash into the lookup. The project ID stays on the server.

## Wallet integration

- `lib/preprod-transfer.ts` prepares a small unsigned ADA transfer with Mesh. Pass inputs and the change address from the connected Preprod wallet, plus current protocol parameters from a Preprod provider. The wallet handles signing and submission. Test ADA transfers are separate from the order action flow.
- `lib/create-order.ts` encodes the seed, order NFT name, mint redeemer, and initial datum from the shapes in draft PR #11. It does not build or submit a mint transaction. Verify the encodings again when the Aiken blueprint changes.
- Live order writes, deployed policy configuration, and chain order reads are follow-up work. Do not mint orders against the draft validator while it rejects order spends.

Run `npm run typecheck` and `npm run build` before opening a PR.

## Supplier, financier and wallet pages

The sidebar (`app/app-shell.tsx`) links four pages:

- `/` Buyer: the buyer order view.
- `/supplier` (`app/supplier/`): balances, linked POs, and a "Pay supplier" form with status banners. Has a "Reset demo" button in fixture mode.
- `/financier` (`app/financier/`): Sunil's slice offer and an eligibility preview.
- `/wallet` (`app/wallet/`): connect Lace on Preprod, send test ADA, and see the tx hash with a Cardanoscan link.

Move between pages with the sidebar. A full page reload resets fixture data. The Buyer page's stage pills reload the page, which resets the fixture.

### Fixture vs live data

Set `NEXT_PUBLIC_ORDER_SOURCE` in `web/.env.local`:

- Unset, or any value other than `live`: fixture mode (the default). Data lives in browser memory and resets on a full reload. Pages are labelled "Fixture data — not on-chain". The variable is inlined at build time: restart `npm run dev` (or rebuild) after changing it.
- `live`: pages call `web/lib/order-source.ts`, which currently shows "Live data isn't connected yet" and names the missing dependency.

The rules are pure functions with unit tests:

- `web/lib/transfer-rules.ts` mirrors the TransferForPO rules in `interfaces/README.md` for fixture mode.
- `web/lib/eligibility.ts` is a local preview of the financing check, not the Midnight proof.

### Wallet setup

- Set `BLOCKFROST_PREPROD_PROJECT_ID` in `web/.env.local`. It is read only on the server (by the protocol-parameters and transaction-lookup routes). Never give it a `NEXT_PUBLIC_` name.
- Set Lace to Preprod. Mainnet is blocked with a "Switch Lace to Preprod" message, but Preview and SanchoNet report the same testnet network id, so the page can't tell them apart. Set Lace to Preprod yourself.

### Demo walk-through

1. Supplier: pay Nimal → Kamala $40,000. Nimal shows $51,000 (includes the one-time 1% reserve reward), Kamala $40,000, reserve $9,000.
2. Supplier: pay Kamala → Sunil $9,000. It is rejected because it is over the $8,000 cap.
3. Supplier: pay Kamala → Sunil $8,000.
4. Financier (use the sidebar, not a reload): Sunil's $8,000 slice shows "Eligible for financing".

"Buy slice" stays disabled until the blockers below are done.

### Blocked on

- Live order reads (`getOrder` via Blockfrost) and the TransferForPO and FinanceSlice transaction builder: Yumeth.
- TransferForPO and FinanceSlice validator transitions: Kavinda (card 03).
- Midnight eligibility proof result shape: Sachintha.

### Tests

From the repo root, run `node --test "web/tests/*.test.mjs"` (Node 22.18+, or 23.6+ / 24, so `.ts` imports work without a flag). Keep the quotes: the directory form fails on Node 24.14.
From `web/`, run `npm run typecheck` and `npm run build`.

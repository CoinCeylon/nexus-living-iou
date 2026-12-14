# Living IOU submission walkthrough

One order, end to end. All amounts are Demo USD test values. Nothing here uses real money, real identities or mainnet.

## The story

BigBrand orders $100,000 of apparel from Nimal's factory (tier-1). Nimal pays Kamala (tier-2) $40,000 against a linked purchase order. Kamala pays a tier-3 supplier $8,000. The tier-3 supplier sells that $8,000 claim to a financier for $7,880 now. After inspection deducts $5,000, BigBrand settles at maturity: Nimal $55,000, Kamala $32,000, financier $8,000 (total $95,000).

## Run it

```sh
git clone https://github.com/CoinCeylon/nexus-living-iou && cd nexus-living-iou
(cd web && npm ci && npm test && npm run dev)     # http://localhost:3000, Node 22+
(cd cardano && aiken check -D)                    # Aiken v1.1.24
(cd midnight && npm ci && npm test)               # Compact 0.37.0, Node 22+
```

## Steps to show

| # | Step | Where | Data |
| --- | --- | --- | --- |
| 1 | Order created, stage Ordered | Buyer view `/?stage=Ordered` | Fixture |
| 2 | Shipment recorded, 90% senior to Nimal, 10% reserve | `/?stage=Shipped`; Aiken `ships_order_and_mints_senior_and_reserve` | Fixture view, validator test |
| 3 | Two supplier transfers ($40,000 and $8,000) and the 1% reward | Supplier view; Aiken `tier1_pays_tier2_and_earns_reward`, `tier2_pays_tier3_within_parent_funding` | Fixture view, validator test |
| 4 | Early payment: $7,880 now, $8,000 later | Financier view; Aiken `financier_buys_tier3_claim_atomically` | Fixture view, validator test |
| 5 | Eligibility proof: $5,000 minimum, rating A or higher | `cd midnight && npm test` | Simulator |
| 6 | Reach proof: 2 suppliers, $40,000, no double count of the $8,000 | `cd midnight && npm test` | Simulator |
| 7 | Inspection deduction $5,000 | `/?stage=Accepted`; Aiken `accepts_with_inspection_deduction_and_burns_reserve` | Fixture view, validator test |
| 8 | Final settlement 55,000 / 32,000 / 8,000 | `/?stage=Paid`; Aiken `settles_scenario_payouts_and_burns_claims` | Fixture view, validator test |
| 9 | Rejected cases: 270-day term, wrong-order PO, over-cap transfer, early and repeat settlement, spent output proof | Aiken `rejects_270_day_term`, `register_rejects_po_from_another_order`, `transfer_rejects_over_cap`, `settle_rejects_one_ms_before_maturity`, `settle_rejects_second_payout`; Midnight "spent order output" test | Tests |
| 10 | Look up a real Preprod transaction | Buyer view lookup box (needs `BLOCKFROST_PREPROD_PROJECT_ID`) | Live Preprod |

## What is live and what is not

- **Live chain data:** only the Preprod transaction lookup (step 10).
- **Fixture:** every order view. They read `interfaces/scenario.json` through the `OrderSource` adapter.
- **Validator and proofs:** exercised by Aiken tests and the Compact runtime simulator, not by transactions on Preprod or a local Midnight network.

## Known limitations

- The web app does not yet build, sign or submit order transactions, and does not read a live order. `lib/create-order.ts` encodes CreateOrder only. Live writes need the deployed validator parameters and a Lace wallet.
- The Cardano contracts have not been run on Preprod. The order script hash changes with each release.
- The Midnight tests do not generate or verify real zero-knowledge proofs. The attestor is a trusted test role.
- Pull requests #13, #14 and #15 are open and need review before they reach main.

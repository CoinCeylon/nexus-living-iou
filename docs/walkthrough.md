# Living IOU submission walkthrough

[Watch the captioned walkthrough](Living-IOU-Walkthrough.mp4) (2 minutes, 36 seconds).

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
| 10 | Look up a real Preprod transaction | Buyer view lookup box (needs `DEMETER_PREPROD_API_KEY`) | Live Preprod |

## What the run verifies

- **Live Preprod:** the transaction lookup can check a public transaction hash. If you already have an on-chain order, configure the order ID and both claim policy IDs in `web/.env.local` to read it through the Demeter Preprod API. See the [web setup](../web/README.md).
- **Fixture:** the order views use the shared scenario by default. The web action checker calculates the expected next state and required signatures without submitting a transaction.
- **Local checks:** Aiken runs the validator rules and the Compact runtime simulator runs the eligibility and reach circuits. The simulator does not generate or verify a proof over a live Midnight deployment.

## Live order steps still pending

Still to do for live order actions: deploy the scripts and the Demo USD token on Preprod, build and sign order transactions in the app, and run the Midnight proofs and attestor on a local network. Report the plain ADA transfer and any fixture, validator, or simulator checks separately from live order actions.

# Supplier, financier and wallet UI with a dark dashboard theme

Card owner: Kaveesha. Branch: `feat/supplier-transfer-ui`. Date: 2026-12-13.

## Intent

Kaveesha owns the wallet UI, the supplier transfer feature and the financier view (handoff cards 06 and the supplier/financier UI). The team needs these screens demo-ready by the end of 13 Dec so they can be wired to the live contract when `TransferForPO` lands (Kavinda, card 03). Kaveesha wants the whole app, including Yumeth's buyer page, to use a dark fintech dashboard look like the "Nexus Bank" Figma kit they shared: dark background, left sidebar, blue accent cards, large money figures, rounded panels, progress bars.

## Goals

- One dark theme and an app shell (sidebar + content) for every page, including the existing buyer page.
- `/wallet`: connect Lace through Mesh, show address, network and test ADA balance, send a small test ADA transfer to a second address using Yumeth's `buildPreprodTransfer`, show the transaction hash with a Preprod explorer link.
- `/supplier`: order status stepper, claim balance cards (Nimal, Kamala, Sunil, financier, reserve), the two linked POs with funded/cap progress, and a "Pay supplier" form for `TransferForPO`.
- `/financier`: Sunil's slice, the $7,880 quote, and an eligibility badge.
- Distinct transaction states: waiting for signature, submitted, confirmed, rejected, cancelled, stale order, indexer delay.

## Non-goals

- No change to Yumeth's logic (`web/lib/*`, `web/app/page.tsx`, the transaction lookup, the API route) or to Kavinda's `cardano/` code.
- No live `TransferForPO` on Preprod: the validator currently fails every spend.
- No real Midnight proof call: Sachintha's result shape is not defined yet.

## Anti-goals

- The Blockfrost project ID must never reach the browser or git.
- The app must not look as though a fixture transfer happened on-chain. Fixture mode is labelled.
- No "Nexus Bank" name or branding: the app stays "Living IOU".

## Constraints

- Next.js 16 / React 19 / Mesh 2.0.1 app already in `web/` (Yumeth). Node 22+.
- Amounts are integer cents as decimal strings; use `BigInt`, never floats.
- Types come from `interfaces/types.ts`; numbers from `interfaces/scenario.json`.

## Approaches

1. **Theme by editing only `styles.css` + `layout.tsx`, new pages for Kaveesha's part (chosen).** Buyer page keeps its markup and classes (`.panel`, `.stages`, `.brand`, `dl`), which the new CSS restyles. Small diff to Yumeth's files, no logic touched.
2. Rewrite the buyer page markup into new dashboard components. Nicer result, but edits Yumeth's page logic and invites merge conflicts with his ongoing work.
3. Separate styling only for Kaveesha's pages. Rejected: Kaveesha asked for the whole app to change.

## Design

- **Theme:** CSS variables in `web/app/styles.css` (dark `#0b0d12` background, `#14171f` panels, `#1f6bff` accent, cyan highlight). Restyle existing buyer classes and add dashboard classes (cards, stat tiles, progress, badges, status banners).
- **Shell:** `web/app/layout.tsx` wraps pages in a sidebar (`Buyer`, `Supplier`, `Financier`, `Wallet`) via a new `app-shell.tsx` client component that highlights the active route.
- **Order adapter:** `web/lib/order-source.ts` exposes `getOrder(orderId)` and `submitTransfer(...)`. Mode `fixture` (default) builds an `OrderSnapshot` from `scenario.json` (state just after shipment: Nimal holds $90,000, reserve $10,000, POs unfunded) and keeps changes in memory in the browser. Mode `live` will call Yumeth's reader and builder; until they exist it reports the missing dependency.
- **Transfer rules (fixture mode):** mirror the spec: positive amount, within payer's senior balance, within PO remaining cap, and tier-2→tier-3 within funded parent minus previous child payments. Stale `expectedStateRef` is rejected. First tier-1 transfer that fully funds PO 1 earns the 1% reserve reclassification.
- **Wallet:** `web/lib/wallet.ts` (client) connects with `BrowserWallet.enable("lace")`, checks network id 0 (testnet), reads UTxOs, change address and lovelace. New server route `web/app/api/protocol-parameters/route.ts` uses `BlockfrostProvider` with the server-side project ID. Signing cancellation is reported separately from rejection.
- **Financier eligibility:** a local placeholder check from the spec (Shipped/Accepted, at least $5,000, rating A or higher), labelled "preview until the Midnight proof is connected".

## Left to the builder

Exact spacing, icons (inline SVG, no new dependency), and copy wording.

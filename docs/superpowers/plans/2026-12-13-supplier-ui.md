# Supplier, Financier and Wallet UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dark dashboard theme for the whole `web/` app plus Kaveesha's wallet, supplier and financier pages, running on the shared fixture with a switch for live data.

**Architecture:** Pure rule functions (`transfer-rules.ts`, `eligibility.ts`) hold all money logic and are unit-tested with Node's test runner. A browser-side adapter (`order-source.ts`) is the only thing pages call for order data and transfers. Theme lives in Yumeth's existing `styles.css`/`layout.tsx`, restyling his classes without touching his page logic.

**Tech Stack:** Next.js 16.5, React 19.3, TypeScript 7, @meshsdk/core 2.0.1, Node 24 (`node --test`, native type stripping).

**Spec:** `docs/superpowers/specs/2026-12-13-supplier-ui-design.md`

## Global Constraints

- Do not modify `web/lib/blockfrost.ts`, `web/lib/create-order.ts`, `web/lib/preprod-transfer.ts`, `web/app/page.tsx`, `web/app/transaction-lookup.tsx`, `web/app/api/transactions/**`, anything in `cardano/` or `interfaces/`.
- Amounts: integer cents as decimal strings; arithmetic with `BigInt` only; percentages use floor division.
- `BLOCKFROST_PREPROD_PROJECT_ID` is read only on the server; never `NEXT_PUBLIC_`.
- App name is "Living IOU". No "Nexus Bank" text.
- Fixture mode must be visibly labelled "Fixture data — not on-chain".
- Theme colours: background `#0b0d12`, panel `#14171f`, border `#232836`, text `#e8ebf2`, muted `#8b93a7`, accent `#1f6bff`, highlight `#22d3ee`, success `#22c55e`, danger `#ef4444`, warning `#f59e0b`.
- No new npm dependencies.
- Tests: `web/tests/*.test.mjs` (outside tsconfig `include`), run with `node --test web/tests/` from repo root. Rule modules use only `import type` so Node can strip them.

## Review Focus

- Amount typed with decimals or spaces ("40,000", "8000.50") → form converts dollars to cents exactly or shows "Enter a whole number of cents/dollars"; never floats. Test: `parseUsdToCents` in Task 1.
- Zero or negative amount → rejected with "Amount must be positive". Test in Task 1.
- Lace not installed / wrong network (mainnet, id 1) → clear message, no send button. Covered by Task 4 manual check.
- User closes the Lace pop-up → "cancelled", not "rejected". Covered by `classifyWalletError` test in Task 4.
- Order changed between build and submit (stale `expectedStateRef`) → "Order changed — reloaded, try again". Test in Task 1.

---

### Task 1: Transfer rules and fixture order

**Files:**
- Create: `web/lib/transfer-rules.ts`
- Test: `web/tests/transfer-rules.test.mjs`

**Interfaces:**
- Consumes: `OrderSnapshot`, `ChildPoId`, `DecimalString` from `interfaces/types.ts`; `interfaces/scenario.json` (passed in, not imported).
- Produces:
  - `fixtureOrder(scenario: Scenario): OrderSnapshot` — status `Shipped`, stateRef `"<64×'a'>#0"`, orderId `"<56×'b'>.<64×'c'>"`, roles `buyer/tier1/tier2/tier3/financier/carrier/inspector` = 56-hex placeholders `"01".repeat(28)` … `"07".repeat(28)`; balances: tier1 = floor(90% face) = `"9000000"`; reserve `"1000000"`; childPos `orderId/1` (tier1→tier2, cap `tier2PoCapCents`) and `orderId/2` (tier2→tier3, cap `tier3PoCapCents`, parent `orderId/1`), fundedCents `"0"`.
  - `applyTransfer(order: OrderSnapshot, req: { poId: ChildPoId; amountCents: DecimalString; expectedStateRef: string }): { ok: true; order: OrderSnapshot } | { ok: false; reason: TransferRejection }`
  - `type TransferRejection = "stale" | "not-positive" | "unknown-po" | "wrong-status" | "over-balance" | "over-cap" | "over-parent-funding"`
  - `parseUsdToCents(input: string): DecimalString | null` — accepts `"40000"`, `"40,000"`, `"40000.5"`, `"40000.50"`; rejects more than 2 decimals, letters, empty.
  - `formatUsd(cents: DecimalString): string` → `"$40,000.00"`.
  - `nextStateRef(ref: string): string` — increments output index text and rotates hash so each transfer gets a new ref.

- [ ] **Step 1: Write failing tests** with these assertions (scenario loaded via `JSON.parse(readFileSync("interfaces/scenario.json"))`):
  - `fixtureOrder` → tier1 balance `"9000000"`, reserve `"1000000"`, two child POs with funded `"0"`.
  - Nimal pays PO 1 `"4000000"` → ok; tier1 `"5100000"` (9,000,000 − 4,000,000 + 100,000 reward), tier2 `"4000000"`, reserve `"900000"`, `rewardApplied` true, PO 1 funded `"4000000"`, new stateRef ≠ old.
  - Kamala pays PO 2 `"900000"` after the above → `over-cap`.
  - Kamala pays PO 2 `"800000"` → ok; tier2 `"3200000"`, tier3 `"800000"`.
  - PO 1 `"4000001"` on fresh order → `over-cap`.
  - PO 2 `"100000"` on fresh order → `over-balance` (Kamala holds 0) — balance check comes before parent-funding check.
  - amount `"0"` → `not-positive`; stale `expectedStateRef` → `stale`; status `Paid` → `wrong-status`.
  - `parseUsdToCents("40,000")` → `"4000000"`; `("8000.5")` → `"800050"`; `("1.234")`, `("abc")`, `("")` → `null`.
  - `formatUsd("788000")` → `"$7,880.00"`.
- [ ] **Step 2:** `node --test web/tests/` → FAIL (module not found).
- [ ] **Step 3:** Implement `web/lib/transfer-rules.ts`. Rule order: stale → not-positive → unknown-po → wrong-status (allowed: Shipped, Accepted) → over-balance (payer's senior balance) → over-cap (cap − funded) → over-parent-funding (PO 2 only: parent funded − PO 2 funded). Reward: if PO is `/1`, status Shipped, `!rewardApplied`, and new funded == cap → move floor(1% face) from reserve to tier1. Balances with zero are kept in the array.
- [ ] **Step 4:** `node --test web/tests/` → all pass.
- [ ] **Step 5:** Commit `web/lib/transfer-rules.ts web/tests/transfer-rules.test.mjs` — "Add supplier transfer rules on the shared fixture".

### Task 2: Financier eligibility preview

**Files:**
- Create: `web/lib/eligibility.ts`
- Test: `web/tests/eligibility.test.mjs`

**Interfaces:**
- Produces: `checkEligibility(order: OrderSnapshot, holder: string, minimumCents: DecimalString, ratingCode: number): { eligible: boolean; reasons: string[] }` and `financeQuote(scenario): { slice: DecimalString; quote: DecimalString; discount: DecimalString }`.

- [ ] **Step 1: Failing tests:** after the two fixture transfers, tier3 holding `"800000"`, min `"500000"`, rating 2 → eligible. Rating 1 → not eligible, reason `"Buyer rating below A"`. Holder with `"400000"` → reason `"Slice below $5,000.00"`. Status `Paid` → reason `"Order is not Shipped or Accepted"`. `financeQuote` → quote `"788000"`, discount `"12000"`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5:** Commit — "Add financing eligibility preview".

### Task 3: Order adapter

**Files:**
- Create: `web/lib/order-source.ts`

**Interfaces:**
- Consumes: Task 1 functions; `scenario.json`.
- Produces (browser-only module):
  - `orderSourceMode(): "fixture" | "live"` — from `process.env.NEXT_PUBLIC_ORDER_SOURCE`, default `"fixture"`.
  - `getOrder(): Promise<OrderSnapshot>` — fixture: in-memory order (module-level) seeded by `fixtureOrder`; live: throws `MissingDependencyError("Order reader from Yumeth (getOrder via Blockfrost)")`.
  - `submitTransfer(req, onStatus: (s: TxStatus) => void): Promise<TxStatus>` — fixture: emits `awaiting-signature` → `submitted` (fake hash = 64 hex derived from stateRef) → `confirmed` with ~600 ms delays; rejection → `{ kind: "rejected", reason }`; `stale` → `{ kind: "stale" }` after reloading. Live: throws `MissingDependencyError("TransferForPO builder (Yumeth) and validator (Kavinda, card 03)")`.
  - `resetFixture(): void`.
  - `type TxStatus = { kind: "idle" } | { kind: "awaiting-signature" } | { kind: "submitted"; txHash: string } | { kind: "confirmed"; txHash: string } | { kind: "rejected"; reason: string } | { kind: "cancelled" } | { kind: "stale" } | { kind: "indexer-delay"; txHash: string }`.
  - `rejectionMessage(r: TransferRejection): string` — human copy, e.g. `over-cap` → "Amount is above this purchase order's limit".
- [ ] **Step 1:** Implement. **Step 2:** `cd web && npm run typecheck` → no errors. **Step 3:** Commit — "Add order adapter with fixture and live modes".

### Task 4: Dark theme, app shell, wallet connect and test ADA send

**Files:**
- Modify: `web/app/styles.css` (replace with dark theme; keep every existing selector working: `.brand .muted .panel .section-heading .amount .stages dl dd label .search input button`)
- Modify: `web/app/layout.tsx` (wrap `children` in `<AppShell>`; metadata title "Living IOU")
- Create: `web/app/app-shell.tsx` (client; sidebar links `/` Buyer, `/supplier` Supplier, `/financier` Financier, `/wallet` Wallet; active via `usePathname`; inline SVG icons)
- Create: `web/lib/wallet.ts` (client): `connectLace(): Promise<WalletInfo>`, `sendTestAda(to: string, ada: string): Promise<string /* tx hash */>`, `classifyWalletError(e: unknown): "cancelled" | "rejected"`, `type WalletInfo = { address: string; lovelace: string; networkId: number }`
- Create: `web/app/api/protocol-parameters/route.ts` — GET; uses `new BlockfrostProvider(projectId).fetchProtocolParameters()`; 503 with message when the env var is missing; 502 on provider error.
- Create: `web/app/wallet/page.tsx` + `web/app/wallet/wallet-panel.tsx` (client)
- Test: `web/tests/wallet-errors.test.mjs` — but `wallet.ts` imports Mesh; put `classifyWalletError` in `web/lib/wallet-errors.ts` (no imports) so it's testable.

- [ ] **Step 1: Failing test** for `classifyWalletError`: `{ code: 2 }` → cancelled (CIP-30 user declined), `{ info: "user declined" }` / `new Error("User rejected")`/`"canceled"` → cancelled; `new Error("ValueNotConservedUTxO")` → rejected.
- [ ] **Step 2:** run → FAIL; **Step 3:** implement `wallet-errors.ts`; **Step 4:** run → PASS.
- [ ] **Step 5:** Implement theme, shell, wallet lib, route, wallet page. `sendTestAda` = `connect` → `getUtxos`, `getChangeAddress`, fetch `/api/protocol-parameters` → `buildPreprodTransfer({... lovelace: ada×1,000,000 })` → `signTx` → `submitTx`. Wallet page states: not installed (`BrowserWallet.getInstalledWallets()` has no `lace`), wrong network (`networkId !== 0`), connected, sending statuses using `TxStatus` copy, result with link `https://preprod.cardanoscan.io/transaction/<hash>`.
- [ ] **Step 6:** `npm run typecheck` and `npm run build` pass; screenshot `/` and `/wallet` with headless Chrome; buyer page shows all its original content in dark theme.
- [ ] **Step 7:** Commit — "Dark dashboard theme, app shell and Lace wallet page".

### Task 5: Supplier page

**Files:**
- Create: `web/app/supplier/page.tsx`, `web/app/supplier/supplier-dashboard.tsx` (client)

**Interfaces:** Consumes Task 1 `formatUsd`, `parseUsdToCents`; Task 3 `getOrder`, `submitTransfer`, `rejectionMessage`, `resetFixture`, `orderSourceMode`.

Layout: fixture banner; hero card (blue gradient) "Claims in circulation" = sum of balances, with order status stepper; stat tiles for Nimal (tier1), Kamala (tier2), Sunil (tier3), Financier, Reserve; two PO cards with funded/cap progress bar and remaining; "Pay supplier" form (select PO, amount in USD, button "Sign and send"); status banner per `TxStatus`; activity list of completed transfers with hash; "Reset demo" button.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + build pass. **Step 3:** Drive in headless Chrome is not scriptable without a driver — verify by screenshot of initial state and manual run: pay PO 1 $40,000 → confirmed, tiles show $51,000 / $40,000 / reserve $9,000; pay PO 2 $9,000 → rejected over-cap.
- [ ] **Step 4:** Commit — "Supplier dashboard with linked PO transfers".

### Task 6: Financier page

**Files:**
- Create: `web/app/financier/page.tsx`, `web/app/financier/financier-dashboard.tsx` (client)

Consumes Task 2 and Task 3. Shows: Sunil's slice amount (from current order; if 0, prompt "Fund PO 2 on the Supplier page first"), quote $7,880, discount $120, maturity "90 days after shipment", eligibility badge with reasons, note "Preview check — Midnight proof from Sachintha not connected yet", disabled "Buy slice" button with tooltip naming the missing dependency.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + build. **Step 3:** screenshot. **Step 4:** Commit — "Financier view with eligibility preview".

### Task 7: Docs and final check

**Files:**
- Modify: `web/README.md` — add a "Supplier, financier and wallet pages" section (run tests, fixture vs live switch, what's blocked and on whom). Leave Yumeth's text unchanged.

- [ ] **Step 1:** Write section. **Step 2:** `node --test web/tests/`, `npm run typecheck`, `npm run build` all pass. **Step 3:** Commit — "Document supplier pages".

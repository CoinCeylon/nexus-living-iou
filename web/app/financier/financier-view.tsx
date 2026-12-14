"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import scenario from "../../../interfaces/scenario.json";
import type { OrderSnapshot } from "../../../interfaces/types";
import { loadDemo } from "../../lib/demo-store";
import { financingChecks } from "../../lib/eligibility";
import { usd } from "../../lib/format";
import { alias } from "../../lib/order-source";
import { BankOffer, ClaimHolders, FinalPayout } from "../components";

const RATINGS: Record<number, string> = { 1: "BBB", 2: "A", 3: "AA", 4: "AAA" };
const BUY_BLOCKED =
  "Waiting on: the FinanceSlice transaction builder and the Midnight eligibility proof. Until then, nothing is signed here.";

/**
 * Financier view. In the fixture at stage Shipped it shows the supplier demo saved in this
 * browser tab, if there is one, so payments made on the supplier page carry over.
 */
export function FinancierView({ order: loadedOrder, source }: { order: OrderSnapshot; source: "fixture" | "chain" | "error" }) {
  const canUseDemo = source === "fixture" && loadedOrder.status === "Shipped";
  const [demoOrder, setDemoOrder] = useState<OrderSnapshot | null>(null);

  useEffect(() => {
    if (!canUseDemo) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDemoOrder(loadDemo(sessionStorage, loadedOrder.orderId)?.order ?? null);
  }, [canUseDemo, loadedOrder.orderId]);

  const order = demoOrder ?? loadedOrder;
  const held = BigInt(order.balances.find((x) => x.holder === order.roles.tier3)?.cents ?? "0");
  // Live orders and the supplier demo use the real tier-3 balance. The sample story shows the claim that was sold.
  const claim = source === "chain" || demoOrder ? held : held || BigInt(scenario.balancesBeforeSettlement.financier);
  const checks = financingChecks(order, claim);
  const eligible = checks.every((c) => c.ok);
  const slice = BigInt(scenario.tier3PoCapCents);
  const quote = BigInt(scenario.financingQuoteCents);
  const tiles = [
    { label: `${alias.tier3} claim`, value: usd(claim) },
    { label: "Buyer rating", value: RATINGS[scenario.buyerRatingCode] ?? String(scenario.buyerRatingCode) },
    { label: "Minimum claim", value: usd(scenario.financeMinimumCents) },
    { label: "Order status", value: order.status },
  ];

  return (
    <>
      <section className="hero-card">
        <p className="stat-label">Offer to {alias.tier3}</p>
        <p className="stat-value">{usd(quote)}</p>
        {claim === 0n || claim === slice
          ? <p>for the {usd(slice)} claim · early payment cost {usd(slice - quote)} · paid back in full at maturity</p>
          : <p>Quote is for the full {usd(slice)} claim — {alias.tier3} holds {usd(claim)}</p>}
        <span className={eligible ? "badge badge-success" : "badge badge-danger"}>{eligible ? "Eligible for financing" : "Not eligible"}</span>
      </section>

      {demoOrder && (
        <div className="banner banner-info" role="status">
          Showing your supplier demo from this browser tab. Reset it on the <Link href="/supplier">Supplier page</Link>.
        </div>
      )}
      {(source === "chain" || demoOrder) && held === 0n && (
        <div className="banner banner-warning" role="status">
          {alias.tier3} holds no claim yet, so there is nothing to buy.
          {demoOrder && <> Pay {alias.tier2} → {alias.tier3} on the <Link href="/supplier">Supplier page</Link> first.</>}
        </div>
      )}

      <div className="grid grid-2">
        {tiles.map((t) => (
          <div className="card" key={t.label}>
            <p className="stat-label">{t.label}</p>
            <p className="stat-value">{t.value}</p>
          </div>
        ))}
      </div>

      <section className="card">
        <p className="stat-label">Eligibility proof</p>
        <ul className="list">
          {checks.map((c) => (
            <li key={c.label}>
              <span>{c.label}</span>
              <span className={c.ok ? "check-ok" : "check-fail"}>{c.ok ? "Passed" : "Not met"} · {c.detail}</span>
            </li>
          ))}
        </ul>
        <p className="muted">These checks mirror the Midnight proof. The proof decides at signing time, and the financier signs only after it passes.</p>
        <p><button type="button" className="btn-primary" disabled aria-describedby="buy-blocked">Buy claim</button></p>
        <p className="muted" id="buy-blocked">{BUY_BLOCKED}</p>
      </section>

      <BankOffer order={order} live={source === "chain"} />
      <ClaimHolders order={order} />
      <FinalPayout order={order} />
    </>
  );
}

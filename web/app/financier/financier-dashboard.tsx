"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DecimalString, OrderSnapshot } from "../../../interfaces/types";
import scenario from "../../../interfaces/scenario.json";
import { checkEligibility, financeQuote } from "../../lib/eligibility";
import { getOrder, MissingDependencyError, orderSourceMode } from "../../lib/order-source";
import { formatUsd } from "../../lib/transfer-rules";

const RATINGS: Record<number, string> = { 1: "BBB", 2: "A", 3: "AA", 4: "AAA" };
const BUY_BLOCKED =
  "Waiting on: FinanceSlice transaction (Yumeth's builder, Kavinda's validator card 03) and the Midnight proof (Sachintha)";

const balanceOf = (order: OrderSnapshot, holder: string): bigint =>
  order.balances.filter((b) => b.holder === holder).reduce((sum, b) => sum + BigInt(b.cents), 0n);

export function FinancierDashboard() {
  const fixture = orderSourceMode() === "fixture";
  const [order, setOrder] = useState<OrderSnapshot | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    getOrder().then(setOrder, (error: unknown) => {
      if (error instanceof MissingDependencyError) setMissing(error.dependency);
      else setLoadError(error instanceof Error ? error.message : "Could not load the order.");
    });
  }, []);

  const header = (
    <header className="page-header">
      <div>
        <h1>Financier</h1>
        <p className="muted">Buy supplier claims early, priced on the buyer&apos;s credit.</p>
      </div>
      <div className="page-header-actions">
        {fixture && <span className="fixture-pill">Fixture data — not on-chain</span>}
      </div>
    </header>
  );

  if (missing) {
    return (
      <>
        {header}
        <div className="banner banner-warning" role="alert">Live data isn&apos;t connected yet — waiting on: {missing}</div>
      </>
    );
  }
  if (loadError) return <>{header}<div className="banner banner-danger" role="alert">{loadError}</div></>;
  if (!order) return <>{header}<p className="muted">Loading order…</p></>;

  const { slice, quote, discount } = financeQuote(scenario);
  const held = balanceOf(order, order.roles.tier3);
  const eligibility = checkEligibility(order, order.roles.tier3, scenario.financeMinimumCents as DecimalString, scenario.buyerRatingCode);
  const tiles = [
    { label: "Sunil's slice", value: formatUsd(held.toString() as DecimalString) },
    { label: "Buyer rating", value: RATINGS[scenario.buyerRatingCode] ?? String(scenario.buyerRatingCode) },
    { label: "Minimum slice", value: formatUsd(scenario.financeMinimumCents as DecimalString) },
    { label: "Order status", value: order.status },
  ];

  return (
    <>
      {header}

      <section className="hero-card">
        <p className="stat-label">Offer to Sunil · Buttons</p>
        <p className="stat-value">{formatUsd(quote)}</p>
        {held === 0n || held === BigInt(slice) ? (
          <p>for an {formatUsd(slice)} slice · discount {formatUsd(discount)} · matures 90 days after shipment</p>
        ) : (
          <p>Quote is for the full {formatUsd(slice)} slice — Sunil holds {formatUsd(held.toString() as DecimalString)}</p>
        )}
      </section>

      {held === 0n && (
        <div className="banner banner-info" role="status">
          Sunil has no claims yet. Fund the Kamala → Sunil PO on the Supplier page first.{" "}
          <Link href="/supplier" className="btn-ghost">Go to Supplier</Link>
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
        <p className="stat-label">Eligibility</p>
        {eligibility.eligible ? (
          <span className="badge badge-success">Eligible for financing</span>
        ) : (
          <>
            <span className="badge badge-danger">Not eligible</span>
            <ul className="list">
              {eligibility.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </>
        )}
        <p className="muted">Preview check — Midnight proof from Sachintha not connected yet</p>
      </section>

      <section className="card">
        <p>
          <button type="button" className="btn-primary" disabled aria-describedby="buy-blocked" title={BUY_BLOCKED}>Buy slice</button>
        </p>
        <p className="muted" id="buy-blocked">{BUY_BLOCKED}</p>
      </section>
    </>
  );
}

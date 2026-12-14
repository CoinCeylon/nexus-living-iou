import Link from "next/link";
import scenario from "../../interfaces/scenario.json";
import type { OrderSnapshot } from "../../interfaces/types";
import { usd } from "../lib/format";
import type { LoadedOrder } from "../lib/load-order";
import { alias, claimHolders, poPayments, roleOf, settlementFor, stages, type Role } from "../lib/order-source";

export function Shell({ title, subtitle, current, stage, loaded, children }: {
  title: string; subtitle: string; current: "buyer" | "supplier" | "financier"; stage: string; loaded: LoadedOrder; children: React.ReactNode;
}) {
  const views = [["buyer", "/"], ["supplier", "/supplier"], ["financier", "/financier"]] as const;
  return (
    <main>
      <header>
        <p className="brand">Living IOU</p>
        <h1>{title}</h1>
        <p className="muted">{subtitle} · {loaded.source === "chain" ? "Live Preprod data" : "Fixture data"} · Demo USD, test values only</p>
        {loaded.source === "error" && <p className="tx" data-phase="rejected" role="alert">Live read failed: {loaded.message} Showing the fixture instead.</p>}
        <nav className="stages" aria-label="Workspace">
          {views.map(([name, href]) => (
            <Link key={name} href={`${href}?stage=${stage}`} aria-current={name === current ? "page" : undefined}>
              {name[0].toUpperCase() + name.slice(1)}
            </Link>
          ))}
        </nav>
      </header>
      {children}
    </main>
  );
}

export function StageNav({ order, base }: { order: OrderSnapshot; base: string }) {
  return (
    <nav className="stages" aria-label="Preview order stage">
      {stages.map((value) => (
        <Link key={value} href={`${base}${base.includes("?") ? "&" : "?"}stage=${value}`} aria-current={value === order.status ? "step" : undefined}>{value}</Link>
      ))}
    </nav>
  );
}

export function OrderHeader({ order }: { order: OrderSnapshot }) {
  return (
    <div className="section-heading">
      <div><h2 id="order-title">Apparel order</h2><p className="muted">{alias.buyer} · {alias.tier1}</p></div>
      <strong className="amount">{usd(order.faceCents)}</strong>
    </div>
  );
}

export function ClaimHolders({ order }: { order: OrderSnapshot }) {
  const rows = claimHolders(order);
  return (
    <section className="panel" aria-labelledby="claims-title">
      <h2 id="claims-title">Who holds each claim</h2>
      {rows.length === 0 ? <p className="muted">No claims exist until the carrier confirms shipment.</p> : (
        <dl>{rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{usd(row.cents)}</dd></div>)}</dl>
      )}
    </section>
  );
}

export function LinkedPayments({ order }: { order: OrderSnapshot }) {
  const payments = poPayments(order);
  return (
    <section className="panel" aria-labelledby="po-title">
      <h2 id="po-title">Linked supplier payments</h2>
      {payments.length === 0 ? <p className="muted">No purchase orders are linked yet.</p> : (
        <dl>{payments.map((p) => (
          <div key={p.id}><dt>{p.from} → {p.to}</dt><dd>{usd(p.funded)} of {usd(p.cap)}</dd></div>
        ))}</dl>
      )}
    </section>
  );
}

export function BankOffer({ order, live }: { order: OrderSnapshot; live: boolean }) {
  if (live) return null;
  const offered = order.status === "Shipped" || order.status === "Accepted" || order.status === "Paid";
  return (
    <section className="panel" aria-labelledby="offer-title">
      <h2 id="offer-title">Early payment offer</h2>
      {!offered ? <p className="muted">The financier can offer early payment after shipment.</p> : (
        <dl>
          <div><dt>{alias.tier3} claim sold</dt><dd>{usd(scenario.balancesBeforeSettlement.financier)}</dd></div>
          <div><dt>Paid today by {alias.financier}</dt><dd>{usd(scenario.financingQuoteCents)}</dd></div>
          <div><dt>Paid at maturity to {alias.financier}</dt><dd>{usd(scenario.settlementCents.financier)}</dd></div>
          <div><dt>Early payment cost</dt><dd>{usd(BigInt(scenario.balancesBeforeSettlement.financier) - BigInt(scenario.financingQuoteCents))}</dd></div>
        </dl>
      )}
    </section>
  );
}

export function FinalPayout({ order }: { order: OrderSnapshot }) {
  const roles: Role[] = ["tier1", "tier2", "tier3", "financier"];
  const rows = order.status === "Paid"
    ? order.payouts.map(({ holder, cents }) => ({ holder, role: roleOf(order, holder), cents: BigInt(cents) }))
    : roles.map((role) => ({ holder: order.roles[role], role, cents: settlementFor(order, role) }));
  const total = rows.reduce((sum, row) => sum + row.cents, 0n);
  return (
    <section className="panel" aria-labelledby="payout-title">
      <h2 id="payout-title">Final payout</h2>
      {order.status !== "Accepted" && order.status !== "Paid" ? (
        <p className="muted">Inspection may reduce the reserve. Settlement pays the claim holders at maturity.</p>
      ) : (
        <>
          <dl>
            <div><dt>Inspection deduction</dt><dd>{usd(order.appliedDeductionCents)}</dd></div>
            {rows.filter(({ cents }) => cents > 0n).map(({ holder, role, cents }) => (
              <div key={holder}><dt>{role === "other" ? holder : alias[role]}</dt><dd>{usd(cents)}</dd></div>
            ))}
            <div><dt>{order.status === "Paid" ? "Total paid" : "Due at maturity"}</dt><dd>{usd(total)}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}

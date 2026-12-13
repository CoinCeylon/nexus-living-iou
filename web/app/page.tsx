import scenario from "../../interfaces/scenario.json";
import type { OrderStatus } from "../../interfaces/types";
import { TransactionLookup } from "./transaction-lookup";

const stages = ["Ordered", "Shipped", "Accepted", "Paid"] as const satisfies readonly OrderStatus[];

function usd(cents: string) {
  const amount = BigInt(cents);
  return `$${(amount / 100n).toLocaleString("en-US")}.${(amount % 100n).toString().padStart(2, "0")}`;
}

export default async function BuyerPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string | string[] }>;
}) {
  const { stage } = await searchParams;
  const selected = stages.findIndex((value) => value === stage);
  const current = Math.max(selected, 0);
  const { faceCents, inspectionDeductionCents, settlementCents } = scenario;

  return (
    <main>
      <header>
        <p className="brand">Living IOU</p>
        <h1>Buyer workspace</h1>
        <p className="muted">Sample order · Fixture data</p>
      </header>

      <section className="panel" aria-labelledby="order-title">
        <div className="section-heading">
          <div><h2 id="order-title">Apparel order</h2><p className="muted">BigBrand · Nimal’s factory</p></div>
          <strong className="amount">{usd(faceCents)}</strong>
        </div>
        <nav className="stages" aria-label="Preview order stage">
          {stages.map((value, index) => (
            <a key={value} href={`?stage=${value}`} aria-current={index === current ? "step" : undefined}>{value}</a>
          ))}
        </nav>
        {current === 0 && <p>Order created. The payment term begins when the carrier confirms shipment.</p>}
        {current === 1 && <p>Shipment recorded. Suppliers can transfer claims against linked purchase orders.</p>}
        {current >= 2 && (
          <dl>
            <div><dt>Inspection deduction</dt><dd>{usd(inspectionDeductionCents)}</dd></div>
            <div><dt>{current === 3 ? "Total paid" : "Due at maturity"}</dt><dd>{usd(settlementCents.total)}</dd></div>
            {current === 3 && <>
              <div><dt>Nimal</dt><dd>{usd(settlementCents.tier1)}</dd></div>
              <div><dt>Kamala</dt><dd>{usd(settlementCents.tier2)}</dd></div>
              <div><dt>Financier</dt><dd>{usd(settlementCents.financier)}</dd></div>
            </>}
          </dl>
        )}
        <p className="muted">The stage selector previews the fixture. Live order actions depend on the deployed validator.</p>
      </section>
      <TransactionLookup />
    </main>
  );
}

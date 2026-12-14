import scenario from "../../../interfaces/scenario.json";
import { usd } from "../../lib/format";
import { loadOrder } from "../../lib/load-order";
import { alias, settlementFor, type Role } from "../../lib/order-source";
import { ActionPanel } from "../action-panel";
import { BankOffer, ClaimHolders, LinkedPayments, OrderHeader, Shell, StageNav } from "../components";

const suppliers = ["tier1", "tier2", "tier3"] as const satisfies readonly Role[];

export default async function SupplierPage({ searchParams }: { searchParams: Promise<{ stage?: string; who?: string }> }) {
  const params = await searchParams;
  const loaded = await loadOrder(params.stage);
  const { order } = loaded;
  const who = suppliers.find((role) => role === params.who) ?? "tier3";
  const held = BigInt(order.balances.find((b) => b.holder === order.roles[who])?.cents ?? "0");
  // A live order is checked at the current time. The fixture uses a moment an hour after shipment.
  const windowStart = loaded.source === "chain" ? BigInt(Date.now()) : BigInt(order.shippedAt ?? "1800000000000") + 3_600_000n;
  return (
    <Shell title="Supplier workspace" subtitle={alias[who]} current="supplier" stage={order.status} loaded={loaded}>
      <section className="panel" aria-labelledby="order-title">
        <OrderHeader order={order} />
        <StageNav order={order} base={`/supplier?who=${who}`} />
        <nav className="stages" aria-label="Supplier">
          {suppliers.map((role) => <a key={role} href={`?stage=${order.status}&who=${role}`} aria-current={role === who ? "true" : undefined}>{alias[role]}</a>)}
        </nav>
        <dl>
          <div><dt>Claim you hold now</dt><dd>{usd(held)}</dd></div>
          <div><dt>You are paid at maturity</dt><dd>{usd(settlementFor(order, who))}</dd></div>
        </dl>
        {who === "tier3" && (
          <p className="muted">
            {alias.tier3} received {usd(scenario.tier3PoCapCents)} from {alias.tier2} and sold that claim to the {alias.financier} for {usd(scenario.financingQuoteCents)} in early payment.
          </p>
        )}
        <p className="muted">Live transfers and claim sales need the deployed validator and a Lace wallet. This view shows the fixture.</p>
      </section>
      <ClaimHolders order={order} />
      <LinkedPayments order={order} />
      <BankOffer order={order} />
      <ActionPanel
        stage={order.status} stateRef={order.stateRef} orderId={order.orderId}
        from={String(windowStart)} until={String(windowStart + 600_000n)}
        suppliers={suppliers.map((role) => ({ label: alias[role], key: order.roles[role] }))}
        pos={order.childPos.map((po) => ({ id: po.id, label: po.id.endsWith("/1") ? `${alias.tier1} → ${alias.tier2}` : `${alias.tier2} → ${alias.tier3}` }))}
        doc={order.shipmentDocCommitment ?? "d0".repeat(32)}
      />
    </Shell>
  );
}

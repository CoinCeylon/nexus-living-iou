import scenario from "../../../interfaces/scenario.json";
import { usd } from "../../lib/format";
import { loadOrder } from "../../lib/load-order";
import { alias } from "../../lib/order-source";
import { financingChecks } from "../../lib/eligibility";
import { BankOffer, ClaimHolders, FinalPayout, OrderHeader, Shell, StageNav } from "../components";

export default async function FinancierPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const loaded = await loadOrder((await searchParams).stage);
  const { order } = loaded;
  const held = order.balances.find((x) => x.holder === order.roles.tier3)?.cents;
  const claim = BigInt(held ?? (loaded.source === "chain" ? "0" : scenario.balancesBeforeSettlement.financier));
  const checks = financingChecks(order, claim);
  return (
    <Shell title="Financier workspace" subtitle={alias.financier} current="financier" stage={order.status} loaded={loaded}>
      <section className="panel" aria-labelledby="order-title">
        <OrderHeader order={order} />
        <StageNav order={order} base="/financier" />
        <h3>Eligibility preview</h3>
        <dl>{checks.map((c) => <div key={c.label}><dt>{c.label}</dt><dd>{c.ok ? "Passed" : "Not met"} · {c.detail}</dd></div>)}</dl>
        <p className="muted">These checks use the test credit rating. A verified Midnight proof is required before financing.</p>
      </section>
      <BankOffer order={order} live={loaded.source === "chain"} />
      <ClaimHolders order={order} />
      <FinalPayout order={order} />
    </Shell>
  );
}

import scenario from "../../../interfaces/scenario.json";
import { usd } from "../../lib/format";
import { loadOrder } from "../../lib/load-order";
import { alias } from "../../lib/order-source";
import { BankOffer, ClaimHolders, FinalPayout, OrderHeader, Shell, StageNav } from "../components";

export default async function FinancierPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const loaded = await loadOrder((await searchParams).stage);
  const { order } = loaded;
  const live = order.status === "Shipped" || order.status === "Accepted";
  const checks: [string, string][] = [
    ["Claim at least " + usd(scenario.financeMinimumCents), live ? "Passed" : "Not checked"],
    ["Buyer rating A or higher", live ? "Passed" : "Not checked"],
    ["Order is Shipped or Accepted", live ? "Passed" : "Not met"],
    ["Order output is unspent", live ? "Passed" : "Not checked"],
  ];
  return (
    <Shell title="Financier workspace" subtitle={alias.financier} current="financier" stage={order.status} loaded={loaded}>
      <section className="panel" aria-labelledby="order-title">
        <OrderHeader order={order} />
        <StageNav order={order} base="/financier" />
        <h3>Eligibility proof</h3>
        <dl>{checks.map(([label, result]) => <div key={label}><dt>{label}</dt><dd>{result}</dd></div>)}</dl>
        <p className="muted">The proof result shown here is fixture data. Midnight checks run in the proofs workspace, and the financier signs only after the live proof passes.</p>
      </section>
      <BankOffer order={order} />
      <ClaimHolders order={order} />
      <FinalPayout order={order} />
    </Shell>
  );
}

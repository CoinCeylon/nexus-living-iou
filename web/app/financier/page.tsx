import type { Metadata } from "next";
import scenario from "../../../interfaces/scenario.json";
import { financingChecks } from "../../lib/eligibility";
import { usd } from "../../lib/format";
import { loadOrder } from "../../lib/load-order";
import { alias } from "../../lib/order-source";
import { BankOffer, ClaimHolders, FinalPayout, Shell, StageNav } from "../components";

export const metadata: Metadata = { title: "Financier · Living IOU" };

const RATINGS: Record<number, string> = { 1: "BBB", 2: "A", 3: "AA", 4: "AAA" };
const BUY_BLOCKED =
  "Waiting on: the FinanceSlice transaction builder and the Midnight eligibility proof. Until then, nothing is signed here.";

export default async function FinancierPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const loaded = await loadOrder((await searchParams).stage);
  const { order } = loaded;
  // Live orders use the real tier-3 balance. The fixture shows the scenario claim that was sold.
  const held = BigInt(order.balances.find((x) => x.holder === order.roles.tier3)?.cents ?? "0");
  const claim = loaded.source === "chain" ? held : held || BigInt(scenario.balancesBeforeSettlement.financier);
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
    <Shell title="Financier workspace" subtitle="Buy supplier claims early, priced on the buyer’s credit" loaded={loaded}>
      <StageNav order={order} base="/financier" />

      <section className="hero-card">
        <p className="stat-label">Offer to {alias.tier3}</p>
        <p className="stat-value">{usd(quote)}</p>
        <p>for the {usd(slice)} claim · early payment cost {usd(slice - quote)} · paid back in full at maturity</p>
        <span className={eligible ? "badge badge-success" : "badge badge-danger"}>{eligible ? "Eligible for financing" : "Not eligible"}</span>
      </section>

      {loaded.source === "chain" && held === 0n && (
        <div className="banner banner-info" role="status">{alias.tier3} holds no claim on the live order yet, so there is nothing to buy.</div>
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

      <BankOffer order={order} />
      <ClaimHolders order={order} />
      <FinalPayout order={order} />
    </Shell>
  );
}

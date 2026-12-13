"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ChildPoId, DecimalString, OrderSnapshot } from "../../../interfaces/types";
import {
  getActivity,
  getOrder,
  MissingDependencyError,
  orderSourceMode,
  resetFixture,
  submitTransfer,
  type ActivityEntry,
  type TxStatus,
} from "../../lib/order-source";
import { formatUsd, parseUsdToCents } from "../../lib/transfer-rules";

const STEPS = ["Ordered", "Shipped", "Accepted", "Paid"] as const;
const shortHash = (hash: string) => (hash.length > 16 ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : hash);

const balanceOf = (order: OrderSnapshot, holder: string): bigint =>
  order.balances.filter((b) => b.holder === holder).reduce((sum, b) => sum + BigInt(b.cents), 0n);
const cents = (value: bigint) => value.toString() as DecimalString;

export function SupplierDashboard() {
  const fixture = orderSourceMode() === "fixture";
  const [order, setOrder] = useState<OrderSnapshot | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [missing, setMissing] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [poId, setPoId] = useState<ChildPoId | "">("");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<TxStatus>({ kind: "idle" });

  const load = useCallback(async () => {
    try {
      const next = await getOrder();
      setOrder(next);
      setActivity(getActivity());
      setPoId((current) => current || next.childPos[0]?.id || "");
      setMissing(null);
      setLoadError(null);
    } catch (error) {
      if (error instanceof MissingDependencyError) setMissing(error.dependency);
      else setLoadError(error instanceof Error ? error.message : "Could not load the order.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const sending = status.kind === "awaiting-signature" || status.kind === "submitted";

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!order || !poId || sending) return;
    const amountCents = parseUsdToCents(amount);
    if (amountCents === null) return setFormError("Enter an amount like 40000 or 8,000.50");
    setFormError(null);
    try {
      const final = await submitTransfer({ poId, amountCents, expectedStateRef: order.stateRef }, setStatus);
      setStatus(final);
      if (final.kind === "confirmed" || final.kind === "stale") await load();
    } catch (error) {
      if (error instanceof MissingDependencyError) setMissing(error.dependency);
      else setStatus({ kind: "rejected", reason: error instanceof Error ? error.message : "The transfer failed." });
    }
  }

  async function reset() {
    resetFixture();
    setStatus({ kind: "idle" });
    setAmount("");
    setFormError(null);
    await load();
  }

  const header = (
    <header className="page-header">
      <div>
        <h1>Supplier</h1>
        <p className="muted">Pay your suppliers with claims from the order.</p>
      </div>
      <div className="page-header-actions">
        {fixture && <span className="fixture-pill">Fixture data — not on-chain</span>}
        {fixture && <button className="btn-ghost" onClick={reset} disabled={sending}>Reset demo</button>}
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

  const { tier1, tier2, tier3, financier } = order.roles;
  const poLabel = (id: string) => {
    const index = order.childPos.findIndex((p) => p.id === id);
    if (index === 0) return "Nimal → Kamala · Fabric PO";
    if (index === 1) return "Kamala → Sunil · Buttons PO";
    return id;
  };
  const poPair = (id: string) => poLabel(id).replace(/ · .*/, "");

  const tiles = [
    { label: "Nimal · Tier 1 factory", value: balanceOf(order, tier1) },
    { label: "Kamala · Fabric", value: balanceOf(order, tier2) },
    { label: "Sunil · Buttons", value: balanceOf(order, tier3) },
    { label: "Financier", value: balanceOf(order, financier) },
    { label: "Reserve (locked)", value: BigInt(order.reserveCents) },
  ];
  const circulation = [tier1, tier2, tier3, financier].reduce((sum, h) => sum + balanceOf(order, h), 0n);
  const currentStep = STEPS.indexOf(order.status);

  return (
    <>
      {header}

      <section className="hero-card">
        <p className="stat-label">Claims in circulation</p>
        <p className="stat-value">{formatUsd(cents(circulation))}</p>
        <p>Face value {formatUsd(order.faceCents)} · Reserve {formatUsd(order.reserveCents)}</p>
        <ol className="stepper" aria-label="Order status">
          {STEPS.map((step, i) => (
            <li key={step} data-state={i < currentStep ? "done" : i === currentStep ? "current" : "todo"} aria-current={i === currentStep ? "step" : undefined}>{step}</li>
          ))}
        </ol>
      </section>

      <div className="grid grid-5">
        {tiles.map((t) => (
          <div className="card" key={t.label}>
            <p className="stat-label">{t.label}</p>
            <p className="stat-value">{formatUsd(cents(t.value))}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-2">
        {order.childPos.map((po) => {
          const funded = BigInt(po.fundedCents);
          const cap = BigInt(po.capCents);
          const pct = cap > 0n ? (funded * 100n) / cap : 0n;
          return (
            <section className="card" key={po.id}>
              <p className="stat-label">{poLabel(po.id)}</p>
              <p className="stat-value">{formatUsd(po.fundedCents)} <span className="unit">of {formatUsd(po.capCents)}</span></p>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(pct)} aria-label={`${poLabel(po.id)} funded`}>
                <div className="progress-bar" style={{ width: `${pct}%` }} />
              </div>
              <p className="muted">Remaining {formatUsd(cents(cap > funded ? cap - funded : 0n))}</p>
            </section>
          );
        })}
      </div>

      <section className="card">
        <p className="stat-label">Pay supplier</p>
        <form onSubmit={pay}>
          <label htmlFor="po">Purchase order</label>
          <select id="po" value={poId} onChange={(e) => setPoId(e.target.value as ChildPoId)} disabled={sending}>
            {order.childPos.map((po) => <option key={po.id} value={po.id}>{poPair(po.id)}</option>)}
          </select>
          <label htmlFor="amount">Amount (USD)</label>
          <input id="amount" type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="40,000" autoComplete="off" aria-invalid={formError ? true : undefined} />
          {formError && <div className="banner banner-danger" role="alert">{formError}</div>}
          <p><button type="submit" className="btn-primary" disabled={sending} aria-busy={sending}>{sending ? "Sending…" : "Sign and send"}</button></p>
        </form>

        <div aria-live="polite">
          {status.kind === "awaiting-signature" && <div className="banner banner-info">Waiting for wallet signature…{fixture && " (simulated)"}</div>}
          {status.kind === "submitted" && <div className="banner banner-info">Submitted · <span className="mono">{shortHash(status.txHash)}</span>{fixture && " (simulated)"}</div>}
          {status.kind === "confirmed" && <div className="banner banner-success">Confirmed · <span className="mono">{shortHash(status.txHash)}</span>{fixture && " (simulated)"}</div>}
          {status.kind === "rejected" && <div className="banner banner-danger">Rejected: {status.reason}</div>}
          {status.kind === "cancelled" && <div className="banner banner-warning">You cancelled the signature.</div>}
          {status.kind === "stale" && <div className="banner banner-warning">The order changed while you were signing. It has been reloaded — please send again.</div>}
          {status.kind === "indexer-delay" && <div className="banner banner-warning">Submitted, waiting for the indexer…</div>}
        </div>
      </section>

      <section className="card">
        <p className="stat-label">Activity</p>
        {activity.length === 0 ? (
          <p className="muted">No transfers yet.</p>
        ) : (
          <ul className="list">
            {activity.map((a) => (
              <li key={a.txHash}>
                <span>{poLabel(a.poId)} · {formatUsd(a.amountCents)}</span>
                <span className="mono" title={a.txHash}>{shortHash(a.txHash)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

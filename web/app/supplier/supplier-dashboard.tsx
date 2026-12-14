"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChildPoId, OrderSnapshot } from "../../../interfaces/types";
import { loadDemo, saveDemo } from "../../lib/demo-store";
import { usd } from "../../lib/format";
import { alias, settlementFor, stages, type Role } from "../../lib/order-source";
import { createTransferDemo, parseUsdToCents, type ActivityEntry, type TxStatus } from "../../lib/transfer-flow";

const shortHash = (hash: string) => (hash.length > 16 ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : hash);
const balanceOf = (order: OrderSnapshot, holder: string): bigint =>
  order.balances.filter((b) => b.holder === holder).reduce((sum, b) => sum + BigInt(b.cents), 0n);

type Mode = "fixture" | "live" | "unavailable";
type CheckReply =
  | { status: "ready"; signers: string[] }
  | { status: "rejected" | "error"; code: string; message: string };

export function SupplierDashboard({ initial, mode, demoStart }: { initial: OrderSnapshot; mode: Mode; demoStart: boolean }) {
  const fixture = mode === "fixture";
  const demo = useRef(createTransferDemo(initial));
  const [order, setOrder] = useState(initial);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [poId, setPoId] = useState<ChildPoId | "">(initial.childPos[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<TxStatus>({ kind: "idle" });

  const sending = status.kind === "awaiting-signature" || status.kind === "submitted";
  const sync = () => {
    const next = { order: demo.current.order(), activity: demo.current.activity() };
    setOrder(next.order);
    setActivity(next.activity);
    // Keep the demo in this browser tab so the financier page shows the same order.
    if (demoStart) saveDemo(sessionStorage, next);
  };

  useEffect(() => {
    if (!demoStart) return;
    const saved = loadDemo(sessionStorage, initial.orderId);
    if (!saved) return;
    demo.current.restore(saved);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrder(saved.order);
    setActivity(saved.activity);
  }, [demoStart, initial.orderId]);

  async function checkLive(amountCents: string) {
    // Live order: check with the validator rules on the server. Nothing is signed: no TransferForPO builder yet.
    setStatus({ kind: "awaiting-signature" });
    try {
      const response = await fetch(`/api/actions?stage=${order.status}`, {
        method: "POST",
        body: JSON.stringify({
          action: "TransferForPO", orderId: order.orderId, expectedStateRef: order.stateRef, poId, amountCents,
          from: String(Date.now()), until: String(Date.now() + 600_000),
        }),
      });
      const reply = (await response.json()) as CheckReply;
      if (reply.status === "ready") setStatus({ kind: "checked", signers: reply.signers.length });
      else if (reply.code === "stale_state") setStatus({ kind: "stale" });
      else setStatus({ kind: "rejected", reason: reply.message });
    } catch {
      setStatus({ kind: "rejected", reason: "Could not reach the action check. Try again." });
    }
  }

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!poId || sending || mode === "unavailable") return;
    const amountCents = parseUsdToCents(amount);
    if (amountCents === null) return setFormError("Enter an amount like 40000 or 8,000.50");
    setFormError(null);
    if (mode === "live") return checkLive(amountCents);
    const final = await demo.current.submit({ poId, amountCents, expectedStateRef: order.stateRef }, setStatus);
    setStatus(final);
    sync();
  }

  function reset() {
    demo.current.reset();
    sync();
    setStatus({ kind: "idle" });
    setAmount("");
    setFormError(null);
  }

  const { tier1, tier2, tier3, financier } = order.roles;
  const poLabel = (id: string) => (id.endsWith("/1") ? `${alias.tier1} → ${alias.tier2}` : id.endsWith("/2") ? `${alias.tier2} → ${alias.tier3}` : id);
  const supplierTile = (role: Role, label: string) => ({ label, value: balanceOf(order, order.roles[role]), atMaturity: settlementFor(order, role) });
  const tiles = [
    supplierTile("tier1", `${alias.tier1} · Tier 1`),
    supplierTile("tier2", `${alias.tier2} · Tier 2`),
    supplierTile("tier3", `${alias.tier3} · Tier 3`),
    { label: alias.financier, value: balanceOf(order, financier), atMaturity: null },
    { label: "Reserve (locked)", value: BigInt(order.reserveCents), atMaturity: null },
  ];
  const circulation = [tier1, tier2, tier3, financier].reduce((sum, h) => sum + balanceOf(order, h), 0n);
  const currentStep = stages.indexOf(order.status);

  return (
    <>
      <section className="hero-card">
        <div className="section-heading">
          <p className="stat-label">Claims in circulation</p>
          {fixture && <button className="btn-ghost" onClick={reset} disabled={sending}>Reset demo</button>}
        </div>
        <p className="stat-value">{usd(circulation)}</p>
        <p>Face value {usd(order.faceCents)} · Reserve {usd(order.reserveCents)}</p>
        <ol className="stepper" aria-label="Order status">
          {stages.map((step, i) => (
            <li key={step} data-state={i < currentStep ? "done" : i === currentStep ? "current" : "todo"} aria-current={i === currentStep ? "step" : undefined}>{step}</li>
          ))}
        </ol>
      </section>

      {demoStart && <div className="banner banner-info">Demo starts right after shipment, before any supplier is paid. Try a full {usd(order.childPos[0]?.capCents ?? "0")} payment on the first PO, then an over-cap payment.</div>}

      <div className="grid grid-5">
        {tiles.map((t) => (
          <div className="card" key={t.label}>
            <p className="stat-label">{t.label}</p>
            <p className="stat-value">{usd(t.value)}</p>
            {t.atMaturity !== null && <p className="sub-value">Paid at maturity {usd(t.atMaturity)}</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-2">
        {order.childPos.length === 0 && <p className="muted">No purchase orders are linked yet.</p>}
        {order.childPos.map((po) => {
          const funded = BigInt(po.fundedCents);
          const cap = BigInt(po.capCents);
          const pct = cap > 0n ? (funded * 100n) / cap : 0n;
          return (
            <section className="card" key={po.id}>
              <p className="stat-label">{poLabel(po.id)}</p>
              <p className="stat-value">{usd(funded)} <span className="unit">of {usd(cap)}</span></p>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(pct)} aria-label={`${poLabel(po.id)} funded`}>
                <div className="progress-bar" style={{ width: `${pct}%` }} />
              </div>
              <p className="muted">Remaining {usd(cap > funded ? cap - funded : 0n)}</p>
            </section>
          );
        })}
      </div>

      <section className="card">
        <p className="stat-label">Pay supplier</p>
        {mode === "unavailable" && <div className="banner banner-warning" role="alert">The live order could not be read, so transfers are off. The figures above are the fixture.</div>}
        <form onSubmit={pay}>
          <label htmlFor="po">Purchase order</label>
          <select id="po" value={poId} onChange={(e) => setPoId(e.target.value as ChildPoId)} disabled={sending}>
            {order.childPos.map((po) => <option key={po.id} value={po.id}>{poLabel(po.id)}</option>)}
          </select>
          <label htmlFor="amount">Amount (USD)</label>
          <input id="amount" type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="40,000" autoComplete="off" aria-invalid={formError ? true : undefined} />
          {formError && <div className="banner banner-danger" role="alert">{formError}</div>}
          <p><button type="submit" className="btn-primary" disabled={sending || mode === "unavailable" || !poId} aria-busy={sending}>{sending ? "Sending…" : mode === "live" ? "Check and sign" : "Sign and send"}</button></p>
        </form>

        <div aria-live="polite">
          {status.kind === "awaiting-signature" && <div className="banner banner-info">{mode === "live" ? "Checking against the validator rules…" : "Waiting for wallet signature… (simulated)"}</div>}
          {status.kind === "submitted" && <div className="banner banner-info">Submitted · <span className="mono">{shortHash(status.txHash)}</span>{fixture && " (simulated)"}</div>}
          {status.kind === "confirmed" && <div className="banner banner-success">Confirmed · <span className="mono">{shortHash(status.txHash)}</span>{fixture && " (simulated)"}</div>}
          {status.kind === "checked" && <div className="banner banner-warning">The transfer passes the order rules and needs {status.signers} signature(s). The TransferForPO transaction builder is not connected yet, so nothing was signed or sent.</div>}
          {status.kind === "rejected" && <div className="banner banner-danger" role="alert">Rejected: {status.reason}</div>}
          {status.kind === "cancelled" && <div className="banner banner-warning">You cancelled the signature.</div>}
          {status.kind === "stale" && <div className="banner banner-warning">The order changed while you were signing. Reload the order and send again.</div>}
          {status.kind === "indexer-delay" && <div className="banner banner-warning">Submitted, waiting for the indexer…</div>}
        </div>
      </section>

      {fixture && (
        <section className="card">
          <p className="stat-label">Activity</p>
          {activity.length === 0 ? <p className="muted">No transfers yet.</p> : (
            <ul className="list">
              {activity.map((a) => (
                <li key={a.txHash}>
                  <span>{poLabel(a.poId)} · {usd(a.amountCents)}</span>
                  <span className="mono" title={a.txHash}>{shortHash(a.txHash)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

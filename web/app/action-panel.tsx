"use client";

import { useState, type FormEvent } from "react";
import { phaseLabel } from "../lib/tx-status";

type Kind = "TransferForPO" | "FinanceSlice" | "AcceptOrder" | "SettleOrder";
type Reply =
  | { status: "ready"; signers: string[]; mint: { senior: string; reserve: string }; builder: string }
  | { status: "rejected" | "error"; code: string; message: string };

/** Preflight an order action with the validator's rules. Signing needs the wallet and the Cardano builder. */
export function ActionPanel(props: {
  stage: string; stateRef: string; orderId: string; live: boolean;
  fixtureTime: string; maturityAt: string | null;
  suppliers: { label: string; key: string }[]; pos: { id: string; label: string }[];
  doc: string;
}) {
  const [kind, setKind] = useState<Kind>("TransferForPO");
  const [reply, setReply] = useState<Reply | null>(null);
  const [pending, setPending] = useState(false);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = props.live
      ? BigInt(Date.now())
      : BigInt((kind === "SettleOrder" ? props.maturityAt : null) ?? props.fixtureTime);
    const until = from + (props.live ? 30_000n : 1n);
    const base = { orderId: props.orderId, expectedStateRef: props.stateRef, from: String(from), until: String(until) };
    const action =
      kind === "TransferForPO" ? { ...base, action: kind, poId: String(data.get("po")), amountCents: String(data.get("cents")) }
      : kind === "FinanceSlice" ? { ...base, action: kind, supplier: String(data.get("supplier")), quoteCents: String(data.get("cents")) }
      : kind === "AcceptOrder" ? { ...base, action: kind, inspectionDocCommitment: props.doc, requestedDeductionCents: String(data.get("cents")) }
      : { ...base, action: kind };
    setPending(true);
    setReply(null);
    try {
      const response = await fetch(`/api/actions?stage=${props.stage}`, { method: "POST", body: JSON.stringify(action) });
      setReply((await response.json()) as Reply);
    } catch {
      setReply({ status: "error", code: "network", message: "Could not reach the action check. Try again." });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="action-title">
      <h2 id="action-title">Check an action</h2>
      <form onSubmit={check}>
        <label htmlFor="kind">Action</label>
        <select id="kind" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setReply(null); }}>
          <option value="TransferForPO">Transfer claim for a PO</option>
          <option value="FinanceSlice">Sell a claim to the financier</option>
          <option value="AcceptOrder">Accept after inspection</option>
          <option value="SettleOrder">Settle at maturity</option>
        </select>
        {kind === "TransferForPO" && (<>
          <label htmlFor="po">Purchase order</label>
          <select id="po" name="po">{props.pos.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        </>)}
        {kind === "FinanceSlice" && (<>
          <label htmlFor="supplier">Supplier</label>
          <select id="supplier" name="supplier">{props.suppliers.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        </>)}
        {kind !== "SettleOrder" && (<>
          <label htmlFor="cents">{kind === "AcceptOrder" ? "Requested deduction (cents)" : kind === "FinanceSlice" ? "Quote (cents)" : "Amount (cents)"}</label>
          <input id="cents" name="cents" inputMode="numeric" pattern="[0-9]+" required />
        </>)}
        <div className="search"><button disabled={pending}>{pending ? "Checking…" : "Check action"}</button></div>
      </form>
      <div aria-live="polite">
        {reply?.status === "ready" && (
          <p className="tx" data-phase="awaiting_signature">
            <strong>Preflight passed.</strong> The action passes the order rules. It needs {reply.signers.length} signature(s).
            The transaction builder and wallet are not connected here, so nothing is submitted.
          </p>
        )}
        {reply && reply.status !== "ready" && (
          <p className="tx" data-phase={reply.code === "stale_state" ? "stale" : "rejected"} role="alert">
            <strong>{reply.code === "stale_state" ? phaseLabel.stale : phaseLabel.rejected}</strong> {reply.message}
          </p>
        )}
      </div>
    </section>
  );
}

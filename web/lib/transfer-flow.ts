import type { ChildPoId, DecimalString, OrderSnapshot, StateRef } from "../../interfaces/types";
import { ActionError, preflight, reserveUnits, seniorUnits } from "./transition.ts";

/** What the supplier sees while a transfer moves from the form to the chain. */
export type TxStatus =
  | { kind: "idle" }
  | { kind: "awaiting-signature" }
  | { kind: "submitted"; txHash: string }
  | { kind: "confirmed"; txHash: string }
  | { kind: "rejected"; reason: string }
  | { kind: "cancelled" }
  | { kind: "stale" }
  | { kind: "indexer-delay"; txHash: string }
  /** Live order: the transfer passes the validator rules, but no transaction builder is connected yet. */
  | { kind: "checked"; signers: number };

export type ActivityEntry = { poId: ChildPoId; amountCents: DecimalString; txHash: string };
export type TransferRequest = { poId: ChildPoId; amountCents: DecimalString; expectedStateRef: string };
export type TransferResult =
  | { ok: true; order: OrderSnapshot }
  | { ok: false; stale: boolean; reason: string };

const dec = (value: bigint) => value.toString() as DecimalString;

/** The order just after shipment: tier 1 holds every senior claim and no PO is funded yet. */
export function freshShipped(order: OrderSnapshot): OrderSnapshot {
  const face = BigInt(order.faceCents);
  return {
    ...order,
    balances: [{ holder: order.roles.tier1, cents: dec(seniorUnits(face)) }],
    reserveCents: dec(reserveUnits(face)),
    appliedDeductionCents: "0",
    rewardApplied: false,
    childPos: order.childPos.map((po) => ({ ...po, fundedCents: "0" })),
  };
}

/** A ten-minute validity window. The fixture uses a moment an hour after shipment, a live order the current time. */
export function transferWindow(order: OrderSnapshot, nowMs: bigint | null): { from: DecimalString; until: DecimalString } {
  const from = nowMs ?? BigInt(order.shippedAt ?? "1800000000000") + 3_600_000n;
  return { from: dec(from), until: dec(from + 600_000n) };
}

/** Deterministic stand-in for the next order output, so stale-state checks work in the demo. */
export function nextStateRef(ref: string): StateRef {
  const [hash, index] = ref.split("#");
  const rotated = hash.split("").map((c) => ((parseInt(c, 16) + 1) % 16).toString(16)).join("");
  return `${rotated}#${Number(index) + 1}`;
}

/** "40000", "8,000.50" → cents. Anything else → null. */
export function parseUsdToCents(input: string): DecimalString | null {
  const m = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const dollars = BigInt(m[1].replace(/,/g, ""));
  const cents = BigInt((m[2] ?? "").padEnd(2, "0") || "0");
  return dec(dollars * 100n + cents);
}

/** Apply TransferForPO with the validator's own rules (lib/transition.ts). */
export function applyTransfer(order: OrderSnapshot, req: TransferRequest, window: { from: DecimalString; until: DecimalString }): TransferResult {
  try {
    const { next } = preflight(order, {
      action: "TransferForPO", orderId: order.orderId, expectedStateRef: req.expectedStateRef as StateRef,
      poId: req.poId, amountCents: req.amountCents, ...window,
    });
    return { ok: true, order: { ...next, stateRef: nextStateRef(order.stateRef) } };
  } catch (error) {
    if (error instanceof ActionError) return { ok: false, stale: error.code === "stale_state", reason: error.message };
    throw error;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** In-memory fixture flow: simulated signature, submission and confirmation around the real rules. */
export function createTransferDemo(initial: OrderSnapshot, stepMs = 600) {
  let order = initial;
  let activity: ActivityEntry[] = [];
  return {
    order: () => order,
    activity: () => activity,
    reset() { order = initial; activity = []; },
    /** Continue from a saved demo (same order, earlier transfers). */
    restore(saved: { order: OrderSnapshot; activity: ActivityEntry[] }) { order = saved.order; activity = saved.activity; },
    async submit(req: TransferRequest, onStatus: (s: TxStatus) => void): Promise<TxStatus> {
      const emit = (s: TxStatus) => { onStatus(s); return s; };
      emit({ kind: "awaiting-signature" });
      await sleep(stepMs);
      const result = applyTransfer(order, req, transferWindow(order, null));
      if (!result.ok) return emit(result.stale ? { kind: "stale" } : { kind: "rejected", reason: result.reason });
      const txHash = result.order.stateRef.split("#")[0];
      // Commit before the delay so a second click with the same expectedStateRef is stale.
      order = result.order;
      activity = [{ poId: req.poId, amountCents: req.amountCents, txHash }, ...activity];
      emit({ kind: "submitted", txHash });
      await sleep(stepMs);
      return emit({ kind: "confirmed", txHash });
    },
  };
}

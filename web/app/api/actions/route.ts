import type { OrderSnapshot } from "../../../../interfaces/types";
import { loadOrder } from "../../../lib/load-order";
import { ActionError, preflight, type UpdateAction } from "../../../lib/transition";

const actions = ["RegisterChildPO", "RecordShipment", "TransferForPO", "FinanceSlice", "AcceptOrder", "AcceptAfterDeadline", "SettleOrder"];

const summary = (o: OrderSnapshot) => ({
  status: o.status, balances: o.balances, reserveCents: o.reserveCents, appliedDeductionCents: o.appliedDeductionCents, rewardApplied: o.rewardApplied,
  payouts: o.payouts, childPos: o.childPos.map((c) => ({ id: c.id, fundedCents: c.fundedCents })),
});

/**
 * Preflight an order action against the current order, with the validator's rules.
 * It does not build or submit a transaction: the Cardano builder is not connected.
 */
export async function POST(request: Request) {
  const stage = new URL(request.url).searchParams.get("stage") ?? undefined;
  let body: UpdateAction;
  try {
    body = (await request.json()) as UpdateAction;
  } catch {
    return Response.json({ status: "error", code: "bad_request", message: "Send a JSON action." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !actions.includes(body.action)) {
    return Response.json({ status: "error", code: "bad_request", message: "Unknown action." }, { status: 400 });
  }
  const loaded = await loadOrder(stage);
  if (loaded.source === "error") {
    return Response.json({ status: "error", code: "order_unavailable", message: loaded.message }, { status: 502 });
  }
  try {
    const result = preflight(loaded.order, body);
    return Response.json({
      status: "ready", source: loaded.source, builder: "not_connected",
      signers: result.signers, mint: { senior: result.mint.senior.toString(), reserve: result.mint.reserve.toString() }, next: summary(result.next),
    });
  } catch (error) {
    if (error instanceof ActionError) {
      return Response.json({ status: "rejected", code: error.code, message: error.message }, { status: error.code === "stale_state" ? 409 : 422 });
    }
    return Response.json({ status: "error", code: "bad_request", message: "The action could not be read." }, { status: 400 });
  }
}

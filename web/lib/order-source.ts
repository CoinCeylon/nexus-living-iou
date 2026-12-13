import type { ChildPoId, DecimalString, OrderSnapshot } from "../../interfaces/types";
import scenario from "../../interfaces/scenario.json";
// Node type stripping needs the .ts extension; tsconfig lacks allowImportingTsExtensions.
// @ts-expect-error TS5097
import { applyTransfer, fixtureOrder } from "./transfer-rules.ts";
import type { TransferRejection, TransferRequest } from "./transfer-rules";

export type TxStatus =
  | { kind: "idle" }
  | { kind: "awaiting-signature" }
  | { kind: "submitted"; txHash: string }
  | { kind: "confirmed"; txHash: string }
  | { kind: "rejected"; reason: string }
  | { kind: "cancelled" }
  | { kind: "stale" }
  | { kind: "indexer-delay"; txHash: string };

export type ActivityEntry = { poId: ChildPoId; amountCents: DecimalString; txHash: string };

export class MissingDependencyError extends Error {
  dependency: string;
  constructor(dependency: string) {
    super(`Live order source is not available yet: missing ${dependency}`);
    this.name = "MissingDependencyError";
    this.dependency = dependency;
  }
}

const STEP_DELAY_MS = 600;

let order: OrderSnapshot = fixtureOrder(scenario);
let activity: ActivityEntry[] = [];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function orderSourceMode(): "fixture" | "live" {
  return process.env.NEXT_PUBLIC_ORDER_SOURCE === "live" ? "live" : "fixture";
}

export async function getOrder(): Promise<OrderSnapshot> {
  if (orderSourceMode() === "live") {
    throw new MissingDependencyError("Order reader from Yumeth (getOrder via Blockfrost)");
  }
  return structuredClone(order);
}

export function getActivity(): ActivityEntry[] {
  return activity.map((a) => ({ ...a }));
}

export function resetFixture(): void {
  order = fixtureOrder(scenario);
  activity = [];
}

export function rejectionMessage(r: TransferRejection): string {
  switch (r) {
    case "stale":
      return "Order changed — reloaded, try again";
    case "not-positive":
      return "Amount must be positive";
    case "unknown-po":
      return "Unknown purchase order";
    case "wrong-status":
      return "Order is not Shipped or Accepted";
    case "over-balance":
      return "Amount is above your available balance";
    case "over-cap":
      return "Amount is above this purchase order's limit";
    case "over-parent-funding":
      return "Amount is above what the parent purchase order has funded";
  }
}

// Fake hash: the 64-hex part of the new stateRef.
const fakeTxHash = (stateRef: string): string => stateRef.split("#")[0];

export async function submitTransfer(
  req: TransferRequest,
  onStatus: (s: TxStatus) => void,
): Promise<TxStatus> {
  if (orderSourceMode() === "live") {
    throw new MissingDependencyError("TransferForPO builder (Yumeth) and validator (Kavinda, card 03)");
  }
  const emit = (s: TxStatus): TxStatus => {
    onStatus(s);
    return s;
  };

  emit({ kind: "awaiting-signature" });
  await sleep(STEP_DELAY_MS);

  const result = applyTransfer(order, req);
  if (!result.ok) {
    if (result.reason === "stale") return emit({ kind: "stale" });
    return emit({ kind: "rejected", reason: rejectionMessage(result.reason) });
  }

  const txHash = fakeTxHash(result.order.stateRef);
  // Commit before the delay so a concurrent call with the same expectedStateRef hits "stale".
  order = result.order;
  activity = [{ poId: req.poId, amountCents: req.amountCents, txHash }, ...activity];
  emit({ kind: "submitted", txHash });
  await sleep(STEP_DELAY_MS);
  return emit({ kind: "confirmed", txHash });
}

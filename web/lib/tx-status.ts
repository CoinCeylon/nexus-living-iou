/** The five states a connected action can be in. */
export type TxPhase =
  | { phase: "awaiting_signature" }
  | { phase: "submitted"; hash: string }
  | { phase: "confirmed"; hash: string; blockHeight: number }
  | { phase: "rejected"; reason: string }
  | { phase: "stale"; reason: string };

export type IndexerResult =
  | { status: "confirmed"; blockHeight: number }
  | { status: "not_indexed" }
  | { status: "error"; message: string };

export const phaseLabel: Record<TxPhase["phase"], string> = {
  awaiting_signature: "Waiting for your signature",
  submitted: "Submitted, waiting for confirmation",
  confirmed: "Confirmed",
  rejected: "Rejected",
  stale: "Order changed, rebuild required",
};

/**
 * Fold a lookup result into a submitted transaction. A submitted hash stays
 * pending while the indexer has not seen it, and while a lookup fails.
 */
export function afterLookup(current: Extract<TxPhase, { phase: "submitted" }>, result: IndexerResult): TxPhase {
  return result.status === "confirmed"
    ? { phase: "confirmed", hash: current.hash, blockHeight: result.blockHeight }
    : current;
}

/** The order output moved since the transaction was built. */
export function isStale(builtAgainst: string, current: string) {
  return builtAgainst !== current;
}

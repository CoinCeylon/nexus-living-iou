import scenario from "../../interfaces/scenario.json" with { type: "json" };
import type { OrderSnapshot } from "../../interfaces/types";
import { usd } from "./format.ts";

export const RATING_CODES = { BBB: 1, A: 2, AA: 3, AAA: 4 } as const;
export const CHALLENGE_TTL_MS = 5n * 60n * 1000n;

export type Check = { label: string; ok: boolean; detail: string };

/**
 * The same four rules the Midnight proof checks, computed from the order so the
 * screen shows why a claim passes or fails. The proof itself decides at signing time.
 */
export function financingChecks(order: OrderSnapshot, claimCents: bigint, ratingCode: number = scenario.buyerRatingCode): Check[] {
  const minimum = BigInt(scenario.financeMinimumCents);
  const live = order.status === "Shipped" || order.status === "Accepted";
  return [
    { label: `Claim of at least ${usd(minimum)}`, ok: claimCents >= minimum, detail: `Claim is ${usd(claimCents)}` },
    { label: "Buyer rating A or higher", ok: ratingCode >= RATING_CODES.A, detail: `Rating code ${ratingCode}` },
    { label: "Order is Shipped or Accepted", ok: live, detail: `Order is ${order.status}` },
    { label: "Order output is unspent", ok: order.status !== "Paid", detail: `Reading ${order.stateRef.slice(0, 12)}…` },
  ];
}

/** A challenge lasts five minutes or until maturity, whichever comes first. */
export function challengeExpiry(nowMs: bigint, maturityMs: bigint): bigint {
  const ttl = nowMs + CHALLENGE_TTL_MS;
  return ttl < maturityMs ? ttl : maturityMs;
}

export function newChallenge(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type ProofState =
  | "eligible" | "not_registered" | "below_minimum" | "rating_too_low" | "wrong_status" | "expired" | "outlives_maturity"
  | "mismatch" | "challenge_taken" | "unknown";

const proofErrors: [RegExp, ProofState][] = [
  [/not registered or was revoked/i, "not_registered"],
  [/below the minimum/i, "below_minimum"],
  [/rating is below/i, "rating_too_low"],
  [/not Shipped or Accepted/i, "wrong_status"],
  [/expired/i, "expired"],
  [/outlives maturity/i, "outlives_maturity"],
  [/does not match the commitment/i, "mismatch"],
  [/reserved to another transaction/i, "challenge_taken"],
];

/** Map a Midnight circuit error message to a state the screen can show. */
export function proofState(message: string | null): ProofState {
  if (message === null) return "eligible";
  return proofErrors.find(([pattern]) => pattern.test(message))?.[1] ?? "unknown";
}

export const proofText: Record<ProofState, string> = {
  eligible: "Eligible. The proof passed.",
  not_registered: "The snapshot is not registered, or the order output has moved. Ask the attestor for a fresh snapshot.",
  below_minimum: "The claim is below the $5,000 minimum.",
  rating_too_low: "The buyer’s rating is below A.",
  wrong_status: "The order is not Shipped or Accepted.",
  expired: "The challenge expired. Request a new one.",
  outlives_maturity: "The challenge would outlive maturity. Request a new one.",
  mismatch: "The proof does not match the registered snapshot.",
  challenge_taken: "This challenge is already reserved to another transaction.",
  unknown: "The proof failed for an unexpected reason.",
};

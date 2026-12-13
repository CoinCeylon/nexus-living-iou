import type { DecimalString, OrderSnapshot } from "../../interfaces/types";
// Node type stripping needs the .ts extension; tsconfig lacks allowImportingTsExtensions.
// @ts-expect-error TS5097
import { formatUsd } from "./transfer-rules.ts";

// Local preview of the Midnight financing proof rules.
const MIN_RATING_CODE = 2; // A (BBB=1, A=2, AA=3, AAA=4)

export type Eligibility = { eligible: boolean; reasons: string[] };

export function checkEligibility(
  order: OrderSnapshot,
  holder: string,
  minimumCents: DecimalString,
  ratingCode: number,
): Eligibility {
  const reasons: string[] = [];
  if (ratingCode < MIN_RATING_CODE) reasons.push("Buyer rating below A");
  const held = BigInt(order.balances.find((b) => b.holder === holder)?.cents ?? "0");
  if (held < BigInt(minimumCents)) reasons.push(`Slice below ${formatUsd(minimumCents)}`);
  if (order.status !== "Shipped" && order.status !== "Accepted") {
    reasons.push("Order is not Shipped or Accepted");
  }
  return { eligible: reasons.length === 0, reasons };
}

export function financeQuote(scenario: {
  tier3PoCapCents: string;
  financingQuoteCents: string;
}): { slice: DecimalString; quote: DecimalString; discount: DecimalString } {
  const slice = BigInt(scenario.tier3PoCapCents);
  const quote = BigInt(scenario.financingQuoteCents);
  return {
    slice: slice.toString() as DecimalString,
    quote: quote.toString() as DecimalString,
    discount: (slice - quote).toString() as DecimalString,
  };
}

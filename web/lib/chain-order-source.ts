import { deserializeAddress } from "@meshsdk/core";
import type { OrderId, OrderSnapshot, StateRef } from "../../interfaces/types";
import type { OrderSource } from "./order-source.ts";
import { decodeOrderDatum } from "./order-datum.ts";

import { demeterPreprod } from "./demeter.ts";
const orderIdPattern = /^([0-9a-f]{56})\.([0-9a-f]{64})$/;

export class OrderReadError extends Error {
  readonly code: "invalid_id" | "not_found" | "untrusted" | "provider";
  constructor(code: "invalid_id" | "not_found" | "untrusted" | "provider", message: string) {
    super(message);
    this.code = code;
  }
}

/** The deployed claim policies. A reader must check them before trusting an order. */
export type ExpectedPolicies = { senior: string; reserve: string };

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Read the order output that holds the NFT, through Demeter on Preprod. */
export function createChainOrderSource(options: {
  apiKey: string;
  expected: ExpectedPolicies;
  fetchImpl?: Fetch;
}): OrderSource {
  const { apiKey, expected } = options;
  const doFetch: Fetch = options.fetchImpl ?? ((url, init) => fetch(url, init));

  async function get<T>(path: string): Promise<T | null> {
    const response = await doFetch(`${demeterPreprod}${path}`, {
      headers: { project_id: apiKey },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new OrderReadError("provider", `Demeter returned HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  return {
    kind: "chain",
    async getOrder(orderId: OrderId): Promise<OrderSnapshot> {
      const match = orderIdPattern.exec(orderId);
      if (!match) throw new OrderReadError("invalid_id", "Order ID must be policyId.assetName in lowercase hex");
      const [, policyId, assetName] = match;
      const unit = `${policyId}${assetName}`;

      const holders = await get<{ address: string; quantity: string }[]>(`/assets/${unit}/addresses`);
      const holder = holders?.find((entry) => entry.quantity === "1");
      if (!holder) throw new OrderReadError("not_found", "No output holds this order NFT yet");

      let scriptHash: string;
      try {
        scriptHash = deserializeAddress(holder.address).scriptHash;
      } catch {
        throw new OrderReadError("untrusted", "The NFT holder address is invalid");
      }
      if (!holder.address.startsWith("addr_test1") || scriptHash !== policyId) {
        throw new OrderReadError("untrusted", "The order NFT is outside its Preprod order script");
      }

      const utxos = await get<{
        tx_hash: string; output_index: number; inline_datum: string | null;
        amount: { unit: string; quantity: string }[];
      }[]>(`/addresses/${holder.address}/utxos/${unit}`);
      const outputs = (utxos ?? []).filter((u) => u.amount.some((a) => a.unit === unit && a.quantity === "1"));
      if (outputs.length !== 1) throw new OrderReadError("untrusted", "Expected exactly one output holding the order NFT");
      const [output] = outputs;
      if (!output.inline_datum) throw new OrderReadError("untrusted", "The order output has no inline datum");

      const { seniorPolicy, reservePolicy, ...view } = decodeOrderDatum(output.inline_datum, orderId);
      if (seniorPolicy !== expected.senior || reservePolicy !== expected.reserve) {
        throw new OrderReadError("untrusted", "The order names claim policies that are not the deployed ones");
      }
      return { orderId, stateRef: `${output.tx_hash}#${output.output_index}` as StateRef, ...view };
    },
  };
}

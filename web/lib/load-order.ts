import { demeterPreprodApiKey } from "./demeter.ts";
import type { OrderId, OrderSnapshot } from "../../interfaces/types";
import { createChainOrderSource, OrderReadError } from "./chain-order-source.ts";
import { fixtureOrder, parseStage } from "./order-source.ts";

export type LoadedOrder =
  | { source: "fixture"; order: OrderSnapshot }
  | { source: "chain"; order: OrderSnapshot }
  | { source: "error"; order: OrderSnapshot; message: string };

/**
 * Live order from Preprod when LIVING_IOU_ORDER_ID, both claim policy IDs and
 * the Demeter key are set. Otherwise the fixture at the chosen
 * stage. A failed live read shows the fixture with the reason, never as live data.
 */
export async function loadOrder(stageParam: string | string[] | undefined): Promise<LoadedOrder> {
  const fixture = fixtureOrder(parseStage(stageParam));
  const { LIVING_IOU_ORDER_ID: orderId, LIVING_IOU_SENIOR_POLICY: senior, LIVING_IOU_RESERVE_POLICY: reserve } = process.env;
  const apiKey = demeterPreprodApiKey();
  if (!orderId || !senior || !reserve || !apiKey) return { source: "fixture", order: fixture };
  try {
    const order = await createChainOrderSource({ apiKey, expected: { senior, reserve } }).getOrder(orderId as OrderId);
    return { source: "chain", order };
  } catch (error) {
    const message = error instanceof OrderReadError ? error.message : "The live order could not be read.";
    return { source: "error", order: fixture, message };
  }
}

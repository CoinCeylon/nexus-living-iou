import type { OrderSnapshot } from "../../interfaces/types";
import type { ActivityEntry } from "./transfer-flow.ts";

/** The fixture supplier demo, kept in the browser tab so other pages can show the same order. */
export type SavedDemo = { order: OrderSnapshot; activity: ActivityEntry[] };
type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "living-iou:supplier-demo";

export function saveDemo(store: Store, demo: SavedDemo): void {
  try { store.setItem(KEY, JSON.stringify(demo)); } catch { /* storage full or blocked: the demo still works on this page */ }
}

/** The saved demo for this order, or null when there is none or it does not look like one. */
export function loadDemo(store: Store, orderId: string): SavedDemo | null {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedDemo> | null;
    const order = saved?.order;
    if (!order || order.orderId !== orderId || !Array.isArray(order.balances) || !Array.isArray(order.childPos)) return null;
    if (typeof order.stateRef !== "string" || typeof order.reserveCents !== "string" || !Array.isArray(saved.activity)) return null;
    return { order, activity: saved.activity };
  } catch {
    return null;
  }
}

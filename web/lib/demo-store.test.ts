import test from "node:test";
import assert from "node:assert/strict";
import { loadDemo, saveDemo } from "./demo-store.ts";
import { fixtureOrder } from "./order-source.ts";
import { freshShipped } from "./transfer-flow.ts";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const order = freshShipped(fixtureOrder("Shipped"));

test("a saved demo comes back for the same order", () => {
  const store = memory();
  saveDemo(store, { order, activity: [] });
  assert.deepEqual(loadDemo(store, order.orderId), { order, activity: [] });
});

test("nothing saved, another order, or junk gives null", () => {
  const store = memory();
  assert.equal(loadDemo(store, order.orderId), null);
  saveDemo(store, { order, activity: [] });
  assert.equal(loadDemo(store, "other"), null);
  store.setItem("living-iou:supplier-demo", "{not json");
  assert.equal(loadDemo(store, order.orderId), null);
  store.setItem("living-iou:supplier-demo", JSON.stringify({ order: { orderId: order.orderId } }));
  assert.equal(loadDemo(store, order.orderId), null);
});

test("a blocked store does not throw", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.doesNotThrow(() => saveDemo(blocked, { order, activity: [] }));
  assert.equal(loadDemo(blocked, order.orderId), null);
});

import test from "node:test";
import assert from "node:assert/strict";
import type { ChildPoId, DecimalString } from "../../interfaces/types";
import { fixtureOrder } from "./order-source.ts";
import { createTransferDemo, freshShipped, parseUsdToCents } from "./transfer-flow.ts";

const start = freshShipped(fixtureOrder("Shipped"));
const po1 = start.childPos[0].id as ChildPoId;
const po2 = start.childPos[1].id as ChildPoId;
const held = (order: typeof start, holder: string) => order.balances.find((b) => b.holder === holder)?.cents ?? "0";
const send = (demo: ReturnType<typeof createTransferDemo>, poId: ChildPoId, cents: string) =>
  demo.submit({ poId, amountCents: cents as DecimalString, expectedStateRef: demo.order().stateRef }, () => {});

test("fresh shipped order: tier 1 holds $90k, reserve $10k, nothing funded", () => {
  assert.equal(held(start, start.roles.tier1), "9000000");
  assert.equal(start.reserveCents, "1000000");
  assert.ok(start.childPos.every((po) => po.fundedCents === "0"));
});

test("funding PO1 in full moves $40k to Kamala and pays the one-time $1k reward", async () => {
  const demo = createTransferDemo(start, 0);
  const statuses: string[] = [];
  const final = await demo.submit({ poId: po1, amountCents: "4000000", expectedStateRef: start.stateRef }, (s) => statuses.push(s.kind));
  assert.deepEqual(statuses, ["awaiting-signature", "submitted", "confirmed"]);
  assert.equal(final.kind, "confirmed");
  const order = demo.order();
  assert.equal(held(order, order.roles.tier1), "5100000");
  assert.equal(held(order, order.roles.tier2), "4000000");
  assert.equal(order.reserveCents, "900000");
  assert.notEqual(order.stateRef, start.stateRef);
  assert.equal(demo.activity().length, 1);
});

test("over-cap transfer on PO2 is rejected and nothing changes", async () => {
  const demo = createTransferDemo(start, 0);
  await send(demo, po1, "4000000");
  const before = demo.order();
  const final = await send(demo, po2, "900000");
  assert.equal(final.kind, "rejected");
  assert.match(final.kind === "rejected" ? final.reason : "", /cap/);
  assert.equal(demo.order(), before);
});

test("an old stateRef is stale", async () => {
  const demo = createTransferDemo(start, 0);
  await send(demo, po1, "100000");
  const final = await demo.submit({ poId: po1, amountCents: "100000", expectedStateRef: start.stateRef }, () => {});
  assert.equal(final.kind, "stale");
});

test("reset returns to the fresh order", async () => {
  const demo = createTransferDemo(start, 0);
  await send(demo, po1, "100000");
  demo.reset();
  assert.equal(demo.order(), start);
  assert.equal(demo.activity().length, 0);
});

test("parses dollar input to cents", () => {
  assert.equal(parseUsdToCents("40000"), "4000000");
  assert.equal(parseUsdToCents("8,000.5"), "800050");
  assert.equal(parseUsdToCents("abc"), null);
  assert.equal(parseUsdToCents("1,00"), null);
});

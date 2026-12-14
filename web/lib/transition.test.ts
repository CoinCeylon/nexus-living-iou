import test from "node:test";
import assert from "node:assert/strict";
import scenario from "../../interfaces/scenario.json" with { type: "json" };
import type { BuildAction, OrderSnapshot } from "../../interfaces/types";
import { ActionError, preflight, settlementOutputs, type UpdateAction } from "./transition.ts";
import { fixtureOrder, fixtureOrderId, fixtureRoles as r } from "./order-source.ts";

const T0 = 1_800_000_000_000n;
const doc = "d0".repeat(32);
const ref = `${"b2".repeat(32)}#0` as const;

/** A fresh order at Ordered with no POs, plus helpers that walk the scenario. */
const ordered = (): OrderSnapshot => ({ ...fixtureOrder("Ordered"), stateRef: ref });
const act = (o: OrderSnapshot, a: Record<string, unknown>, from = T0, until = T0 + 600_000n): UpdateAction =>
  ({ orderId: o.orderId, expectedStateRef: o.stateRef, from: from.toString(), until: until.toString(), ...a }) as UpdateAction;
const po1 = { id: `${fixtureOrderId}/1`, parentPoId: fixtureOrderId, payer: r.tier1, payee: r.tier2, capCents: scenario.tier2PoCapCents, documentCommitment: doc } as const;
const po2 = { id: `${fixtureOrderId}/2`, parentPoId: `${fixtureOrderId}/1`, payer: r.tier2, payee: r.tier3, capCents: scenario.tier3PoCapCents, documentCommitment: doc } as const;
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof ActionError ? e.code : "other"; } return "none"; };

function walk() {
  let o = ordered();
  const step = (a: Record<string, unknown>, from = T0, until = T0 + 600_000n) => { o = preflight(o, act(o, a, from, until)).next; o = { ...o, stateRef: `${"c3".repeat(32)}#${Math.floor(Math.random() * 1000)}` }; return o; };
  return { get: () => o, step };
}

test("the scenario runs end to end to $55,000 / $32,000 / $8,000", () => {
  const w = walk();
  w.step({ action: "RegisterChildPO", po: po1 });
  w.step({ action: "RegisterChildPO", po: po2 });
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  assert.equal(w.get().balances[0].cents, "9000000");
  w.step({ action: "TransferForPO", poId: po1.id, amountCents: "4000000" });
  assert.equal(w.get().rewardApplied, true);
  w.step({ action: "TransferForPO", poId: po2.id, amountCents: "800000" });
  w.step({ action: "FinanceSlice", supplier: r.tier3, quoteCents: scenario.financingQuoteCents });
  assert.deepEqual(w.get().balances.map((b) => [b.holder === r.financier, b.cents]), [[false, "5100000"], [false, "3200000"], [true, "800000"]]);
  w.step({ action: "AcceptOrder", inspectionDocCommitment: doc, requestedDeductionCents: scenario.inspectionDeductionCents }, T0 + 1_000_000n, T0 + 1_600_000n);
  assert.equal(w.get().reserveCents, "400000");
  const maturity = BigInt(w.get().maturityAt ?? "0");
  w.step({ action: "SettleOrder" }, maturity, maturity + 1_000n);
  const paid = Object.fromEntries(w.get().payouts.map((p) => [p.holder, p.cents]));
  assert.deepEqual([paid[r.tier1], paid[r.tier2], paid[r.financier]], ["5500000", "3200000", "800000"]);
  assert.equal(w.get().status, "Paid");
});

test("the reward moves 1% of face from reserve to senior and is minted and burned", () => {
  const w = walk();
  w.step({ action: "RegisterChildPO", po: po1 });
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  const result = preflight(w.get(), act(w.get(), { action: "TransferForPO", poId: po1.id, amountCents: "4000000" }));
  assert.deepEqual(result.mint, { senior: 100_000n, reserve: -100_000n });
});

test("rejects a stale state reference", () => {
  const o = ordered();
  assert.equal(code(() => preflight(o, { ...act(o, { action: "RecordShipment", shipmentDocCommitment: doc }), expectedStateRef: `${"00".repeat(32)}#9` })), "stale_state");
});

test("rejects an action for a different order even when the input reference matches", () => {
  const o = ordered();
  const action = act(o, { action: "RecordShipment", shipmentDocCommitment: doc });
  assert.equal(code(() => preflight(o, { ...action, orderId: `${"aa".repeat(28)}.${"bb".repeat(32)}` })), "stale_state");
});

test("rejects a PO from another order and a child before its parent", () => {
  const o = ordered();
  assert.equal(code(() => preflight(o, act(o, { action: "RegisterChildPO", po: { ...po1, id: `${"aa".repeat(28)}.${"bb".repeat(32)}/1` } }))), "po");
  assert.equal(code(() => preflight(o, act(o, { action: "RegisterChildPO", po: po2 }))), "parent");
});

test("rejects an over-cap transfer, an overdraft and a child payment above its parent", () => {
  const w = walk();
  w.step({ action: "RegisterChildPO", po: po1 });
  w.step({ action: "RegisterChildPO", po: po2 });
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  assert.equal(code(() => preflight(w.get(), act(w.get(), { action: "TransferForPO", poId: po1.id, amountCents: "4000001" }))), "cap");
  assert.equal(code(() => preflight(w.get(), act(w.get(), { action: "TransferForPO", poId: po2.id, amountCents: "1" }))), "balance");
  w.step({ action: "TransferForPO", poId: po1.id, amountCents: "100000" });
  // Tier-2 holds more senior than the parent PO funded, for example from another source.
  const rich = { ...w.get(), balances: [{ holder: r.tier1, cents: "8600000" as const }, { holder: r.tier2, cents: "400000" as const }] };
  assert.equal(code(() => preflight(rich, act(rich, { action: "TransferForPO", poId: po2.id, amountCents: "200000" }))), "parent");
});

test("rejects early settlement, repeat settlement and a late manual acceptance", () => {
  const w = walk();
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  const accept = (until: bigint) => act(w.get(), { action: "AcceptOrder", inspectionDocCommitment: doc, requestedDeductionCents: "0" }, T0 + 1n, until);
  const acceptBy = BigInt(w.get().acceptBy ?? "0");
  assert.equal(code(() => preflight(w.get(), accept(acceptBy + 1n))), "deadline");
  w.step({ action: "AcceptAfterDeadline" }, acceptBy, acceptBy + 1_000n);
  const maturity = BigInt(w.get().maturityAt ?? "0");
  assert.equal(code(() => preflight(w.get(), act(w.get(), { action: "SettleOrder" }, maturity - 1n, maturity + 1n))), "deadline");
  w.step({ action: "SettleOrder" }, maturity, maturity + 1_000n);
  assert.equal(code(() => preflight(w.get(), act(w.get(), { action: "SettleOrder" }, maturity, maturity + 1_000n))), "wrong_status");
});

test("the deduction is capped at the reserve", () => {
  const w = walk();
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  const result = preflight(w.get(), act(w.get(), { action: "AcceptOrder", inspectionDocCommitment: doc, requestedDeductionCents: "99999999" }));
  assert.equal(result.next.appliedDeductionCents, "1000000");
  assert.equal(result.next.reserveCents, "0");
});

test("financing needs a holder with a balance and moves the whole claim", () => {
  const w = walk();
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  assert.equal(code(() => preflight(w.get(), act(w.get(), { action: "FinanceSlice", supplier: r.tier3, quoteCents: "1" }))), "balance");
  assert.equal(code(() => preflight(w.get(), act(w.get(), { action: "FinanceSlice", supplier: r.buyer, quoteCents: "1" }))), "supplier");
  const result = preflight(w.get(), act(w.get(), { action: "FinanceSlice", supplier: r.tier1, quoteCents: "1" }));
  assert.deepEqual(result.next.balances, [{ holder: r.financier, cents: "9000000" }]);
  assert.deepEqual(result.mint, { senior: 0n, reserve: 0n });
});

test("a 270-day term cannot be created by the fixture order shape", () => {
  assert.equal(scenario.maxTermMs, "15552000000");
  assert.ok(BigInt(scenario.businessTermMs) <= BigInt(scenario.maxTermMs));
});

test("settlement outputs total $95,000 for the accepted scenario", () => {
  const w = walk();
  w.step({ action: "RegisterChildPO", po: po1 });
  w.step({ action: "RecordShipment", shipmentDocCommitment: doc });
  w.step({ action: "AcceptOrder", inspectionDocCommitment: doc, requestedDeductionCents: "500000" });
  const total = settlementOutputs(w.get()).reduce((s, p) => s + BigInt(p.cents), 0n);
  assert.equal(total, 9_500_000n);
});

void (null as unknown as BuildAction);

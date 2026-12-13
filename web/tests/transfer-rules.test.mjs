import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  fixtureOrder,
  applyTransfer,
  parseUsdToCents,
  formatUsd,
  nextStateRef,
} from "../lib/transfer-rules.ts";

const scenario = JSON.parse(readFileSync("interfaces/scenario.json", "utf8"));

function fresh() {
  return fixtureOrder(scenario);
}

function bal(order, role) {
  return order.balances.find((b) => b.holder === order.roles[role])?.cents;
}

function pay(order, n, amountCents, overrides = {}) {
  return applyTransfer(order, {
    poId: `${order.orderId}/${n}`,
    amountCents,
    expectedStateRef: order.stateRef,
    ...overrides,
  });
}

test("fixtureOrder builds the shipped order", () => {
  const o = fresh();
  assert.equal(o.status, "Shipped");
  assert.equal(o.stateRef, `${"a".repeat(64)}#0`);
  assert.equal(o.orderId, `${"b".repeat(56)}.${"c".repeat(64)}`);
  assert.equal(o.roles.buyer, "01".repeat(28));
  assert.equal(o.roles.inspector, "07".repeat(28));
  assert.equal(bal(o, "tier1"), "9000000");
  assert.equal(o.reserveCents, "1000000");
  assert.equal(o.childPos.length, 2);
  const [p1, p2] = o.childPos;
  assert.equal(p1.id, `${o.orderId}/1`);
  assert.equal(p1.payer, o.roles.tier1);
  assert.equal(p1.payee, o.roles.tier2);
  assert.equal(p1.capCents, "4000000");
  assert.equal(p1.parentPoId, o.orderId);
  assert.equal(p1.fundedCents, "0");
  assert.equal(p2.id, `${o.orderId}/2`);
  assert.equal(p2.payer, o.roles.tier2);
  assert.equal(p2.payee, o.roles.tier3);
  assert.equal(p2.capCents, "800000");
  assert.equal(p2.parentPoId, `${o.orderId}/1`);
  assert.equal(p2.fundedCents, "0");
  assert.equal(o.rewardApplied, false);
});

test("full PO 1 payment applies the reserve reward", () => {
  const o = fresh();
  const r = pay(o, 1, "4000000");
  assert.equal(r.ok, true);
  assert.equal(bal(r.order, "tier1"), "5100000");
  assert.equal(bal(r.order, "tier2"), "4000000");
  assert.equal(r.order.reserveCents, "900000");
  assert.equal(r.order.rewardApplied, true);
  assert.equal(r.order.childPos[0].fundedCents, "4000000");
  assert.notEqual(r.order.stateRef, o.stateRef);
  assert.match(r.order.stateRef, /^[0-9a-f]{64}#\d+$/);
  assert.equal(o.childPos[0].fundedCents, "0", "input not mutated");
});

test("PO 2 respects its cap and funds tier 3", () => {
  const o1 = pay(fresh(), 1, "4000000").order;
  const over = pay(o1, 2, "900000");
  assert.deepEqual(over, { ok: false, reason: "over-cap" });
  const r = pay(o1, 2, "800000");
  assert.equal(r.ok, true);
  assert.equal(bal(r.order, "tier2"), "3200000");
  assert.equal(bal(r.order, "tier3"), "800000");
});

test("rejections", () => {
  const o = fresh();
  assert.deepEqual(pay(o, 1, "4000001"), { ok: false, reason: "over-cap" });
  assert.deepEqual(pay(o, 2, "100000"), { ok: false, reason: "over-balance" });
  assert.deepEqual(pay(o, 1, "0"), { ok: false, reason: "not-positive" });
  assert.deepEqual(pay(o, 1, "1000", { expectedStateRef: `${"d".repeat(64)}#0` }), {
    ok: false,
    reason: "stale",
  });
  assert.deepEqual(pay({ ...o, status: "Paid" }, 1, "1000"), {
    ok: false,
    reason: "wrong-status",
  });
  assert.deepEqual(pay(o, 1, "1000", { poId: `${o.orderId}/9` }), {
    ok: false,
    reason: "unknown-po",
  });
});

test("PO 2 over parent funding when tier 2 holds more than parent funded", () => {
  const o = fresh();
  const r1 = pay(o, 1, "300000").order;
  // give tier 2 extra senior balance beyond what PO 1 funded
  const rich = {
    ...r1,
    balances: r1.balances.map((b) =>
      b.holder === r1.roles.tier2 ? { ...b, cents: "800000" } : b,
    ),
  };
  assert.deepEqual(pay(rich, 2, "400000"), { ok: false, reason: "over-parent-funding" });
});

test("parseUsdToCents", () => {
  assert.equal(parseUsdToCents("40000"), "4000000");
  assert.equal(parseUsdToCents("40,000"), "4000000");
  assert.equal(parseUsdToCents("8000.5"), "800050");
  assert.equal(parseUsdToCents("40000.50"), "4000050");
  assert.equal(parseUsdToCents("1.234"), null);
  assert.equal(parseUsdToCents("abc"), null);
  assert.equal(parseUsdToCents(""), null);
  assert.equal(parseUsdToCents("-5"), null);
});

test("formatUsd", () => {
  assert.equal(formatUsd("788000"), "$7,880.00");
  assert.equal(formatUsd("4000000"), "$40,000.00");
  assert.equal(formatUsd("5"), "$0.05");
});

test("nextStateRef increments index and changes hash", () => {
  const ref = `${"a".repeat(64)}#0`;
  const n = nextStateRef(ref);
  assert.match(n, /^[0-9a-f]{64}#1$/);
  assert.notEqual(n.split("#")[0], "a".repeat(64));
});

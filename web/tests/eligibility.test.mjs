import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixtureOrder, applyTransfer } from "../lib/transfer-rules.ts";
import { checkEligibility, financeQuote } from "../lib/eligibility.ts";

const scenario = JSON.parse(readFileSync("interfaces/scenario.json", "utf8"));

function tier3Holds800k() {
  const o = fixtureOrder(scenario);
  const r1 = applyTransfer(o, {
    poId: `${o.orderId}/1`,
    amountCents: "4000000",
    expectedStateRef: o.stateRef,
  });
  assert.equal(r1.ok, true);
  const r2 = applyTransfer(r1.order, {
    poId: `${o.orderId}/2`,
    amountCents: "800000",
    expectedStateRef: r1.order.stateRef,
  });
  assert.equal(r2.ok, true);
  return r2.order;
}

test("tier3 holding 800000 at rating A is eligible", () => {
  const o = tier3Holds800k();
  assert.deepEqual(checkEligibility(o, o.roles.tier3, scenario.financeMinimumCents, 2), {
    eligible: true,
    reasons: [],
  });
});

test("rating BBB is rejected", () => {
  const o = tier3Holds800k();
  assert.deepEqual(checkEligibility(o, o.roles.tier3, "500000", 1), {
    eligible: false,
    reasons: ["Buyer rating below A"],
  });
});

test("slice below minimum is rejected", () => {
  const o = tier3Holds800k();
  const small = {
    ...o,
    balances: o.balances.map((b) => (b.holder === o.roles.tier3 ? { ...b, cents: "400000" } : b)),
  };
  assert.deepEqual(checkEligibility(small, o.roles.tier3, "500000", 2), {
    eligible: false,
    reasons: ["Slice below $5,000.00"],
  });
});

test("holder without a balance entry counts as zero", () => {
  const o = tier3Holds800k();
  const r = checkEligibility(o, "ff".repeat(28), "500000", 2);
  assert.deepEqual(r.reasons, ["Slice below $5,000.00"]);
});

test("non-Shipped/Accepted status is rejected; Accepted is fine", () => {
  const o = tier3Holds800k();
  assert.deepEqual(checkEligibility({ ...o, status: "Paid" }, o.roles.tier3, "500000", 2), {
    eligible: false,
    reasons: ["Order is not Shipped or Accepted"],
  });
  assert.equal(checkEligibility({ ...o, status: "Accepted" }, o.roles.tier3, "500000", 2).eligible, true);
});

test("reasons accumulate", () => {
  const o = tier3Holds800k();
  const r = checkEligibility({ ...o, status: "Paid" }, "ff".repeat(28), "500000", 1);
  assert.deepEqual(r.reasons, [
    "Buyer rating below A",
    "Slice below $5,000.00",
    "Order is not Shipped or Accepted",
  ]);
  assert.equal(r.eligible, false);
});

test("financeQuote", () => {
  assert.deepEqual(financeQuote(scenario), { slice: "800000", quote: "788000", discount: "12000" });
});

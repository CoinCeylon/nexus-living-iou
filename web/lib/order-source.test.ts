import test from "node:test";
import assert from "node:assert/strict";
import scenario from "../../interfaces/scenario.json" with { type: "json" };
import { claimHolders, fixtureOrder, fixtureOrderId, fixtureOrderSource, parseStage, poPayments, settlementFor } from "./order-source.ts";
import { usd } from "./format.ts";
import { afterLookup, isStale } from "./tx-status.ts";

test("formats cents", () => {
  assert.equal(usd("788000"), "$7,880.00");
  assert.equal(usd("10000000"), "$100,000.00");
  assert.equal(usd("5"), "$0.05");
});

test("fixture shows $7,880 paid early and $8,000 later to the financier", () => {
  assert.equal(scenario.financingQuoteCents, "788000");
  assert.equal(settlementFor(fixtureOrder("Shipped"), "financier"), 800_000n);
  assert.equal(settlementFor(fixtureOrder("Paid"), "financier"), 800_000n);
});

test("settlement totals match the scenario", () => {
  const order = fixtureOrder("Accepted");
  assert.equal(settlementFor(order, "tier1"), BigInt(scenario.settlementCents.tier1));
  assert.equal(settlementFor(order, "tier2"), BigInt(scenario.settlementCents.tier2));
  const total = (["tier1", "tier2", "tier3", "financier"] as const).reduce((sum, role) => sum + settlementFor(order, role), 0n);
  assert.equal(total, BigInt(scenario.settlementCents.total));
});

test("senior claims, reserve and deduction add up to face value once shipped", () => {
  for (const status of ["Shipped", "Accepted"] as const) {
  const order = fixtureOrder(status);
  const senior = order.balances.reduce((sum, b) => sum + BigInt(b.cents), 0n);
  assert.equal(senior + BigInt(order.reserveCents) + BigInt(order.appliedDeductionCents), BigInt(order.faceCents));
  }
});

test("claim holders use aliases and include the reserve", () => {
  const rows = claimHolders(fixtureOrder("Shipped"));
  assert.ok(rows.some((row) => row.label === "Financier" && row.cents === "800000"));
});

test("linked PO payments follow the story", () => {
  const [first, second] = poPayments(fixtureOrder("Shipped"));
  assert.deepEqual([first.from, first.to, first.funded], ["Nimal’s factory", "Kamala", "4000000"]);
  assert.deepEqual([second.from, second.to, second.funded], ["Kamala", "Tier-3 supplier", "800000"]);
});

test("the ordered stage has no claims", () => {
  assert.equal(fixtureOrder("Ordered").balances.length, 0);
});

test("unknown stage falls back to Shipped", () => {
  assert.equal(parseStage("nope"), "Shipped");
  assert.equal(parseStage("Paid"), "Paid");
});

test("the fixture source rejects an unknown order", async () => {
  await assert.rejects(fixtureOrderSource.getOrder("a.b"), /Unknown/);
  assert.equal((await fixtureOrderSource.getOrder(fixtureOrderId)).orderId, fixtureOrderId);
});

test("a submitted transaction stays pending until the indexer confirms it", () => {
  const submitted = { phase: "submitted", hash: "ab" } as const;
  assert.deepEqual(afterLookup(submitted, { status: "not_indexed" }), submitted);
  assert.deepEqual(afterLookup(submitted, { status: "error", message: "x" }), submitted);
  assert.equal(afterLookup(submitted, { status: "confirmed", blockHeight: 9 }).phase, "confirmed");
});

test("a moved order output makes a built transaction stale", () => {
  assert.equal(isStale("a#0", "a#0"), false);
  assert.equal(isStale("a#0", "b#0"), true);
});

import test from "node:test";
import assert from "node:assert/strict";
import { challengeExpiry, financingChecks, newChallenge, proofState } from "./eligibility.ts";
import { fixtureOrder } from "./order-source.ts";

test("the scenario claim passes all four checks", () => {
  assert.ok(financingChecks(fixtureOrder("Shipped"), 800_000n).every((c) => c.ok));
});

test("a claim of $4,999.99 fails and exactly $5,000 passes", () => {
  assert.equal(financingChecks(fixtureOrder("Shipped"), 499_999n)[0].ok, false);
  assert.equal(financingChecks(fixtureOrder("Shipped"), 500_000n)[0].ok, true);
});

test("a BBB rating, an Ordered order and a Paid order fail", () => {
  assert.equal(financingChecks(fixtureOrder("Shipped"), 800_000n, 1)[1].ok, false);
  assert.equal(financingChecks(fixtureOrder("Ordered"), 800_000n)[2].ok, false);
  assert.equal(financingChecks(fixtureOrder("Paid"), 800_000n)[3].ok, false);
});

test("a challenge ends after five minutes or at maturity", () => {
  assert.equal(challengeExpiry(1_000n, 10_000_000n), 301_000n);
  assert.equal(challengeExpiry(1_000n, 5_000n), 5_000n);
});

test("challenges are 32 random bytes", () => {
  assert.match(newChallenge(), /^[0-9a-f]{64}$/);
  assert.notEqual(newChallenge(), newChallenge());
});

test("maps Midnight errors to states", () => {
  assert.equal(proofState(null), "eligible");
  assert.equal(proofState("Amount is below the minimum"), "below_minimum");
  assert.equal(proofState("Snapshot is not registered or was revoked"), "not_registered");
  assert.equal(proofState("Challenge is reserved to another transaction"), "challenge_taken");
  assert.equal(proofState("boom"), "unknown");
});

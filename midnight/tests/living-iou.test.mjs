import test from "node:test";
import assert from "node:assert/strict";
import * as rt from "@midnight-ntwrk/compact-runtime";
import { Contract } from "../managed/contract/index.js";
import { attestorKeyOf } from "./attestor.mjs";
import * as v from "./vectors.mjs";

const secret = new Uint8Array(32).fill(7);
const address = rt.sampleContractAddress();

// Witnesses read their data from the private state of the caller.
const witnesses = {
  attestorSecret: ({ privateState }) => [privateState, privateState.attestorSecret ?? new Uint8Array(32)],
  financingSnapshot: ({ privateState }) => [privateState, privateState.financing],
  reachSnapshot: ({ privateState }) => [privateState, privateState.reach],
};

async function deploy() {
  const contract = new Contract(witnesses);
  const init = await contract.initialState(
    rt.createConstructorContext({}, "0".repeat(64)),
    attestorKeyOf(secret),
  );
  let state = init.currentContractState;
  // Run one circuit as a caller holding `priv`. Returns the result and keeps the new state.
  const call = async (name, priv, time, ...args) => {
    const context = rt.createCircuitContext({
      circuitId: name,
      contractAddress: address,
      coinPublicKeyOrZswapState: "0".repeat(64),
      contractState: state,
      privateState: priv,
      time,
    });
    const out = await contract.impureCircuits[name](context, ...args);
    state = out.context.callContext.currentQueryContext.state;
    return out.result;
  };
  return { contract, call, attest: { attestorSecret: secret } };
}

const commitment = (contract) => contract.circuits.financingCommitment;

async function financingWorld(snapshot = v.financing) {
  const w = await deploy();
  const c = await w.contract.circuits.financingCommitment(
    rt.createCircuitContext({
      circuitId: "financingCommitment", contractAddress: address,
      coinPublicKeyOrZswapState: "0".repeat(64),
      contractState: (await w.contract.initialState(rt.createConstructorContext({}, "0".repeat(64)), attestorKeyOf(secret))).currentContractState,
      privateState: {},
    }),
    snapshot,
  );
  return { ...w, commitment: c.result };
}

const NOW = 1_800_000_000; // seconds
const EXPIRY_S = BigInt(NOW + 300);
const EXPIRY_MS = EXPIRY_S * 1000n;
const prove = (w, priv, time = NOW, c = w.commitment, min = v.minimumCents, expMs = EXPIRY_MS, expS = EXPIRY_S) =>
  w.call("proveFinancing", priv, time, c, v.challenge, expMs, expS, min);

test("attestor registers a snapshot and a passing financing proof returns true", async () => {
  const w = await financingWorld();
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  assert.equal(await prove(w, { financing: v.financing }), true);
});

test("only the attestor may register a snapshot", async () => {
  const w = await financingWorld();
  await assert.rejects(w.call("registerFinancingSnapshot", { attestorSecret: new Uint8Array(32).fill(9) }, NOW, w.commitment), /attestor/i);
});

test("an unregistered snapshot is rejected", async () => {
  const w = await financingWorld();
  await assert.rejects(prove(w, { financing: v.financing }), /registered/i);
});

test("amount below the $5,000 minimum is rejected", async () => {
  const small = { ...v.financing, amountCents: 499_999n };
  const w = await financingWorld(small);
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: small }), /below the minimum/i);
});

test("exactly $5,000 passes", async () => {
  const edge = { ...v.financing, amountCents: 500_000n };
  const w = await financingWorld(edge);
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  assert.equal(await prove(w, { financing: edge }), true);
});

test("a buyer rated BBB is rejected, A passes", async () => {
  const bbb = { ...v.financing, rating: 1n };
  const w = await financingWorld(bbb);
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: bbb }), /rating/i);
});

test("an order that is not Shipped or Accepted is rejected", async () => {
  for (const status of [0n, 3n]) {
    const bad = { ...v.financing, status };
    const w = await financingWorld(bad);
    await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
    await assert.rejects(prove(w, { financing: bad }), /Shipped or Accepted/);
  }
});

test("a proof pointing to a spent order output fails once the attestor revokes it", async () => {
  const w = await financingWorld();
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await w.call("revokeFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: v.financing }), /revoked/i);
});

test("a changed opening does not match the commitment", async () => {
  const w = await financingWorld();
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: { ...v.financing, stateIndex: 1n } }), /commitment/i);
});

test("an expired challenge is rejected", async () => {
  const w = await financingWorld();
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: v.financing }, NOW + 301), /expired/i);
});

test("a challenge that outlives maturity is rejected", async () => {
  const early = { ...v.financing, maturityMs: EXPIRY_MS - 1n };
  const w = await financingWorld(early);
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: early }), /maturity/i);
});

test("expiry in seconds must match expiry in milliseconds", async () => {
  const w = await financingWorld();
  await w.call("registerFinancingSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(prove(w, { financing: v.financing }, NOW, w.commitment, v.minimumCents, EXPIRY_MS + 1n), /units/i);
});

test("a challenge reserves to one transaction hash and allows an idempotent retry", async () => {
  const w = await deploy();
  await w.call("reserveChallenge", {}, NOW, v.challenge, v.txHashA);
  await w.call("reserveChallenge", {}, NOW, v.challenge, v.txHashA);
  await assert.rejects(w.call("reserveChallenge", {}, NOW, v.challenge, v.txHashB), /another transaction/i);
});

async function reachWorld(snapshot = v.reach) {
  const w = await deploy();
  const init = await w.contract.initialState(rt.createConstructorContext({}, "0".repeat(64)), attestorKeyOf(secret));
  const c = await w.contract.circuits.reachCommitment(
    rt.createCircuitContext({
      circuitId: "reachCommitment", contractAddress: address,
      coinPublicKeyOrZswapState: "0".repeat(64), contractState: init.currentContractState, privateState: {},
    }),
    snapshot,
  );
  return { ...w, commitment: c.result };
}

test("reach counts two suppliers and $40,000 without double-counting the $8,000", async () => {
  const w = await reachWorld();
  await w.call("registerReachSnapshot", w.attest, NOW, w.commitment);
  const result = await w.call("proveReach", { reach: v.reach }, NOW, w.commitment);
  assert.equal(result.distinctSupplierCount, BigInt(v.expectedReach.distinctSupplierCount));
  assert.equal(result.uniquePassedCents, BigInt(v.expectedReach.uniquePassedCents));
});

test("reach rejects the same supplier twice", async () => {
  const dup = { ...v.reach, row2: { ...v.reach.row2, payee: v.reach.row1.payee } };
  const w = await reachWorld(dup);
  await w.call("registerReachSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(w.call("proveReach", { reach: dup }, NOW, w.commitment), /distinct/i);
});

test("reach rejects an unfunded second PO", async () => {
  const unfunded = { ...v.reach, row2: { ...v.reach.row2, fundedCents: 0n } };
  const w = await reachWorld(unfunded);
  await w.call("registerReachSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(w.call("proveReach", { reach: unfunded }, NOW, w.commitment), /funded/i);
});

test("reach rejects a revoked snapshot", async () => {
  const w = await reachWorld();
  await w.call("registerReachSnapshot", w.attest, NOW, w.commitment);
  await w.call("revokeReachSnapshot", w.attest, NOW, w.commitment);
  await assert.rejects(w.call("proveReach", { reach: v.reach }, NOW, w.commitment), /revoked/i);
});

test("financing and reach commitments use separate domains", async () => {
  const f = await financingWorld();
  const r = await reachWorld();
  assert.notDeepEqual(f.commitment, r.commitment);
});

test("commitments match the committed golden vectors", async () => {
  const { readFileSync } = await import("node:fs");
  const golden = JSON.parse(readFileSync(new URL("../vectors/golden.json", import.meta.url), "utf8"));
  const f = await financingWorld();
  const r = await reachWorld();
  assert.equal(Buffer.from(f.commitment).toString("hex"), golden.financing.commitment);
  assert.equal(Buffer.from(r.commitment).toString("hex"), golden.reach.commitment);
});

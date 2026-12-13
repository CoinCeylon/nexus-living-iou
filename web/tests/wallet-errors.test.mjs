import test from "node:test";
import assert from "node:assert/strict";
import { classifyWalletError } from "../lib/wallet-errors.ts";

test("CIP-30 decline code 2 is cancelled", () => {
  assert.equal(classifyWalletError({ code: 2 }), "cancelled");
});
test("user declined / rejected / canceled wording is cancelled", () => {
  assert.equal(classifyWalletError({ info: "user declined" }), "cancelled");
  assert.equal(classifyWalletError(new Error("User rejected")), "cancelled");
  assert.equal(classifyWalletError("canceled"), "cancelled");
  assert.equal(classifyWalletError(new Error("Request cancelled by user")), "cancelled");
});
test("ledger or node failures are rejected", () => {
  assert.equal(classifyWalletError(new Error("ValueNotConservedUTxO")), "rejected");
  assert.equal(classifyWalletError(undefined), "rejected");
  assert.equal(classifyWalletError({ code: 1, info: "invalid request" }), "rejected");
});

test("submit-phase errors are never cancelled", () => {
  assert.equal(classifyWalletError({ code: 2 }, "submit"), "rejected");
  assert.equal(classifyWalletError({ code: 1 }, "submit"), "rejected");
  assert.equal(classifyWalletError(new Error("Transaction rejected by node"), "submit"), "rejected");
  assert.equal(classifyWalletError({ info: "user declined" }, "submit"), "rejected");
});
test("sign phase still treats code 2 as cancelled", () => {
  assert.equal(classifyWalletError({ code: 2 }, "sign"), "cancelled");
});

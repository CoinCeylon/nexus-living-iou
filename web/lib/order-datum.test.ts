import test from "node:test";
import assert from "node:assert/strict";
import { scriptAddress, serializeAddressObj } from "@meshsdk/core";
import { decodeOrderDatum, encodeOrderDatum, type OrderDatumView } from "./order-datum.ts";
import { demeterPreprod } from "./demeter.ts";
import { createChainOrderSource, OrderReadError } from "./chain-order-source.ts";
import { encodeCreateOrder } from "./create-order.ts";
import { fixtureOrder, fixtureOrderId, fixtureRoles } from "./order-source.ts";

const orderName = fixtureOrderId.split(".")[1];
const senior = "5e".repeat(28);
const reserve = "4e".repeat(28);

function view(status: "Ordered" | "Shipped" | "Accepted" | "Paid"): OrderDatumView {
  const { orderId: _o, stateRef: _s, ...rest } = { ...fixtureOrder(status), orderId: fixtureOrderId, stateRef: "x#0" as const };
  return { ...rest, seniorPolicy: senior, reservePolicy: reserve };
}

test("a datum round-trips at every stage", () => {
  for (const status of ["Ordered", "Shipped", "Accepted", "Paid"] as const) {
    const input = view(status);
    const decoded = decodeOrderDatum(encodeOrderDatum(input, orderName), fixtureOrderId);
    assert.deepEqual(decoded, input, status);
  }
});

test("decodes the datum the CreateOrder encoder writes", () => {
  const { inlineDatum } = encodeCreateOrder(
    { seed: `${"a1".repeat(32)}#0`, roles: fixtureRoles, faceCents: "10000000", termMs: "7776000000" },
    { senior, reserve },
  );
  const datum = decodeOrderDatum(inlineDatum);
  assert.equal(datum.status, "Ordered");
  assert.equal(datum.faceCents, "10000000");
  assert.deepEqual(datum.roles, fixtureRoles);
  assert.equal(datum.seniorPolicy, senior);
});

test("rejects a datum of the wrong shape", () => {
  assert.throws(() => decodeOrderDatum("d87980"), /Invalid order datum/);
});

test("rejects a child PO from another order", () => {
  const cbor = encodeOrderDatum(view("Shipped"), "ff".repeat(32));
  assert.throws(() => decodeOrderDatum(cbor, fixtureOrderId), /another order/);
});

// A fake Demeter API that serves one order output.
function provider(
  datum: string | null,
  address = serializeAddressObj(scriptAddress(fixtureOrderId.split(".")[0]), 0),
) {
  const unit = fixtureOrderId.replace(".", "");
  return async (url: string) => {
    const path = url.replace(demeterPreprod, "");
    const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (path === `/assets/${unit}/addresses`) return reply([{ address, quantity: "1" }]);
    if (path === `/addresses/${address}/utxos/${unit}`) {
      return reply([{ tx_hash: "b2".repeat(32), output_index: 1, inline_datum: datum, amount: [{ unit, quantity: "1" }] }]);
    }
    return new Response("{}", { status: 404 });
  };
}

test("reads the live order and its state reference", async () => {
  const cbor = encodeOrderDatum(view("Shipped"), orderName);
  const source = createChainOrderSource({ apiKey: "test", expected: { senior, reserve }, fetchImpl: provider(cbor) });
  const order = await source.getOrder(fixtureOrderId);
  assert.equal(order.stateRef, `${"b2".repeat(32)}#1`);
  assert.equal(order.status, "Shipped");
  assert.equal(order.balances.length, 3);
});

test("refuses an order that names other claim policies", async () => {
  const cbor = encodeOrderDatum(view("Shipped"), orderName);
  const source = createChainOrderSource({ apiKey: "test", expected: { senior: "00".repeat(28), reserve }, fetchImpl: provider(cbor) });
  await assert.rejects(source.getOrder(fixtureOrderId), (e: unknown) => e instanceof OrderReadError && e.code === "untrusted");
});

test("reports a missing order and a bad id", async () => {
  const source = createChainOrderSource({ apiKey: "test", expected: { senior, reserve }, fetchImpl: async () => new Response("{}", { status: 404 }) });
  await assert.rejects(source.getOrder(fixtureOrderId), (e: unknown) => e instanceof OrderReadError && e.code === "not_found");
  await assert.rejects(source.getOrder("nope.nope"), (e: unknown) => e instanceof OrderReadError && e.code === "invalid_id");
});

test("refuses an output with no inline datum", async () => {
  const source = createChainOrderSource({ apiKey: "test", expected: { senior, reserve }, fetchImpl: provider(null) });
  await assert.rejects(source.getOrder(fixtureOrderId), /inline datum/);
});

test("refuses an NFT held at a different script", async () => {
  const cbor = encodeOrderDatum(view("Shipped"), orderName);
  const address = serializeAddressObj(scriptAddress("ff".repeat(28)), 0);
  const source = createChainOrderSource({ apiKey: "test", expected: { senior, reserve }, fetchImpl: provider(cbor, address) });
  await assert.rejects(source.getOrder(fixtureOrderId), /outside its Preprod order script/);
});

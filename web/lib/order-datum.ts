import { deserializeDatum, mConStr, mConStr0, mConStr1, serializeData } from "@meshsdk/core";
import type { Balance, ChildPo, OrderSnapshot, OrderStatus, Roles } from "../../interfaces/types";

/** The decoded order datum. Policy IDs are in the datum, so readers can check them against the deployment. */
export type OrderDatumView = Omit<OrderSnapshot, "orderId" | "stateRef"> & { seniorPolicy: string; reservePolicy: string };

type Node = { constructor?: bigint | number | string; fields?: Node[]; list?: Node[]; bytes?: string; int?: bigint | number | string };

const statuses: OrderStatus[] = ["Ordered", "Shipped", "Accepted", "Paid"];
const fail = (what: string): never => { throw new Error(`Invalid order datum: ${what}`); };

const constr = (node: Node | undefined, what: string) => {
  if (!node || node.constructor === undefined || !node.fields) return fail(what);
  return { tag: Number(node.constructor), fields: node.fields };
};
const int = (node: Node | undefined, what: string) => {
  if (!node || node.int === undefined) return fail(what);
  return BigInt(node.int).toString() as `${bigint}`;
};
const bytes = (node: Node | undefined, what: string) => {
  if (!node || typeof node.bytes !== "string") return fail(what);
  return node.bytes as string;
};
const list = (node: Node | undefined, what: string) => {
  if (!node || !node.list) return fail(what);
  return node.list;
};
function option<T>(node: Node | undefined, what: string, read: (inner: Node) => T): T | null {
  const { tag, fields } = constr(node, what);
  if (tag === 1 && fields.length === 0) return null;
  if (tag === 0 && fields.length === 1) return read(fields[0]);
  return fail(what);
}

function balance(node: Node): Balance {
  const { fields } = constr(node, "balance");
  return { holder: bytes(fields[0], "balance holder"), cents: int(fields[1], "balance cents") };
}

/** On-chain PO references are `{ order_name, index }`. Index 0 is the root order. A reference to another order is rejected. */
function poRef(node: Node | undefined, orderName: string | undefined): number {
  const { fields } = constr(node, "PO reference");
  const name = bytes(fields[0], "PO order name");
  if (orderName !== undefined && name !== orderName) fail("PO belongs to another order");
  const index = Number(int(fields[1], "PO index"));
  if (![0, 1, 2].includes(index)) fail("PO index");
  return index;
}

/** Decode an inline order datum (CBOR hex). `orderId` names the PO references and checks they belong to this order. */
export function decodeOrderDatum(cbor: string, orderId?: string): OrderDatumView {
  const orderName = orderId?.split(".")[1];
  const idOf = (index: number) => (index === 0 ? orderId ?? "" : `${orderId ?? ""}/${index}`) as never;
  const root = constr(deserializeDatum(cbor) as Node, "order");
  const f = root.fields;
  if (root.tag !== 0 || f.length !== 19) fail("shape");

  const statusTag = constr(f[0], "status").tag;
  const status = statuses[statusTag] ?? fail("status");
  const r = constr(f[1], "roles").fields.map((node) => bytes(node, "role key"));
  if (r.length !== 7) fail("roles");
  const roles: Roles = { buyer: r[0], tier1: r[1], tier2: r[2], tier3: r[3], financier: r[4], carrier: r[5], inspector: r[6] };
  const time = (node: Node) => option(node, "timestamp", (inner) => int(inner, "timestamp"));
  const doc = (node: Node) => option(node, "commitment", (inner) => bytes(inner, "commitment"));
  const rewardTag = constr(f[12], "reward flag").tag;

  const childPos: ChildPo[] = list(f[13], "child POs").map((node) => {
    const c = constr(node, "child PO").fields;
    return {
      id: idOf(poRef(c[0], orderName)),
      parentPoId: idOf(poRef(c[1], orderName)),
      payer: bytes(c[2], "payer"),
      payee: bytes(c[3], "payee"),
      capCents: int(c[4], "cap"),
      documentCommitment: bytes(c[5], "PO document commitment"),
      fundedCents: int(c[6], "funded"),
    };
  });

  return {
    status, roles,
    faceCents: int(f[2], "face"),
    termMs: int(f[3], "term"),
    shippedAt: time(f[4]), acceptBy: time(f[5]), maturityAt: time(f[6]), acceptedAt: time(f[7]), settledAt: time(f[8]),
    balances: list(f[9], "balances").map(balance),
    reserveCents: int(f[10], "reserve"),
    appliedDeductionCents: int(f[11], "applied deduction"),
    rewardApplied: rewardTag === 1,
    childPos,
    shipmentDocCommitment: doc(f[14]),
    inspectionDocCommitment: doc(f[15]),
    payouts: list(f[16], "payouts").map(balance),
    seniorPolicy: bytes(f[17], "senior policy"),
    reservePolicy: bytes(f[18], "reserve policy"),
  };
}

/** Encode an order datum with the field order of `cardano/lib/living_iou/types.ak`. */
export function encodeOrderDatum(d: OrderDatumView, orderName: string) {
  const some = (value: string | bigint) => mConStr0([value]);
  const none = mConStr1([]);
  const opt = (v: string | null, wrap: (s: string) => string | bigint) => (v === null ? none : some(wrap(v)));
  const bal = (b: Balance) => mConStr0([b.holder, BigInt(b.cents)]);
  const ref = (id: string) => mConStr0([orderName, BigInt(id.includes("/") ? id.split("/")[1] : 0)]);
  const keys = [d.roles.buyer, d.roles.tier1, d.roles.tier2, d.roles.tier3, d.roles.financier, d.roles.carrier, d.roles.inspector];
  return serializeData(mConStr0([
    mConStr(statuses.indexOf(d.status), []),
    mConStr0(keys), BigInt(d.faceCents), BigInt(d.termMs),
    opt(d.shippedAt, BigInt), opt(d.acceptBy, BigInt), opt(d.maturityAt, BigInt), opt(d.acceptedAt, BigInt), opt(d.settledAt, BigInt),
    d.balances.map(bal), BigInt(d.reserveCents), BigInt(d.appliedDeductionCents),
    mConStr(d.rewardApplied ? 1 : 0, []),
    d.childPos.map((c) => mConStr0([ref(c.id), ref(c.parentPoId), c.payer, c.payee, BigInt(c.capCents), c.documentCommitment, BigInt(c.fundedCents)])),
    opt(d.shipmentDocCommitment, (s) => s), opt(d.inspectionDocCommitment, (s) => s),
    d.payouts.map(bal), d.seniorPolicy, d.reservePolicy,
  ]));
}

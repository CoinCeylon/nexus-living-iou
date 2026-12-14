import scenario from "../../interfaces/scenario.json" with { type: "json" };
import type { Balance, ChildPo, OrderId, OrderSnapshot, OrderStatus, Roles } from "../../interfaces/types";

/** The app reads orders only through this interface, so the fixture can be swapped for chain reads. */
export interface OrderSource {
  readonly kind: "fixture" | "chain";
  getOrder(orderId: OrderId): Promise<OrderSnapshot>;
}

export const stages = ["Ordered", "Shipped", "Accepted", "Paid"] as const satisfies readonly OrderStatus[];
export type Role = "buyer" | "tier1" | "tier2" | "tier3" | "financier";

/** Fixture aliases, so every view tells the same story. */
export const alias: Record<Role, string> = {
  buyer: "BigBrand",
  tier1: "Nimal’s factory",
  tier2: "Kamala",
  tier3: "Tier-3 supplier",
  financier: "Financier",
};

const key = (byte: string) => byte.repeat(28);
export const fixtureRoles: Roles = {
  buyer: key("b1"), tier1: key("c1"), tier2: key("c2"), tier3: key("c3"),
  financier: key("f1"), carrier: key("ca"), inspector: key("1e"),
};

export const fixtureOrderId: OrderId = `${"0d".repeat(28)}.${"ab".repeat(32)}`;
const stateRef = `${"b2".repeat(32)}#0` as const;
const commitment = "d0".repeat(32);
const ref = (id: 1 | 2) => `${fixtureOrderId}/${id}` as const;

const shippedAt = 1_800_000_000_000n;
const dec = (value: bigint | string | number) => value.toString() as `${bigint}`;

function childPos(): ChildPo[] {
  return [
    { id: ref(1), parentPoId: fixtureOrderId, payer: fixtureRoles.tier1, payee: fixtureRoles.tier2,
      capCents: scenario.tier2PoCapCents as `${bigint}`, documentCommitment: commitment, fundedCents: scenario.tier2PoCapCents as `${bigint}` },
    { id: ref(2), parentPoId: ref(1), payer: fixtureRoles.tier2, payee: fixtureRoles.tier3,
      capCents: scenario.tier3PoCapCents as `${bigint}`, documentCommitment: commitment, fundedCents: scenario.tier3PoCapCents as `${bigint}` },
  ];
}

/** The scenario order at one lifecycle stage. */
export function fixtureOrder(status: OrderStatus): OrderSnapshot {
  const before = scenario.balancesBeforeSettlement;
  const term = BigInt(scenario.businessTermMs);
  const shipped = status !== "Ordered";
  const balances: Balance[] = shipped && status !== "Paid"
    ? [
        { holder: fixtureRoles.tier1, cents: before.tier1 as `${bigint}` },
        { holder: fixtureRoles.tier2, cents: before.tier2 as `${bigint}` },
        { holder: fixtureRoles.financier, cents: before.financier as `${bigint}` },
      ]
    : [];
  const accepted = status === "Accepted" || status === "Paid";
  const paid = status === "Paid";
  return {
    orderId: fixtureOrderId,
    stateRef: stateRef,
    status,
    roles: fixtureRoles,
    faceCents: scenario.faceCents as `${bigint}`,
    termMs: scenario.businessTermMs as `${bigint}`,
    shippedAt: shipped ? dec(shippedAt) : null,
    acceptBy: shipped ? dec(shippedAt + BigInt(scenario.acceptanceWindowMs)) : null,
    maturityAt: shipped ? dec(shippedAt + term) : null,
    acceptedAt: accepted ? dec(shippedAt + 5n * 86_400_000n) : null,
    settledAt: paid ? dec(shippedAt + term) : null,
    balances,
    reserveCents: shipped && !paid ? (accepted ? before.reserve : "900000" as string) as `${bigint}` : "0",
    appliedDeductionCents: accepted ? scenario.inspectionDeductionCents as `${bigint}` : "0",
    rewardApplied: shipped,
    childPos: shipped ? childPos() : [],
    shipmentDocCommitment: shipped ? commitment : null,
    inspectionDocCommitment: accepted ? commitment : null,
    payouts: paid
      ? [
          { holder: fixtureRoles.tier1, cents: scenario.settlementCents.tier1 as `${bigint}` },
          { holder: fixtureRoles.tier2, cents: scenario.settlementCents.tier2 as `${bigint}` },
          { holder: fixtureRoles.financier, cents: scenario.settlementCents.financier as `${bigint}` },
        ]
      : [],
  };
}

export const fixtureOrderSource: OrderSource = {
  kind: "fixture",
  async getOrder(orderId) {
    if (orderId !== fixtureOrderId) throw new Error("Unknown fixture order");
    return fixtureOrder("Shipped");
  },
};

export function parseStage(value: string | string[] | undefined): OrderStatus {
  const picked = Array.isArray(value) ? value[0] : value;
  return stages.find((stage) => stage === picked) ?? "Shipped";
}

export function roleOf(order: OrderSnapshot, holder: string): Role | "other" {
  const entry = (["buyer", "tier1", "tier2", "tier3", "financier"] as const).find((role) => order.roles[role] === holder);
  return entry ?? "other";
}

/** Who holds each claim, with fixture aliases. Includes the reserve while it exists. */
export function claimHolders(order: OrderSnapshot) {
  const rows = order.balances.map((b) => ({ label: alias[roleOf(order, b.holder) as Role] ?? "Other holder", cents: b.cents }));
  if (BigInt(order.reserveCents) > 0n) rows.push({ label: `Reserve (${alias.tier1})`, cents: order.reserveCents });
  return rows;
}

/** Amount a role is paid at settlement, from the order's payouts or the scenario before settlement. */
export function settlementFor(order: OrderSnapshot, role: Role): bigint {
  const holder = order.roles[role];
  if (order.status === "Paid") return BigInt(order.payouts.find((p) => p.holder === holder)?.cents ?? "0");
  const balance = BigInt(order.balances.find((b) => b.holder === holder)?.cents ?? "0");
  return role === "tier1" ? balance + BigInt(order.reserveCents) : balance;
}

/** The linked PO payments in this order, with payer and payee aliases. */
export function poPayments(order: OrderSnapshot) {
  return order.childPos.map((po) => ({
    id: po.id,
    from: alias[roleOf(order, po.payer) as Role] ?? "Other",
    to: alias[roleOf(order, po.payee) as Role] ?? "Other",
    funded: po.fundedCents,
    cap: po.capCents,
  }));
}

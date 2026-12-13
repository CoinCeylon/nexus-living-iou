import type {
  Balance,
  ChildPo,
  ChildPoId,
  DecimalString,
  OrderId,
  OrderSnapshot,
  StateRef,
} from "../../interfaces/types";

// Structural subset of interfaces/scenario.json used by the fixture.
export type Scenario = {
  faceCents: string;
  businessTermMs: string;
  tier2PoCapCents: string;
  tier3PoCapCents: string;
};

export type TransferRejection =
  | "stale"
  | "not-positive"
  | "unknown-po"
  | "wrong-status"
  | "over-balance"
  | "over-cap"
  | "over-parent-funding";

export type TransferRequest = {
  poId: ChildPoId;
  amountCents: DecimalString;
  expectedStateRef: string;
};

export type TransferResult =
  | { ok: true; order: OrderSnapshot }
  | { ok: false; reason: TransferRejection };

const dec = (n: bigint): DecimalString => n.toString() as DecimalString;

export function fixtureOrder(scenario: Scenario): OrderSnapshot {
  const orderId = `${"b".repeat(56)}.${"c".repeat(64)}` as OrderId;
  const key = (n: number) => String(n).padStart(2, "0").repeat(28);
  const roles = {
    buyer: key(1),
    tier1: key(2),
    tier2: key(3),
    tier3: key(4),
    financier: key(5),
    carrier: key(6),
    inspector: key(7),
  };
  const face = BigInt(scenario.faceCents);
  const senior = (face * 90n) / 100n;
  const po1 = `${orderId}/1` as ChildPoId;
  const po2 = `${orderId}/2` as ChildPoId;
  const childPos: ChildPo[] = [
    {
      id: po1,
      parentPoId: orderId,
      payer: roles.tier1,
      payee: roles.tier2,
      capCents: scenario.tier2PoCapCents as DecimalString,
      documentCommitment: "11".repeat(32),
      fundedCents: "0",
    },
    {
      id: po2,
      parentPoId: po1,
      payer: roles.tier2,
      payee: roles.tier3,
      capCents: scenario.tier3PoCapCents as DecimalString,
      documentCommitment: "22".repeat(32),
      fundedCents: "0",
    },
  ];
  return {
    orderId,
    stateRef: `${"a".repeat(64)}#0` as StateRef,
    status: "Shipped",
    roles,
    faceCents: scenario.faceCents as DecimalString,
    termMs: scenario.businessTermMs as DecimalString,
    shippedAt: null,
    acceptBy: null,
    maturityAt: null,
    acceptedAt: null,
    settledAt: null,
    balances: [
      { holder: roles.tier1, cents: dec(senior) },
      { holder: roles.tier2, cents: "0" },
      { holder: roles.tier3, cents: "0" },
    ],
    reserveCents: dec(face - senior),
    appliedDeductionCents: "0",
    rewardApplied: false,
    childPos,
    shipmentDocCommitment: null,
    inspectionDocCommitment: null,
    payouts: [],
  };
}

export function applyTransfer(order: OrderSnapshot, req: TransferRequest): TransferResult {
  if (req.expectedStateRef !== order.stateRef) return { ok: false, reason: "stale" };
  if (!/^\d+$/.test(req.amountCents) || BigInt(req.amountCents) <= 0n) {
    return { ok: false, reason: "not-positive" };
  }
  const amount = BigInt(req.amountCents);
  const poIndex = order.childPos.findIndex((p) => p.id === req.poId);
  if (poIndex < 0) return { ok: false, reason: "unknown-po" };
  if (order.status !== "Shipped" && order.status !== "Accepted") {
    return { ok: false, reason: "wrong-status" };
  }
  const po = order.childPos[poIndex];
  const payerBalance = BigInt(
    order.balances.find((b) => b.holder === po.payer)?.cents ?? "0",
  );
  if (amount > payerBalance) return { ok: false, reason: "over-balance" };
  const funded = BigInt(po.fundedCents);
  const newFunded = funded + amount;
  if (newFunded > BigInt(po.capCents)) return { ok: false, reason: "over-cap" };
  if (req.poId.endsWith("/2")) {
    const parent = order.childPos.find((p) => p.id === po.parentPoId);
    if (!parent || newFunded > BigInt(parent.fundedCents)) {
      return { ok: false, reason: "over-parent-funding" };
    }
  }

  const delta = new Map<string, bigint>();
  const add = (holder: string, n: bigint) => delta.set(holder, (delta.get(holder) ?? 0n) + n);
  add(po.payer, -amount);
  add(po.payee, amount);

  let reserve = BigInt(order.reserveCents);
  let rewardApplied = order.rewardApplied;
  if (
    req.poId.endsWith("/1") &&
    order.status === "Shipped" &&
    !order.rewardApplied &&
    newFunded === BigInt(po.capCents)
  ) {
    const reward = (BigInt(order.faceCents) * 1n) / 100n;
    const moved = reward < reserve ? reward : reserve;
    reserve -= moved;
    add(order.roles.tier1, moved);
    rewardApplied = true;
  }

  const balances: Balance[] = order.balances.map((b) => ({
    holder: b.holder,
    cents: dec(BigInt(b.cents) + (delta.get(b.holder) ?? 0n)),
  }));
  for (const [holder, d] of delta) {
    if (!balances.some((b) => b.holder === holder)) balances.push({ holder, cents: dec(d) });
  }

  const childPos = order.childPos.map((p, i) =>
    i === poIndex ? { ...p, fundedCents: dec(newFunded) } : p,
  );
  return {
    ok: true,
    order: {
      ...order,
      stateRef: nextStateRef(order.stateRef) as StateRef,
      balances,
      reserveCents: dec(reserve),
      rewardApplied,
      childPos,
    },
  };
}

export function parseUsdToCents(input: string): DecimalString | null {
  const m = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const dollars = BigInt(m[1].replace(/,/g, ""));
  const cents = BigInt((m[2] ?? "").padEnd(2, "0") || "0");
  return dec(dollars * 100n + cents);
}

export function formatUsd(cents: DecimalString): string {
  const n = BigInt(cents);
  const dollars = (n / 100n).toString().replace(/\B(?=(\d{3})+$)/g, ",");
  const rem = (n % 100n).toString().padStart(2, "0");
  return `$${dollars}.${rem}`;
}

export function nextStateRef(ref: string): string {
  const [hash, index] = ref.split("#");
  const rotated = hash
    .split("")
    .map((c) => ((parseInt(c, 16) + 1) % 16).toString(16))
    .join("");
  return `${rotated}#${Number(index) + 1}`;
}

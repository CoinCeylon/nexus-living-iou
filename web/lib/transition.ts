import type { Balance, BuildAction, ChildPo, OrderSnapshot, PaymentKeyHash } from "../../interfaces/types";

/** Fixed numbers from the v1 interface spec. Cents and POSIX milliseconds. */
export const DAY_MS = 86_400_000n;
export const MAX_TERM_MS = 180n * DAY_MS;
export const ACCEPTANCE_WINDOW_MS = 10n * DAY_MS;

export type UpdateAction = Exclude<BuildAction, { action: "CreateOrder" }>;

export type ActionErrorCode =
  | "stale_state" | "wrong_status" | "window" | "deadline" | "amount" | "balance" | "cap" | "parent"
  | "po" | "supplier" | "quote" | "term" | "signer";

export class ActionError extends Error {
  readonly code: ActionErrorCode;
  constructor(code: ActionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export type Preflight = {
  next: OrderSnapshot;
  /** Keys that must sign. */
  signers: PaymentKeyHash[];
  /** Change in senior and reserve claim tokens the transaction must mint (negative burns). */
  mint: { senior: bigint; reserve: bigint };
};

const big = (value: string) => BigInt(value);
const dec = (value: bigint) => value.toString() as `${bigint}`;
const need = (ok: boolean, code: ActionErrorCode, message: string) => { if (!ok) throw new ActionError(code, message); };
const req = <T>(value: T | null, what: string): T => { if (value === null) throw new ActionError("wrong_status", `${what} is not set yet`); return value; };

const balanceOf = (balances: Balance[], holder: string) => big(balances.find((b) => b.holder === holder)?.cents ?? "0");
const totalOf = (balances: Balance[]) => balances.reduce((sum, b) => sum + big(b.cents), 0n);

/** Same list rules as the validator: a zero balance removes the entry, a credit updates in place or appends. */
export function setBalance(balances: Balance[], holder: string, cents: bigint): Balance[] {
  const exists = balances.some((b) => b.holder === holder);
  const replaced = exists
    ? balances.map((b) => (b.holder === holder ? { holder, cents: dec(cents) } : b))
    : [...balances, { holder, cents: dec(cents) }];
  return replaced.filter((b) => big(b.cents) > 0n);
}
const credit = (b: Balance[], holder: string, cents: bigint) => setBalance(b, holder, balanceOf(b, holder) + cents);
const debit = (b: Balance[], holder: string, cents: bigint) => setBalance(b, holder, balanceOf(b, holder) - cents);

export const seniorUnits = (face: bigint) => (face * 90n) / 100n;
export const reserveUnits = (face: bigint) => face - seniorUnits(face);
export const rewardUnits = (face: bigint) => (face * 1n) / 100n;

const poIndex = (id: string) => (id.includes("/") ? Number(id.split("/")[1]) : 0);
const isCommitment = (value: string) => /^[0-9a-f]{64}$/.test(value);

/**
 * Check an action against the order exactly as the validator will, and return
 * the successor order. Throws ActionError with a reason the UI can show.
 */
export function preflight(order: OrderSnapshot, action: UpdateAction): Preflight {
  need(action.orderId === order.orderId && action.expectedStateRef === order.stateRef, "stale_state", "The order changed since this action was built. Reload the order and build again.");
  need(/^[0-9]+$/.test(action.from) && /^[0-9]+$/.test(action.until), "window", "The validity window must be decimal milliseconds");
  const from = big(action.from);
  const until = big(action.until);
  need(until > from, "window", "The validity window must be finite and non-empty");
  const roles = order.roles;
  const before = (deadline: bigint) => until <= deadline;
  const atOrAfter = (deadline: bigint) => from >= deadline;
  let next: OrderSnapshot = { ...order };
  let signers: string[] = [];

  switch (action.action) {
    case "RecordShipment": {
      need(order.status === "Ordered", "wrong_status", "Shipment can only be recorded on an Ordered order");
      need(isCommitment(action.shipmentDocCommitment), "po", "The document commitment must be 32 bytes of hex");
      const maturity = from + big(order.termMs);
      const acceptBy = maturity < from + ACCEPTANCE_WINDOW_MS ? maturity : from + ACCEPTANCE_WINDOW_MS;
      const face = big(order.faceCents);
      next = {
        ...order, status: "Shipped", shippedAt: dec(from), acceptBy: dec(acceptBy), maturityAt: dec(maturity),
        balances: [{ holder: roles.tier1, cents: dec(seniorUnits(face)) }], reserveCents: dec(reserveUnits(face)),
        shipmentDocCommitment: action.shipmentDocCommitment,
      };
      signers = [roles.carrier];
      break;
    }
    case "RegisterChildPO": {
      const po = action.po;
      const index = poIndex(po.id);
      const open = order.status === "Ordered" || (order.status === "Shipped" && before(big(req(order.acceptBy, "The acceptance deadline"))));
      need(open, "deadline", "Purchase orders can be registered while Ordered, or Shipped before the acceptance deadline");
      need(index === 1 || index === 2, "po", "A child PO is orderId/1 or orderId/2");
      need(po.id === `${order.orderId}/${index}`, "po", "This PO belongs to another order");
      const parentId = index === 1 ? order.orderId : `${order.orderId}/1`;
      need(po.parentPoId === parentId, "parent", "The parent must be the previous PO in the chain");
      need(index === 1 || order.childPos.some((c) => c.id === parentId), "parent", "Register the parent PO before the child");
      need(!order.childPos.some((c) => c.id === po.id), "po", "This PO is already registered");
      need(po.payer === (index === 1 ? roles.tier1 : roles.tier2) && po.payee === (index === 1 ? roles.tier2 : roles.tier3), "po", "Payer and payee must be the configured role pair");
      need(/^[1-9][0-9]*$/.test(po.capCents), "cap", "The cap must be a positive number of cents");
      need(isCommitment(po.documentCommitment), "po", "The document commitment must be 32 bytes of hex");
      next = { ...order, childPos: [...order.childPos, { ...po, fundedCents: "0" }] };
      signers = [po.payer, po.payee];
      break;
    }
    case "TransferForPO": {
      const child = order.childPos.find((c) => c.id === action.poId);
      need(!!child, "po", "No such PO on this order");
      const po = child as ChildPo;
      need(order.status === "Shipped" || order.status === "Accepted", "wrong_status", "Transfers need a Shipped or Accepted order");
      const maturity = big(req(order.maturityAt, "Maturity"));
      need(before(maturity), "deadline", "Transfers must finish before maturity");
      need(/^[1-9][0-9]*$/.test(action.amountCents), "amount", "The amount must be a positive number of cents");
      const amount = big(action.amountCents);
      need(amount <= balanceOf(order.balances, po.payer), "balance", "The payer does not hold enough senior claim");
      const funded = big(po.fundedCents) + amount;
      need(funded <= big(po.capCents), "cap", "The transfer exceeds the PO cap");
      if (poIndex(po.id) === 2) {
        const parent = order.childPos.find((c) => c.id === po.parentPoId);
        need(!!parent && funded <= big((parent as ChildPo).fundedCents), "parent", "The payment exceeds what the parent PO has funded");
      }
      const earnsReward = poIndex(po.id) === 1 && funded === big(po.capCents) && order.status === "Shipped"
        && before(big(req(order.acceptBy, "The acceptance deadline"))) && !order.rewardApplied;
      const reward = earnsReward ? rewardUnits(big(order.faceCents)) : 0n;
      let balances = credit(debit(order.balances, po.payer, amount), po.payee, amount);
      balances = credit(balances, roles.tier1, reward);
      next = {
        ...order, balances, reserveCents: dec(big(order.reserveCents) - reward), rewardApplied: order.rewardApplied || earnsReward,
        childPos: order.childPos.map((c) => (c.id === po.id ? { ...c, fundedCents: dec(funded) } : c)),
      };
      signers = [po.payer];
      break;
    }
    case "FinanceSlice": {
      need(order.status === "Shipped" || order.status === "Accepted", "wrong_status", "Financing needs a Shipped or Accepted order");
      need(before(big(req(order.maturityAt, "Maturity"))), "deadline", "Financing must finish before maturity");
      need([roles.tier1, roles.tier2, roles.tier3].includes(action.supplier), "supplier", "Only a supplier can sell a claim");
      const held = balanceOf(order.balances, action.supplier);
      need(held > 0n, "balance", "This supplier holds no claim to sell");
      need(/^[1-9][0-9]*$/.test(action.quoteCents), "quote", "The quote must be a positive number of cents");
      next = { ...order, balances: credit(debit(order.balances, action.supplier, held), roles.financier, held) };
      signers = [action.supplier, roles.financier];
      break;
    }
    case "AcceptOrder": {
      need(order.status === "Shipped", "wrong_status", "Only a Shipped order can be accepted");
      need(before(big(req(order.acceptBy, "The acceptance deadline"))), "deadline", "Manual acceptance must finish before the acceptance deadline");
      need(/^[0-9]+$/.test(action.requestedDeductionCents), "amount", "The deduction must be a non-negative number of cents");
      need(isCommitment(action.inspectionDocCommitment), "po", "The document commitment must be 32 bytes of hex");
      const requested = big(action.requestedDeductionCents);
      const reserve = big(order.reserveCents);
      const deducted = requested < reserve ? requested : reserve;
      next = {
        ...order, status: "Accepted", acceptedAt: dec(from), reserveCents: dec(reserve - deducted),
        appliedDeductionCents: dec(big(order.appliedDeductionCents) + deducted), inspectionDocCommitment: action.inspectionDocCommitment,
      };
      signers = [roles.buyer, roles.inspector];
      break;
    }
    case "AcceptAfterDeadline": {
      need(order.status === "Shipped", "wrong_status", "Only a Shipped order can be accepted");
      need(atOrAfter(big(req(order.acceptBy, "The acceptance deadline"))), "deadline", "Automatic acceptance starts at the acceptance deadline");
      next = { ...order, status: "Accepted", acceptedAt: dec(from) };
      signers = [];
      break;
    }
    case "SettleOrder": {
      need(order.status === "Accepted", "wrong_status", "Only an Accepted order can be settled");
      need(atOrAfter(big(req(order.maturityAt, "Maturity"))), "deadline", "Settlement starts at maturity");
      const payouts = credit(order.balances, roles.tier1, big(order.reserveCents));
      next = { ...order, status: "Paid", settledAt: dec(from), balances: [], reserveCents: "0", payouts };
      signers = [roles.buyer];
      break;
    }
  }
  const mint = { senior: totalOf(next.balances) - totalOf(order.balances), reserve: big(next.reserveCents) - big(order.reserveCents) };
  if (next.status === "Shipped" || next.status === "Accepted") {
    need(totalOf(next.balances) + big(next.reserveCents) + big(next.appliedDeductionCents) === big(next.faceCents), "amount", "Claims, reserve and deduction must add up to the face value");
  }
  return { next, signers, mint };
}

/** What each payee must receive in Demo USD in the settlement transaction. */
export const settlementOutputs = (order: OrderSnapshot) => preflight(order, {
  action: "SettleOrder", orderId: order.orderId, expectedStateRef: order.stateRef,
  from: order.maturityAt ?? "0", until: dec(big(order.maturityAt ?? "0") + 1n),
}).next.payouts;

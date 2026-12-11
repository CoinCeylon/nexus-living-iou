export type DecimalString = `${bigint}`;
export type OrderId = `${string}.${string}`;
export type StateRef = `${string}#${number}`;
export type ChildPoId = `${OrderId}/${1 | 2}`;
export type PaymentKeyHash = string;
export type OrderStatus = "Ordered" | "Shipped" | "Accepted" | "Paid";

export interface Roles {
  buyer: PaymentKeyHash;
  tier1: PaymentKeyHash;
  tier2: PaymentKeyHash;
  tier3: PaymentKeyHash;
  financier: PaymentKeyHash;
  carrier: PaymentKeyHash;
  inspector: PaymentKeyHash;
}

export interface ChildPo {
  id: ChildPoId;
  parentPoId: OrderId | ChildPoId;
  payer: PaymentKeyHash;
  payee: PaymentKeyHash;
  capCents: DecimalString;
  documentCommitment: string;
  fundedCents: DecimalString;
}

export interface Balance {
  holder: PaymentKeyHash;
  cents: DecimalString;
}

export interface OrderSnapshot {
  orderId: OrderId;
  stateRef: StateRef;
  status: OrderStatus;
  roles: Roles;
  faceCents: DecimalString;
  termMs: DecimalString;
  shippedAt: DecimalString | null;
  acceptBy: DecimalString | null;
  maturityAt: DecimalString | null;
  acceptedAt: DecimalString | null;
  settledAt: DecimalString | null;
  balances: Balance[];
  reserveCents: DecimalString;
  appliedDeductionCents: DecimalString;
  rewardApplied: boolean;
  childPos: ChildPo[];
  shipmentDocCommitment: string | null;
  inspectionDocCommitment: string | null;
  payouts: Balance[];
}

type OrderUpdate =
  | { action: "RegisterChildPO"; po: Omit<ChildPo, "fundedCents"> }
  | { action: "RecordShipment"; shipmentDocCommitment: string }
  | { action: "TransferForPO"; poId: ChildPoId; amountCents: DecimalString }
  | { action: "FinanceSlice"; supplier: PaymentKeyHash; quoteCents: DecimalString }
  | { action: "AcceptOrder"; inspectionDocCommitment: string; requestedDeductionCents: DecimalString }
  | { action: "AcceptAfterDeadline" }
  | { action: "SettleOrder" };

export type BuildAction = {
  from: DecimalString;
  until: DecimalString;
} & (
  | { action: "CreateOrder"; seed: StateRef; roles: Roles; faceCents: DecimalString; termMs: DecimalString }
  | ({ orderId: OrderId; expectedStateRef: StateRef } & OrderUpdate)
);

export interface FinanceProofRequest {
  orderId: OrderId;
  stateRef: StateRef;
  holder: PaymentKeyHash;
  challenge: string;
  expiresAt: DecimalString;
  minimumCents: DecimalString;
}

export interface ReachResult {
  distinctSupplierCount: number;
  uniquePassedCents: DecimalString;
}

//// On-chain data shapes shared by the order validator and the claim policies.
//// They mirror `interfaces/types.ts`. Amounts are integer USD cents (one
//// Demo USD token unit per cent) and times are POSIX milliseconds.
////
//// Changing any type here changes the blueprint (`plutus.json`), so rebuild
//// it and tell the app workstream.

use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference}

/// A native asset, used for the Demo USD settlement token.
pub type AssetClass {
  policy_id: PolicyId,
  asset_name: AssetName,
}

/// Lifecycle status. `Paid` is terminal.
pub type OrderStatus {
  Ordered
  Shipped
  Accepted
  Paid
}

/// Payment-key hashes (28 bytes) of the configured roles. All seven are
/// distinct and never change after CreateOrder.
pub type Roles {
  buyer: VerificationKeyHash,
  tier1: VerificationKeyHash,
  tier2: VerificationKeyHash,
  tier3: VerificationKeyHash,
  financier: VerificationKeyHash,
  carrier: VerificationKeyHash,
  inspector: VerificationKeyHash,
}

/// A purchase-order reference. `order_name` is the 32-byte order NFT asset
/// name. `index` 0 is the root order itself, 1 is `orderId/1` (tier-1 to
/// tier-2) and 2 is `orderId/2` (tier-2 to tier-3).
pub type PoId {
  order_name: AssetName,
  index: Int,
}

/// Immutable child PO terms, signed by payer and payee at registration.
pub type ChildPoTerms {
  id: PoId,
  parent: PoId,
  payer: VerificationKeyHash,
  payee: VerificationKeyHash,
  cap_cents: Int,
  document_commitment: ByteArray,
}

/// A registered child PO with its cumulative funding.
pub type ChildPo {
  id: PoId,
  parent: PoId,
  payer: VerificationKeyHash,
  payee: VerificationKeyHash,
  cap_cents: Int,
  document_commitment: ByteArray,
  funded_cents: Int,
}

/// A senior balance or a settlement payout for one payment-key hash.
pub type Balance {
  holder: VerificationKeyHash,
  cents: Int,
}

/// The inline datum of the order output, the output that holds the order NFT.
pub type OrderDatum {
  status: OrderStatus,
  roles: Roles,
  face_cents: Int,
  term_ms: Int,
  shipped_at: Option<Int>,
  accept_by: Option<Int>,
  maturity_at: Option<Int>,
  accepted_at: Option<Int>,
  settled_at: Option<Int>,
  balances: List<Balance>,
  reserve_cents: Int,
  applied_deduction_cents: Int,
  reward_applied: Bool,
  child_pos: List<ChildPo>,
  shipment_doc_commitment: Option<ByteArray>,
  inspection_doc_commitment: Option<ByteArray>,
  payouts: List<Balance>,
  /// Policy ID of the senior claim asset. Readers must check it equals the
  /// deployed senior policy before trusting the order.
  senior_policy: PolicyId,
  /// Policy ID of the reserve asset. Readers must check it equals the
  /// deployed reserve policy before trusting the order.
  reserve_policy: PolicyId,
}

/// Redeemer for the order NFT policy (the `mint` handler of `order`).
pub type OrderMint {
  /// Spend `seed` and create one order output in `Ordered`.
  CreateOrder { seed: OutputReference }
}

/// Redeemer for spending the order output (the `spend` handler of `order`).
pub type OrderAction {
  RegisterChildPO { po: ChildPoTerms }
  RecordShipment { shipment_doc_commitment: ByteArray }
  TransferForPO { po: PoId, amount_cents: Int }
  FinanceSlice { supplier: VerificationKeyHash, quote_cents: Int }
  AcceptOrder {
    inspection_doc_commitment: ByteArray,
    requested_deduction_cents: Int,
  }
  AcceptAfterDeadline
  SettleOrder
}

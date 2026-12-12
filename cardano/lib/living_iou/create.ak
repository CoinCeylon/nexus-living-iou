//// CreateOrder: the order NFT mint. The NFT policy is the `mint` handler of
//// the `order` validator, so its policy ID is also the order script hash.

use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash, blake2b_256}
use aiken/primitive/bytearray
use cardano/address.{Script}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction,
}
use living_iou/policy
use living_iou/types.{AssetClass, OrderDatum, Ordered, Roles}
use living_iou/window

/// Length of a payment-key hash or a policy ID.
pub const hash28_length: Int = 28

/// The order NFT asset name: Blake2b-256 of the seed transaction hash bytes
/// followed by the output index as four big-endian bytes. Fails for an index
/// that does not fit in four bytes.
pub fn nft_name(seed: OutputReference) -> AssetName {
  blake2b_256(
    bytearray.concat(
      seed.transaction_id,
      bytearray.from_int_big_endian(seed.output_index, 4),
    ),
  )
}

/// The seven role keys in a fixed order.
pub fn role_keys(roles: Roles) -> List<VerificationKeyHash> {
  [
    roles.buyer,
    roles.tier1,
    roles.tier2,
    roles.tier3,
    roles.financier,
    roles.carrier,
    roles.inspector,
  ]
}

/// Every role key is a 28-byte hash and no two roles share a key.
pub fn roles_are_valid(roles: Roles) -> Bool {
  let keys = role_keys(roles)
  and {
    list.all(keys, fn(key) { bytearray.length(key) == hash28_length })?,
    (list.length(list.unique(keys)) == list.length(keys))?,
  }
}

/// The only datum CreateOrder may write for these terms.
pub fn initial_datum(
  roles: Roles,
  face_cents: Int,
  term_ms: Int,
  senior_policy: PolicyId,
  reserve_policy: PolicyId,
) -> OrderDatum {
  OrderDatum {
    status: Ordered,
    roles,
    face_cents,
    term_ms,
    shipped_at: None,
    accept_by: None,
    maturity_at: None,
    accepted_at: None,
    settled_at: None,
    balances: [],
    reserve_cents: 0,
    applied_deduction_cents: 0,
    reward_applied: False,
    child_pos: [],
    shipment_doc_commitment: None,
    inspection_doc_commitment: None,
    payouts: [],
    senior_policy,
    reserve_policy,
  }
}

/// Every field other than the terms holds its initial value.
fn is_initial_state(datum: OrderDatum) -> Bool {
  datum == initial_datum(
    datum.roles,
    datum.face_cents,
    datum.term_ms,
    datum.senior_policy,
    datum.reserve_policy,
  )
}

/// The terms are valid and every other field holds its initial value.
pub fn is_valid_initial_datum(datum: OrderDatum, order_policy: PolicyId) -> Bool {
  and {
    roles_are_valid(datum.roles)?,
    (datum.face_cents > 0)?,
    policy.is_valid_term(datum.term_ms)?,
    (bytearray.length(datum.senior_policy) == hash28_length)?,
    (bytearray.length(datum.reserve_policy) == hash28_length)?,
    (datum.senior_policy != datum.reserve_policy)?,
    (datum.senior_policy != order_policy)?,
    (datum.reserve_policy != order_policy)?,
    is_initial_state(datum)?,
  }
}

fn is_at_script(output: Output, script_hash: PolicyId) -> Bool {
  output.address.payment_credential == Script(script_hash)
}

/// Validate a CreateOrder transaction for the order policy `order_policy`.
///
/// - The seed is spent and no order output is spent.
/// - Exactly one asset is minted under the policy: one NFT named from the seed.
/// - Exactly one output goes to the order script. It holds only ADA and the
///   NFT, has no reference script, and carries a valid initial inline datum.
/// - Buyer and tier-1 sign, and the validity window is finite.
/// - The configured Demo USD is a native asset, not ADA, so settlement money
///   never mixes with fees or minimum output ADA.
pub fn validate(
  order_policy: PolicyId,
  demo_usd: AssetClass,
  seed: OutputReference,
  self: Transaction,
) -> Bool {
  let name = nft_name(seed)
  expect [order_output] = list.filter(
    self.outputs,
    fn(output) { is_at_script(output, order_policy) },
  )
  expect InlineDatum(raw_datum) = order_output.datum
  expect datum: OrderDatum = raw_datum
  let seed_is_spent = list.any(
    self.inputs,
    fn(input) { input.output_reference == seed },
  )
  let spends_no_order = !list.any(
    self.inputs,
    fn(input) { is_at_script(input.output, order_policy) },
  )
  let mints_only_the_nft = dict.to_pairs(assets.tokens(self.mint, order_policy)) == [
    Pair(name, 1),
  ]
  let output_holds_only_the_nft = assets.without_lovelace(order_output.value) == assets.from_asset(
    order_policy,
    name,
    1,
  )
  and {
    seed_is_spent?,
    spends_no_order?,
    mints_only_the_nft?,
    output_holds_only_the_nft?,
    (order_output.reference_script == None)?,
    is_valid_initial_datum(datum, order_policy)?,
    list.has(self.extra_signatories, datum.roles.buyer)?,
    list.has(self.extra_signatories, datum.roles.tier1)?,
    (window.finite(self.validity_range) != None)?,
    (bytearray.length(demo_usd.policy_id) == hash28_length)?,
  }
}

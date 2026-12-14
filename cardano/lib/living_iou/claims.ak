//// Shared rule for the senior and reserve policies.
////
//// A claim policy mints or burns only inside an order transition: the
//// transaction spends exactly one order output, every asset name minted or
//// burnt under the policy is that order's NFT name, and the order's datum
//// names this policy. The order validator then checks the exact amounts.

use aiken/collection/dict
use aiken/collection/list
use cardano/address.{Script}
use cardano/assets.{PolicyId}
use cardano/transaction.{InlineDatum, Transaction}
use living_iou/types.{OrderDatum}

/// Which claim policy is asking.
pub type ClaimKind {
  Senior
  Reserve
}

/// The policy ID that `datum` records for `kind`.
pub fn recorded_policy(datum: OrderDatum, kind: ClaimKind) -> PolicyId {
  when kind is {
    Senior -> datum.senior_policy
    Reserve -> datum.reserve_policy
  }
}

/// Validate a mint or burn under `own_policy` for orders of `order_hash`.
pub fn validate(
  order_hash: PolicyId,
  kind: ClaimKind,
  own_policy: PolicyId,
  self: Transaction,
) -> Bool {
  expect [order_input] = list.filter(
    self.inputs,
    fn(input) { input.output.address.payment_credential == Script(order_hash) },
  )
  expect [Pair(order_name, 1)] = dict.to_pairs(
    assets.tokens(order_input.output.value, order_hash),
  )
  expect InlineDatum(raw_datum) = order_input.output.datum
  expect datum: OrderDatum = raw_datum
  let minted_names = dict.keys(assets.tokens(self.mint, own_policy))
  and {
    (recorded_policy(datum, kind) == own_policy)?,
    (minted_names != [])?,
    list.all(minted_names, fn(name) { name == order_name })?,
  }
}

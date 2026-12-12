//// The senior and reserve policies. Each takes the order script hash and
//// allows minting or burning only inside a transition of an order whose datum
//// names it. The order validator checks the amounts.

use cardano/assets.{PolicyId}
use cardano/transaction.{Transaction}
use living_iou/claims.{Reserve, Senior}
use living_iou/fixtures

validator senior(order_hash: PolicyId) {
  mint(_redeemer: Data, policy_id: PolicyId, self: Transaction) {
    claims.validate(order_hash, Senior, policy_id, self)
  }

  else(_) {
    fail
  }
}

validator reserve(order_hash: PolicyId) {
  mint(_redeemer: Data, policy_id: PolicyId, self: Transaction) {
    claims.validate(order_hash, Reserve, policy_id, self)
  }

  else(_) {
    fail
  }
}

// Handler wiring. The rule itself is tested in living_iou/claims.test.

fn claim_tx(policy: PolicyId) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [fixtures.order_input(fixtures.datum())],
    outputs: [fixtures.order_output(fixtures.datum())],
    mint: assets.from_asset(policy, fixtures.nft_name(), 1),
  }
}

test senior_handler_accepts_order_transition() {
  senior.mint(
    fixtures.order_policy,
    Void,
    fixtures.senior_policy,
    claim_tx(fixtures.senior_policy),
  )
}

test reserve_handler_accepts_order_transition() {
  reserve.mint(
    fixtures.order_policy,
    Void,
    fixtures.reserve_policy,
    claim_tx(fixtures.reserve_policy),
  )
}

test senior_handler_rejects_reserve_policy_id() fail {
  senior.mint(
    fixtures.order_policy,
    Void,
    fixtures.reserve_policy,
    claim_tx(fixtures.reserve_policy),
  )
}

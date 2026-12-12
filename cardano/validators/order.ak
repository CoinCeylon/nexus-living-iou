//// The order validator. Its `mint` handler is the one-shot order NFT policy,
//// so the NFT policy ID equals the order script hash. Its `spend` handler is
//// the order state machine.

use cardano/assets.{PolicyId}
use cardano/transaction.{OutputReference, Transaction}
use living_iou/create
use living_iou/fixtures
use living_iou/types.{
  AcceptAfterDeadline, AcceptOrder, AssetClass, CreateOrder, FinanceSlice,
  OrderAction, OrderDatum, OrderMint, RecordShipment, RegisterChildPO,
  SettleOrder, TransferForPO,
}

validator order(demo_usd: AssetClass) {
  mint(redeemer: OrderMint, policy_id: PolicyId, self: Transaction) {
    let CreateOrder { seed } = redeemer
    create.validate(policy_id, demo_usd, seed, self)
  }

  spend(
    datum: Option<OrderDatum>,
    redeemer: OrderAction,
    _own_ref: OutputReference,
    _self: Transaction,
  ) {
    expect Some(_datum) = datum
    // Transitions are added action by action. Until then every spend fails,
    // so no order output can be moved.
    when redeemer is {
      RegisterChildPO { .. } -> fail @"RegisterChildPO is not implemented yet"
      RecordShipment { .. } -> fail @"RecordShipment is not implemented yet"
      TransferForPO { .. } -> fail @"TransferForPO is not implemented yet"
      FinanceSlice { .. } -> fail @"FinanceSlice is not implemented yet"
      AcceptOrder { .. } -> fail @"AcceptOrder is not implemented yet"
      AcceptAfterDeadline -> fail @"AcceptAfterDeadline is not implemented yet"
      SettleOrder -> fail @"SettleOrder is not implemented yet"
    }
  }

  else(_) {
    fail
  }
}

// Handler wiring. The rules themselves are tested in living_iou/create.test.

test mint_handler_accepts_scenario_order() {
  order.mint(
    fixtures.demo_usd,
    CreateOrder { seed: fixtures.seed },
    fixtures.order_policy,
    fixtures.create_tx(),
  )
}

test mint_handler_rejects_wrong_seed() fail {
  order.mint(
    fixtures.demo_usd,
    CreateOrder { seed: OutputReference { ..fixtures.seed, output_index: 1 } },
    fixtures.order_policy,
    fixtures.create_tx(),
  )
}

test spend_is_closed_until_transitions_exist() fail {
  order.spend(
    fixtures.demo_usd,
    Some(fixtures.datum()),
    AcceptAfterDeadline,
    fixtures.order_input(fixtures.datum()).output_reference,
    fixtures.create_tx(),
  )
}

//// Senior and reserve policy tests. A claim mint must happen inside a
//// transition of the order whose datum names the policy.

use cardano/address.{from_verification_key}
use cardano/assets
use cardano/transaction.{DatumHash, Input, Output, OutputReference, Transaction}
use living_iou/claims.{Reserve, Senior}
use living_iou/fixtures as fx
use living_iou/types.{OrderDatum}

/// A transaction that spends the fixture order and mints `quantity` units of
/// `policy` named after the order NFT.
fn claim_tx(policy: ByteArray, quantity: Int) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [fx.order_input(fx.datum())],
    outputs: [fx.order_output(fx.datum())],
    mint: assets.from_asset(policy, fx.nft_name(), quantity),
  }
}

fn senior_allows(tx: Transaction) -> Bool {
  claims.validate(fx.order_policy, Senior, fx.senior_policy, tx)
}

test senior_mint_inside_order_transition() {
  senior_allows(claim_tx(fx.senior_policy, 9_000_000))
}

test senior_burn_inside_order_transition() {
  senior_allows(claim_tx(fx.senior_policy, -9_000_000))
}

test reserve_mint_inside_order_transition() {
  claims.validate(
    fx.order_policy,
    Reserve,
    fx.reserve_policy,
    claim_tx(fx.reserve_policy, 1_000_000),
  )
}

test rejects_reserve_policy_acting_as_senior() fail {
  claims.validate(
    fx.order_policy,
    Senior,
    fx.reserve_policy,
    claim_tx(fx.reserve_policy, 1_000_000),
  )
}

test rejects_policy_the_order_does_not_name() fail {
  let datum = OrderDatum { ..fx.datum(), senior_policy: fx.reserve_policy }
  let tx = claim_tx(fx.senior_policy, 1)
  senior_allows(Transaction { ..tx, inputs: [fx.order_input(datum)] })
}

test rejects_mint_without_order_input() fail {
  senior_allows(Transaction { ..claim_tx(fx.senior_policy, 1), inputs: [] })
}

test rejects_two_order_inputs() fail {
  let tx = claim_tx(fx.senior_policy, 1)
  let second = Input {
    ..fx.order_input(fx.datum()),
    output_reference: OutputReference {
      transaction_id: #"c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3",
      output_index: 0,
    },
  }
  senior_allows(Transaction { ..tx, inputs: [second, ..tx.inputs] })
}

test rejects_order_input_without_nft() fail {
  let tx = claim_tx(fx.senior_policy, 1)
  let input = fx.order_input(fx.datum())
  let bare = Input {
    ..input,
    output: Output { ..input.output, value: assets.from_lovelace(2_000_000) },
  }
  senior_allows(Transaction { ..tx, inputs: [bare] })
}

test rejects_order_input_with_datum_hash() fail {
  let tx = claim_tx(fx.senior_policy, 1)
  let input = fx.order_input(fx.datum())
  let hashed = Input {
    ..input,
    output: Output {
      ..input.output,
      datum: DatumHash(
        #"0000000000000000000000000000000000000000000000000000000000000000",
      ),
    },
  }
  senior_allows(Transaction { ..tx, inputs: [hashed] })
}

test rejects_claim_named_after_another_order() fail {
  let tx = claim_tx(fx.senior_policy, 1)
  senior_allows(
    Transaction {
      ..tx,
      mint: tx.mint |> assets.add(fx.senior_policy, "other", 1),
    },
  )
}

test rejects_order_key_holder_input_as_order() fail {
  let tx = claim_tx(fx.senior_policy, 1)
  let input = fx.order_input(fx.datum())
  let wallet = Input {
    ..input,
    output: Output {
      ..input.output,
      address: from_verification_key(fx.roles.buyer),
    },
  }
  senior_allows(Transaction { ..tx, inputs: [wallet] })
}

test rejects_nothing_minted_under_policy() fail {
  senior_allows(claim_tx(fx.reserve_policy, 1))
}

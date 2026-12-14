//// CreateOrder tests. Each rejection changes one thing in the valid
//// transaction `fixtures.create_tx()`.

use aiken/interval
use cardano/address.{from_verification_key}
use cardano/assets
use cardano/transaction.{
  DatumHash, InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use living_iou/create
use living_iou/fixtures as fx
use living_iou/policy
use living_iou/types.{AssetClass, Balance, OrderDatum, Roles, Shipped}

fn creates(tx: Transaction) -> Bool {
  create.validate(fx.order_policy, fx.demo_usd, fx.seed, tx)
}

fn with_datum(tx: Transaction, datum: OrderDatum) -> Transaction {
  Transaction { ..tx, outputs: [fx.order_output(datum)] }
}

fn with_roles(roles: Roles) -> Transaction {
  with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), roles })
}

// Order ID

test nft_name_matches_reference_vector() {
  // Python: blake2b(bytes.fromhex("a1" * 32) + (0).to_bytes(4, "big"), digest_size=32)
  fx.nft_name() == #"f8bf12ec5b79ad39f082b38954ac028225f08199b702fae7cd912e7d91956bf6"
}

test nft_name_encodes_index_as_four_big_endian_bytes() {
  create.nft_name(OutputReference { ..fx.seed, output_index: 258 }) == #"1e500ca798e0a231078411cd593a9da442763e953549fcfd056d1a31cacdb2e8"
}

test nft_name_rejects_index_over_four_bytes() fail {
  create.nft_name(OutputReference { ..fx.seed, output_index: 4_294_967_296 }) == #""
}

// Accepted

test accepts_scenario_order() {
  creates(fx.create_tx())
}

test accepts_live_ten_minute_term() {
  creates(
    with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), term_ms: 600_000 }),
  )
}

test accepts_maximum_term() {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), term_ms: policy.max_term_ms },
    ),
  )
}

test accepts_extra_wallet_inputs_and_outputs() {
  let wallet = Output {
    address: from_verification_key(fx.roles.buyer),
    value: assets.from_lovelace(5_000_000),
    datum: NoDatum,
    reference_script: None,
  }
  let tx = fx.create_tx()
  creates(
    Transaction {
      ..tx,
      inputs: [
        Input {
          output_reference: OutputReference { ..fx.seed, output_index: 1 },
          output: wallet,
        },
        ..tx.inputs
      ],
      outputs: [wallet, ..tx.outputs],
    },
  )
}

// Terms

test rejects_270_day_term() fail {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), term_ms: 270 * policy.day_ms },
    ),
  )
}

test rejects_term_one_ms_over_180_days() fail {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), term_ms: policy.max_term_ms + 1 },
    ),
  )
}

test rejects_zero_term() fail {
  creates(with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), term_ms: 0 }))
}

test rejects_zero_face() fail {
  creates(
    with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), face_cents: 0 }),
  )
}

test rejects_negative_face() fail {
  creates(
    with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), face_cents: -1 }),
  )
}

// Signers

test rejects_missing_buyer_signature() fail {
  creates(Transaction { ..fx.create_tx(), extra_signatories: [fx.roles.tier1] })
}

test rejects_missing_tier1_signature() fail {
  creates(Transaction { ..fx.create_tx(), extra_signatories: [fx.roles.buyer] })
}

// Roles

test rejects_shared_role_key() fail {
  with_roles(Roles { ..fx.roles, carrier: fx.roles.tier1 }) |> creates
}

test rejects_short_role_key() fail {
  with_roles(Roles { ..fx.roles, inspector: #"1e1e" }) |> creates
}

// Seed and NFT

test rejects_unspent_seed() fail {
  let other = Input {
    ..fx.seed_input(),
    output_reference: OutputReference { ..fx.seed, output_index: 1 },
  }
  creates(Transaction { ..fx.create_tx(), inputs: [other] })
}

test rejects_nft_named_from_another_seed() fail {
  let other = OutputReference { ..fx.seed, output_index: 1 }
  let name = create.nft_name(other)
  let tx = fx.create_tx()
  let output = Output {
    ..fx.order_output(fx.datum()),
    value: assets.from_lovelace(2_000_000)
      |> assets.add(fx.order_policy, name, 1),
  }
  creates(
    Transaction {
      ..tx,
      outputs: [output],
      mint: assets.from_asset(fx.order_policy, name, 1),
    },
  )
}

test rejects_two_nfts() fail {
  creates(
    Transaction {
      ..fx.create_tx(),
      mint: assets.from_asset(fx.order_policy, fx.nft_name(), 2),
    },
  )
}

test rejects_second_asset_under_order_policy() fail {
  creates(
    Transaction {
      ..fx.create_tx(),
      mint: fx.create_tx().mint |> assets.add(fx.order_policy, "extra", 1),
    },
  )
}

// Order output

test rejects_two_order_outputs() fail {
  let tx = fx.create_tx()
  creates(
    Transaction {
      ..tx,
      outputs: [
        fx.order_output(fx.datum()),
        Output {
          ..fx.order_output(fx.datum()),
          value: assets.from_lovelace(2_000_000),
        },
      ],
    },
  )
}

test rejects_nft_sent_to_a_wallet() fail {
  let output = Output {
    ..fx.order_output(fx.datum()),
    address: from_verification_key(fx.roles.buyer),
  }
  creates(Transaction { ..fx.create_tx(), outputs: [output] })
}

test rejects_extra_token_in_order_output() fail {
  let output = fx.order_output(fx.datum())
  let value = output.value |> assets.add(fx.senior_policy, fx.nft_name(), 1)
  creates(
    Transaction { ..fx.create_tx(), outputs: [Output { ..output, value }] },
  )
}

test rejects_reference_script_on_order_output() fail {
  let output = Output {
    ..fx.order_output(fx.datum()),
    reference_script: Some(fx.order_policy),
  }
  creates(Transaction { ..fx.create_tx(), outputs: [output] })
}

test rejects_datum_hash() fail {
  let output = Output {
    ..fx.order_output(fx.datum()),
    datum: DatumHash(
      #"0000000000000000000000000000000000000000000000000000000000000000",
    ),
  }
  creates(Transaction { ..fx.create_tx(), outputs: [output] })
}

test rejects_malformed_datum() fail {
  let output = Output { ..fx.order_output(fx.datum()), datum: InlineDatum(42) }
  creates(Transaction { ..fx.create_tx(), outputs: [output] })
}

// Initial state

test rejects_order_created_as_shipped() fail {
  creates(
    with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), status: Shipped }),
  )
}

test rejects_prefilled_balance() fail {
  let balances = [Balance { holder: fx.roles.tier1, cents: 1 }]
  creates(with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), balances }))
}

test rejects_prefilled_reserve() fail {
  creates(
    with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), reserve_cents: 1 }),
  )
}

test rejects_reward_already_applied() fail {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), reward_applied: True },
    ),
  )
}

test rejects_preset_shipment_time() fail {
  creates(
    with_datum(fx.create_tx(), OrderDatum { ..fx.datum(), shipped_at: Some(1) }),
  )
}

// Policies and configuration

test rejects_same_senior_and_reserve_policy() fail {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), reserve_policy: fx.senior_policy },
    ),
  )
}

test rejects_order_policy_as_senior_policy() fail {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), senior_policy: fx.order_policy },
    ),
  )
}

test rejects_short_claim_policy() fail {
  creates(
    with_datum(
      fx.create_tx(),
      OrderDatum { ..fx.datum(), senior_policy: #"5e" },
    ),
  )
}

test rejects_ada_as_demo_usd() fail {
  create.validate(
    fx.order_policy,
    AssetClass { policy_id: "", asset_name: "" },
    fx.seed,
    fx.create_tx(),
  )
}

// Transaction shape

test rejects_open_validity_range() fail {
  creates(
    Transaction { ..fx.create_tx(), validity_range: interval.after(1_000_000) },
  )
}

test rejects_spending_an_order_output() fail {
  let tx = fx.create_tx()
  creates(
    Transaction { ..tx, inputs: [fx.order_input(fx.datum()), ..tx.inputs] },
  )
}

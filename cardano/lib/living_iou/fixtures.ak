//// Test fixtures: fake keys, policies and a valid CreateOrder transaction.
//// Only tests import this module, so none of it reaches a validator. All
//// hashes are placeholders, not real keys or deployed scripts.

use aiken/interval
use cardano/address.{Address, from_script, from_verification_key}
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use living_iou/create
use living_iou/policy
use living_iou/transition
use living_iou/types.{AssetClass, OrderDatum, Roles}

pub const order_policy: ByteArray =
  #"0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d"

pub const senior_policy: ByteArray =
  #"5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e"

pub const reserve_policy: ByteArray =
  #"4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e"

pub const demo_usd: AssetClass =
  AssetClass {
    policy_id: #"d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0",
    asset_name: "DemoUSD",
  }

pub const roles: Roles =
  Roles {
    buyer: #"b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1",
    tier1: #"c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1",
    tier2: #"c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2",
    tier3: #"c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3",
    financier: #"f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1",
    carrier: #"cacacacacacacacacacacacacacacacacacacacacacacacacacacaca",
    inspector: #"1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e",
  }

/// Scenario face value: $100,000.
pub const face_cents: Int = 10_000_000

/// Scenario business term: 90 days.
pub const term_ms: Int = 90 * policy.day_ms

pub const seed: OutputReference =
  OutputReference {
    transaction_id: #"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
    output_index: 0,
  }

pub fn order_address() -> Address {
  from_script(order_policy)
}

pub fn nft_name() -> ByteArray {
  create.nft_name(seed)
}

pub fn datum() -> OrderDatum {
  create.initial_datum(
    roles,
    face_cents,
    term_ms,
    senior_policy,
    reserve_policy,
  )
}

/// An order output holding 2 ADA, the NFT, the claim tokens that `datum`
/// accounts for, and `datum`.
pub fn order_output(datum: OrderDatum) -> Output {
  Output {
    address: order_address(),
    value: transition.expected_output_value(
      order_policy,
      nft_name(),
      2_000_000,
      datum,
    ),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

/// The buyer's wallet input that serves as the seed.
pub fn seed_input() -> Input {
  Input {
    output_reference: seed,
    output: Output {
      address: from_verification_key(roles.buyer),
      value: assets.from_lovelace(10_000_000),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

/// A valid CreateOrder transaction for the scenario order.
pub fn create_tx() -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [seed_input()],
    outputs: [order_output(datum())],
    mint: assets.from_asset(order_policy, nft_name(), 1),
    extra_signatories: [roles.buyer, roles.tier1],
    validity_range: interval.between(1_000_000, 1_600_000),
  }
}

/// An input spending an existing order output.
pub fn order_input(datum: OrderDatum) -> Input {
  Input {
    output_reference: OutputReference {
      transaction_id: #"b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2",
      output_index: 0,
    },
    output: order_output(datum),
  }
}

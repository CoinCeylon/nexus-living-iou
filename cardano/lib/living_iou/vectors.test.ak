//// Golden serialization vectors. These hex values are copied in
//// `vectors/create-order.json`; update both together, then tell the app
//// workstream, because a change here changes what the app must encode.

use aiken/cbor
use living_iou/fixtures as fx
use living_iou/types.{CreateOrder}

test vector_order_nft_name() {
  fx.nft_name() == #"f8bf12ec5b79ad39f082b38954ac028225f08199b702fae7cd912e7d91956bf6"
}

test vector_initial_order_datum() {
  cbor.serialise(fx.datum()) == #"d8799fd87980d8799f581cb1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1581cc1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1581cc2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2581cc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3581cf1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1581ccacacacacacacacacacacacacacacacacacacacacacacacacacacaca581c1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1eff1a009896801b00000001cf7c5800d87a80d87a80d87a80d87a80d87a80800000d8798080d87a80d87a8080581c5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e581c4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4e4eff"
}

test vector_create_order_mint_redeemer() {
  cbor.serialise(CreateOrder { seed: fx.seed }) == #"d8799fd8799f5820a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a100ffff"
}

test vector_demo_usd_parameter() {
  cbor.serialise(fx.demo_usd) == #"d8799f581cd0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d04744656d6f555344ff"
}
